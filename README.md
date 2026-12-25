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
4. **SQL Editor → New query:** paste `supabase/bootstrap.sql`, click **Run**, and keep the two codes it shows: invites for the store manager and for IT (the two admins).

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

Done tasks are **not kept**. Each night at 3 AM Eastern, every task marked Done more than 24 hours earlier is deleted, with its updates, history, photos and voice notes. Nothing is saved.

A finished task stays visible through the next day. Until the cleanup runs, moving it out of Done brings it back with nothing lost.

## Who can do what

| | Admin (store manager, IT) | Assistant store leader | Department manager |
|---|---|---|---|
| See all tasks | ✓ | ✓ | ✓ |
| Be given tasks | ✓ | ✓ | ✓ |
| Change status, add photos, notes and voice notes | ✓ | ✓ | ✓ |
| Edit or delete their own updates | ✓ | ✓ | ✓ |
| Add, edit and reassign tasks; write the ask | ✓ | ✓ | |
| Remove anyone's update | ✓ | ✓ | |
| Delete or restore tasks | ✓ | | |
| "Text it", share a picture or text summary of a view | ✓ | ✓ | |
| Invite, change and remove people | ✓ | | |

Limits: 6 photos per task (the ask included); voice notes up to 2:00. Both are enforced by the database as well as the app.
