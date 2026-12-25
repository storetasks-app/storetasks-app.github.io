// Nightly cleanup, run by .github/workflows/nightly-cleanup.yml at 3 AM Eastern.
//   1. Runs the database cleanup (supabase/schema.sql → nightly_cleanup): deletes tasks Done 24h+,
//      expired invites, old history, and things in Recently deleted for 30+ days.
//   2. Deletes the photo and voice files those tasks and updates used.
//   3. Checks file storage and database size. Fails at 70% of a free-plan limit, so GitHub emails the owner.
// The log shows counts only, never task content.

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SECRET_KEY;
const BUCKET = 'media';
const GB = 1024 ** 3;
const LIMITS = { storage: 1 * GB, database: 0.5 * GB };   // Supabase free plan
const WARN_AT = 0.7;

// GitHub's schedule is in UTC, so the job starts at 07:00 and 08:00 UTC.
// Only the run that lands on 3 AM Eastern in the current season does anything.
const SEASON_CRON = { '-4': '0 7 * * *', '-5': '0 8 * * *' };   // EDT (summer), EST (winter)

function easternOffset(now = new Date()) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' })
    .formatToParts(now).find(p => p.type === 'timeZoneName').value;   // "GMT-4" or "GMT-5"
  return name.replace('GMT', '');
}

function headers(extra = {}) {
  const h = { apikey: KEY, 'Content-Type': 'application/json', ...extra };
  if (!KEY.startsWith('sb_')) h.Authorization = `Bearer ${KEY}`;   // older JWT-style keys need both
  return h;
}

async function call(path, { method = 'POST', body = {} } = {}) {
  const res = await fetch(`${URL_BASE}${path}`, { method, headers: headers(), body: JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`${method} ${path} failed: ${res.status} ${text.slice(0, 300)}`);
    err.status = res.status; err.body = text;
    throw err;
  }
  return text ? JSON.parse(text) : null;
}

async function cleanUp() {
  const rows = await call('/rest/v1/rpc/nightly_cleanup');
  const paths = [...new Set((rows || []).map(r => r.path).filter(Boolean))];
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    const gone = await call(`/storage/v1/object/${BUCKET}`, { method: 'DELETE', body: { prefixes: batch } });
    removed += Array.isArray(gone) ? gone.length : batch.length;
  }
  console.log(`Cleanup: ${paths.length} photo/voice files freed, ${removed} deleted from storage.`);
}

async function checkUsage() {
  let rows;
  try {
    rows = await call('/rest/v1/rpc/usage_report');
  } catch (e) {
    if (e.status === 404 || /PGRST202/.test(e.body || '')) {
      throw new Error('usage_report() is missing: run supabase/update-2026-12-25-usage.sql in the Supabase SQL Editor.');
    }
    throw e;
  }
  const { db_bytes, storage_bytes } = rows[0];
  const checks = [
    ['File storage', Number(storage_bytes), LIMITS.storage],
    ['Database', Number(db_bytes), LIMITS.database],
  ];
  const over = [];
  for (const [name, used, limit] of checks) {
    const pct = Math.round((used / limit) * 100);
    console.log(`${name}: ${(used / 1024 ** 2).toFixed(1)} MB of ${limit / 1024 ** 2} MB (${pct}%).`);
    if (used >= limit * WARN_AT) over.push(`${name} is at ${pct}% of the free limit`);
  }
  return over;
}

async function main() {
  if (!URL_BASE || !KEY) throw new Error('SUPABASE_URL or SUPABASE_SECRET_KEY is not set (GitHub → Settings → Secrets → Actions).');

  const schedule = process.env.SCHEDULE;
  if (schedule) {
    const offset = easternOffset();
    if (SEASON_CRON[offset] !== schedule) {
      console.log(`Not 3 AM Eastern for this run (Eastern is GMT${offset}). Skipping; the other run handles it.`);
      return;
    }
  }

  await cleanUp();
  const over = await checkUsage();

  if (process.env.TEST_WARNING === 'true') over.push('Test warning (run by hand to check the email arrives)');
  if (over.length) {
    console.error(`WARNING: ${over.join('; ')}. See the README section "Nightly cleanup".`);
    process.exitCode = 1;
    return;
  }
  console.log('All good.');
}

main().catch(e => { console.error(e.message); process.exitCode = 1; });
