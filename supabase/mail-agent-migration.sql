-- Mail Management with AI + Microhub Agent. Applied as migration "mail_management_and_agent".

-- 1. module tile -----------------------------------------------------------------
insert into public.modules(slug, name, description, path, tag, color, roles, tabs, active, sort)
values ('mail', 'Mail Management with AI', 'Inbox, sent mail and AI assistant: leads, quotations, POs sorted for you', '/mail/', 'AI', 'blue',
  array['admin','editor','viewer'],
  '[{"key":"mailbox","label":"Mailbox"},{"key":"pipeline","label":"Closing chance"},{"key":"contacts","label":"Contacts sheet"}]'::jsonb,
  true, 80)
on conflict (slug) do nothing;

-- 2. reading mail (IMAP) settings on the email accounts ------------------------------
alter table public.mail_accounts add column if not exists imap_host text not null default '';
alter table public.mail_accounts add column if not exists read_inbox boolean not null default true;
update public.mail_accounts set imap_host = case
  when smtp_host = 'smtp.gmail.com' then 'imap.gmail.com'
  when smtp_host = 'smtpout.secureserver.net' then 'imap.secureserver.net'
  else regexp_replace(smtp_host, '^smtp', 'imap') end
where imap_host = '';
grant select (imap_host, read_inbox) on public.mail_accounts to authenticated;
alter policy mail_accounts_read on public.mail_accounts
  using (public.is_portal_admin() or (not removed and active and (public.has_any_tab('cards', array['mail','reports']) or public.has_any_tab('mail', array['mailbox','pipeline','contacts']))));

drop function if exists public.admin_save_mail_account(uuid, text, text, text, text, int, text, boolean, boolean);
create or replace function public.admin_save_mail_account(p_id uuid, p_label text, p_from_name text, p_email text, p_host text, p_port int,
  p_password text, p_active boolean, p_default boolean, p_imap_host text default '', p_read_inbox boolean default true)
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.mail_accounts; pw text := replace(coalesce(p_password, ''), ' ', ''); ih text := lower(trim(coalesce(p_imap_host, '')));
begin
  if not public.is_portal_admin() then raise exception 'Admins only.'; end if;
  p_email := lower(trim(coalesce(p_email, '')));
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address.'; end if;
  if trim(coalesce(p_label, '')) = '' then p_label := p_email; end if;
  if coalesce(trim(p_host), '') = '' then p_host := 'smtp.gmail.com'; end if;
  if p_port is null or p_port not in (465, 2465) then raise exception 'Use port 465 (SSL). Gmail, Google Workspace, Zoho and most hosting mail support it.'; end if;
  if ih = '' then
    ih := case when p_host = 'smtp.gmail.com' then 'imap.gmail.com' when p_host = 'smtpout.secureserver.net' then 'imap.secureserver.net'
               else regexp_replace(trim(p_host), '^smtp', 'imap') end;
  end if;
  if p_id is null then
    if pw = '' then raise exception 'Enter the app password.'; end if;
    insert into public.mail_accounts(label, from_name, email, smtp_host, smtp_port, imap_host, read_inbox, active, updated_by)
      values (trim(p_label), trim(coalesce(p_from_name, '')), p_email, trim(p_host), p_port, ih, coalesce(p_read_inbox, true), coalesce(p_active, true), public.my_email()) returning * into a;
  else
    update public.mail_accounts set label = trim(p_label), from_name = trim(coalesce(p_from_name, '')), email = p_email, smtp_host = trim(p_host),
      smtp_port = p_port, imap_host = ih, read_inbox = coalesce(p_read_inbox, true), active = coalesce(p_active, true), updated_at = now(), updated_by = public.my_email()
      where id = p_id and not removed returning * into a;
    if a.id is null then raise exception 'Account not found.'; end if;
  end if;
  if pw <> '' then
    if a.secret_id is null then
      a.secret_id := vault.create_secret(pw, 'mail_pass_' || a.id::text, 'App password for ' || p_email);
    else
      perform vault.update_secret(a.secret_id, pw);
    end if;
    update public.mail_accounts set secret_id = a.secret_id, pass_set = true where id = a.id;
  end if;
  if coalesce(p_default, false) or not exists (select 1 from public.mail_accounts where is_default and not removed and id <> a.id) then
    update public.mail_accounts set is_default = (id = a.id) where not removed;
  end if;
  return a.id;
