-- Inventory R2.0: General Inventory split into two boards – Electrical Inventory and Mechanical Inventory.
-- Each board is its own system (own access); items carry department Electrical / Mechanical.
insert into public.modules (slug, name, description, path, tag, color, roles, active, sort, tabs)
select 'inv-electrical', 'Electrical Inventory', 'Electrical parts: part number, quantity, stock in / out, reorder', '/inventory/electrical/', 'EL', 'amber', roles, true, 41, tabs
  from public.modules where slug = 'inventory'
on conflict (slug) do nothing;
insert into public.modules (slug, name, description, path, tag, color, roles, active, sort, tabs)
select 'inv-mechanical', 'Mechanical Inventory', 'Mechanical parts: part number, quantity, stock in / out, reorder', '/inventory/mechanical/', 'MC', 'slate', roles, true, 42, tabs
  from public.modules where slug = 'inventory'
on conflict (slug) do nothing;
-- everyone who had General Inventory gets both boards with the same role (admin can change it per board)
insert into public.user_modules (email, module, role, tabs)
select email, b.slug, role, tabs from public.user_modules, (values ('inv-electrical'), ('inv-mechanical')) b(slug)
 where module = 'inventory'
on conflict do nothing;
update public.modules set active = false where slug = 'inventory';

-- board of a department / of an item
create or replace function public.inv_board(p_dept text) returns text language sql immutable set search_path = public as $$
  select case lower(coalesce(p_dept, '')) when 'electrical' then 'inv-electrical' when 'mechanical' then 'inv-mechanical' else 'inventory' end
$$;
create or replace function public.inv_item_board(p_item uuid) returns text language sql stable security definer set search_path = public as $$
  select public.inv_board((select department from public.inv_items where id = p_item))
$$;

update public.inv_items set department = 'Electrical' where department is null or department not in ('Electrical', 'Mechanical');
alter table public.inv_items alter column department set default 'Electrical';
alter table public.inv_items alter column department set not null;
alter table public.inv_items drop constraint if exists inv_items_department_check;
alter table public.inv_items add constraint inv_items_department_check check (department in ('Electrical', 'Mechanical'));

drop policy if exists inv_items_read on public.inv_items;
drop policy if exists inv_items_insert on public.inv_items;
drop policy if exists inv_items_update on public.inv_items;
drop policy if exists inv_items_delete on public.inv_items;
create policy inv_items_read on public.inv_items for select using (public.has_any_tab(public.inv_board(department), '{dash,items,move,log,reorder,reports}'));
create policy inv_items_insert on public.inv_items for insert with check (public.can_write(public.inv_board(department), '{items}'));
create policy inv_items_update on public.inv_items for update using (public.can_write(public.inv_board(department), '{items}')) with check (public.can_write(public.inv_board(department), '{items}'));
create policy inv_items_delete on public.inv_items for delete using (public.can_delete(public.inv_board(department), '{items}'));

drop policy if exists inv_movements_read on public.inv_movements;
drop policy if exists inv_movements_insert on public.inv_movements;
drop policy if exists inv_movements_delete on public.inv_movements;
create policy inv_movements_read on public.inv_movements for select using (public.has_any_tab(public.inv_item_board(item_id), '{dash,items,move,log,reorder,reports}'));
create policy inv_movements_insert on public.inv_movements for insert with check (public.can_write(public.inv_item_board(item_id), '{move,items}'));
create policy inv_movements_delete on public.inv_movements for delete using (public.can_delete(public.inv_item_board(item_id), '{log}'));

drop policy if exists inv_lists_read on public.inv_lists;
drop policy if exists inv_lists_insert on public.inv_lists;
drop policy if exists inv_lists_update on public.inv_lists;
create policy inv_lists_read on public.inv_lists for select using (public.has_any_tab('inv-electrical', '{dash,items,move,log,reorder,reports}') or public.has_any_tab('inv-mechanical', '{dash,items,move,log,reorder,reports}'));
create policy inv_lists_insert on public.inv_lists for insert with check (public.can_write('inv-electrical', '{items}') or public.can_write('inv-mechanical', '{items}'));
create policy inv_lists_update on public.inv_lists for update using (public.can_write('inv-electrical', '{items}') or public.can_write('inv-mechanical', '{items}')) with check (public.can_write('inv-electrical', '{items}') or public.can_write('inv-mechanical', '{items}'));

-- next item code for a prefix across both boards (codes are unique over the whole inventory)
create or replace function public.inv_next_code(p_prefix text) returns text language sql stable security definer set search_path = public as $$
  select case when upper(p_prefix) ~ '^[A-Z0-9]{2,4}$' then upper(p_prefix) || '-' || lpad((coalesce(max(nullif(substring(code from '^' || upper(p_prefix) || '-([0-9]+)$'), '')::int), 0) + 1)::text, 3, '0') end
    from public.inv_items where upper(code) like upper(p_prefix) || '-%'
$$;
revoke all on function public.inv_next_code(text) from public, anon;
grant execute on function public.inv_next_code(text) to authenticated;
revoke all on function public.inv_item_board(uuid) from anon;
