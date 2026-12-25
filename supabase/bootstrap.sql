-- Store Tasks: first-time setup (run once, after schema.sql)
-- Creates the departments and the two admins (store manager and IT), and gives you their invite link codes.
-- Rename them later in the app (People). Everyone else is added from the app.

insert into public.departments (name, color, sort) values
  ('Produce',   '#E3F1DA', 1),
  ('Deli',      '#FBE3D9', 2),
  ('Grocery',   '#D7F0EC', 3),
  ('Front end', '#E9E4FA', 4),
  ('Bakery',    '#F8EBCF', 5);

-- Two admins: the store manager, and "IT" (the person who set this up, shown only as IT).
with o as (
  insert into public.people (name, role) values ('Store manager', 'admin'), ('IT', 'admin') returning id, name
), i as (
  insert into public.invites (person_id) select id from o returning person_id, token
)
select o.name as who, i.token as invite_code from i join o on o.id = i.person_id;
-- Copy the two codes shown below the editor. Each link will be:
--   https://storetasks-app.github.io/?invite=<code>
