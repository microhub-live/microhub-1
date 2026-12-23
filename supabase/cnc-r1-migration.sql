-- CNC Machine Planning R1.0
-- Plates (jobs) per project code -> designer releases the file -> programmer makes the program -> planned on a machine -> operator cuts.
-- Every step is logged in cnc_events (who, when, file, revision, machine) for traceability.
-- All changes to jobs go through the functions below (role checked); tables are read-only to the browser.

insert into public.modules (slug, name, description, path, roles, tabs, color, tag, sort, active) values
 ('cnc', 'CNC Machine Planning', 'Plates to cut per project, machine queue by priority and sheet, operator screen, file traceability', '/cnc/',
  array['admin','designer','programmer','operator','viewer'],
  '[{"key":"dash","label":"Dashboard"},{"key":"plan","label":"Machine Plan"},{"key":"cut","label":"Cut Now (operator)"},{"key":"plates","label":"Plates / Jobs"},{"key":"std","label":"Standard Parts"},{"key":"reports","label":"Reports"},{"key":"settings","label":"Settings"}]'::jsonb,
  'slate', 'CNC', 7, true)
on conflict (slug) do nothing;

create table if not exists public.cnc_settings (
  id int primary key default 1 check (id = 1),
  shift_hours numeric not null default 8 check (shift_hours > 0 and shift_hours <= 24),
  sheet_change_min numeric not null default 15 check (sheet_change_min >= 0),
  lookahead_days int not null default 10 check (lookahead_days between 0 and 60),
  base_min numeric not null default 5 check (base_min >= 0),
  min_per_dm2_mm numeric not null default 0.6 check (min_per_dm2_mm >= 0),
  updated_at timestamptz default now()
);
insert into public.cnc_settings (id) values (1) on conflict do nothing;

create table if not exists public.cnc_machines (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  bed text default '',
  loaded_sheet text default '',
  active boolean not null default true,
  sort int not null default 100,
  created_at timestamptz default now()
);
create unique index if not exists cnc_machines_name on public.cnc_machines (lower(trim(name)));
insert into public.cnc_machines (name, sort) values ('CNC-1', 10), ('CNC-2', 20) on conflict do nothing;

create table if not exists public.cnc_lists (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('material','thickness','problem')),
  name text not null check (length(trim(name)) > 0),
  active boolean not null default true,
  sort int not null default 100,
  created_by text, created_at timestamptz default now()
);
create unique index if not exists cnc_lists_kind_name on public.cnc_lists (kind, lower(trim(name)));
insert into public.cnc_lists (kind, name, sort) select 'material', x, i * 10 from unnest(array['FR4','G10','Bakelite','Acrylic','Polycarbonate','Delrin (POM)','Nylon','PVC','Teflon (PTFE)','Aluminium']) with ordinality t(x, i) on conflict do nothing;
insert into public.cnc_lists (kind, name, sort) select 'thickness', x, i * 10 from unnest(array['1','1.6','2','3','4','5','6','8','10','12','15','20','25']) with ordinality t(x, i) on conflict do nothing;
insert into public.cnc_lists (kind, name, sort) select 'problem', x, i * 10 from unnest(array['Wrong file cut','Drawing / dimension mistake','Program mistake (tool path, offset)','Wrong material or thickness','Size not OK','Tool broken','Machine problem','Plate damaged / scratch']) with ordinality t(x, i) on conflict do nothing;

create table if not exists public.cnc_std (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  material text not null, thickness numeric not null check (thickness > 0),
  size_x numeric, size_y numeric, qty int not null default 1 check (qty > 0),
  est_min numeric, program_file text not null check (length(trim(program_file)) > 0),
  notes text, active boolean not null default true,
  created_by text, created_at timestamptz default now()
);

create sequence if not exists public.cnc_stock_seq;

