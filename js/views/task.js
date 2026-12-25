// Task detail: #/task/<id>. Status, the ask, team updates, owner actions and history.
import * as media from '../media.js';
import { defaultDue } from '../parse.js';
import { esc, deptPill, STATUS, fmtDue, dueBucket, fmtWhen, toast, sheet, go, backLink, backToList, shareText, icon, ICONS, actionMenu } from '../ui.js';
import { APP_URL, LIMITS, ROLE_LABEL } from '../config.js';

let R = null; // screen root
let C = null; // latest ctx
// Screen state that must survive a redraw: open editors, uploads, the recorder, history rows.
const S = { taskId: null, editAsk: false, editUpd: null, busy: '', recorder: null, sheets: 0, hist: null, histOpen: false };

const ROLE_COLORS = { leader: ['#EEE9FB', '#5B3FB5'], admin: ['#DCE8F6', '#124A87'] };

// ---------- small helpers ----------
const task = () => C.store.task(C.params[0]);
// ---------- photo checker (temporary) ----------
// Turned on by opening the app with ?debug=1 (stays on for that tab). Lists each photo step on screen.
const DEBUG = (() => { try { if (/[?&]debug=1/.test(location.search)) sessionStorage.setItem('st-debug', '1'); return sessionStorage.getItem('st-debug') === '1'; } catch { return false; } })();
const LOG = [];
function dbg(msg) {
  if (!DEBUG) return;
  const d = new Date();
  LOG.push(`${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}  ${msg}`);
  const box = document.getElementById('st-debug');
  if (box) box.textContent = LOG.slice(-25).join('\n');
}
const describe = (el) => el ? `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''}` : 'nothing';
// Three ways of asking for photos, to see which one Safari hands over. Each logs only; nothing is uploaded.
const TESTS = [
  ['A', 'Images, several', 'accept="image/*" multiple'],
  ['B', 'Images, one', 'accept="image/*"'],
  ['C', 'Any file', '']
];
function debugBoxHtml() {
  if (!DEBUG) return '';
  const btns = TESTS.map(([k, label, attrs]) => `<span class="btn t-photo t-test">${k}: ${label}<input type="file" ${attrs} class="t-photo-input" data-test="${k}"></span>`).join('');
  return `<div class="t-tests">${btns}</div><pre id="st-debug" class="t-debug">${esc(LOG.slice(-25).join('\n') || 'Photo checker on. Tap Photo, or try A, B and C.')}</pre>`;
}
function debugTests() {
  if (!DEBUG) return;
  R.querySelectorAll('[data-test]').forEach((input) => {
    const k = input.dataset.test;
    input.addEventListener('click', () => { S.pickingAt = Date.now(); dbg(`${k}: tapped`); watchLate(input, k); });
    input.addEventListener('cancel', () => { S.pickingAt = 0; dbg(`${k}: closed with nothing`); });
    input.addEventListener('input', () => dbg(`${k}: input event, ${input.files?.length || 0} file(s)`));
    input.addEventListener('change', () => {
      S.pickingAt = 0;
      const f = [...(input.files || [])];
      dbg(`${k}: GOT ${f.length}: ${f.map((x) => `${x.name} ${x.type || 'no type'} ${Math.round(x.size / 1024)} KB`).join(', ')}`);
      input.value = '';
    });
  });
}
// If Safari is slow converting the photo, it may arrive late: check the box a few times after returning.
function watchLate(input, k) {
  const check = (sec) => setTimeout(() => dbg(`${k}: after ${sec}s, box holds ${input.files?.length || 0} file(s)${document.body.contains(input) ? '' : ' (button was replaced)'}`), sec * 1000);
  const onVisible = () => { if (document.visibilityState !== 'visible') return; document.removeEventListener('visibilitychange', onVisible); [1, 4, 10].forEach(check); };
  document.addEventListener('visibilitychange', onVisible);
}
function debugWatch() {
  if (!DEBUG || debugWatch.on) return;
  debugWatch.on = true;
  dbg(`${/iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : 'Other'} · ${matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'home-screen app' : 'browser tab'} · ${navigator.userAgent.match(/OS [\d_]+/)?.[0] || ''} ${navigator.userAgent.match(/Version\/[\d.]+/)?.[0] || ''}`);
  const near = (e) => e.target.closest?.('.t-add');
  for (const type of ['touchstart', 'pointerdown', 'click']) {
    document.addEventListener(type, (e) => { if (near(e)) dbg(`${type} on ${describe(e.target)}`); }, true);
  }
  document.addEventListener('visibilitychange', () => dbg(`page ${document.visibilityState}`));
  addEventListener('error', (e) => dbg(`ERROR ${e.message}`));
  addEventListener('unhandledrejection', (e) => dbg(`ERROR ${e.reason?.message || e.reason}`));
}
function debugInspect() {
  if (!DEBUG) return;
  const input = R.querySelector('[data-photo-input]');
  if (!input) { dbg('No Photo button on this task (not yours, or uploading)'); return; }
  const r = input.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  dbg(`Photo box ${Math.round(r.width)}x${Math.round(r.height)} · disabled=${input.disabled} · on top: ${describe(top)}`);
}

