-- CNC Cutting Queue R1.5 – Standard Parts library
-- A standard part: code (STD-001…), category, name, material, thickness, size, pieces per batch, time, its cutting file, pieces in store + min.
-- "Cut" puts it into the cutting queue as a STOCK strip (programming already done – the library file is ready to cut).
-- When that strip's cutting is done, the pieces are added to the part's store quantity.

alter table public.cnc_std alter column program_file drop not null;
alter table public.cnc_std add column if not exists code text;
alter table public.cnc_std add column if not exists category text;
alter table public.cnc_std add column if not exists file_name text;
alter table public.cnc_std add column if not exists file_path text;
alter table public.cnc_std add column if not exists stock_qty numeric not null default 0;
alter table public.cnc_std add column if not exists min_qty numeric not null default 0;
alter table public.cnc_std add column if not exists updated_at timestamptz default now();
create unique index if not exists cnc_std_code on public.cnc_std (code) where code is not null;
create sequence if not exists public.cnc_std_seq;

alter table public.cnc_uploads add column if not exists std_id uuid references public.cnc_std(id) on delete set null;

alter table public.cnc_lists drop constraint if exists cnc_lists_kind_check;
alter table public.cnc_lists add constraint cnc_lists_kind_check check (kind in ('material','thickness','problem','designer','category'));
insert into public.cnc_lists (kind, name, sort) select 'category', x, i * 10 from unnest(array['Base plate','Top plate','Pressure plate','Probe plate','Spacer','Bracket','Cover','Guide pin plate']) with ordinality t(x, i) on conflict do nothing;

create table if not exists public.cnc_std_moves (
  id bigserial primary key,
  std_id uuid references public.cnc_std(id) on delete cascade,
  at timestamptz not null default now(),
  by_email text, by_name text,
  kind text not null check (kind in ('Cut','Out','Count')),
  qty numeric not null, balance numeric,
  upload_id uuid references public.cnc_uploads(id) on delete set null,
  note text
);
alter table public.cnc_std_moves enable row level security;
drop policy if exists cnc_std_moves_read on public.cnc_std_moves;
create policy cnc_std_moves_read on public.cnc_std_moves for select using (public.cnc_can_read());

-- add / edit a standard part
create or replace function public.cnc_std_save(p jsonb) returns public.cnc_std language plpgsql security definer set search_path = public as $$
declare s public.cnc_std;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Enter the part name.'; end if;
  if coalesce(trim(p->>'material'), '') = '' then raise exception 'Choose the material.'; end if;
  if coalesce(nullif(p->>'thickness', '')::numeric, 0) <= 0 then raise exception 'Choose the thickness.'; end if;
  if nullif(p->>'id', '') is not null then
    update public.cnc_std set name = trim(p->>'name'), category = nullif(trim(p->>'category'), ''), material = trim(p->>'material'), thickness = (p->>'thickness')::numeric,
      size_x = nullif(p->>'size_x', '')::numeric, size_y = nullif(p->>'size_y', '')::numeric, qty = greatest(coalesce(nullif(p->>'qty', '')::int, 1), 1),
      est_min = nullif(p->>'est_min', '')::numeric, notes = nullif(trim(p->>'notes'), ''), min_qty = coalesce(nullif(p->>'min_qty', '')::numeric, 0),
      file_name = coalesce(nullif(p->>'file_name', ''), file_name), file_path = coalesce(nullif(p->>'file_path', ''), file_path),
      program_file = coalesce(nullif(p->>'file_name', ''), program_file), active = coalesce((p->>'active')::boolean, true), updated_at = now()
    where id = (p->>'id')::uuid returning * into s;
    if s.id is null then raise exception 'Part not found.'; end if;
  else
    if coalesce(p->>'file_path', '') = '' then raise exception 'Choose the cutting file of the part.'; end if;
    insert into public.cnc_std (code, category, name, material, thickness, size_x, size_y, qty, est_min, notes, file_name, file_path, program_file, stock_qty, min_qty, created_by)
    values ('STD-' || lpad(nextval('public.cnc_std_seq')::text, 3, '0'), nullif(trim(p->>'category'), ''), trim(p->>'name'), trim(p->>'material'), (p->>'thickness')::numeric,
      nullif(p->>'size_x', '')::numeric, nullif(p->>'size_y', '')::numeric, greatest(coalesce(nullif(p->>'qty', '')::int, 1), 1), nullif(p->>'est_min', '')::numeric, nullif(trim(p->>'notes'), ''),
      p->>'file_name', p->>'file_path', p->>'file_name', coalesce(nullif(p->>'stock_qty', '')::numeric, 0), coalesce(nullif(p->>'min_qty', '')::numeric, 0), public.my_email())
    returning * into s;
  end if;
  if coalesce(trim(p->>'category'), '') <> '' then insert into public.cnc_lists (kind, name, sort, created_by) values ('category', trim(p->>'category'), 500, public.my_email()) on conflict do nothing; end if;
  return s;
