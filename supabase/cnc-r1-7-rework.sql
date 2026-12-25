-- CNC R1.7: Rework (was "Cut again") with reason + new file + which plate(s); old file locked; check points for the operator
alter table public.cnc_uploads add column if not exists checkpoints text[] not null default '{}';
alter table public.cnc_jobs add column if not exists rework_reason text;
alter table public.cnc_jobs add column if not exists rework_at timestamptz;
alter table public.cnc_jobs add column if not exists rework_by text;
alter table public.cnc_jobs add column if not exists rework_from text;

alter table public.cnc_lists drop constraint if exists cnc_lists_kind_check;
alter table public.cnc_lists add constraint cnc_lists_kind_check check (kind in ('material', 'thickness', 'problem', 'designer', 'category', 'checkpoint'));

-- files replaced by a newer file: nobody but the admin can download them any more (interlock)
create table if not exists public.cnc_old_files (
  path text primary key, file_name text, upload_id uuid references public.cnc_uploads(id) on delete cascade,
  replaced_by text, why text, by_name text, at timestamptz not null default now());
alter table public.cnc_old_files enable row level security;
drop policy if exists cnc_old_files_read on public.cnc_old_files;
create policy cnc_old_files_read on public.cnc_old_files for select using (public.cnc_can_read());

drop policy if exists cnc_files_read on storage.objects;
create policy cnc_files_read on storage.objects for select using (
  bucket_id = 'cnc-files' and public.cnc_can_read()
  and (public.cnc_role() = 'admin' or not exists (select 1 from public.cnc_old_files o where o.path = storage.objects.name)));

