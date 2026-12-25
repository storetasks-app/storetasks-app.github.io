// Public settings. Both values are safe to publish: the database's access
// rules decide what anyone can see or change. The secret key never goes here.
// Not shown in the app for now (Elisa, Dec 25). Bump together with VERSION in sw.js (a test checks they match).
export const APP_VERSION = 24;

export const SUPABASE_URL = 'https://hwjhzqmhzwzuqyrvmpxr.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_TxUOZ5itlrI6m9jfRRHH1w_kebDo2tj';

export const APP_URL = 'https://storetasks-app.github.io/';
export const MEDIA_BUCKET = 'media';

export const LIMITS = { photosPerTask: 6, voiceSeconds: 120, voiceCountdown: 15 };

// Inbox launch: updates posted before this count as already read, so the first open isn't a flood.
// Someone added later starts from the day they were added.
export const INBOX_START = '2026-12-25T00:00:00-05:00';

// Store phrases used by quick add (24-hour clock).
export const STORE_HOURS = { open: '07:00', close: '21:00', tonight: '22:00', defaultDue: '17:00', defaultDueLater: '09:00' }; // a day with no time: 5 PM if it's today, 9 AM on a later day

export const ROLE_LABEL = { admin: 'Store manager', leader: 'Assistant store leader', dept_manager: 'Department manager' };
