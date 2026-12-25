// Start-up, invite claiming and the screen router.
//
// Screens live in js/views/<name>.js and export default { render(root, ctx), update?(root, ctx) }.
// render() draws the whole screen into root. update() runs when data changes (live updates);
// if a screen has no update(), render() runs again. Screens with text boxes should provide
// update() so typing isn't wiped by a live update.

import { store } from './store.js';
import { esc, toast, navBadge } from './ui.js';
import { welcomeNote } from './views/welcome.js';

const root = document.getElementById('app');
const ROUTES = {
  inbox: { view: 'inbox', need: 'assign' }, my: { view: 'mytasks' }, board: { view: 'board' }, list: { view: 'list' }, task: { view: 'task' },
  add: { view: 'add', need: 'assign' }, share: { view: 'share', need: 'assign' }, people: { view: 'people', need: 'admin' },
  welcome: { view: 'welcome' }
};
const home = () => (store.me?.role === 'dept_manager' ? '#/my' : '#/inbox');
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let current = null; // { name, view, params }

async function route() {
  if (!store.me) return;
  const [name, ...params] = location.hash.replace(/^#\/?/, '').split('/');
  const r = ROUTES[name];
  if (!r || (r.need && !store.can[r.need])) { location.replace(home()); return; }
  const mod = await import(`./views/${r.view}.js`);
  root.onclick = root.oninput = root.onchange = root.onsubmit = null; // previous screen's handlers
  current = { name, view: mod.default, params };
  if (['inbox', 'my', 'board', 'list'].includes(name)) sessionStorage.setItem('st-back', location.hash);
  window.scrollTo(0, 0);
  draw(true);
}

function draw(full) {
  if (!current) return;
  const ctx = { store, params: current.params, role: store.me.role, me: store.me.person };
  try {
    if (!full && current.view.update) current.view.update(root, ctx);
    else current.view.render(root, ctx);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="screen pad"><h1 class="h1">Something went wrong</h1><p class="muted">${esc(e.message)}</p><a class="btn btn-primary" href="${home()}">Go back</a></div>`;
  }
  navBadge(store.unreadCount());
  offlineBanner();
}

function offlineBanner() {
  document.querySelector('.offline')?.remove();
  if (store.state.online || store.state.demo) return;
  const b = document.createElement('div');
  b.className = 'offline';
  b.textContent = 'No signal. Status changes and notes will send when you’re back online.';
  document.body.prepend(b);
}

// ---------- screens shown before someone is signed in ----------
function screen(title, body) {
  root.innerHTML = `<div class="screen pad center-col"><div class="brand"><span class="brand-mark">✓</span>Store Tasks</div><h1 class="h1">${title}</h1>${body}</div>`;
}

const parseToken = (v) => (String(v).match(/invite=([a-f0-9]{16,})/i) || String(v).match(/^\s*([a-f0-9]{32,})\s*$/i) || [])[1];
const SHARE_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Share"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>';

function needsInvite() {
  if (!(isIOS && standalone)) {
    screen('Ask for your invite link', '<p class="lead">Store Tasks works by personal invite. Ask the store manager to text you your link, then tap it.</p>');
    return;
  }
  // Home-screen app on iPhone: one tap to paste the link copied in Safari.
  screen('Paste your invite', `
    <p class="lead">You copied your invite link in Safari. Tap below and choose <b>Paste</b> if your iPhone asks.</p>
    <button class="btn btn-primary btn-big" id="paste">Paste my invite</button>
    <details class="paste-manual"><summary class="btn btn-text">Paste didn’t work?</summary>
      <label class="field">Invite link<input id="inv" inputmode="url" autocomplete="off" placeholder="Press and hold here, then Paste"></label>
      <button class="btn btn-outline" id="go">Join</button>
      <p class="muted">Lost the link? Open the text from the store manager and tap it again, or ask them to resend it.</p>
    </details>`);
  root.querySelector('#paste').addEventListener('click', async () => {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch { /* blocked: fall back to the field */ }
    const t = parseToken(text);
    if (t) { claim(t); return; }
    root.querySelector('.paste-manual').open = true;
    root.querySelector('#inv').focus();
    toast('No invite link found to paste. Paste it in the box instead.');
  });
  root.querySelector('#go').addEventListener('click', () => {
    const t = parseToken(root.querySelector('#inv').value);
    if (t) claim(t); else toast('That doesn’t look like an invite link.');
  });
}

function signedOutScreen() {
  screen('You’re signed out', `<p class="lead">This phone no longer has access. That happens when the store manager removes you, or sends your invite to a new phone.</p><p class="muted">If that’s a mistake, ask the store manager for a new invite link.</p>`);
}

// iPhone home-screen apps don't share sign-in with Safari. The invite isn't used up until it's
// claimed, so we offer two choices: install first (recommended), or just use Safari.
// The store manager's welcome note goes here, on the first screen, so the #/welcome screen is skipped later.
// The first name comes from the link (&n=, added by the People screen); older links say "Hi there".
function iosSetup(token) {
  const link = `${location.origin}${location.pathname}?invite=${token}`;
  const first = (new URLSearchParams(location.search).get('n') || '').trim().slice(0, 30) || 'there';
  root.innerHTML = `
    <div class="screen pad wl">
      <div class="brand"><span class="brand-mark">✓</span>Store Tasks</div>
      ${welcomeNote(first)}
      <div class="wl-buttons">
        <button class="btn btn-primary btn-big" id="home">Add to Home Screen <span class="rec">Recommended</span></button>
        <button class="btn btn-outline btn-big" id="here">Use it in Safari</button>
      </div>
    </div>`;
  root.querySelector('#home').addEventListener('click', async () => {
    let copied = true;
    try { await navigator.clipboard.writeText(link); } catch { copied = false; }
    iosSteps(token, link, copied);
  });
  root.querySelector('#here').addEventListener('click', () => claim(token));
}

function iosSteps(token, link, copied) {
  screen('Add it to your home screen', `
    <p class="lead">${copied ? 'Your invite link is copied. ' : ''}Now:</p>
    <ol class="steps ios-steps">
      <li>Tap the Share button ${SHARE_ICON} at the bottom of Safari.</li>
      <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
      <li>Open <b>Store Tasks</b> from your home screen and tap <b>Paste my invite</b>.</li>
    </ol>
    ${copied ? '' : '<button class="btn btn-outline" id="copy">Copy my invite link</button>'}
    <button class="btn btn-text" id="here">Changed your mind? Use it in Safari</button>`);
  root.querySelector('#copy')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { prompt('Copy this link:', link); }
  });
  root.querySelector('#here').addEventListener('click', () => claim(token));
}

async function claim(token) {
  screen('Joining…', '<p class="muted">One moment.</p>');
  try {
    await store.claimInvite(token);
    // iPhone people already saw the welcome note on the first screen (iosSetup), so they go straight home.
    history.replaceState(null, '', location.pathname + (isIOS ? home() : '#/welcome'));
    route();
  } catch (e) {
    screen('That link didn’t work', `<p class="lead">${esc(e.message)}</p>`);
  }
}

// ---------- start ----------
async function start() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') registerUpdates();
  const token = new URLSearchParams(location.search).get('invite');
  let status;
  try { status = await store.init(); } catch (e) {
    console.error(e);
    status = store.me ? 'ok' : 'error';
  }
  store.on(() => {
    if (store.state.signedOut) { current = null; signedOutScreen(); return; }
    if (current) draw(false);
  });

  // Already signed in on this phone (e.g. reloading, or tapping the invite text again):
  // ignore the link instead of trying to use it a second time.
  if (token && status === 'ok') history.replaceState(null, '', location.pathname + location.hash);
  else if (token && !store.state.demo) {
    if (isIOS && !standalone) { iosSetup(token); return; }
    claim(token); return;
  }
  if (status === 'error') { screen('Can’t connect', '<p class="lead">Check your signal and reopen the app.</p>'); return; }
  if (status === 'signed-out') { signedOutScreen(); return; }
  if (status === 'needs-invite') { needsInvite(); return; }
  if (!location.hash || location.hash === '#/') location.replace(home());
  route();
}
window.addEventListener('hashchange', () => { if (store.me) route(); });
start();

// Updates: check whenever the app comes back to the front (home-screen apps are rarely reopened from scratch),
// and switch to the new version as soon as it's ready, unless someone is mid-typing.
function registerUpdates() {
  const hadWorker = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadWorker || reloaded) return; // first install: nothing old to replace
    const typing = document.activeElement?.matches('input, textarea, select');
    if (typing) { addEventListener('blur', () => location.reload(), { once: true, capture: true }); return; }
    reloaded = true;
    location.reload();
  });
}
