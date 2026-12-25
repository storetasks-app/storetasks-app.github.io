-- Run once in Supabase → SQL Editor (safe to run again).
-- History now says "reassigned" and "changed the due date" instead of just "edited".

create or replace function public.log_activity() returns trigger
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

select 'Done: history logs reassigns and due-date changes' as result;
