-- CNC R1.8: check points per plate (each plate can have its own); empty array = "no check points" chosen on purpose, null = not set
alter table public.cnc_jobs add column if not exists checkpoints text[];
update public.cnc_jobs j set checkpoints = u.checkpoints from public.cnc_uploads u
 where j.upload_id = u.id and j.checkpoints is null and coalesce(array_length(u.checkpoints, 1), 0) > 0;

create or replace function public.cnc_job_checks(p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare it jsonb; c text[]; j public.cnc_jobs; n int := 0;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Nothing to save.'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it->'checks') <> 'array' then raise exception 'Write the check points of every plate, or tick “No check points”.'; end if;
    select coalesce(array_agg(x order by o), '{}') into c from (select distinct on (lower(trim(v))) trim(v) x, o from jsonb_array_elements_text(it->'checks') with ordinality t(v, o) where trim(v) <> '' order by lower(trim(v)), o) s;
    j := null;
    update public.cnc_jobs set checkpoints = c, updated_at = now()
     where (id::text = it->>'id' or (coalesce(it->>'id', '') = '' and job_no = it->>'job_no')) returning * into j;
    if j.id is null then raise exception 'Plate % not found. Refresh the page.', coalesce(it->>'job_no', it->>'id'); end if;
    insert into public.cnc_lists (kind, name, sort, created_by) select 'checkpoint', x, 100, public.my_email() from unnest(c) x on conflict do nothing;
    perform internal.cnc_log(j, 'Check points', j.design_file, null, null, null, coalesce(nullif(array_to_string(c, ' · '), ''), 'no check points'));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.cnc_job_checks(jsonb) from public, anon;
grant execute on function public.cnc_job_checks(jsonb) to authenticated;
