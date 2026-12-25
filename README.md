# Store Tasks

A free, shared task board for a grocery store's leadership team. The store manager and assistant store leaders assign tasks; department managers update them from their phones. Installable as a phone app (PWA). No app store and no accounts to create.

**Status:** infrastructure setup. The app itself is being built.

## How it's put together

| Piece | Where |
|---|---|
| App code (this repo) | GitHub Pages, at `https://storetasks-app.github.io/` |
| Shared data, photos, voice notes, live updates | Supabase (free tier) |
| Nightly cleanup | GitHub Actions (coming) |

This repo holds **code only**. No task data, photos or secret keys are ever stored here.

## Setup (one time)

1. In Supabase, create a project (region: US East).
2. **SQL Editor → New query:** paste all of `supabase/schema.sql`, then click **Run**.
3. **Authentication → Sign In / Providers:** turn on **Allow anonymous sign-ins**.
4. **SQL Editor → New query:** paste `supabase/bootstrap.sql`, click **Run**, and keep the code it shows. It's the store manager's (first admin's) invite.

## Keys: which go where

| Key | Safe in this repo? | Where it goes |
|---|---|---|
| Project URL | Yes | App config |
| Publishable (anon) key | Yes. It only lets the app reach the database; the access rules decide everything else. | App config |
| Secret (service_role) key | **Never** | GitHub org → repo → Settings → Secrets → Actions, typed in by Elisa only |

## Safety net

The Supabase free tier has **no automatic backups**. Instead:
- Every change to an open task is recorded in History (the `activity` table) and can be undone.
- Deleted tasks stay in Recently deleted for 30 days (admins can restore them).
- Deleted updates are hidden, not erased, for 30 days.

## What happens to Done tasks

Done tasks are **not kept**. Each night, for every task marked Done more than an hour earlier, the cleanup:
1. saves a short text summary in `task_summaries`: title, department, who it was for, the ask, the team's written updates, how many photos and voice notes it had, who finished it and when;
2. deletes the task, its updates, its history, and its photo and voice files.

Photos and voice notes are not kept in the summary. Until the cleanup runs, moving a task out of Done brings it back with nothing lost.

## Who can do what

| | Admin (store manager) | Assistant store leader | Department manager |
|---|---|---|---|
| See all tasks and Done summaries | ✓ | ✓ | ✓ |
| Change status, add photos, notes and voice notes | ✓ | ✓ | ✓ |
| Edit or delete their own updates | ✓ | ✓ | ✓ |
| Add, edit and reassign tasks; write the ask | ✓ | ✓ | |
| Remove anyone's update | ✓ | ✓ | |
| Delete or restore tasks | ✓ | | |
| "Text it", share a picture of a view, email | ✓ | | |
| Invite, change and remove people | ✓ | | |

Limits: 6 photos per task (the ask included); voice notes up to 2:00. Both are enforced by the database as well as the app.
