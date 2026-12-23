-- CNC Cutting Queue R1.1: "Programming done" mark per file (who / when); a corrected file (new version) clears it.
alter table public.cnc_uploads add column if not exists programmed_at timestamptz;
alter table public.cnc_uploads add column if not exists programmed_by text;
-- function public.cnc_upload_program(p_upload uuid, p_done boolean, p_note text): roles admin / programmer, logs 'Programming done' / 'Programming mark removed'
-- trigger cnc_upload_new_version_reset: version goes up -> programmed_at / programmed_by cleared
-- modules: name 'CNC Cutting Queue', tabs queue / dash / upload
