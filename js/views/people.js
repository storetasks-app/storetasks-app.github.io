// #/people (admins only): add, invite, edit and remove people; restore deleted tasks.
import { esc, toast, sheet, bottomNav, shareText, initials, deptColors, fmtWhen, fmtDue } from '../ui.js';

const GROUPS = [
  { role: 'admin', name: 'Admins', note: 'everything', color: '#124A87', av: ['#DCE8F6', '#124A87'] },
  { role: 'leader', name: 'Assistant store leaders', note: 'add and assign tasks', color: '#5B3FB5', av: ['#EEE9FB', '#5B3FB5'] },
  { role: 'dept_manager', name: 'Department managers', note: 'status and updates', color: '#0F6E63', av: null }
];
const ui = { adding: false };
let currentCtx = null;
let currentRoot = null;
let submitting = false; // one add at a time: the keyboard's Go key and the button can both submit
// A sheet that redraws the screen when it closes, so changes made while it was open show up.
const openSheet = (html) => sheet(html, { onClose: () => { if (currentRoot && !currentRoot.querySelector('#a-name')?.value.trim()) draw(currentRoot, currentCtx); } });
const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';
const inviteMsg = (name, url) => `Hi ${first(name)}, here's your link to Store Tasks: ${url} — it works once, on your phone.`;
const sheetOpen = () => !!document.querySelector('.sheet-backdrop');

const deptOptions = (store, selected) => store.state.departments
  .map((d) => `<option value="${esc(d.id)}" ${String(d.id) === String(selected) ? 'selected' : ''}>${esc(d.name)}</option>`).join('');

function personSub(store, p, me) {
  if (p.id === me.id) return 'You';
  if (p.role === 'dept_manager') return store.dept(p.department_id)?.name || '';
  if (p.role === 'admin') return p.name === 'IT' ? 'Backup admin' : 'Store manager';
  return '';
}

function personRow(store, p, g, me) {
  const [bg, fg] = g.av || deptColors(store.dept(p.department_id));
  const mine = p.id === me.id;
  return `
    <div class="list-row pp-row" data-person="${esc(p.id)}">
      <span class="av" style="background:${bg};color:${fg}">${esc(initials(p.name))}</span>
      <div class="pp-info">
        <span class="pp-name">${esc(p.name)} <span class="pp-sub">${esc(personSub(store, p, me))}</span></span>
        <span class="pp-status" data-status="${esc(p.id)}"></span>
      </div>
      <button class="btn pp-btn" data-resend="${esc(p.id)}" hidden>Resend</button>
      <button class="btn pp-btn" data-edit="${esc(p.id)}">Edit</button>
      ${mine ? '' : `<button class="btn btn-danger pp-btn" data-remove="${esc(p.id)}">Remove</button>`}
    </div>`;
}

function groupHtml(store, g, me) {
  const people = store.state.people.filter((p) => p.active && p.role === g.role);
  if (!people.length) return '';
  return `
    <div class="pp-group">
      <div class="row pp-ghead"><span class="pill" style="background:${g.color};color:#fff">${esc(g.name)}</span><span class="sub">${esc(g.note)}</span></div>
      <div class="card flush">${people.map((p) => personRow(store, p, g, me)).join('')}</div>
    </div>`;
}

function deletedHtml(store) {
  const rows = store.deletedTasks().sort((a, b) => new Date(b.deleted_at) - new Date(a.deleted_at)).map((t) => `
    <div class="list-row pp-row">
      <div class="pp-info"><span class="pp-name">${esc(t.title)}</span><span class="pp-status">Deleted ${esc(fmtWhen(t.deleted_at))} · kept 30 days</span></div>
      <button class="btn pp-btn" data-restore="${esc(t.id)}">Restore</button>
    </div>`).join('');
  return `
    <div class="pp-group">
      <div class="label">Recently deleted tasks</div>
      <div class="card flush">${rows || '<div class="list-row"><span class="muted">Nothing deleted.</span></div>'}</div>
    </div>`;
}

function addFormHtml(store) {
  return `
    <form class="card pp-add" id="addform" autocomplete="off">
      <label class="field">Name<input id="a-name" required></label>
      <div class="stack">
        <label class="field">Role<select id="a-role"><option value="dept_manager">Department manager</option><option value="leader">Assistant store leader</option></select></label>
        <label class="field">Department<select id="a-dept">${deptOptions(store)}</select></label>
      </div>
      <button class="btn btn-primary btn-big" id="a-go" type="submit">Add person</button>
    </form>`;
}

