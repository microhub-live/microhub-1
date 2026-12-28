-- Values rights: the admin decides per user and per system whether costs / values / amounts are shown.
-- user_modules.see_values; modules.has_values marks the systems that have money in them.
-- Also: admin_set_access now saves tab-wise access (the live version had lost it) and the values tick.

alter table public.modules add column if not exists has_values boolean not null default false;
alter table public.user_modules add column if not exists see_values boolean not null default false;

update public.modules set has_values = true where slug in ('projects', 'crm', 'pr', 'inventory', 'inv-electrical', 'inv-mechanical', 'pogopin');

-- keep what people see today: PMS / CRM money only for their admins; PR, inventory and pogo pin show values to everybody
update public.user_modules set see_values = case when module in ('projects', 'crm') then role = 'admin' else true end;

-- portal admin always; otherwise the tick for that system
create or replace function public.can_see_values(p_module text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.is_portal_admin(), false) or exists (
    select 1 from public.user_modules um join public.app_users u on u.email = um.email and u.active
    join public.modules m on m.slug = um.module and m.active
    where um.email = public.my_email() and um.module = p_module and um.see_values)
$$;
revoke execute on function public.can_see_values(text) from public, anon;
grant execute on function public.can_see_values(text) to authenticated;

create or replace function public.admin_set_access(p_email text, p_name text, p_is_admin boolean, p_active boolean, p_modules jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare em text := lower(trim(coalesce(p_email,''))); me text := public.my_email();
        k text; v jsonb; r text; t text[]; valid text[]; sv boolean; md public.modules;
begin
  if not public.is_portal_admin() then raise exception 'You are not authorised to do this.'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address.'; end if;
  if em = me and (not coalesce(p_is_admin,false) or not coalesce(p_active,true)) then
    raise exception 'You cannot remove your own admin access.';
  end if;
  insert into public.app_users(email, name, is_admin, active)
  values (em, trim(coalesce(p_name,'')), coalesce(p_is_admin,false), coalesce(p_active,true))
  on conflict (email) do update set name = excluded.name, is_admin = excluded.is_admin, active = excluded.active;
  delete from public.user_modules where email = em;
  for k, v in select key, value from jsonb_each(coalesce(p_modules,'{}'::jsonb)) loop
    select * into md from public.modules where slug = k;
    if jsonb_typeof(v) = 'string' then r := v #>> '{}'; t := null; sv := null;
    else
      r := v ->> 'role';
      t := case when jsonb_typeof(v -> 'tabs') = 'array' then array(select jsonb_array_elements_text(v -> 'tabs')) else null end;
      sv := case when jsonb_typeof(v -> 'values') = 'boolean' then (v ->> 'values')::boolean end;
    end if;
    if md.slug is null or not (r = any(md.roles)) then
      raise exception 'Invalid system or role: % / %', k, r;
    end if;
    if t is not null then
      select array(select jsonb_array_elements(md.tabs) ->> 'key') into valid;
      if cardinality(t) = 0 then raise exception 'Choose at least one tab for %, or give all tabs.', md.name; end if;
      if not (t <@ valid) then raise exception 'Unknown tab for %.', md.name; end if;
    end if;
    -- not given: same rule as for the people already set up
    if sv is null then sv := case when k in ('projects', 'crm') then r = 'admin' else true end; end if;
    insert into public.user_modules(email, module, role, tabs, see_values) values (em, k, r, t, md.has_values and sv);
  end loop;
end $$;
revoke execute on function public.admin_set_access(text, text, boolean, boolean, jsonb) from public, anon;
grant execute on function public.admin_set_access(text, text, boolean, boolean, jsonb) to authenticated;

-- my_access / my_access_as / admin_overview also give the values right
create or replace function public.my_access(p_module text) returns json
language plpgsql stable security definer set search_path = public as $$
declare u public.app_users; m public.user_modules; d public.modules; r text;
begin
  select * into u from public.app_users where email = public.my_email() and active;
  if u.email is null then raise exception 'NOT_AUTHORISED:%', public.my_email(); end if;
  select * into d from public.modules where slug = p_module;
  select * into m from public.user_modules where email = u.email and module = p_module;
  r := public.mod_role(p_module);
  if r is null then raise exception 'NOT_AUTHORISED:%', u.email; end if;
  return json_build_object('email', u.email, 'name', coalesce(nullif(u.name,''), u.email), 'is_admin', u.is_admin,
    'role', r, 'tabs', case when u.is_admin then null else m.tabs end, 'module', d.name,
    'values', u.is_admin or coalesce(m.see_values, false), 'has_values', coalesce(d.has_values, false));
end $$;

create or replace function public.my_access_as(p_module text, p_email text) returns json
language plpgsql stable security definer set search_path = public as $$
declare em text := lower(trim(coalesce(p_email, ''))); u public.app_users; m public.user_modules; d public.modules; r text;
begin
  if not public.is_portal_admin() then raise exception 'Only the administrator can view as another user.'; end if;
  select * into u from public.app_users where email = em and active;
  if u.email is null then raise exception 'NOT_AUTHORISED:%', em; end if;
  select * into d from public.modules where slug = p_module;
  select * into m from public.user_modules where email = u.email and module = p_module;
  r := case when u.is_admin then 'admin' when m.email is not null and d.active then m.role end;
  if r is null then raise exception 'NOT_AUTHORISED:%', u.email; end if;
  return json_build_object('email', u.email, 'name', coalesce(nullif(u.name,''), u.email), 'is_admin', u.is_admin,
    'role', r, 'tabs', case when u.is_admin then null else m.tabs end, 'module', d.name, 'view_as', true,
    'values', u.is_admin or coalesce(m.see_values, false), 'has_values', coalesce(d.has_values, false));
end $$;

create or replace function public.admin_overview() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_portal_admin() then raise exception 'You are not authorised to do this.'; end if;
  return json_build_object(
    'users', coalesce((select json_agg(json_build_object('email', u.email, 'name', u.name, 'is_admin', u.is_admin, 'active', u.active,
        'modules', coalesce((select json_object_agg(m.module, json_build_object('role', m.role, 'tabs', m.tabs, 'values', m.see_values)) from public.user_modules m where m.email = u.email), '{}'::json)) order by u.email)
      from public.app_users u), '[]'::json),
    'modules', coalesce((select json_agg(row_to_json(d) order by d.sort, d.name)
      from (select slug, name, description, path, tag, color, roles, tabs, active, sort, has_values from public.modules) d), '[]'::json));
end $$;

-- PMS: order values follow the values tick (server side)
create or replace function public.pm_values() returns table(project_id uuid, po_value numeric, po_currency text)
language sql stable security definer set search_path = public as $$
  select project_id, po_value, po_currency from public.pm_money where public.can_see_values('projects') $$;
drop policy if exists pm_money_read on public.pm_money;
create policy pm_money_read on public.pm_money for select using (public.can_see_values('projects'));
do $$ declare d text; begin
  d := pg_get_functiondef('public.pm_project_save(jsonb)'::regprocedure);
  if position('if public.pm_is_admin() and p ? ''po_value'' then' in d) = 0 then raise exception 'pm_project_save: value line not found'; end if;
  d := replace(d, 'if public.pm_is_admin() and p ? ''po_value'' then', 'if public.can_see_values(''projects'') and p ? ''po_value'' then');
  execute d;
end $$;