create table if not exists public.cnc_jobs (
  id uuid primary key default gen_random_uuid(),
  job_no text unique,
  project_id uuid references public.pm_projects(id) on delete set null,
  project_code text not null,
  project_title text,
  is_standard boolean not null default false,
  part_name text not null check (length(trim(part_name)) > 0),
  material text not null check (length(trim(material)) > 0),
  thickness numeric not null check (thickness > 0),
  size_x numeric, size_y numeric,
  qty int not null default 1 check (qty > 0),
  est_min numeric check (est_min is null or est_min >= 0),
  priority text not null default 'Normal' check (priority in ('Normal','High','Urgent')),
  need_by date,
  designer text,
  status text not null default 'Design' check (status in ('Design','Released','Programmed','Cutting','Done','Hold')),
  hold_from text, hold_reason text,
  rev int not null default 0,
  design_file text, design_path text,
  programmer text, program_file text, program_path text, program_rev int,
  machine text, seq numeric, plan_date date,
  started_at timestamptz, started_by text, done_at timestamptz, done_by text,
  actual_min numeric, qty_done int, qty_scrap int not null default 0, recuts int not null default 0,
  notes text,
  created_by text, created_at timestamptz default now(), updated_at timestamptz default now()
);
create index if not exists cnc_jobs_status on public.cnc_jobs (status);
create index if not exists cnc_jobs_project on public.cnc_jobs (project_code);

create table if not exists public.cnc_events (
  id bigserial primary key,
  job_id uuid references public.cnc_jobs(id) on delete cascade,
  job_no text,
  at timestamptz not null default now(),
  by_email text, by_name text,
  action text not null, status text, rev int, file text, machine text,
  problem text, blame text, person text, note text
);
create index if not exists cnc_events_job on public.cnc_events (job_id, at);

-- ---------- access ----------
alter table public.cnc_settings enable row level security;
alter table public.cnc_machines enable row level security;
alter table public.cnc_lists enable row level security;
alter table public.cnc_std enable row level security;
alter table public.cnc_jobs enable row level security;
alter table public.cnc_events enable row level security;

create or replace function public.cnc_role() returns text language sql stable security definer set search_path = public as $$ select public.mod_role('cnc') $$;
create or replace function public.cnc_can_read() returns boolean language sql stable security definer set search_path = public as $$
  select public.has_any_tab('cnc', array['dash','plan','cut','plates','std','reports','settings']) $$;

do $$ declare t text; begin
  foreach t in array array['cnc_settings','cnc_machines','cnc_lists','cnc_std','cnc_jobs','cnc_events'] loop
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select using (public.cnc_can_read())', t || '_read', t);
  end loop; end $$;
drop policy if exists cnc_settings_upd on public.cnc_settings;
create policy cnc_settings_upd on public.cnc_settings for update using (public.cnc_role() = 'admin') with check (public.cnc_role() = 'admin');
drop policy if exists cnc_machines_ins on public.cnc_machines;
create policy cnc_machines_ins on public.cnc_machines for insert with check (public.cnc_role() = 'admin');
drop policy if exists cnc_machines_upd on public.cnc_machines;
create policy cnc_machines_upd on public.cnc_machines for update using (public.cnc_role() = 'admin') with check (public.cnc_role() = 'admin');
drop policy if exists cnc_lists_ins on public.cnc_lists;
create policy cnc_lists_ins on public.cnc_lists for insert with check (public.cnc_role() in ('admin','designer','programmer'));
drop policy if exists cnc_lists_upd on public.cnc_lists;
create policy cnc_lists_upd on public.cnc_lists for update using (public.cnc_role() in ('admin','designer','programmer')) with check (public.cnc_role() in ('admin','designer','programmer'));
drop policy if exists cnc_std_ins on public.cnc_std;
create policy cnc_std_ins on public.cnc_std for insert with check (public.cnc_role() in ('admin','programmer'));
drop policy if exists cnc_std_upd on public.cnc_std;
create policy cnc_std_upd on public.cnc_std for update using (public.cnc_role() in ('admin','programmer')) with check (public.cnc_role() in ('admin','programmer'));

-- design / program files (optional upload; the file name + revision is always recorded)
insert into storage.buckets (id, name, public, file_size_limit) values ('cnc-files', 'cnc-files', false, 52428800) on conflict (id) do nothing;
drop policy if exists cnc_files_read on storage.objects;
create policy cnc_files_read on storage.objects for select using (bucket_id = 'cnc-files' and public.cnc_can_read());
drop policy if exists cnc_files_upload on storage.objects;
create policy cnc_files_upload on storage.objects for insert with check (bucket_id = 'cnc-files' and public.cnc_role() in ('admin','designer','programmer'));

-- ---------- helpers ----------
create or replace function internal.cnc_me() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(trim(name), '') from public.app_users where email = public.my_email()), public.my_email()) $$;

