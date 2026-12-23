-- CNC R3.0 – one cutting queue. No machines to choose (both machines are the same: whatever is free takes the next strip).
-- One strip = one uploaded file of a project with its plates. The order (seq) is set by dragging the strips up / down.
-- Start / Done / Back are done for the whole strip.

alter table public.cnc_uploads add column if not exists seq numeric;

-- plates added earlier without a file get a strip of their own (file can be uploaded later)
do $$ declare c text; n int; u uuid; begin
  for c in select distinct project_code from public.cnc_jobs where upload_id is null and not is_standard loop
    select count(*) + 1 into n from public.cnc_uploads where project_code = c;
    insert into public.cnc_uploads (upload_no, project_id, project_code, project_title, priority, need_by, uploaded_by, uploaded_email, created_at)
    select c || '-F' || n, project_id, project_code, project_title, priority, need_by, designer, created_by, created_at
    from public.cnc_jobs where project_code = c and upload_id is null order by created_at limit 1
    returning id into u;
    update public.cnc_jobs set upload_id = u where project_code = c and upload_id is null and not is_standard;
  end loop; end $$;

update public.cnc_uploads x set seq = s.rn from (select id, row_number() over (order by created_at) rn from public.cnc_uploads) s where x.id = s.id and x.seq is null;

create or replace function internal.cnc_upload_seq() returns trigger language plpgsql as $$
begin
  if new.seq is null then select coalesce(max(seq), 0) + 1 into new.seq from public.cnc_uploads; end if;
  return new;
end $$;
drop trigger if exists cnc_upload_seq on public.cnc_uploads;
create trigger cnc_upload_seq before insert on public.cnc_uploads for each row execute function internal.cnc_upload_seq();

-- new order of the strips (ids from top to bottom)
create or replace function public.cnc_queue_order(p_ids uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare i int;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  for i in 1 .. coalesce(array_length(p_ids, 1), 0) loop
    update public.cnc_uploads set seq = i, updated_at = now() where id = p_ids[i] and seq is distinct from i;
  end loop;
  insert into public.cnc_events (by_email, by_name, action, note) values (public.my_email(), internal.cnc_me(), 'Queue order changed', array_length(p_ids, 1) || ' files');
  return coalesce(array_length(p_ids, 1), 0);
end $$;

-- start / done / back to queue for all plates of one strip (no machine needed)
create or replace function public.cnc_upload_status(p_upload uuid, p_status text, p_note text default null) returns int language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; me text; n int := 0; j public.cnc_jobs; mins numeric;
begin
  perform internal.cnc_need(array['admin','operator','programmer']);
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

revoke all on function public.cnc_queue_order(uuid[]), public.cnc_upload_status(uuid, text, text) from public, anon;
grant execute on function public.cnc_queue_order(uuid[]), public.cnc_upload_status(uuid, text, text) to authenticated;

update public.modules set description = 'One cutting queue: designers upload the file with its plates and set the order; programmer and operator cut from the top',
  tabs = '[{"key":"queue","label":"Cutting Queue"},{"key":"upload","label":"Upload File"}]'::jsonb
where slug = 'cnc';
