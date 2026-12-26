-- CNC R1.15: no customer details in CNC; "Cutting code" (CUT-0001 …) for urgent cutting without a project code
create or replace function public.cnc_projects()
 returns table(id uuid, project_code text, title text, customer text, engineer text, target_date date, priority text, status text)
 language sql stable security definer set search_path = public as $$
  select p.id, p.project_code, p.title, null::text, null::text, p.target_date, p.priority, p.status from public.pm_projects p
  where public.cnc_can_read() and coalesce(p.status, '') not in ('Dispatched', 'Cancelled') order by p.project_code $$;

create or replace function public.cnc_project_add(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare code text := upper(trim(coalesce(p->>'project_code', ''))); t text := trim(coalesce(p->>'title', '')); pr public.pm_projects; n int; cut boolean := coalesce(p->>'kind', '') = 'cutting';
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  if t = '' then raise exception 'Enter the name (what is it for).'; end if;
  if cut then
    perform pg_advisory_xact_lock(hashtext('cnc_cutting_code'));
    select coalesce(max(nullif(substring(project_code from '^CUT-([0-9]+)$'), '')::int), 0) + 1 into n from public.pm_projects where project_code ~ '^CUT-[0-9]+$';
    code := 'CUT-' || lpad(n::text, 4, '0');
  else
    if code = '' then raise exception 'Write the project code (e.g. MH0123) – or choose “Cutting code” if there is no project code yet.'; end if;
    if code !~ '^[A-Z0-9][A-Z0-9/_-]{1,19}$' then raise exception 'Project code: 2–20 letters / numbers (e.g. MH0123).'; end if;
    if code = 'STOCK' or code ~ '^CUT-' then raise exception 'STOCK and CUT-… are used by the CNC – write another code.'; end if;
    if exists (select 1 from public.pm_projects where project_code = code) then raise exception 'Project % already exists – search for it in the list.', code; end if;
  end if;
  insert into public.pm_projects (project_code, title, target_date, status, notes, created_by)
  values (code, t, nullif(p->>'target_date', '')::date, case when cut then 'CNC cutting' else 'PO received' end,
    case when cut then 'Cutting code from CNC (no project code yet) by ' else 'Added from CNC Cutting Queue by ' end || internal.cnc_me(), public.my_email())
  returning * into pr;
  return jsonb_build_object('id', pr.id, 'project_code', pr.project_code, 'title', pr.title, 'target_date', pr.target_date, 'priority', pr.priority, 'status', pr.status);
end $$;
