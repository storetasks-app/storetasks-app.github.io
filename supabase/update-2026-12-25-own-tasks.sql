-- Run once in Supabase → SQL Editor (safe to run again).
-- Department managers can change status and add updates only on tasks assigned to them.
-- Admins and assistant store leaders are unchanged. Everyone still sees every task.

create or replace function public.can_work(p_task uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_assign() or exists (select 1 from tasks t where t.id = p_task and t.owner_id = public.me())
$$;
revoke all on function public.can_work(uuid) from public, anon;
grant execute on function public.can_work(uuid) to authenticated;

drop policy if exists upd_add on public.task_updates;
create policy upd_add on public.task_updates for insert to authenticated
  with check (public.is_member() and author_id = public.me() and public.can_work(task_id) and (not is_ask or public.can_assign()));

create or replace function public.guard_task_update() returns trigger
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

select 'Done: department managers now limited to their own tasks' as result;
