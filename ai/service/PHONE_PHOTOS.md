# Why real phone photos score worse, and how to fix it

The freshness model learned from dataset photos: one fruit, plain background, even light, fruit filling the frame.
A photo of a laptop screen showing such a photo still looks like that, so it scores well. A real phone photo at the stall
usually has a busy background, several fruit, the fruit small in the frame, warm or dim light, and blur. That gap is the
usual cause, but it has not been confirmed on your own photos yet.

## Already done in code (this branch)
- The fruit the worker names ("scan banana", or the recipe target) is sent to the model. The model then only picks between
  that fruit's stages, so a brown banana can no longer be called a "rotten apple". If the model hardly sees that fruit at all, it asks.
- When the model is unsure or finds no fruit, the app asks Claude as a backup, then falls back to manual entry.

## To actually fix the model (needs your photos)
1. Collect 30-50 real phone photos per class at the stall (fresh / semi / rotten, per fruit), the way staff will take them.
   Keep 10 per class aside as a test set and never train on them.
2. Measure first: run `python vision/predict_vision.py --onnx <photo...>` on the test set and note how many are wrong.
3. Retrain the classifier with the remaining real photos added to the training folders, plus stronger "phone" augmentation,
   for example in the Ultralytics train call: `hsv_h=0.02, hsv_s=0.6, hsv_v=0.5, degrees=15, scale=0.5, translate=0.15,
   fliplr=0.5, erasing=0.3`. Also add crops cut by the detector from real photos (what the classifier sees in the app),
   not only whole photos.
4. Measure again on the same test set; keep the new model only if it is better.
