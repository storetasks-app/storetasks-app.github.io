// Small shared helpers: safe HTML, dates, colors, toasts, sheets and the bottom nav.

// Escape text before putting it into HTML. Use for every value that came from a person.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const initials = (name) => {
  if (!name) return '?';
  if (name === 'Store manager') return 'SM';
  const w = name.trim().split(/\s+/);
  return (w.length > 1 ? w[0][0] + w[1][0] : name.slice(0, 2)).toUpperCase();
};

// Department pill colors: [background, text]. Falls back to grey.
const NEUTRAL = ['#EEF0F3', '#3D3E40'];
const TEXT_FOR = {
  '#E9E4FA': '#45309A', '#E3F1DA': '#2F5A12', '#D7F0EC': '#0F5650', '#E4E9F2': '#33415C', '#FBE3D9': '#8A3414',
  '#F8EBCF': '#7A4E06', '#FFF4C2': '#6B5300', '#DCEBFA': '#124A87', '#F9DADD': '#8A1C2B', '#D3EEF5': '#0B5266',
  '#FCE5C8': '#8A4A06', '#E2F2E9': '#1E5B3A', '#F8DFF0': '#8A1F66', '#EEF3FB': '#2D4A7A', '#DDF3F8': '#0E5A6B', '#E6E3EE': '#3F3A5C'
};
export const deptColors = (dept) => (dept ? [dept.color, TEXT_FOR[dept.color.toUpperCase()] || '#3D3E40'] : NEUTRAL);

export const deptPill = (dept) => {
  const [bg, fg] = deptColors(dept);
  return `<span class="pill" style="background:${bg};color:${fg}">${esc(dept ? dept.name : 'No department')}</span>`;
};

export const STATUS = { todo: 'To do', doing: 'In progress', done: 'Done' };
export const STATUS_DOT = { todo: '#9AA0A8', doing: '#E0A100', done: '#3C8C2C' };
// A small colored dot plus the status word.
export const statusPill = (s) => `<span class="status"><i style="background:${STATUS_DOT[s]}"></i>${STATUS[s]}</span>`;

