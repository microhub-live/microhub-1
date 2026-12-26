-- CNC R1.12: admin decides who may mark Programming done / Cutting done; need-by date only by the designer who uploaded (or admin);
-- check point master list (typed check points no longer go into the master by themselves)
alter table public.cnc_settings add column if not exists prog_users text[] not null default '{}';
alter table public.cnc_settings add column if not exists cut_users text[] not null default '{}';
update public.cnc_settings set
  prog_users = coalesce((select array_agg(distinct lower(email)) from public.user_modules where module = 'cnc' and role = 'programmer'), '{}'),
  cut_users  = coalesce((select array_agg(distinct lower(email)) from public.user_modules where module = 'cnc' and role in ('operator', 'programmer')), '{}')
 where id = 1 and prog_users = '{}' and cut_users = '{}';

create or replace function internal.cnc_can_mark(p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_email() is null or public.cnc_role() = 'admin'
      or lower(public.my_email()) = any (case when p_kind = 'prog' then (select prog_users from public.cnc_settings where id = 1) else (select cut_users from public.cnc_settings where id = 1) end)
$$;

-- every way of marking goes through these triggers (queue, plate view, scripts)
create or replace function internal.cnc_job_rights() returns trigger language plpgsql security definer set search_path = public as $$
declare up text;
begin
  if new.status in ('Cutting', 'Done') and old.status is distinct from new.status and not internal.cnc_can_mark('cut') then
    raise exception 'You do not have the right to mark Cutting. Ask the admin (CNC → 👤 Rights).';
  end if;
  if new.need_by is distinct from old.need_by and public.my_email() is not null and coalesce(public.cnc_role(), '') <> 'admin' then
    select uploaded_email into up from public.cnc_uploads where id = new.upload_id;
    if lower(coalesce(up, new.created_by, '')) <> lower(public.my_email()) then
      raise exception 'Only the designer who uploaded this file, or the admin, can change the need-by date.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists cnc_job_rights on public.cnc_jobs;
create trigger cnc_job_rights before update on public.cnc_jobs for each row execute function internal.cnc_job_rights();

create or replace function internal.cnc_upload_rights() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.programmed_at is not null and old.programmed_at is null and not internal.cnc_can_mark('prog') then
    raise exception 'You do not have the right to mark Programming done. Ask the admin (CNC → 👤 Rights).';
  end if;
  if new.need_by is distinct from old.need_by and public.my_email() is not null and coalesce(public.cnc_role(), '') <> 'admin'
     and lower(coalesce(old.uploaded_email, '')) <> lower(public.my_email()) then
    raise exception 'Only the designer who uploaded % (%), or the admin, can change the need-by date.', old.upload_no, coalesce(old.uploaded_by, old.uploaded_email);
  end if;
  return new;
end $$;
drop trigger if exists cnc_upload_rights on public.cnc_uploads;
create trigger cnc_upload_rights before update on public.cnc_uploads for each row execute function internal.cnc_upload_rights();

-- programming done: anyone with CNC access who has the right; removing the mark: admin only
create or replace function public.cnc_upload_program(p_upload uuid, p_done boolean default true, p_note text default null)
returns public.cnc_uploads language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads;
begin
  perform internal.cnc_need(array['admin','designer','programmer','operator','viewer']);
  if p_done and not internal.cnc_can_mark('prog') then raise exception 'You do not have the right to mark Programming done. Ask the admin (CNC → 👤 Rights).'; end if;
  if not p_done and public.cnc_role() <> 'admin' then raise exception 'Only the admin can remove the “programming done” mark.'; end if;
  select * into u from public.cnc_uploads where id = p_upload for update;
  if u.id is null then raise exception 'File not found. Refresh the page.'; end if;
  if p_done then
    if u.programmed_at is not null then raise exception 'The program of % is already marked done.', u.upload_no; end if;
    update public.cnc_uploads set programmed_at = now(), programmed_by = internal.cnc_me(), updated_at = now() where id = u.id returning * into u;
  else
    update public.cnc_uploads set programmed_at = null, programmed_by = null, updated_at = now() where id = u.id returning * into u;
  end if;
  insert into public.cnc_events (upload_id, job_no, by_email, by_name, action, rev, file, note)
  values (u.id, u.upload_no, public.my_email(), internal.cnc_me(), case when p_done then 'Programming done' else 'Programming mark removed' end, u.version, u.file_name, nullif(trim(coalesce(p_note, '')), ''));
  return u;
end $$;

-- cutting: the right decides (any CNC role)
create or replace function public.cnc_upload_status(p_upload uuid, p_status text, p_note text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; me text; n int := 0; j public.cnc_jobs; mins numeric;
begin
  perform internal.cnc_need(array['admin','designer','programmer','operator','viewer']);
  if not internal.cnc_can_mark('cut') then raise exception 'You do not have the right to mark Cutting. Ask the admin (CNC → 👤 Rights).'; end if;
  select * into u from public.cnc_uploads where id = p_upload for update;
  if u.id is null then raise exception 'File not found. Refresh the page.'; end if;
  me := internal.cnc_me();
  if p_status = 'Cutting' then
    for j in update public.cnc_jobs set status = 'Cutting', started_at = now(), started_by = me, updated_at = now() where upload_id = u.id and status = 'Waiting' returning * loop
      perform internal.cnc_log(j, 'Cutting started', j.design_file, null, null, null, p_note); n := n + 1; end loop;
    if n = 0 then raise exception 'Nothing left to cut in %.', u.upload_no; end if;
  elsif p_status = 'Done' then
    for j in select * from public.cnc_jobs where upload_id = u.id and status in ('Waiting','Cutting') for update loop
      mins := case when j.started_at is not null then round(extract(epoch from now() - j.started_at) / 60.0) else j.est_min end;
      update public.cnc_jobs set status = 'Done', done_at = now(), done_by = me, started_by = coalesce(started_by, me), actual_min = coalesce(actual_min, 0) + greatest(coalesce(mins, 0), 0),
        qty_done = qty, updated_at = now() where id = j.id returning * into j;
      perform internal.cnc_log(j, 'Cut done', j.design_file, null, null, null, format('%s ok, 0 scrap, %s min', j.qty, coalesce(mins, 0)) || coalesce(' · ' || nullif(trim(p_note), ''), ''));
      n := n + 1;
    end loop;
    if n = 0 then raise exception 'Nothing left to cut in %.', u.upload_no; end if;
    perform internal.cnc_sheet_use(u.id);
  elsif p_status = 'Waiting' then
    if exists (select 1 from public.cnc_jobs where upload_id = u.id and status = 'Done') and coalesce(trim(p_note), '') = '' then raise exception 'Write why it must be cut again.'; end if;
    for j in update public.cnc_jobs set status = 'Waiting', recuts = recuts + case when status = 'Done' then 1 else 0 end, started_at = null, done_at = null, updated_at = now()
             where upload_id = u.id and status in ('Cutting','Done') returning * loop
      perform internal.cnc_log(j, case when coalesce(trim(p_note), '') <> '' then 'To cut again' else 'Start cancelled' end, j.design_file, null, null, null, p_note); n := n + 1; end loop;
  else
    raise exception 'Unknown status %.', p_status;
  end if;
  return n;
end $$;

-- admin: who has the rights
create or replace function public.cnc_rights() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.cnc_settings;
begin
  if public.cnc_role() is distinct from 'admin' then raise exception 'Only the admin can see the rights.'; end if;
  select * into s from public.cnc_settings where id = 1;
  return coalesce((select jsonb_agg(jsonb_build_object('email', x.email, 'name', coalesce(nullif(trim(a.name), ''), x.email), 'role', x.role,
      'prog', lower(x.email) = any (s.prog_users), 'cut', lower(x.email) = any (s.cut_users)) order by x.role, coalesce(a.name, x.email))
    from (select lower(email) email, max(role) role from public.user_modules where module = 'cnc' group by lower(email)
          union select lower(email), 'admin' from public.app_users where is_admin and coalesce(active, true) and lower(email) not in (select lower(email) from public.user_modules where module = 'cnc')) x
    left join public.app_users a on lower(a.email) = x.email), '[]'::jsonb);
end $$;
create or replace function public.cnc_rights_set(p_prog text[], p_cut text[]) returns public.cnc_settings language plpgsql security definer set search_path = public as $$
declare s public.cnc_settings;
begin
  if public.cnc_role() is distinct from 'admin' then raise exception 'Only the admin can change the rights.'; end if;
  update public.cnc_settings set prog_users = coalesce((select array_agg(distinct lower(trim(x))) from unnest(p_prog) x where trim(x) <> ''), '{}'),
    cut_users = coalesce((select array_agg(distinct lower(trim(x))) from unnest(p_cut) x where trim(x) <> ''), '{}'), updated_at = now() where id = 1 returning * into s;
  return s;
end $$;
revoke all on function public.cnc_rights() from public, anon;
revoke all on function public.cnc_rights_set(text[], text[]) from public, anon;
grant execute on function public.cnc_rights() to authenticated;
grant execute on function public.cnc_rights_set(text[], text[]) to authenticated;

-- check point master: add many at once (or bring removed ones back)
create or replace function public.cnc_checks_master_add(p_names text[]) returns integer language plpgsql security definer set search_path = public as $$
declare x text; n int := 0;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  foreach x in array coalesce(p_names, '{}') loop
    x := regexp_replace(trim(x), '\s+', ' ', 'g');
    continue when x = '';
    update public.cnc_lists set active = true where kind = 'checkpoint' and lower(trim(name)) = lower(x);
    if not found then insert into public.cnc_lists (kind, name, sort, created_by) values ('checkpoint', x, 100, public.my_email()) on conflict do nothing; end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.cnc_checks_master_add(text[]) from public, anon;
grant execute on function public.cnc_checks_master_add(text[]) to authenticated;

-- typed check points stay on the plate only (the master is kept by hand)
create or replace function public.cnc_job_checks(p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare it jsonb; c text[]; j public.cnc_jobs; n int := 0;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Nothing to save.'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it->'checks') is distinct from 'array' then raise exception 'Write the check points of every plate, or tick “No check points”.'; end if;
    select coalesce(array_agg(x order by o), '{}') into c from (select distinct on (lower(trim(v))) trim(v) x, o from jsonb_array_elements_text(it->'checks') with ordinality t(v, o) where trim(v) <> '' order by lower(trim(v)), o) s;
    j := null;
    update public.cnc_jobs set checkpoints = c, updated_at = now()
     where (id::text = it->>'id' or (coalesce(it->>'id', '') = '' and job_no = it->>'job_no')) returning * into j;
    if j.id is null then raise exception 'Plate % not found. Refresh the page.', coalesce(it->>'job_no', it->>'id'); end if;
    perform internal.cnc_log(j, 'Check points', j.design_file, null, null, null, coalesce(nullif(array_to_string(c, ' · '), ''), 'no check points'));
    n := n + 1;
  end loop;
  return n;
end $$;
