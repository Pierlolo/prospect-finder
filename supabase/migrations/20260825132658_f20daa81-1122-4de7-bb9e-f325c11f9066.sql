CREATE TABLE public.prospect_records (
  key text PRIMARY KEY,
  prospect jsonb NOT NULL,
  favorite boolean NOT NULL DEFAULT false,
  client boolean NOT NULL DEFAULT false,
  done boolean NOT NULL DEFAULT false,
  favorite_at timestamptz,
  client_at timestamptz,
  done_at timestamptz,
  status text,
  notes text NOT NULL DEFAULT '',
  contact_name text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  appointment_at timestamptz,
  amount_planned numeric,
  amount_sold numeric,
  last_contact_at timestamptz,
  next_follow_up_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.prospect_records TO service_role;
ALTER TABLE public.prospect_records ENABLE ROW LEVEL SECURITY;