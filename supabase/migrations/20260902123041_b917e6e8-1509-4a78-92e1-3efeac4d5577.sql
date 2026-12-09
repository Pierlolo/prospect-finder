CREATE POLICY "no_client_access_push_subscriptions" ON public.push_subscriptions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;
GRANT ALL ON public.push_subscriptions TO service_role;