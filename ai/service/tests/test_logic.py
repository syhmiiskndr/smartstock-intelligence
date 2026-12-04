"""
Checks the new logic (worker-named fruit, weight estimate, backup flag, no-detection row) with a FAKE model,
so it runs without the .onnx files. Run from the ai/service folder:   python tests/test_logic.py
"""
import io
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "vision"))

from fastapi.testclient import TestClient      # noqa: E402
from PIL import Image                           # noqa: E402

import predict_vision                           # noqa: E402
from weight import estimate                     # noqa: E402

COCO = {46: "banana", 47: "apple", 49: "orange", 55: "cake"}
LABELS = ["fresh_apple", "rotten_apple", "fresh_banana", "semi_banana", "rotten_banana",
          "fresh_orange", "semi_orange", "rotten_orange"]


class Fake:
    """boxes: list of (class_id, conf, xyxy) the detector returns; probs: the classifier's answer for every crop."""
    det_names = COCO

    def __init__(self, boxes, probs):
        self.boxes, self.p = boxes, probs

    def detect(self, img, class_ids, conf):
        return [b for b in self.boxes if b[0] in class_ids and b[1] > conf]

    def classify_probs(self, img):
        return {k: self.p.get(k, 0.0) for k in LABELS}

    def classify(self, img):
        probs = self.classify_probs(img)
        k = max(probs, key=probs.get)
        return k, probs[k]


def jpeg(size=(400, 300)):
    buf = io.BytesIO(); Image.new("RGB", size, "yellow").save(buf, "JPEG"); return buf.getvalue()


def ok(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        raise SystemExit(1)


img = jpeg()
# a brown banana the model half-thinks is a rotten apple
confused = {"rotten_apple": 0.45, "rotten_banana": 0.40, "semi_banana": 0.10, "fresh_banana": 0.05}
insp = predict_vision.VisionInspector(backend=Fake([(46, 0.8, [50, 50, 200, 150])], confused))

it = insp.inspect(img)["items"][0]
ok(it["fruit"] == "apple" and it["needs_confirmation"], "no named fruit: model says apple, worker asked (box said banana)")

it = insp.inspect(img, expected_fruit="banana")["items"][0]
ok(it["fruit"] == "banana" and it["stage"] == "rotten", "worker said banana: banana stages only -> rotten banana")
ok(abs(it["confidence"] - 0.40 / 0.55) < 0.01 and it["fruit_share"] == 0.55, "confidence is within banana, share reported")
ok("you said banana" not in (it["reason"] or ""), "share 55% is above 50%: no 'you said' warning")

low = predict_vision.VisionInspector(backend=Fake([(46, 0.8, [50, 50, 200, 150])], {"fresh_orange": 0.8, "fresh_banana": 0.2}))
it = low.inspect(img, expected_fruit="banana")["items"][0]
ok(it["needs_confirmation"] and "only 20% sure" in it["reason"], "worker said banana but model sees orange: asked")

it = insp.inspect(img, expected_fruit="papaya")["items"][0]
ok(it["fruit"] == "apple", "unknown named fruit: model decides on its own")

# nothing detected
none = predict_vision.VisionInspector(backend=Fake([], {"fresh_banana": 0.99}))
it = none.inspect(img)["items"][0]
ok(it["bbox"] is None and it["detected"] is False, "no box -> detected False")

# weight
three = [dict(fruit="orange", bbox={"x1": 0}, boxes_merged=3, bbox_norm={"area": 0.1})]
w = estimate(three)
ok(w["count"] == 3 and w["grams"] == 450 and w["low_g"] == 360 and w["high_g"] == 600, "3 oranges ~450 g (360-600)")
w = estimate(three, unit_grams=200)
ok(w["grams"] == 600 and w["low_g"] == 480 and w["method"].endswith("_shop"), "shop's own unit weight used")
ok(estimate([dict(fruit="banana", bbox=None)]) is None, "nothing counted -> no estimate")
bunch = [dict(fruit="banana", bbox={"x1": 0}, boxes_merged=1, bbox_norm={"area": 0.5})]
ok(estimate(bunch)["note"] is not None, "one huge banana box -> 'count the pieces' note")

# the service, with the fake model plugged in
import app as service                           # noqa: E402
service.VisionInspector = lambda **kw: predict_vision.VisionInspector(
    backend=Fake([(49, 0.9, [10, 10, 100, 100]), (49, 0.9, [200, 10, 300, 100])], {"fresh_orange": 0.97}))
with TestClient(service.app) as c:
    j = c.post("/inspect", files={"file": ("p.jpg", img, "image/jpeg")}, data={"expected_fruit": "orange"}).json()
    ok(len(j["items"]) == 2 and j["weight"]["count"] == 2 and j["weight"]["grams"] == 300, "service: 2 oranges ~300 g")
    ok(j["needs_backup"] is False and j["items"][0]["inspection_row"] is not None, "service: confident -> no backup needed")
    j = c.post("/inspect", files={"file": ("p.jpg", img, "image/jpeg")}, data={"unit_grams": "100"}).json()
    ok(j["weight"]["grams"] == 200, "service: unit_grams form field used")

service.VisionInspector = lambda **kw: predict_vision.VisionInspector(backend=Fake([], {"fresh_banana": 0.99}))
with TestClient(service.app) as c:
    j = c.post("/inspect", files={"file": ("p.jpg", img, "image/jpeg")}).json()
    ok(j["needs_backup"] is True and j["weight"] is None and j["items"][0]["inspection_row"] is None,
       "service: nothing detected -> backup needed, no weight, no row to save")
print("all logic tests passed")
