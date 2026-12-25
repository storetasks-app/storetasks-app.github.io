// "Board": one swimlane per department, three status columns, drag a card to change its status.
// Also exports the header and filter helpers that the List screen shares.
import { esc, deptColors, fmtDueShort, dueBucket, bottomNav, icon, ICONS, toast, STATUS, passesDue } from '../ui.js';
import { shareFrom } from './share.js';

const BOARD_ICON = 'M3 4h5v16H3zM10 4h5v10h-5zM17 4h4v13h-4z';
const LIST_ICON = 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01';
const PLUS_ICON = 'M12 5v14M5 12h14';

// Filter state lives here so it survives re-renders. dept: '' = all, 'none' = no department.
const filters = { due: 'all', dept: '' };
const STATUSES = ['todo', 'doing', 'done'];
let dragging = false;
let pendingRedraw = false;
let shown = null; // { root, ctx } of the visible board, for a redraw after a drag
let sortableLoad = null;

// ---------- shared by Board and List ----------
export const sameDept = (t, dept) => !dept || (dept === 'none' ? t.department_id == null : String(t.department_id) === dept);

export function topBar(store, title, active) {
  const share = store.can.assign
    ? `<a class="icon-btn" href="#/share" data-share aria-label="Share this view">${icon(ICONS.share, 22)}</a>` : '';
  const quick = store.can.assign
    ? `<form class="quick-box" data-quick>${icon(PLUS_ICON, 20)}<input name="q" class="quick-input" placeholder="Type or dictate a task…" enterkeyhint="go" autocomplete="off" aria-label="New task"></form>` : '';
  const seg = (on, href, label, d) => `<a href="${href}" class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>${icon(d, 16)}${label}</a>`;
  return `<div class="row bd-title"><h1 class="h1">${title}</h1><span class="spacer"></span>${share}</div>
    <div class="seg">${seg(active === 'board', '#/board', 'Board', BOARD_ICON)}${seg(active === 'list', '#/list', 'List', LIST_ICON)}</div>
    ${quick}`;
}

// One scrolling row: the due chips, then the department as a chip-shaped dropdown.
// Quick add: the keyboard (and its own mic) opens right in the box; Go opens New task filled in.
export function bindQuick(root) {
  root.onsubmit = (e) => {
    if (!e.target.matches('[data-quick]')) return;
    e.preventDefault();
    const v = e.target.q.value.trim();
    if (v) sessionStorage.setItem('st-quick', v);
    location.hash = '#/add';
  };
}