create or replace function internal.cnc_need(p_roles text[]) returns text language plpgsql stable security definer set search_path = public as $$
declare r text := public.cnc_role();
begin
  if r is null then raise exception 'You do not have access to CNC Machine Planning.'; end if;
  if not (r = any (p_roles)) then raise exception 'Your role (%) cannot do this. Allowed: %.', r, array_to_string(p_roles, ', '); end if;
  return r;
end $$;

create or replace function internal.cnc_log(j public.cnc_jobs, p_action text, p_file text default null, p_problem text default null, p_blame text default null, p_person text default null, p_note text default null)
returns void language sql security definer set search_path = public as $$
  insert into public.cnc_events (job_id, job_no, by_email, by_name, action, status, rev, file, machine, problem, blame, person, note)
  values (j.id, j.job_no, public.my_email(), internal.cnc_me(), p_action, j.status, j.rev, p_file, j.machine, p_problem, p_blame, p_person, nullif(trim(coalesce(p_note, '')), ''));
$$;

create or replace function internal.cnc_est(p_x numeric, p_y numeric, p_t numeric, p_qty int) returns numeric language sql stable security definer set search_path = public as $$
  select case when p_x > 0 and p_y > 0 and p_t > 0 then round(coalesce(p_qty, 1) * (s.base_min + (p_x * p_y / 10000.0) * p_t * s.min_per_dm2_mm)) end
  from public.cnc_settings s where s.id = 1 $$;

-- live projects from Project Management (code, title, target, priority)
create or replace function public.cnc_projects() returns table (id uuid, project_code text, title text, customer text, engineer text, target_date date, priority text, status text)
language sql stable security definer set search_path = public as $$
  select p.id, p.project_code, p.title, p.customer, p.engineer, p.target_date, p.priority, p.status from public.pm_projects p
  where public.cnc_can_read() and coalesce(p.status, '') not in ('Dispatched', 'Cancelled') order by p.project_code $$;

