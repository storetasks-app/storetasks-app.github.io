// "Board": one swimlane per department, three status columns, drag a card to change its status.
// Also exports the header and filter helpers that the List screen shares.
import { esc, initials, deptColors, fmtDueShort, dueBucket, bottomNav, icon, toast, STATUS } from '../ui.js';

const SHARE_ICON = 'M12 15V3M7 8l5-5 5 5M5 13v7h14v-7';
const BOARD_ICON = 'M3 4h5v16H3zM10 4h5v10h-5zM17 4h4v13h-4z';
const LIST_ICON = 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01';
const PLUS_ICON = 'M12 5v14M5 12h14';
const MIC_ICON = 'M9 3h6v11H9zM5 11a7 7 0 0014 0M12 18v3';

// Filter state lives here so it survives re-renders. dept: '' = all, 'none' = no department.
const filters = { due: 'week', dept: '' };
const STATUSES = ['todo', 'doing', 'done'];
let dragging = false;
let pendingRedraw = false;
let shown = null; // { root, ctx } of the visible board, for a redraw after a drag
let sortableLoad = null;

// ---------- shared by Board and List ----------
export const sameDept = (t, dept) => !dept || (dept === 'none' ? t.department_id == null : String(t.department_id) === dept);

export function topBar(store, title, active) {
  const share = store.can.assign
    ? `<a class="btn btn-outline" href="#/share">${icon(SHARE_ICON, 18)}Share this view</a>` : '';
  const quick = store.can.assign
    ? `<a class="quick-box" href="#/add">${icon(PLUS_ICON, 20)}<span class="spacer">Type or say a task…</span>${icon(MIC_ICON, 20)}</a>` : '';
  const seg = (on, href, label, d) => `<a href="${href}" class="${on ? 'on' : ''}" ${on ? 'aria-current="page"' : ''}>${icon(d, 16)}${label}</a>`;
  return `<div class="row bd-title"><h1 class="h1">${title}</h1><span class="spacer"></span>${share}</div>
    <div class="seg">${seg(active === 'board', '#/board', 'Board', BOARD_ICON)}${seg(active === 'list', '#/list', 'List', LIST_ICON)}</div>
    ${quick}`;
}

export function chips(attr, options, current) {
  return `<div class="chips">${options.map(([k, label]) =>
    `<button class="chip ${k === current ? 'on' : ''}" data-${attr}="${k}">${label}</button>`).join('')}</div>`;
}

export function deptSelect(store, current) {
  const opts = [['', 'All departments'], ...store.state.departments.map((d) => [String(d.id), d.name]), ['none', 'No department']];
  return `<label class="field">Department<select data-dept>${opts.map(([v, l]) =>
    `<option value="${esc(v)}" ${v === current ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
}

// ---------- board ----------
const DUE_CHIPS = [['today', 'Today'], ['week', 'This week'], ['late', 'Overdue'], ['all', 'All']];

function passesDue(t, due) {
  if (due === 'all') return true;
  const b = dueBucket(t);
  if (due === 'late') return b === 'o';
  if (due === 'today') return b === 'o' || b === 't';
  return b === 'o' || b === 't' || b === 'w';
}

function cardHtml(store, t, zoom) {
  const late = dueBucket(t) === 'o' && t.status !== 'done';
  const [bg, fg] = late ? ['var(--late-bg)', 'var(--late-fg)'] : deptColors(store.dept(t.department_id));
  const owner = store.person(t.owner_id);
  return `<a class="bcard ${zoom ? 'zoom' : ''} ${store.can.work(t) ? 'movable' : ''}" href="#/task/${esc(t.id)}" data-id="${esc(t.id)}" style="background:${bg};color:${fg};${t.status === 'done' ? 'opacity:.6' : ''}">
    <span class="bcard-title">${esc(t.title)}</span>
    <span class="bcard-meta"><span class="bcard-av">${esc(initials(owner?.name))}</span>${esc(fmtDueShort(t))}</span></a>`;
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
      ${chips('due', DUE_CHIPS, filters.due)}
      ${deptSelect(store, filters.dept)}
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
  root.onclick = (e) => {
    const c = e.target.closest('[data-due]');
    if (c) { filters.due = c.dataset.due; drawLanes(root, ctx); }
  };
  root.onchange = (e) => {
    if (e.target.matches('[data-dept]')) { filters.dept = e.target.value; drawLanes(root, ctx); }
  };
}

export default {
  render(root, ctx) {
    if (ctx.params[0]) filters.dept = String(ctx.params[0]);
    bind(root, ctx);
    draw(root, ctx);
  },
  update(root, ctx) {
    if (dragging) { pendingRedraw = true; return; }
    drawLanes(root, ctx);
  }
};