// picking: the photo library is open. Safari backgrounds the page meanwhile, and a redraw then would
// replace the Photo button and drop the chosen photos. Expires after 2 minutes in case the picker is cancelled.
const picking = () => S.pickingAt && Date.now() - S.pickingAt < 120000;
const isEditing = () => S.editAsk || S.editUpd || S.busy || S.recorder || S.sheets > 0 || picking();
const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const firstName = (p) => (p?.name || '').split(' ')[0];
const draw = () => { if (R && C) screen.render(R, C); };

async function run(promise, okMsg) {
  try { await promise; if (okMsg) toast(okMsg); return true; } catch (e) { toast(e.message || 'Something went wrong.'); return false; }
}

function openSheet(html, { onClose } = {}) {
  S.sheets++;
  return sheet(html, { onClose: () => { S.sheets--; onClose?.(); } });
}

function confirmSheet({ title, body, ok, danger }, onOk) {
  const s = openSheet(`<h2 class="h2">${esc(title)}</h2><p class="lead">${esc(body)}</p>
    <button class="btn btn-big ${danger ? 'btn-danger-solid' : 'btn-primary'}" data-ok>${esc(ok)}</button>
    <button class="btn" data-close>Cancel</button>`);
  s.el.querySelector('[data-ok]').addEventListener('click', () => { s.close(); onOk(); });
}

// ---------- media pieces ----------
const photoHtml = (u) => `<button class="t-thumb" data-act="view" data-path="${esc(u.media_path)}" aria-label="Open photo">
  <img data-thumb="${esc(u.thumb_path || u.media_path)}" alt="Photo"></button>`;

const voiceHtml = (u) => `<div class="t-voice"><audio controls preload="none" data-audio="${esc(u.media_path)}"></audio>
  <span class="muted">${u.duration_s ? fmtDur(u.duration_s) : ''}</span></div>`;

const mediaHtml = (u) => (u.kind === 'photo' ? photoHtml(u) : u.kind === 'voice' ? voiceHtml(u) : '');

// Fills thumbnails and audio sources after the markup is on screen. Anything missing stays a grey box.
function hydrate() {
  // Each Photo button gets its own handler, so the photos still arrive even if the screen was redrawn meanwhile.
  R.querySelectorAll('[data-photo-input]').forEach((input) => {
    input.addEventListener('click', () => { S.pickingAt = Date.now(); dbg('Photo box tapped: library should open'); if (DEBUG) watchLate(input, 'Photo'); });
    input.addEventListener('input', () => dbg(`Photo: input event, ${input.files?.length || 0} file(s)`));
    input.addEventListener('cancel', () => { S.pickingAt = 0; dbg('Library closed with no photo'); });
    input.addEventListener('change', () => {
      S.pickingAt = 0;
      const files = [...(input.files || [])];
      dbg(`Got ${files.length} photo(s): ${files.map((f) => `${f.type || 'no type'} ${Math.round(f.size / 1024)} KB`).join(', ')}`);
      input.value = '';
      addPhotos(files);
    });
  });
  R.querySelectorAll('img[data-thumb]').forEach((img) => {
    img.addEventListener('error', () => img.classList.add('t-missing'));
    try { Promise.resolve(media.attachImage(img, img.dataset.thumb)).catch(() => img.classList.add('t-missing')); } catch { img.classList.add('t-missing'); }
  });
  R.querySelectorAll('audio[data-audio]').forEach(async (a) => {
    let url = null;
    try { url = await media.audioUrl(a.dataset.audio); } catch { /* shown as unavailable below */ }
    if (url) a.src = url; else a.replaceWith(Object.assign(document.createElement('span'), { className: 'muted', textContent: 'Voice note unavailable right now' }));
  });
}

