-- PMS R2.0: stage templates, project stages, owner, committed days, hold reason, simple daily input, values for admin only
-- helpers
create or replace function public.pm_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_portal_admin(), false) or public.mod_role('projects') = 'admin' $$;
create or replace function public.pm_can_read() returns boolean language sql stable security definer set search_path = public as $$
  select public.has_any_tab('projects', '{dash,projects,board,updates,team,reports,settings}') $$;

-- templates
create table if not exists public.pm_templates (
  id uuid primary key default gen_random_uuid(), name text not null, is_default boolean not null default false,
  active boolean not null default true, sort int not null default 100, created_at timestamptz not null default now());
create unique index if not exists pm_templates_name on public.pm_templates (lower(trim(name)));
create table if not exists public.pm_template_stages (
  id uuid primary key default gen_random_uuid(), template_id uuid not null references public.pm_templates(id) on delete cascade,
  seq int not null, name text not null, days numeric not null default 1 check (days >= 0), hours numeric);
create index if not exists pm_template_stages_t on public.pm_template_stages (template_id, seq);

-- stages of a project
create table if not exists public.pm_stages (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.pm_projects(id) on delete cascade,
  seq int not null, name text not null, days numeric not null default 1, plan_start date, plan_end date,
  owners text[] not null default '{}', status text not null default 'Pending' check (status in ('Pending', 'Working', 'Done', 'Stuck', 'Skipped')),
  started_at timestamptz, done_at timestamptz, done_by text, stuck_reason text, stuck_since timestamptz, note text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists pm_stages_p on public.pm_stages (project_id, seq);

-- project: owner = engineer (name), state, hold, committed days, template
alter table public.pm_projects add column if not exists state text not null default 'Active';
alter table public.pm_projects drop constraint if exists pm_projects_state_check;
alter table public.pm_projects add constraint pm_projects_state_check check (state in ('Active', 'On hold', 'Completed', 'Cancelled'));
alter table public.pm_projects add column if not exists hold_reason text;
alter table public.pm_projects add column if not exists hold_since timestamptz;
alter table public.pm_projects add column if not exists committed_days int;
alter table public.pm_projects add column if not exists template_id uuid references public.pm_templates(id) on delete set null;
alter table public.pm_projects add column if not exists completed_at timestamptz;

-- daily input rows
alter table public.pm_updates add column if not exists stage_id uuid references public.pm_stages(id) on delete set null;
alter table public.pm_updates add column if not exists person_email text;
alter table public.pm_updates add column if not exists kind text not null default 'work';

-- order value: only the admin can read it (moved out of pm_projects)
create table if not exists public.pm_money (project_id uuid primary key references public.pm_projects(id) on delete cascade,
  po_value numeric not null default 0, po_currency text not null default 'INR', updated_at timestamptz not null default now());
insert into public.pm_money (project_id, po_value, po_currency) select id, coalesce(po_value, 0), coalesce(po_currency, 'INR') from public.pm_projects
  on conflict (project_id) do update set po_value = excluded.po_value, po_currency = excluded.po_currency;
update public.pm_projects set po_value = 0 where coalesce(po_value, 0) <> 0;
create or replace function internal.pm_money_move() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.po_value, 0) <> 0 then
    insert into public.pm_money (project_id, po_value, po_currency) values (new.id, new.po_value, coalesce(new.po_currency, 'INR'))
      on conflict (project_id) do update set po_value = excluded.po_value, po_currency = excluded.po_currency, updated_at = now();
    update public.pm_projects set po_value = 0 where id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists pm_money_move on public.pm_projects;
create trigger pm_money_move after insert or update of po_value on public.pm_projects for each row when (coalesce(new.po_value, 0) <> 0) execute function internal.pm_money_move();

alter table public.pm_templates enable row level security;
alter table public.pm_template_stages enable row level security;
alter table public.pm_stages enable row level security;
alter table public.pm_money enable row level security;
drop policy if exists pm_templates_read on public.pm_templates; create policy pm_templates_read on public.pm_templates for select using (public.pm_can_read());
drop policy if exists pm_tstages_read on public.pm_template_stages; create policy pm_tstages_read on public.pm_template_stages for select using (public.pm_can_read());
drop policy if exists pm_stages_read on public.pm_stages; create policy pm_stages_read on public.pm_stages for select using (public.pm_can_read());
drop policy if exists pm_money_read on public.pm_money; create policy pm_money_read on public.pm_money for select using (public.pm_is_admin());