end $$;
revoke all on function public.admin_save_mail_account(uuid, text, text, text, text, int, text, boolean, boolean, text, boolean) from public, anon;
grant execute on function public.admin_save_mail_account(uuid, text, text, text, text, int, text, boolean, boolean, text, boolean) to authenticated;

create or replace function public.admin_integrations() returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.is_portal_admin() then raise exception 'Admins only.'; end if;
  return json_build_object(
    'openai', (select json_build_object('set', secret_id is not null and hint <> '', 'hint', hint, 'model', coalesce(info->>'model','gpt-4o-mini'),
               'about', coalesce(info->>'about',''), 'updated_at', updated_at, 'updated_by', updated_by) from internal.integrations where key = 'openai'),
    'accounts', coalesce((select json_agg(json_build_object('id', id, 'label', label, 'from_name', from_name, 'email', email, 'smtp_host', smtp_host,
               'smtp_port', smtp_port, 'imap_host', imap_host, 'read_inbox', read_inbox, 'is_default', is_default, 'active', active, 'pass_set', pass_set,
               'updated_at', updated_at, 'updated_by', updated_by) order by label)
               from public.mail_accounts where not removed), '[]'::json));
end $$;

create or replace function public.server_mail_account(p_id uuid) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('id', a.id, 'from_name', a.from_name, 'email', a.email, 'host', a.smtp_host, 'port', a.smtp_port,
    'imap_host', a.imap_host, 'read_inbox', a.read_inbox, 'active', a.active, 'password', s.decrypted_secret)
  from public.mail_accounts a join vault.decrypted_secrets s on s.id = a.secret_id where a.id = p_id and a.pass_set and not a.removed;
$$;
revoke all on function public.server_mail_account(uuid) from public, anon, authenticated;
grant execute on function public.server_mail_account(uuid) to service_role;

-- 3. synced mail -------------------------------------------------------------------------
create table if not exists public.mail_sync_state (
  account_id uuid not null references public.mail_accounts(id) on delete cascade,
  folder text not null,                 -- 'inbox' | 'sent'
  mailbox_path text not null default '',
  uidvalidity bigint,
  last_uid bigint not null default 0,
  last_sync timestamptz,
  last_error text not null default '',
  primary key (account_id, folder)
);
alter table public.mail_sync_state enable row level security;   -- server only
revoke all on public.mail_sync_state from anon, authenticated;

