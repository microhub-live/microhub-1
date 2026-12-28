-- PMS R2.2: pm_template_save set the default template with an UPDATE that had no WHERE clause.
-- Supabase blocks that ("UPDATE requires a WHERE clause"). Now it updates only rows whose flag changes.
do $$ declare d text; begin
  d := pg_get_functiondef('public.pm_template_save'::regproc);
  d := replace(d, 'update public.pm_templates set is_default = (id = tid);',
                  'update public.pm_templates set is_default = (id = tid) where is_default is distinct from (id = tid);');
  execute d;
end $$;
