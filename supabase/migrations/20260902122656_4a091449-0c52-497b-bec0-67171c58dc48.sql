CREATE TABLE public.push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT ALL ON public.push_subscriptions TO service_role;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.prospect_records ADD COLUMN IF NOT EXISTS reminder_sent_for TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS prospect_records_next_follow_up_idx ON public.prospect_records (next_follow_up_at);