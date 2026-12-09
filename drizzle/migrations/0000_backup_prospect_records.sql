CREATE TABLE IF NOT EXISTS public.prospect_records_backup_20261014 AS SELECT * FROM public.prospect_records;
GRANT ALL ON public.prospect_records_backup_20261014 TO service_role;
ALTER TABLE public.prospect_records_backup_20261014 ENABLE ROW LEVEL SECURITY;