-- Store Tasks: first-time setup (run once, after schema.sql)
-- Creates the departments and the first Owner, and gives you that Owner's invite link code.
-- Rename the owner later in the app (People). Everyone else is added from the app.

insert into public.departments (name, color, sort) values
  ('Produce',   '#E3F1DA', 1),
  ('Deli',      '#FBE3D9', 2),
  ('Grocery',   '#D7F0EC', 3),
  ('Front end', '#E9E4FA', 4),
  ('Bakery',    '#F8EBCF', 5);

with o as (
  insert into public.people (name, role) values ('Owner', 'owner') returning id
)
insert into public.invites (person_id)
select id from o
returning token as owner_invite_code;
-- Copy the code shown below the editor. Your link will be:
--   https://storetasks-app.github.io/?invite=<code>
