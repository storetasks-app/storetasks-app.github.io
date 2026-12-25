// "Tasks" list: the same tasks as the Board, grouped by when they're due.
import { esc, initials, deptColors, statusPill, fmtDue, dueBucket, bottomNav } from '../ui.js';
import { topBar, chips, deptSelect, sameDept } from './board.js';

// Filter state lives here so it survives re-renders.
const filters = { status: 'all', due: 'all', dept: '' };
const STATUS_TABS = [['all', 'All'], ['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Done']];
const DUE_CHIPS = [['all', 'All dates'], ['late', 'Overdue'], ['today', 'Today'], ['week', 'This week']];
const SECTIONS = [['o', 'Overdue', 'var(--red)'], ['t', 'Today'], ['w', 'This week'], ['l', 'Later'], ['n', 'No due date']];

function passesDue(t, due) {
  const b = dueBucket(t);
  if (due === 'all') return true;
  if (due === 'late') return b === 'o';
  if (due === 'today') return b === 'o' || b === 't';
  return b === 'o' || b === 't' || b === 'w';
}

function statusTabs(tasks) {
  const count = (k) => (k === 'all' ? tasks.length : tasks.filter((t) => t.status === k).length);
  return `<div class="field"><span>Status</span><div class="seg ls-tabs">${STATUS_TABS.map(([k, label]) =>
    `<button class="${k === filters.status ? 'on' : ''}" data-status="${k}"><span class="ls-count">${count(k)}</span>${label}</button>`).join('')}</div></div>`;
}

function rowHtml(store, t) {
  const [bg, fg] = deptColors(store.dept(t.department_id));
  const owner = store.person(t.owner_id);
  const dept = store.dept(t.department_id);
  const late = dueBucket(t) === 'o';
  return `<a class="list-row ls-row ${t.status === 'done' ? 'is-done' : ''}" href="#/task/${esc(t.id)}">
    <span class="av" style="background:${bg};color:${fg}">${esc(initials(owner?.name))}</span>
    <span class="ls-main"><span class="ls-title">${esc(t.title)}</span>
      <span class="sub">${esc(owner?.name || 'Unassigned')} · ${esc(dept ? dept.name : 'No department')}</span></span>
    <span class="ls-side"><span class="ls-due ${late ? 'late' : ''}">${esc(fmtDue(t))}</span>${statusPill(t.status)}</span></a>`;
}

function sectionHtml(store, [key, name, color], tasks) {
  const list = tasks.filter((t) => dueBucket(t) === key)
    .sort((a, b) => String(a.due_at || '').localeCompare(String(b.due_at || '')));
  if (!list.length) return '';
  return `<div class="stack ls-sec"><div class="row ls-sec-head"><span class="h2" ${color ? `style="color:${color}"` : ''}>${name}</span>
    <span class="sub">${list.length} ${list.length === 1 ? 'task' : 'tasks'}</span></div>
    <div class="card flush">${list.map((t) => rowHtml(store, t)).join('')}</div></div>`;
}

// Redraws keep the scroll position so filters and live updates don't jump the page.
function draw(root, ctx) {
  const y = window.scrollY;
  paint(root, ctx);
  window.scrollTo(0, y);
}

function paint(root, ctx) {
  const { store } = ctx;
  const base = store.openTasks().filter((t) => sameDept(t, filters.dept) && passesDue(t, filters.due));
  const shown = base.filter((t) => filters.status === 'all' || t.status === filters.status);
  const body = SECTIONS.map((s) => sectionHtml(store, s, shown)).join('');
  root.innerHTML = `<div class="screen pad ls-screen stack">
    ${topBar(store, 'Tasks', 'list')}
    ${statusTabs(base)}
    ${chips('due', DUE_CHIPS, filters.due)}
    ${deptSelect(store, filters.dept)}
    ${body || '<div class="card bd-empty">Nothing matches these filters.</div>'}
    ${bottomNav(ctx.role, 'board')}
  </div>`;
}

function bind(root, ctx) {
  root.onclick = (e) => {
    const s = e.target.closest('[data-status]');
    const c = e.target.closest('[data-due]');
    if (s) filters.status = s.dataset.status;
    else if (c) filters.due = c.dataset.due;
    else return;
    draw(root, ctx);
  };
  root.onchange = (e) => {
    if (e.target.matches('[data-dept]')) { filters.dept = e.target.value; draw(root, ctx); }
  };
}

export default {
  render(root, ctx) { bind(root, ctx); draw(root, ctx); },
  update(root, ctx) { draw(root, ctx); }
};
