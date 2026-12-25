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
export const STATUS_PILL = { todo: ['#EEF0F3', '#3D3E40'], doing: ['#FDF0D5', '#7A4E06'], done: ['#E3F1DA', '#2F5A12'] };
export const statusPill = (s) => `<span class="pill" style="background:${STATUS_PILL[s][0]};color:${STATUS_PILL[s][1]}">${STATUS[s]}</span>`;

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
export function sheet(html, { onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><div class="sheet-handle"></div>${html}</div>`;
  const close = () => { wrap.remove(); onClose?.(); };
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  document.body.appendChild(wrap);
  return { el: wrap.querySelector('.sheet'), close };
}

// ---- Navigation ----
export const go = (hash) => { if (location.hash !== hash) location.hash = hash; else window.dispatchEvent(new HashChangeEvent('hashchange')); };

const ICON = {
  board: 'M3 4h5v16H3zM10 4h5v10h-5zM17 4h4v13h-4z',
  my: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  people: 'M9 4.5a3.5 3.5 0 110 7 3.5 3.5 0 010-7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14a6 6 0 013.5 6'
};
export const icon = (d, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"></path></svg>`;

// Bottom nav for the signed-in person's role. current: 'board' | 'my' | 'people'
export function bottomNav(role, current) {
  const items = {
    board: { href: '#/board', label: role === 'dept_manager' ? 'Board' : 'Tasks' },
    my: { href: '#/my', label: 'My tasks' },
    people: { href: '#/people', label: 'People' }
  };
  const keys = role === 'dept_manager' ? ['my', 'board'] : role === 'leader' ? ['board', 'my'] : ['board', 'my', 'people'];
  return `<nav class="nav" style="grid-template-columns:repeat(${keys.length},minmax(0,1fr))">${keys.map((k) =>
    `<a href="${items[k].href}" class="${k === current ? 'on' : ''}" ${k === current ? 'aria-current="page"' : ''}>${icon(ICON[k])}${items[k].label}</a>`).join('')}</nav>`;
}

export const backLink = (href = '#/board', label = 'Board') =>
  `<a class="back" href="${href}">${icon('M15 6l-6 6 6 6', 20)}${esc(label)}</a>`;

// Share text through the phone's share menu, falling back to the texting app.
export async function shareText(text) {
  if (navigator.share) { try { await navigator.share({ text }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const sep = /iPhone|iPad|iPod/.test(navigator.userAgent) ? '&' : '?';
  location.href = `sms:${sep}body=${encodeURIComponent(text)}`;
  return true;
}