export function filterRow(store, options, due, dept) {
  const chips = options.map(([k, label]) =>
    `<button class="chip ${k === due ? 'on' : ''}" data-due="${k}">${label}</button>`).join('');
  const depts = [['', 'All departments'], ...store.state.departments.map((d) => [String(d.id), d.name]), ['none', 'No department']];
  const select = `<select class="chip chip-select ${dept ? 'on' : ''}" data-dept aria-label="Department">${depts.map(([v, l]) =>
    `<option value="${esc(v)}" ${v === dept ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="chips">${select}${chips}</div>`;
}

// ---------- board ----------
const DUE_CHIPS = [['all', 'All'], ['today', 'Today'], ['week', 'This week'], ['late', 'Overdue']];

function cardHtml(store, t, zoom) {
  const late = dueBucket(t) === 'o' && t.status !== 'done';
  const [bg, fg] = late ? ['var(--late-bg)', 'var(--late-fg)'] : deptColors(store.dept(t.department_id));
  return `<a class="bcard ${zoom ? 'zoom' : ''} ${store.can.work(t) ? 'movable' : ''}" href="#/task/${esc(t.id)}" data-id="${esc(t.id)}" style="background:${bg};color:${fg};${t.status === 'done' ? 'opacity:.6' : ''}">
    <span class="bcard-title">${esc(t.title)}</span>
    <span class="bcard-meta">${esc(fmtDueShort(t))}</span></a>`;
}

function laneHtml(store, key, dept, tasks, zoom) {
  const [bg, fg] = deptColors(dept);
  const open = tasks.filter((t) => t.status !== 'done').length;
  const cols = STATUSES.map((s) => `<div class="bcol" data-lane="${esc(key)}" data-status="${s}">${
    tasks.filter((t) => t.status === s).map((t) => cardHtml(store, t, zoom)).join('')}</div>`).join('');
  return `<section class="lane"><div class="row"><span class="pill" style="background:${bg};color:${fg}">${esc(dept ? dept.name : 'No department')}</span>
    <span class="sub">${open} open</span></div><div class="lane-cols">${cols}</div></section>`;
}

function lanesHtml(store) {
  const tasks = store.openTasks().filter((t) => passesDue(t, filters.due) && sameDept(t, filters.dept));
  const zoom = !!filters.dept;
  const lanes = store.state.departments.map((d) => [String(d.id), d, tasks.filter((t) => t.department_id === d.id)]);
  lanes.push(['none', null, tasks.filter((t) => t.department_id == null)]);
  const html = lanes.filter(([, , list]) => list.length).map(([k, d, list]) => laneHtml(store, k, d, list, zoom)).join('');
  return html || '<div class="card bd-empty">Nothing matches these filters.</div>';
}

function draw(root, ctx) {
  const { store } = ctx;
  shown = { root, ctx };
  root.innerHTML = `<div class="screen">
    <div class="bd-top stack">
      ${topBar(store, 'Board', 'board')}
      ${filterRow(store, DUE_CHIPS, filters.due, filters.dept)}
    </div>
    <div class="bd-lanes"></div>
    ${bottomNav(ctx.role, 'board')}
  </div>`;
  drawLanes(root, ctx);
}

// Filters and live updates redraw only the lanes, so the page doesn't jump or flash.
function drawLanes(root, ctx) {
  const box = root.querySelector('.bd-lanes');
  if (!box) { draw(root, ctx); return; }
  box.innerHTML = `<div class="bd-heads"><span>${STATUS.todo}</span><span>${STATUS.doing}</span><span>${STATUS.done}</span></div>${lanesHtml(ctx.store)}`;
  root.querySelectorAll('[data-due]').forEach((b) => b.classList.toggle('on', b.dataset.due === filters.due));
  root.querySelector('[data-dept]')?.classList.toggle('on', !!filters.dept);
  enableDrag(root, ctx.store);
}

function loadSortable() {
  if (window.Sortable) return Promise.resolve(window.Sortable);
  sortableLoad ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/sortable-1.15.7.min.js';
    s.onload = () => resolve(window.Sortable);
    s.onerror = () => { sortableLoad = null; reject(new Error('Dragging is unavailable.')); };
    document.head.appendChild(s);
  });
  return sortableLoad;
}

function finishDrag(store, evt) {
  const to = evt.to.dataset.status;
  const moved = to !== evt.from.dataset.status;
  dragging = false;
  if (moved) store.setStatus(evt.item.dataset.id, to).catch((e) => toast(e.message));
  else if (pendingRedraw && shown) drawLanes(shown.root, shown.ctx);
  pendingRedraw = false;
}

async function enableDrag(root, store) {
  let Sortable;
  try { Sortable = await loadSortable(); } catch { return; }
  root.querySelectorAll('.bcol').forEach((col) => new Sortable(col, {
    group: `lane-${col.dataset.lane}`, draggable: '.bcard.movable', animation: 120,
    delay: 180, delayOnTouchOnly: true, touchStartThreshold: 6, ghostClass: 'bcard-ghost',
    onStart: () => { dragging = true; },
    onEnd: (evt) => finishDrag(store, evt)
  }));
}

function bind(root, ctx) {
  bindQuick(root);
  root.onclick = (e) => {
    if (e.target.closest('[data-share]')) shareFrom('board', filters); // Share opens with these filters
    const c = e.target.closest('[data-due]');
    if (c) { filters.due = c.dataset.due; drawLanes(root, ctx); }
  };
  root.onchange = (e) => {
    if (e.target.matches('[data-dept]')) { filters.dept = e.target.value; drawLanes(root, ctx); }
  };
}

export default {
  render(root, ctx) {
    // Live links: #/board/<dept id | none | all>/<due>
    const [dept, due] = ctx.params;
    if (dept) filters.dept = dept === 'all' ? '' : String(dept);
    if (['all', 'today', 'week', 'late'].includes(due)) filters.due = due;
    bind(root, ctx);
    draw(root, ctx);
  },
  update(root, ctx) {
    if (dragging) { pendingRedraw = true; return; }
    drawLanes(root, ctx);
  }
};
