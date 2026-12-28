-- PMS R3.0: stages planned in hours (not days); delay reason per stage; admin can delete a stage everywhere.
-- Applied as migration pms_r3_hours.

alter table public.pm_settings add column if not exists hours_per_day numeric not null default 8;
alter table public.pm_stages add column if not exists plan_hours numeric;
alter table public.pm_stages add column if not exists delay_reason text;
alter table public.pm_stages add column if not exists delay_at timestamptz;

-- working hours in one day, used to turn hours into plan dates
create or replace function internal.pm_hpd() returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(hours_per_day, 0) from public.pm_settings where id = 1), 8) $$;

-- hours from days for what is there today
update public.pm_template_stages set hours = round(coalesce(days, 1) * 8, 2) where hours is null or hours = 0;
update public.pm_stages set plan_hours = round(coalesce(days, 1) * 8, 2) where plan_hours is null;

-- plan from a template: hours of work per stage; dates fitted inside the committed days (weighted by hours)
create or replace function internal.pm_apply_template(p_project uuid, p_template uuid, p_days integer)
returns void language plpgsql security definer set search_path = public as $$
declare pr public.pm_projects; t record; tot numeric; d0 date; d date; e date; cum numeric := 0; hpd numeric := internal.pm_hpd(); h numeric;
begin
  select * into pr from public.pm_projects where id = p_project;
  delete from public.pm_stages where project_id = p_project and status = 'Pending';
  select coalesce(sum(coalesce(nullif(hours, 0), days * 8, 8)), 0) into tot from public.pm_template_stages where template_id = p_template;
  d0 := coalesce(pr.po_date, pr.start_date, current_date); d := d0;
  for t in select * from public.pm_template_stages where template_id = p_template order by seq loop
    h := coalesce(nullif(t.hours, 0), t.days * 8, 8);
    cum := cum + h;
    e := case when p_days is not null and p_days > 0 and tot > 0 then d0 + ceil(cum * p_days / tot)::int else internal.pm_add_wd(d0, ceil(cum / hpd)) end;
    insert into public.pm_stages (project_id, seq, name, days, plan_hours, plan_start, plan_end, owners)
    values (p_project, t.seq, t.name, round(h / hpd, 2), h, d, e, case when coalesce(pr.engineer, '') <> '' then array[pr.engineer] else '{}' end);
    d := e;
  end loop;
  update public.pm_projects set template_id = p_template, committed_days = coalesce(p_days, committed_days) where id = p_project;
  perform internal.pm_refresh(p_project);
end $$;

