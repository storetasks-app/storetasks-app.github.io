-- Run once in Supabase → SQL Editor (safe to run again).
-- Inbox: remembers which updates each person has read.
-- One row per person per update they've opened. Each person sees and adds only their own rows.
-- When the nightly cleanup deletes a task, its updates go, and these rows go with them.

create table if not exists public.inbox_reads (
  person_id uuid not null references public.people(id) on delete cascade,
  update_id uuid not null references public.task_updates(id) on delete cascade,
  read_at   timestamptz not null default now(),
  primary key (person_id, update_id)
);
create index if not exists inbox_reads_update_idx on public.inbox_reads (update_id);

alter table public.inbox_reads alter column person_id set default public.me();
alter table public.inbox_reads enable row level security;
grant select, insert on public.inbox_reads to authenticated;

drop policy if exists reads_own on public.inbox_reads;
create policy reads_own on public.inbox_reads for select to authenticated
  using (person_id = public.me());
drop policy if exists reads_add on public.inbox_reads;
create policy reads_add on public.inbox_reads for insert to authenticated
  with check (person_id = public.me());

select 'Done: inbox read marks are ready' as result;
