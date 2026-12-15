// Draws 4 candidate pictures for each demo fruit with Workers AI (same model and prompt as the app's Generate button).
// Run once on your own computer (Node 18+, from the repo root), then send the demo-stickers folder back for picking:
//   CLOUDFLARE_ACCOUNT_ID=xxx CLOUDFLARE_API_TOKEN=yyy node scripts/gen-demo-stickers.mjs [FR-ORG FR-MNG ...]
// With skus after the command only those fruits are drawn again (6 candidates each).
// Cost: about 40 images, roughly 2,500 of the 10,000 free neurons for the day. Never paste the token anywhere.
import { mkdir, writeFile } from 'node:fs/promises';
import { IMAGE_MODEL, imagePrompt } from '../worker/itemImage.js';

const id = process.env.CLOUDFLARE_ACCOUNT_ID, token = process.env.CLOUDFLARE_API_TOKEN;
if (!id || !token) { console.error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN first.'); process.exit(1); }

// the sku is the file name; the English name gives the model a clearer picture than the Malay one
const fruits = { 'FR-APL': 'Fuji apple', 'FR-ORG': 'orange', // no brand names: the model draws the logo 'FR-BNN': 'banana', 'FR-WML': 'watermelon', 'FR-PPY': 'papaya',
  'FR-MNG': 'mango', 'FR-GRP': 'one bunch of red grapes', 'FR-STR': 'strawberry', 'FR-PNP': 'pineapple', 'FR-GVA': 'guava' };

const only = process.argv.slice(2), many = only.length ? 6 : 4;
await mkdir('demo-stickers', { recursive: true });
for (const [sku, name] of Object.entries(fruits).filter(([k]) => !only.length || only.includes(k))) {
  for (let n = 1; n <= many; n++) {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${id}/ai/run/${IMAGE_MODEL}`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: imagePrompt(name), steps: 4 }) });
    const j = await r.json().catch(() => null), b64 = j?.result?.image;
    if (!r.ok || !b64) { console.error(`${sku} #${n} failed:`, r.status, JSON.stringify(j?.errors ?? j)); continue; }
    await writeFile(`demo-stickers/${sku}-${n}.jpg`, Buffer.from(b64, 'base64'));
    console.log('saved', sku, n);
  }
}
