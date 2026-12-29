// Object detection for Live Watch, running inside the browser (onnxruntime-web) on the laptop that has the webcam.
// shortcut: the runtime comes from jsDelivr and the model from GitHub raw (38 MB, over the 25 MB Cloudflare asset limit; jsDelivr refuses it with 403), so the first start needs internet; the browser keeps them afterwards.
// Two models: the stock COCO detector (80 classes, the default) and our own fruit model (6 classes, fixed 640x640 input, 10 MB so it ships with the site).
// shortcut: the fruit model is trained on a public dataset and has not been measured on our own webcam photos yet; the picker lets us compare the two side by side.
export const ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
export const MODEL_URL = 'https://raw.githubusercontent.com/syhmiiskndr/smartstock-intelligence/main/ai/service/models/detector.onnx';
export const NAMES = ["person", "bicycle", "car", "motorcycle", "airplane", "bus", "train", "truck", "boat", "traffic light", "fire hydrant", "stop sign", "parking meter", "bench", "bird", "cat", "dog", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe", "backpack", "umbrella", "handbag", "tie", "suitcase", "frisbee", "skis", "snowboard", "sports ball", "kite", "baseball bat", "baseball glove", "skateboard", "surfboard", "tennis racket", "bottle", "wine glass", "cup", "fork", "knife", "spoon", "bowl", "banana", "apple", "sandwich", "orange", "broccoli", "carrot", "hot dog", "pizza", "donut", "cake", "chair", "couch", "potted plant", "bed", "dining table", "toilet", "tv", "laptop", "mouse", "remote", "keyboard", "cell phone", "microwave", "oven", "toaster", "sink", "refrigerator", "book", "clock", "vase", "scissors", "teddy bear", "hair drier", "toothbrush"];
export const FRUIT_NAMES = ['apple', 'banana', 'grape', 'orange', 'pineapple', 'watermelon'];
export const FRUIT = new Set(FRUIT_NAMES);
export const MODELS = {
  coco: { url: MODEL_URL, names: NAMES, fixed: false },
  fruit: { url: '/models/fruit_detector.onnx', names: FRUIT_NAMES, fixed: true },
};

const up32 = (n) => Math.ceil(n / 32) * 32;

// Scale the picture to fit `max` and pad it with grey: to a multiple of 32 like the server does, or to exactly max x max for a model with a fixed input.
export function letterbox(w, h, max = 640, fixed = false) {
  const scale = Math.min(max / w, max / h);
  const nw = Math.round(w * scale), nh = Math.round(h * scale);
  const W = fixed ? max : up32(nw), H = fixed ? max : up32(nh);
  return { scale, nw, nh, W, H, padX: Math.floor((W - nw) / 2), padY: Math.floor((H - nh) / 2), w, h };
}

const area = (b) => (b.x2 - b.x1) * (b.y2 - b.y1);
function iouOf(a, b) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (area(a) + area(b) - w * h);
}

// out = the model output, shape [1, 4 + classes, anchors]: box centre x, y, width, height, then one score per class.
// only = optional Set of class names to look for; everything else is ignored (so a cup with a high score cannot hide an orange behind it).
export function decode(out, dims, lb, { conf = 0.35, iou = 0.5, names = NAMES, only = null } = {}) {
  const nc = dims[1] - 4, n = dims[2], found = [];
  const ids = [...Array(nc).keys()].filter((c) => !only || only.has(names[c]));
  for (let i = 0; i < n; i++) {
    let best = -1, score = conf;
    for (const c of ids) { const s = out[(4 + c) * n + i]; if (s > score) { score = s; best = c; } }
    if (best < 0) continue;
    const cx = out[i], cy = out[n + i], w = out[2 * n + i], h = out[3 * n + i];
    found.push({
      x1: Math.max(0, (cx - w / 2 - lb.padX) / lb.scale), y1: Math.max(0, (cy - h / 2 - lb.padY) / lb.scale),
      x2: Math.min(lb.w, (cx + w / 2 - lb.padX) / lb.scale), y2: Math.min(lb.h, (cy + h / 2 - lb.padY) / lb.scale),
      score, cls: best, name: names[best] || String(best),
    });
  }
  found.sort((a, b) => b.score - a.score);
  const keep = [];
  for (const b of found) if (!keep.some((k) => k.cls === b.cls && iouOf(k, b) > iou)) keep.push(b);
  return keep;
}

