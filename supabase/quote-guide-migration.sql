-- quotation: MH code master with descriptions, new fixture types, model selection guide
alter table public.crm_people add column if not exists detail text;
alter table public.crm_people add column if not exists grp text;
insert into public.crm_people(kind, name, detail, grp, sort, created_by) values
  ('qcode','MH1791','Press fit fixture – small PCB, cost effective solution','Manual PCBA Tester',1,'system'),
  ('qcode','MH1792','Manual fixture – top or bottom side pogo pins only','Manual PCBA Tester',2,'system'),
  ('qcode','MH1793','Manual fixture – top and bottom side pins','Manual PCBA Tester',3,'system'),
  ('qcode','MH1794','Manual fixture with interchangeable cartridge','Manual PCBA Tester',4,'system'),
  ('qcode','MH1795','Cartridge','Manual PCBA Tester',5,'system'),
  ('qcode','MH2791','Semi automatic fixture – top / bottom, top & bottom side pins','Semi Automatic PCBA Tester',6,'system'),
  ('qcode','MH2792','Semi automatic fixture, 45 degree – front 45 degree','Semi Automatic PCBA Tester',7,'system'),
  ('qcode','MH3791','CTS style (PSM100) – BoN: 200 x 150 mm','Parallel Stroke Mechanism',8,'system'),
  ('qcode','MH3792','Custom PCBA test kit design for PSM100 model – cartridge','Parallel Stroke Mechanism',9,'system'),
  ('qcode','MH4791','Pneumatic fixture','Pneumatic PCBA Tester',10,'system'),
  ('qcode','MH4792','Interchangeable cartridge with drilling','Pneumatic PCBA Tester',11,'system'),
  ('qcode','MH4793','Interchangeable cartridge without drilling and pogo pins','Pneumatic PCBA Tester',12,'system'),
  ('qcode','MH4794','INGUN cartridge drilling and machining','Pneumatic PCBA Tester',13,'system'),
  ('qcode','MH5791','PCBA test bench (PTB100)','PCBA Test Bench',14,'system'),
  ('qcode','MH5792','PCBA test bench without pogo pins','PCBA Test Bench',15,'system'),
  ('qcode','MH5793','PCBA test bench with pneumatics – Aimtron FRK style','PCBA Test Bench',16,'system'),
  ('qcode','MH6791','PCB design & development','Tester Services',17,'system'),
  ('qcode','MH6792','Embedded programming','Tester Services',18,'system'),
  ('qcode','MH6793','Desktop application','Tester Services',19,'system'),
  ('qcode','MH6794','PLC programming','Tester Services',20,'system'),
  ('qcode','MH6795','HMI programming','Tester Services',21,'system'),
  ('qcode','MH6796','Electrical and electronics with pogo pins & module','Tester Services',22,'system'),
  ('qcode','MH6797','Electrical and electronics without pogo pins','Tester Services',23,'system'),
  ('qcode','MH6798','Fixture wiring & validation (only pogo pins)','Tester Services',24,'system'),
  ('qcode','MH6799','Express manufacturing charges','Tester Services',25,'system'),
  ('qcode','MH6790','LabVIEW programming','Tester Services',26,'system'),
  ('qcode','MH7791','Modular functional tester – other tester without toggle, pneumatics and pogo pins','Tester without pogo pin, toggle and linear bearing',27,'system'),
  ('qcode','MH8791','Pogo pins and receptacles, make: INGUN','Tester without pogo pin, toggle and linear bearing',28,'system'),
  ('qcode','MH8792','Pogo pins and receptacles, make: Standard','Tester without pogo pin, toggle and linear bearing',29,'system'),
  ('qcode','MH8793','RF probes','Tester without pogo pin, toggle and linear bearing',30,'system'),
  ('qcode','MH8794','Rack for instruments','Tester without pogo pin, toggle and linear bearing',31,'system'),
  ('qcode','MH8795','Test firmware development','Tester without pogo pin, toggle and linear bearing',32,'system'),
  ('qcode','MH0791','Wooden pallet & packaging scope','Tester without pogo pin, toggle and linear bearing',33,'system'),
  ('qcode','MH0792','PC setup','Tester without pogo pin, toggle and linear bearing',34,'system'),
  ('qcode','MH0793','Onsite visit, testing and validation','Tester without pogo pin, toggle and linear bearing',35,'system'),
  ('qcode','MH0794','Rework of part – design, machining & quality activities','Tester without pogo pin, toggle and linear bearing',36,'system'),
  ('qcode','MH7793','PCB / product specific test case development','Tester without pogo pin, toggle and linear bearing',37,'system'),
  ('qcode','MH7794','Customised PCBA / product tester desktop application','Tester without pogo pin, toggle and linear bearing',38,'system'),
  ('qcode','MH7795','BOM material as per requirements','Tester without pogo pin, toggle and linear bearing',39,'system'),
  ('qcode','MH7796','3D printing design & development','Tester without pogo pin, toggle and linear bearing',40,'system'),
  ('qcode','MH7797','Engineering & development','Tester without pogo pin, toggle and linear bearing',41,'system'),
  ('qcode','MH7798','Customer-specific branding','Tester without pogo pin, toggle and linear bearing',42,'system'),
  ('qcode','MH7799','Laser marking','Tester without pogo pin, toggle and linear bearing',43,'system'),
  ('qcode','MH7790','Wave pallet','Tester without pogo pin, toggle and linear bearing',44,'system'),
  ('qcode','MH8891','PTR board marker','Tester without pogo pin, toggle and linear bearing',45,'system'),
  ('qcode','MH8892','Panel design, manufacturing & implementation – FCT test fixture','Tester without pogo pin, toggle and linear bearing',46,'system')
