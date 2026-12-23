-- CNC Machine Planning R2.0 – simple flow
-- Designer uploads ONE file (DXF / DWG, sub-plates by colour inside) for a project and lists its plates (material, thickness, size, time).
-- The plates are "To cut" at once; programmer / operator download the same file from the portal, plan and cut.
-- No release / program / file-name check. Status: Waiting (to cut) -> Cutting -> Done, or Hold.

create table if not exists public.cnc_uploads (
  id uuid primary key default gen_random_uuid(),
  upload_no text unique,
  project_id uuid references public.pm_projects(id) on delete set null,
  project_code text not null,
  project_title text,
  file_name text,
  file_path text,
  file_size bigint,
  version int not null default 1,
  priority text not null default 'Normal' check (priority in ('Normal','High','Urgent')),
  need_by date,
  notes text,
  uploaded_by text, uploaded_email text,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
alter table public.cnc_uploads enable row level security;
drop policy if exists cnc_uploads_read on public.cnc_uploads;
create policy cnc_uploads_read on public.cnc_uploads for select using (public.cnc_can_read());

alter table public.cnc_jobs add column if not exists upload_id uuid references public.cnc_uploads(id) on delete cascade;
alter table public.cnc_events add column if not exists upload_id uuid references public.cnc_uploads(id) on delete cascade;
create index if not exists cnc_jobs_upload on public.cnc_jobs (upload_id);

-- keep the trial data: one upload per project that already has plates with a file
insert into public.cnc_uploads (upload_no, project_id, project_code, project_title, file_name, file_path, version, priority, need_by, uploaded_by, uploaded_email, created_at)
select distinct on (project_code) project_code || '-F1', project_id, project_code, project_title, design_file, design_path, 1, priority, need_by, designer, created_by, created_at
from public.cnc_jobs where design_path is not null order by project_code, created_at
on conflict (upload_no) do nothing;
update public.cnc_jobs j set upload_id = u.id from public.cnc_uploads u where j.upload_id is null and u.project_code = j.project_code and not j.is_standard;
update public.cnc_jobs j set design_file = u.file_name, design_path = u.file_path from public.cnc_uploads u where j.upload_id = u.id and j.design_path is null;

alter table public.cnc_jobs drop constraint if exists cnc_jobs_status_check;
update public.cnc_jobs set status = 'Waiting' where status in ('Design','Released','Programmed');
update public.cnc_jobs set hold_from = 'Waiting' where hold_from in ('Design','Released','Programmed');
alter table public.cnc_jobs alter column status set default 'Waiting';
alter table public.cnc_jobs add constraint cnc_jobs_status_check check (status in ('Waiting','Cutting','Done','Hold'));

alter table public.cnc_lists drop constraint if exists cnc_lists_kind_check;
alter table public.cnc_lists add constraint cnc_lists_kind_check check (kind in ('material','thickness','problem','designer'));
insert into public.cnc_lists (kind, name, sort)
select distinct 'designer', trim(designer), 100 from public.cnc_jobs where coalesce(trim(designer), '') <> '' on conflict do nothing;

-- ---------- upload a file with its plates (or add plates to an upload) ----------
create or replace function public.cnc_upload(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; pr public.pm_projects; code text; r jsonb; n int; k int; j public.cnc_jobs; me text; std boolean; nos jsonb := '[]'::jsonb; who text; ff text; fp text;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  me := internal.cnc_me();
  who := coalesce(nullif(trim(p->>'designer'), ''), me);
  if jsonb_typeof(p->'rows') <> 'array' or jsonb_array_length(p->'rows') = 0 then raise exception 'Enter at least one plate (material and thickness).'; end if;
  if nullif(p->>'upload_id', '') is not null then
    select * into u from public.cnc_uploads where id = (p->>'upload_id')::uuid for update;
    if u.id is null then raise exception 'File not found. Refresh the page.'; end if;
    code := u.project_code;
  else
    code := upper(trim(coalesce(p->>'project_code', '')));
    if code = '' then raise exception 'Choose the project code.'; end if;
    if (coalesce(trim(p->>'file_name'), '') = '' or coalesce(p->>'file_path', '') = '')
       and exists (select 1 from jsonb_array_elements(p->'rows') x where coalesce(x->>'file_path', '') = '') then
      raise exception 'Choose the file (one file for all plates, or a file on every plate).'; end if;
    std := code = 'STOCK';
    if not std then
      select * into pr from public.pm_projects where project_code = code;
      if pr.id is null then raise exception 'Project % is not in Project Management.', code; end if;
    end if;
    perform pg_advisory_xact_lock(hashtext('cnc_upload:' || code));
    select count(*) + 1 into n from public.cnc_uploads where project_code = code;
    insert into public.cnc_uploads (upload_no, project_id, project_code, project_title, file_name, file_path, file_size, priority, need_by, notes, uploaded_by, uploaded_email)
    values (code || '-F' || n, pr.id, code, case when std then 'Standard parts (stock)' else pr.title end, nullif(trim(p->>'file_name'), ''), nullif(p->>'file_path', ''), nullif(p->>'file_size', '')::bigint,
      coalesce(nullif(p->>'priority', ''), case when pr.priority in ('High','Urgent') then pr.priority else 'Normal' end),
      coalesce(nullif(p->>'need_by', '')::date, pr.target_date), nullif(trim(p->>'notes'), ''), who, public.my_email())
    returning * into u;
    insert into public.cnc_events (upload_id, job_no, by_email, by_name, action, rev, file, note)
    values (u.id, u.upload_no, public.my_email(), me, 'File uploaded', 1, coalesce(u.file_name, (select string_agg(distinct x->>'file_name', ', ') from jsonb_array_elements(p->'rows') x)), u.notes);
    insert into public.cnc_lists (kind, name, sort, created_by) values ('designer', who, 100, public.my_email()) on conflict do nothing;
  end if;
  perform pg_advisory_xact_lock(hashtext('cnc_job_no:' || code));
  select count(*) into k from public.cnc_jobs where upload_id = u.id;
  for r in select * from jsonb_array_elements(p->'rows') loop
    if coalesce(trim(r->>'material'), '') = '' then raise exception 'Choose the material for every plate.'; end if;
    if coalesce(nullif(r->>'thickness', '')::numeric, 0) <= 0 then raise exception 'Choose the thickness for every plate.'; end if;
    k := k + 1;
    ff := coalesce(nullif(trim(r->>'file_name'), ''), u.file_name); fp := coalesce(nullif(r->>'file_path', ''), u.file_path);
    if fp is null then raise exception 'Choose the file for plate %.', k; end if;
    select coalesce(max(nullif(regexp_replace(job_no, '^.*-', ''), '')::int), 0) + 1 into n from public.cnc_jobs where project_code = code and job_no ~ ('^' || code || '-[0-9]+$');
    insert into public.cnc_jobs (job_no, upload_id, project_id, project_code, project_title, is_standard, part_name, material, thickness, size_x, size_y, qty, est_min, priority, need_by,
      designer, status, rev, design_file, design_path, notes, created_by)
    values (code || '-' || lpad(n::text, 2, '0'), u.id, u.project_id, code, u.project_title, code = 'STOCK', coalesce(nullif(trim(r->>'part_name'), ''), 'Plate ' || k),
      trim(r->>'material'), (r->>'thickness')::numeric, nullif(r->>'size_x', '')::numeric, nullif(r->>'size_y', '')::numeric, greatest(coalesce(nullif(r->>'qty', '')::int, 1), 1),
      coalesce(nullif(r->>'est_min', '')::numeric, internal.cnc_est(nullif(r->>'size_x', '')::numeric, nullif(r->>'size_y', '')::numeric, (r->>'thickness')::numeric, coalesce(nullif(r->>'qty', '')::int, 1))),
      u.priority, u.need_by, coalesce(u.uploaded_by, me), 'Waiting', u.version, ff, fp, nullif(trim(r->>'notes'), ''), public.my_email())
    returning * into j;
    perform internal.cnc_log(j, 'Plate added', ff, null, null, null, format('%s · %s %s mm · %s x %s · qty %s', j.part_name, j.material, j.thickness, coalesce(j.size_x::text, '?'), coalesce(j.size_y::text, '?'), j.qty));
    nos := nos || to_jsonb(j.job_no);
  end loop;
  return jsonb_build_object('upload_id', u.id, 'upload_no', u.upload_no, 'plates', nos);
end $$;

-- ---------- new version of the file (same plates) ----------
create or replace function public.cnc_upload_file(p_upload uuid, p_file text, p_path text, p_size bigint default null, p_note text default null) returns public.cnc_uploads
language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; j public.cnc_jobs; oldp text;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  select * into u from public.cnc_uploads where id = p_upload for update;
  if u.id is null then raise exception 'File not found. Refresh the page.'; end if;
  oldp := u.file_path;
  if coalesce(trim(p_file), '') = '' or coalesce(p_path, '') = '' then raise exception 'Choose the new file.'; end if;
  update public.cnc_uploads set file_name = trim(p_file), file_path = p_path, file_size = p_size, version = version + 1, updated_at = now() where id = u.id returning * into u;
  insert into public.cnc_events (upload_id, job_no, by_email, by_name, action, rev, file, note)
  values (u.id, u.upload_no, public.my_email(), internal.cnc_me(), 'New file version', u.version, u.file_name, nullif(trim(coalesce(p_note, '')), ''));
  for j in update public.cnc_jobs set design_file = u.file_name, design_path = u.file_path, rev = u.version, updated_at = now() where upload_id = u.id and status <> 'Done' and (oldp is null or design_path is null or design_path = oldp) returning * loop
    perform internal.cnc_log(j, 'New file version', u.file_name, null, null, null, p_note);
  end loop;
  return u;
end $$;

-- priority / need by / notes for the whole file
create or replace function public.cnc_upload_set(p_upload uuid, p jsonb) returns public.cnc_uploads
language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  select * into u from public.cnc_uploads where id = p_upload for update;
  if u.id is null then raise exception 'File not found.'; end if;
  if p ? 'priority' and p->>'priority' not in ('Normal','High','Urgent') then raise exception 'Priority must be Normal, High or Urgent.'; end if;
  update public.cnc_uploads set priority = case when p ? 'priority' then p->>'priority' else priority end,
    need_by = case when p ? 'need_by' then nullif(p->>'need_by', '')::date else need_by end,
    notes = case when p ? 'notes' then nullif(trim(p->>'notes'), '') else notes end, updated_at = now() where id = u.id returning * into u;
  update public.cnc_jobs set priority = u.priority, need_by = u.need_by, updated_at = now() where upload_id = u.id and status <> 'Done';
  insert into public.cnc_events (upload_id, job_no, by_email, by_name, action, rev, note)
  values (u.id, u.upload_no, public.my_email(), internal.cnc_me(), 'Changed', u.version, concat_ws(', ', 'priority ' || u.priority, 'need by ' || coalesce(u.need_by::text, '-')));
  return u;
end $$;

create or replace function public.cnc_upload_delete(p_upload uuid) returns void language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; r text;
begin
  r := internal.cnc_need(array['admin','designer','programmer']);
  select * into u from public.cnc_uploads where id = p_upload for update;
  if u.id is null then return; end if;
  if r <> 'admin' and exists (select 1 from public.cnc_jobs where upload_id = u.id and status in ('Cutting','Done')) then
    raise exception 'Some plates of this file are already cut. Only the admin can delete it.'; end if;
  if exists (select 1 from public.cnc_jobs where upload_id = u.id and status = 'Cutting') then raise exception 'A plate of this file is being cut now.'; end if;
  delete from public.cnc_uploads where id = u.id;
end $$;

-- who downloaded which version (no input needed – logged on download)
create or replace function public.cnc_log_download(p_upload uuid, p_job uuid default null) returns void language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads;
begin
  if public.cnc_role() is null then return; end if;
  select * into u from public.cnc_uploads where id = p_upload;
  if u.id is null then return; end if;
  insert into public.cnc_events (upload_id, job_id, job_no, by_email, by_name, action, rev, file)
  values (u.id, p_job, u.upload_no, public.my_email(), internal.cnc_me(), 'Downloaded', u.version,
    coalesce((select design_file from public.cnc_jobs where id = p_job), u.file_name));
end $$;

-- ---------- one action on one plate ----------
create or replace function public.cnc_act(p_id uuid, p_action text, p jsonb default '{}'::jsonb) returns public.cnc_jobs
language plpgsql security definer set search_path = public as $$
declare j public.cnc_jobs; o public.cnc_jobs; r text; me text; m public.cnc_machines; mins numeric;
begin
  p := coalesce(p, '{}'::jsonb);
  select * into j from public.cnc_jobs where id = p_id for update;
  if j.id is null then raise exception 'This plate was not found (maybe deleted). Refresh the page.'; end if;
  o := j; me := internal.cnc_me();

  if p_action = 'start' then
    perform internal.cnc_need(array['admin','operator','programmer']);
    if j.status <> 'Waiting' then raise exception '% is %; it cannot be started.', j.job_no, j.status; end if;
    select * into m from public.cnc_machines where name = coalesce(nullif(p->>'machine', ''), j.machine) and active;
    if m.id is null then raise exception 'Choose the machine.'; end if;
    if exists (select 1 from public.cnc_jobs where status = 'Cutting' and machine = m.name and id <> j.id) then
      raise exception '% is already cutting %. Mark it done first.', m.name, (select job_no from public.cnc_jobs where status = 'Cutting' and machine = m.name limit 1); end if;
    update public.cnc_jobs set machine = m.name, status = 'Cutting', started_at = now(), started_by = me, updated_at = now() where id = j.id returning * into j;
    update public.cnc_machines set loaded_sheet = j.material || ' ' || j.thickness || ' mm' where id = m.id;
    perform internal.cnc_log(j, 'Cutting started', j.design_file, null, null, null, p->>'note');

  elsif p_action = 'done' then
    perform internal.cnc_need(array['admin','operator','programmer']);
    if j.status not in ('Waiting','Cutting') then raise exception '% is %.', j.job_no, j.status; end if;
    if j.status = 'Waiting' then
      select * into m from public.cnc_machines where name = coalesce(nullif(p->>'machine', ''), j.machine) and active;
      if m.id is null then raise exception 'Choose the machine it was cut on.'; end if;
      j.machine := m.name;
      update public.cnc_machines set loaded_sheet = j.material || ' ' || j.thickness || ' mm' where id = m.id;
    end if;
    mins := coalesce(nullif(p->>'actual_min', '')::numeric, case when j.started_at is not null then round(extract(epoch from now() - j.started_at) / 60.0) end, j.est_min, 0);
    update public.cnc_jobs set status = 'Done', machine = j.machine, done_at = now(), done_by = me, started_by = coalesce(started_by, me),
      actual_min = coalesce(actual_min, 0) + greatest(mins, 0), qty_done = coalesce(nullif(p->>'qty_done', '')::int, qty),
      qty_scrap = qty_scrap + coalesce(nullif(p->>'qty_scrap', '')::int, 0), updated_at = now() where id = j.id returning * into j;
    perform internal.cnc_log(j, 'Cut done', j.design_file, null, null, null, format('%s ok, %s scrap, %s min', j.qty_done, coalesce(nullif(p->>'qty_scrap', '')::int, 0), mins) || coalesce(' · ' || nullif(p->>'note', ''), ''));

  elsif p_action = 'undo' then          -- started by mistake, or must be cut again
    perform internal.cnc_need(array['admin','operator','programmer']);
    if j.status = 'Cutting' then
      update public.cnc_jobs set status = 'Waiting', started_at = null, started_by = null, updated_at = now() where id = j.id returning * into j;
      perform internal.cnc_log(j, 'Start cancelled', null, null, null, null, p->>'note');
    elsif j.status = 'Done' then
      if coalesce(trim(p->>'note'), '') = '' then raise exception 'Write why it must be cut again.'; end if;
      update public.cnc_jobs set status = 'Waiting', recuts = recuts + 1, started_at = null, done_at = null, updated_at = now() where id = j.id returning * into j;
      perform internal.cnc_log(j, 'To cut again', j.design_file, null, null, null, p->>'note');
    else raise exception '% is %.', j.job_no, j.status; end if;

  elsif p_action = 'hold' then
    perform internal.cnc_need(array['admin','designer','programmer']);
    if j.status <> 'Waiting' then raise exception 'Only plates waiting to be cut can be put on hold.'; end if;
    if coalesce(trim(p->>'note'), '') = '' then raise exception 'Write why it is on hold.'; end if;
    update public.cnc_jobs set status = 'Hold', hold_from = 'Waiting', hold_reason = trim(p->>'note'), updated_at = now() where id = j.id returning * into j;
    perform internal.cnc_log(j, 'On hold', null, null, null, null, p->>'note');

  elsif p_action = 'unhold' then
    perform internal.cnc_need(array['admin','designer','programmer']);
    if j.status <> 'Hold' then raise exception '% is not on hold.', j.job_no; end if;
    update public.cnc_jobs set status = 'Waiting', hold_from = null, hold_reason = null, updated_at = now() where id = j.id returning * into j;
    perform internal.cnc_log(j, 'Hold removed', null, null, null, null, p->>'note');

  elsif p_action = 'set' then
    perform internal.cnc_need(array['admin','designer','programmer']);
    if j.status = 'Done' then raise exception '% is already cut.', j.job_no; end if;
    if p ? 'priority' then
      if p->>'priority' not in ('Normal','High','Urgent') then raise exception 'Priority must be Normal, High or Urgent.'; end if;
      j.priority := p->>'priority'; end if;
    if p ? 'need_by' then j.need_by := nullif(p->>'need_by', '')::date; end if;
    if p ? 'notes' then j.notes := nullif(trim(p->>'notes'), ''); end if;
    update public.cnc_jobs set priority = j.priority, need_by = j.need_by, notes = j.notes, updated_at = now() where id = j.id returning * into j;
    perform internal.cnc_log(j, 'Changed', null, null, null, null,
      concat_ws(', ', case when o.priority <> j.priority then 'priority ' || o.priority || ' → ' || j.priority end,
                      case when o.need_by is distinct from j.need_by then 'need by ' || coalesce(o.need_by::text, '-') || ' → ' || coalesce(j.need_by::text, '-') end,
                      case when o.notes is distinct from j.notes then 'notes' end));

  elsif p_action = 'edit' then
    perform internal.cnc_need(array['admin','designer','programmer']);
    if j.status not in ('Waiting','Hold') then raise exception 'Only plates not cut yet can be edited.'; end if;
    if coalesce(trim(p->>'material'), '') = '' or coalesce(nullif(p->>'thickness', '')::numeric, 0) <= 0 then raise exception 'Material and thickness are needed.'; end if;
    j.part_name := coalesce(nullif(trim(p->>'part_name'), ''), j.part_name); j.material := trim(p->>'material'); j.thickness := (p->>'thickness')::numeric;
    j.size_x := nullif(p->>'size_x', '')::numeric; j.size_y := nullif(p->>'size_y', '')::numeric; j.qty := greatest(coalesce(nullif(p->>'qty', '')::int, 1), 1);
    j.est_min := coalesce(nullif(p->>'est_min', '')::numeric, internal.cnc_est(j.size_x, j.size_y, j.thickness, j.qty));
    update public.cnc_jobs set part_name = j.part_name, material = j.material, thickness = j.thickness, size_x = j.size_x, size_y = j.size_y, qty = j.qty, est_min = j.est_min, updated_at = now() where id = j.id returning * into j;
    perform internal.cnc_log(j, 'Edited', null, null, null, null, format('%s · %s %s mm · %s x %s · qty %s · %s min', j.part_name, j.material, j.thickness, coalesce(j.size_x::text, '?'), coalesce(j.size_y::text, '?'), j.qty, coalesce(j.est_min::text, '?')));

  elsif p_action = 'delete' then
    r := internal.cnc_need(array['admin','designer','programmer']);
    if j.status = 'Cutting' then raise exception '% is being cut now.', j.job_no; end if;
    if r <> 'admin' and j.status = 'Done' then raise exception 'Only the admin can delete a plate that was already cut.'; end if;
    delete from public.cnc_jobs where id = j.id;
    return o;
  else
    raise exception 'Unknown action %.', p_action;
  end if;
  return j;
end $$;

create or replace function public.cnc_plan(p_items jsonb) returns int language plpgsql security definer set search_path = public as $$
declare x jsonb; j public.cnc_jobs; n int := 0; mc text;
begin
  perform internal.cnc_need(array['admin','programmer']);
  for x in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    select * into j from public.cnc_jobs where id = (x->>'id')::uuid for update;
    if j.id is null or j.status <> 'Waiting' then continue; end if;
    mc := nullif(x->>'machine', '');
    if mc is not null and not exists (select 1 from public.cnc_machines where name = mc and active) then raise exception 'Machine % is not in the list.', mc; end if;
    update public.cnc_jobs set machine = mc, seq = nullif(x->>'seq', '')::numeric, plan_date = nullif(x->>'plan_date', '')::date, updated_at = now() where id = j.id;
    if j.machine is distinct from mc then j.machine := mc; perform internal.cnc_log(j, 'Planned', null, null, null, null, coalesce('on ' || mc, 'removed from machine')); end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.cnc_add_std(p_std uuid, p_qty int default null, p_need date default null) returns public.cnc_jobs
language plpgsql security definer set search_path = public as $$
declare s public.cnc_std; j public.cnc_jobs; me text;
begin
  perform internal.cnc_need(array['admin','programmer']);
  select * into s from public.cnc_std where id = p_std and active;
  if s.id is null then raise exception 'Standard part not found.'; end if;
  me := internal.cnc_me();
  insert into public.cnc_jobs (job_no, project_code, project_title, is_standard, part_name, material, thickness, size_x, size_y, qty, est_min, need_by, designer, status, rev, design_file, notes, created_by)
  values ('STK-' || lpad(nextval('public.cnc_stock_seq')::text, 4, '0'), 'STOCK', 'Standard parts (stock)', true, s.name, s.material, s.thickness, s.size_x, s.size_y, coalesce(p_qty, s.qty),
    coalesce(round(s.est_min * coalesce(p_qty, s.qty)::numeric / s.qty), internal.cnc_est(s.size_x, s.size_y, s.thickness, coalesce(p_qty, s.qty))), p_need, me, 'Waiting', 1, s.program_file, s.notes, public.my_email())
  returning * into j;
  perform internal.cnc_log(j, 'Plate added (standard part)', s.program_file, null, null, null, 'qty ' || j.qty);
  return j;
end $$;

-- the old multi-step entry is replaced by cnc_upload
create or replace function public.cnc_add(p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
begin raise exception 'This step was replaced: use ⬆ Upload File in CNC Machine Planning.'; end $$;

revoke all on function public.cnc_upload(jsonb), public.cnc_upload_file(uuid, text, text, bigint, text), public.cnc_upload_set(uuid, jsonb), public.cnc_upload_delete(uuid), public.cnc_log_download(uuid, uuid), public.cnc_add(jsonb) from public, anon;
grant execute on function public.cnc_upload(jsonb), public.cnc_upload_file(uuid, text, text, bigint, text), public.cnc_upload_set(uuid, jsonb), public.cnc_upload_delete(uuid), public.cnc_log_download(uuid, uuid) to authenticated;
revoke all on function public.cnc_act(uuid, text, jsonb), public.cnc_plan(jsonb), public.cnc_add_std(uuid, int, date) from public, anon;
grant execute on function public.cnc_act(uuid, text, jsonb), public.cnc_plan(jsonb), public.cnc_add_std(uuid, int, date) to authenticated;

update public.modules set description = 'Designers upload the cutting file with its plates; everyone sees what to cut today and next, per machine',
  tabs = '[{"key":"dash","label":"Dashboard"},{"key":"upload","label":"Upload File"},{"key":"plan","label":"Machine Plan"},{"key":"cut","label":"Cut Now (operator)"},{"key":"files","label":"Files & Plates"},{"key":"std","label":"Standard Parts"},{"key":"reports","label":"Reports"},{"key":"settings","label":"Settings"}]'::jsonb
where slug = 'cnc';