-- templates keep hours per stage
create or replace function public.pm_template_save(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare tid uuid := nullif(p->>'id', '')::uuid; st jsonb; n int := 0; h numeric;
begin
  if not (public.pm_is_admin() or public.can_write('projects', '{settings}')) then raise exception 'Only management can change templates.'; end if;
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Enter the template name.'; end if;
  if jsonb_typeof(p->'stages') <> 'array' or jsonb_array_length(p->'stages') = 0 then raise exception 'Add at least one stage.'; end if;
  if tid is null then insert into public.pm_templates (name) values (trim(p->>'name')) returning id into tid;
  else update public.pm_templates set name = trim(p->>'name'), active = coalesce((p->>'active')::boolean, true) where id = tid; end if;
  if coalesce((p->>'is_default')::boolean, false) then update public.pm_templates set is_default = (id = tid) where is_default is distinct from (id = tid); end if;
  delete from public.pm_template_stages where template_id = tid;
  for st in select * from jsonb_array_elements(p->'stages') loop
    continue when coalesce(trim(st->>'name'), '') = '';
    n := n + 1;
    h := greatest(coalesce(nullif(st->>'hours', '')::numeric, nullif(st->>'days', '')::numeric * 8, 8), 0);
    insert into public.pm_template_stages (template_id, seq, name, days, hours) values (tid, n, trim(st->>'name'), round(h / internal.pm_hpd(), 2), h);
  end loop;
  if n = 0 then raise exception 'Add at least one stage.'; end if;
  return tid;
end $$;

-- stage actions: plan hours, delay reason
create or replace function public.pm_stage_act(p_stage uuid, p_action text, p jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare s public.pm_stages; pr public.pm_projects; me text := internal.pm_me(); mgr boolean; r text := trim(coalesce(p->>'reason', ''));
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
    update public.pm_stages set status = 'Done', started_at = coalesce(started_at, now()), done_at = now(), done_by = me, stuck_reason = null, stuck_since = null,
      delay_reason = case when r <> '' then r else delay_reason end, delay_at = case when r <> '' then now() else delay_at end, updated_at = now() where id = s.id;
    if r <> '' then
      insert into public.pm_updates (project_id, stage_id, person, person_email, work_type, hours, note, kind, u_date) values (pr.id, s.id, me, public.my_email(), s.name, 0, 'Late: ' || r, 'delay', current_date);
    end if;
  elsif p_action = 'stuck' then
    if r = '' then raise exception 'Write why it is stuck.'; end if;
    update public.pm_stages set status = 'Stuck', started_at = coalesce(started_at, now()), stuck_reason = r, stuck_since = now(), updated_at = now() where id = s.id;
    insert into public.pm_updates (project_id, stage_id, person, person_email, work_type, hours, note, kind, u_date) values (pr.id, s.id, me, public.my_email(), s.name, 0, r, 'stuck', current_date);
  elsif p_action = 'delay' then
    if r = '' then raise exception 'Write why it is late.'; end if;
    update public.pm_stages set delay_reason = r, delay_at = now(), updated_at = now() where id = s.id;
    insert into public.pm_updates (project_id, stage_id, person, person_email, work_type, hours, note, kind, u_date) values (pr.id, s.id, me, public.my_email(), s.name, 0, 'Late: ' || r, 'delay', current_date);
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
    if nullif(p->>'plan_hours', '') is not null and (p->>'plan_hours')::numeric < 0 then raise exception 'Hours cannot be negative.'; end if;
    update public.pm_stages set plan_end = coalesce(nullif(p->>'plan_end', '')::date, plan_end), plan_start = coalesce(nullif(p->>'plan_start', '')::date, plan_start),
      plan_hours = coalesce(nullif(p->>'plan_hours', '')::numeric, plan_hours), updated_at = now() where id = s.id;
  else
    raise exception 'Unknown action.';
  end if;
  if p_action in ('start', 'done', 'unstuck', 'skip', 'reopen') then
    insert into public.pm_updates (project_id, stage_id, person, person_email, work_type, hours, note, kind, u_date)
    values (pr.id, s.id, me, public.my_email(), s.name, 0, s.name || ': ' || case p_action when 'start' then 'started' when 'done' then 'done ✔' when 'unstuck' then 'moving again' when 'skip' then 'skipped' else 'reopened' end, 'event', current_date);
  end if;
  perform internal.pm_refresh(pr.id);
end $$;

-- add stage with hours
do $$ declare d text; begin
  d := pg_get_functiondef('public.pm_stage_edit(uuid,text,jsonb)'::regprocedure);
  if position('insert into public.pm_stages (project_id, seq, name, days, plan_start, plan_end, owners)' in d) = 0 then raise exception 'pm_stage_edit: insert not found'; end if;
  d := replace(d, 'insert into public.pm_stages (project_id, seq, name, days, plan_start, plan_end, owners)
    values (pr.id, n + 1, nm, coalesce(nullif(p->>''days'', '''')::numeric, 1), coalesce(o.plan_end, pr.po_date, current_date),
      coalesce(nullif(p->>''plan_end'', '''')::date, internal.pm_add_wd(coalesce(o.plan_end, pr.po_date, current_date), coalesce(nullif(p->>''days'', '''')::numeric, 1))),',
    'insert into public.pm_stages (project_id, seq, name, days, plan_hours, plan_start, plan_end, owners)
    values (pr.id, n + 1, nm, round(coalesce(nullif(p->>''hours'', '''')::numeric, nullif(p->>''days'', '''')::numeric * 8, 8) / internal.pm_hpd(), 2),
      coalesce(nullif(p->>''hours'', '''')::numeric, nullif(p->>''days'', '''')::numeric * 8, 8), coalesce(o.plan_end, pr.po_date, current_date),
      coalesce(nullif(p->>''plan_end'', '''')::date, internal.pm_add_wd(coalesce(o.plan_end, pr.po_date, current_date), ceil(coalesce(nullif(p->>''hours'', '''')::numeric, nullif(p->>''days'', '''')::numeric * 8, 8) / internal.pm_hpd()))),');
  if position('plan_hours, plan_start' in d) = 0 then raise exception 'pm_stage_edit: replace failed'; end if;
  execute d;
end $$;

-- admin: delete a stage from every project (started or done too) and from the templates
create or replace function public.pm_stage_purge(p_name text, p_template uuid default null, p_templates boolean default true)
returns json language plpgsql security definer set search_path = public as $$
declare nm text := trim(coalesce(p_name, '')); me text := internal.pm_me(); pid uuid; np int := 0; nt int := 0; tid uuid;
begin
  if not public.pm_is_admin() then raise exception 'Only the admin can delete a stage from every project.'; end if;
  if nm = '' then raise exception 'Which stage?'; end if;
  for pid in select distinct s.project_id from public.pm_stages s join public.pm_projects p on p.id = s.project_id
             where lower(s.name) = lower(nm) and (p_template is null or p.template_id = p_template) loop
    delete from public.pm_stages where project_id = pid and lower(name) = lower(nm);
    update public.pm_stages s set seq = r.rn from (select id, row_number() over (order by seq) rn from public.pm_stages where project_id = pid) r where s.id = r.id and s.seq <> r.rn;
    insert into public.pm_updates (project_id, stage_id, person, person_email, work_type, hours, note, kind, u_date)
    values (pid, null, me, public.my_email(), nm, 0, 'Stage deleted by admin (all projects): ' || nm, 'event', current_date);
    perform internal.pm_refresh(pid);
    np := np + 1;
  end loop;
  if p_templates then
    for tid in select distinct template_id from public.pm_template_stages where lower(name) = lower(nm) loop
      delete from public.pm_template_stages where template_id = tid and lower(name) = lower(nm);
      update public.pm_template_stages s set seq = r.rn from (select id, row_number() over (order by seq) rn from public.pm_template_stages where template_id = tid) r where s.id = r.id and s.seq <> r.rn;
      nt := nt + 1;
    end loop;
  end if;
  return json_build_object('projects', np, 'templates', nt);
end $$;
revoke execute on function public.pm_stage_purge(text, uuid, boolean) from public, anon;
grant execute on function public.pm_stage_purge(text, uuid, boolean) to authenticated;

-- Applied as migration pms_admin_null_fix: pm_is_admin() gave NULL (not false) for people without PMS access,
-- and "if not NULL" let them through (pm_stage_purge, pm_template_save).
create or replace function public.pm_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.is_portal_admin(), false) or coalesce(public.mod_role('projects') = 'admin', false) $$;
