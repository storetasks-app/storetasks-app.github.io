// Photos (shrink + thumbnail) and voice notes (record + upload).
import { store } from './store.js';
import { LIMITS } from './config.js';

// ---------------- photos ----------------
// Opens the camera or photo picker. Resolves a File, or null if the person cancels.
// Opens the camera or photo library. Resolves with an array of chosen files ([] if cancelled).
// No focus-based guessing: on iPhone the page regains focus while photos are still being
// prepared, which used to look like a cancel.
export function pickPhotos({ multiple = true } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    input.style.display = 'none';
    const finish = (files) => { input.remove(); resolve(files); };
    input.addEventListener('change', () => finish([...(input.files || [])]));
    input.addEventListener('cancel', () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

export async function pickPhoto() { return (await pickPhotos({ multiple: false }))[0] || null; }

async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch { throw new Error('That photo could not be opened. Try another one.'); }
    finally { URL.revokeObjectURL(url); }
  }
}

const sizeOf = (src) => [src.naturalWidth || src.width, src.naturalHeight || src.height];

// The size an image becomes when its longest edge is capped at `max` (never enlarged).
export function fitSize(w, h, max) {
  const scale = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

function toJpeg(src, max, quality) {
  const [w, h] = fitSize(...sizeOf(src), max);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src, 0, 0, w, h);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not shrink that photo.'))), 'image/jpeg', quality));
}

// Shrinks to ~1600px (about 300 KB) plus a 320px thumbnail, uploads both.
export async function uploadPhoto(taskId, file) {
  const src = await decode(file);
  try {
    let full = await toJpeg(src, 1600, 0.75);
    if (full.size > 600 * 1024) full = await toJpeg(src, 1600, 0.6);
    const thumb = await toJpeg(src, 320, 0.7);
    const base = `${taskId}/${crypto.randomUUID()}`;
    const media_path = await store.upload(`${base}.jpg`, full, 'image/jpeg');
    const thumb_path = await store.upload(`${base}_t.jpg`, thumb, 'image/jpeg');
    return { media_path, thumb_path };
  } finally { src.close?.(); }
}

// Fills an <img> from storage. Without a link (demo or offline) it shows a grey placeholder.
export async function attachImage(img, path) {
  const url = await store.mediaUrl(path);
  if (url) { img.classList.remove('media-missing'); img.src = url; return; }
  img.classList.add('media-missing');
  img.alt = 'Photo not available';
}

export const audioUrl = (path) => store.mediaUrl(path);

// ---------------- voice ----------------
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac'];
const pickMime = () => (window.MediaRecorder ? MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) : null) || '';

async function openMic() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Voice notes are not supported on this browser.');
  try { return await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) {
    if (e.name === 'NotFoundError') throw new Error('No microphone found on this phone.');
    throw new Error("Microphone permission is off. Turn it on in your phone's settings.");
  }
}

// Starts recording. onTick(elapsedSec, remainingSec) runs every second; stops itself at LIMITS.voiceSeconds.
export async function startVoice({ onTick } = {}) {
  const stream = await openMic();
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
  let rec;
  try { const type = pickMime(); rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined); }
  catch { stopTracks(); throw new Error('Voice notes are not supported on this browser.'); }

  const chunks = [];
  const started = Date.now();
  let cancelled = false, timer = null;
  const mime = (rec.mimeType || pickMime() || 'audio/webm').split(';')[0];

  const done = new Promise((resolve, reject) => {
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    rec.onerror = () => { clearInterval(timer); stopTracks(); reject(new Error('Recording failed. Try again.')); };
    rec.onstop = () => {
      clearInterval(timer); stopTracks();
      if (cancelled) { resolve(null); return; }
      const duration_s = Math.min(LIMITS.voiceSeconds, Math.max(1, Math.round((Date.now() - started) / 1000)));
      resolve({ blob: new Blob(chunks, { type: mime }), mime, duration_s });
    };
  });

  const stop = () => { if (rec.state !== 'inactive') rec.stop(); return done; };
  timer = setInterval(() => {
    const elapsed = Math.min(LIMITS.voiceSeconds, Math.floor((Date.now() - started) / 1000));
    onTick?.(elapsed, LIMITS.voiceSeconds - elapsed);
    if (elapsed >= LIMITS.voiceSeconds) stop();
  }, 1000);
  rec.start();
  return { stop, done, cancel() { cancelled = true; if (rec.state !== 'inactive') rec.stop(); else stopTracks(); } };
}

export async function uploadVoice(taskId, { blob, mime }) {
  const type = mime === 'audio/aac' ? 'audio/mp4' : mime;
  const ext = type === 'audio/webm' ? 'webm' : 'm4a';
  return store.upload(`${taskId}/${crypto.randomUUID()}.${ext}`, blob, type);
}
