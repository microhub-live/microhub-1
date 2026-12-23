-- CNC Cutting Queue R1.2 – sheet stock (raw material sheets in the office)
-- One row per sheet type: material + thickness + sheet size. Stock is kept in sheets (can be a fraction, e.g. 11.6 sheets).
-- When a file is marked "cutting done", the area of its plates (size x qty) is taken out of the matching sheet type.

create table if not exists public.cnc_sheets (
  id uuid primary key default gen_random_uuid(),
  material text not null check (length(trim(material)) > 0),
  thickness numeric not null check (thickness > 0),
  size_x numeric not null check (size_x > 0),
  size_y numeric not null check (size_y > 0),
  qty numeric not null default 0,
  min_qty numeric not null default 0 check (min_qty >= 0),
  notes text,
  active boolean not null default true,
  created_by text, created_at timestamptz default now(), updated_at timestamptz default now()
);
create unique index if not exists cnc_sheets_uniq on public.cnc_sheets (lower(trim(material)), thickness, size_x, size_y);

create table if not exists public.cnc_sheet_moves (
  id bigserial primary key,
  sheet_id uuid references public.cnc_sheets(id) on delete cascade,
  at timestamptz not null default now(),
  by_email text, by_name text,
  kind text not null check (kind in ('Added','In','Out','Count','Used')),
  qty numeric not null,            -- sheets (+ in, - out / used); for Count the difference
  balance numeric,                 -- sheets after the move
  area_m2 numeric,
  upload_id uuid references public.cnc_uploads(id) on delete set null,
  note text
);
create index if not exists cnc_sheet_moves_sheet on public.cnc_sheet_moves (sheet_id, at);

alter table public.cnc_sheets enable row level security;
alter table public.cnc_sheet_moves enable row level security;
drop policy if exists cnc_sheets_read on public.cnc_sheets;
create policy cnc_sheets_read on public.cnc_sheets for select using (public.cnc_can_read());
drop policy if exists cnc_sheet_moves_read on public.cnc_sheet_moves;
create policy cnc_sheet_moves_read on public.cnc_sheet_moves for select using (public.cnc_can_read());

-- add / edit a sheet type
create or replace function public.cnc_sheet_save(p jsonb) returns public.cnc_sheets language plpgsql security definer set search_path = public as $$
declare s public.cnc_sheets; q numeric;
begin
  perform internal.cnc_need(array['admin','designer','programmer','operator']);
  if coalesce(trim(p->>'material'), '') = '' then raise exception 'Choose the material.'; end if;
  if coalesce(nullif(p->>'thickness', '')::numeric, 0) <= 0 then raise exception 'Choose the thickness.'; end if;
  if coalesce(nullif(p->>'size_x', '')::numeric, 0) <= 0 or coalesce(nullif(p->>'size_y', '')::numeric, 0) <= 0 then raise exception 'Enter the sheet size (mm x mm).'; end if;
  if nullif(p->>'id', '') is not null then
    update public.cnc_sheets set material = trim(p->>'material'), thickness = (p->>'thickness')::numeric, size_x = (p->>'size_x')::numeric, size_y = (p->>'size_y')::numeric,
      min_qty = coalesce(nullif(p->>'min_qty', '')::numeric, 0), notes = nullif(trim(p->>'notes'), ''), active = coalesce((p->>'active')::boolean, true), updated_at = now()
    where id = (p->>'id')::uuid returning * into s;
    if s.id is null then raise exception 'Sheet not found.'; end if;
  else
    q := coalesce(nullif(p->>'qty', '')::numeric, 0);
    insert into public.cnc_sheets (material, thickness, size_x, size_y, qty, min_qty, notes, created_by)
    values (trim(p->>'material'), (p->>'thickness')::numeric, (p->>'size_x')::numeric, (p->>'size_y')::numeric, q, coalesce(nullif(p->>'min_qty', '')::numeric, 0), nullif(trim(p->>'notes'), ''), public.my_email())
    returning * into s;
    insert into public.cnc_sheet_moves (sheet_id, by_email, by_name, kind, qty, balance, area_m2, note)
    values (s.id, public.my_email(), internal.cnc_me(), 'Added', q, q, round(q * s.size_x * s.size_y / 1e6, 3), 'new sheet type');
  end if;
  return s;
end $$;

