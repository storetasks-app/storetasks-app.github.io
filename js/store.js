// The data layer. Every screen reads and writes through `store`; none talks to Supabase directly.
//
// - Loads people, departments, open tasks and their updates, and keeps them live (realtime).
// - Keeps a copy on the phone (localStorage) so the app opens with no signal.
// - Queues status changes and notes made offline, and sends them when the signal returns.
// - Demo mode (?demo=admin|leader|dept_manager) runs on sample data with no database, for testing.
//
// The database enforces every permission. The `can` checks here only decide which buttons to show.

import { SUPABASE_URL, SUPABASE_KEY, MEDIA_BUCKET, APP_URL, INBOX_START } from './config.js';
import { demoData } from './demo-data.js';

const CACHE_KEY = 'st-cache-v1';
const QUEUE_KEY = 'st-queue-v1';
const params = new URLSearchParams(location.search);
const DEMO = params.get('demo');
// Optional ?profile=x keeps a separate sign-in per profile (testing several roles in one browser).
const PROFILE = params.get('profile') || '';

const listeners = new Set();
const state = { me: null, people: [], departments: [], tasks: [], updates: [], reads: [], online: navigator.onLine, ready: false, demo: !!DEMO };
const emit = () => listeners.forEach((fn) => fn(state));

let sb = null; // Supabase client
const ready = () => { state.ready = true; emit(); };

// ---------------- local copy and offline queue ----------------
const save = () => {
  if (DEMO) return;
  const { me, people, departments, tasks, updates, reads } = state;
  try { localStorage.setItem(CACHE_KEY + PROFILE, JSON.stringify({ me, people, departments, tasks, updates, reads })); } catch { /* storage full: skip */ }
};
const loadCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY + PROFILE)) || null; } catch { return null; } };
const wipeCache = () => { localStorage.removeItem(CACHE_KEY + PROFILE); localStorage.removeItem(QUEUE_KEY + PROFILE); };
const queue = () => { try { return JSON.parse(localStorage.getItem(QUEUE_KEY + PROFILE)) || []; } catch { return []; } };
const setQueue = (q) => localStorage.setItem(QUEUE_KEY + PROFILE, JSON.stringify(q));
const isNetworkError = (e) => !navigator.onLine || /fetch|network|Failed to fetch|Load failed/i.test(String(e?.message || e));

// Runs a write now, or queues it if there's no signal. `apply` updates the local copy right away.
async function write(op, args, apply) {
  apply?.();
  emit(); save();
  if (DEMO) return;
  if (!navigator.onLine) { setQueue([...queue(), { op, args }]); return; }
  try { await OPS[op](...args); }
  catch (e) {
    if (isNetworkError(e)) setQueue([...queue(), { op, args }]);
    else { await refresh(); throw e; }
  }
}

async function flushQueue() {
  const q = queue();
  if (!q.length || !sb) return;
  const rest = [];
  for (const item of q) {
    try { await OPS[item.op](...item.args); }
    catch (e) { if (isNetworkError(e)) rest.push(item); /* refused by the database: drop it */ }
  }
  setQueue(rest);
  await refresh();
}

// The database calls behind the queueable writes.
const must = ({ error }) => { if (error) throw error; };
const OPS = {
  setStatus: async (id, status) => must(await sb.from('tasks').update({ status }).eq('id', id)),
  addUpdate: async (row) => must(await sb.from('task_updates').insert(row)),
  editUpdate: async (id, body) => must(await sb.from('task_updates').update({ body }).eq('id', id)),
  removeUpdate: async (id) => must(await sb.from('task_updates').update({ deleted_at: new Date().toISOString() }).eq('id', id)),
  markRead: async (personId, ids) => must(await sb.from('inbox_reads').upsert(ids.map((update_id) => ({ person_id: personId, update_id })), { onConflict: 'person_id,update_id', ignoreDuplicates: true }))
};

