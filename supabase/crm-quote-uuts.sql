-- CRM R10.3: one or more UUTs per quotation: [{name, length, width, thickness}].
-- pcb_length / pcb_width / pcb_thickness keep UUT 1 for lists, the agent and older screens. Applied as migration crm_quote_uuts.
alter table public.crm_quotations add column if not exists uuts jsonb not null default '[]'::jsonb;
alter table public.crm_quotations disable trigger crm_quotations_before;
update public.crm_quotations set uuts = jsonb_build_array(jsonb_build_object('name', '', 'length', pcb_length, 'width', pcb_width, 'thickness', pcb_thickness))
where uuts = '[]'::jsonb and (pcb_length is not null or pcb_width is not null);
alter table public.crm_quotations enable trigger crm_quotations_before;