// ---------- top and status ----------
function headHtml(t) {
  const { can } = C.store;
  const owner = C.store.person(t.owner_id);
  const text = can.assign && owner ? `<button class="btn t-textbtn" data-act="text">${icon(ICONS.phone, 18)}Text ${esc(owner.name === 'Store manager' ? 'Ziggy' : firstName(owner))}</button>` : '';
  const trash = can.admin ? `<button class="icon-btn t-trash" data-act="delete" aria-label="Delete task">${icon(ICONS.trash, 22)}</button>` : '';
  return `<div class="row">${backToList(C.role)}<span class="spacer"></span>${text}${trash}</div>`;
}

function titleHtml(t) {
  const owner = C.store.person(t.owner_id);
  const late = dueBucket(t) === 'o';
  return `<div class="t-title-block">${deptPill(C.store.dept(t.department_id))}
    <h1 class="h1 t-title">${esc(t.title)}</h1>
    <div class="sub">${ownerHtml(t, owner)} · ${dueHtml(t, late)}</div></div>`;
}

// Store manager and leaders tap the owner or due date to change it in place.
// A see-through phone picker sits on top of the text, so it looks like plain text with a small arrow.
const CARET = '<svg class="t-caret" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function ownerHtml(t, owner) {
  const name = esc(owner?.name || 'No owner');
  if (!C.store.can.assign) return name;
  const opts = reassignees().map((p) => `<option value="${esc(p.id)}" ${p.id === t.owner_id ? 'selected' : ''}>${esc(p.name)}${p.department_id ? ' · ' + esc(C.store.dept(p.department_id)?.name || '') : ''}</option>`).join('');
  return `<span class="t-inline">${name}${CARET}<select data-inline="owner" aria-label="Change owner"><option value="" ${t.owner_id ? '' : 'selected'}>No owner</option>${opts}</select></span>`;
}

function dueHtml(t, late) {
  const text = `<span class="${late ? 'late' : ''}">${esc(t.due_at ? fmtDue(t) : 'No due date')}</span>`;
  if (!C.store.can.assign) return text;
  return `<span class="t-inline">${text}${CARET}<input type="datetime-local" data-inline="due" value="${localInput(t.due_at || defaultDue())}" aria-label="Change due date"></span>`;
}

async function saveInline(el) {
  const t = task();
  if (el.dataset.inline === 'owner') {
    const owner = reassignees().find((p) => String(p.id) === el.value);
    if ((owner?.id ?? null) === (t.owner_id ?? null)) return;
    const department_id = owner?.role === 'dept_manager' && owner.department_id != null ? owner.department_id : t.department_id;
    await run(C.store.editTask(t.id, { owner_id: owner ? owner.id : null, department_id }), 'Reassigned');
  } else {
    const due_at = el.value ? new Date(el.value).toISOString() : null;
    if (due_at === (t.due_at ? new Date(t.due_at).toISOString() : null)) return;
    await run(C.store.editTask(t.id, { due_at }), due_at ? 'Due date updated' : 'Due date cleared');
  }
  draw();
}

function statusHtml(t) {
  const can = C.store.can.work(t);
  const btns = Object.entries(STATUS).map(([k, label]) =>
    `<button class="${t.status === k ? 'on' : ''}" data-act="status" data-s="${k}" aria-pressed="${t.status === k}" ${can ? '' : 'disabled'}>${label}</button>`).join('');
  return `<div><div class="seg ${can ? '' : 't-off'}">${btns}</div>
    ${t.status === 'done' ? '<p class="muted t-done">Done. Clears automatically after a day.</p>' : ''}</div>`;
}

// ---------- the ask ----------
function askBodyHtml(t) {
  if (S.editAsk) {
    return `<label class="field"><span class="visually-hidden">The ask</span><textarea data-ask-edit>${esc(t.ask_text || '')}</textarea></label>
      <div class="row"><button class="btn" data-act="ask-save">Save</button><button class="btn-text" data-act="ask-cancel">Cancel</button></div>`;
  }
  if (!t.ask_text) return '';
  return C.store.can.assign
    ? `<button class="t-text t-ask-tap" data-act="edit-ask" aria-label="Edit the ask">${esc(t.ask_text)}</button>`
    : `<p class="t-text">${esc(t.ask_text)}</p>`;
}