-- default templates
insert into public.pm_templates (name, is_default, sort) values ('Standard fixture', true, 10), ('Simple fixture', false, 20) on conflict do nothing;
insert into public.pm_template_stages (template_id, seq, name, days)
select t.id, s.seq, s.name, s.days from public.pm_templates t,
  (values (1, 'On-table trial', 2), (2, 'Customer approval', 2), (3, 'Design', 4), (4, 'Design approval', 2), (5, 'Procurement', 5),
          (6, 'Critical procurement', 7), (7, 'Machining', 4), (8, 'Assembly', 3), (9, 'Wiring', 2), (10, 'Testing', 2), (11, 'Customer trial', 2), (12, 'Dispatch', 1)) s(seq, name, days)
 where t.name = 'Standard fixture' and not exists (select 1 from public.pm_template_stages x where x.template_id = t.id);
insert into public.pm_template_stages (template_id, seq, name, days)
select t.id, s.seq, s.name, s.days from public.pm_templates t,
  (values (1, 'Design', 3), (2, 'Design approval', 1), (3, 'Machining', 3), (4, 'Assembly', 2), (5, 'Testing', 1), (6, 'Dispatch', 1)) s(seq, name, days)
 where t.name = 'Simple fixture' and not exists (select 1 from public.pm_template_stages x where x.template_id = t.id);
do $$ declare c text; begin for c in select conname from pg_constraint where conrelid = 'public.pm_lists'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%' loop execute 'alter table public.pm_lists drop constraint ' || quote_ident(c); end loop; end $$;
alter table public.pm_lists add constraint pm_lists_kind_check check (kind in ('status', 'work', 'role', 'hold', 'stuck'));
insert into public.pm_lists (kind, name, sort) select 'hold', x, 10 from unnest(array['Waiting for customer input', 'Customer approval pending', 'Payment pending', 'Material not available', 'Customer asked to hold']) x
  where not exists (select 1 from public.pm_lists where kind = 'hold');
insert into public.pm_lists (kind, name, sort) select 'stuck', x, 10 from unnest(array['Waiting for customer', 'Waiting for material', 'Waiting for machining', 'Design change', 'Rework', 'Person not available', 'Technical problem']) x
  where not exists (select 1 from public.pm_lists where kind = 'stuck');

-- working days (Mon–Sat) after a date
create or replace function internal.pm_add_wd(d date, n numeric) returns date language plpgsql immutable as $$
declare r date := d; k int := ceil(greatest(coalesce(n, 0), 0));
begin
  while k > 0 loop r := r + 1; if extract(isodow from r) <> 7 then k := k - 1; end if; end loop;
  return r;
end $$;

-- refresh the project's status (current stage) and progress from its stages
create or replace function internal.pm_refresh(p_project uuid) returns void language plpgsql security definer set search_path = public as $$
declare pr public.pm_projects; tot int; dn int; cur text;
begin
  select * into pr from public.pm_projects where id = p_project;
  if pr.id is null then return; end if;
  select count(*) filter (where status <> 'Skipped'), count(*) filter (where status = 'Done') into tot, dn from public.pm_stages where project_id = p_project;
  select name into cur from public.pm_stages where project_id = p_project and status in ('Working', 'Stuck', 'Pending') order by case when status in ('Working', 'Stuck') then 0 else 1 end, seq limit 1;
  update public.pm_projects set progress = case when tot > 0 then round(dn * 100.0 / tot) else progress end,
    status = case pr.state when 'Completed' then 'Dispatched' when 'Cancelled' then 'Cancelled' when 'On hold' then 'On hold' else coalesce(cur, case when tot > 0 and dn = tot then 'Ready for dispatch' else status end) end,
    updated_at = now()
   where id = p_project;
end $$;

