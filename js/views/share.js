// #/share: send a department's open tasks as a picture or as text.
import { esc, toast, backLink, shareText, deptColors, dueBucket, fmtDueShort, fmtWhen } from '../ui.js';
import { APP_URL } from '../config.js';

const view = { dept: null, mode: 'picture' }; // dept: department id as a string, or 'all'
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

// Open tasks due within 7 days (or overdue) for the chosen department, soonest first.
function openRows(store, deptId, now) {
  return store.openTasks()
    .filter((t) => t.status !== 'done' && t.due_at && ['o', 't', 'w'].includes(dueBucket(t, now)))
    .filter((t) => deptId === 'all' || String(t.department_id) === deptId)
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
}

const deptById = (store, id) => store.state.departments.find((d) => String(d.id) === id) || null;
const ownerName = (store, t) => store.person(t.owner_id)?.name || 'Unassigned';
const whoOf = (store, t, all) => (all ? store.dept(t.department_id)?.name || 'No department' : ownerName(store, t));

function pictureHtml(store, deptId, now) {
  const all = deptId === 'all';
  const dept = all ? null : deptById(store, deptId);
  const rows = openRows(store, deptId, now);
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
        <div class="sh-name">${esc(all ? 'All departments' : dept?.name || '')}</div>
        <span class="pill" style="background:${bg};color:${fg}">${rows.length} open</span>
      </div>
      <div class="muted">Open tasks this week · as of ${esc(asOf(now))}</div>
      <div>${list}</div>
      <div class="sh-foot">Store Tasks · sorted by due date</div>
    </div>`;
}

function summaryText(store, deptId, now) {
  const all = deptId === 'all';
  const rows = openRows(store, deptId, now);
  const name = all ? 'All departments' : deptById(store, deptId)?.name || '';
  const lines = rows.map((t) => `• ${t.title} · ${whoOf(store, t, all)} · ${dueBucket(t, now) === 'o' ? 'LATE, ' : ''}${fmtWhen(t.due_at, now)}`);
  return `${name}: open tasks this week (as of ${asOf(now)})\n${lines.join('\n') || 'Nothing open.'}`;
}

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
  root.querySelector('#live').addEventListener('click', () => copy(`${APP_URL}#/board/${view.dept === 'all' ? '' : view.dept}`.replace(/\/$/, ''), 'Link copied'));
  const main = root.querySelector('#send');
  main.addEventListener('click', () => {
    if (view.mode === 'picture') sharePicture(root.querySelector('#card'), main);
    else shareText(summaryText(store, view.dept, now()));
  });
  root.querySelector('#copytext')?.addEventListener('click', () => copy(summaryText(store, view.dept, now()), 'Text copied'));
}

function draw(root, store, role) {
  const now = new Date();
  const picture = view.mode === 'picture';
  const opts = [['all', 'All departments'], ...store.state.departments.map((d) => [String(d.id), d.name])]
    .map(([v, l]) => `<option value="${esc(v)}" ${v === view.dept ? 'selected' : ''}>${esc(l)}</option>`).join('');
  root.innerHTML = `
    <div class="screen pad sh">
      ${backLink('#/board', 'Board')}
      <h1 class="h1">Share this view</h1>
      <label class="field">Department<select id="dept">${opts}</select></label>
      <div class="seg">
        <button data-mode="picture" class="${picture ? 'on' : ''}">Picture</button>
        <button data-mode="text" class="${picture ? '' : 'on'}">Text summary</button>
      </div>
      ${picture ? pictureHtml(store, view.dept, now) : `<div class="sh-text">${esc(summaryText(store, view.dept, now))}</div>`}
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
