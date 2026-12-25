// #/people (admins only): add, invite, edit and remove people; restore deleted tasks.
import { esc, toast, sheet, actionMenu, bottomNav, shareText, initials, deptColors, fmtWhen, fmtDue, icon, ICONS } from '../ui.js';

const GROUPS = [
  { role: 'admin', name: 'Admins', av: ['#DCE8F6', '#124A87'] },
  { role: 'leader', name: 'Assistant store leaders', av: ['#EEE9FB', '#5B3FB5'] },
  { role: 'dept_manager', name: 'Department managers', av: null }
];
let currentCtx = null;
let currentRoot = null;
let submitting = false; // one add at a time: the keyboard's Go key and the button can both submit
const latestInvite = new Map(); // person id -> newest invite row, filled async
// A sheet that redraws the screen when it closes, so changes made while it was open show up.
const openSheet = (html) => sheet(html, { onClose: () => { if (currentRoot && !document.querySelector('.sheet-backdrop #a-name')) draw(currentRoot, currentCtx); } });
const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';
const inviteMsg = (name, url) => `Hi ${first(name)}, here's your link to Store Tasks: ${url} — it works once, on your phone.`;
const sheetOpen = () => !!document.querySelector('.sheet-backdrop');

const deptOptions = (store, selected) => store.state.departments
  .map((d) => `<option value="${esc(d.id)}" ${String(d.id) === String(selected) ? 'selected' : ''}>${esc(d.name)}</option>`).join('');

function personRole(store, p) {
  if (p.role === 'dept_manager') return store.dept(p.department_id)?.name || '';
  if (p.role === 'admin') return p.name === 'IT' ? 'Backup admin' : 'Store manager';
  return '';
}

// Second line: role text plus invite status (status text fills in once invites load).
function subHtml(store, p, me) {
  const role = personRole(store, p);
  const st = p.id === me.id ? { text: 'You', cls: '' } : inviteStatus(latestInvite.get(p.id));
  const status = st ? `<span class="pp-st ${st.cls}">${esc(st.text)}</span>` : '';
  return `${esc(role)}${role && status ? ' · ' : ''}${status}`;
}

function personRow(store, p, g, me) {
  const [bg, fg] = g.av || deptColors(store.dept(p.department_id));
  return `
    <button class="list-row pp-row" data-person="${esc(p.id)}">
      <span class="av" style="background:${bg};color:${fg}">${esc(initials(p.name))}</span>
      <span class="pp-info">
        <span class="pp-name">${esc(p.name)}</span>
        <span class="pp-sub" data-sub="${esc(p.id)}">${subHtml(store, p, me)}</span>
      </span>
      <span class="pp-chev">${icon(ICONS.chevron, 18)}</span>
    </button>`;
}

function groupHtml(store, g, me) {
  const people = store.state.people.filter((p) => p.active && p.role === g.role);
  if (!people.length) return '';
  return `
    <div class="section-title">${esc(g.name)}</div>
    <div class="card flush">${people.map((p) => personRow(store, p, g, me)).join('')}</div>`;
}

function deletedHtml(store) {
  const tasks = store.deletedTasks().sort((a, b) => new Date(b.deleted_at) - new Date(a.deleted_at));
  if (!tasks.length) return '';
  const rows = tasks.map((t) => `
    <div class="list-row pp-del">
      <span class="pp-info"><span class="pp-name">${esc(t.title)}</span><span class="pp-sub">Deleted ${esc(fmtWhen(t.deleted_at))}</span></span>
      <button class="btn pp-btn" data-restore="${esc(t.id)}">Restore</button>
    </div>`).join('');
  return `<div class="section-title">Recently deleted</div><div class="card flush">${rows}</div>`;
}

function addFormHtml(store) {
  return `
    <h2 class="h2">Add person</h2>
    <form class="pp-add" id="addform" autocomplete="off">
      <label class="field">Name<input id="a-name" required></label>
      <label class="field">Role<select id="a-role"><option value="dept_manager">Department manager</option><option value="leader">Assistant store leader</option></select></label>
      <label class="field">Department<select id="a-dept">${deptOptions(store)}</select></label>
      <button class="btn btn-primary btn-big" id="a-go" type="submit">Add person</button>
    </form>`;
}

function draw(root, ctx) {
  const { store, me, role } = ctx;
  root.innerHTML = `
    <div class="screen pad pp">
      <div class="row"><h1 class="h1">People</h1><span class="spacer"></span><button class="btn btn-primary" id="toggle">Add</button></div>
      ${GROUPS.map((g) => groupHtml(store, g, me)).join('')}
      ${deletedHtml(store)}
    </div>
    ${bottomNav(role, 'people')}`;
  root.querySelector('#toggle').addEventListener('click', () => openAddSheet(root, store));
  bindRows(root, ctx);
  loadInvites(root, ctx);
}

