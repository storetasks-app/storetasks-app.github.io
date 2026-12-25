// "My tasks": tasks given to the signed-in person, soonest due first, done ones last.
import { esc, fmtDue, dueBucket, statusPill, bottomNav, toast } from '../ui.js';
import { installStrip, bindInstall } from '../install.js';

const ROLE_LABEL = { admin: 'Store manager', leader: 'Assistant store leader', dept_manager: 'Department manager' };

const byDue = (a, b) => {
  if ((a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
  if (!a.due_at !== !b.due_at) return a.due_at ? -1 : 1;
  return String(a.due_at || '').localeCompare(String(b.due_at || ''));
};

const plural = (n, word) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '');

function extras(store, id) {
  const ups = store.updatesFor(id);
  const photos = ups.filter((u) => u.kind === 'photo').length;
  const voice = ups.filter((u) => u.kind === 'voice').length;
  return [plural(photos, 'photo'), plural(voice, 'voice note')].filter(Boolean).join(' · ');
}

function buttons(t) {
  if (t.status === 'done') return `<button class="btn" data-set="todo" data-id="${esc(t.id)}">Reopen</button>`;
  const start = t.status === 'todo' ? `<button class="btn btn-outline" data-set="doing" data-id="${esc(t.id)}">Start</button>` : '';
  return `${start}<button class="btn btn-primary" data-set="done" data-id="${esc(t.id)}">Done</button>`;
}

function card(store, t) {
  const late = dueBucket(t) === 'o';
  return `<div class="card mt-card">
    <a class="mt-link" href="#/task/${esc(t.id)}">
      <span class="mt-title">${esc(t.title)}</span>
      <span class="mt-due ${late ? 'late' : ''}">${esc(fmtDue(t))}</span>
    </a>
    <div class="row">${statusPill(t.status)}<span class="mt-extras">${esc(extras(store, t.id))}</span><span class="spacer"></span>${buttons(t)}</div>
  </div>`;
}

function headerLine(ctx) {
  const dept = ctx.store.dept(ctx.me.department_id);
  const day = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  return `${day} · ${ctx.me.name} · ${dept ? dept.name : ROLE_LABEL[ctx.role] || ''}`;
}

function draw(root, ctx) {
  const { store } = ctx;
  const mine = store.openTasks().filter((t) => t.owner_id === ctx.me.id).sort(byDue);
  const open = mine.filter((t) => t.status !== 'done').length;
  root.innerHTML = `<div class="screen">
    <div class="mt-head">
      <div class="sub">${esc(headerLine(ctx))}</div>
      <h1 class="h1">My tasks</h1>
      <div class="sub">${open} open · soonest first</div>
    </div>
    <div class="mt-body">
      ${installStrip()}
      ${mine.length ? mine.map((t) => card(store, t)).join('') : '<div class="card mt-empty">Nothing assigned to you right now.</div>'}
      <p class="muted mt-foot">Done tasks stay here through tomorrow, then they're cleared for good, photos and all.</p>
    </div>
    ${bottomNav(ctx.role, 'my')}
  </div>`;
  bindInstall(root);
}

async function onClick(store, e) {
  const b = e.target.closest('[data-set]');
  if (!b) return;
  try { await store.setStatus(b.dataset.id, b.dataset.set); } catch (err) { toast(err.message); }
}

export default {
  render(root, ctx) {
    root.onclick = (e) => onClick(ctx.store, e); // assigned, so re-renders never stack listeners
    draw(root, ctx);
  },
  update(root, ctx) { draw(root, ctx); }
};
