// #/add: quick add. Type or dictate a sentence, check the filled-in details, save.
import { esc, toast, backLink, go, shareText, deptColors, fmtWhen } from '../ui.js';
import { parseTask, defaultDue } from '../parse.js';
import { APP_URL } from '../config.js';

// "2026-12-23T15:00" (what <input type=datetime-local> uses) <-> ISO
const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);

const ADDED_KEY = 'st-added-once';
const addedOnce = () => { try { return !!localStorage.getItem(ADDED_KEY); } catch { return false; } };
const markAdded = () => { try { localStorage.setItem(ADDED_KEY, '1'); } catch { /* private mode: skip */ } };

const firstWord = (name) => String(name || '').trim().split(/\s+/)[0];

function examples(store) {
  const mgr = store.activePeople().find((p) => p.role === 'dept_manager');
  const dept = store.state.departments.find((d) => d.id !== mgr?.department_id) || store.state.departments[0];
  return [
    mgr && `${firstWord(mgr.name)} build the sale display Friday 3pm`,
    dept && `${dept.name} clean the case before close`,
    'Fix the leaking cooler door tomorrow'
  ].filter(Boolean);
}

function ownerOptions(store, me, role) {
  const people = store.activePeople();
  const deptName = (p) => store.dept(p.department_id)?.name || 'No department';
  const opts = [['', 'Pick someone']];
  people.filter((p) => p.role === 'dept_manager').forEach((p) => opts.push([p.id, `${p.name} · ${deptName(p)}`]));
  people.filter((p) => p.role === 'leader').forEach((p) => opts.push([p.id, `${p.name} · Leader`]));
  people.filter((p) => p.role === 'admin').forEach((p) => opts.push([p.id, p.id === me?.id ? `${p.name} (me)` : p.name]));
  return opts;
}