on conflict (kind, lower(trim(name))) do update set detail = excluded.detail, grp = excluded.grp, sort = excluded.sort;
-- fixture types: Toggle / PSM / Test Bench (old ones hidden, old quotations keep their value)
update public.crm_people set active = false where kind = 'fixture_type' and name in ('Manual','Semi automatic','Full automatic');
insert into public.crm_people(kind, name, sort, created_by) values ('fixture_type','Toggle',1,'system'),('fixture_type','PSM',2,'system'),('fixture_type','Test Bench',3,'system')
on conflict do nothing;
update public.crm_people set active = true where kind = 'fixture_type' and name in ('Toggle','PSM','Test Bench');
insert into public.crm_people(kind, name, sort, created_by) values
  ('model','TC51-S-1008',1,'system'),('model','TC51-S-1610',2,'system'),('model','TC51-S-2116',3,'system'),
  ('model','TC71-S-1008',4,'system'),('model','TC71-S-1610',5,'system'),('model','TC71-S-2116',6,'system'),
  ('model','PSM100',7,'system'),('model','PSM200',8,'system'),('model','PSM300',9,'system')
on conflict do nothing;

-- model selection guide: PCB (L x W) must fit in D x E; max component height (R) decides TC51 / TC71
create table if not exists public.crm_model_guide (
  id uuid primary key default gen_random_uuid(),
  family text not null,           -- fixture type it belongs to (Toggle / PSM ...)
  model text not null,
  max_d numeric not null,         -- D: PCB size limit (mm)
  max_e numeric not null,         -- E: PCB size limit (mm)
  max_h numeric,                  -- R: max component height (mm); empty = no limit
  dims text,                      -- fixture overall dimensions / notes
  sort int default 100,
  active boolean not null default true,
  created_at timestamptz default now(),
  unique (family, model)
);
alter table public.crm_model_guide enable row level security;
grant select, insert, update on public.crm_model_guide to authenticated;
create policy crm_model_guide_read on public.crm_model_guide for select to authenticated using (public.mod_role('crm') is not null);
create policy crm_model_guide_ins on public.crm_model_guide for insert to authenticated with check (public.is_portal_admin() or public.mod_role('crm') = 'admin');
create policy crm_model_guide_upd on public.crm_model_guide for update to authenticated using (public.is_portal_admin() or public.mod_role('crm') = 'admin') with check (public.is_portal_admin() or public.mod_role('crm') = 'admin');
insert into public.crm_model_guide(family, model, max_d, max_e, max_h, dims, sort) values
  ('Toggle','TC51-S-1008',100,80,25,'330 x 270 x 430 (L x W x H)',1),
  ('Toggle','TC51-S-1610',160,100,25,'360 x 270 x 430 (L x W x H)',2),
  ('Toggle','TC51-S-2116',210,160,25,'430 x 320 x 430 (L x W x H)',3),
  ('Toggle','TC71-S-1008',100,80,null,'71 mm toggle clamp (component height above 25 mm)',4),
  ('Toggle','TC71-S-1610',160,100,null,'71 mm toggle clamp (component height above 25 mm)',5),
  ('Toggle','TC71-S-2116',210,160,null,'71 mm toggle clamp (component height above 25 mm)',6),
  ('PSM','PSM100',120,115,null,'A 430 x B 350 x C 220',7),
  ('PSM','PSM200',180,230,null,'A 580 x B 550 x C 220',8),
  ('PSM','PSM300',300,240,null,'A 700 x B 570 x C 220',9)