// ---------------- loading ----------------
async function refresh() {
  if (DEMO || !sb || !navigator.onLine) return;
  const [p, d, t, u] = await Promise.all([
    sb.from('people').select('*').order('name'),
    sb.from('departments').select('*').order('sort'),
    sb.from('tasks').select('*').order('due_at', { ascending: true, nullsFirst: false }),
    sb.from('task_updates').select('*').order('created_at', { ascending: false })
  ]);
  for (const r of [p, d, t, u]) if (r.error) throw r.error;
  const myId = state.me?.person?.id;
  const mine = p.data.find((x) => x.id === myId && x.active);
  if (!mine) { signedOut(); return; }
  const reads = await loadReads(mine.role);
  Object.assign(state, { people: p.data, departments: d.data, tasks: t.data, updates: u.data, reads, me: { person: mine, role: mine.role } });
  save(); emit();
}

// The Inbox's read marks (store manager and leaders only). If the inbox database script hasn't been run yet,
// keep what's on the phone rather than failing the whole refresh.
async function loadReads(role) {
  if (!['admin', 'leader'].includes(role)) return [];
  const { data, error } = await sb.from('inbox_reads').select('update_id');
  return error ? state.reads || [] : data.map((r) => r.update_id);
}

function signedOut() {
  wipeCache();
  Object.assign(state, { me: null, people: [], departments: [], tasks: [], updates: [], reads: [] });
  state.signedOut = true;
  emit();
}

let refreshTimer = null;
const refreshSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refresh().catch(() => {}), 400); };

function subscribe() {
  sb.channel('live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, refreshSoon)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'task_updates' }, refreshSoon)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'people' }, refreshSoon)
    .subscribe((status) => { if (status === 'SUBSCRIBED') refreshSoon(); }); // reconnected: catch up on anything missed
  // Phones drop the live connection while locked or in the background: catch up when the app comes back.
  if (!subscribe.bound) {
    subscribe.bound = true;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshSoon(); });
  }
}

// ---------------- start-up ----------------
// Returns one of: 'ok', 'needs-invite' (no login yet), 'signed-out' (removed, or invite resent to a new phone)
async function init() {
  window.addEventListener('online', () => { state.online = true; emit(); flushQueue().catch(() => {}); });
  window.addEventListener('offline', () => { state.online = false; emit(); });

  if (DEMO) {
    Object.assign(state, demoData(DEMO));
    ready();
    return 'ok';
  }

  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'st-auth' + PROFILE }
  });

  const cached = loadCache();
  if (cached?.me) { Object.assign(state, cached); ready(); }

  const { data: { session } } = await sb.auth.getSession();
  if (!session) { wipeCache(); ready(); return 'needs-invite'; }

  if (!navigator.onLine) return cached?.me ? 'ok' : 'needs-invite';

  const me = await findMe(session.user.id);
  if (!me) { signedOut(); ready(); return 'signed-out'; }
  state.me = { person: me, role: me.role };
  await refresh();
  if (state.signedOut) return 'signed-out';
  subscribe();
  flushQueue().catch(() => {});
  ready();
  return 'ok';
}

async function findMe(uid) {
  const { data, error } = await sb.from('devices').select('person_id').eq('user_id', uid).maybeSingle();
  if (error || !data) return null;
  const { data: p } = await sb.from('people').select('*').eq('id', data.person_id).maybeSingle();
  return p && p.active ? p : null;
}

// Claims a one-time invite for this phone. Throws with a readable message if the link is used or expired.
async function claimInvite(token) {
  if (DEMO) return state.me.person;
  let { data: { session } } = await sb.auth.getSession();
  if (!session) {
    const { error } = await sb.auth.signInAnonymously();
    if (error) throw error;
  }
  const { data, error } = await sb.rpc('claim_invite', { p_token: token });
  if (error) throw new Error(error.message);
  wipeCache();
  state.signedOut = false;
  state.me = { person: data, role: data.role };
  await refresh();
  subscribe();
  return data;
}

