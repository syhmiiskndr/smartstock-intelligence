# Freshness classifier fine-tune

`finetune_freshness.ipynb` is a Kaggle notebook (GPU on). It trains a YOLO11n classifier on public fresh/rotten fruit datasets plus the shop's own webcam photos, then scores the **old** `freshness_cls.onnx` and the **new** one on the same photos before anything is replaced.

- Classes: `fresh_apple, rotten_apple, fresh_banana, rotten_banana, fresh_orange, rotten_orange` (no `semi_*`: public data has no middle stage).
- Own photos are split by shooting burst (same minute) so test photos are not near-copies of training photos. For an honest test, add a `my-fruit-test` dataset with other fruit.
- Baseline measured 20 Dec 2026 on 24 apple and 37 orange webcam photos of fresh fruit with the old model: apples 18/24 fresh (6 called rotten), oranges 34/37 fresh. These photos are probably one apple and one orange, so treat the numbers as indicative.
- Replace `ai/service/models/freshness_cls.onnx` only after the notebook table shows the new model is better on own fresh photos and not worse on rotten public photos. Accuracy is not claimed until measured on separate fruit.
