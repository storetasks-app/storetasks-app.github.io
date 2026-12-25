# How the app is built

Plain HTML, CSS and JavaScript modules, with no build step. GitHub Pages serves the files as they are.

## Files

| File | What it does |
|---|---|
| `index.html` | Page shell. Loads `vendor/supabase-*.js` (global `supabase`), then `js/app.js` |
| `js/config.js` | Public settings: Supabase URL and publishable key, limits, store hours |
| `js/app.js` | Start-up, invite claiming, router (`#/name/param`) |
| `js/store.js` | **The only file that talks to Supabase.** Data, live updates, offline queue, demo mode |
| `js/demo-data.js` | Sample data for `?demo=admin`, `?demo=leader` or `?demo=dept_manager` |
| `js/ui.js` | Shared helpers: `esc`, dates, colors, `toast`, `sheet`, `bottomNav`, `backLink`, `shareText` |
| `js/views/*.js` | One screen each (see the contract below) |
| `js/parse.js` | Quick-add sentence parser (pure functions, unit tested) |
| `js/media.js` | Photo shrinking and thumbnails, voice recording, uploads |
| `js/install.js` | "Add to home screen" strip and sheet (Android, iPhone, in-app browsers) |
| `sw.js` | Service worker: app works offline; photos and voice notes are cached on the phone |
| `css/app.css` | Shared styles and classes. Each screen group has its own `css/<group>.css` |

## Screen contract

```js
// js/views/<name>.js
export default {
  render(root, ctx) { root.innerHTML = `...`; /* then attach event listeners inside root */ },
  update(root, ctx) { /* optional: runs on live data changes. Omit it and render() runs again. */ }
};
// ctx = { store, params, role, me }
//   params: URL parts after the screen name (#/task/<id> → params[0] is the task id)
//   role:   'admin' | 'leader' | 'dept_manager'
//   me:     the signed-in person's row
```

Rules:
- **Always** run person-entered text through `esc()` before putting it in HTML.
- Screens with text boxes must provide `update()`. Otherwise a live update redraws the screen and wipes what someone is typing.
- Navigate with links (`href="#/task/ID"`) or `go('#/board')` from `ui.js`.
- Show or hide buttons with `store.can.assign` (admin or leader) and `store.can.admin`. The database enforces the real rules either way.
- Errors from `store` writes are `Error` objects with readable messages: show them with `toast(e.message)`.
- Wrap each screen in `<div class="screen">…</div>` and end it with `bottomNav(role, 'inbox'|'board'|'my'|'people')`. The Inbox tab's red count is added by `app.js` after every draw (`navBadge`). Detail screens like task, add and share use `backLink()` instead of a nav.
- Use the classes in `css/app.css` first. Put screen-only rules in your own `css/<group>.css`; never edit `app.css`.
- Touch targets are at least 44px. Text inputs are at least 16px.

## Store API (`js/store.js`)

Read:
- `store.state`: `{ me, people, departments, tasks, updates, online, demo }`
- `store.me`: `{ person, role }`
- `store.person(id)`, `store.dept(id)`, `store.task(id)`, `store.activePeople()`
- `store.openTasks()`: tasks not deleted
- `store.deletedTasks()`: admin only
- `store.updatesFor(taskId)`: newest first, deleted left out. Includes the ask's media (`is_ask: true`)
- `store.photoCount(taskId)`
- `store.history(taskId)`: async, activity rows `{ action, actor_id, at, before, after }`
- `store.inboxItems()`: notes, photos and voice notes on open tasks from anyone but me, newest first. Empty for department managers
- `store.isRead(update)`, `store.unreadCount()`: read means opened by me, or posted before `INBOX_START` (or before I was added)
- `store.overdueTasks()`: open tasks past their due time, soonest first
- `store.can.assign`, `store.can.admin`, `store.can.work(task)`: change status and add updates (admins and leaders on any task; department managers only on tasks they own)

Write (these work offline and are queued):
- `setStatus(id, 'todo'|'doing'|'done')`
- `addUpdate({ task_id, kind, body?, media_path?, thumb_path?, duration_s?, is_ask? })`
- `editUpdate(id, body)`
- `removeUpdate(id)`
- `markRead(updateIds)`: Inbox read marks for me. Never throws

Write (these need a signal):
- `createTask({ title, owner_id, department_id, due_at, ask_text })` returns the row
- `editTask(id, patch)`
- `deleteTask(id)` and `restoreTask(id)`: admin only
- `addPerson({ name, role, department_id })` returns `{ person, url }`
- `resendInvite(personId)` returns the invite url
- `removePerson(personId, { taskId: newOwnerId|null })`
- `editPerson(id, patch)`
- `invites()`: admin only, async. Rows `{ person_id, created_at, expires_at, claimed_at }`, newest first

