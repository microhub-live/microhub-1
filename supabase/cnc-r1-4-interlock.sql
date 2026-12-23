-- CNC Cutting Queue R1.4 – interlock: cutting can be marked only after programming of the file is done
create or replace function internal.cnc_job_interlock() returns trigger language plpgsql as $$
declare pa timestamptz; un text;
begin
  if new.status in ('Cutting','Done') and old.status is distinct from new.status and new.upload_id is not null then
    select programmed_at, upload_no into pa, un from public.cnc_uploads where id = new.upload_id;
    if pa is null then
      raise exception 'Programming of % is not done yet. First mark Programming, then Cutting.', coalesce(un, new.job_no);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists cnc_job_interlock on public.cnc_jobs;
create trigger cnc_job_interlock before update of status on public.cnc_jobs for each row execute function internal.cnc_job_interlock();

-- also: next file number = highest used + 1 (a deleted file no longer causes a duplicate upload_no) – see public.cnc_upload
