// Freshness for Live Watch: each detected apple or orange is cut out of the camera picture and judged by the same
// classifier the AI service uses, here in the browser.
// shortcut: trained on close-up photos and not measured on webcam crops; public/models/freshness_cls.onnx is a copy of
// ai/service/models/freshness_cls.onnx (a test keeps them identical).
import { ORT_BASE } from './detector.js';

const LABELS = ['fresh_apple', 'fresh_banana', 'fresh_orange', 'rotten_apple', 'rotten_banana', 'rotten_orange'];
const SIZE = 224, PAD = 0.08; // same crop as the server: 8% around the box, then the centre square

export function cropSquare(b, vw, vh) {
  const px = (b.x2 - b.x1) * PAD, py = (b.y2 - b.y1) * PAD;
  const x1 = Math.max(0, b.x1 - px), y1 = Math.max(0, b.y1 - py), x2 = Math.min(vw, b.x2 + px), y2 = Math.min(vh, b.y2 + py);
  const s = Math.min(x2 - x1, y2 - y1);
  return { x: (x1 + x2 - s) / 2, y: (y1 + y2 - s) / 2, s };
}

/** ripeness hint (0..1) from the centre of the crop, so the background stays out. Apple: how vivid the colour is.
 *  Orange: how deep the tone is (yellow-orange 50 deg = 0, dark orange 30 deg = 1); oranges are all about equally vivid. */
export function ripeness(px, size, name) {
  let sat = 0, hue = 0, n = 0;
  for (let y = 0; y < size; y += 4) for (let x = 0; x < size; x += 4) {
    if (Math.hypot(x - size / 2, y - size / 2) > size * 0.3) continue;
    const i = 4 * (y * size + x), r = px[i], g = px[i + 1], b = px[i + 2];
    const hi = Math.max(r, g, b), d = hi - Math.min(r, g, b);
    sat += hi ? d / hi : 0; n++;
    if (d) hue += hi === r ? (60 * (g - b) / d + 360) % 360 : hi === g ? 60 * (b - r) / d + 120 : 60 * (r - g) / d + 240;
  }
  const v = !n ? 0 : name === 'orange' ? (50 - hue / n) / 20 : (sat / n - 0.35) / 0.5;
  return Math.min(1, Math.max(0, v));
}

/** spoiled only when the model clearly leans that way, so one doubtful frame does not raise an alarm. */
export function verdict(probs, fruit) {
  const f = probs[LABELS.indexOf(`fresh_${fruit}`)] || 0, r = probs[LABELS.indexOf(`rotten_${fruit}`)] || 0;
  if (!(f + r > 0)) return '';
  const share = r / (f + r);
  return share >= 0.8 ? 'spoiled' : share > 0.5 ? 'check' : 'fresh';
}

export async function createJudge({ ortBase = ORT_BASE, url = '/models/freshness_cls.onnx' } = {}) {
  const ort = await import(/* @vite-ignore */ `${ortBase}ort.webgpu.min.mjs`);
  ort.env.wasm.wasmPaths = ortBase;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Model download failed (${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 1e6) throw new Error('Model file is missing or broken');
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const n = SIZE * SIZE;
  return async function judge(video, boxes) {
    for (const b of boxes) {
      const c = cropSquare(b, video.videoWidth, video.videoHeight);
      ctx.drawImage(video, c.x, c.y, c.s, c.s, 0, 0, SIZE, SIZE);
      const px = ctx.getImageData(0, 0, SIZE, SIZE).data, data = new Float32Array(3 * n);
      for (let i = 0; i < n; i++) { data[i] = px[4 * i] / 255; data[n + i] = px[4 * i + 1] / 255; data[2 * n + i] = px[4 * i + 2] / 255; }
      b.col = ripeness(px, SIZE, b.name);
      const out = await session.run({ images: new ort.Tensor('float32', data, [1, 3, SIZE, SIZE]) });
      b.state = verdict(out.output0.data, b.name);
    }
    return boxes;
  };
}