function askMediaHtml(t) {
  const items = C.store.updatesFor(t.id).filter((u) => u.is_ask && u.kind !== 'note');
  const rm = (u) => (C.store.can.assign ? `<button class="icon-btn" data-act="item-menu" data-id="${esc(u.id)}" aria-label="Options">${icon(ICONS.more, 20)}</button>` : '');
  const photos = items.filter((u) => u.kind === 'photo').map(photoHtml).join('');
  const voices = items.filter((u) => u.kind === 'voice').map((u) => `<div class="row">${voiceHtml(u)}${rm(u)}</div>`).join('');
  return { items, html: `${photos ? `<div class="t-photos">${photos}</div>` : ''}${voices}` };
}

function askHtml(t) {
  const media = askMediaHtml(t);
  if (!t.ask_text && !media.items.length && !S.editAsk) {
    return C.store.can.assign ? `<button class="btn-text t-add-ask" data-act="edit-ask">+ Add the ask</button>` : '';
  }
  const edit = C.store.can.assign && !S.editAsk ? `<span class="spacer"></span><button class="btn-text t-edit" data-act="edit-ask">Edit</button>` : '';
  return `<div class="ask"><div class="row"><span class="section-title t-sec">The ask</span>${edit}</div>${askBodyHtml(t)}${media.html}</div>`;
}

// ---------- updates ----------
const roleText = (p) => (!p || !ROLE_COLORS[p.role] ? '' : p.name === 'IT' ? 'IT' : p.role === 'admin' ? 'Store manager' : 'Leader');

function updateMenuBtn(u) {
  const mine = u.author_id === C.me.id;
  if (!mine && !C.store.can.assign) return '';
  return `<button class="icon-btn t-more" data-act="item-menu" data-id="${esc(u.id)}" aria-label="Options">${icon(ICONS.more, 20)}</button>`;
}

function updateBodyHtml(u) {
  if (S.editUpd === u.id) {
    return `<label class="field"><span class="visually-hidden">Edit update</span><textarea data-upd-edit>${esc(u.body || '')}</textarea></label>
      <div class="row"><button class="btn" data-act="upd-save" data-id="${esc(u.id)}">Save</button><button class="btn-text" data-act="upd-cancel">Cancel</button></div>`;
  }
  return u.body ? `<p class="t-text">${esc(u.body)}</p>` : '';
}

function updateHtml(u) {
  const p = C.store.person(u.author_id);
  const tag = roleText(p) === p?.name ? '' : roleText(p);
  return `<div class="t-update"><div class="t-upd-main">
    <div class="row t-upd-head"><b>${esc(p?.name || 'Someone')}</b>${tag ? `<span class="sub">${tag}</span>` : ''}
      <span class="sub">· ${esc(fmtWhen(u.created_at))}${u.edited_at ? ' · edited' : ''}</span><span class="spacer"></span>${updateMenuBtn(u)}</div>
    ${mediaHtml(u)}${updateBodyHtml(u)}</div></div>`;
}

function addBarHtml(t) {
  if (S.busy) return `<p class="muted t-progress">${esc(S.busy === 'photo' ? (S.progress || 'Uploading…') : 'Uploading…')}</p>`;
  const n = C.store.photoCount(t.id), full = n >= LIMITS.photosPerTask;
  // An invisible file box covers the whole Photo button, so the finger lands on it directly.
  // iPhone Safari ignored both a code-opened picker and a tap passed through a <label>.
  return `<div class="t-add"><span class="btn t-photo ${full ? 't-disabled' : ''}">${icon(ICONS.camera, 20)}Photo${n >= 4 ? ` <span class="sub">${n}/${LIMITS.photosPerTask}</span>` : ''}
      <input type="file" accept="image/*" multiple class="t-photo-input" data-photo-input aria-label="Add photos" ${full ? 'disabled' : ''}></span>
    <button class="btn" data-act="voice">${icon(ICONS.mic, 20)}Voice</button>
    <button class="btn" data-act="note">${icon(ICONS.note, 20)}Note</button></div>`;
}