-- make the stages of a project from a template; dates from start, scaled to the committed days
create or replace function internal.pm_apply_template(p_project uuid, p_template uuid, p_days int) returns void language plpgsql security definer set search_path = public as $$
declare pr public.pm_projects; t record; tot numeric; f numeric := 1; d0 date; d date; e date; cum numeric := 0;
begin
  select * into pr from public.pm_projects where id = p_project;
  delete from public.pm_stages where project_id = p_project and status = 'Pending';
  select coalesce(sum(days), 0) into tot from public.pm_template_stages where template_id = p_template;
  if p_days is not null and p_days > 0 and tot > 0 then f := p_days::numeric / tot; end if;
  d0 := coalesce(pr.po_date, pr.start_date, current_date); d := d0;
  for t in select * from public.pm_template_stages where template_id = p_template order by seq loop
    cum := cum + t.days;
    -- with a commitment the plan fits exactly into the committed days; without, template days are working days (Mon–Sat)
    e := case when p_days is not null and p_days > 0 and tot > 0 then d0 + ceil(cum * p_days / tot)::int else internal.pm_add_wd(d0, cum) end;
    insert into public.pm_stages (project_id, seq, name, days, plan_start, plan_end, owners)
    values (p_project, t.seq, t.name, round(t.days * f, 1), d, e, case when coalesce(pr.engineer, '') <> '' then array[pr.engineer] else '{}' end);
    d := e;
  end loop;
  update public.pm_projects set template_id = p_template, committed_days = coalesce(p_days, committed_days) where id = p_project;
  perform internal.pm_refresh(p_project);
end $$;

-- new project from CRM (or anywhere) gets the default template (not CNC cutting codes)
create or replace function internal.pm_project_stages() returns trigger language plpgsql security definer set search_path = public as $$
declare t uuid; d int;
begin
  if new.project_code ~ '^CUT-' or coalesce(new.status, '') = 'CNC cutting' then return null; end if;
  if exists (select 1 from public.pm_stages where project_id = new.id) then return null; end if;
  t := coalesce(new.template_id, (select id from public.pm_templates where is_default and active order by sort limit 1));
  if t is null then return null; end if;
  d := coalesce(new.committed_days, case when new.target_date is not null then greatest(new.target_date - coalesce(new.po_date, new.start_date, current_date), 1) end);
  perform internal.pm_apply_template(new.id, t, d);
  return null;
end $$;
drop trigger if exists pm_project_stages on public.pm_projects;
create trigger pm_project_stages after insert on public.pm_projects for each row execute function internal.pm_project_stages();

-- people who can be owners (names of users with Project Management access)
create or replace function public.pm_people() returns table(name text, email text) language sql stable security definer set search_path = public as $$
  select distinct coalesce(nullif(trim(a.name), ''), a.email), lower(a.email) from public.app_users a
   where public.pm_can_read() and coalesce(a.active, true)
     and (a.is_admin or exists (select 1 from public.user_modules m where lower(m.email) = lower(a.email) and m.module = 'projects'))
  order by 1 $$;

create or replace function internal.pm_me() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(trim(name), '') from public.app_users where lower(email) = lower(public.my_email())), public.my_email()) $$;

-- create / edit a project (management)
create or replace function public.pm_project_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare pr public.pm_projects; c public.customers; tid uuid; days int; isnew boolean := nullif(p->>'id', '') is null; tgt date; pod date;
begin
  if not public.can_write('projects', '{projects}') then raise exception 'You do not have the right to add or change projects.'; end if;
  if coalesce(trim(p->>'title'), '') = '' then raise exception 'Enter the project name.'; end if;
  if coalesce(trim(p->>'engineer'), '') = '' then raise exception 'Choose the project owner.'; end if;
  if nullif(p->>'customer_id', '') is not null then select * into c from public.customers where id = (p->>'customer_id')::uuid; end if;
  days := nullif(p->>'committed_days', '')::int; pod := coalesce(nullif(p->>'po_date', '')::date, current_date);
  tgt := coalesce(nullif(p->>'target_date', '')::date, case when days > 0 then pod + days end);
  tid := nullif(p->>'template_id', '')::uuid;
  if isnew then
    insert into public.pm_projects (title, customer_id, customer, po_number, po_date, engineer, team, priority, start_date, target_date, committed_days, template_id, notes, model, fixture_type, created_by)
    values (trim(p->>'title'), c.id, coalesce(c.prefix, nullif(trim(p->>'customer'), ''), ''), coalesce(trim(p->>'po_number'), ''), pod, trim(p->>'engineer'), array[trim(p->>'engineer')],
      case when p->>'priority' in ('Normal', 'High', 'Urgent') then p->>'priority' else 'Normal' end, pod, tgt, days,
      coalesce(tid, (select id from public.pm_templates where is_default and active order by sort limit 1)), coalesce(trim(p->>'notes'), ''), coalesce(trim(p->>'model'), ''), coalesce(trim(p->>'fixture_type'), ''), public.my_email())
    returning * into pr;
  else
    update public.pm_projects set title = trim(p->>'title'), customer_id = coalesce(c.id, customer_id), customer = coalesce(c.prefix, customer),
      po_number = coalesce(trim(p->>'po_number'), po_number), po_date = pod, engineer = trim(p->>'engineer'),
      team = case when trim(p->>'engineer') = any (team) then team else array_append(team, trim(p->>'engineer')) end,
      priority = case when p->>'priority' in ('Normal', 'High', 'Urgent') then p->>'priority' else priority end,
      target_date = tgt, committed_days = days, notes = coalesce(trim(p->>'notes'), notes), model = coalesce(trim(p->>'model'), model), fixture_type = coalesce(trim(p->>'fixture_type'), fixture_type), updated_at = now()
     where id = (p->>'id')::uuid returning * into pr;
    if pr.id is null then raise exception 'Project not found.'; end if;
    if tid is not null and tid is distinct from pr.template_id then perform internal.pm_apply_template(pr.id, tid, days); end if;
  end if;
  if public.pm_is_admin() and p ? 'po_value' then
    insert into public.pm_money (project_id, po_value, po_currency) values (pr.id, coalesce(nullif(p->>'po_value', '')::numeric, 0), coalesce(nullif(p->>'po_currency', ''), 'INR'))
      on conflict (project_id) do update set po_value = excluded.po_value, po_currency = excluded.po_currency, updated_at = now();
  end if;
  insert into public.pm_updates (project_id, person, person_email, work_type, hours, note, kind, u_date)
  values (pr.id, internal.pm_me(), public.my_email(), 'Other', 0, case when isnew then 'Project created' else 'Project details changed' end, 'event', current_date);
  return jsonb_build_object('id', pr.id, 'project_code', pr.project_code);
