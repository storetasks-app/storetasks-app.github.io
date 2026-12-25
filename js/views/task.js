// Task detail: #/task/<id>. Status, the ask, team updates, owner actions and history.
import * as media from '../media.js';
import { esc, initials, deptPill, deptColors, STATUS, fmtDue, fmtWhen, toast, sheet, go, backLink, shareText, icon } from '../ui.js';
import { APP_URL, LIMITS, ROLE_LABEL } from '../config.js';

let R = null; // screen root
let C = null; // latest ctx
// Screen state that must survive a redraw: open editors, uploads, the recorder, history rows.
const S = { taskId: null, editAsk: false, editUpd: null, busy: '', recorder: null, sheets: 0, hist: null };

const ROLE_COLORS = { leader: ['#EEE9FB', '#5B3FB5'], admin: ['#DCE8F6', '#124A87'] };
const PHONE = 'M4 5h16v11H9l-5 4z';

// ---------- small helpers ----------
const task = () => C.store.task(C.params[0]);
const isEditing = () => S.editAsk || S.editUpd || S.busy || S.recorder || S.sheets > 0;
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

// ---------- people ----------
function avatarColors(p) {
  if (!p) return ['#EEF0F3', '#3D3E40'];
  return ROLE_COLORS[p.role] || deptColors(C.store.dept(p.department_id));
}

function roleTag(p) {
  if (!p || !ROLE_COLORS[p.role]) return '';
  const label = p.name === 'IT' ? 'IT' : p.role === 'admin' ? 'Store manager' : 'Leader';
  const [bg, fg] = ROLE_COLORS[p.role];
  return `<span class="t-tag" style="background:${bg};color:${fg}">${label}</span>`;
}

const avatar = (p) => {
  const [bg, fg] = avatarColors(p);
  return `<span class="av" style="background:${bg};color:${fg}">${esc(initials(p?.name))}</span>`;
};

// ---------- media pieces ----------
const photoHtml = (u) => `<button class="t-thumb" data-act="view" data-path="${esc(u.media_path)}" aria-label="Open photo">
  <img data-thumb="${esc(u.thumb_path || u.media_path)}" alt="Photo"></button>`;

const voiceHtml = (u) => `<div class="t-voice"><audio controls preload="none" data-audio="${esc(u.media_path)}"></audio>
  <span class="muted">${u.duration_s ? fmtDur(u.duration_s) : ''}</span></div>`;

const mediaHtml = (u) => (u.kind === 'photo' ? photoHtml(u) : u.kind === 'voice' ? voiceHtml(u) : '');

// Fills thumbnails and audio sources after the markup is on screen. Anything missing stays a grey box.
function hydrate() {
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
  const back = C.role === 'dept_manager' ? backLink('#/my', 'My tasks') : backLink('#/board', 'Board');
  return `<div class="row">${back}<span class="spacer"></span>${deptPill(C.store.dept(t.department_id))}</div>
    <h1 class="h1 t-title">${esc(t.title)}</h1>`;
}

function statusHtml(t) {
  const owner = C.store.person(t.owner_id);
  const mine = C.store.can.work(t);
  const btns = Object.entries(STATUS).map(([k, label]) =>
    `<button class="status-btn ${t.status === k ? 'on' : ''}" data-act="status" data-s="${k}" aria-pressed="${t.status === k}" ${mine ? '' : 'disabled'}>${label}</button>`).join('');
  return `<div class="card t-card">
    <div class="kv"><span>Owner</span><span>${esc(owner?.name || 'No owner')}</span></div>
    <div class="kv"><span>Due</span><span>${esc(fmtDue(t))}</span></div>
    <div class="grid3 t-pad">${btns}</div>
    ${t.status === 'done' ? '<div class="t-done">Done. Clears automatically after a day.</div>' : ''}
  </div>`;
}

// ---------- the ask ----------
function askBodyHtml(t) {
  if (S.editAsk) {
    return `<label class="field"><span class="visually-hidden">The ask</span><textarea data-ask-edit>${esc(t.ask_text || '')}</textarea></label>
      <div class="row"><button class="btn btn-primary" data-act="ask-save">Save</button><button class="btn" data-act="ask-cancel">Cancel</button></div>`;
  }
  return t.ask_text ? `<p class="t-text">${esc(t.ask_text)}</p>` : '<p class="muted">No written ask yet.</p>';
}

function askMediaHtml(t) {
  const items = C.store.updatesFor(t.id).filter((u) => u.is_ask && u.kind !== 'note');
  return items.map((u) => `<div class="t-ask-media">${mediaHtml(u)}${C.store.can.assign
    ? `<button class="btn-text red t-small" data-act="remove" data-id="${esc(u.id)}" data-who="ask">Remove</button>` : ''}</div>`).join('');
}

