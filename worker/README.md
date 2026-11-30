# Worker: voice understanding (`/api/understand`)

The word rules in the app handle clear commands for free. When they do not understand, the app sends the sentence plus **that company's own product list** to this Worker, which asks a Cloudflare Workers AI model what was meant (usage, receive, order, waste, stock question, open a screen, daily briefing). So a chicken seller or a fish seller works without any keyword list.

## Safety
- Only signed-in users of this Supabase project can call it (their access token is checked with Supabase). Strangers cannot spend the AI allowance.
- The model only answers with a structured intent. The Worker and the app both re-check it: the product must exist in the list, quantity must be a positive number, the screen must be a real one.
- Nothing is changed by the model. Every stock change still goes through the normal confirm step (and approval rules).
- If the AI is unavailable or the free daily allowance is used up, the app shows its normal "not sure" message.

## Set up
Nothing to configure in the dashboard: `wrangler.jsonc` already has the AI binding and the Supabase address, and the existing build (`npm run build`) + deploy (`npx wrangler deploy`) pick up `worker/index.js`.
- Model: `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. To change it, set a variable `AI_MODEL` on the Worker (Settings > Variables).
- Usage and the daily free allowance: Cloudflare dashboard > Workers AI.
- Using a different Supabase project (dev vs production)? Change `SUPABASE_URL` in `wrangler.jsonc`.

## Test without Cloudflare
```
node worker/test/worker.test.mjs
```
Uses a fake AI and a fake Supabase check; covers sign-in rules, bad model output, and size limits.
