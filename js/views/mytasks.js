// "My tasks": tasks given to the signed-in person, soonest due first, done ones last.
import { esc, fmtDue, dueBucket, statusPill, bottomNav, toast } from '../ui.js';
import { installStrip, bindInstall } from '../install.js';
import { APP_VERSION } from '../config.js';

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
  const id = esc(t.id);
  if (t.status === 'done') return `<button class="btn-text btn" data-set="todo" data-id="${id}">Reopen</button>`;
  const start = t.status === 'todo' ? `<button class="btn" data-set="doing" data-id="${id}">Start</button>` : '';
  return `${start}<button class="btn btn-primary" data-set="done" data-id="${id}">Done</button>`;
}

function card(store, t) {
  const late = dueBucket(t) === 'o';
  const extra = extras(store, t.id);
  return `<div class="card mt-card" data-open="${esc(t.id)}">
    <a class="mt-link" href="#/task/${esc(t.id)}">
      <span class="mt-title">${esc(t.title)}</span>
      <span class="mt-due ${late ? 'late' : ''}">${esc(fmtDue(t))}</span>
    </a>
    <div class="row">${statusPill(t.status)}${extra ? `<span class="mt-extras">${esc(extra)}</span>` : ''}<span class="spacer"></span>${buttons(t)}</div>
  </div>`;
}

// "Store manager" greets as Ziggy and IT as "there"; everyone else by first name.
function greeting(me) {
  if (me.name === 'Store manager') return 'Hi Ziggy';
  if (me.name === 'IT') return 'Hi there';
  return `Hi ${esc(String(me.name || '').trim().split(/\s+/)[0] || 'there')}`;
}

function draw(root, ctx) {
  const { store } = ctx;
  const mine = store.openTasks().filter((t) => t.owner_id === ctx.me.id).sort(byDue);
  const open = mine.filter((t) => t.status !== 'done').length;
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
  root.innerHTML = `<div class="screen">
    <div class="mt-head">
      <div class="muted">${esc(today)}</div>
      <h1 class="h1">${greeting(ctx.me)}</h1>
      <div class="muted">${open} open</div>
    </div>
    <div class="mt-body">
      ${installStrip()}
      ${mine.length ? mine.map((t) => card(store, t)).join('') : '<div class="card mt-empty">Nothing assigned to you right now.</div>'}
      <p class="mt-version">Version ${APP_VERSION}</p>
    </div>
    ${bottomNav(ctx.role, 'my')}
  </div>`;
  bindInstall(root);
}

async function onClick(store, e) {
  const b = e.target.closest('[data-set]');
  if (!b) {
    const c = e.target.closest('[data-open]');
    if (c && !e.target.closest('a, button')) location.hash = `#/task/${c.dataset.open}`;
    return;
  }
  try { await store.setStatus(b.dataset.id, b.dataset.set); } catch (err) { toast(err.message); }
}

export default {
  render(root, ctx) {
    root.onclick = (e) => onClick(ctx.store, e); // assigned, so re-renders never stack listeners
    draw(root, ctx);
  },
  update(root, ctx) { draw(root, ctx); }
};