end $$;

-- hold / resume / complete / cancel (management)
create or replace function public.pm_project_state(p_project uuid, p_state text, p_reason text default null) returns void language plpgsql security definer set search_path = public as $$
declare pr public.pm_projects;
begin
  if not public.can_write('projects', '{projects,board}') then raise exception 'You do not have the right to change the project state.'; end if;
  if p_state not in ('Active', 'On hold', 'Completed', 'Cancelled') then raise exception 'Unknown state.'; end if;
  if p_state = 'On hold' and coalesce(trim(p_reason), '') = '' then raise exception 'Write why the project is on hold.'; end if;
  update public.pm_projects set state = p_state, hold_reason = case when p_state = 'On hold' then trim(p_reason) else null end,
    hold_since = case when p_state = 'On hold' then now() else null end,
    completed_at = case when p_state = 'Completed' then now() else null end,
    delivered_date = case when p_state = 'Completed' then coalesce(delivered_date, current_date) else delivered_date end, updated_at = now()
   where id = p_project returning * into pr;
  if pr.id is null then raise exception 'Project not found.'; end if;
  insert into public.pm_updates (project_id, person, person_email, work_type, hours, note, kind, u_date)
  values (pr.id, internal.pm_me(), public.my_email(), 'Other', 0, p_state || coalesce(' – ' || nullif(trim(p_reason), ''), ''), case when p_state = 'On hold' then 'hold' else 'event' end, current_date);
  perform internal.pm_refresh(pr.id);
end $$;

