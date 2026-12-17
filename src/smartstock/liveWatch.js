// Camera helpers for the Live Watch page. No AI here yet: this only opens a webcam and keeps the screen awake.
export const constraints = (deviceId) => ({
  video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 } } : { width: { ideal: 1280 } },
  audio: false,
});

export const openCamera = (deviceId) => navigator.mediaDevices.getUserMedia(constraints(deviceId));

// Camera names only appear after the browser has allowed the camera once, so call this after openCamera.
export async function listCameras() {
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, name: d.label || `Camera ${i + 1}` }));
}

// shortcut: the lock is dropped when the tab is hidden and not re-taken, keep this tab in front while watching.
export async function keepAwake() {
  try { return (navigator.wakeLock && await navigator.wakeLock.request('screen')) || null; } catch { return null; }
}

export function cameraError(e, L) {
  const n = e && e.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return L('The camera is blocked. Allow camera access for this site in the browser settings, then try again.', 'Kamera disekat. Benarkan akses kamera untuk laman ini dalam tetapan pelayar, kemudian cuba lagi.');
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return L('No camera found. Plug in the webcam, or pick another camera.', 'Kamera tidak dijumpai. Pasang webcam, atau pilih kamera lain.');
  if (n === 'NotReadableError') return L('The camera is busy in another app. Close it there and try again.', 'Kamera sedang digunakan app lain. Tutup di sana dan cuba lagi.');
  return L('The browser could not open the camera.', 'Pelayar tidak dapat buka kamera.');
}
