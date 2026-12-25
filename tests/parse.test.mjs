import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTask, defaultDue } from '../js/parse.js';

// Tuesday, Dec 22 2026, 9:30 AM (phone-local time)
const NOW = new Date(2026, 11, 22, 9, 30);
const departments = [
  { id: 1, name: 'Front end' }, { id: 2, name: 'Produce' }, { id: 3, name: 'Deli' },
  { id: 4, name: 'Chinese kitchen' }, { id: 5, name: 'GM' }, { id: 6, name: 'Bakery' }, { id: 7, name: 'Overnight' }
];
const people = [
  { id: 'morgan', name: 'Morgan', role: 'dept_manager', department_id: 2, active: true },
  { id: 'harper', name: 'Harper', role: 'dept_manager', department_id: 3, active: true },
  { id: 'logan', name: 'Logan', role: 'dept_manager', department_id: 4, active: true },
  { id: 'cal', name: 'Cal', role: 'dept_manager', department_id: 6, active: true },
  { id: 'ray', name: 'Ray', role: 'dept_manager', department_id: 7, active: true },
  { id: 'alexw', name: 'Alex W.', role: 'dept_manager', department_id: 1, active: true },
  { id: 'alexs', name: 'Alex S.', role: 'leader', department_id: null, active: true },
  { id: 'riley', name: 'Riley', role: 'leader', department_id: null, active: true },
  { id: 'gone', name: 'Quinn', role: 'dept_manager', department_id: 5, active: false },
  { id: 'sm', name: 'Store manager', role: 'admin', department_id: null, active: true }
];
const run = (text, now = NOW) => parseTask(text, { people, departments, now });
// "2026-12-23 15:00" in local time
const local = (iso) => { const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const due = (text, now) => { const r = run(text, now); return r.due_at && local(r.due_at); };

test('exact first name sets owner and their department, name leaves the title', () => {
  const r = run('Harper build berry display Friday 3pm');
  assert.equal(r.owner_id, 'harper');
  assert.equal(r.department_id, 3);
  assert.equal(r.title, 'Build berry display');
  assert.equal(r.fromDept, false);
  assert.deepEqual(r.missing, []);
});

test('name is case-insensitive and tolerates a trailing comma', () => {
  assert.equal(run('HARPER, wipe the counters').owner_id, 'harper');
});

test('one-edit typo matches names of 5+ letters', () => {
  assert.equal(run('Morgn pull dented cans').owner_id, 'morgan');
  assert.equal(run('Harpper pull dented cans').owner_id, 'harper');
});

test('short words never fuzzy-match short names (ran/Ray, can/Cal)', () => {
  assert.equal(run('ran out of bags at register').owner_id, null);
  assert.equal(run('can you mop aisle 5').owner_id, null);
  assert.equal(run('Cal fix the oven').owner_id, 'cal');
});

test('leader owner has no department', () => {
  const r = run('Riley review the schedule tomorrow');
  assert.equal(r.owner_id, 'riley');
  assert.equal(r.department_id, null);
});

test('inactive people and admins are never matched', () => {
  assert.equal(run('Quinn restock').owner_id, null);
  assert.equal(run('store manager sign off').owner_id, null);
});

test('two Alexes: "alex w" and "alex s" pick the right one', () => {
  const w = run('alex w check the ice bed');
  assert.equal(w.owner_id, 'alexw');
  assert.equal(w.title, 'Check the ice bed');
  assert.equal(run('Alex S. walk the store').owner_id, 'alexs');
});

test('bare "alex" with two Alexes picks nobody and flags owner', () => {
  const r = run('alex fix the door tomorrow');
  assert.equal(r.owner_id, null);
  assert.deepEqual(r.missing, ['owner']);
});

test('department word fills in that department manager and leaves the title', () => {
  const r = run('Deli clean slicer before close');
  assert.equal(r.department_id, 3);
  assert.equal(r.owner_id, 'harper');
  assert.equal(r.fromDept, true);
  assert.equal(r.title, 'Clean slicer');
});

test('multi-word and short department names', () => {
  assert.equal(run('front end restock bags').department_id, 1);
  assert.equal(run('Front   End restock bags').owner_id, 'alexw');
  assert.equal(run('chinese kitchen deep clean fryer').owner_id, 'logan');
  assert.equal(run('gm reset the aisle').department_id, 5);
});

test('department with no active manager sets department but flags owner', () => {
  const r = run('gm reset the aisle Friday');
  assert.equal(r.department_id, 5);
  assert.equal(r.owner_id, null);
  assert.equal(r.fromDept, false);
  assert.deepEqual(r.missing, ['owner']);
});

test('department words match whole words only', () => {
  assert.equal(run('mop the gmail room').department_id, null);
});

test('a named person wins over a department word and the word stays in the title', () => {
  const r = run('Harper restock produce tomorrow');
  assert.equal(r.owner_id, 'harper');
  assert.equal(r.department_id, 3);
  assert.equal(r.fromDept, false);
  assert.equal(r.title, 'Restock produce');
});

test('a leader plus a department word files the task under that department', () => {
  const r = run('Riley check produce coolers');
  assert.equal(r.owner_id, 'riley');
  assert.equal(r.department_id, 2);
});

test('today, tomorrow and tonight', () => {
  assert.equal(due('mop today'), '2026-12-22 17:00');
  assert.equal(due('mop tomorrow'), '2026-12-23 09:00');
  assert.equal(due('mop tonight'), '2026-12-22 22:00');
});

test('weekday names pick the next occurrence at the default time', () => {
  assert.equal(due('mop Friday'), '2026-12-25 09:00');
  assert.equal(due('mop monday'), '2026-12-28 09:00');
});

test('weekday that is today: today if the time is ahead, next week if not', () => {
  assert.equal(due('mop Tuesday 3pm'), '2026-12-22 15:00');
  assert.equal(due('mop Tuesday 8am'), '2026-12-29 08:00');
  assert.equal(due('mop Tuesday'), '2026-12-22 17:00');
});

test('"next <weekday>" is that weekday in the following Monday-to-Sunday week', () => {
  assert.equal(due('mop next friday'), '2027-01-01 09:00');
  assert.equal(due('mop next monday'), '2026-12-28 09:00');
  assert.equal(due('mop next tuesday 9am'), '2026-12-29 09:00');
});

test('m/d and m/d/yy dates', () => {
  assert.equal(due('inventory 12/30'), '2026-12-30 09:00');
  assert.equal(due('inventory 1/5'), '2027-01-05 09:00');
  assert.equal(due('inventory 3/9/27 2pm'), '2027-03-09 14:00');
});

test('times: 3pm, 3:30 pm, 3p, 15:00, noon, midnight', () => {
  assert.equal(due('mop tomorrow 3pm'), '2026-12-23 15:00');
  assert.equal(due('mop tomorrow 3:30 pm'), '2026-12-23 15:30');
  assert.equal(due('mop tomorrow 3p'), '2026-12-23 15:00');
  assert.equal(due('mop tomorrow 15:00'), '2026-12-23 15:00');
  assert.equal(due('mop tomorrow 12am'), '2026-12-23 00:00');
  assert.equal(due('mop tomorrow noon'), '2026-12-23 12:00');
  assert.equal(due('mop Friday midnight'), '2026-12-25 00:00');
});

test('store phrases', () => {
  assert.equal(due('mop before close'), '2026-12-22 21:00');
  assert.equal(due('mop by close'), '2026-12-22 21:00');
  assert.equal(due('mop end of day'), '2026-12-22 21:00');
  assert.equal(due('mop before open'), '2026-12-23 07:00');
  assert.equal(due('mop Friday before close'), '2026-12-25 21:00');
});

test('time without a day: today if still ahead, tomorrow if it already passed', () => {
  assert.equal(due('mop 3pm'), '2026-12-22 15:00');
  assert.equal(due('mop 8am'), '2026-12-23 08:00');
  assert.equal(due('mop 9:30am'), '2026-12-23 09:30'); // exactly now counts as passed
});

test('no day or time leaves due empty and flags it', () => {
  const r = run('Harper mop the floor');
  assert.equal(r.due_at, null);
  assert.deepEqual(r.missing, ['due']);
});

test('due_at is an ISO string', () => {
  assert.match(run('mop tomorrow').due_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
});

test('title drops filler and capitalizes', () => {
  assert.equal(run('please tell Harper to build berry display by Friday at 3pm').title, 'Build berry display');
  assert.equal(run('can you ask Logan to wipe the fryer').title, 'Wipe the fryer');
  assert.equal(run('have the new guy sweep the lot tomorrow').title, 'Sweep the lot');
  assert.equal(run('fix the leaking cooler door tomorrow').title, 'Fix the leaking cooler door');
});

test('title keeps words that only look like filler in the middle', () => {
  assert.equal(run('Move boxes to the dock on aisle 5').title, 'Move boxes to the dock on aisle 5');
});

test('empty text gives an empty title and both flags', () => {
  const r = run('   ');
  assert.equal(r.title, '');
  assert.deepEqual(r.missing, ['owner', 'due']);
});

test('a day with no time: 5 PM if it is today, 9 AM on a later day', () => {
  assert.equal(due('mop Tuesday'), '2026-12-22 17:00');                              // today, before 5
  assert.equal(due('mop Tuesday', new Date(2026, 11, 22, 18, 0)), '2026-12-29 09:00'); // past 5: next week
});

test('an empty due date starts at 5 PM today, or 9 AM tomorrow after 5 PM', () => {
  assert.equal(local(defaultDue(NOW)), '2026-12-22 17:00');
  assert.equal(local(defaultDue(new Date(2026, 11, 22, 17, 30))), '2026-12-23 09:00');
});
