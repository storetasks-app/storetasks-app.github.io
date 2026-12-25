// Quick add: turns a typed or dictated sentence into task fields.
// Pure functions only (no DOM), so it can be unit tested with `node --test tests/`.
import { STORE_HOURS } from './config.js';

const DAY_MS = 86400000;
const WEEKDAYS = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tues: 2, tue: 2, wednesday: 3, weds: 3, wed: 3,
  thursday: 4, thurs: 4, thur: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6
};
const WD_SRC = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join('|');
const PHRASES = [
  { src: 'before\\s+close|by\\s+close|end\\s+of\\s+day|eod', time: STORE_HOURS.close, day: 0 },
  { src: 'before\\s+open|by\\s+open', time: STORE_HOURS.open, day: 1 },
  { src: 'tonight', time: STORE_HOURS.tonight, day: 0 }
];

const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const at = (day, min) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(min / 60), min % 60);
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---- text helpers ----
// Finds `src` as a whole word/phrase (no lookbehind: older iPhones can't parse it).
function findWord(str, src) {
  const m = new RegExp('(^|[^a-z0-9])(' + src + ')(?![a-z0-9])', 'i').exec(str);
  return m ? { m, start: m.index + m[1].length, end: m.index + m[0].length } : null;
}
const cut = (str, hit) => str.slice(0, hit.start) + ' ' + str.slice(hit.end);

function distance1(a, b) { // true if a and b differ by at most one edit
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

// ---- who ----
const firstName = (p) => p.name.trim().split(/\s+/)[0].toLowerCase();
const secondName = (p) => (p.name.trim().split(/\s+/)[1] || '').toLowerCase().replace(/[^a-z]/g, '');

// Narrow people who share a first name using the word after it ("alex w", "alex wilson").
function narrow(cands, rest, end) {
  const follow = /^\.?\s+([a-z]+)\.?/i.exec(rest.slice(end));
  if (!follow || cands.length < 1) return { cands, end };
  const f = follow[1].toLowerCase();
  const hit = cands.filter((p) => { const s = secondName(p); return s && (s === f || (f.length === 1 && s.startsWith(f))); });
  return hit.length ? { cands: hit, end: end + follow[0].length } : { cands, end };
}

function findPerson(rest, people) {
  const words = [...rest.matchAll(/[A-Za-z]+/g)];
  for (const fuzzy of [false, true]) {
    for (const w of words) {
      const lw = w[0].toLowerCase();
      const cands = people.filter((p) => { const f = firstName(p); return fuzzy ? f.length >= 5 && lw.length >= 5 && f !== lw && distance1(lw, f) : f === lw; });
      if (!cands.length) continue;
      const end0 = w.index + w[0].length;
      const n = fuzzy ? { cands, end: end0 } : narrow(cands, rest, end0);
      if (n.cands.length !== 1) continue; // two people could match: don't guess
      return { person: n.cands[0], rest: cut(rest, { start: w.index, end: n.end }) };
    }
  }
  return null;
}

function findDept(rest, departments) {
  const sorted = [...departments].sort((a, b) => b.name.length - a.name.length);
  for (const d of sorted) {
    const hit = findWord(rest, d.name.trim().split(/\s+/).map(escRe).join('\\s+'));
    if (hit) return { dept: d, hit };
  }
  return null;
}

// ---- when ----
function findClock(rest) {
  let hit = findWord(rest, '(\\d{1,2})(?::(\\d{2}))?(?:\\s*(a\\.?m\\.?|p\\.?m\\.?)|(a|p))');
  if (hit) {
    const h = +hit.m[3], min = +(hit.m[4] || 0), pm = /^p/i.test(hit.m[5] || hit.m[6]);
    if (h >= 1 && h <= 12 && min < 60) return { hit, min: ((h % 12) + (pm ? 12 : 0)) * 60 + min };
  }
  hit = findWord(rest, 'noon');
  if (hit) return { hit, min: 720 };
  hit = findWord(rest, 'midnight');
  if (hit) return { hit, min: 0 };
  hit = findWord(rest, '([01]?\\d|2[0-3]):([0-5]\\d)');
  return hit ? { hit, min: +hit.m[3] * 60 + +hit.m[4] } : null;
}

function findDay(rest, now) {
  let hit = findWord(rest, '(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?');
  if (hit) {
    const mo = +hit.m[3], d = +hit.m[4], y = hit.m[5];
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      let date = new Date(y ? (+y < 100 ? 2000 + +y : +y) : now.getFullYear(), mo - 1, d);
      if (!y && date < startOfDay(now)) date = new Date(now.getFullYear() + 1, mo - 1, d);
      return { hit, day: { kind: 'date', date } };
    }
  }
  hit = findWord(rest, 'next\\s+(' + WD_SRC + ')');
  if (hit) return { hit, day: { kind: 'next', wd: WEEKDAYS[hit.m[3].toLowerCase()] } };
  hit = findWord(rest, '(' + WD_SRC + ')');
  if (hit) return { hit, day: { kind: 'weekday', wd: WEEKDAYS[hit.m[3].toLowerCase()] } };
  hit = findWord(rest, 'today|tomorrow');
  return hit ? { hit, day: { kind: 'offset', n: /tomorrow/i.test(hit.m[2]) ? 1 : 0 } } : null;
}