create table if not exists public.mail_messages (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.mail_accounts(id) on delete cascade,
  folder text not null check (folder in ('inbox','sent')),
  uid bigint,
  message_id text not null default '',
  in_reply_to text not null default '',
  refs text not null default '',
  thread_key text not null default '',
  from_email text not null default '',
  from_name text not null default '',
  to_emails text[] not null default '{}',
  cc_emails text[] not null default '{}',
  subject text not null default '',
  sent_at timestamptz,
  snippet text not null default '',
  body_text text not null default '',
  attachments jsonb not null default '[]',   -- [{part, name, size, type}] or [{path, name, size, type}] for portal-sent
  is_read boolean not null default false,
  starred boolean not null default false,
  done boolean not null default false,
  ai_status text not null default 'pending' check (ai_status in ('pending','done','skipped','error')),
  category text not null default '',
  summary text not null default '',
  lead_score int,
  next_action text not null default '',
  contact jsonb not null default '{}',
  sent_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists mail_messages_uid on public.mail_messages(account_id, folder, uid) where uid is not null;
create index if not exists mail_messages_msgid on public.mail_messages(account_id, message_id);
create index if not exists mail_messages_date on public.mail_messages(sent_at desc);
create index if not exists mail_messages_thread on public.mail_messages(thread_key);
create index if not exists mail_messages_pending on public.mail_messages(ai_status) where ai_status = 'pending';
alter table public.mail_messages enable row level security;
revoke all on public.mail_messages from anon, authenticated;
grant select on public.mail_messages to authenticated;
grant update (is_read, starred, done, category, lead_score, next_action) on public.mail_messages to authenticated;
create policy mail_messages_read on public.mail_messages for select to authenticated
  using (public.has_any_tab('mail', array['mailbox','pipeline','contacts']));
create policy mail_messages_update on public.mail_messages for update to authenticated
  using (public.has_any_tab('mail', array['mailbox','pipeline'])) with check (public.has_any_tab('mail', array['mailbox','pipeline']));

create table if not exists public.mail_contacts (
  email text primary key,
  name text not null default '',
  designation text not null default '',
  company text not null default '',
  phone text not null default '',
  mobile text not null default '',
  website text not null default '',
  address text not null default '',
  category text not null default '',
  lead_score int,
  mails_in int not null default 0,
  mails_out int not null default 0,
  first_seen timestamptz,
  last_seen timestamptz,
  notes text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.mail_contacts enable row level security;
revoke all on public.mail_contacts from anon, authenticated;
grant select on public.mail_contacts to authenticated;
grant update (name, designation, company, phone, mobile, website, address, notes) on public.mail_contacts to authenticated;
create policy mail_contacts_read on public.mail_contacts for select to authenticated using (public.has_any_tab('mail', array['mailbox','pipeline','contacts']));
create policy mail_contacts_update on public.mail_contacts for update to authenticated
  using (public.can_write('mail', array['mailbox','contacts'])) with check (public.can_write('mail', array['mailbox','contacts']));

-- merge contact details found by the AI (only fills / improves, never blanks a field)
create or replace function public.server_merge_contact(p_email text, p_c jsonb, p_category text, p_score int, p_seen timestamptz, p_in int, p_out int)
returns void language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return; end if;
  insert into public.mail_contacts(email, first_seen, last_seen) values (e, p_seen, p_seen) on conflict (email) do nothing;
  update public.mail_contacts set
    name = coalesce(nullif(left(trim(p_c->>'name'), 120), ''), name),
    designation = coalesce(nullif(left(trim(p_c->>'designation'), 120), ''), designation),
    company = coalesce(nullif(left(trim(p_c->>'company'), 160), ''), company),
    phone = coalesce(nullif(left(trim(p_c->>'phone'), 60), ''), phone),
    mobile = coalesce(nullif(left(trim(p_c->>'mobile'), 60), ''), mobile),
    website = coalesce(nullif(left(trim(p_c->>'website'), 160), ''), website),
    address = coalesce(nullif(left(trim(p_c->>'address'), 300), ''), address),
    category = coalesce(nullif(p_category, ''), category),
    lead_score = coalesce(p_score, lead_score),
    mails_in = mails_in + coalesce(p_in, 0), mails_out = mails_out + coalesce(p_out, 0),
    first_seen = least(coalesce(first_seen, p_seen), coalesce(p_seen, first_seen)),
    last_seen = greatest(coalesce(last_seen, p_seen), coalesce(p_seen, last_seen)),
    updated_at = now()
  where email = e;
end $$;
revoke all on function public.server_merge_contact(text, jsonb, text, int, timestamptz, int, int) from public, anon, authenticated;
grant execute on function public.server_merge_contact(text, jsonb, text, int, timestamptz, int, int) to service_role;

-- compose drafts (team drafts, shown under Drafts)
create table if not exists public.mail_compose (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.mail_accounts(id) on delete set null,
  to_emails text[] not null default '{}',
  cc_emails text[] not null default '{}',
  subject text not null default '',
  body text not null default '',
  reply_to uuid references public.mail_messages(id) on delete set null,
  attachments jsonb not null default '[]',
  created_by text not null default public.my_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger mail_compose_touch before update on public.mail_compose for each row execute function internal.touch();
select internal.make_policies('mail_compose', 'mail', array['mailbox'], array['mailbox'], array['mailbox'], null);
create policy mail_compose_delete on public.mail_compose for delete to authenticated using (public.can_write('mail', array['mailbox']));

-- attachments uploaded for portal-sent mail
insert into storage.buckets(id, name, public, file_size_limit) values ('mail-files', 'mail-files', false, 15728640) on conflict (id) do nothing;
create policy mail_files_read on storage.objects for select to authenticated using (bucket_id = 'mail-files' and public.has_any_tab('mail', array['mailbox']));
create policy mail_files_upload on storage.objects for insert to authenticated with check (bucket_id = 'mail-files' and public.can_write('mail', array['mailbox']));

create or replace function public.mail_setup() returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'ai', coalesce((select secret_id is not null and hint <> '' from internal.integrations where key = 'openai'), false),
    'accounts', coalesce((select json_agg(json_build_object('id', a.id, 'label', a.label, 'email', a.email, 'is_default', a.is_default,
        'last_sync', s.last_sync, 'last_error', coalesce(s.last_error, '')) order by a.label)
      from public.mail_accounts a left join public.mail_sync_state s on s.account_id = a.id and s.folder = 'inbox'
      where a.active and not a.removed and a.pass_set and a.read_inbox), '[]'::json),
    'pending', (select count(*) from public.mail_messages where ai_status = 'pending'))
  where public.has_any_tab('mail', array['mailbox','pipeline','contacts']);
$$;
revoke all on function public.mail_setup() from public, anon;
grant execute on function public.mail_setup() to authenticated;

-- 4. Microhub Agent ----------------------------------------------------------------------
-- tables the agent may read / propose changes to, for the modules this user can open
create or replace function public.agent_schema() returns json language sql stable security definer set search_path = public as $$
  with allowed(module, tbl) as (values
    ('pogopin','pins'),('pogopin','log'),
    ('crm','crm_leads'),('crm','crm_products'),('crm','crm_lead_updates'),
    ('pr','pr_requests'),('pr','pr_settings'),
    ('inventory','inv_items'),('inventory','inv_movements'),
    ('hr','hr_employees'),('hr','hr_pay'),('hr','hr_attendance'),('hr','hr_holidays'),('hr','hr_extras'),('hr','hr_loans'),('hr','hr_loan_payments'),('hr','hr_payroll'),('hr','hr_settings'),
    ('rework','rework_requests'),('rework','rework_master'),('rework','rework_settings'),
    ('cards','card_leads'),('cards','card_drafts'),('cards','card_mail_log'),
    ('mail','mail_messages'),('mail','mail_contacts'),('mail','mail_compose'))
  select coalesce(json_agg(json_build_object('module', a.module, 'module_name', d.name, 'role', public.mod_role(a.module), 'table', a.tbl,
    'columns', (select json_agg(c.column_name || ' ' || c.data_type order by c.ordinal_position) from information_schema.columns c
                where c.table_schema = 'public' and c.table_name = a.tbl and c.column_name not in ('secret_id','body_text'))) order by d.sort, a.tbl), '[]'::json)
  from allowed a join public.modules d on d.slug = a.module
  where public.mod_role(a.module) is not null;
$$;
revoke all on function public.agent_schema() from public, anon;
grant execute on function public.agent_schema() to authenticated;

create table if not exists public.agent_actions (
  id uuid primary key default gen_random_uuid(),
  email text not null default public.my_email(),
  module text not null default '',
  question text not null default '',
  table_name text not null,
  action text not null check (action in ('insert','update','delete')),
  row_id text not null default '',
  change jsonb not null default '{}',
  summary text not null default '',
  status text not null check (status in ('done','failed','rejected')),
  error text not null default '',
  created_at timestamptz not null default now()
);
alter table public.agent_actions enable row level security;
revoke all on public.agent_actions from anon, authenticated;
grant select, insert on public.agent_actions to authenticated;
create policy agent_actions_read on public.agent_actions for select to authenticated using (email = public.my_email() or public.is_portal_admin());
create policy agent_actions_insert on public.agent_actions for insert to authenticated with check (email = public.my_email());