// ---------- add form (in a sheet) ----------
function syncAddForm(el) {
  const leader = el.querySelector('#a-role').value === 'leader';
  const dept = el.querySelector('#a-dept');
  dept.disabled = leader;
  if (leader) dept.innerHTML = '<option value="">None: leaders have no department</option>';
  const name = el.querySelector('#a-name').value.trim();
  el.querySelector('#a-go').textContent = `Add ${name ? first(name) : 'person'}`;
}

function openAddSheet(root, store) {
  const s = openSheet(addFormHtml(store));
  const form = s.el.querySelector('#addform');
  form.querySelector('#a-role').addEventListener('change', () => {
    const dept = form.querySelector('#a-dept');
    if (form.querySelector('#a-role').value === 'dept_manager' && dept.disabled) dept.innerHTML = deptOptions(store);
    syncAddForm(form);
  });
  form.querySelector('#a-name').addEventListener('input', () => syncAddForm(form));
  form.addEventListener('submit', (e) => { e.preventDefault(); submitAdd(store, form, s); });
  syncAddForm(form);
  form.querySelector('#a-name').focus();
}

async function submitAdd(store, form, s) {
  if (submitting) return;
  const name = form.querySelector('#a-name').value.trim();
  const role = form.querySelector('#a-role').value;
  if (!name) { toast('Enter a name first.'); return; }
  const same = store.activePeople().find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (same && !confirm(`${same.name} is already on the team. Add another person with the same name?`)) return;
  const btn = form.querySelector('#a-go');
  submitting = true; btn.disabled = true;
  try {
    const dept = form.querySelector('#a-dept').value;
    const { url } = await store.addPerson({ name, role, department_id: role === 'leader' ? null : (store.dept(dept)?.id ?? dept) });
    s.close();
    inviteReadySheet(name, url);
  } catch (e) { toast(e.message); btn.disabled = false; }
  finally { submitting = false; }
}

// Step 2 of adding someone (and of Text invite / New phone): send the link.
// The phone's share menu only opens straight from a tap, so after saving we offer a button for it.
// Tapping outside doesn't close it; skipping takes a deliberate "I'll text later".
function inviteReadySheet(name, url) {
  url += `&n=${encodeURIComponent(first(name))}`; // the iPhone first screen greets them by name
  const s = sheet(`<h2 class="h2">Text ${esc(first(name))} their invite</h2>
    <button class="btn btn-primary btn-big" data-go>Text invite</button>
    <button class="btn" data-copy>Copy link</button>
    <button class="btn btn-text" data-close>I'll text later</button>`, { sticky: true });
  const later = s.el.querySelector('[data-close]');
  s.el.querySelector('[data-go]').addEventListener('click', async () => {
    if (await shareText(inviteMsg(name, url))) { s.close(); toast(`Invite sent to ${first(name)}`); }
  });
  s.el.querySelector('[data-copy]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { prompt('Copy this link:', url); }
    later.textContent = 'Done';
  });
}

// ---------- invite status ----------
const DAY = 86400000;
function inviteStatus(inv, now = Date.now()) {
  if (!inv) return null;
  if (inv.claimed_at) return { text: 'Joined', cls: '', joined: true };
  const left = Math.ceil((new Date(inv.expires_at) - now) / DAY);
  if (left > 0) return { text: `Invite ready · ${left} day${left === 1 ? '' : 's'} left`, cls: 'warn' };
  return { text: 'Invite expired', cls: 'bad' };
}

async function loadInvites(root, ctx) {
  const { store, me } = ctx;
  let rows;
  try { rows = await store.invites(); } catch { return; }
  if (!root.isConnected) return;
  latestInvite.clear();
  for (const r of rows) if (!latestInvite.has(r.person_id)) latestInvite.set(r.person_id, r);
  root.querySelectorAll('[data-sub]').forEach((el) => {
    const p = store.person(el.dataset.sub);
    if (p) el.innerHTML = subHtml(store, p, me);
  });
}

// ---------- row actions ----------
function bindRows(root, { store, me }) {
  root.querySelector('.pp').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.restore) restore(store, b.dataset.restore);
    else if (b.dataset.person) personMenu(store, b.dataset.person, me);
  });
}

function personMenu(store, id, me) {
  const p = store.person(id);
  if (!p) return;
  const joined = !!latestInvite.get(id)?.claimed_at;
  const items = [
    joined ? { label: 'New phone', icon: ICONS.phone, onClick: () => newPhoneSheet(store, id) }
      : { label: 'Text invite', icon: ICONS.share, onClick: () => resend(store, id) },
    { label: 'Edit', icon: ICONS.note, onClick: () => editSheet(store, id) }
  ];
  if (id !== me.id) items.push({ label: 'Remove', icon: ICONS.trash, red: true, onClick: () => removeSheet(store, id) });
  actionMenu(items, p.name);
}

