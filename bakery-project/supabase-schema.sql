-- Sweet & Frosty Gateux — Supabase Schema & RLS Setup
-- Run inside the Supabase SQL Editor before pasting Project URL & Anon Key into admin.html -> Settings.

CREATE TABLE IF NOT EXISTS public.sf_orders (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  occasion TEXT DEFAULT '',
  flavour TEXT DEFAULT '',
  weight_kg NUMERIC(4,1) NOT NULL DEFAULT 1.5,
  tiers INTEGER NOT NULL DEFAULT 1,
  design_notes TEXT DEFAULT '',
  piping_message TEXT DEFAULT '',
  edible_print BOOLEAN NOT NULL DEFAULT FALSE,
  fulfillment TEXT NOT NULL DEFAULT 'Delivery',
  area TEXT DEFAULT '',
  delivery_date TEXT DEFAULT '',
  delivery_time TEXT DEFAULT '',
  total_kes INTEGER NOT NULL DEFAULT 2500,
  deposit_required_kes INTEGER NOT NULL DEFAULT 1750,
  deposit_paid_kes INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'Unpaid',
  stage TEXT NOT NULL DEFAULT 'New',
  source TEXT NOT NULL DEFAULT 'Website',
  policy_accepted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.sf_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  session_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  label TEXT DEFAULT '',
  meta JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS public.sf_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sf_orders_created_at ON public.sf_orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sf_orders_stage ON public.sf_orders (stage);
CREATE INDEX IF NOT EXISTS idx_sf_events_created_at ON public.sf_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sf_events_type ON public.sf_events (event_type);

-- Enable Row Level Security
ALTER TABLE public.sf_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sf_settings ENABLE ROW LEVEL SECURITY;

-- Public storefront access: customers can submit orders/analytics and read live slot availability.
CREATE POLICY "anon_insert_orders" ON public.sf_orders
  FOR INSERT TO anon WITH CHECK (TRUE);

CREATE POLICY "anon_insert_events" ON public.sf_events
  FOR INSERT TO anon WITH CHECK (TRUE);

CREATE POLICY "anon_read_settings" ON public.sf_settings
  FOR SELECT TO anon USING (TRUE);

-- Owner dashboard policies (pin-gated UI).
-- For strict multi-user security in production, swap `TO anon` below for `TO authenticated`
-- and sign in via Supabase Auth from your owner portal.
CREATE POLICY "dashboard_read_orders" ON public.sf_orders
  FOR SELECT TO anon USING (TRUE);

CREATE POLICY "dashboard_update_orders" ON public.sf_orders
  FOR UPDATE TO anon USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "dashboard_delete_orders" ON public.sf_orders
  FOR DELETE TO anon USING (TRUE);

CREATE POLICY "dashboard_read_events" ON public.sf_events
  FOR SELECT TO anon USING (TRUE);

CREATE POLICY "dashboard_write_settings" ON public.sf_settings
  FOR INSERT TO anon WITH CHECK (TRUE);

CREATE POLICY "dashboard_update_settings" ON public.sf_settings
  FOR UPDATE TO anon USING (TRUE) WITH CHECK (TRUE);

-- Seed default live availability configuration
INSERT INTO public.sf_settings (key, value)
VALUES (
  'availability',
  '{"readyToday":3,"weekendSlots":4,"cutoffHour":14,"hoursLabel":"8:00 AM – 7:00 PM daily","blockedDates":[],"standardPerKg":2500,"weddingPerKg":3000}'::jsonb
)
ON CONFLICT (key) DO NOTHING;
