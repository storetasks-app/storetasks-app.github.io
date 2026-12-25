// "Inbox" (store manager and leaders): notes, photos and voice notes people post on tasks, newest first.
// A second view lists overdue tasks. Tapping an item opens the task, which marks its updates read.
import { esc, initials, deptColors, statusPill, fmtWhen, bottomNav } from '../ui.js';
import { attachImage } from '../media.js';

// View state lives here so it survives live redraws and trips to a task and back.
const S = { view: 'updates', filter: 'all' };
const ACTION = { note: 'added a note', photo: 'added a photo', voice: 'left a voice note' };
const DAY = 86400000;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

function dayGroup(iso, now) {
  const diff = Math.round((startOfDay(now) - startOfDay(new Date(iso))) / DAY);
  return diff <= 0 ? 'Today' : diff === 1 ? 'Yesterday' : 'Earlier';
}

// Today and Yesterday show the time; older items show the day.
function shortTime(iso, group) {
  const d = new Date(iso);
  if (group !== 'Earlier') return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return Date.now() - d.getTime() < 6 * DAY ? d.toLocaleDateString('en-US', { weekday: 'short' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function snippet(u) {
  if (u.kind === 'note') return u.body ? `“${esc(u.body)}”` : '';
  if (u.kind === 'voice') return `Voice note${u.duration_s ? ` · ${Math.floor(u.duration_s / 60)}:${String(u.duration_s % 60).padStart(2, '0')}` : ''}`;
  return u.body ? esc(u.body) : '';
}

function updateRow(store, u, group) {
  const t = store.task(u.task_id);
  const who = store.person(u.author_id);
  const [bg, fg] = deptColors(store.dept(t.department_id));
  const unread = !store.isRead(u);
  const text = snippet(u);
  const thumb = u.kind === 'photo' ? `<span class="in-thumb"><img data-thumb="${esc(u.thumb_path || u.media_path)}" alt=""></span>` : '';
  return `<a class="list-row in-row ${unread ? 'is-unread' : ''}" href="#/task/${esc(t.id)}" data-upd="${esc(u.id)}">
    <span class="in-dot" ${unread ? 'aria-label="Unread"' : 'aria-hidden="true"'}></span>
    <span class="av" style="background:${bg};color:${fg}">${esc(initials(who?.name))}</span>
    <span class="ls-main"><span class="ls-title in-title">${esc(t.title)}</span>
      <span class="sub"><b class="in-who">${esc(who?.name || 'Someone')}</b> ${ACTION[u.kind]}</span>
      ${text ? `<span class="in-snip">${text}</span>` : ''}</span>
    <span class="ls-side"><span class="in-time">${esc(shortTime(u.created_at, group))}</span>${thumb}</span></a>`;
}

function updatesHtml(store) {
  const now = new Date();
  const items = store.inboxItems().filter((u) => S.filter === 'all' || !store.isRead(u));
  if (!items.length) {
    return `<div class="in-empty"><span class="in-empty-mark">${'<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>'}</span>
      <h2 class="h2">You're all caught up</h2>
      ${S.filter === 'unread' ? '<button class="btn btn-outline" data-filter="all">Show all</button>' : ''}</div>`;
  }
  return ['Today', 'Yesterday', 'Earlier'].map((g) => {
    const list = items.filter((u) => dayGroup(u.created_at, now) === g);
    if (!list.length) return '';
    return `<div class="section-title">${g}</div><div class="card flush">${list.map((u) => updateRow(store, u, g)).join('')}</div>`;
  }).join('');
}

function overdueHtml(store) {
  const tasks = store.overdueTasks();
  if (!tasks.length) return '<div class="card mt-empty">Nothing overdue.</div>';
  return `<div class="card flush">${tasks.map((t) => {
    const owner = store.person(t.owner_id);
    const dept = store.dept(t.department_id);
    const [bg, fg] = deptColors(dept);
    return `<a class="list-row ls-row" href="#/task/${esc(t.id)}">
      <span class="av" style="background:${bg};color:${fg}">${esc(initials(owner?.name))}</span>
      <span class="ls-main"><span class="ls-title">${esc(t.title)}</span>
        <span class="sub">${esc(owner?.name || 'Unassigned')} · ${esc(dept ? dept.name : 'No department')}</span></span>
      <span class="ls-side"><span class="ls-due late">${esc(fmtWhen(t.due_at))}</span>${statusPill(t.status)}</span></a>`;
  }).join('')}</div>`;
}

function draw(root, ctx) {
  const { store } = ctx;
  const unread = store.unreadCount();
  const late = store.overdueTasks().length;
  const onUpdates = S.view === 'updates';
  const seg = (key, label, count, cls) => `<button class="${S.view === key ? 'on' : ''}" data-view="${key}" ${S.view === key ? 'aria-pressed="true"' : 'aria-pressed="false"'}>${label}${count ? `<span class="in-count ${cls}">${count}</span>` : ''}</button>`;
  const chips = [['all', 'All'], ['unread', 'Unread']].map(([k, label]) =>
    `<button class="chip ${S.filter === k ? 'on' : ''}" data-filter="${k}">${label}</button>`).join('');
  root.innerHTML = `<div class="screen">
    <div class="bd-top stack in-top">
      <div class="row bd-title"><h1 class="h1">Inbox</h1><span class="spacer"></span>
        ${onUpdates && unread ? '<button class="btn btn-text" data-act="all-read">Mark all read</button>' : ''}</div>
      <div class="muted in-unread">${unread ? `${unread} unread` : 'Nothing new'}</div>
      <div class="seg">${seg('updates', 'Updates', unread, '')}${seg('overdue', 'Overdue', late, 'late')}</div>
      ${onUpdates ? `<div class="chips">${chips}</div>` : ''}
    </div>
    <div class="in-body">${onUpdates ? updatesHtml(store) : overdueHtml(store)}</div>
    ${bottomNav(ctx.role, 'inbox')}
  </div>`;
  root.querySelectorAll('img[data-thumb]').forEach((img) => attachImage(img, img.dataset.thumb));
}

function onClick(root, ctx, e) {
  const { store } = ctx;
  if (e.target.closest('[data-upd]')) return; // the link opens the task, and the task screen marks it read
  const v = e.target.closest('[data-view]');
  if (v) { S.view = v.dataset.view; draw(root, ctx); return; }
  const f = e.target.closest('[data-filter]');
  if (f) { S.filter = f.dataset.filter; draw(root, ctx); return; }
  if (e.target.closest('[data-act="all-read"]')) store.markRead(store.inboxItems().map((u) => u.id));
}

export default {
  render(root, ctx) {
    root.onclick = (e) => onClick(root, ctx, e); // assigned, so re-renders never stack listeners
    draw(root, ctx);
  },
  update(root, ctx) { draw(root, ctx); }
};
