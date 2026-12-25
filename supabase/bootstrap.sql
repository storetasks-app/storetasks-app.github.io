-- Store Tasks: first-time setup (run once, after schema.sql)
-- Creates the departments and the two admins (store manager and IT), and gives you their invite link codes.
-- Rename them later in the app (People). Everyone else is added from the app.

insert into public.departments (name, color, sort) values
  ('Front end',       '#E9E4FA',  1),
  ('Produce',         '#E3F1DA',  2),
  ('Grocery',         '#D7F0EC',  3),
  ('GM',              '#E4E9F2',  4),
  ('Deli',            '#FBE3D9',  5),
  ('Bakery',          '#F8EBCF',  6),
  ('Cheese',          '#FFF4C2',  7),
  ('Pickup',          '#DCEBFA',  8),
  ('Meat',            '#F9DADD',  9),
  ('Seafood',         '#D3EEF5', 10),
  ('Chinese kitchen', '#FCE5C8', 11),
  ('Pharmacy',        '#E2F2E9', 12),
  ('Floral',          '#F8DFF0', 13),
  ('Dairy',           '#EEF3FB', 14),
  ('Frozen',          '#DDF3F8', 15),
  ('Overnight',       '#E6E3EE', 16);
-- Department names and colors can be changed later in Supabase > Table Editor > departments.

-- Two admins: the store manager, and "IT" (the person who set this up, shown only as IT).
with o as (
  insert into public.people (name, role) values ('Store manager', 'admin'), ('IT', 'admin') returning id, name
), i as (
  insert into public.invites (person_id) select id from o returning person_id, token
)
select o.name as who, i.token as invite_code from i join o on o.id = i.person_id;
-- Copy the two codes shown below the editor. Each link will be:
--   https://storetasks-app.github.io/?invite=<code>