end $$;

-- put a standard part into the cutting queue (pieces to cut; default = one batch)
create or replace function public.cnc_std_to_queue(p_std uuid, p_qty int default null, p_need date default null, p_priority text default 'Normal') returns jsonb
language plpgsql security definer set search_path = public as $$
declare s public.cnc_std; u public.cnc_uploads; j public.cnc_jobs; n int; q int; me text;
begin
  perform internal.cnc_need(array['admin','designer','programmer']);
  select * into s from public.cnc_std where id = p_std and active;
  if s.id is null then raise exception 'Standard part not found.'; end if;
  if s.file_path is null then raise exception 'Upload the cutting file of % first (Edit).', s.name; end if;
  me := internal.cnc_me(); q := greatest(coalesce(p_qty, s.qty), 1);
  perform pg_advisory_xact_lock(hashtext('cnc_upload:STOCK'));
  select coalesce(max(nullif(regexp_replace(upload_no, '^.*-F', ''), '')::int), 0) + 1 into n from public.cnc_uploads where project_code = 'STOCK' and upload_no ~ '^STOCK-F[0-9]+$';
  insert into public.cnc_uploads (upload_no, project_code, project_title, file_name, file_path, priority, need_by, notes, uploaded_by, uploaded_email, programmed_at, programmed_by, std_id)
  values ('STOCK-F' || n, 'STOCK', 'Standard part · ' || coalesce(s.code, '') || ' ' || s.name, s.file_name, s.file_path, coalesce(nullif(p_priority, ''), 'Normal'), p_need,
    'Standard part ' || coalesce(s.code, ''), me, public.my_email(), now(), me || ' (standard file)', s.id)
  returning * into u;
  insert into public.cnc_jobs (job_no, upload_id, project_code, project_title, is_standard, part_name, material, thickness, size_x, size_y, qty, est_min, priority, need_by, designer, status, rev, design_file, design_path, created_by)
  values ('STK-' || lpad(nextval('public.cnc_stock_seq')::text, 4, '0'), u.id, 'STOCK', u.project_title, true, coalesce(s.code || ' ', '') || s.name, s.material, s.thickness, s.size_x, s.size_y, q,
    coalesce(round(s.est_min * q::numeric / greatest(s.qty, 1)), internal.cnc_est(s.size_x, s.size_y, s.thickness, q)), u.priority, p_need, me, 'Waiting', 1, s.file_name, s.file_path, public.my_email())
  returning * into j;
  insert into public.cnc_events (upload_id, job_no, by_email, by_name, action, rev, file, note) values (u.id, u.upload_no, public.my_email(), me, 'Standard part to cut', 1, s.file_name, s.code || ' · ' || q || ' pcs');
  perform internal.cnc_log(j, 'Plate added (standard part)', s.file_name, null, null, null, q || ' pcs');
  return jsonb_build_object('upload_no', u.upload_no, 'job_no', j.job_no);
end $$;