function updatesHtml(t) {
  const list = C.store.updatesFor(t.id).filter((u) => !u.is_ask);
  const head = `<div class="row"><span class="section-title t-sec">Updates${list.length ? ` · ${list.length}` : ''}</span><span class="spacer"></span>
    <button class="btn-text t-edit" data-act="hist">${S.histOpen ? 'Hide history' : 'History'}</button></div>`;
  return `<div>${head}${S.histOpen ? `<div class="t-history" data-history>${historyRows()}</div>` : ''}
    ${list.length ? `<div class="t-timeline">${list.map(updateHtml).join('')}</div>` : '<p class="muted t-empty">No updates yet.</p>'}
    ${C.store.can.work(t) ? addBarHtml(t) : ''}</div>`;
}

// ---------- menus ----------
function itemMenu(id) {
  const u = C.store.updatesFor(task().id).find((x) => String(x.id) === String(id));
  if (!u) return;
  const mine = u.author_id === C.me.id;
  const items = [];
  if (mine && !u.is_ask && (u.kind === 'note' || u.body)) items.push({ label: 'Edit', onClick: () => { S.editUpd = u.id; draw(); R.querySelector('[data-upd-edit]')?.focus(); } });
  if (mine || C.store.can.assign) items.push({ label: mine && !u.is_ask ? 'Delete' : 'Remove', red: true, onClick: () => removeUpdate(u.id, !!u.is_ask) });
  if (items.length) actionMenu(items);
}


// ---------- history ----------
// Turns one history row into a plain sentence. Task edits compare before/after and name
// every field that changed, e.g. "Riley reassigned it from Blake to Avery and changed the due date to Tue 3:00 PM".
const KIND = { note: 'a note', photo: 'a photo', voice: 'a voice note' };
const nameOf = (id) => C.store.person(id)?.name;

function taskChanges(b, a) {
  if (!b || !a) return [];
  const out = [];
  if (a.title !== b.title) out.push(`renamed it to “${a.title}”`);
  if (a.owner_id !== b.owner_id) out.push(a.owner_id ? `reassigned it${nameOf(b.owner_id) ? ` from ${nameOf(b.owner_id)}` : ''} to ${nameOf(a.owner_id) || 'someone'}` : 'removed the owner');
  if (a.department_id !== b.department_id) out.push(`moved it to ${C.store.dept(a.department_id)?.name || 'no department'}`);
  if (a.due_at !== b.due_at) out.push(a.due_at ? `changed the due date to ${fmtWhen(a.due_at)}` : 'removed the due date');
  if (a.ask_text !== b.ask_text) out.push(b.ask_text ? 'updated the ask' : 'wrote the ask');
  return out;
}

const joinAnd = (parts) => (parts.length < 2 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);

function historyLine(row) {
  const who = nameOf(row.actor_id) || 'Someone';
  const kind = KIND[row.after?.kind] || 'an update';
  const author = row.after?.author_id && row.after.author_id !== row.actor_id ? `${nameOf(row.after.author_id) || 'someone'}’s ` : '';
  switch (row.action) {
    case 'created': return `${who} created it${nameOf(row.after?.owner_id) ? ` for ${nameOf(row.after.owner_id)}` : ''}`;
    case 'status': return `${who} moved it to ${STATUS[row.after?.status] || 'a new status'}`;
    case 'deleted': return `${who} deleted the task`;
    case 'restored': return `${who} restored the task`;
    case 'added_note': case 'added_photo': case 'added_voice': return `${who} added ${row.after?.is_ask ? `${kind} to the ask` : kind}`;
    case 'edited_update': return `${who} edited ${author ? author + (row.after?.kind || 'update') : 'their ' + (row.after?.kind || 'update')}`;
    case 'removed_update': return `${who} removed ${author ? author + (row.after?.kind || 'update') : kind}`;
    default: {
      const parts = taskChanges(row.before, row.after);
      return parts.length ? `${who} ${joinAnd(parts)}` : `${who} edited the task`;
    }
  }
}

