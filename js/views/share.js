// #/share: send a department's open tasks as a picture or as text.
// Opens with the Board's or List's current filters (department and due), and can change them here.
import { esc, toast, backLink, shareText, deptColors, dueBucket, fmtDueShort, fmtWhen, passesDue } from '../ui.js';
import { APP_URL } from '../config.js';

// dept: department id as a string, 'none' (no department) or 'all'. due: all | today | week | late.
const view = { dept: null, due: 'week', mode: 'picture', from: 'board' };
const DUE_CHIPS = [['all', 'All'], ['today', 'Today'], ['week', 'This week'], ['late', 'Overdue']];
const DUE_LABEL = { all: 'Open tasks', today: 'Due today or late', week: 'Open tasks this week', late: 'Overdue tasks' };

// Called by Board and List when their share icon is tapped. filters.dept: '' = all departments.
export function shareFrom(from, filters) {
  view.from = from;
  view.dept = filters.dept || 'all';
  view.due = filters.due || 'all';
}
let htmlToImagePromise = null;

function loadHtmlToImage() {
  if (window.htmlToImage) return Promise.resolve(window.htmlToImage);
  htmlToImagePromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/html-to-image-2.3.5.js';
    s.onload = () => resolve(window.htmlToImage);
    s.onerror = () => { htmlToImagePromise = null; reject(new Error('Couldn\'t prepare the picture.')); };
    document.head.appendChild(s);
  });
  return htmlToImagePromise;
}

const asOf = (now) => `${now.toLocaleDateString('en-US', { weekday: 'short' })} ${now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;

const inDept = (t, dept) => dept === 'all' || (dept === 'none' ? t.department_id == null : String(t.department_id) === dept);
const byDue = (a, b) => (!a.due_at || !b.due_at ? !a.due_at - !b.due_at : new Date(a.due_at) - new Date(b.due_at));

// Open (not done) tasks matching the chosen department and due filter, soonest first, no due date last.
function openRows(store, v, now) {
  return store.openTasks()
    .filter((t) => t.status !== 'done' && inDept(t, v.dept) && passesDue(t, v.due, now))
    .sort(byDue);
}

const deptById = (store, id) => store.state.departments.find((d) => String(d.id) === id) || null;
const viewName = (store, v) => (v.dept === 'all' ? 'All departments' : v.dept === 'none' ? 'No department' : deptById(store, v.dept)?.name || '');
const ownerName = (store, t) => store.person(t.owner_id)?.name || 'Unassigned';
const whoOf = (store, t, all) => (all ? store.dept(t.department_id)?.name || 'No department' : ownerName(store, t));

function pictureHtml(store, v, now) {
  const all = v.dept === 'all';
  const dept = deptById(store, v.dept);
  const rows = openRows(store, v, now);
  const [bg, fg] = deptColors(dept);
  const list = rows.map((t) => `
    <div class="sh-row">
      <span class="sh-title">${esc(t.title)}</span>
      <span class="sh-who">${esc(whoOf(store, t, all))}</span>
      <span class="sh-due ${dueBucket(t, now) === 'o' ? 'late' : ''}">${esc(fmtDueShort(t, now))}</span>
    </div>`).join('') || '<div class="sh-row sh-empty">Nothing open.</div>';
  return `
    <div class="sh-card" id="card">
      <div class="row sh-head">
        <div class="sh-name">${esc(viewName(store, v))}</div>
        <span class="pill" style="background:${bg};color:${fg}">${rows.length} open</span>
      </div>
      <div class="muted">${DUE_LABEL[v.due]} · as of ${esc(asOf(now))}</div>
      <div>${list}</div>
      <div class="sh-foot">Store Tasks · sorted by due date</div>
    </div>`;
}

function summaryText(store, v, now) {
  const all = v.dept === 'all';
  const when = (t) => (t.due_at ? `${dueBucket(t, now) === 'o' ? 'LATE, ' : ''}${fmtWhen(t.due_at, now)}` : 'no due date');
  const lines = openRows(store, v, now).map((t) => `• ${t.title} · ${whoOf(store, t, all)} · ${when(t)}`);
  return `${viewName(store, v)}: ${DUE_LABEL[v.due].toLowerCase()} (as of ${asOf(now)})\n${lines.join('\n') || 'Nothing open.'}`;
}

// Live link to the Board with the same filters.
const liveLink = (v) => (v.dept === 'all' && v.due === 'all' ? `${APP_URL}#/board` : `${APP_URL}#/board/${v.dept}/${v.due}`);

async function sharePicture(card, btn) {
  btn.disabled = true;
  try {
    const lib = await loadHtmlToImage();
    const blob = await lib.toBlob(card, { pixelRatio: 2, backgroundColor: '#fff' });
    const file = new File([blob], 'store-tasks.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'store-tasks.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Picture saved');
  } catch (e) {
    if (e.name !== 'AbortError') toast(e.message || 'Couldn\'t make the picture.');
  } finally { btn.disabled = false; }
}

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { prompt('Copy this:', text); }
}

function bind(root, store, draw) {
  const now = () => new Date();
  root.querySelector('#dept').addEventListener('change', (e) => { view.dept = e.target.value; draw(); });
  root.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { view.mode = b.dataset.mode; draw(); }));
  root.querySelectorAll('[data-due]').forEach((b) => b.addEventListener('click', () => { view.due = b.dataset.due; draw(); }));
  root.querySelector('#live').addEventListener('click', () => copy(liveLink(view), 'Link copied'));
  const main = root.querySelector('#send');
  main.addEventListener('click', () => {
    if (view.mode === 'picture') sharePicture(root.querySelector('#card'), main);
    else shareText(summaryText(store, view, now()));
  });
  root.querySelector('#copytext')?.addEventListener('click', () => copy(summaryText(store, view, now()), 'Text copied'));
}

function draw(root, store, role) {
  const now = new Date();
  const picture = view.mode === 'picture';
  const opts = [['all', 'All departments'], ...store.state.departments.map((d) => [String(d.id), d.name]), ['none', 'No department']]
    .map(([v, l]) => `<option value="${esc(v)}" ${v === view.dept ? 'selected' : ''}>${esc(l)}</option>`).join('');
  root.innerHTML = `
    <div class="screen pad sh">
      ${view.from === 'list' ? backLink('#/list', 'List') : backLink('#/board', 'Board')}
      <h1 class="h1">Share this view</h1>
      <label class="field">Department<select id="dept">${opts}</select></label>
      <div class="chips">${DUE_CHIPS.map(([k, l]) => `<button class="chip ${k === view.due ? 'on' : ''}" data-due="${k}">${l}</button>`).join('')}</div>
      <div class="seg">
        <button data-mode="picture" class="${picture ? 'on' : ''}">Picture</button>
        <button data-mode="text" class="${picture ? '' : 'on'}">Text summary</button>
      </div>
      ${picture ? pictureHtml(store, view, now) : `<div class="sh-text">${esc(summaryText(store, view, now))}</div>`}
    </div>
    <div class="sh-bar">
      <button class="btn btn-primary btn-big" id="send">${picture ? 'Share picture' : 'Share text'}</button>
      ${picture ? '' : '<button class="btn btn-outline btn-big" id="copytext">Copy</button>'}
      <button class="btn btn-outline btn-big" id="live">Copy live link</button>
    </div>`;
  bind(root, store, () => draw(root, store, role));
}

export default {
  render(root, { store, role }) {
    if (view.dept === null) view.dept = String(store.state.departments[0]?.id ?? 'all');
    draw(root, store, role);
  }
};
