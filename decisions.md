# Decisions

## 2026-12-24 — Hosting under a GitHub organization [AUTO]

**What:** App code lives in the free `storetasks-app` GitHub organization (repo `storetasks-app.github.io`, served at `https://storetasks-app.github.io/`). Membership is private, and commits use a neutral "Store Tasks" author.
**Why:** Associates see the app's address in invite links. An org keeps the owner's personal GitHub account out of view. Vercel was rejected because its free plan is non-commercial.

## 2026-12-24 — Access rules live in the database [AUTO]

**What:** Every permission (roles, owner protection, associates limited to status changes, own-update editing, 6-photo cap, 2:00 voice cap, invite claiming) is enforced by Supabase row-level security and triggers, not only in the app.
**Why:** The publishable key is public, so anyone could call the database directly. The database has to be the bouncer.

## 2026-12-24 — Soft deletes plus an activity log instead of backups [AUTO]

**What:** Tasks and updates are hidden (`deleted_at`), not erased, and every change writes an `activity` row with before/after copies.
**Why:** The Supabase free tier has no automatic backups. This gives managers Undo and a 30-day Recently deleted.

## 2026-12-24 — Task notes: pinned ask + team updates (Layout B)

**What:** The manager's ask is pinned at the top of a task; anyone adds attributed updates below. Everyone can edit or delete their own updates; managers can remove any.
**Why:** It keeps the instructions visible no matter how many updates pile up, while still letting associates report back.