// ---- Dates (phone's local time; everyone is in the store's time zone) ----
const DAY = 86400000;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const time = (d, short) => {
  let h = d.getHours(), m = d.getMinutes();
  const ap = h >= 12 ? (short ? 'p' : ' PM') : (short ? 'a' : ' AM');
  h = h % 12 || 12;
  return short ? `${h}${m ? ':' + String(m).padStart(2, '0') : ''}${ap}` : `${h}:${String(m).padStart(2, '0')}${ap}`;
};
const dayName = (d, now) => {
  const diff = Math.round((startOfDay(d) - startOfDay(now)) / DAY);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return d.toLocaleDateString('en-US', { weekday: 'short' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

// 'o' overdue, 't' today, 'w' within 7 days, 'l' later, 'n' no due date
export const dueBucket = (task, now = new Date()) => {
  if (!task.due_at) return 'n';
  const d = new Date(task.due_at);
  if (task.status !== 'done' && d < now) return 'o';
  const diff = Math.round((startOfDay(d) - startOfDay(now)) / DAY);
  if (diff <= 0) return 't';
  return diff < 7 ? 'w' : 'l';
};

// Long: "Today 5:00 PM", "Overdue · today 11:00 AM", "Done today 9:12 AM"
export const fmtDue = (task, now = new Date()) => {
  if (task.status === 'done' && task.done_at) { const d = new Date(task.done_at); const day = dayName(d, now); return `Done ${/^[TY]/.test(day) ? day.toLowerCase() : day} ${time(d)}`; }
  if (!task.due_at) return 'No due date';
  const d = new Date(task.due_at);
  const day = dayName(d, now);
  return dueBucket(task, now) === 'o' ? `Overdue · ${/^[TY]/.test(day) ? day.toLowerCase() : day} ${time(d)}` : `${day} ${time(d)}`;
};
// Short, for board cards: "Today 4p", "Late 11a", "Thu 10a", "Done"
// Due filter used by Board, List and Share. 'all' | 'today' (incl. late) | 'week' (incl. late) | 'late'.
export function passesDue(t, due, now = new Date()) {
  if (due === 'all') return true;
  const b = dueBucket(t, now);
  if (due === 'late') return b === 'o';
  if (due === 'today') return b === 'o' || b === 't';
  return b === 'o' || b === 't' || b === 'w';
}

export const fmtDueShort = (task, now = new Date()) => {
  if (task.status === 'done') return 'Done';
  if (!task.due_at) return '';
  const d = new Date(task.due_at);
  return dueBucket(task, now) === 'o' ? `Late ${time(d, true)}` : `${dayName(d, now)} ${time(d, true)}`;
};
export const fmtWhen = (iso, now = new Date()) => { const d = new Date(iso); return `${dayName(d, now)} ${time(d)}`; };

// ---- Toasts and bottom sheets ----
export function toast(msg, ms = 2600) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

// Opens a bottom sheet. `html` is trusted markup you built with esc(). Returns { el, close }.
// sticky: tapping outside doesn't close it (only a [data-close] button does).
export function sheet(html, { onClose, sticky = false } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="sheet-handle"></div>${html}</div>`;
  const close = () => { wrap.remove(); onClose?.(); };
  wrap.addEventListener('click', (e) => { if ((e.target === wrap && !sticky) || e.target.closest('[data-close]')) close(); });
  document.body.appendChild(wrap);
  return { el: wrap.querySelector('.sheet'), close };
}

// iPhone-style action menu: a list of rows in a bottom sheet.
// items: [{ label, icon?, red?, onClick }]. Returns the sheet.
export function actionMenu(items, title = '') {
  const s = sheet(`${title ? `<div class="label" style="padding:0 4px">${esc(title)}</div>` : ''}
    <div class="menu-list">${items.map((it, i) => `<button data-i="${i}" class="${it.red ? 'red' : ''}">${it.icon ? icon(it.icon, 20) : ''}${esc(it.label)}</button>`).join('')}</div>
    <div class="menu-list"><button data-close style="justify-content:center;font-weight:600">Cancel</button></div>`);
  s.el.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { s.close(); items[+b.dataset.i].onClick(); }));
  return s;
}

// Common icon paths (24px grid) for screens to share.
export const ICONS = {
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  share: 'M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1',
  phone: 'M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z',
  person: 'M12 4.5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM5 20a7 7 0 0114 0',
  clock: 'M12 7v5l3 2M12 3a9 9 0 110 18 9 9 0 010-18z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
  mic: 'M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3',
  note: 'M5 4h14v12l-4 4H5zM15 20v-4h4',
  chevron: 'M9 6l6 6-6 6'
};

// ---- Navigation ----
export const go = (hash) => { if (location.hash !== hash) location.hash = hash; else window.dispatchEvent(new HashChangeEvent('hashchange')); };

const ICON = {
  board: 'M3 4h5v16H3zM10 4h5v10h-5zM17 4h4v13h-4z',
  my: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  people: 'M9 4.5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14a6 6 0 013.5 6',
  inbox: 'M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 003.4 0'
};
export const icon = (d, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"></path></svg>`;

// Bottom nav for the signed-in person's role. current: 'inbox' | 'board' | 'my' | 'people'
// The Inbox tab's red count: app.js sets it after every draw (navBadge below), and the nav keeps it on redraws.
let navUnread = 0;
const badgeHtml = (n) => `<span class="nav-badge" aria-label="${n} unread">${n > 99 ? '99+' : n}</span>`;
export function bottomNav(role, current) {
  const items = {
    inbox: { href: '#/inbox', label: 'Inbox' },
    board: { href: '#/board', label: role === 'dept_manager' ? 'Board' : 'Tasks' },
    my: { href: '#/my', label: 'My tasks' },
    people: { href: '#/people', label: 'People' }
  };
  const keys = role === 'dept_manager' ? ['my', 'board'] : role === 'leader' ? ['inbox', 'board', 'my'] : ['inbox', 'board', 'my', 'people'];
  return `<nav class="nav" style="grid-template-columns:repeat(${keys.length},minmax(0,1fr))">${keys.map((k) =>
    `<a href="${items[k].href}" class="${k === current ? 'on' : ''}" ${k === current ? 'aria-current="page"' : ''}><span class="nav-icon">${icon(ICON[k])}${k === 'inbox' && navUnread ? badgeHtml(navUnread) : ''}</span>${items[k].label}</a>`).join('')}</nav>`;
}

// Puts the unread count on the Inbox tab, or takes it off at zero.
export function navBadge(unread) {
  navUnread = unread;
  const spot = document.querySelector('.nav a[href="#/inbox"] .nav-icon');
  if (!spot) return;
  spot.querySelector('.nav-badge')?.remove();
  if (unread) spot.insertAdjacentHTML('beforeend', badgeHtml(unread));
}

export const backLink = (href = '#/board', label = 'Board') =>
  `<a class="back" href="${href}">${icon('M15 6l-6 6 6 6', 20)}${esc(label)}</a>`;

// Back link to the list screen you came from (My tasks, Board or Tasks list).
export function backToList(role) {
  const href = sessionStorage.getItem('st-back') || (role === 'dept_manager' ? '#/my' : '#/board');
  const label = { my: 'My tasks', board: 'Board', list: 'Tasks', inbox: 'Inbox' }[href.split('/')[1]] || 'Back';
  return backLink(href, label);
}

// Share text through the phone's share menu, falling back to the texting app.
export async function shareText(text) {
  if (navigator.share) { try { await navigator.share({ text }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const sep = /iPhone|iPad|iPod/.test(navigator.userAgent) ? '&' : '?';
  location.href = `sms:${sep}body=${encodeURIComponent(text)}`;
  return true;
}