on conflict do nothing;

-- (later) CRM requirement photos, applied as migration "crm_lead_photos"
alter table public.crm_leads add column if not exists photos text[] not null default '{}';
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('crm-lead-images', 'crm-lead-images', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy crm_lead_images_read on storage.objects for select to authenticated
  using (bucket_id = 'crm-lead-images' and public.has_any_tab('crm', array['dash','new','leads','products','reports']));
create policy crm_lead_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'crm-lead-images' and public.can_write('crm', array['new','leads']));

-- (later) CRM deletes: portal admin only, applied as migration "crm_delete_portal_admin_only"
drop policy if exists crm_leads_delete on public.crm_leads;
create policy crm_leads_delete on public.crm_leads for delete to authenticated using (public.is_portal_admin());
drop policy if exists crm_lead_updates_delete on public.crm_lead_updates;
create policy crm_lead_updates_delete on public.crm_lead_updates for delete to authenticated using (public.is_portal_admin());
drop policy if exists crm_quotations_delete on public.crm_quotations;
create policy crm_quotations_delete on public.crm_quotations for delete to authenticated using (public.is_portal_admin());
drop policy if exists crm_products_delete on public.crm_products;
create policy crm_products_delete on public.crm_products for delete to authenticated using (public.is_portal_admin());

-- (later) project name on leads, applied as migration "crm_lead_project_name":
-- alter table public.crm_leads add column project_name text;  crm_quote_to_project now titles the project with the lead's project name

-- (later) quotation add-on lines, applied as migration "quote_addon_lines":
-- crm_quotations.mech_lines / elec_lines (jsonb [{description, qty, cost}]), codes_total / mech_total / elec_total;
-- internal.crm_quote_before() now sets total = codes + mechanical + electrical.

-- (later) applied as migration "quote_currency_gst_address":
-- crm_quotations.currency ('INR' | 'USD'), pm_projects.po_currency, crm_leads.gst_number, crm_leads.address;
-- crm_quote_to_project copies the quotation currency into the project.

-- (later) applied as migration "quotation_format_r9":
-- crm_people (qcode): title, hsn, unit, long_desc (MH1792 / MH8791 seeded from quotation SQ/560/26-27);
-- crm_quotations: line_mode ('multi'|'single'), single_title/hsn/unit/qty/rate, payment_terms, quote_date, copied_from;
-- pm_settings.quote_suffix ("{FY}" -> financial year, e.g. /26-27); internal.fin_year(); single-line total = qty x rate.

-- R9.1: quotation total = Microhub codes only. Mechanical/electrical add-ons are internal
-- costing (mech_total / elec_total) and are never printed or added to crm_quotations.total.

-- R9.3 Terms & Conditions (applied as migration quote_terms_conditions):
--   crm_people.kind also allows 'tc' (default T&C set: name = heading, long_desc = text, sort) and 'tmode' (modes of transport)
--   crm_quotations: tc jsonb [{label,text}], delivery_weeks, transport_mode, transport_incl ('Included' / 'Not included')
--   variables in the text: {payment} {weeks} {mode} {transport}

-- R9.5 (migration quote_tc_closing_block): crm_people.kind also 'tcclose' (greet / sign / foot), crm_quotations.tc_close jsonb

-- R9.6 (migration quote_uut_tp_na_wiring_list): crm_people.kind also 'wiring' (Wired / Open wires / No wiring),
--   crm_quotations.tp_na boolean (test point location not applicable). pcb_* columns now hold the UUT (unit under test) size.

-- R9.7 (migration quote_uut_fields_text): crm_quotations.pcb_length, pcb_width, pcb_thickness, max_comp_height, test_points are text

-- R9.8 (migration quote_to_project_owner): crm_project_owners() lists active portal users + PM team;
--   crm_quote_to_project(p_quote, p_po, p_po_date, p_target, p_owner) creates the project for the chosen owner (engineer + team)

-- R9.9 (migration quote_discount): crm_quotations.discount_type ('pct'/'amt'), discount_value, discount_amount, discount_show;
--   trigger: total = codes_total - discount_amount (discount checked: >= 0, <= 100% / <= amount)