Routes: `#/inbox` (store manager and leaders; their home screen), `#/my`, `#/board` (optional `#/board/<departmentId>` preselects that department's filter), `#/list`, `#/task/<id>`, `#/add`, `#/share`, `#/people`, `#/welcome`.

## Media API (`js/media.js`)

- `pickPhotos()` → `File[]`: opens the camera or photo library, several photos allowed (`[]` if cancelled). `pickPhoto()` → `File | null` for one
  - Not used on the task screen. iPhone Safari won't open a picker started from code, and ignored taps passed through a `<label>`. The Photo button there has an invisible `<input type=file>` (`data-photo-input`) laid over the whole button, so the finger lands on it. Its handler is attached to the input itself, not delegated, so photos still arrive if the screen redraws. It reads files on `input` or `change`, whichever comes first; Safari's private tab needed this. The screen also doesn't redraw while the library is open (`S.pickingAt`). Use the same pattern for any new photo button.
- `uploadPhoto(taskId, file)` → `{ media_path, thumb_path }`: shrinks to about 1600px JPEG (~300 KB) plus a 320px thumbnail (~30 KB), then uploads both
- `startVoice({ onTick })` → `Promise<Recorder>`
  - `onTick(elapsedSec, remainingSec)` is called every second
  - it stops on its own at `LIMITS.voiceSeconds`
  - `Recorder` is `{ stop(): Promise<{ blob, mime, duration_s }>, cancel(), done: Promise<same> }`. `done` resolves when it stops, whether by `stop()` or at the time limit
- `uploadVoice(taskId, { blob, mime })` → `media_path`
- `attachImage(imgEl, path)`: fills an `<img>` from storage. Use `thumb_path` in lists, `media_path` when opened
- `audioUrl(path)` → `Promise<string|null>`
- Storage paths: `<taskId>/<uuid>.jpg`, `<taskId>/<uuid>_t.jpg`, `<taskId>/<uuid>.webm` or `.m4a`

## Install API (`js/install.js`)

- `installStrip()` → HTML string, or `''` if installed or dismissed within the last 7 days
- `bindInstall(root)`: wires the strip's buttons inside `root`
- `openInstallSheet()`: Android shows Chrome's prompt. iPhone shows the 3 steps. In-app browsers show "open in Chrome/Safari"
- `isStandalone`: true when running as the installed app

Media:
- `upload(path, blob, contentType)`
- `mediaUrl(path)`: async signed URL, cached about an hour

## Data rules to remember

- **Roles:** `admin` is the store manager and IT. `leader` is an assistant store leader. `dept_manager` is a department manager.
- **Departments:** 16 of them. Leaders have no department (`department_id: null`). A task's department is stored on the task itself.
- **Updates:** a task's "ask" is `tasks.ask_text`. Its photos and voice notes are `task_updates` rows with `is_ask: true`.
- **Limits:**
  - at most 6 photos per task, ask included (`LIMITS.photosPerTask`)
  - voice notes up to 120 seconds, with a countdown for the last 15
- **Done tasks:** they're deleted the night after the day they're finished. There's no archive.
- **Inbox:** store manager and leaders only, first tab and home screen. Only updates notify (note, photo, voice note), not status changes. Read marks are per person in `inbox_reads`. Overdue tasks are a separate live list and never add to the red count. Opening a task marks its updates read and tags them "New" for that visit. No phone push.
- Only admins see People and Recently deleted. Only admins and leaders see Quick add, Share, "Text it", Reassign and Edit ask.

## Testing

- Unit tests run with Node: `node --test "tests/*.test.mjs"`
- Demo mode: serve the folder (`npx serve` or `python -m http.server`), then open `/?demo=leader#/board`.

## Design rules (Dec 25 redesign)

- **Quiet by default.** One solid `.btn-primary` per screen at most. Other buttons are `.btn` (soft grey fill, no border) or `.btn-text`. Cards have no borders, just `.card` (white with a soft shadow).
- **Hide secondary actions.** Use `actionMenu([{ label, icon, red, onClick }])` from `ui.js` behind an `.icon-btn` with `ICONS.more` (⋯).
- **No explanation text** on screens. If a control isn't allowed, hide it.
- **Status:** `statusPill(status)` gives a dot and a word. Only department pills use department colors.
- **Headings:** `.h1` and `.h2` use the system font (`--font-head`). There's no web font.
- **Filters:** `.chips` is one row that scrolls sideways.
- **Plain section headings:** `.section-title`, not colored pills.
