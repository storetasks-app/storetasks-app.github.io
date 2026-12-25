-- Store Tasks: database setup
-- Paste this whole file into Supabase > SQL Editor > New query, then click Run.
-- Safe to run once on a new, empty project.
--
-- What it creates:
--   departments, people, devices (which phone belongs to which person),
--   invites, tasks, task_updates (the ask's media + team updates), activity (history),
--   access rules (row level security), the invite-claim function, the nightly cleanup,
--   the 6-photo / 2-minute limits, and a private "media" storage bucket.
--
-- Three roles:
--   admin         store manager: everything, including deleting tasks and adding/removing people
--   leader        assistant store leader: adds, edits and assigns tasks; can't delete tasks or manage people
--   dept_manager  department manager: changes status and posts updates; can't add or delete tasks

-- ───────────────────────── Tables ─────────────────────────

create table public.departments (
  id         serial primary key,
  name       text not null unique,
  color      text not null default '#EEF0F3',
  sort       int  not null default 0
);

create table public.people (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(trim(name)) between 1 and 60),
  department_id int  references public.departments(id) on delete set null,
  role          text not null default 'dept_manager' check (role in ('admin','leader','dept_manager')),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  removed_at    timestamptz
);

-- One phone per person. Claiming an invite links the phone's anonymous login to a person.
create table public.devices (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  person_id  uuid not null unique references public.people(id) on delete cascade,
  claimed_at timestamptz not null default now()
);