async function resend(store, id) {
  try {
    const url = await store.resendInvite(id);
    inviteReadySheet(store.person(id).name, url);
  } catch (e) { toast(e.message); }
}

// Someone who already joined got a new or lost phone: a fresh invite moves them over.
function newPhoneSheet(store, id) {
  const name = store.person(id)?.name || 'them';
  const s = sheet(`<h2 class="h2">New phone for ${esc(name)}?</h2>
    <p class="muted">Their old phone will be signed out.</p>
    <button class="btn btn-primary btn-big" data-go>Text new invite</button>
    <button class="btn" data-close>Cancel</button>`);
  s.el.querySelector('[data-go]').addEventListener('click', () => { s.close(); resend(store, id); });
}

async function restore(store, id) {
  try { await store.restoreTask(id); toast('Task restored'); } catch (e) { toast(e.message); }
}

function editSheet(store, id) {
  const p = store.person(id);
  const isAdmin = p.role === 'admin';
  const s = openSheet(`
    <div class="h2">Edit ${esc(p.name)}</div>
    <label class="field">Name<input id="e-name" value="${esc(p.name)}"></label>
    ${isAdmin ? '' : `<label class="field">Role<select id="e-role">
      <option value="dept_manager" ${p.role === 'dept_manager' ? 'selected' : ''}>Department manager</option>
      <option value="leader" ${p.role === 'leader' ? 'selected' : ''}>Assistant store leader</option></select></label>
    <label class="field">Department<select id="e-dept">${deptOptions(store, p.department_id)}</select></label>`}
    <div class="grid2"><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="e-save">Save</button></div>`);
  const roleEl = s.el.querySelector('#e-role');
  const deptEl = s.el.querySelector('#e-dept');
  const sync = () => { if (deptEl) deptEl.disabled = roleEl.value === 'leader'; };
  roleEl?.addEventListener('change', sync);
  sync();
  s.el.querySelector('#e-save').addEventListener('click', () => saveEdit(store, p, s));
}

async function saveEdit(store, p, s) {
  const name = s.el.querySelector('#e-name').value.trim();
  if (!name) { toast('Enter a name first.'); return; }
  const role = s.el.querySelector('#e-role')?.value || p.role;
  const dept = s.el.querySelector('#e-dept')?.value;
  const patch = { name, role, department_id: role === 'dept_manager' ? (store.dept(dept)?.id ?? p.department_id) : null };
  try { await store.editPerson(p.id, patch); s.close(); toast('Saved'); } catch (e) { toast(e.message); }
}

// ---------- remove ----------
function ownerChoices(store, exceptId) {
  return store.activePeople().filter((x) => x.id !== exceptId)
    .map((x) => `<option value="${esc(x.id)}">${esc(x.name)}${x.role === 'dept_manager' && store.dept(x.department_id) ? ' · ' + esc(store.dept(x.department_id).name) : ''}</option>`).join('');
}

function removeSheet(store, id) {
  const p = store.person(id);
  const tasks = store.openTasks().filter((t) => t.owner_id === id && t.status !== 'done');
  const choices = ownerChoices(store, id);
  const rows = tasks.map((t) => `
    <div class="list-row pp-move">
      <div class="pp-info"><span class="pp-name">${esc(t.title)}</span><span class="pp-sub">${esc(fmtDue(t))}</span></div>
      <select class="pp-owner" data-task="${esc(t.id)}" aria-label="New owner for ${esc(t.title)}"><option value="">Unassigned</option>${choices}</select>
    </div>`).join('');
  const s = openSheet(`
    <div class="h2">Remove ${esc(p.name)}?</div>
    <p class="lead pp-lead">Their phone loses access right away. ${tasks.length ? 'First, choose who takes their open tasks:' : 'They have no open tasks.'}</p>
    ${tasks.length ? `<div class="card flush">${rows}</div><button class="btn btn-text pp-all" id="r-all">Move all to Unassigned</button>` : ''}
    <div class="grid2"><button class="btn" data-close>Cancel</button><button class="btn btn-danger-solid" id="r-go">Remove ${esc(first(p.name))}</button></div>`);
  s.el.querySelector('#r-all')?.addEventListener('click', () => s.el.querySelectorAll('.pp-owner').forEach((sel) => { sel.value = ''; }));
  s.el.querySelector('#r-go').addEventListener('click', () => confirmRemove(store, p, s));
}

async function confirmRemove(store, p, s) {
  const map = {};
  s.el.querySelectorAll('.pp-owner').forEach((sel) => { map[sel.dataset.task] = sel.value || null; });
  try { await store.removePerson(p.id, map); s.close(); toast(`${p.name} removed`); } catch (e) { toast(e.message); }
}

export default {
  render(root, ctx) { currentRoot = root; currentCtx = ctx; draw(root, ctx); },
  update(root, ctx) {
    currentCtx = ctx;
    if (sheetOpen()) return;
    draw(root, ctx);
  }
};