function askAddHtml(t) {
  if (!C.store.can.assign) return '';
  const full = C.store.photoCount(t.id) >= LIMITS.photosPerTask;
  return `<div class="grid2"><button class="btn" data-act="photo" data-ask="1" ${full || S.busy ? 'disabled' : ''}>+ Photo</button>
    <button class="btn" data-act="voice" data-ask="1" ${S.busy ? 'disabled' : ''}>+ Voice</button></div>`;
}

function askHtml(t) {
  const author = C.store.person(t.created_by);
  const edit = C.store.can.assign && !S.editAsk ? '<button class="btn-text" data-act="ask-edit">Edit</button>' : '';
  return `<div class="ask"><div class="row"><span class="label t-ask-label">The ask</span><span class="spacer"></span>${edit}</div>
    <div class="row">${avatar(author)}<div class="t-who"><b>${esc(author?.name || 'Someone')}</b>
      <span class="sub">${esc(author ? ROLE_LABEL[author.role] : '')} · ${esc(fmtWhen(t.created_at))}</span></div></div>
    ${askBodyHtml(t)}${askMediaHtml(t)}${askAddHtml(t)}</div>`;
}

// ---------- updates ----------
function updateActions(u) {
  const mine = u.author_id === C.me.id;
  const del = (label) => `<button class="btn-text red t-small" data-act="remove" data-id="${esc(u.id)}">${label}</button>`;
  if (mine) {
    const edit = u.kind === 'note' || u.body ? `<button class="btn-text t-small" data-act="upd-edit" data-id="${esc(u.id)}">Edit</button>` : '';
    return edit + del('Delete');
  }
  return C.store.can.assign ? del('Remove') : '';
}

function updateBodyHtml(u) {
  if (S.editUpd === u.id) {
    return `<label class="field"><span class="visually-hidden">Edit update</span><textarea data-upd-edit>${esc(u.body || '')}</textarea></label>
      <div class="row"><button class="btn btn-primary" data-act="upd-save" data-id="${esc(u.id)}">Save</button><button class="btn" data-act="upd-cancel">Cancel</button></div>`;
  }
  return u.body ? `<p class="t-text">${esc(u.body)}</p>` : '';
}

function updateHtml(u) {
  const p = C.store.person(u.author_id);
  return `<div class="t-update"><div>${avatar(p)}</div><div class="t-upd-main">
    <div class="row t-upd-head"><b>${esc(p?.name || 'Someone')}</b>${roleTag(p)}
      <span class="sub">· ${esc(fmtWhen(u.created_at))}${u.edited_at ? ' · edited' : ''}</span><span class="spacer"></span>${updateActions(u)}</div>
    ${mediaHtml(u)}${updateBodyHtml(u)}</div></div>`;
}

function addButtonsHtml(t) {
  const n = C.store.photoCount(t.id);
  const full = n >= LIMITS.photosPerTask;
  const off = S.busy ? 'disabled' : '';
  const photoLabel = S.busy === 'photo' ? (S.progress || 'Uploading…') : full ? `Photo limit reached · ${n} of ${LIMITS.photosPerTask}` : `+ Photo · ${n} of ${LIMITS.photosPerTask}`;
  return `<div class="grid2 t-add">
    <button class="btn t-wide" data-act="photo" ${full || S.busy ? 'disabled' : ''}>${photoLabel}</button>
    ${full ? `<div class="t-wide t-limit">Photo limit reached. Delete one to add another.</div>` : ''}
    <button class="btn" data-act="voice" ${off}>${S.busy === 'voice' ? 'Uploading…' : '+ Voice'}</button>
    <button class="btn" data-act="note" ${off}>+ Note</button></div>`;
}

function updatesHtml(t) {
  const list = C.store.updatesFor(t.id).filter((u) => !u.is_ask);
  return `<div class="card"><div class="row"><span class="label">Updates from the team</span><span class="spacer"></span><span class="sub">${list.length}</span></div>
    ${list.map(updateHtml).join('')}${C.store.can.work(t) ? addButtonsHtml(t) : ''}</div>`;
}

// ---------- owner actions ----------
function assignHtml(t) {
  const owner = C.store.person(t.owner_id);
  return `<div class="stack">
    <button class="btn btn-primary btn-big" data-act="text">${icon(PHONE, 20)}Text it to ${esc(firstName(owner) || 'the owner')}</button>
    <div class="grid2"><button class="btn" data-act="reassign">Reassign</button><button class="btn" data-act="due">Change due date</button></div></div>`;
}

const adminHtml = () => `<div class="stack">
  <button class="btn btn-danger" data-act="delete">Delete task</button></div>`;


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
const notFound = () => `<div class="screen pad stack">${backLink(C.role === 'dept_manager' ? '#/my' : '#/board', C.role === 'dept_manager' ? 'My tasks' : 'Board')}
  <h1 class="h2">Task not found</h1>
  <p class="lead">This task isn't here anymore. Done tasks are cleared the day after they're finished, and deleted tasks go to the store manager's Recently deleted.</p></div>`;