-- ---------- add plates (one or many) ----------
create or replace function public.cnc_add(p_rows jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; j public.cnc_jobs; code text; std boolean; n int; pr public.pm_projects; out jsonb := '[]'::jsonb; me text;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  me := internal.cnc_me();
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Add at least one plate.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    code := upper(trim(coalesce(r->>'project_code', '')));
    std := coalesce((r->>'is_standard')::boolean, false) or code = 'STOCK';
    if code = '' then raise exception 'Choose the project code.'; end if;
    if coalesce(trim(r->>'part_name'), '') = '' then raise exception 'Enter the plate / part name.'; end if;
    if coalesce(trim(r->>'material'), '') = '' then raise exception 'Choose the material for %.', r->>'part_name'; end if;
    if coalesce(nullif(r->>'thickness', '')::numeric, 0) <= 0 then raise exception 'Enter the thickness for %.', r->>'part_name'; end if;
    pr := null;
    if not std then
      select * into pr from public.pm_projects where project_code = code;
      if pr.id is null then raise exception 'Project % is not in Project Management.', code; end if;
    end if;
    perform pg_advisory_xact_lock(hashtext('cnc_job_no:' || code));
    j := null;
    j.id := gen_random_uuid();
    if std then
      j.job_no := 'STK-' || lpad(nextval('public.cnc_stock_seq')::text, 4, '0'); code := 'STOCK';
    else
      select coalesce(max(nullif(regexp_replace(job_no, '^.*-', ''), '')::int), 0) + 1 into n from public.cnc_jobs where project_code = code and job_no ~ ('^' || code || '-[0-9]+$');
      j.job_no := code || '-' || lpad(n::text, 2, '0');
    end if;
    insert into public.cnc_jobs (id, job_no, project_id, project_code, project_title, is_standard, part_name, material, thickness, size_x, size_y, qty, est_min, priority, need_by, designer, notes, created_by)
    values (j.id, j.job_no, pr.id, code, coalesce(pr.title, nullif(trim(r->>'project_title'), '')), std, trim(r->>'part_name'), trim(r->>'material'), (r->>'thickness')::numeric,
      nullif(r->>'size_x', '')::numeric, nullif(r->>'size_y', '')::numeric, greatest(coalesce(nullif(r->>'qty', '')::int, 1), 1),
      coalesce(nullif(r->>'est_min', '')::numeric, internal.cnc_est(nullif(r->>'size_x', '')::numeric, nullif(r->>'size_y', '')::numeric, (r->>'thickness')::numeric, coalesce(nullif(r->>'qty', '')::int, 1))),
      coalesce(nullif(r->>'priority', ''), case when pr.priority in ('High','Urgent') then pr.priority else 'Normal' end),
      coalesce(nullif(r->>'need_by', '')::date, pr.target_date), coalesce(nullif(trim(r->>'designer'), ''), me), nullif(trim(r->>'notes'), ''), public.my_email())
    returning * into j;
    perform internal.cnc_log(j, 'Added', null, null, null, null, format('%s · %s %s mm · %s x %s · qty %s', j.part_name, j.material, j.thickness, coalesce(j.size_x::text, '?'), coalesce(j.size_y::text, '?'), j.qty));
    out := out || to_jsonb(j.job_no);
  end loop;
  return out;
end $$;

-- ---------- one action on one job ----------
create or replace function public.cnc_act(p_id uuid, p_action text, p jsonb default '{}'::jsonb) returns public.cnc_jobs
language plpgsql security definer set search_path = public as $$
declare j public.cnc_jobs; o public.cnc_jobs; r text; me text; f text; m public.cnc_machines; mins numeric; b text; who text; np text;
begin
  p := coalesce(p, '{}'::jsonb);
  select * into j from public.cnc_jobs where id = p_id for update;
  if j.id is null then raise exception 'This plate was not found (maybe deleted). Refresh the page.'; end if;
  o := j; me := internal.cnc_me();

  if p_action = 'release' then          -- designer: the file is final
    perform internal.cnc_need(array['admin','designer']);
    if j.status <> 'Design' then raise exception '% is already %.', j.job_no, j.status; end if;
    f := trim(coalesce(p->>'file', ''));
    if f = '' then raise exception 'Enter the design file name (e.g. %_R%.dxf).', j.job_no, j.rev + 1; end if;
    j.rev := j.rev + 1; j.design_file := f; j.design_path := nullif(p->>'path', ''); j.status := 'Released';
    j.designer := coalesce(nullif(trim(p->>'designer'), ''), j.designer, me);
    update public.cnc_jobs set rev = j.rev, design_file = j.design_file, design_path = j.design_path, status = j.status, designer = j.designer, updated_at = now() where id = j.id;
    perform internal.cnc_log(j, 'Released', f, null, null, null, p->>'note');

  elsif p_action = 'program' then       -- programmer: program made from this design revision
    perform internal.cnc_need(array['admin','programmer']);
    if j.status <> 'Released' then raise exception '% must be released by the designer first (now %).', j.job_no, j.status; end if;
    f := trim(coalesce(p->>'file', ''));
    if f = '' then raise exception 'Enter the program file name.'; end if;
    j.program_file := f; j.program_path := nullif(p->>'path', ''); j.program_rev := j.rev; j.programmer := me; j.status := 'Programmed';
    if nullif(p->>'est_min', '') is not null then j.est_min := (p->>'est_min')::numeric; end if;
    if nullif(p->>'machine', '') is not null then j.machine := p->>'machine'; end if;
    update public.cnc_jobs set program_file = j.program_file, program_path = j.program_path, program_rev = j.program_rev, programmer = j.programmer, status = j.status, est_min = j.est_min, machine = j.machine, updated_at = now() where id = j.id;
    perform internal.cnc_log(j, 'Programmed', f, null, null, null, coalesce(p->>'note', '') || case when o.est_min is distinct from j.est_min then ' (time ' || coalesce(o.est_min::text, '-') || ' → ' || j.est_min || ' min)' else '' end);

  elsif p_action = 'start' then         -- operator: cutting starts on a machine with this exact file
    perform internal.cnc_need(array['admin','operator','programmer']);
    if j.status <> 'Programmed' then raise exception '% is not ready to cut (now %).', j.job_no, j.status; end if;
    if j.program_rev is distinct from j.rev then raise exception 'The program of % is for design R%, but the design is now R%. Ask the programmer to update it.', j.job_no, j.program_rev, j.rev; end if;
    select * into m from public.cnc_machines where name = coalesce(nullif(p->>'machine', ''), j.machine) and active;
    if m.id is null then raise exception 'Choose the machine.'; end if;
    if exists (select 1 from public.cnc_jobs where status = 'Cutting' and machine = m.name and id <> j.id) then
      raise exception '% is already cutting %. Finish it first.', m.name, (select job_no from public.cnc_jobs where status = 'Cutting' and machine = m.name limit 1); end if;
    if trim(coalesce(p->>'file', '')) <> j.program_file then raise exception 'File check failed: the file to cut is % (not %).', j.program_file, coalesce(p->>'file', '-'); end if;
    j.machine := m.name; j.status := 'Cutting'; j.started_at := now(); j.started_by := me;
    update public.cnc_jobs set machine = j.machine, status = j.status, started_at = j.started_at, started_by = j.started_by, updated_at = now() where id = j.id;
    update public.cnc_machines set loaded_sheet = j.material || ' ' || j.thickness || ' mm' where id = m.id;
    perform internal.cnc_log(j, 'Cutting started', j.program_file, null, null, null, p->>'note');

  elsif p_action = 'done' then
    perform internal.cnc_need(array['admin','operator','programmer']);
    if j.status <> 'Cutting' then raise exception '% is not being cut (now %).', j.job_no, j.status; end if;
    mins := coalesce(nullif(p->>'actual_min', '')::numeric, round(extract(epoch from now() - j.started_at) / 60.0));
    j.status := 'Done'; j.done_at := now(); j.done_by := me; j.actual_min := coalesce(j.actual_min, 0) + greatest(mins, 0);
    j.qty_done := coalesce(nullif(p->>'qty_done', '')::int, j.qty); j.qty_scrap := j.qty_scrap + coalesce(nullif(p->>'qty_scrap', '')::int, 0);
    update public.cnc_jobs set status = j.status, done_at = j.done_at, done_by = j.done_by, actual_min = j.actual_min, qty_done = j.qty_done, qty_scrap = j.qty_scrap, updated_at = now() where id = j.id;
    perform internal.cnc_log(j, 'Cut done', j.program_file, null, null, null, format('%s ok, %s scrap, %s min', j.qty_done, coalesce(nullif(p->>'qty_scrap', '')::int, 0), mins) || coalesce(' · ' || nullif(p->>'note', ''), ''));

  elsif p_action = 'problem' then       -- anyone working: send it back and record whose mistake it was
    perform internal.cnc_need(array['admin','designer','programmer','operator']);
    b := coalesce(p->>'blame', '');
    if b not in ('Design','Program','Cutting','Material','Machine','Other') then raise exception 'Choose what went wrong (design, program, cutting, material, machine or other).'; end if;
    if coalesce(trim(p->>'problem'), '') = '' then raise exception 'Choose the problem.'; end if;
    if j.status in ('Design','Hold') then raise exception '% is %; nothing to send back.', j.job_no, j.status; end if;
    who := case b when 'Design' then j.designer when 'Program' then j.programmer when 'Cutting' then coalesce(j.started_by, j.done_by) else null end;
    np := case b when 'Design' then 'Design' when 'Program' then 'Released' else 'Programmed' end;
    if np = 'Released' and j.rev = 0 then np := 'Design'; end if;
    if np = 'Programmed' and j.program_file is null then np := 'Released'; end if;
    if j.status = 'Cutting' then
      mins := round(extract(epoch from now() - j.started_at) / 60.0);
      j.actual_min := coalesce(j.actual_min, 0) + greatest(mins, 0);
    end if;
    j.qty_scrap := j.qty_scrap + coalesce(nullif(p->>'qty_scrap', '')::int, 0);
    j.recuts := j.recuts + case when j.status in ('Cutting','Done') then 1 else 0 end;
    j.status := np;
    if np in ('Design','Released') then j.program_rev := null; end if;
    if np = 'Design' then j.machine := null; j.seq := null; j.plan_date := null; end if;
    update public.cnc_jobs set status = j.status, program_rev = j.program_rev, machine = j.machine, seq = j.seq, plan_date = j.plan_date, actual_min = j.actual_min,
      qty_scrap = j.qty_scrap, recuts = j.recuts, started_at = null, done_at = null, updated_at = now() where id = j.id;
    perform internal.cnc_log(j, 'Problem', case b when 'Design' then o.design_file else o.program_file end, p->>'problem', b, who, p->>'note');

  elsif p_action = 'revise' then        -- designer changes the drawing: back to design, program no longer valid
    perform internal.cnc_need(array['admin','designer']);
    if j.status not in ('Released','Programmed','Hold','Done') then raise exception '% is % and cannot be revised now.', j.job_no, j.status; end if;
    if coalesce(trim(p->>'note'), '') = '' then raise exception 'Write what changes in the drawing.'; end if;
    j.status := 'Design'; j.program_rev := null; j.machine := null; j.seq := null; j.plan_date := null; j.hold_from := null; j.hold_reason := null;
    update public.cnc_jobs set status = j.status, program_rev = null, machine = null, seq = null, plan_date = null, hold_from = null, hold_reason = null, done_at = null, updated_at = now() where id = j.id;
    perform internal.cnc_log(j, 'Revision started', o.design_file, null, null, null, p->>'note');

  elsif p_action = 'hold' then
    perform internal.cnc_need(array['admin','designer','programmer']);
    if j.status in ('Cutting','Done','Hold') then raise exception '% is % and cannot be put on hold.', j.job_no, j.status; end if;
    if coalesce(trim(p->>'note'), '') = '' then raise exception 'Write why it is on hold.'; end if;
    j.hold_from := j.status; j.hold_reason := trim(p->>'note'); j.status := 'Hold';
    update public.cnc_jobs set hold_from = j.hold_from, hold_reason = j.hold_reason, status = 'Hold', updated_at = now() where id = j.id;
    perform internal.cnc_log(j, 'On hold', null, null, null, null, p->>'note');

  elsif p_action = 'unhold' then
    perform internal.cnc_need(array['admin','designer','programmer']);
    if j.status <> 'Hold' then raise exception '% is not on hold.', j.job_no; end if;
    j.status := coalesce(j.hold_from, 'Design'); j.hold_from := null; j.hold_reason := null;
    update public.cnc_jobs set status = j.status, hold_from = null, hold_reason = null, updated_at = now() where id = j.id;
    perform internal.cnc_log(j, 'Hold removed', null, null, null, null, p->>'note');

  elsif p_action = 'set' then           -- priority / need-by date / notes (any time before done)
    perform internal.cnc_need(array['admin','designer','programmer']);
    if j.status = 'Done' then raise exception '% is already cut.', j.job_no; end if;
    if p ? 'priority' then
      if p->>'priority' not in ('Normal','High','Urgent') then raise exception 'Priority must be Normal, High or Urgent.'; end if;
      j.priority := p->>'priority'; end if;
    if p ? 'need_by' then j.need_by := nullif(p->>'need_by', '')::date; end if;
    if p ? 'notes' then j.notes := nullif(trim(p->>'notes'), ''); end if;
    update public.cnc_jobs set priority = j.priority, need_by = j.need_by, notes = j.notes, updated_at = now() where id = j.id;
    perform internal.cnc_log(j, 'Changed', null, null, null, null,
      concat_ws(', ', case when o.priority <> j.priority then 'priority ' || o.priority || ' → ' || j.priority end,
                      case when o.need_by is distinct from j.need_by then 'need by ' || coalesce(o.need_by::text, '-') || ' → ' || coalesce(j.need_by::text, '-') end,
                      case when o.notes is distinct from j.notes then 'notes' end));

  elsif p_action = 'edit' then          -- plate details, only while in design
    perform internal.cnc_need(array['admin','designer','programmer']);
    if j.status <> 'Design' then raise exception 'Only plates in Design can be edited. Use "Revise" for a released plate.'; end if;
    if coalesce(trim(p->>'part_name'), '') = '' or coalesce(trim(p->>'material'), '') = '' or coalesce(nullif(p->>'thickness', '')::numeric, 0) <= 0 then raise exception 'Part name, material and thickness are needed.'; end if;
    j.part_name := trim(p->>'part_name'); j.material := trim(p->>'material'); j.thickness := (p->>'thickness')::numeric;
    j.size_x := nullif(p->>'size_x', '')::numeric; j.size_y := nullif(p->>'size_y', '')::numeric; j.qty := greatest(coalesce(nullif(p->>'qty', '')::int, 1), 1);
    j.est_min := coalesce(nullif(p->>'est_min', '')::numeric, internal.cnc_est(j.size_x, j.size_y, j.thickness, j.qty));
    j.designer := coalesce(nullif(trim(p->>'designer'), ''), j.designer);
    update public.cnc_jobs set part_name = j.part_name, material = j.material, thickness = j.thickness, size_x = j.size_x, size_y = j.size_y, qty = j.qty, est_min = j.est_min, designer = j.designer, updated_at = now() where id = j.id;
    perform internal.cnc_log(j, 'Edited', null, null, null, null, format('%s · %s %s mm · %s x %s · qty %s · %s min', j.part_name, j.material, j.thickness, coalesce(j.size_x::text, '?'), coalesce(j.size_y::text, '?'), j.qty, coalesce(j.est_min::text, '?')));

  elsif p_action = 'delete' then
    r := internal.cnc_need(array['admin','designer']);
    if j.status = 'Cutting' then raise exception '% is being cut now.', j.job_no; end if;
    if r <> 'admin' and not (j.status = 'Design' and j.rev = 0) then raise exception 'Only the admin can delete a plate that was already released.'; end if;
    delete from public.cnc_jobs where id = j.id;
    return o;
  else
    raise exception 'Unknown action %.', p_action;
  end if;

  select * into j from public.cnc_jobs where id = p_id;
  return j;
end $$;

-- ---------- machine plan: machine + order + day for many jobs ----------
create or replace function public.cnc_plan(p_items jsonb) returns int language plpgsql security definer set search_path = public as $$
declare x jsonb; j public.cnc_jobs; n int := 0; mc text;
begin
  perform internal.cnc_need(array['admin','programmer']);
  for x in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    select * into j from public.cnc_jobs where id = (x->>'id')::uuid for update;
    if j.id is null or j.status not in ('Released','Programmed') then continue; end if;
    mc := nullif(x->>'machine', '');
    if mc is not null and not exists (select 1 from public.cnc_machines where name = mc and active) then raise exception 'Machine % is not in the list.', mc; end if;
    update public.cnc_jobs set machine = mc, seq = nullif(x->>'seq', '')::numeric, plan_date = nullif(x->>'plan_date', '')::date, updated_at = now() where id = j.id;
    if j.machine is distinct from mc then j.machine := mc; perform internal.cnc_log(j, 'Planned', null, null, null, null, coalesce('on ' || mc, 'removed from machine')); end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- cut a standard part for stock ----------
create or replace function public.cnc_add_std(p_std uuid, p_qty int default null, p_need date default null) returns public.cnc_jobs
language plpgsql security definer set search_path = public as $$
declare s public.cnc_std; j public.cnc_jobs; me text;
begin
  perform internal.cnc_need(array['admin','programmer']);
  select * into s from public.cnc_std where id = p_std and active;
  if s.id is null then raise exception 'Standard part not found.'; end if;
  me := internal.cnc_me();
  insert into public.cnc_jobs (job_no, project_code, project_title, is_standard, part_name, material, thickness, size_x, size_y, qty, est_min, need_by, designer, status, rev,
    design_file, programmer, program_file, program_rev, notes, created_by)
  values ('STK-' || lpad(nextval('public.cnc_stock_seq')::text, 4, '0'), 'STOCK', 'Standard parts (stock)', true, s.name, s.material, s.thickness, s.size_x, s.size_y, coalesce(p_qty, s.qty),
    coalesce(round(s.est_min * coalesce(p_qty, s.qty)::numeric / s.qty), internal.cnc_est(s.size_x, s.size_y, s.thickness, coalesce(p_qty, s.qty))), p_need, me, 'Programmed', 1,
    s.program_file, me, s.program_file, 1, s.notes, public.my_email())
  returning * into j;
  perform internal.cnc_log(j, 'Added (standard part)', s.program_file, null, null, null, 'qty ' || j.qty);
  return j;
end $$;

revoke all on function public.cnc_add(jsonb), public.cnc_act(uuid, text, jsonb), public.cnc_plan(jsonb), public.cnc_add_std(uuid, int, date), public.cnc_projects(), public.cnc_role(), public.cnc_can_read() from public, anon;
grant execute on function public.cnc_add(jsonb), public.cnc_act(uuid, text, jsonb), public.cnc_plan(jsonb), public.cnc_add_std(uuid, int, date), public.cnc_projects(), public.cnc_role(), public.cnc_can_read() to authenticated;
revoke all on function internal.cnc_me(), internal.cnc_need(text[]), internal.cnc_log(public.cnc_jobs, text, text, text, text, text, text), internal.cnc_est(numeric, numeric, numeric, int) from public, anon;