function resolveDay(day, minutes, now) {
  const today = startOfDay(now);
  if (day.kind === 'date') return day.date;
  if (day.kind === 'offset') return addDays(today, day.n);
  if (day.kind === 'next') return addDays(today, -((now.getDay() + 6) % 7) + 7 + ((day.wd + 6) % 7)); // that weekday in next Mon-Sun week
  const diff = (day.wd - now.getDay() + 7) % 7;
  return diff === 0 && at(today, minutes) > now ? today : addDays(today, diff || 7);
}

function extractDue(rest, now) {
  let phrase = null;
  for (const p of PHRASES) { const hit = findWord(rest, p.src); if (hit) { phrase = { ...p, hit }; rest = cut(rest, hit); break; } }
  const d = findDay(rest, now);
  if (d) rest = cut(rest, d.hit);
  const c = findClock(rest);
  if (c) rest = cut(rest, c.hit);
  const day = d ? d.day : phrase ? { kind: 'offset', n: phrase.day } : null;
  let minutes = c ? c.min : phrase ? toMin(phrase.time) : day ? toMin(STORE_HOURS.defaultDue) : null;
  if (minutes === null) return { rest, due: null };
  if (day) {
    let date = resolveDay(day, minutes, now);
    // No time given and it lands on a later day: 9 AM, not 5 PM.
    if (!c && !phrase && date > startOfDay(now)) { minutes = toMin(STORE_HOURS.defaultDueLater); date = resolveDay(day, minutes, now); }
    return { rest, due: at(date, minutes).toISOString() };
  }
  const today = at(startOfDay(now), minutes);
  return { rest, due: (today > now ? today : at(addDays(startOfDay(now), 1), minutes)).toISOString() };
}

// ---- title ----
const LEAD = /^(?:tell|ask|have|please|can you|could you|to|by|on|at|for|and)\b[\s,.:;-]*/i;
const TRAIL = /[\s,.:;-]*\b(?:by|on|at|for|before|due|and)$/i;

export function cleanTitle(s) {
  let t = s.replace(/\bthe new guy\b/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '');
  for (let prev = ''; prev !== t;) { prev = t; t = t.replace(LEAD, '').replace(TRAIL, ''); }
  t = t.trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

// ---- main ----
export function parseTask(text, { people = [], departments = [], now = new Date() } = {}) {
  const active = people.filter((p) => p.active !== false && p.role !== 'admin');
  let rest = ' ' + String(text || '') + ' ';
  const who = findPerson(rest, active);
  if (who) rest = who.rest;
  const found = findDept(rest, departments);
  const out = { owner_id: null, department_id: null, fromDept: false };
  if (who) {
    out.owner_id = who.person.id;
    out.department_id = who.person.department_id ?? (found ? found.dept.id : null);
  } else if (found) {
    const mgr = active.find((p) => p.role === 'dept_manager' && p.department_id === found.dept.id);
    out.department_id = found.dept.id;
    out.owner_id = mgr ? mgr.id : null;
    out.fromDept = !!mgr;
    rest = cut(rest, found.hit);
  }
  const { rest: left, due } = extractDue(rest, now);
  const missing = [];
  if (!out.owner_id) missing.push('owner');
  if (!due) missing.push('due');
  return { title: cleanTitle(left), ...out, due_at: due, missing };
}

// What an empty due date starts at: 5 PM today, or 9 AM tomorrow once it's past 5 PM.
export function defaultDue(now = new Date()) {
  const today = at(startOfDay(now), toMin(STORE_HOURS.defaultDue));
  return (today > now ? today : at(addDays(startOfDay(now), 1), toMin(STORE_HOURS.defaultDueLater))).toISOString();
}
