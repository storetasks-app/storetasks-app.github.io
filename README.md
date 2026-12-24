# Store Tasks

A free, shared task board for a grocery store team. Managers assign tasks; associates update them from their phones. Installable as a phone app (PWA). No app store and no accounts to create.

**Status:** infrastructure setup. The app itself is being built.

## How it's put together

| Piece | Where |
|---|---|
| App code (this repo) | GitHub Pages, at `https://storetasks-app.github.io/` |
| Shared data, photos, voice notes, live updates | Supabase (free tier) |
| Weekly cleanup | GitHub Actions (coming) |

This repo holds **code only**. No task data, photos or secret keys are ever stored here.

## Setup (one time)

1. In Supabase, create a project (region: US East).
2. **SQL Editor → New query:** paste all of `supabase/schema.sql`, then click **Run**.
3. **Authentication → Sign In / Providers:** turn on **Allow anonymous sign-ins**.
4. **SQL Editor → New query:** paste `supabase/bootstrap.sql`, click **Run**, and keep the code it shows. It's the first Owner's invite.

## Keys: which go where

| Key | Safe in this repo? | Where it goes |
|---|---|---|
| Project URL | Yes | App config |
| Publishable (anon) key | Yes. It only lets the app reach the database; the access rules decide everything else. | App config |
| Secret (service_role) key | **Never** | GitHub org → repo → Settings → Secrets → Actions, typed in by the owner only |

## Safety net

The Supabase free tier has **no automatic backups**. Instead:
- Every change is recorded in History (the `activity` table), and managers can undo it.
- Deleted tasks stay in Recently deleted for 30 days.
- Deleted updates are hidden, not erased, until the weekly cleanup.

## Who can do what

| | Owner | Manager | Associate |
|---|---|---|---|
| See all tasks | ✓ | ✓ | ✓ |
| Change status, add photos, notes and voice notes | ✓ | ✓ | ✓ |
| Edit or delete their own updates | ✓ | ✓ | ✓ |
| Create, reassign or delete tasks; write the ask | ✓ | ✓ | |
| Remove anyone's update | ✓ | ✓ | |
| Invite and remove people | ✓ | ✓ | |
| Change an Owner | ✓ | | |

Limits: 6 photos per task (the ask included); voice notes up to 2:00. Both are enforced by the database as well as the app.