const optionHtml = (opts, sel) => opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(sel ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('');

function resultCard(store, r, ownerOpts) {
  const deptOpts = [['', 'No department'], ...store.state.departments.map((d) => [d.id, d.name])];
  return `<div class="card stack" id="add-result">
    <label class="field">Task<input id="f-title" value="${esc(r.title)}" maxlength="200" autocomplete="off"></label>
    <div class="stack" style="gap:10px">
      <label class="field" id="w-owner">Owner<select id="f-owner">${optionHtml(ownerOpts, r.owner_id)}</select></label>
      <label class="field" id="w-due">Due<input id="f-due" type="datetime-local" value="${esc(toLocalInput(r.due_at))}"></label>
    </div>
    <label class="field" id="w-dept">Department<select id="f-dept" class="add-dept">${optionHtml(deptOpts, r.department_id)}</select></label>
    <label class="field">Details for the ask (optional)<textarea id="f-ask" rows="3" placeholder="Anything they should know"></textarea></label>
    <div class="muted" id="add-hint"></div>
    <div class="add-warn" id="add-warn"></div>
  </div>
  <div class="grid2">
    <button class="btn btn-primary btn-big" id="add-save">Save</button>
    <button class="btn btn-big" id="add-save-text">Save and text it</button>
  </div>`;
}

export default {
  render(root, ctx) {
    const { store, role, me } = ctx;
    const state = { fromDept: false };
    const ownerOpts = ownerOptions(store, me?.person || me, role);
    root.innerHTML = `<div class="screen"><div class="pad stack">
      ${backLink('#/board', 'Board')}
      <h1 class="h1">New task</h1>
      <label class="field add-say">Type it, or tap the mic on your keyboard
        <textarea id="add-text" rows="3" placeholder="Harper build the berry display Friday 3pm"></textarea></label>
      ${addedOnce() ? '' : `<div class="chips"><span class="muted">Try:</span>${examples(store).map((e, i) => `<button class="chip" data-ex="${i}">${esc(e)}</button>`).join('')}</div>`}
      <button class="btn btn-primary btn-big" id="add-run">Fill in the details</button>
      <div id="add-out" class="stack"></div>
    </div></div>`;
    const $ = (sel) => root.querySelector(sel);
    const exs = examples(store);

    const refresh = () => {
      const owner = $('#f-owner').value, due = $('#f-due').value;
      $('#w-owner').classList.toggle('bad', !owner);
      $('#w-due').classList.toggle('bad', !due);
      const dept = store.dept(Number($('#f-dept').value) || $('#f-dept').value);
      const [bg, fg] = deptColors(dept);
      Object.assign($('#f-dept').style, { background: bg, color: fg, fontWeight: 700 });
      const deptName = store.dept(Number($('#f-dept').value))?.name;
      $('#add-hint').textContent = state.fromDept && deptName ? `Owner set from ${deptName}.` : '';
      const miss = [!owner && 'an owner', !due && 'a due time'].filter(Boolean);
      $('#add-warn').textContent = miss.length ? `Pick ${miss.join(' and ')}.` : '';
    };

    const fill = () => {
      const r = parseTask($('#add-text').value, { people: store.state.people, departments: store.state.departments });
      if (!r.due_at) r.due_at = defaultDue(); // no date said: 5 PM today, or 9 AM tomorrow after 5
      state.fromDept = r.fromDept;
      $('#add-out').innerHTML = resultCard(store, r, ownerOpts);
      refresh();
      $('#add-out').scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    };

    const save = async (andText) => {
      const title = $('#f-title').value.trim();
      if (!title) { toast('Give the task a name first.'); $('#f-title').focus(); return; }
      const btns = root.querySelectorAll('#add-save, #add-save-text');
      btns.forEach((b) => { b.disabled = true; });
      try {
        const dept = $('#f-dept').value;
        const row = await store.createTask({
          title, owner_id: $('#f-owner').value || null, department_id: dept ? Number(dept) : null,
          due_at: fromLocalInput($('#f-due').value), ask_text: $('#f-ask').value.trim() || null
        });
        markAdded();
        go('#/task/' + row.id);
        if (andText) await shareText(shareMessage(row));
      } catch (e) {
        toast(e.message);
        btns.forEach((b) => { b.disabled = false; });
      }
    };

    root.onclick = (e) => {
      const ex = e.target.closest('[data-ex]');
      if (ex) { $('#add-text').value = exs[+ex.dataset.ex]; fill(); }
      else if (e.target.closest('#add-run')) fill();
      else if (e.target.closest('#add-save-text')) save(true);
      else if (e.target.closest('#add-save')) save(false);
    };
    root.oninput = (e) => { if (e.target.id !== 'f-title' && e.target.id !== 'f-ask' && e.target.id !== 'add-text') refresh(); };
    root.onchange = (e) => {
      if (e.target.id === 'f-owner') {
        state.fromDept = false;
        const p = store.person(e.target.value);
        if (p) $('#f-dept').value = p.department_id ?? '';
      }
      if (e.target.id === 'f-dept') {
        // Picking a department hands the task to that department's manager, unless you already chose
        // a leader or the store manager, or the owner already works there.
        const id = Number(e.target.value), cur = store.person($('#f-owner').value);
        const mgr = store.activePeople().find((p) => p.role === 'dept_manager' && p.department_id === id);
        state.fromDept = false;
        if (mgr && (!cur || (cur.role === 'dept_manager' && cur.department_id !== id))) { $('#f-owner').value = mgr.id; state.fromDept = true; }
      }
      if (e.target.closest('#add-result')) refresh();
    };
    // Text typed or dictated into the quick-add box on the Board or List arrives here.
    const quick = sessionStorage.getItem('st-quick');
    if (quick) { sessionStorage.removeItem('st-quick'); $('#add-text').value = quick; fill(); }
  },
  // Live updates must not wipe what someone is typing.
  update() {}
};

function shareMessage(row) {
  const due = row.due_at ? ` — due ${fmtWhen(row.due_at)}` : '';
  return `New task for you: ${row.title}${due}. ${APP_URL}#/task/${row.id}`;
}
