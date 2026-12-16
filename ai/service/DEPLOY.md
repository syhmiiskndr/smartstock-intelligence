# Hosting the AI service

The website calls this service over HTTPS. Pick ONE of the two ways below, then paste the address in the app:
**Fresh page > AI service address > Test > Save** (saved on that phone only, no redeploy needed).

The two `.onnx` files must be in `ai/service/models/` as `detector.onnx` and `freshness_cls.onnx`. They are not in Git, so get them from the team.

## A. Google Cloud Run (always on, free tier is enough for a demo)

Needs a Google Cloud project with billing enabled (a card is required, but the free tier covers demo use).

```bash
cd ai/service
gcloud run deploy smartstock-ai --source . --region asia-southeast1 \
  --allow-unauthenticated --memory 1Gi --cpu 1 \
  --min-instances 0 --max-instances 1 --concurrency 2 \
  --set-env-vars ALLOWED_ORIGINS=https://smartstock-intelligence.k44.workers.dev
```

- `max-instances 1` caps the cost. Also set a budget alert (Billing > Budgets) at RM5.
- Copy the `https://smartstock-ai-xxxx.run.app` address it prints into the app.
- `min-instances 0` scales to zero, so the first photo after idle takes a few seconds. Before the demo, press Test once to wake it.
- Update the allowed website later with `gcloud run services update smartstock-ai --update-env-vars ALLOWED_ORIGINS=...`.

## B. Your laptop + Cloudflare Tunnel (free, no card)

The laptop must stay on and awake during the demo. The address changes each time the tunnel restarts.

```bash
cd ai/service
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
ALLOWED_ORIGINS=https://smartstock-intelligence.k44.workers.dev python -m uvicorn app:app --port 8000
# in a second terminal
cloudflared tunnel --url http://localhost:8000
```

Copy the `https://....trycloudflare.com` address it prints into the app, then press Test.

## C. Hugging Face Space (free, no card, https address that stays the same)

1. huggingface.co > New Space > SDK **Docker** > **Public** (a private Space cannot be called from the phone).
2. On your computer, from the repo root: `sh scripts/make-hf-space.sh ../smartstock-ai-space`
3. Push that folder to the Space (it is a Git repo; `git lfs install` first, the `.onnx` files go through LFS):
   `cd ../smartstock-ai-space && git init && git lfs install && git add . && git commit -m "SmartStock AI" && git remote add space https://huggingface.co/spaces/<you>/<space> && git push -f space HEAD:main`
4. Space > Settings > Variables: `ALLOWED_ORIGINS=https://smartstock-intelligence.k44.workers.dev`
   Do **not** set `AI_SERVICE_KEY` yet: the app does not send the key, so every photo would be refused.
5. When it says Running, the address is `https://<you>-<space>.hf.space`. Paste it in the app (Fresh page > AI service address > Test > Save).

Free Spaces sleep after a while with no visits and take about a minute to wake. Press Test on the demo morning, and again just before the judges arrive.
The models in a public Space can be downloaded by anyone (they are AGPL anyway).

## Before the demo

1. Press Test in the app on the demo phone (shows the model version when connected).
2. Take 3 sample photos (fresh banana, rotten banana, orange) and confirm the results.
3. Keep plan A ready even if you use B, so one address change saves you.

## Licence note

The detector and classifier are Ultralytics YOLO11 (AGPL-3.0). Fine for a university demo; for selling the product, get an Ultralytics enterprise licence or retrain on a permissive model.