function historyRows() {
  const rows = (S.hist?.id === C.params[0] ? S.hist.rows : null);
  if (!rows) return '<p class="muted t-hist-row">Loading…</p>';
  if (!rows.length) return '<p class="muted t-hist-row">Nothing yet.</p>';
  return rows.filter((r) => r.at).map((r) => `<div class="t-hist-row"><span>${esc(historyLine(r))}</span><span class="sub">${esc(fmtWhen(r.at))}</span></div>`).join('');
}

async function loadHistory(id) {
  try {
    const rows = await C.store.history(id);
    S.hist = { id, rows };
  } catch { S.hist = { id, rows: [] }; }
  const el = R?.querySelector('[data-history]');
  if (el && C.params[0] === id) el.innerHTML = historyRows();
}

// ---------- page ----------
const notFound = () => `<div class="screen pad stack">${backToList(C.role)}
  <h1 class="h2">Task not found</h1>
  <p class="lead">This task isn't here anymore. Done tasks are cleared the day after they're finished, and deleted tasks go to the store manager's Recently deleted.</p></div>`;

function pageHtml(t) {
  return `<div class="screen"><div class="pad stack t-page">${headHtml(t)}${titleHtml(t)}${statusHtml(t)}${askHtml(t)}${updatesHtml(t)}${debugBoxHtml()}</div></div>`;
}

// ---------- actions ----------
const setStatus = async (s) => { await run(C.store.setStatus(task().id, s)); draw(); };

async function saveAsk() {
  const text = R.querySelector('[data-ask-edit]').value.trim();
  if (await run(C.store.editTask(task().id, { ask_text: text || null }))) S.editAsk = false;
  draw();
}

async function saveUpdate(id) {
  const body = R.querySelector('[data-upd-edit]').value.trim();
  if (!body) { toast('Write something first.'); return; }
  await run(C.store.editUpdate(id, body));
  S.editUpd = null;
  draw();
}

function removeUpdate(id, ask) {
  confirmSheet({ title: ask ? 'Remove this from the ask?' : 'Delete this update?', body: 'It will be removed for everyone.', ok: ask ? 'Remove' : 'Delete', danger: true },
    async () => { await run(C.store.removeUpdate(id)); draw(); });
}

// Pick one or more photos and upload them one at a time, up to the 6-per-task limit.
async function addPhotos(files, isAsk = false) {
  const id = task().id;
  const room = LIMITS.photosPerTask - C.store.photoCount(id);
  if (!files.length) return;
  if (files.length > room) toast(`Only ${room} more photo${room === 1 ? '' : 's'} fit on this task. Adding the first ${room}.`);
  files = files.slice(0, room);
  S.busy = 'photo';
  for (let i = 0; i < files.length; i++) {
    S.progress = files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : 'Uploading…';
    draw();
    const ok = await run((async () => {
      try {
        dbg(`Photo ${i + 1}: shrinking and uploading`);
        const { media_path, thumb_path } = await media.uploadPhoto(id, files[i]);
        dbg(`Photo ${i + 1}: uploaded`);
        await C.store.addUpdate({ task_id: id, kind: 'photo', media_path, thumb_path, is_ask: !!isAsk });
        dbg(`Photo ${i + 1}: posted`);
      } catch (e) { dbg(`Photo ${i + 1} FAILED: ${e.message || e}`); throw e; }
    })());
    if (!ok) break;
  }
  S.busy = ''; S.progress = ''; draw();
}

function noteSheet() {
  const id = task().id;
  const s = openSheet(`<h2 class="h2">Add a note</h2><label class="field"><span class="visually-hidden">Note</span><textarea data-note placeholder="What's happening?"></textarea></label>
    <button class="btn btn-primary btn-big" data-post disabled>Post</button><button class="btn" data-close>Cancel</button>`);
  const box = s.el.querySelector('[data-note]'), post = s.el.querySelector('[data-post]');
  box.addEventListener('input', () => { post.disabled = !box.value.trim(); });
  post.addEventListener('click', async () => {
    const body = box.value.trim();
    s.close();
    await run(C.store.addUpdate({ task_id: id, kind: 'note', body }));
    draw();
  });
  box.focus();
}