-- pieces taken from the store, or counted
create or replace function public.cnc_std_stock(p_std uuid, p_kind text, p_qty numeric, p_note text default null) returns public.cnc_std
language plpgsql security definer set search_path = public as $$
declare s public.cnc_std; d numeric;
begin
  perform internal.cnc_need(array['admin','designer','programmer','operator']);
  select * into s from public.cnc_std where id = p_std for update;
  if s.id is null then raise exception 'Part not found.'; end if;
  if p_qty is null or p_qty < 0 then raise exception 'Enter the number of pieces.'; end if;
  if p_kind = 'Out' then if p_qty = 0 then raise exception 'Enter the number of pieces.'; end if; d := -p_qty;
  elsif p_kind = 'Count' then d := p_qty - s.stock_qty;
  else raise exception 'Unknown entry %.', p_kind; end if;
  update public.cnc_std set stock_qty = stock_qty + d, updated_at = now() where id = s.id returning * into s;
  insert into public.cnc_std_moves (std_id, by_email, by_name, kind, qty, balance, note) values (s.id, public.my_email(), internal.cnc_me(), p_kind, d, s.stock_qty, nullif(trim(coalesce(p_note, '')), ''));
  return s;
end $$;

-- cutting done of a standard part strip -> pieces into the store
create or replace function internal.cnc_std_after_cut(p_upload uuid) returns void language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; q numeric; s public.cnc_std;
begin
  select * into u from public.cnc_uploads where id = p_upload;
  if u.std_id is null then return; end if;
  select coalesce(sum(qty), 0) into q from public.cnc_jobs where upload_id = u.id and status = 'Done' and done_at = now();
  if q <= 0 then return; end if;
  update public.cnc_std set stock_qty = stock_qty + q, updated_at = now() where id = u.std_id returning * into s;
  insert into public.cnc_std_moves (std_id, by_email, by_name, kind, qty, balance, upload_id, note) values (s.id, public.my_email(), internal.cnc_me(), 'Cut', q, s.stock_qty, u.id, u.upload_no);
end $$;

-- the sheet deduction that runs on "cutting done" now also fills the standard part store
create or replace function internal.cnc_sheet_use(p_upload uuid) returns void language plpgsql security definer set search_path = public as $$
declare g record; s public.cnc_sheets; used numeric;
begin
  for g in select material, thickness, sum(coalesce(size_x, 0) * coalesce(size_y, 0) * qty) / 1e6 as m2
           from public.cnc_jobs where upload_id = p_upload and status = 'Done' and done_at = now() group by material, thickness loop
    if coalesce(g.m2, 0) <= 0 then continue; end if;
    select * into s from public.cnc_sheets where active and lower(trim(material)) = lower(trim(g.material)) and thickness = g.thickness order by qty desc, created_at limit 1 for update;
    if s.id is null then continue; end if;
    used := round(g.m2 / (s.size_x * s.size_y / 1e6), 3);
    update public.cnc_sheets set qty = qty - used, updated_at = now() where id = s.id returning * into s;
    insert into public.cnc_sheet_moves (sheet_id, by_email, by_name, kind, qty, balance, area_m2, upload_id, note)
    values (s.id, public.my_email(), internal.cnc_me(), 'Used', -used, s.qty, round(-g.m2, 3), p_upload, (select upload_no || ' · ' || project_code from public.cnc_uploads where id = p_upload));
  end loop;
  perform internal.cnc_std_after_cut(p_upload);
end $$;

revoke all on function public.cnc_std_save(jsonb), public.cnc_std_to_queue(uuid, int, date, text), public.cnc_std_stock(uuid, text, numeric, text) from public, anon;
grant execute on function public.cnc_std_save(jsonb), public.cnc_std_to_queue(uuid, int, date, text), public.cnc_std_stock(uuid, text, numeric, text) to authenticated;
revoke all on function internal.cnc_std_after_cut(uuid) from public, anon;

update public.modules set tabs = '[{"key":"dash","label":"Dashboard"},{"key":"queue","label":"Cutting Queue"},{"key":"upload","label":"Upload File"},{"key":"std","label":"Standard Parts"},{"key":"stock","label":"Sheet Stock"}]'::jsonb where slug = 'cnc';