function pageHtml(t) {
  const { can } = C.store;
  return `<div class="screen"><div class="pad stack t-page">${headHtml(t)}${statusHtml(t)}${askHtml(t)}${updatesHtml(t)}
    ${can.assign ? assignHtml(t) : ''}${can.admin ? adminHtml() : ''}
    <div class="card"><div class="label t-hist-title">History</div><div data-history>${historyRows()}</div></div></div></div>`;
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
async function addPhoto(isAsk) {
  const id = task().id;
  const room = LIMITS.photosPerTask - C.store.photoCount(id);
  let files = [];
  try { files = await media.pickPhotos(); } catch (e) { toast(e.message); return; }
  if (!files.length) return;
  if (files.length > room) toast(`Only ${room} more photo${room === 1 ? '' : 's'} fit on this task. Adding the first ${room}.`);
  files = files.slice(0, room);
  S.busy = 'photo';
  for (let i = 0; i < files.length; i++) {
    S.progress = files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : 'Uploading…';
    draw();
    const ok = await run((async () => {
      const { media_path, thumb_path } = await media.uploadPhoto(id, files[i]);
      await C.store.addUpdate({ task_id: id, kind: 'photo', media_path, thumb_path, is_ask: !!isAsk });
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
function reassignSheet() {
  const t = task(), { store } = C;
  const ownerOpts = reassignees().map((p) => `<option value="${esc(p.id)}" ${p.id === t.owner_id ? 'selected' : ''}>${esc(p.name)}${p.department_id ? ' · ' + esc(store.dept(p.department_id)?.name || '') : ''}</option>`).join('');
  const s = openSheet(`<h2 class="h2">Reassign</h2>
    <label class="field">Owner<select data-owner><option value="">No owner</option>${ownerOpts}</select></label>
    <button class="btn btn-primary btn-big" data-save>Save</button><button class="btn" data-close>Cancel</button>`);
  const owner = s.el.querySelector('[data-owner]');
  if (!t.owner_id) owner.value = '';
  s.el.querySelector('[data-save]').addEventListener('click', () => saveReassign(s, owner.value));
}

async function saveReassign(s, ownerVal) {
  const t = task();
  const owner = reassignees().find((p) => String(p.id) === ownerVal);
  const department_id = owner?.role === 'dept_manager' && owner.department_id != null ? owner.department_id : t.department_id;
  if (await run(C.store.editTask(t.id, { owner_id: owner ? owner.id : null, department_id }), 'Reassigned')) s.close();
  draw();
}

const localInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function dueSheet() {
  const t = task();
  const s = openSheet(`<h2 class="h2">Change due date</h2><label class="field">Due<input type="datetime-local" data-due value="${localInput(t.due_at)}"></label>
    <button class="btn btn-primary btn-big" data-save>Save</button>${t.due_at ? '<button class="btn btn-danger" data-clear>Clear due date</button>' : ''}<button class="btn" data-close>Cancel</button>`);
  const input = s.el.querySelector('[data-due]');
  const apply = async (due_at) => { if (await run(C.store.editTask(t.id, { due_at }), 'Due date updated')) s.close(); draw(); };
  s.el.querySelector('[data-save]').addEventListener('click', () => {
    if (!input.value) { toast('Pick a date and time.'); return; }
    apply(new Date(input.value).toISOString());
  });
  s.el.querySelector('[data-clear]')?.addEventListener('click', () => apply(null));
}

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
  const { act, id, s, path, ask } = b.dataset;
  const table = {
    status: () => setStatus(s),
    'ask-edit': () => { S.editAsk = true; draw(); R.querySelector('[data-ask-edit]')?.focus(); },
    'ask-save': saveAsk,
    'ask-cancel': () => { S.editAsk = false; draw(); },
    'upd-edit': () => { S.editUpd = id; draw(); R.querySelector('[data-upd-edit]')?.focus(); },
    'upd-save': () => saveUpdate(id),
    'upd-cancel': () => { S.editUpd = null; draw(); },
    remove: () => removeUpdate(id, b.dataset.who === 'ask'),
    view: () => viewPhoto(path),
    photo: () => addPhoto(!!ask), voice: () => voiceSheet(!!ask), note: noteSheet,
    text: textIt, reassign: reassignSheet, due: dueSheet, delete: deleteTask
  };
  table[act]?.();
}

// ---------- screen ----------
const screen = {
  render(root, ctx) {
    R = root; C = ctx;
    if (S.taskId !== ctx.params[0]) Object.assign(S, { taskId: ctx.params[0], editAsk: false, editUpd: null, hist: null });
    const t = task();
    root.onclick = onClick;
    if (!t || t.deleted_at) { root.innerHTML = notFound(); return; }
    root.innerHTML = pageHtml(t);
    hydrate();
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