// ---------- voice recording ----------
async function voiceSheet(isAsk) {
  const id = task().id;
  let rec;
  try { rec = await media.startVoice({ onTick: (el, left) => tick(el, left) }); } catch (e) { toast(e.message || 'Can\'t use the microphone.'); return; }
  S.recorder = rec;
  let cancelled = false;
  const s = openSheet(`<h2 class="h2">Recording…</h2><div class="t-timer" data-timer>0:00</div><div class="t-countdown" data-left></div>
    <button class="btn btn-danger-solid btn-big" data-stop>Stop and post</button><button class="btn" data-cancel>Cancel</button>`,
  { onClose: () => { if (S.recorder) { cancelled = true; rec.cancel(); S.recorder = null; } } });
  s.el.querySelector('[data-stop]').addEventListener('click', () => rec.stop().catch(() => {}));
  s.el.querySelector('[data-cancel]').addEventListener('click', () => s.close());
  rec.done.then((res) => { if (!cancelled) postVoice(id, res, s, isAsk); }).catch(() => {});
}

function tick(elapsed, left) {
  const t = document.querySelector('[data-timer]'), l = document.querySelector('[data-left]');
  if (t) t.textContent = fmtDur(elapsed);
  if (l) l.textContent = left <= LIMITS.voiceCountdown ? `Stops in ${left}s` : '';
}

async function postVoice(id, res, s, isAsk) {
  S.recorder = null;
  s.close();
  S.busy = 'voice'; draw();
  await run((async () => {
    const media_path = await media.uploadVoice(id, { blob: res.blob, mime: res.mime });
    await C.store.addUpdate({ task_id: id, kind: 'voice', media_path, duration_s: Math.max(1, Math.round(res.duration_s)), is_ask: !!isAsk });
  })());
  S.busy = ''; draw();
}

// ---------- sheets: view photo, reassign, due date, delete ----------
function viewPhoto(path) {
  const s = openSheet(`<div class="t-full"><img alt="Photo"></div><button class="btn" data-close>Close</button>`);
  const img = s.el.querySelector('img');
  img.addEventListener('error', () => img.classList.add('t-missing'));
  try { Promise.resolve(media.attachImage(img, path)).catch(() => img.classList.add('t-missing')); } catch { img.classList.add('t-missing'); }
}

const reassignees = () => C.store.activePeople().filter(() => true);

// Reassign: pick a new owner. A department manager brings their department with them;
// anyone else (leaders, admins) keeps the task in its current department.
const localInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function deleteTask() {
  const t = task();
  confirmSheet({ title: 'Delete this task?', body: 'It goes to Recently deleted for 30 days.', ok: 'Delete task', danger: true }, async () => {
    if (await run(C.store.deleteTask(t.id))) { go('#/board'); toast('Task deleted. Find it in Recently deleted.'); }
  });
}

function textIt() {
  const t = task();
  shareText(`${t.title} — due ${fmtDue(t)}. ${APP_URL}#/task/${t.id}`);
}

// ---------- click routing ----------
function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const { act, id, s, path } = b.dataset;
  const table = {
    status: () => setStatus(s),
    'ask-save': saveAsk,
    'ask-cancel': () => { S.editAsk = false; draw(); },
    'upd-save': () => saveUpdate(id),
    'upd-cancel': () => { S.editUpd = null; draw(); },
    view: () => viewPhoto(path),
    voice: () => voiceSheet(false), note: noteSheet,
    text: textIt, delete: deleteTask,
    'edit-ask': () => { S.editAsk = true; draw(); R.querySelector('[data-ask-edit]')?.focus(); }, 'item-menu': () => itemMenu(id), hist: () => { S.histOpen = !S.histOpen; draw(); }
  };
  table[act]?.();
}

// ---------- screen ----------
const screen = {
  render(root, ctx) {
    R = root; C = ctx;
    if (S.taskId !== ctx.params[0]) Object.assign(S, { taskId: ctx.params[0], editAsk: false, editUpd: null, hist: null, histOpen: false });
    const t = task();
    root.onclick = onClick;
    root.onchange = (e) => { if (e.target.dataset.inline) saveInline(e.target); };
    if (!t || t.deleted_at) { root.innerHTML = notFound(); return; }
    root.innerHTML = pageHtml(t);
    hydrate();
    debugWatch(); debugInspect(); debugTests();
    loadHistory(t.id);
  },
  // Live updates: never redraw while someone is typing, recording or has a sheet open.
  update(root, ctx) {
    R = root; C = ctx;
    if (isEditing()) return;
    this.render(root, ctx);
  }
};

export default screen;
