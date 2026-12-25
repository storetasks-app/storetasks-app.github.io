// "Add to home screen": strip, and a sheet that explains it for Android, iPhone and in-app browsers.
import { sheet, toast, icon } from './ui.js';
import { APP_URL } from './config.js';

const DISMISS_KEY = 'st-install-dismissed';
const WEEK = 7 * 86400000;
const ua = navigator.userAgent;

export const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inApp = /FBAN|FBAV|Instagram|Line\/|Snapchat|; wv\)/.test(ua);

// Android Chrome offers its install prompt once; keep it for when the button is tapped.
let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
window.addEventListener('appinstalled', () => { deferred = null; });

const dismissedRecently = () => {
  try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < WEEK; } catch { return false; }
};

export function installStrip() {
  if (isStandalone || dismissedRecently()) return '';
  return `<div class="install-strip" data-install-strip>
    ${icon('M12 4v12M6 10l6 6 6-6M5 20h14', 18)}
    <span class="install-text">Add Store Tasks to your home screen</span>
    <button type="button" class="install-go" data-install>Install</button>
    <button type="button" class="install-x" data-install-dismiss aria-label="Not now">${icon('M6 6l12 12M18 6L6 18', 16)}</button>
  </div>`;
}

export function bindInstall(root) {
  root.querySelector('[data-install]')?.addEventListener('click', () => openInstallSheet());
  root.querySelector('[data-install-dismiss]')?.addEventListener('click', () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode: just hide it */ }
    root.querySelector('[data-install-strip]')?.remove();
  });
}

const CASES = {
  iphone: { title: 'Add it from Safari', action: 'Got it', steps: [
    'Tap the Share button at the bottom of Safari (the square with an arrow).',
    'Scroll down and tap Add to Home Screen.',
    'Tap Add. Store Tasks is now on your home screen.'] },
  inapp: { title: 'Open it in your browser first', action: 'Copy link', steps: [
    "This page opened inside another app, which can't install apps.",
    'Tap the menu (three dots, or the compass icon) and choose Open in Chrome or Open in Safari.',
    'Then tap Install again.'] },
  android: { title: 'Install from Chrome', action: 'Got it', steps: [
    "Tap Chrome's menu (the three dots at the top right).",
    'Tap Install app or Add to Home screen.',
    'Tap Install. Store Tasks is now on your home screen.'] }
};

async function promptInstall() {
  const p = deferred;
  deferred = null;
  await p.prompt();
  await p.userChoice.catch(() => {});
}

async function copyLink() {
  try { await navigator.clipboard.writeText(APP_URL); toast('Link copied'); }
  catch { toast(APP_URL); }
}

export function openInstallSheet() {
  if (deferred) { promptInstall().catch(() => {}); return; }
  const c = CASES[inApp ? 'inapp' : isIOS ? 'iphone' : 'android'];
  const s = sheet(`
    <div style="font-family:Nunito,system-ui,sans-serif;font-weight:800;font-size:20px">${c.title}</div>
    <ol class="steps">${c.steps.map((t) => `<li>${t}</li>`).join('')}</ol>
    <button type="button" class="btn btn-primary btn-big" data-act>${c.action}</button>
    <div style="font-size:13px;color:#636466;text-align:center">Skip for now: it works in the browser too.</div>`);
  s.el.querySelector('[data-act]').addEventListener('click', () => {
    if (inApp) copyLink();
    s.close();
  });
}
