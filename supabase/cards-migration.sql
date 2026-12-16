-- Card Scanner (Lead Management) + Integrations (OpenAI key, email accounts)
-- Applied to the live project as migration "card_scanner". Kept here for reference.

-- 1. module tile -------------------------------------------------------------
insert into public.modules(slug, name, description, path, tag, color, roles, tabs, active, sort)
values ('cards', 'Card Scanner (Lead Management)', 'Scan visiting cards, keep leads, send emails', '/cards/', 'CS', 'teal',
  array['admin','editor','viewer'],
  '[{"key":"scan","label":"Scan Card"},{"key":"leads","label":"Leads"},{"key":"mail","label":"Send Mail"},{"key":"reports","label":"Mail Report"}]'::jsonb,
  true, 70)
on conflict (slug) do nothing;

-- 2. secrets (kept in Supabase Vault, encrypted; never readable from the browser) --
create table if not exists internal.integrations (
  key text primary key,                -- 'openai'
  secret_id uuid,                      -- vault secret
  hint text not null default '',       -- e.g. sk-...AbCd
  info jsonb not null default '{}',    -- {model, about}
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
revoke all on internal.integrations from public, anon, authenticated;

create table if not exists public.mail_accounts (
  id uuid primary key default gen_random_uuid(),
  label text not null,                 -- shown to users, e.g. "Sales - Microhub"
  from_name text not null default '',
  email text not null,
  smtp_host text not null default 'smtp.gmail.com',
  smtp_port int not null default 465,
  is_default boolean not null default false,
  active boolean not null default true,
  removed boolean not null default false,
  pass_set boolean not null default false,
  secret_id uuid,
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
alter table public.mail_accounts enable row level security;
grant select (id, label, from_name, email, smtp_host, smtp_port, is_default, active, removed, pass_set, updated_at, updated_by) on public.mail_accounts to authenticated;
create policy mail_accounts_read on public.mail_accounts for select to authenticated
  using (public.is_portal_admin() or (not removed and active and public.has_any_tab('cards', array['mail','reports'])));

-- 3. leads ---------------------------------------------------------------------
create sequence if not exists public.card_lead_seq;
create table if not exists public.card_leads (
  id uuid primary key default gen_random_uuid(),
  lead_no text unique,
  company text not null default '',
  contact_name text not null default '',
  designation text not null default '',
  mobiles text[] not null default '{}',
  phones text[] not null default '{}',
  emails text[] not null default '{}',
  website text not null default '',
  address text not null default '',
  city text not null default '',
  state text not null default '',
  country text not null default '',
  pincode text not null default '',
  gst text not null default '',
  products text not null default '',
  event text not null default '',
  lead_status text not null default 'New' check (lead_status in ('New','Contacted','Interested','Not interested','Converted')),
  notes text not null default '',
  raw_text text not null default '',
  front_path text,
  back_path text,
  created_by text not null default public.my_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create or replace function internal.card_lead_before() returns trigger language plpgsql set search_path = public as $$
declare clean text[];
begin
  if tg_op = 'INSERT' then
    new.lead_no := 'CL-' || lpad(nextval('public.card_lead_seq')::text, 4, '0');
    new.created_by := coalesce(nullif(public.my_email(), ''), new.created_by);
    new.created_at := now();
  else
    new.lead_no := old.lead_no; new.created_by := old.created_by; new.created_at := old.created_at;
  end if;
  select coalesce(array_agg(distinct e), '{}') into clean from (select lower(trim(x)) e from unnest(new.emails) x) s where e ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
  new.emails := clean;
  select coalesce(array_agg(x order by o), '{}') into clean from (select trim(x) x, min(o) o from unnest(new.mobiles) with ordinality u(x, o) where trim(x) <> '' group by trim(x)) s;
  new.mobiles := clean;
  select coalesce(array_agg(x order by o), '{}') into clean from (select trim(x) x, min(o) o from unnest(new.phones) with ordinality u(x, o) where trim(x) <> '' group by trim(x)) s;
  new.phones := clean;
  if trim(new.company) = '' and trim(new.contact_name) = '' then raise exception 'Enter at least the company or the person name.'; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger card_leads_before before insert or update on public.card_leads for each row execute function internal.card_lead_before();
select internal.make_policies('card_leads', 'cards', array['scan','leads','mail','reports'], array['scan','leads'], array['scan','leads'], array['leads']);

-- 4. mail drafts ---------------------------------------------------------------
create table if not exists public.card_drafts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  subject text not null default '',
  body text not null default '',
  attachments jsonb not null default '[]',   -- [{path, name, size, type}]
  created_by text not null default public.my_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger card_drafts_touch before update on public.card_drafts for each row execute function internal.touch();
select internal.make_policies('card_drafts', 'cards', array['mail','reports'], array['mail'], array['mail'], null);
create policy card_drafts_delete on public.card_drafts for delete to authenticated using (public.can_write('cards', array['mail']));

-- 5. mail log (status is set by the server only) --------------------------------
create table if not exists public.card_mail_log (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  lead_id uuid references public.card_leads(id) on delete set null,
  draft_id uuid references public.card_drafts(id) on delete set null,
  account_id uuid references public.mail_accounts(id) on delete set null,
  lead_no text not null default '',
  lead_name text not null default '',
  company text not null default '',
  to_emails text[] not null default '{}',
  subject text not null default '',
  status text not null default 'Queued' check (status in ('Queued','Sending','Sent','Failed','No email')),
  error text not null default '',
  sent_at timestamptz,
  created_by text not null default public.my_email(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists card_mail_log_lead on public.card_mail_log(lead_id);
create index if not exists card_mail_log_batch on public.card_mail_log(batch_id);
create or replace function internal.card_mail_before() returns trigger language plpgsql set search_path = public as $$
declare l public.card_leads; d public.card_drafts;
begin
  -- anything coming from a signed-in user starts as Queued; only the mail server function changes it
  select * into l from public.card_leads where id = new.lead_id;
  if l.id is null then raise exception 'Lead not found.'; end if;
  select * into d from public.card_drafts where id = new.draft_id;
  if d.id is null then raise exception 'Choose a saved draft.'; end if;
  if not exists (select 1 from public.mail_accounts where id = new.account_id and active and not removed and pass_set) then
    raise exception 'Choose an email account that is set up in Administration > Integrations.';
  end if;
  new.lead_no := l.lead_no; new.lead_name := l.contact_name; new.company := l.company;
  new.to_emails := l.emails; new.subject := d.subject;
  new.status := case when coalesce(array_length(l.emails, 1), 0) = 0 then 'No email' else 'Queued' end;
  new.error := case when new.status = 'No email' then 'No email ID on this lead' else '' end;
  new.sent_at := null; new.created_by := public.my_email(); new.created_at := now(); new.updated_at := now();
  return new;
end $$;
create trigger card_mail_log_before before insert on public.card_mail_log for each row execute function internal.card_mail_before();
alter table public.card_mail_log enable row level security;
grant select, insert, delete on public.card_mail_log to authenticated;
create policy card_mail_log_read on public.card_mail_log for select to authenticated using (public.has_any_tab('cards', array['mail','reports','leads']));
create policy card_mail_log_insert on public.card_mail_log for insert to authenticated with check (public.can_write('cards', array['mail']));
create policy card_mail_log_delete on public.card_mail_log for delete to authenticated using (public.can_delete('cards', array['mail','reports']));

-- 6. admin functions for Integrations ---------------------------------------------
create or replace function public.admin_integrations() returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.is_portal_admin() then raise exception 'Admins only.'; end if;
  return json_build_object(
    'openai', (select json_build_object('set', secret_id is not null and hint <> '', 'hint', hint, 'model', coalesce(info->>'model','gpt-4o-mini'),
               'about', coalesce(info->>'about',''), 'updated_at', updated_at, 'updated_by', updated_by) from internal.integrations where key = 'openai'),
    'accounts', coalesce((select json_agg(json_build_object('id', id, 'label', label, 'from_name', from_name, 'email', email, 'smtp_host', smtp_host,
               'smtp_port', smtp_port, 'is_default', is_default, 'active', active, 'pass_set', pass_set, 'updated_at', updated_at, 'updated_by', updated_by) order by label)
               from public.mail_accounts where not removed), '[]'::json));
end $$;

create or replace function public.admin_set_openai(p_key text, p_model text, p_about text) returns void language plpgsql security definer set search_path = public as $$
declare r internal.integrations; k text := trim(coalesce(p_key, ''));
begin
  if not public.is_portal_admin() then raise exception 'Admins only.'; end if;
  if coalesce(trim(p_model), '') = '' then p_model := 'gpt-4o-mini'; end if;
  insert into internal.integrations(key) values ('openai') on conflict (key) do nothing;
  select * into r from internal.integrations where key = 'openai';
  if k <> '' then
    if k !~ '^sk-[A-Za-z0-9_\-]{20,}$' then raise exception 'That does not look like an OpenAI API key (it starts with sk-).'; end if;
    if r.secret_id is null then
      r.secret_id := vault.create_secret(k, 'openai_api_key', 'OpenAI key for Card Scanner');
    else
      perform vault.update_secret(r.secret_id, k);
    end if;
    update internal.integrations set secret_id = r.secret_id, hint = left(k, 3) || '...' || right(k, 4) where key = 'openai';
  end if;
  update internal.integrations set info = jsonb_build_object('model', trim(p_model), 'about', left(coalesce(p_about, ''), 2000)),
    updated_at = now(), updated_by = public.my_email() where key = 'openai';
end $$;

create or replace function public.admin_clear_openai() returns void language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if not public.is_portal_admin() then raise exception 'Admins only.'; end if;
  select secret_id into sid from internal.integrations where key = 'openai';
  if sid is not null then perform vault.update_secret(sid, 'removed'); end if;
  update internal.integrations set hint = '', updated_at = now(), updated_by = public.my_email() where key = 'openai';
end $$;

create or replace function public.admin_save_mail_account(p_id uuid, p_label text, p_from_name text, p_email text, p_host text, p_port int,
  p_password text, p_active boolean, p_default boolean) returns uuid language plpgsql security definer set search_path = public as $$
declare a public.mail_accounts; pw text := replace(coalesce(p_password, ''), ' ', '');
begin
  if not public.is_portal_admin() then raise exception 'Admins only.'; end if;
  p_email := lower(trim(coalesce(p_email, '')));
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address.'; end if;
  if trim(coalesce(p_label, '')) = '' then p_label := p_email; end if;
  if coalesce(trim(p_host), '') = '' then p_host := 'smtp.gmail.com'; end if;
  if p_port is null or p_port not in (465, 2465) then raise exception 'Use port 465 (SSL). Gmail, Google Workspace, Zoho and most hosting mail support it.'; end if;
  if p_id is null then
    if pw = '' then raise exception 'Enter the app password.'; end if;
    insert into public.mail_accounts(label, from_name, email, smtp_host, smtp_port, active, updated_by)
      values (trim(p_label), trim(coalesce(p_from_name, '')), p_email, trim(p_host), p_port, coalesce(p_active, true), public.my_email()) returning * into a;
  else
    update public.mail_accounts set label = trim(p_label), from_name = trim(coalesce(p_from_name, '')), email = p_email, smtp_host = trim(p_host),
      smtp_port = p_port, active = coalesce(p_active, true), updated_at = now(), updated_by = public.my_email()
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

create or replace function public.admin_remove_mail_account(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if not public.is_portal_admin() then raise exception 'Admins only.'; end if;
  select secret_id into sid from public.mail_accounts where id = p_id;
  if sid is not null then perform vault.update_secret(sid, 'removed'); end if;
  update public.mail_accounts set removed = true, active = false, is_default = false, pass_set = false, updated_at = now(), updated_by = public.my_email() where id = p_id;
end $$;

-- what a Card Scanner user may know (no secrets)
create or replace function public.cards_setup() returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'ai', coalesce((select secret_id is not null and hint <> '' from internal.integrations where key = 'openai'), false),
    'model', coalesce((select info->>'model' from internal.integrations where key = 'openai'), 'gpt-4o-mini'),
    'accounts', (select count(*) from public.mail_accounts where active and not removed and pass_set))
  where public.has_any_tab('cards', array['scan','leads','mail','reports']);
$$;

-- for the server functions only (service role)
create or replace function public.server_openai() returns json language sql stable security definer set search_path = public as $$
  select json_build_object('key', s.decrypted_secret, 'model', coalesce(i.info->>'model', 'gpt-4o-mini'), 'about', coalesce(i.info->>'about', ''))
  from internal.integrations i join vault.decrypted_secrets s on s.id = i.secret_id where i.key = 'openai' and i.hint <> '';
$$;
create or replace function public.server_mail_account(p_id uuid) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('id', a.id, 'from_name', a.from_name, 'email', a.email, 'host', a.smtp_host, 'port', a.smtp_port, 'password', s.decrypted_secret)
  from public.mail_accounts a join vault.decrypted_secrets s on s.id = a.secret_id where a.id = p_id and a.pass_set and not a.removed;
$$;
revoke all on function public.server_openai() from public, anon, authenticated;
revoke all on function public.server_mail_account(uuid) from public, anon, authenticated;
grant execute on function public.server_openai() to service_role;
grant execute on function public.server_mail_account(uuid) to service_role;
revoke all on function public.admin_integrations() from public, anon;
revoke all on function public.admin_set_openai(text, text, text) from public, anon;
revoke all on function public.admin_clear_openai() from public, anon;
revoke all on function public.admin_save_mail_account(uuid, text, text, text, text, int, text, boolean, boolean) from public, anon;
revoke all on function public.admin_remove_mail_account(uuid) from public, anon;
revoke all on function public.cards_setup() from public, anon;
grant execute on function public.admin_integrations(), public.admin_set_openai(text, text, text), public.admin_clear_openai(),
  public.admin_save_mail_account(uuid, text, text, text, text, int, text, boolean, boolean), public.admin_remove_mail_account(uuid), public.cards_setup() to authenticated;

-- 7. storage: card photos and mail attachments (private) ---------------------------
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('card-images', 'card-images', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
insert into storage.buckets(id, name, public, file_size_limit)
values ('card-mail-files', 'card-mail-files', false, 10485760)
on conflict (id) do nothing;
create policy card_images_read on storage.objects for select to authenticated
  using (bucket_id = 'card-images' and public.has_any_tab('cards', array['scan','leads','mail','reports']));
create policy card_images_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'card-images' and public.can_write('cards', array['scan','leads']));
create policy card_files_read on storage.objects for select to authenticated
  using (bucket_id = 'card-mail-files' and public.has_any_tab('cards', array['mail']));
create policy card_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'card-mail-files' and public.can_write('cards', array['mail']));

-- (later) Sales CRM: editable "Handled by" list, applied as migration "crm_people_list".
-- Table public.crm_people(name unique, active); anyone who can enter leads may add, rename or hide;
-- seeded with the names already used on leads (leads themselves unchanged).