-- sheets in (received), out (given / damaged) or physical count
create or replace function public.cnc_sheet_move(p_sheet uuid, p_kind text, p_qty numeric, p_note text default null) returns public.cnc_sheets
language plpgsql security definer set search_path = public as $$
declare s public.cnc_sheets; d numeric;
begin
  perform internal.cnc_need(array['admin','designer','programmer','operator']);
  select * into s from public.cnc_sheets where id = p_sheet for update;
  if s.id is null then raise exception 'Sheet not found.'; end if;
  if p_qty is null or p_qty < 0 then raise exception 'Enter the number of sheets.'; end if;
  if p_kind = 'In' then d := p_qty;
  elsif p_kind = 'Out' then d := -p_qty;
  elsif p_kind = 'Count' then d := p_qty - s.qty;
  else raise exception 'Unknown stock entry %.', p_kind; end if;
  if p_kind <> 'Count' and p_qty = 0 then raise exception 'Enter the number of sheets.'; end if;
  update public.cnc_sheets set qty = qty + d, updated_at = now() where id = s.id returning * into s;
  insert into public.cnc_sheet_moves (sheet_id, by_email, by_name, kind, qty, balance, area_m2, note)
  values (s.id, public.my_email(), internal.cnc_me(), p_kind, d, s.qty, round(d * s.size_x * s.size_y / 1e6, 3), nullif(trim(coalesce(p_note, '')), ''));
  return s;
end $$;

-- take the plates of a file out of the sheet stock (area of the plates / area of one sheet)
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
end $$;

-- cutting done -> also take the sheets out of the stock
create or replace function public.cnc_upload_status(p_upload uuid, p_status text, p_note text default null) returns int language plpgsql security definer set search_path = public as $$
declare u public.cnc_uploads; me text; n int := 0; j public.cnc_jobs; mins numeric;
begin
  perform internal.cnc_need(array['admin','operator','programmer']);
  select * into u from public.cnc_uploads where id = p_upload for update;
  if u.id is null then raise exception 'File not found. Refresh the page.'; end if;
  me := internal.cnc_me();
  if p_status = 'Cutting' then
    for j in update public.cnc_jobs set status = 'Cutting', started_at = now(), started_by = me, updated_at = now() where upload_id = u.id and status = 'Waiting' returning * loop
      perform internal.cnc_log(j, 'Cutting started', j.design_file, null, null, null, p_note); n := n + 1; end loop;
    if n = 0 then raise exception 'Nothing left to cut in %.', u.upload_no; end if;
  elsif p_status = 'Done' then
    for j in select * from public.cnc_jobs where upload_id = u.id and status in ('Waiting','Cutting') for update loop
      mins := case when j.started_at is not null then round(extract(epoch from now() - j.started_at) / 60.0) else j.est_min end;
      update public.cnc_jobs set status = 'Done', done_at = now(), done_by = me, started_by = coalesce(started_by, me), actual_min = coalesce(actual_min, 0) + greatest(coalesce(mins, 0), 0),
        qty_done = qty, updated_at = now() where id = j.id returning * into j;
      perform internal.cnc_log(j, 'Cut done', j.design_file, null, null, null, format('%s ok, 0 scrap, %s min', j.qty, coalesce(mins, 0)) || coalesce(' · ' || nullif(trim(p_note), ''), ''));
      n := n + 1;
    end loop;
    if n = 0 then raise exception 'Nothing left to cut in %.', u.upload_no; end if;
    perform internal.cnc_sheet_use(u.id);
  elsif p_status = 'Waiting' then
    if exists (select 1 from public.cnc_jobs where upload_id = u.id and status = 'Done') and coalesce(trim(p_note), '') = '' then raise exception 'Write why it must be cut again.'; end if;
    for j in update public.cnc_jobs set status = 'Waiting', recuts = recuts + case when status = 'Done' then 1 else 0 end, started_at = null, done_at = null, updated_at = now()
             where upload_id = u.id and status in ('Cutting','Done') returning * loop
      perform internal.cnc_log(j, case when coalesce(trim(p_note), '') <> '' then 'To cut again' else 'Start cancelled' end, j.design_file, null, null, null, p_note); n := n + 1; end loop;
  else
    raise exception 'Unknown status %.', p_status;
  end if;
  return n;
end $$;

revoke all on function public.cnc_sheet_save(jsonb), public.cnc_sheet_move(uuid, text, numeric, text) from public, anon;
grant execute on function public.cnc_sheet_save(jsonb), public.cnc_sheet_move(uuid, text, numeric, text) to authenticated;
revoke all on function internal.cnc_sheet_use(uuid) from public, anon;

update public.modules set tabs = '[{"key":"dash","label":"Dashboard"},{"key":"queue","label":"Cutting Queue"},{"key":"upload","label":"Upload File"},{"key":"stock","label":"Sheet Stock"}]'::jsonb where slug = 'cnc';