function draw(root, ctx) {
  const { store, me, role } = ctx;
  root.innerHTML = `
    <div class="screen pad pp">
      <div class="row"><h1 class="h1">People</h1><span class="spacer"></span><button class="btn btn-primary" id="toggle">+ Add person</button></div>
      ${ui.adding ? addFormHtml(store) : ''}
      ${GROUPS.map((g) => groupHtml(store, g, me)).join('')}
      ${deletedHtml(store)}
    </div>
    ${bottomNav(role, 'people')}`;
  bindAdd(root, ctx);
  bindRows(root, ctx);
  loadInvites(root, store);
}

// ---------- add form ----------
function syncAddForm(root) {
  const leader = root.querySelector('#a-role').value === 'leader';
  const dept = root.querySelector('#a-dept');
  dept.disabled = leader;
  if (leader) dept.innerHTML = '<option value="">None: leaders have no department</option>';
  root.querySelector('#a-go').textContent = `Add ${root.querySelector("#a-name").value.trim() ? first(root.querySelector("#a-name").value) : "person"}`;
}

function bindAdd(root, { store }) {
  root.querySelector('#toggle').addEventListener('click', () => { ui.adding = !ui.adding; draw(root, currentCtx); });
  const form = root.querySelector('#addform');
  if (!form) return;
  const refill = () => {
    const dept = form.querySelector('#a-dept');
    if (form.querySelector('#a-role').value === 'dept_manager' && dept.disabled) { dept.innerHTML = deptOptions(store); }
    syncAddForm(root);
  };
  form.querySelector('#a-role').addEventListener('change', refill);
  form.querySelector('#a-name').addEventListener('input', () => syncAddForm(root));
  form.addEventListener('submit', (e) => { e.preventDefault(); submitAdd(root, store, form); });
  syncAddForm(root);
  form.querySelector('#a-name').focus();
}

async function submitAdd(root, store, form) {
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
    ui.adding = false;
    draw(root, currentCtx);
    inviteReadySheet(name, url);
  } catch (e) { toast(e.message); btn.disabled = false; }
  finally { submitting = false; }
}

// The phone's share menu only opens straight from a tap, so after saving we offer a button for it.
function inviteReadySheet(name, url) {
  const s = sheet(`<h2 class="h2">Invite ready for ${esc(first(name))}</h2>
    <button class="btn btn-primary btn-big" data-go>Text the invite</button>
    <button class="btn" data-copy>Copy link</button>
    <button class="btn btn-text" data-close>Done</button>`);
  s.el.querySelector('[data-go]').addEventListener('click', () => shareText(inviteMsg(name, url)));
  s.el.querySelector('[data-copy]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { prompt('Copy this link:', url); }
  });
}

// ---------- invite status ----------
const DAY = 86400000;
function inviteStatus(inv, now = Date.now()) {
  if (!inv) return null;
  if (inv.claimed_at) return { text: 'Joined', cls: '', joined: true };
  const left = Math.ceil((new Date(inv.expires_at) - now) / DAY);
  if (left > 0) return { text: `Invite sent · expires in ${left} day${left === 1 ? '' : 's'}`, cls: 'warn' };
  return { text: 'Invite expired', cls: 'bad' };
}

async function loadInvites(root, store) {
  let rows;
  try { rows = await store.invites(); } catch { return; }
  if (!root.isConnected) return;
  const latest = new Map();
  for (const r of rows) if (!latest.has(r.person_id)) latest.set(r.person_id, r);
  root.querySelectorAll('[data-status]').forEach((el) => {
    const id = el.dataset.status;
    const st = inviteStatus(latest.get(id));
    if (st) { el.textContent = st.text; el.className = `pp-status ${st.cls}`; }
    const p = store.person(id);
    const btn = root.querySelector(`[data-resend="${CSS.escape(id)}"]`);
    if (!btn) return;
    if (st?.joined) { btn.textContent = 'New phone'; btn.dataset.joined = '1'; }
    btn.removeAttribute('hidden');
  });
}

// ---------- row actions ----------
function bindRows(root, { store }) {
  root.querySelector('.pp').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.resend) d.joined ? newPhoneSheet(store, d.resend) : resend(store, d.resend);
    else if (d.edit) editSheet(store, d.edit);
    else if (d.remove) removeSheet(store, d.remove);
    else if (d.restore) restore(store, d.restore);
  });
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
      <div class="pp-info"><span class="pp-name">${esc(t.title)}</span><span class="pp-status">${esc(fmtDue(t))}</span></div>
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
    const typing = root.querySelector('#a-name')?.value.trim();
    if (typing || sheetOpen()) return;
    draw(root, ctx);
  }
};