create table public.invites (
  token      text primary key default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  person_id  uuid not null references public.people(id) on delete cascade,
  created_by uuid references public.people(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  claimed_at timestamptz,
  claimed_by uuid
);

create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (length(trim(title)) between 1 and 200),
  department_id int  references public.departments(id) on delete set null,
  owner_id      uuid references public.people(id) on delete set null,
  status        text not null default 'todo' check (status in ('todo','doing','done')),
  due_at        timestamptz,
  ask_text      text check (length(ask_text) <= 4000),
  created_by    uuid references public.people(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  done_at       timestamptz,
  done_by       uuid references public.people(id) on delete set null,
  deleted_at    timestamptz           -- "Recently deleted" (kept 30 days)
);
-- Done tasks don't stay here: the nightly cleanup deletes them, with their
-- updates, history, photos and voice notes. Nothing is kept.

-- The ask's photos/voice (is_ask = true) and everyone's updates.
create table public.task_updates (
  id         uuid primary key default gen_random_uuid(),
  task_id    uuid not null references public.tasks(id) on delete cascade,
  author_id  uuid references public.people(id) on delete set null,
  is_ask     boolean not null default false,
  kind       text not null check (kind in ('note','photo','voice')),
  body       text check (length(body) <= 4000),
  media_path text,                    -- full photo / voice file in storage
  thumb_path text,                    -- ~30 KB thumbnail for photos
  duration_s int check (duration_s between 1 and 120),   -- voice notes stop at 2:00
  created_at timestamptz not null default now(),
  edited_at  timestamptz,
  deleted_at timestamptz,
  check (kind <> 'voice' or duration_s is not null),
  check (kind = 'note' or media_path is not null)
);

-- History: who changed what, when. Used for Undo. Deleted with the task.
create table public.activity (
  id         bigserial primary key,
  task_id    uuid references public.tasks(id) on delete cascade,
  actor_id   uuid references public.people(id) on delete set null,
  action     text not null,
  before     jsonb,
  after      jsonb,
  at         timestamptz not null default now()
);

create index on public.tasks (status) where deleted_at is null;
create index on public.tasks (owner_id) where deleted_at is null;
create index on public.task_updates (task_id);
create index on public.activity (task_id, at desc);

-- ───────────────────────── Who is asking? ─────────────────────────
-- These look up the person linked to the phone making the request.

create function public.me() returns uuid
language sql stable security definer set search_path = public as $$
  select d.person_id from devices d join people p on p.id = d.person_id
  where d.user_id = auth.uid() and p.active
$$;

create function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select p.role from devices d join people p on p.id = d.person_id
  where d.user_id = auth.uid() and p.active
$$;

create function public.is_member() returns boolean
language sql stable as $$ select public.me() is not null $$;

create function public.is_admin() returns boolean
language sql stable as $$ select coalesce(public.my_role() = 'admin', false) $$;

-- Admins and assistant store leaders: add, edit and assign tasks.
create function public.can_assign() returns boolean
language sql stable as $$ select coalesce(public.my_role() in ('admin','leader'), false) $$;

-- Can this person work on this task (change its status, add updates)?
-- Admins and leaders: any task. Department managers: only tasks they own.
create function public.can_work(p_task uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_assign() or exists (select 1 from tasks t where t.id = p_task and t.owner_id = public.me())
$$;

-- New tasks and updates are stamped with whoever made them.
alter table public.tasks        alter column created_by set default public.me();
alter table public.task_updates alter column author_id  set default public.me();

-- ───────────────────────── Access rules ─────────────────────────

alter table public.departments  enable row level security;
alter table public.people       enable row level security;
alter table public.devices      enable row level security;
alter table public.invites      enable row level security;
alter table public.tasks        enable row level security;
alter table public.task_updates enable row level security;
alter table public.activity     enable row level security;

-- Table permissions for signed-in phones. The rules below then decide which rows each
-- person may see or change. Signed-out visitors (anon) get nothing.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.departments, public.invites to authenticated;
grant select, insert, update on public.people, public.tasks, public.task_updates to authenticated;
grant select on public.devices, public.activity to authenticated;
grant usage on sequence public.departments_id_seq to authenticated;
grant execute on function public.me(), public.my_role(), public.is_member(), public.is_admin(), public.can_assign(), public.can_work(uuid) to authenticated;

-- Departments: everyone reads, admins change.
create policy dept_read  on public.departments for select to authenticated using (public.is_member());
create policy dept_write on public.departments for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- People: everyone reads. Only admins add, change or remove people.
create policy people_read on public.people for select to authenticated using (public.is_member());
create policy people_add  on public.people for insert to authenticated with check (public.is_admin());
create policy people_edit on public.people for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Devices: a phone can see its own link. Links are only made by claim_invite().
create policy devices_own on public.devices for select to authenticated using (user_id = auth.uid());

-- Invites: admins only.
create policy invites_admin on public.invites for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Tasks: everyone reads live tasks; admins also see recently deleted.
-- Admins and leaders add tasks. Everyone may update (the guard trigger limits what).
create policy tasks_read on public.tasks for select to authenticated
  using (public.is_member() and (deleted_at is null or public.is_admin()));
create policy tasks_add  on public.tasks for insert to authenticated with check (public.can_assign());
create policy tasks_edit on public.tasks for update to authenticated
  using ((public.is_member() and deleted_at is null) or public.is_admin())
  with check (public.is_member());
-- No delete rule: tasks are soft-deleted (deleted_at). The nightly cleanup removes them for good.

-- Updates: everyone reads and adds. Authors edit/delete their own; admins and leaders can remove any.
-- Deleted updates stay readable by their author, admins and leaders so Undo works; the app hides them.
create policy upd_read on public.task_updates for select to authenticated
  using (public.is_member() and (deleted_at is null or author_id = public.me() or public.can_assign()));
create policy upd_add  on public.task_updates for insert to authenticated
  with check (public.is_member() and author_id = public.me() and public.can_work(task_id) and (not is_ask or public.can_assign()));
create policy upd_edit on public.task_updates for update to authenticated
  using (public.is_member() and (author_id = public.me() or public.can_assign()))
  with check (public.is_member());

-- History: everyone reads. Written only by the triggers below.
create policy act_read on public.activity for select to authenticated using (public.is_member());

-- Inbox read marks: one row per person per update opened. Each person sees and adds only their own.
-- Rows go with their update when the nightly cleanup deletes a task. (Also in update-2026-12-25-inbox.sql.)
create table public.inbox_reads (
  person_id uuid not null default public.me() references public.people(id) on delete cascade,
  update_id uuid not null references public.task_updates(id) on delete cascade,
  read_at   timestamptz not null default now(),
  primary key (person_id, update_id)
);
create index inbox_reads_update_idx on public.inbox_reads (update_id);
alter table public.inbox_reads enable row level security;
grant select, insert on public.inbox_reads to authenticated;
create policy reads_own on public.inbox_reads for select to authenticated using (person_id = public.me());
create policy reads_add on public.inbox_reads for insert to authenticated with check (person_id = public.me());

-- ───────────────────────── Guard rails (triggers) ─────────────────────────

-- Department managers may only change a task's status.
-- Leaders may change anything except deleting/restoring. Admins may change anything.
create function public.guard_task_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.status = 'done' and old.status <> 'done' then
    new.done_at := now(); new.done_by := me();
  elsif new.status <> 'done' then
    new.done_at := null; new.done_by := null;
  end if;
  if auth.uid() is null or is_admin() then return new; end if;   -- SQL editor / nightly job / admins
  if new.deleted_at is distinct from old.deleted_at then
    raise exception 'Only the store manager can delete or restore tasks' using errcode = '42501';
  end if;
  if can_assign() then return new; end if;                        -- leaders
  if old.owner_id is distinct from me() then
    raise exception 'You can only update tasks assigned to you' using errcode = '42501';
  end if;
  if (new.title, new.department_id, new.owner_id, new.due_at, new.ask_text, new.created_by)
     is distinct from
     (old.title, old.department_id, old.owner_id, old.due_at, old.ask_text, old.created_by) then
    raise exception 'Department managers can only change a task''s status' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger tasks_guard before update on public.tasks
  for each row execute function public.guard_task_update();

-- Updates: authors may edit text or delete; an admin or leader who isn't the author may only delete.
create function public.guard_update_edit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.task_id, new.author_id, new.is_ask, new.kind, new.media_path, new.thumb_path, new.duration_s, new.created_at)
     is distinct from
     (old.task_id, old.author_id, old.is_ask, old.kind, old.media_path, old.thumb_path, old.duration_s, old.created_at) then
    raise exception 'That can''t be changed' using errcode = '42501';
  end if;
  if new.body is distinct from old.body then
    if old.author_id is distinct from me() then
      raise exception 'You can only edit your own updates' using errcode = '42501';
    end if;
    new.edited_at := now();
  end if;
  return new;
end $$;
create trigger updates_guard before update on public.task_updates
  for each row execute function public.guard_update_edit();

-- At most 6 photos per task (the ask's photos count too).
create function public.limit_photos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'photo' then
    perform 1 from tasks where id = new.task_id for update;   -- one upload at a time per task
    if (select count(*) from task_updates
        where task_id = new.task_id and kind = 'photo' and deleted_at is null) >= 6 then
      raise exception 'Photo limit reached. Delete one to add another.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger updates_photo_limit before insert on public.task_updates
  for each row execute function public.limit_photos();

-- Removing a person signs their phone out and cancels their unused invites.
create function public.on_person_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.active and not new.active then
    new.removed_at := now();
    delete from devices where person_id = new.id;
    delete from invites where person_id = new.id and claimed_at is null;
  end if;
  return new;
end $$;
create trigger people_removed before update on public.people
  for each row execute function public.on_person_removed();

-- History log for tasks and updates.
create function public.log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare tid uuid; act text;
begin
  if tg_table_name = 'tasks' then
    tid := coalesce(new.id, old.id);
    act := case
      when tg_op = 'INSERT' then 'created'
      when new.deleted_at is not null and old.deleted_at is null then 'deleted'
      when new.deleted_at is null and old.deleted_at is not null then 'restored'
      when new.status is distinct from old.status then 'status'
      when new.owner_id is distinct from old.owner_id then 'reassigned'
      when new.due_at is distinct from old.due_at then 'due_changed'
      else 'edited' end;
  else
    tid := new.task_id;
    act := case
      when tg_op = 'INSERT' then 'added_' || new.kind
      when new.deleted_at is not null and old.deleted_at is null then 'removed_update'
      else 'edited_update' end;
  end if;
  insert into activity (task_id, actor_id, action, before, after)
  values (tid, me(), act,
          case when tg_op = 'UPDATE' then to_jsonb(old) end,
          to_jsonb(new));
  return null;
end $$;
create trigger tasks_log   after insert or update on public.tasks
  for each row execute function public.log_activity();
create trigger updates_log after insert or update on public.task_updates
  for each row execute function public.log_activity();

-- ───────────────────────── Claiming an invite ─────────────────────────
-- The app calls this once, right after a new phone opens its invite link.
-- The link works once, expires after 7 days, and signs out any older phone.

create function public.claim_invite(p_token text) returns public.people
language plpgsql security definer set search_path = public as $$
declare inv invites; who people;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  select * into inv from invites
   where token = p_token and claimed_at is null and expires_at > now()
   for update;
  if not found then
    raise exception 'This invite link has already been used or has expired. Ask the store manager for a new one.' using errcode = 'P0002';
  end if;
  select * into who from people where id = inv.person_id and active;
  if not found then
    raise exception 'This invite is no longer valid.' using errcode = 'P0002';
  end if;
  delete from devices where person_id = who.id or user_id = auth.uid();
  insert into devices (user_id, person_id) values (auth.uid(), who.id);
  update invites set claimed_at = now(), claimed_by = auth.uid() where token = inv.token;
  return who;
end $$;

revoke all on function public.claim_invite(text) from public, anon;
grant execute on function public.claim_invite(text) to authenticated;

-- ───────────────────────── Nightly cleanup ─────────────────────────
-- Run by the scheduled GitHub job with the secret key (nobody's phone can call it).
--   1. Done tasks: delete the task, its updates and history.
--      Waits 24 hours after Done, so a finished task stays visible through the next day
--      and a mis-tap can be undone. (Job runs at 3 AM Eastern.)
--   2. Tasks in Recently deleted for 30+ days, and updates deleted 30+ days ago: gone for good.
--   3. Unused invites past their 7 days: removed.
--   4. History older than 90 days: trimmed.
-- Returns the photo/voice file paths that were freed; the job then deletes those files.

create function public.nightly_cleanup() returns table (path text)
language plpgsql security definer set search_path = public as $$
declare done_ids uuid[]; old_ids uuid[];
begin
  select coalesce(array_agg(id), '{}') into done_ids from tasks
   where status = 'done' and deleted_at is null and done_at < now() - interval '24 hours';
  select coalesce(array_agg(id), '{}') into old_ids from tasks
   where deleted_at < now() - interval '30 days';

  return query
    select p from task_updates u, lateral (values (u.media_path), (u.thumb_path)) v(p)
     where p is not null
       and (u.task_id = any(done_ids) or u.task_id = any(old_ids)
            or u.deleted_at < now() - interval '30 days');

  delete from task_updates where deleted_at < now() - interval '30 days';
  delete from tasks where id = any(done_ids) or id = any(old_ids);   -- updates + history go with them
  delete from invites where claimed_at is null and expires_at < now();
  delete from activity where at < now() - interval '90 days';
end $$;

revoke all on function public.nightly_cleanup() from public, anon, authenticated;
grant execute on function public.nightly_cleanup() to service_role;

-- Usage check for the nightly job: warns at 70% of the free limits (1 GB files, 500 MB database).
create function public.usage_report() returns table (db_bytes bigint, storage_bytes bigint)
language sql stable security definer set search_path = public as $$
  select pg_database_size(current_database()),
         coalesce((select sum((metadata->>'size')::bigint) from storage.objects), 0)::bigint
$$;
revoke all on function public.usage_report() from public, anon, authenticated;
grant execute on function public.usage_report() to service_role;

-- ───────────────────────── Photo and voice storage ─────────────────────────
-- Private bucket. Files up to 3 MB (photos are shrunk to ~300 KB on the phone).
-- Files are removed by the nightly cleanup, which uses the secret key.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 3145728,
        array['image/jpeg','image/webp','audio/webm','audio/mp4','audio/mpeg','audio/ogg']);

create policy media_read on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.is_member());
create policy media_add  on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_member());
create policy media_remove on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.is_admin());

-- ───────────────────────── Live updates ─────────────────────────

alter publication supabase_realtime add table public.tasks, public.task_updates, public.people;
