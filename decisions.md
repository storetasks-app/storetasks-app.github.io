# Decisions

## 2026-12-24 — Hosting under a GitHub organization [AUTO]

**What:** App code lives in the free `storetasks-app` GitHub organization (repo `storetasks-app.github.io`, served at `https://storetasks-app.github.io/`). Membership is private, and commits use a neutral "Store Tasks" author.

## 2026-12-24 — Access rules live in the database [AUTO]

**What:** Every permission (roles, owner protection, associates limited to status changes, own-update editing, 6-photo cap, 2:00 voice cap, invite claiming) is enforced by Supabase row-level security and triggers, not only in the app.
**Why:** The publishable key is public, so anyone could call the database directly. The database has to be the bouncer.

## 2026-12-24 — Soft deletes plus an activity log instead of backups [AUTO]

**What:** Tasks and updates are hidden (`deleted_at`), not erased, and every change writes an `activity` row with before/after copies.
**Why:** The Supabase free tier has no automatic backups. This gives managers Undo and a 30-day Recently deleted.

## 2026-12-24 — Task notes: pinned ask + team updates (Layout B)

**What:** The manager's ask is pinned at the top of a task; anyone adds attributed updates below. Everyone can edit or delete their own updates; managers can remove any.
**Why:** It keeps the instructions visible no matter how many updates pile up, while still letting associates report back.

## 2026-12-24 — Leadership-only team with three roles

**What:** Users are the store's leadership only, no associates. Roles: **admin** (store manager: everything), **leader** (assistant store leader: add, edit and assign tasks; can't delete tasks or manage people), **dept_manager** (department manager: status changes and their own updates only). Replaces owner/manager/associate.
**Why:** The team reports to the store manager; tasks live at the manager level.

## 2026-12-24 — Done tasks are deleted overnight; a text summary is kept [AUTO]

**What:** A nightly job (instead of weekly) runs `nightly_cleanup()`. For tasks Done more than an hour earlier, it copies a text summary into `task_summaries`, then deletes the task, updates, history and media files. Replaces "strip media after 14 days, archive the task".
**Why:** There's no need to store completed work beyond a record of it. The one-hour wait and overnight timing let someone undo a mis-tapped Done. Storage use drops to only open tasks' photos.

## 2026-12-24 — Sharing is store-manager only; no Archive tab

**What:** Only the admin (store manager) sees "Text it", share-a-picture and email. There's no Archive tab: Done tasks are deleted. The team is 12 leaders. Everyone sees all tasks.
**Why:** The store manager controls what leaves the app. Finished tasks don't need browsing.

## 2026-12-24 — Nothing kept after Done; leaders can share; IT admin; department rows only

**What:**
- The nightly cleanup deletes Done tasks with no summary (the `task_summaries` table was removed).
- Assistant store leaders can share a view (picture or text summary) and use "Text it", alongside the store manager.
- A second admin is shown only as "IT", for setup and emergencies.
- The board's People rows view is dropped; rows are departments only.
- Tasks can be given to anyone.
**Why:**
- Finished work doesn't need a record.
- Leaders assign tasks, so they need to notify people and send summaries.
- "IT" keeps the setup person anonymous and gives a backup for staff turnover.
- Departments are how the team reports.

## 2026-12-24 — Done tasks wait a full day

**What:**
- The cleanup deletes Done tasks 24+ hours old, at 3 AM Eastern, so a finished task stays visible all the next day.

**Why:**
- Nothing gets lost before someone has seen it.
- People's names stay out of this public repo: the store manager adds them in the app.

## 2026-12-24 — App structure: plain JS modules, libraries copied into the repo [AUTO]

**What:** No framework or build step. Libraries (supabase-js, SortableJS, html-to-image) are copied into `vendor/` instead of loaded from a CDN. `js/store.js` is the only file that talks to Supabase. Each screen is one module. A demo mode (`?demo=<role>`) runs on sample data.
**Why:** GitHub Pages serves files as-is, and copied libraries keep working offline through the service worker. A single data layer keeps the access logic in one place. Demo mode allows testing every role without touching real data.

## 2026-12-24 — Own quick-add parser instead of chrono-node [AUTO]

**What:** A small rule-based date and name parser (`js/parse.js`, unit tested) replaces the planned chrono-node library.
**Why:** It needs store phrases (before close, before open, tonight) and protections for three-letter names that a general library wouldn't have. It also saves about 200 KB.

## 2026-12-24 — iPhone: install first, then join [AUTO]

**What:** When an invite link opens in iPhone Safari, the app offers "add to home screen first, then paste the link in the app", with "just use it in Safari" as a fallback.
**Why:** On iPhone, the home-screen app doesn't share sign-in with Safari. A one-time link claimed in Safari would leave the installed app signed out. Android shares sign-in, so it claims right away.

## 2026-12-24 — Offline queue covers status and notes, not photos or voice [AUTO]

**What:** Status changes and written notes made offline are queued and sent later. Photos, voice notes, new tasks and people changes need a signal, and the app says so.
**Why:** Queuing media means storing files on the phone (IndexedDB) and retrying uploads. That's a lot of extra code for a store with Wi-Fi. It can be revisited after the pilot.

## 2026-12-24 — iPhone invite: two clear choices and a one-tap paste

**What:** When an invite opens in iPhone Safari, the welcome screen offers two choices: "Add to Home Screen (Recommended)" and "Use it in Safari". Choosing Home Screen copies the invite link automatically and shows 3 steps, with the Safari Share icon drawn in. On first open, the home-screen app shows a single "Paste my invite" button. If that doesn't work, there's a paste box and instructions to resend. The invite isn't used up until it's claimed, so either choice works.
**Why:** Elisa: "make this an intuitive experience in the app and give them both options… a lot of people have iphones." Offline limits stay as logged.
**Not built yet (proposed):** a 6-digit "move to home screen app" code for people who start in Safari and install later. Today they would need the store manager to resend their invite. Waiting on Elisa.

## 2026-12-24 — No Safari-to-app move code for the pilot

**What:** The 6-digit "move to the home screen app" code is skipped. Someone who starts in Safari and installs later gets a resent invite from the store manager.
**Why:** Elisa: "Skip for now." Resending takes two taps, and the code would need a new database table and function. Revisit if resends become a hassle.