-- lock a path when no plate that is still to be cut uses it
create or replace function internal.cnc_lock_old(p_path text, p_name text, p_upload uuid, p_new text, p_why text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_path is null then return; end if;
  if exists (select 1 from public.cnc_jobs where design_path = p_path and status <> 'Done') then return; end if;
  if exists (select 1 from public.cnc_uploads where file_path = p_path and id <> p_upload) then return; end if;
  insert into public.cnc_old_files (path, file_name, upload_id, replaced_by, why, by_name)
  values (p_path, p_name, p_upload, p_new, p_why, internal.cnc_me()) on conflict (path) do nothing;
end $$;

-- check points of a file (what the operator checks on the cut parts)
create or replace function public.cnc_upload_checks(p_upload uuid, p_checks text[]) returns public.cnc_uploads
language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; c text[];
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  select coalesce(array_agg(distinct x) filter (where x <> ''), '{}') into c from (select trim(unnest(coalesce(p_checks, '{}'))) x) s;
  update public.cnc_uploads set checkpoints = c, updated_at = now() where id = p_upload returning * into u;
  if u.id is null then raise exception 'File not found. Refresh the page.'; end if;
  insert into public.cnc_lists (kind, name, sort, created_by) select 'checkpoint', x, 100, public.my_email() from unnest(c) x on conflict do nothing;
  insert into public.cnc_events (upload_id, job_no, by_email, by_name, action, rev, note)
  values (u.id, u.upload_no, public.my_email(), internal.cnc_me(), 'Check points', u.version, coalesce(nullif(array_to_string(c, ' · '), ''), 'none'));
  return u;
end $$;
revoke all on function public.cnc_upload_checks(uuid, text[]) from public, anon;
grant execute on function public.cnc_upload_checks(uuid, text[]) to authenticated;

-- Rework: plate(s) that were cut go back to the queue with a new file; programming must be done again for the new file
create or replace function public.cnc_rework(p_upload uuid, p_jobs uuid[], p_reason text, p_file text, p_path text, p_size bigint default null, p_checks text[] default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; j public.cnc_jobs; me text; olds jsonb := '[]'::jsonb; nos text[] := '{}'; o jsonb;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  me := internal.cnc_me();
  select * into u from public.cnc_uploads where id = p_upload for update;
  if u.id is null then raise exception 'File not found. Refresh the page.'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Write the reason for the rework.'; end if;
  if coalesce(trim(p_file), '') = '' or coalesce(p_path, '') = '' then raise exception 'Upload the new file for the rework.'; end if;
  if coalesce(array_length(p_jobs, 1), 0) = 0 then raise exception 'Tick the plate(s) that need rework.'; end if;
  if exists (select 1 from unnest(p_jobs) x where not exists (select 1 from public.cnc_jobs where id = x and upload_id = u.id)) then raise exception 'A ticked plate is not in %. Refresh the page.', u.upload_no; end if;
  select * into j from public.cnc_jobs where id = any (p_jobs) and status <> 'Done' limit 1;
  if j.id is not null then raise exception 'Plate % (%) is not cut yet – rework is only for cut plates.', j.job_no, j.part_name; end if;
  for j in select * from public.cnc_jobs where id = any (p_jobs) order by job_no for update loop
    olds := olds || jsonb_build_object('p', j.design_path, 'n', j.design_file);
    update public.cnc_jobs set status = 'Waiting', recuts = recuts + 1, started_at = null, started_by = null, done_at = null, done_by = null, qty_done = null,
      rework_from = j.design_file, design_file = trim(p_file), design_path = p_path, rev = rev + 1,
      rework_reason = trim(p_reason), rework_at = now(), rework_by = me, updated_at = now()
     where id = j.id returning * into j;
    perform internal.cnc_log(j, 'Rework', j.design_file, null, null, null, trim(p_reason));
    nos := nos || (j.job_no || ' ' || j.part_name);
  end loop;
  -- new file → the program must be made again before cutting (interlock)
  update public.cnc_uploads set programmed_at = null, programmed_by = null, updated_at = now() where id = u.id returning * into u;
  insert into public.cnc_events (upload_id, job_no, by_email, by_name, action, rev, file, note, problem)
  values (u.id, u.upload_no, public.my_email(), me, 'Rework', u.version, trim(p_file), array_to_string(nos, ', ') || ' · ' || trim(p_reason), trim(p_reason));
  for o in select distinct x from jsonb_array_elements(olds) x loop
    perform internal.cnc_lock_old(o->>'p', o->>'n', u.id, trim(p_file), 'Rework: ' || trim(p_reason));
  end loop;
  perform internal.cnc_lock_old(u.file_path, u.file_name, u.id, trim(p_file), 'Rework: ' || trim(p_reason));
  if p_checks is not null then perform public.cnc_upload_checks(u.id, p_checks); end if;
  return jsonb_build_object('upload_no', u.upload_no, 'plates', to_jsonb(nos));
end $$;
revoke all on function public.cnc_rework(uuid, uuid[], text, text, text, bigint, text[]) from public, anon;
grant execute on function public.cnc_rework(uuid, uuid[], text, text, text, bigint, text[]) to authenticated;

-- a corrected file (new version) also locks the file it replaces
create or replace function public.cnc_upload_file(p_upload uuid, p_file text, p_path text, p_size bigint default null, p_note text default null)
returns public.cnc_uploads language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; j public.cnc_jobs; oldp text; oldn text;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  select * into u from public.cnc_uploads where id = p_upload for update;
  if u.id is null then raise exception 'File not found. Refresh the page.'; end if;
  oldp := u.file_path; oldn := u.file_name;
  if coalesce(trim(p_file), '') = '' or coalesce(p_path, '') = '' then raise exception 'Choose the new file.'; end if;
  update public.cnc_uploads set file_name = trim(p_file), file_path = p_path, file_size = p_size, version = version + 1, updated_at = now() where id = u.id returning * into u;
  insert into public.cnc_events (upload_id, job_no, by_email, by_name, action, rev, file, note)
  values (u.id, u.upload_no, public.my_email(), internal.cnc_me(), 'New file version', u.version, u.file_name, nullif(trim(coalesce(p_note, '')), ''));
  for j in update public.cnc_jobs set design_file = u.file_name, design_path = u.file_path, rev = u.version, updated_at = now()
           where upload_id = u.id and status <> 'Done' and (oldp is null or design_path is null or design_path = oldp) returning * loop
    perform internal.cnc_log(j, 'New file version', u.file_name, null, null, null, p_note);
  end loop;
  perform internal.cnc_lock_old(oldp, oldn, u.id, u.file_name, 'New version v' || u.version || coalesce(': ' || nullif(trim(p_note), ''), ''));
  return u;
end $$;
