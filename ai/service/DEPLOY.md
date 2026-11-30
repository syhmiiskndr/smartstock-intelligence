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

## Before the demo

1. Press Test in the app on the demo phone (shows the model version when connected).
2. Take 3 sample photos (fresh banana, rotten banana, orange) and confirm the results.
3. Keep plan A ready even if you use B, so one address change saves you.

## Licence note

The detector and classifier are Ultralytics YOLO11 (AGPL-3.0). Fine for a university demo; for selling the product, get an Ultralytics enterprise licence or retrain on a permissive model.
