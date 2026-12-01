/* Records a short voice command with the microphone (MediaRecorder), for phones where the browser's own speech
 * recognition is unreliable (iPhone). It stops by itself after a short silence, and releases the microphone at once. */

export const recorderSupported = () =>
  Boolean(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof window !== 'undefined' && window.MediaRecorder);

const TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/aac'];
const SPEECH_LEVEL = 0.02;   // loudness (0..1) that counts as speech
const SILENCE_MS = 1300;     // quiet this long after speech = finished
const MAX_MS = 10000;        // never record longer than this
const MIN_SPEECH_MS = 250;   // shorter noises are not a command

/** Starts recording. Returns { stop() -> Promise<{ blob, heard }> }. onAutoStop() fires when silence or the time limit ends it. */
export async function startRecording({ onAutoStop } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  let ctx = null, timer = null, closed = false;
  const mime = TYPES.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } });
  const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

  let heardMs = 0, lastLoud = 0, started = Date.now(), fired = false;
  const fire = () => { if (!fired) { fired = true; onAutoStop && onAutoStop(); } };
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    const an = ctx.createAnalyser(); an.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    timer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length), now = Date.now();
      if (rms > SPEECH_LEVEL) { heardMs += 100; lastLoud = now; }
      if ((heardMs >= MIN_SPEECH_MS && now - lastLoud > SILENCE_MS) || now - started > MAX_MS) fire();
    }, 100);
  } catch { /* no analyser: the time limit and the tap still end it */ timer = setTimeout(fire, MAX_MS); }

  rec.start();
  const release = () => {
    if (closed) return; closed = true;
    clearInterval(timer); clearTimeout(timer);
    stream.getTracks().forEach((t) => t.stop());
    try { ctx && ctx.close(); } catch { /* already closed */ }
  };
  return {
    stop: () => new Promise((resolve) => {
      const done = () => { release(); resolve({ blob: new Blob(chunks, { type: rec.mimeType || mime || 'audio/mp4' }), heard: heardMs >= MIN_SPEECH_MS }); };
      if (rec.state === 'inactive') return done();
      rec.onstop = done;
      try { rec.stop(); } catch { done(); }
    }),
    cancel: () => { try { rec.state !== 'inactive' && rec.stop(); } catch { /* ignore */ } release(); },
  };
}

/** Blob -> base64 text (no data: prefix). */
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