// ---------------- lookups ----------------
const person = (id) => state.people.find((p) => p.id === id) || null;
const dept = (id) => state.departments.find((d) => d.id === id) || null;
const task = (id) => state.tasks.find((t) => t.id === id) || null;
const activePeople = () => state.people.filter((p) => p.active);
const openTasks = () => state.tasks.filter((t) => !t.deleted_at);
const deletedTasks = () => state.tasks.filter((t) => t.deleted_at);
// Updates for a task, newest first. Ask media (is_ask) included; deleted ones left out.
const updatesFor = (taskId) => state.updates.filter((u) => u.task_id === taskId && !u.deleted_at);
const photoCount = (taskId) => updatesFor(taskId).filter((u) => u.kind === 'photo').length;
const inviteUrl = (token) => `${APP_URL}?invite=${token}`;

// ---------------- inbox ----------------
// Notes, photos and voice notes on open tasks, from anyone but me, newest first. Store manager and leaders only.
const INBOX_KINDS = ['note', 'photo', 'voice'];
const inboxStart = () => {
  const added = state.me?.person?.created_at;
  return added && added > INBOX_START ? new Date(added) : new Date(INBOX_START);
};
function inboxItems() {
  if (!can.assign) return [];
  const myId = state.me.person.id;
  return state.updates
    .filter((u) => !u.is_ask && !u.deleted_at && INBOX_KINDS.includes(u.kind) && u.author_id !== myId && !String(u.id).startsWith('local-'))
    .filter((u) => { const t = task(u.task_id); return t && !t.deleted_at; })
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}
// Read: opened by me, or posted before my inbox started (not counted in demo mode).
const isRead = (u) => state.reads.includes(u.id) || (!DEMO && new Date(u.created_at) < inboxStart());
const unreadCount = () => inboxItems().filter((u) => !isRead(u)).length;
// Open tasks past their due time. A live list: no read marks.
const overdueTasks = (now = new Date()) => openTasks()
  .filter((t) => t.status !== 'done' && t.due_at && new Date(t.due_at) < now)
  .sort((a, b) => String(a.due_at).localeCompare(String(b.due_at)));

const can = {
  get assign() { return ['admin', 'leader'].includes(state.me?.role); },
  get admin() { return state.me?.role === 'admin'; },
  // Change status and add updates: admins and leaders on any task, department managers only on their own.
  work(t) { return !!t && (this.assign || t.owner_id === state.me?.person?.id); }
};

// ---------------- writes ----------------
const nowIso = () => new Date().toISOString();
const localId = () => 'local-' + Math.random().toString(36).slice(2);

function setStatus(id, status) {
  return write('setStatus', [id, status], () => {
    const t = task(id); if (!t) return;
    t.status = status;
    t.done_at = status === 'done' ? nowIso() : null;
    t.done_by = status === 'done' ? state.me.person.id : null;
  });
}

// row: { task_id, kind: 'note'|'photo'|'voice', body?, media_path?, thumb_path?, duration_s?, is_ask? }
function addUpdate(row) {
  const full = { is_ask: false, ...row };
  return write('addUpdate', [full], () => state.updates.unshift({ id: localId(), author_id: state.me.person.id, created_at: nowIso(), ...full }));
}
function editUpdate(id, body) {
  return write('editUpdate', [id, body], () => { const u = state.updates.find((x) => x.id === id); if (u) { u.body = body; u.edited_at = nowIso(); } });
}
// Marks inbox items read. Quiet on failure: a read mark is never worth an error message.
function markRead(ids) {
  const fresh = ids.filter((id) => !state.reads.includes(id) && !String(id).startsWith('local-'));
  if (!fresh.length || !can.assign) return Promise.resolve();
  return write('markRead', [state.me.person.id, fresh], () => { state.reads = [...state.reads, ...fresh]; }).catch(() => {});
}
function removeUpdate(id) {
  return write('removeUpdate', [id], () => { const u = state.updates.find((x) => x.id === id); if (u) u.deleted_at = nowIso(); });
}

// These need a signal (they change who-sees-what, so no offline queue).
async function online(fn) {
  if (DEMO) return fn(true);
  if (!navigator.onLine) throw new Error('No signal. Try again when you\'re connected.');
  const out = await fn(false);
  await refresh();
  return out;
}

