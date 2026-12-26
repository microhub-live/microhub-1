-- CNC R1.11: designers / programmer / admin can add a project code from the CNC upload screen
-- (goes into pm_projects, so the Project Management tool sees the same project later)
create or replace function public.cnc_project_add(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare code text := upper(trim(coalesce(p->>'project_code', ''))); t text := trim(coalesce(p->>'title', '')); pr public.pm_projects;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  if t = '' then raise exception 'Enter the project name.'; end if;
  if code <> '' and code !~ '^[A-Z0-9][A-Z0-9/_-]{1,19}$' then raise exception 'Project code: 2–20 letters / numbers (e.g. MH0123), or leave it empty for the next number.'; end if;
  if code = 'STOCK' then raise exception 'STOCK is used for standard parts – choose another code.'; end if;
  if code <> '' and exists (select 1 from public.pm_projects where project_code = code) then raise exception 'Project % already exists – search for it in the list.', code; end if;
  insert into public.pm_projects (project_code, title, customer, target_date, priority, notes, created_by)
  values (code, t, trim(coalesce(p->>'customer', '')), nullif(p->>'target_date', '')::date,
    case when p->>'priority' in ('Normal', 'High', 'Urgent') then p->>'priority' else 'Normal' end,
    'Added from CNC Cutting Queue by ' || internal.cnc_me(), public.my_email())
  returning * into pr;
  return jsonb_build_object('id', pr.id, 'project_code', pr.project_code, 'title', pr.title, 'customer', pr.customer, 'target_date', pr.target_date, 'priority', pr.priority, 'status', pr.status);
end $$;
revoke all on function public.cnc_project_add(jsonb) from public, anon;
grant execute on function public.cnc_project_add(jsonb) to authenticated;