-- a stage: start / done / stuck / unstuck / skip / reopen / owners / plan
create or replace function public.pm_stage_act(p_stage uuid, p_action text, p jsonb default '{}'::jsonb) returns void language plpgsql security definer set search_path = public as $$
declare s public.pm_stages; pr public.pm_projects; me text := internal.pm_me(); mgr boolean;
begin
  select * into s from public.pm_stages where id = p_stage for update;
  if s.id is null then raise exception 'Stage not found. Refresh the page.'; end if;
  select * into pr from public.pm_projects where id = s.project_id;
  mgr := public.can_write('projects', '{projects}');
  if not (mgr or (public.can_write('projects', '{updates,board}') and (me = any (s.owners) or me = pr.engineer))) then
    raise exception 'Only the stage owner(s), the project owner or management can change this stage.';
  end if;
  if pr.state <> 'Active' and p_action in ('start', 'done', 'stuck') then raise exception 'Project % is %. Resume it first.', pr.project_code, lower(pr.state); end if;
  if p_action = 'start' then
    update public.pm_stages set status = 'Working', started_at = coalesce(started_at, now()), stuck_reason = null, stuck_since = null, updated_at = now() where id = s.id;
  elsif p_action = 'done' then
    update public.pm_stages set status = 'Done', started_at = coalesce(started_at, now()), done_at = now(), done_by = me, stuck_reason = null, stuck_since = null, updated_at = now() where id = s.id;
  elsif p_action = 'stuck' then
    if coalesce(trim(p->>'reason'), '') = '' then raise exception 'Write why it is stuck.'; end if;
    update public.pm_stages set status = 'Stuck', started_at = coalesce(started_at, now()), stuck_reason = trim(p->>'reason'), stuck_since = now(), updated_at = now() where id = s.id;
    insert into public.pm_updates (project_id, stage_id, person, person_email, work_type, hours, note, kind, u_date) values (pr.id, s.id, me, public.my_email(), s.name, 0, trim(p->>'reason'), 'stuck', current_date);
  elsif p_action = 'unstuck' then
    update public.pm_stages set status = 'Working', stuck_reason = null, stuck_since = null, updated_at = now() where id = s.id;
  elsif p_action = 'skip' then
    if not mgr then raise exception 'Only management can skip a stage.'; end if;
    update public.pm_stages set status = 'Skipped', updated_at = now() where id = s.id;
  elsif p_action = 'reopen' then
    if not mgr then raise exception 'Only management can reopen a stage.'; end if;
    update public.pm_stages set status = 'Pending', done_at = null, done_by = null, updated_at = now() where id = s.id;
  elsif p_action = 'owners' then
    if not mgr and me <> pr.engineer then raise exception 'Only the project owner or management can change who works on a stage.'; end if;
    update public.pm_stages set owners = coalesce((select array_agg(distinct trim(x)) from jsonb_array_elements_text(p->'owners') x where trim(x) <> ''), '{}'), updated_at = now() where id = s.id;
  elsif p_action = 'plan' then
    if not mgr and me <> pr.engineer then raise exception 'Only the project owner or management can change the plan.'; end if;
    update public.pm_stages set plan_end = coalesce(nullif(p->>'plan_end', '')::date, plan_end), plan_start = coalesce(nullif(p->>'plan_start', '')::date, plan_start), updated_at = now() where id = s.id;
  else
    raise exception 'Unknown action.';
  end if;
  if p_action in ('start', 'done', 'unstuck', 'skip', 'reopen') then
    insert into public.pm_updates (project_id, stage_id, person, person_email, work_type, hours, note, kind, u_date)
    values (pr.id, s.id, me, public.my_email(), s.name, 0, s.name || ': ' || case p_action when 'start' then 'started' when 'done' then 'done ✔' when 'unstuck' then 'moving again' when 'skip' then 'skipped' else 'reopened' end, 'event', current_date);
  end if;
  perform internal.pm_refresh(pr.id);
end $$;

