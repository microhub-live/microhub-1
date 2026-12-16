-- Project Management + CRM quotations. Applied as migration "projects_and_quotations".

-- 1. module tile (takes Pogo Pin's place; Pogo Pin moves inside Inventory on the portal)
insert into public.modules(slug, name, description, path, tag, color, roles, tabs, active, sort)
values ('projects', 'Project Management', 'Fixture projects from PO to dispatch: status, engineers, daily time updates', '/projects/', 'PM', 'indigo',
  array['admin','editor','viewer'],
  '[{"key":"dash","label":"Dashboard"},{"key":"projects","label":"Projects"},{"key":"board","label":"Status board"},{"key":"updates","label":"Daily updates"},{"key":"team","label":"Team"},{"key":"reports","label":"Reports"},{"key":"settings","label":"Settings"}]'::jsonb,
  true, 5)
on conflict (slug) do nothing;
update public.modules set description = 'Stock systems: Pogo Pin stock and general inventory' where slug = 'inventory';

-- 2. numbering series (admin editable)
create table if not exists public.pm_settings (
  id int primary key default 1 check (id = 1),
  project_prefix text not null default 'MH',
  project_next int not null default 1 check (project_next > 0),
  project_pad int not null default 4 check (project_pad between 1 and 8),
  quote_prefix text not null default 'QT-',
  quote_next int not null default 1 check (quote_next > 0),
  quote_pad int not null default 4 check (quote_pad between 1 and 8),
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.pm_settings(id) values (1) on conflict do nothing;
alter table public.pm_settings enable row level security;
grant select, update on public.pm_settings to authenticated;
create policy pm_settings_read on public.pm_settings for select to authenticated
  using (public.mod_role('projects') is not null or public.mod_role('crm') is not null);
create policy pm_settings_update on public.pm_settings for update to authenticated
  using (public.is_portal_admin() or (public.mod_role('projects') = 'admin' and public.has_any_tab('projects', array['settings'])))
  with check (public.is_portal_admin() or (public.mod_role('projects') = 'admin' and public.has_any_tab('projects', array['settings'])));

-- 3. quotation dropdown lists live in the same CRM list table
alter table public.crm_people drop constraint if exists crm_people_kind_check;
alter table public.crm_people add constraint crm_people_kind_check check (kind in
  ('engineer','sales','country','company','source','interest','stage','temperature','model','fixture_type','cavity','qcode'));
insert into public.crm_people(kind, name, created_by, sort) values
  ('fixture_type','Manual','system',1),('fixture_type','Semi automatic','system',2),('fixture_type','Full automatic','system',3),
  ('cavity','Single cavity','system',1),('cavity','Dual cavity','system',2),('cavity','3 cavity','system',3),('cavity','4 cavity','system',4),
  ('qcode','MH3791','system',1),('qcode','MH3792','system',2),('qcode','MH4791','system',3)
on conflict do nothing;

-- 4. quotations
create table if not exists public.crm_quotations (
  id uuid primary key default gen_random_uuid(),
  quote_no text unique,
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  model text not null default '',
  fixture_type text not null default '',
  pcb_length numeric, pcb_width numeric, pcb_thickness numeric,
  cavities text not null default '',
  test_points int,
  tp_top int, tp_bottom int, tp_side int,
  wiring text not null default '',
  high_amp boolean not null default false,
  high_amp_pins jsonb not null default '[]',
  max_comp_height numeric,
  mech_addons text not null default '',
  elec_addons text not null default '',
  lines jsonb not null default '[]',
  total numeric not null default 0,
  status text not null default 'Draft' check (status in ('Draft','Sent','Won','Lost')),
  sent_at timestamptz,
  po_number text not null default '',
  po_date date,
  project_code text not null default '',
  notes text not null default '',
  created_by text not null default public.my_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_quotations_lead on public.crm_quotations(lead_id);
create or replace function internal.crm_quote_before() returns trigger language plpgsql security definer set search_path = public as $$
declare s public.pm_settings; t numeric := 0; x jsonb;
begin
  if tg_op = 'INSERT' then
    select * into s from public.pm_settings where id = 1 for update;
    new.quote_no := s.quote_prefix || lpad(s.quote_next::text, s.quote_pad, '0');
    update public.pm_settings set quote_next = quote_next + 1 where id = 1;
    new.created_by := coalesce(nullif(public.my_email(), ''), new.created_by); new.created_at := now();
    new.status := 'Draft'; new.po_number := ''; new.project_code := '';
  else
    new.quote_no := old.quote_no; new.created_by := old.created_by; new.created_at := old.created_at;
    -- a won quotation is locked; it becomes Won only through crm_quote_to_project
    if old.status = 'Won' then raise exception 'This quotation is won (project %) and can no longer be changed.', old.project_code; end if;
    if new.status = 'Won' and current_setting('mh.quote_win', true) is distinct from '1' then raise exception 'Use "PO received" to mark a quotation as won.'; end if;
    if new.status = 'Sent' and old.status <> 'Sent' then new.sent_at := now(); end if;
  end if;
  for x in select * from jsonb_array_elements(coalesce(new.lines, '[]')) loop
    t := t + coalesce(nullif(x->>'qty','')::numeric, 1) * coalesce(nullif(x->>'cost','')::numeric, 0);
  end loop;
  new.total := round(t, 2);
  if new.fixture_type in ('Semi automatic','Full automatic') and coalesce(new.wiring,'') = '' then new.wiring := 'Wired'; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger crm_quotations_before before insert or update on public.crm_quotations for each row execute function internal.crm_quote_before();
select internal.make_policies('crm_quotations', 'crm', array['dash','new','leads','products','reports'], array['leads'], array['leads'], array['leads']);

-- 5. projects
create table if not exists public.pm_team (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  role text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists pm_team_name on public.pm_team(lower(trim(name)));
create table if not exists public.pm_lists (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('status','work','role')),
  name text not null check (length(trim(name)) between 1 and 80),
  active boolean not null default true,
  sort int not null default 100,
  closed boolean not null default false     -- for status: counts as finished
);
create unique index if not exists pm_lists_kind_name on public.pm_lists(kind, lower(trim(name)));
insert into public.pm_lists(kind, name, sort, closed) values
  ('status','PO received',1,false),('status','Design',2,false),('status','Design approval',3,false),('status','Procurement',4,false),
  ('status','Machining',5,false),('status','Assembly',6,false),('status','Wiring',7,false),('status','Testing',8,false),
  ('status','Ready for dispatch',9,false),('status','Dispatched',10,true),('status','On hold',11,false),('status','Cancelled',12,true),
  ('work','Design',1,false),('work','Assembly',2,false),('work','Machine',3,false),('work','Manufacturing',4,false),
  ('work','Wiring',5,false),('work','Testing',6,false),('work','Other',7,false),
  ('role','Engineer',1,false),('role','Designer',2,false),('role','Assembly',3,false),('role','Machinist',4,false),('role','Wiring',5,false),('role','Testing',6,false)
on conflict do nothing;

create table if not exists public.pm_projects (
  id uuid primary key default gen_random_uuid(),
  project_code text not null unique,
  title text not null default '',
  customer text not null default '',
  lead_id uuid references public.crm_leads(id) on delete set null,
  quotation_id uuid references public.crm_quotations(id) on delete set null,
  po_number text not null default '',
  po_date date,
  po_value numeric not null default 0,
  model text not null default '',
  fixture_type text not null default '',
  engineer text not null default '',
  team text[] not null default '{}',
  status text not null default 'PO received',
  priority text not null default 'Normal' check (priority in ('Normal','High','Urgent')),
  start_date date not null default current_date,
  target_date date,
  delivered_date date,
  progress int not null default 0 check (progress between 0 and 100),
  notes text not null default '',
  created_by text not null default public.my_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger pm_projects_touch before update on public.pm_projects for each row execute function internal.touch();

create table if not exists public.pm_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.pm_projects(id) on delete cascade,
  u_date date not null default current_date,
  person text not null check (length(trim(person)) > 0),
  work_type text not null check (length(trim(work_type)) > 0),
  hours numeric not null default 0 check (hours >= 0 and hours <= 24),
  note text not null default '',
  status text,
  progress int check (progress between 0 and 100),
  created_by text not null default public.my_email(),
  created_at timestamptz not null default now()
);
create index if not exists pm_updates_project on public.pm_updates(project_id);
-- an update can also move the project's status / progress
create or replace function internal.pm_update_after() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status is not null and new.status <> '' then
    update public.pm_projects set status = new.status,
      delivered_date = case when new.status = 'Dispatched' then coalesce(delivered_date, new.u_date) else delivered_date end,
      progress = case when new.status = 'Dispatched' then 100 else progress end
    where id = new.project_id;
  end if;
  if new.progress is not null then update public.pm_projects set progress = new.progress where id = new.project_id; end if;
  return new;
end $$;
create trigger pm_updates_after after insert on public.pm_updates for each row execute function internal.pm_update_after();

select internal.make_policies('pm_projects', 'projects', array['dash','projects','board','updates','team','reports','settings'], array['projects'], array['projects','board','updates'], array['projects']);
select internal.make_policies('pm_updates', 'projects', array['dash','projects','board','updates','team','reports','settings'], array['updates','projects','board'], array['updates'], array['updates']);
select internal.make_policies('pm_team', 'projects', array['dash','projects','board','updates','team','reports','settings'], array['team'], array['team'], null);
select internal.make_policies('pm_lists', 'projects', array['dash','projects','board','updates','team','reports','settings'], array['settings','projects','updates'], array['settings'], null);
-- CRM users may read projects linked to their leads
create policy pm_projects_read_crm on public.pm_projects for select to authenticated using (public.has_any_tab('crm', array['dash','leads']));

-- 6. PO received -> project code + project for the inquiry's engineer
create or replace function public.crm_quote_to_project(p_quote uuid, p_po text, p_po_date date, p_target date)
returns text language plpgsql security definer set search_path = public as $$
declare q public.crm_quotations; l public.crm_leads; s public.pm_settings; code text;
begin
  if not public.can_write('crm', array['leads']) then raise exception 'You do not have access to change leads.'; end if;
  if coalesce(trim(p_po), '') = '' then raise exception 'Enter the PO number.'; end if;
  select * into q from public.crm_quotations where id = p_quote for update;
  if q.id is null then raise exception 'Quotation not found.'; end if;
  if q.status = 'Won' then raise exception 'This quotation already has project %.', q.project_code; end if;
  select * into l from public.crm_leads where id = q.lead_id;
  select * into s from public.pm_settings where id = 1 for update;
  loop
    code := s.project_prefix || lpad(s.project_next::text, s.project_pad, '0');
    s.project_next := s.project_next + 1;
    exit when not exists (select 1 from public.pm_projects where project_code = code);
  end loop;
  update public.pm_settings set project_next = s.project_next where id = 1;
  perform set_config('mh.quote_win', '1', true);
  update public.crm_quotations set status = 'Won', po_number = trim(p_po), po_date = coalesce(p_po_date, current_date), project_code = code where id = q.id;
  perform set_config('mh.quote_win', '', true);
  -- other open quotations of the same lead are closed
  update public.crm_quotations set status = 'Lost' where lead_id = q.lead_id and id <> q.id and status in ('Draft','Sent');
  update public.crm_leads set stage = 'Won' where id = q.lead_id;
  insert into public.pm_projects(project_code, title, customer, lead_id, quotation_id, po_number, po_date, po_value, model, fixture_type, engineer, team, target_date, created_by)
  values (code, trim(concat_ws(' ', nullif(q.model, ''), nullif(q.fixture_type, ''), 'fixture')), l.company, l.id, q.id, trim(p_po), coalesce(p_po_date, current_date),
    q.total, q.model, q.fixture_type, l.handled_by, case when coalesce(l.handled_by, '') = '' then '{}'::text[] else array[l.handled_by] end, p_target, public.my_email());
  return code;
end $$;
revoke all on function public.crm_quote_to_project(uuid, text, date, date) from public, anon;
grant execute on function public.crm_quote_to_project(uuid, text, date, date) to authenticated;

-- 7. Microhub Agent may read / propose on the new tables
create or replace function public.agent_schema() returns json language sql stable security definer set search_path = public as $$
  with allowed(module, tbl) as (values
    ('pogopin','pins'),('pogopin','log'),
    ('crm','crm_leads'),('crm','crm_products'),('crm','crm_lead_updates'),('crm','crm_quotations'),
    ('pr','pr_requests'),('pr','pr_settings'),
    ('inventory','inv_items'),('inventory','inv_movements'),
    ('hr','hr_employees'),('hr','hr_pay'),('hr','hr_attendance'),('hr','hr_holidays'),('hr','hr_extras'),('hr','hr_loans'),('hr','hr_loan_payments'),('hr','hr_payroll'),('hr','hr_settings'),
    ('rework','rework_requests'),('rework','rework_master'),('rework','rework_settings'),
    ('cards','card_leads'),('cards','card_drafts'),('cards','card_mail_log'),
    ('mail','mail_messages'),('mail','mail_contacts'),('mail','mail_compose'),
    ('projects','pm_projects'),('projects','pm_updates'),('projects','pm_team'))
  select coalesce(json_agg(json_build_object('module', a.module, 'module_name', d.name, 'role', public.mod_role(a.module), 'table', a.tbl,
    'columns', (select json_agg(c.column_name || ' ' || c.data_type order by c.ordinal_position) from information_schema.columns c
                where c.table_schema = 'public' and c.table_name = a.tbl and c.column_name not in ('secret_id','body_text'))) order by d.sort, a.tbl), '[]'::json)
  from allowed a join public.modules d on d.slug = a.module
  where public.mod_role(a.module) is not null;
$$;
