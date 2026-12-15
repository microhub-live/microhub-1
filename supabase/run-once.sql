-- Run once in Supabase: Dashboard > SQL Editor > New query > paste all of this > Run.
-- It only replaces two functions. No data is deleted when you run it.
-- (They contain the word DELETE because they remove rows later, when an admin
--  saves a user's access or deletes a pin from the app.)

-- 1) Save a user's access, including tab-wise access per system
create or replace function public.admin_set_access(p_email text, p_name text, p_is_admin boolean, p_active boolean, p_modules jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare em text := lower(trim(coalesce(p_email,''))); me text := public.my_email();
        k text; v jsonb; r text; t text[]; valid text[];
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
    if jsonb_typeof(v) = 'string' then r := v #>> '{}'; t := null;
    else
      r := v ->> 'role';
      t := case when jsonb_typeof(v -> 'tabs') = 'array' then array(select jsonb_array_elements_text(v -> 'tabs')) else null end;
    end if;
    if not exists (select 1 from public.modules where slug = k and r = any(roles)) then
      raise exception 'Invalid system or role: % / %', k, r;
    end if;
    if t is not null then
      select array(select jsonb_array_elements(tabs) ->> 'key') into valid from public.modules where slug = k;
      if cardinality(t) = 0 then raise exception 'Choose at least one tab for %, or give all tabs.', k; end if;
      if not (t <@ valid) then raise exception 'Unknown tab for %.', k; end if;
    end if;
    insert into public.user_modules(email, module, role, tabs) values (em, k, r, t);
  end loop;
end $$;

-- 2) Delete a pin from Pogo Pin Stock (admin only; its issue log is kept)
create or replace function public.delete_pin(p_pin uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.need_role(array['admin']);
  perform public.need_tab('pogopin', array['stock','add']);
  delete from public.pins where id = p_pin;
  if not found then raise exception 'Item not found.'; end if;
end $$;
revoke execute on function public.delete_pin(uuid) from public, anon;
grant execute on function public.delete_pin(uuid) to authenticated;
