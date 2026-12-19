"""
SmartStock AI service - vision and demand forecast.

    POST /inspect   photo in (multipart field "file"), JSON out: fruit, freshness, stage, box, confidence
    POST /forecast  daily usage history in, next 30 days of predicted usage per product out (CatBoost)
    GET  /health    is the service up and are the models loaded

Run it (from this folder, venv active):
    python -m uvicorn app:app --port 8000
Docs page you can click around in:  http://127.0.0.1:8000/docs

Settings (environment variables, all optional):
    AI_SERVICE_KEY      if set, every /inspect call must send the header  x-api-key: <that value>
    ALLOWED_ORIGINS     comma-separated website addresses allowed to call this from a browser
    MAX_UPLOAD_MB       biggest photo accepted (default 10)
    MAX_CONCURRENT      photos processed at the same time (default 2; keeps memory small on cheap servers)
    MODELS_DIR          folder with detector.onnx, freshness_cls.onnx and forecast_catboost.cbm (default ./models)
    VISION_MODEL_VERSION  text stored in inspections.model_version (default freshness_v4)
"""
import hmac
import io
import os
import sys
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE / "vision"))          # the vision code (predict_vision.py etc.) lives here

from datetime import date                                                   # noqa: E402

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile       # noqa: E402
from fastapi.middleware.cors import CORSMiddleware                          # noqa: E402
from PIL import Image, UnidentifiedImageError                               # noqa: E402
from pydantic import BaseModel, Field                                       # noqa: E402

from predict_vision import VisionInspector                                  # noqa: E402
from weight import estimate as estimate_weight                              # noqa: E402

MODEL_VERSION = os.getenv("VISION_MODEL_VERSION", "freshness_v4")
MODELS_DIR = Path(os.getenv("MODELS_DIR", HERE / "models"))
MAX_BYTES = int(float(os.getenv("MAX_UPLOAD_MB", "10")) * 1024 * 1024)
API_KEY = os.getenv("AI_SERVICE_KEY", "")
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
Image.MAX_IMAGE_PIXELS = 60_000_000               # refuse "decompression bomb" images

state = {"inspector": None, "forecaster": None, "forecast_error": ""}
slots = threading.Semaphore(int(os.getenv("MAX_CONCURRENT", "2")))


@asynccontextmanager
async def lifespan(app):
    state["inspector"] = VisionInspector(backend="onnx", models_dir=MODELS_DIR)   # loaded once, reused
    _load_forecaster()
    yield


def _load_forecaster():
    """The demand model is optional: without it (or without catboost installed) /forecast answers 503 and the
    app keeps its own forecast. Vision is not affected."""
    if state["forecaster"] is None:
        try:
            from forecast.predictor import DemandForecaster
            state["forecaster"] = DemandForecaster(MODELS_DIR)
        except Exception as e:                              # missing file, catboost not installed, old model
            state["forecast_error"] = str(e)
    return state["forecaster"]


app = FastAPI(title="SmartStock AI service", version=MODEL_VERSION, lifespan=lifespan)

origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
if origins:
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
                       allow_headers=["x-api-key", "content-type"])


def _row(item):
    """The values that go into one `inspections` row (see the database schema)."""
    return dict(
        predicted_label=item["classifier_label"],           # e.g. "semi_banana"
        freshness_label=item["freshness"],                  # "fresh" | "rotten" (the table's existing meaning)
        confidence_score=item["confidence"],
        model_version=MODEL_VERSION,
        confirmation_status="needs_review" if item["needs_confirmation"] else "auto_accepted",
    )


@app.get("/health")
def health():
    fc = state["forecaster"]
    return {"status": "ok" if state["inspector"] else "starting", "model_version": MODEL_VERSION,
            "forecast_model": fc.version if fc else None}


@app.post("/inspect")
def inspect(file: UploadFile = File(...), expected_fruit: str = Form(default=""), unit_grams: float = Form(default=0),
            x_api_key: str = Header(default="")):
    """expected_fruit (optional): the fruit the worker says this is, e.g. "banana". If the model sees a different
    fruit, the item is sent for a worker check. Strongly recommended: the model only knows apple, banana and
    orange, and a tomato or a papaya will otherwise be called one of those.
    unit_grams (optional): the shop's own average weight of one piece, used for the weight estimate."""
    if API_KEY and not hmac.compare_digest(x_api_key, API_KEY):
        raise HTTPException(401, "missing or wrong x-api-key")
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(415, f"send a JPEG, PNG or WebP photo (got '{file.content_type}')")
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, f"photo is bigger than {MAX_BYTES // (1024 * 1024)} MB")
    try:
        Image.open(io.BytesIO(data)).verify()              # is it really an image?
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, SyntaxError):
        raise HTTPException(400, "that file is not a readable photo")

    start = time.perf_counter()
    with slots:
        try:
            result = state["inspector"].inspect(data, expected_fruit=expected_fruit)
        except Exception:                                   # never leak internals to the caller
            raise HTTPException(500, "could not analyse this photo")
    expected = expected_fruit.strip().lower()
    for item in result["items"]:
        if expected and item["fruit"] != expected:
            note = f"you said {expected}, the model sees {item['fruit']} - please check"
            item["needs_confirmation"] = True
            item["reason"] = f"{note}; {item['reason']}" if item["reason"] else note
        # nothing detected = only a guess on the whole photo: never save it as an inspection
        item["inspection_row"] = _row(item) if item.get("detected", True) else None
    result["weight"] = estimate_weight(result["items"], unit_grams if unit_grams > 0 else None)
    # the app asks the backup AI (Claude, via the Worker) when this is True
    result["needs_backup"] = not any(it.get("detected", True) for it in result["items"]) or \
        any(it["needs_confirmation"] for it in result["items"])
    result["model_version"] = MODEL_VERSION
    result["elapsed_ms"] = round((time.perf_counter() - start) * 1000)
    return result


class ForecastProduct(BaseModel):
    product_id: int
    name: str = ""
    unit: str = "kg"
    shelf_life_days: float | None = None
    history: list[float] = Field(default_factory=list, max_length=400)   # completed days, oldest first, last = yesterday


class ForecastRequest(BaseModel):
    today: date | None = None                       # the company's today (Supabase forecast_history gives it)
    products: list[ForecastProduct] = Field(default_factory=list, max_length=500)


@app.post("/forecast")
def forecast(req: ForecastRequest, x_api_key: str = Header(default="")):
    """Predicted usage for the next 30 days (day 1 = today) per product, from the CatBoost model.
    Products with fewer than 7 days of usage are listed in `skipped` (the app keeps its own forecast for them)."""
    if API_KEY and not hmac.compare_digest(x_api_key, API_KEY):
        raise HTTPException(401, "missing or wrong x-api-key")
    fc = _load_forecaster()
    if fc is None:
        raise HTTPException(503, "forecast model not available: " + state["forecast_error"])
    start = time.perf_counter()
    try:
        preds, skipped = fc.predict([p.model_dump() for p in req.products], req.today or date.today())
    except Exception:
        raise HTTPException(500, "could not forecast")
    return {"model_version": fc.version, "today": (req.today or date.today()).isoformat(), "predictions": preds,
            "skipped": skipped, "elapsed_ms": round((time.perf_counter() - start) * 1000)}
