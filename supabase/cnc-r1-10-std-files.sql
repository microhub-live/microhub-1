-- CNC R1.10: standard parts keep two files – drawing + program (both compulsory) – and their check points
alter table public.cnc_std add column if not exists drawing_name text;
alter table public.cnc_std add column if not exists drawing_path text;
alter table public.cnc_std add column if not exists checkpoints text[];

create or replace function public.cnc_std_save(p jsonb) returns public.cnc_std
language plpgsql security definer set search_path = public as $$
declare s public.cnc_std; c text[];
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Enter the part name.'; end if;
  if coalesce(trim(p->>'material'), '') = '' then raise exception 'Choose the material.'; end if;
  if coalesce(nullif(p->>'thickness', '')::numeric, 0) <= 0 then raise exception 'Choose the thickness.'; end if;
  if jsonb_typeof(p->'checkpoints') is distinct from 'array' then raise exception 'Write the check points, or tick “No check points”.'; end if;
  select coalesce(array_agg(x order by o), '{}') into c from (select distinct on (lower(trim(v))) trim(v) x, o from jsonb_array_elements_text(p->'checkpoints') with ordinality t(v, o) where trim(v) <> '' order by lower(trim(v)), o) q;
  if nullif(p->>'id', '') is not null then
    update public.cnc_std set name = trim(p->>'name'), category = nullif(trim(p->>'category'), ''), material = trim(p->>'material'), thickness = (p->>'thickness')::numeric,
      size_x = nullif(p->>'size_x', '')::numeric, size_y = nullif(p->>'size_y', '')::numeric, qty = greatest(coalesce(nullif(p->>'qty', '')::int, 1), 1),
      est_min = nullif(p->>'est_min', '')::numeric, notes = nullif(trim(p->>'notes'), ''), min_qty = coalesce(nullif(p->>'min_qty', '')::numeric, 0),
      file_name = coalesce(nullif(p->>'file_name', ''), file_name), file_path = coalesce(nullif(p->>'file_path', ''), file_path),
      program_file = coalesce(nullif(p->>'file_name', ''), program_file),
      drawing_name = coalesce(nullif(p->>'drawing_name', ''), drawing_name), drawing_path = coalesce(nullif(p->>'drawing_path', ''), drawing_path),
      checkpoints = c, active = coalesce((p->>'active')::boolean, true), updated_at = now()
    where id = (p->>'id')::uuid returning * into s;
    if s.id is null then raise exception 'Part not found.'; end if;
    if s.active and (s.file_path is null or s.drawing_path is null) then raise exception 'Upload both files of the part: the drawing and the program.'; end if;
  else
    if coalesce(p->>'drawing_path', '') = '' then raise exception 'Upload the drawing file of the part.'; end if;
    if coalesce(p->>'file_path', '') = '' then raise exception 'Upload the program file of the part.'; end if;
    insert into public.cnc_std (code, category, name, material, thickness, size_x, size_y, qty, est_min, notes, file_name, file_path, program_file, drawing_name, drawing_path, checkpoints, stock_qty, min_qty, created_by)
    values ('STD-' || lpad(nextval('public.cnc_std_seq')::text, 3, '0'), nullif(trim(p->>'category'), ''), trim(p->>'name'), trim(p->>'material'), (p->>'thickness')::numeric,
      nullif(p->>'size_x', '')::numeric, nullif(p->>'size_y', '')::numeric, greatest(coalesce(nullif(p->>'qty', '')::int, 1), 1), nullif(p->>'est_min', '')::numeric, nullif(trim(p->>'notes'), ''),
      p->>'file_name', p->>'file_path', p->>'file_name', p->>'drawing_name', p->>'drawing_path', c,
      coalesce(nullif(p->>'stock_qty', '')::numeric, 0), coalesce(nullif(p->>'min_qty', '')::numeric, 0), public.my_email())
    returning * into s;
  end if;
  if coalesce(trim(p->>'category'), '') <> '' then insert into public.cnc_lists (kind, name, sort, created_by) values ('category', trim(p->>'category'), 500, public.my_email()) on conflict do nothing; end if;
  insert into public.cnc_lists (kind, name, sort, created_by) select 'checkpoint', x, 100, public.my_email() from unnest(c) x on conflict do nothing;
  return s;
end $$;

create or replace function public.cnc_std_to_queue(p_std uuid, p_qty integer default null, p_need date default null, p_priority text default 'Normal')
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.cnc_std; u public.cnc_uploads; j public.cnc_jobs; n int; q int; me text;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  select * into s from public.cnc_std where id = p_std and active;
  if s.id is null then raise exception 'Standard part not found.'; end if;
  if s.file_path is null or s.drawing_path is null then raise exception 'Upload both files of % first – drawing and program (Edit).', s.name; end if;
  if s.checkpoints is null then raise exception 'Write the check points of % first, or tick “No check points” (Edit).', s.name; end if;
  me := internal.cnc_me(); q := greatest(coalesce(p_qty, s.qty), 1);
  perform pg_advisory_xact_lock(hashtext('cnc_upload:STOCK'));
  select coalesce(max(nullif(regexp_replace(upload_no, '^.*-F', ''), '')::int), 0) + 1 into n from public.cnc_uploads where project_code = 'STOCK' and upload_no ~ '^STOCK-F[0-9]+$';
  insert into public.cnc_uploads (upload_no, project_code, project_title, file_name, file_path, priority, need_by, notes, uploaded_by, uploaded_email, programmed_at, programmed_by, std_id)
  values ('STOCK-F' || n, 'STOCK', 'Standard part · ' || coalesce(s.code, '') || ' ' || s.name, s.file_name, s.file_path, coalesce(nullif(p_priority, ''), 'Normal'), p_need,
    'Standard part ' || coalesce(s.code, ''), me, public.my_email(), now(), me || ' (standard program)', s.id)
  returning * into u;
  insert into public.cnc_jobs (job_no, upload_id, project_code, project_title, is_standard, part_name, material, thickness, size_x, size_y, qty, est_min, priority, need_by, designer, status, rev, design_file, design_path, checkpoints, created_by)
  values ('STK-' || lpad(nextval('public.cnc_stock_seq')::text, 4, '0'), u.id, 'STOCK', u.project_title, true, coalesce(s.code || ' ', '') || s.name, s.material, s.thickness, s.size_x, s.size_y, q,
    coalesce(round(s.est_min * q::numeric / greatest(s.qty, 1)), internal.cnc_est(s.size_x, s.size_y, s.thickness, q)), u.priority, p_need, me, 'Waiting', 1, s.file_name, s.file_path, s.checkpoints, public.my_email())
  returning * into j;
  insert into public.cnc_events (upload_id, job_no, by_email, by_name, action, rev, file, note) values (u.id, u.upload_no, public.my_email(), me, 'Standard part to cut', 1, s.file_name, s.code || ' · ' || q || ' pcs');
  perform internal.cnc_log(j, 'Plate added (standard part)', s.file_name, null, null, null, q || ' pcs');
  return jsonb_build_object('upload_no', u.upload_no, 'job_no', j.job_no);
end $$;
