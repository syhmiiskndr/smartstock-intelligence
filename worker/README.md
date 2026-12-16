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

## Voice recording for iPhone (`/api/transcribe`)
iPhone browsers (Safari and Chrome both use Apple's engine) can only run the built-in speech recognition once per page, then hear nothing. So on iPhone/iPad the app records a short command (it stops by itself after a short silence, at most 10 s), sends it here, and `@cf/openai/whisper-large-v3-turbo` turns it into text. The text then goes through the same rules and confirm steps as typed commands.
- Same sign-in rule as `/api/understand`; audio up to about 1 MB; not stored by us.
- The app also sends the company's product names as a hint, so names are spelled right.
- Android and computers keep using the browser's own recognition. To try the recording path on any device, add `?stt=whisper` to the address.
- Cost is about US$0.0005 per audio minute; usage shows in the Workers AI dashboard.

## Backup photo check with Claude (`/api/vision`)
The Fresh page asks our own model (`ai/service`) first. Only when it says "check needed", finds no fruit, or cannot be reached, the app sends a smaller copy of the photo (1024 px) here, and Claude answers: fruit, fresh / semi / rotten, how many pieces, and the usual weight of one piece. If Claude is also unavailable, the app shows "Please check it yourself" with manual stock-in and waste buttons, so the system still works with no AI at all.
- Same sign-in rule as the other routes. The Anthropic key is a Worker secret and never reaches the browser.
- Set the key once: `npx wrangler secret put ANTHROPIC_API_KEY` (create the key at console.anthropic.com > API keys). Without it the route answers 503 and the app goes straight to manual entry.
- Model: `claude-opus-5-5` at low effort, with refusal fallback on. To change it, set a variable `CLAUDE_MODEL` on the Worker.
- Cost is per photo and only for the photos our own model is unsure about; set a monthly spend limit in the Anthropic console before the demo.
- Test without Cloudflare or a key: `node worker/test/vision.test.mjs`