-- daily input: hours on a stage, what was done, optional done / stuck
create or replace function public.pm_log(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare s public.pm_stages; pr public.pm_projects; me text := internal.pm_me(); h numeric := coalesce(nullif(p->>'hours', '')::numeric, 0); d date := coalesce(nullif(p->>'u_date', '')::date, current_date);
begin
  if not public.can_write('projects', '{updates,projects,board}') then raise exception 'You do not have the right to add work.'; end if;
  select * into s from public.pm_stages where id = nullif(p->>'stage_id', '')::uuid;
  if s.id is null then raise exception 'Choose the project and the stage.'; end if;
  select * into pr from public.pm_projects where id = s.project_id;
  if h < 0 or h > 16 then raise exception 'Hours must be between 0 and 16.'; end if;
  if h = 0 and not coalesce((p->>'done')::boolean, false) and coalesce(trim(p->>'stuck'), '') = '' then raise exception 'Write the hours you worked.'; end if;
  if coalesce(trim(p->>'note'), '') = '' then raise exception 'Write in one line what you did.'; end if;
  if d > current_date then raise exception 'The date cannot be in the future.'; end if;
  insert into public.pm_updates (project_id, stage_id, person, person_email, work_type, hours, note, kind, u_date)
  values (pr.id, s.id, me, public.my_email(), s.name, h, trim(p->>'note'), 'work', d);
  if s.status = 'Pending' then update public.pm_stages set status = 'Working', started_at = now(), updated_at = now() where id = s.id; end if;
  if not (me = any (s.owners)) then update public.pm_stages set owners = array_append(owners, me) where id = s.id; end if;
  if coalesce(trim(p->>'stuck'), '') <> '' then perform public.pm_stage_act(s.id, 'stuck', jsonb_build_object('reason', p->>'stuck'));
  elsif coalesce((p->>'done')::boolean, false) then perform public.pm_stage_act(s.id, 'done', '{}'::jsonb);
  else perform internal.pm_refresh(pr.id); end if;
end $$;

-- templates (management)
create or replace function public.pm_template_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid := nullif(p->>'id', '')::uuid; st jsonb; n int := 0;
begin
  if not (public.pm_is_admin() or public.can_write('projects', '{settings}')) then raise exception 'Only management can change templates.'; end if;
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Enter the template name.'; end if;
  if jsonb_typeof(p->'stages') <> 'array' or jsonb_array_length(p->'stages') = 0 then raise exception 'Add at least one stage.'; end if;
  if tid is null then insert into public.pm_templates (name) values (trim(p->>'name')) returning id into tid;
  else update public.pm_templates set name = trim(p->>'name'), active = coalesce((p->>'active')::boolean, true) where id = tid; end if;
  if coalesce((p->>'is_default')::boolean, false) then update public.pm_templates set is_default = (id = tid); end if;
  delete from public.pm_template_stages where template_id = tid;
  for st in select * from jsonb_array_elements(p->'stages') loop
    continue when coalesce(trim(st->>'name'), '') = '';
    n := n + 1;
    insert into public.pm_template_stages (template_id, seq, name, days, hours) values (tid, n, trim(st->>'name'), greatest(coalesce(nullif(st->>'days', '')::numeric, 1), 0), nullif(st->>'hours', '')::numeric);
  end loop;
  if n = 0 then raise exception 'Add at least one stage.'; end if;
  return tid;
end $$;

-- apply a template to an existing project (keeps stages that already started)
create or replace function public.pm_project_template(p_project uuid, p_template uuid, p_days int default null) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_write('projects', '{projects}') then raise exception 'Only management can change the stages of a project.'; end if;
  perform internal.pm_apply_template(p_project, p_template, p_days);
end $$;

-- money for the admin
create or replace function public.pm_values() returns table(project_id uuid, po_value numeric, po_currency text) language sql stable security definer set search_path = public as $$
  select project_id, po_value, po_currency from public.pm_money where public.pm_is_admin() $$;

do $$ declare f text; begin
  foreach f in array array['pm_people()', 'pm_project_save(jsonb)', 'pm_project_state(uuid,text,text)', 'pm_stage_act(uuid,text,jsonb)', 'pm_log(jsonb)', 'pm_template_save(jsonb)', 'pm_project_template(uuid,uuid,integer)', 'pm_values()', 'pm_is_admin()', 'pm_can_read()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

-- existing projects: stages from the default template; stages before the current status are done
do $$ declare pr record; t uuid; k int;
begin
  select id into t from public.pm_templates where is_default order by sort limit 1;
  for pr in select * from public.pm_projects where project_code !~ '^CUT-' and coalesce(status, '') <> 'CNC cutting' and not exists (select 1 from public.pm_stages s where s.project_id = pm_projects.id) loop
    perform internal.pm_apply_template(pr.id, t, case when pr.target_date is not null then greatest(pr.target_date - coalesce(pr.po_date, pr.start_date, current_date), 1) end);
    select seq into k from public.pm_stages where project_id = pr.id and lower(name) = lower(pr.status);
    if k is not null then
      update public.pm_stages set status = 'Done', started_at = now(), done_at = now(), done_by = 'start of PMS' where project_id = pr.id and seq < k;
      update public.pm_stages set status = 'Working', started_at = now() where project_id = pr.id and seq = k;
    end if;
    update public.pm_projects set state = case pr.status when 'Dispatched' then 'Completed' when 'Cancelled' then 'Cancelled' when 'On hold' then 'On hold' else 'Active' end where id = pr.id;
    perform internal.pm_refresh(pr.id);
  end loop;
end $$;

-- the module tabs get the new names (same keys, so the access settings stay)
update public.modules set tabs = '[{"key":"board","label":"Status board"},{"key":"updates","label":"My work"},{"key":"dash","label":"Dashboard"},{"key":"projects","label":"Projects"},{"key":"team","label":"Team"},{"key":"reports","label":"Reports"},{"key":"settings","label":"Templates & settings"}]'::jsonb,
  description = 'Projects from PO to dispatch: stages, owners, deadlines, daily work'
 where slug = 'projects';