export const countBy = (boxes) => boxes.reduce((m, b) => { m[b.name] = (m[b.name] || 0) + 1; return m; }, {});

export async function createDetector({ ortBase = ORT_BASE, model = 'coco', size = 640 } = {}) {
  const m = MODELS[model];
  if (!m) throw new Error(`Unknown model: ${model}`);
  const ort = await import(/* @vite-ignore */ `${ortBase}ort.webgpu.min.mjs`);
  ort.env.wasm.wasmPaths = ortBase;
  const res = await fetch(m.url);
  if (!res.ok) throw new Error(`Model download failed (${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 1e6) throw new Error('Model file is missing or broken'); // a missing file on the site comes back as a small web page, not an error
  let backend = 'WebGPU', session;
  try {
    if (!navigator.gpu) throw new Error('no WebGPU');
    session = await ort.InferenceSession.create(bytes, { executionProviders: ['webgpu'] });
  } catch {
    backend = 'CPU';
    session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  }
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  async function detect(video, opts) {
    const lb = letterbox(video.videoWidth, video.videoHeight, size, m.fixed);
    cv.width = lb.W; cv.height = lb.H;
    ctx.fillStyle = '#727272'; ctx.fillRect(0, 0, lb.W, lb.H);
    ctx.drawImage(video, lb.padX, lb.padY, lb.nw, lb.nh);
    const px = ctx.getImageData(0, 0, lb.W, lb.H).data, plane = lb.W * lb.H, data = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i++) { data[i] = px[4 * i] / 255; data[plane + i] = px[4 * i + 1] / 255; data[2 * plane + i] = px[4 * i + 2] / 255; }
    const out = (await session.run({ images: new ort.Tensor('float32', data, [1, 3, lb.H, lb.W]) })).output0;
    return decode(out.data, out.dims, lb, { ...opts, names: m.names });
  }
  return { backend, detect, release: () => session.release() };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Detect again and again on whatever the page shows now. els() returns the current { video, canvas } (the page can redraw itself, so ask each time).
export function startLoop(det, els, onTick, opts = { conf: 0.35, iou: 0.5 }) {
  let on = true;
  (async () => {
    let t0 = performance.now(), n = 0, fps = 0;
    while (on) {
      const { video, canvas } = els();
      if (!video || video.readyState < 2 || !video.videoWidth) { await sleep(150); continue; }
      try {
        const t = performance.now();
        const boxes = await det.detect(video, opts);
        const ms = performance.now() - t;
        if (canvas) draw(canvas, video, boxes);
        n++; const now = performance.now();
        if (now - t0 >= 1000) { fps = (n * 1000) / (now - t0); n = 0; t0 = now; }
        onTick({ boxes, fps, ms });
      } catch (e) { onTick({ err: String((e && e.message) || e) }); on = false; }
      await sleep(0);
    }
  })();
  return () => { on = false; };
}

export function draw(canvas, video, boxes) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (canvas.width !== vw) canvas.width = vw;
  if (canvas.height !== vh) canvas.height = vh;
  const g = canvas.getContext('2d'), lw = Math.max(2, vw / 320), fs = Math.max(12, Math.round(vw / 40));
  g.clearRect(0, 0, vw, vh);
  g.lineWidth = lw; g.font = `600 ${fs}px system-ui, sans-serif`; g.textBaseline = 'top';
  // labels alternate top and bottom from left to right, so neighbours do not overlap
  for (const [i, b] of [...boxes].sort((a, c) => a.x1 - c.x1).entries()) {
    const col = b.state === 'spoiled' ? '#FF6B5E' : b.state === 'check' ? '#FFB340' : FRUIT.has(b.name) ? '#C6F135' : '#FFFFFF';
    g.strokeStyle = col; g.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
    const t = (b.state ? `${b.name}, ${b.state === 'check' ? 'check' : b.state}` : `${b.name} ${Math.round(b.score * 100)}%`) + (b.g ? ` ≈${b.g} g` : ''), tw = g.measureText(t).width + 8;
    g.fillStyle = 'rgba(0,0,0,.65)'; const ty = i % 2 ? b.y2 - fs - 6 : b.y1;
    g.fillRect(b.x1, ty, tw, fs + 6);
    g.fillStyle = col; g.fillText(t, b.x1 + 4, ty + 3);
  }
}