// t: { title, owner_id, department_id, due_at, ask_text }
const createTask = (t) => online(async (demo) => {
  if (demo) { const row = { id: localId(), status: 'todo', created_at: nowIso(), created_by: state.me.person.id, ...t }; state.tasks.push(row); emit(); return row; }
  const { data, error } = await sb.from('tasks').insert(t).select().single();
  if (error) throw error;
  return data;
});
const editTask = (id, patch) => online(async (demo) => {
  if (demo) { Object.assign(task(id), patch); emit(); return; }
  must(await sb.from('tasks').update(patch).eq('id', id));
});
const deleteTask = (id) => editTask(id, { deleted_at: nowIso() });
const restoreTask = (id) => editTask(id, { deleted_at: null });

async function history(taskId) {
  if (DEMO) return [{ action: 'created', actor_id: task(taskId)?.created_by, at: task(taskId)?.created_at, after: task(taskId) }];
  const { data, error } = await sb.from('activity').select('*').eq('task_id', taskId).order('at', { ascending: false }).limit(50);
  if (error) throw error;
  return data;
}

// p: { name, role, department_id }. Returns { person, url } where url is the one-time invite link.
const addPerson = (p) => online(async (demo) => {
  if (demo) { const row = { id: localId(), active: true, created_at: nowIso(), ...p }; state.people.push(row); emit(); return { person: row, url: inviteUrl('demo') }; }
  const { data: row, error } = await sb.from('people').insert(p).select().single();
  if (error) throw error;
  const { data: inv, error: e2 } = await sb.from('invites').insert({ person_id: row.id }).select().single();
  if (e2) throw e2;
  return { person: row, url: inviteUrl(inv.token) };
});
const resendInvite = (personId) => online(async (demo) => {
  if (demo) return inviteUrl('demo');
  const { data, error } = await sb.from('invites').insert({ person_id: personId }).select().single();
  if (error) throw error;
  return inviteUrl(data.token);
});
// reassign: { [taskId]: newOwnerId | null }
const removePerson = (personId, reassign = {}) => online(async (demo) => {
  for (const [tid, owner] of Object.entries(reassign)) {
    if (demo) task(tid).owner_id = owner; else must(await sb.from('tasks').update({ owner_id: owner }).eq('id', tid));
  }
  if (demo) { person(personId).active = false; emit(); return; }
  must(await sb.from('people').update({ active: false }).eq('id', personId));
});
// Admin only: invite rows { person_id, created_at, expires_at, claimed_at } for showing who has joined.
async function invites() {
  if (DEMO) return state.people.map((p) => ({ person_id: p.id, created_at: nowIso(), expires_at: nowIso(), claimed_at: p.name === 'Parker' ? null : nowIso() }));
  const { data, error } = await sb.from('invites').select('person_id, created_at, expires_at, claimed_at').order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}
const editPerson = (personId, patch) => online(async (demo) => {
  if (demo) { Object.assign(person(personId), patch); emit(); return; }
  must(await sb.from('people').update(patch).eq('id', personId));
});

// ---------------- media files ----------------
async function upload(path, blob, contentType) {
  if (DEMO) return path;
  if (!navigator.onLine) throw new Error('Photos and voice notes need a signal to upload.');
  const { error } = await sb.storage.from(MEDIA_BUCKET).upload(path, blob, { contentType, upsert: false });
  if (error) throw error;
  return path;
}
const urlCache = new Map();
async function mediaUrl(path) {
  if (DEMO || !path) return null;
  const hit = urlCache.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await sb.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
  if (error) return null;
  urlCache.set(path, { url: data.signedUrl, exp: Date.now() + 3300 * 1000 });
  return data.signedUrl;
}

export const store = {
  state, init, claimInvite, refresh,
  on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  person, dept, task, activePeople, openTasks, deletedTasks, updatesFor, photoCount, can,
  setStatus, addUpdate, editUpdate, removeUpdate,
  inboxItems, isRead, unreadCount, overdueTasks, markRead,
  createTask, editTask, deleteTask, restoreTask, history,
  addPerson, resendInvite, removePerson, editPerson, inviteUrl, invites,
  upload, mediaUrl,
  get me() { return state.me; }
};
