"""Loads the trained CatBoost demand model (models/forecast_catboost.cbm + forecast_meta.json) and predicts daily usage."""
import json
from datetime import date
from pathlib import Path

from .features import CAT_FEATURES, FEATURES, HORIZON, rows_for


class DemandForecaster:
    def __init__(self, models_dir):
        models_dir = Path(models_dir)
        meta_path, model_path = models_dir / "forecast_meta.json", models_dir / "forecast_catboost.cbm"
        if not model_path.exists():
            raise FileNotFoundError(f"{model_path} not found - run ai/training/forecast/train.py first")
        from catboost import CatBoostRegressor           # imported here so the vision part works without catboost
        self.meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
        if self.meta.get("features", FEATURES) != FEATURES:
            raise ValueError("forecast model was trained with different features - retrain it")
        self.version = self.meta.get("model_version", "catboost-v1")
        self.model = CatBoostRegressor()
        self.model.load_model(str(model_path))

    def predict(self, products, today=None, horizon=HORIZON):
        """products: [{product_id, name, unit, shelf_life_days, history:[completed days, oldest first, last = yesterday]}].
        Returns (predictions, skipped): predictions = [{product_id, days:[horizon numbers]}], skipped = product ids with too little history."""
        from catboost import Pool
        today = today or date.today()
        bases, rows, owners, skipped = [], [], [], []
        for p in products:
            base, r = rows_for(p, p.get("history") or [], today, horizon)
            if not r:
                skipped.append(p.get("product_id"))
                continue
            owners.append(p.get("product_id")); bases.append(base); rows.extend(r)
        if not rows:
            return [], skipped
        ratio = self.model.predict(Pool(rows, feature_names=FEATURES, cat_features=CAT_FEATURES))
        out = []
        for i, pid in enumerate(owners):
            seg = ratio[i * horizon:(i + 1) * horizon]
            out.append({"product_id": pid, "days": [round(max(0.0, float(x)) * bases[i], 3) for x in seg]})
        return out, skipped
