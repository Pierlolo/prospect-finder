CREATE POLICY "no_client_access_prospect_records" ON public.prospect_records FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON public.prospect_records FROM anon, authenticated;
GRANT ALL ON public.prospect_records TO service_role;