-- Customer Master: one record per customer with a short unique PREFIX (2-4 letters).
-- Leads pick a customer; everything after the lead (projects, project codes) carries only the prefix.

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  prefix text not null,
  company_name text not null,
  contact_name text, designation text, phone text, email text, alt_contact text, website text,
  country text, state text, city text, pincode text, address text,
  gst_number text, pan text,
  segment text, customer_type text, status text not null default 'Active',
  payment_terms text, currency text not null default 'INR',
  source text, remarks text,
  created_by text, created_at timestamptz not null default now(),
  updated_by text, updated_at timestamptz,
  constraint customers_prefix_chk check (prefix ~ '^[A-Z]{2,4}$'),
  constraint customers_status_chk check (status in ('Active','Prospect','Inactive')),
  constraint customers_currency_chk check (currency in ('INR','USD'))
);
create unique index if not exists customers_prefix_uq on public.customers (prefix);
create unique index if not exists customers_company_uq on public.customers (lower(trim(company_name)));

-- editable dropdowns for the customer form (segment, customer type, payment terms)
create table if not exists public.cust_lists (
  id uuid primary key default gen_random_uuid(),
  kind text not null, name text not null, active boolean not null default true, sort int default 100,
  created_by text, created_at timestamptz default now()
);
create unique index if not exists cust_lists_kind_name on public.cust_lists (kind, lower(trim(name)));

-- links
alter table public.crm_leads add column if not exists customer_id uuid references public.customers(id) on delete set null;
alter table public.crm_leads add column if not exists customer_prefix text;
alter table public.pm_projects add column if not exists customer_id uuid references public.customers(id) on delete set null;
create index if not exists crm_leads_customer_idx on public.crm_leads (customer_id);
create index if not exists pm_projects_customer_idx on public.pm_projects (customer_id);

-- rules kept in the database: prefix upper-case and fixed once used (portal admin may change it; links follow)
create or replace function internal.customers_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.prefix := upper(trim(new.prefix));
  new.company_name := trim(new.company_name);
  if new.gst_number is not null then new.gst_number := nullif(upper(regexp_replace(new.gst_number, '\s+', '', 'g')), ''); end if;
  if new.gst_number is not null and new.gst_number !~ '^[0-9A-Z]{15}$' then raise exception 'GST number should be 15 letters / digits.'; end if;
  if tg_op = 'INSERT' then
    new.created_by := coalesce(nullif(public.my_email(), ''), new.created_by); new.created_at := now();
  else
    new.created_by := old.created_by; new.created_at := old.created_at;
    if new.prefix <> old.prefix and not public.is_portal_admin() then raise exception 'Only the admin can change a customer prefix.'; end if;
    new.updated_by := public.my_email(); new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists customers_before on public.customers;
create trigger customers_before before insert or update on public.customers for each row execute function internal.customers_before();

create or replace function internal.customers_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.prefix is distinct from old.prefix or new.company_name is distinct from old.company_name then
    update public.crm_leads set customer_prefix = new.prefix, company = new.company_name where customer_id = new.id;
    update public.pm_projects set customer = new.prefix where customer_id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists customers_after on public.customers;
create trigger customers_after after update on public.customers for each row execute function internal.customers_after();

-- leads: picking a customer fills company + prefix
create or replace function internal.crm_lead_customer() returns trigger language plpgsql security definer set search_path = public as $$
declare c public.customers;
begin
  if new.customer_id is not null then
    select * into c from public.customers where id = new.customer_id;
    if c.id is not null then new.company := c.company_name; new.customer_prefix := c.prefix; end if;
  else
    new.customer_prefix := null;
  end if;
  return new;
end $$;
drop trigger if exists crm_lead_customer on public.crm_leads;
create trigger crm_lead_customer before insert or update of customer_id, company on public.crm_leads for each row execute function internal.crm_lead_customer();

