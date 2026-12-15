-- Remove ALL demo data and demo users (run in Supabase → SQL Editor when you
-- are ready to enter your real data). Your own records are not touched:
-- only rows marked as demo (created_by = 'demo@seed', codes/parts starting
-- with 'DEMO-', names ending with '(demo)', users *.demo@mhlive.in).
begin;

-- Pogo pins
delete from public.log  where by_email = 'demo@seed';
delete from public.pins where part like 'DEMO-%';

-- Sales CRM (updates cascade with leads)
delete from public.crm_leads    where created_by = 'demo@seed' or company like '%(demo)';
delete from public.crm_products where created_by = 'demo@seed' or name like '%(demo)';

-- PR
delete from public.pr_requests where created_by = 'demo@seed' or item like '%(demo)';

-- Inventory (movements cascade with items)
delete from public.inv_items where created_by = 'demo@seed' or code like 'DEMO-%';

-- HR (pay, attendance, extras, loans, loan payments, payroll cascade with employees)
delete from public.hr_employees where code like 'DEMO-%';
delete from public.hr_holidays  where name like '%(demo)';

-- Rework Digital
delete from public.rework_requests where created_by = 'demo@seed';

-- Demo users (access rows cascade with app_users)
delete from public.app_users where email like '%.demo@mhlive.in';
delete from auth.users       where email like '%.demo@mhlive.in';

commit;

-- Optional: restart the numbering (L-0001, PR-0001, RW-0001 …) only if the
-- tables are now empty. Check the sequence names first with:
--   select sequencename from pg_sequences where schemaname = 'public';