-- access
alter table public.customers enable row level security;
alter table public.cust_lists enable row level security;
grant select, insert, update, delete on public.customers, public.cust_lists to authenticated;
create or replace function public.cust_can_read() returns boolean language sql stable security definer set search_path = public as $$
  select public.has_any_tab('customers', array['dash','list','new']) or public.mod_role('crm') is not null or public.mod_role('projects') is not null
$$;
create or replace function public.cust_can_add() returns boolean language sql stable security definer set search_path = public as $$
  select public.can_write('customers', array['list','new']) or public.can_write('crm', array['new','leads'])
$$;
revoke all on function public.cust_can_read(), public.cust_can_add() from public, anon;
grant execute on function public.cust_can_read(), public.cust_can_add() to authenticated;

drop policy if exists customers_read on public.customers;
drop policy if exists customers_ins on public.customers;
drop policy if exists customers_upd on public.customers;
drop policy if exists customers_del on public.customers;
create policy customers_read on public.customers for select to authenticated using (public.cust_can_read());
create policy customers_ins on public.customers for insert to authenticated with check (public.cust_can_add());
create policy customers_upd on public.customers for update to authenticated using (public.can_write('customers', array['list','new'])) with check (public.can_write('customers', array['list','new']));
create policy customers_del on public.customers for delete to authenticated using (public.is_portal_admin());
drop policy if exists cust_lists_read on public.cust_lists;
drop policy if exists cust_lists_ins on public.cust_lists;
drop policy if exists cust_lists_upd on public.cust_lists;
create policy cust_lists_read on public.cust_lists for select to authenticated using (public.cust_can_read());
create policy cust_lists_ins on public.cust_lists for insert to authenticated with check (public.cust_can_add());
create policy cust_lists_upd on public.cust_lists for update to authenticated using (public.cust_can_add()) with check (public.cust_can_add());

-- seed dropdowns
insert into public.cust_lists(kind, name, sort, created_by) values
  ('segment','EMS',1,'system'),('segment','Design',2,'system'),('segment','Manufacturing',3,'system'),('segment','Aviation',4,'system'),
  ('segment','Automotive',5,'system'),('segment','Defence',6,'system'),('segment','Medical',7,'system'),('segment','Railways',8,'system'),
  ('segment','Power electronics',9,'system'),('segment','Industrial automation',10,'system'),('segment','Consumer electronics',11,'system'),
  ('segment','Telecom',12,'system'),('segment','Energy / Solar / EV',13,'system'),('segment','Education / R&D',14,'system'),
  ('customer_type','OEM',1,'system'),('customer_type','EMS provider',2,'system'),('customer_type','Design house',3,'system'),
  ('customer_type','Distributor / Reseller',4,'system'),('customer_type','End user',5,'system'),('customer_type','Government / PSU',6,'system'),
  ('payment_terms','100% advance',1,'system'),('payment_terms','50% advance, 50% before dispatch',2,'system'),('payment_terms','30 days credit',3,'system'),
  ('payment_terms','45 days credit',4,'system'),('payment_terms','60 days credit',5,'system'),('payment_terms','Against delivery',6,'system')
on conflict do nothing;

-- the portal tile + tabs
insert into public.modules(slug, name, description, path, tag, color, roles, active, sort, tabs) values
  ('customers', 'Customer Master', 'Customer creation: prefix code, segment, contacts, GST – linked to leads and projects', '/customers/', 'CUS', 'green',
   array['admin','editor','viewer'], true, 3,
   '[{"key":"dash","label":"Dashboard"},{"key":"list","label":"Customers"},{"key":"new","label":"New Customer"}]'::jsonb)
on conflict (slug) do nothing;

-- applied as migrations "customer_master" and "customer_links_project_agent":
-- crm_quote_to_project puts only the customer prefix (and customer_id) on the project;
-- internal.pm_project_customer() sets pm_projects.customer = prefix when a customer is picked;
-- agent_schema() lists the customers table for the Microhub Agent.
