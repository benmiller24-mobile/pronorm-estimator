-- =============================================================
-- Pronorm Dealer Estimator — Supabase Database Setup
-- Run this in the Supabase SQL Editor (Dashboard → SQL Editor)
-- =============================================================

-- 1. Profiles table (extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'dealer' CHECK (role IN ('admin', 'dealer')),
  company_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Orders table
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_name TEXT NOT NULL DEFAULT 'New Kitchen Project',
  rooms JSONB NOT NULL DEFAULT '[]'::jsonb,
  pg INTEGER NOT NULL DEFAULT 3,
  cf NUMERIC NOT NULL DEFAULT 35,
  show_cost BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Indexes
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_updated_at ON public.orders(updated_at DESC);

-- 4. A sign-up alone gives no access
-- Access is given by an administrator (Estimator Users in the dealer portal, or the admin panel here), who
-- writes the profile. The sign-up trigger therefore creates no profile, and never takes a role from what the
-- browser sends: sign-up is open to the internet, so a role read from the request would let anyone make
-- themselves an administrator.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5. SECURITY DEFINER helper to check admin status (avoids RLS circular dependency)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- 6. Row Level Security (RLS)

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin());

-- Only an administrator creates a profile (a person must not be able to create their own, with any role)
CREATE POLICY "profiles_insert" ON public.profiles FOR INSERT
  WITH CHECK (public.is_admin());

CREATE POLICY "profiles_update" ON public.profiles FOR UPDATE
  USING (public.is_admin());

CREATE POLICY "profiles_delete" ON public.profiles FOR DELETE
  USING (public.is_admin());

-- Orders policies
CREATE POLICY "orders_select" ON public.orders FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "orders_insert" ON public.orders FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "orders_update" ON public.orders FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "orders_delete" ON public.orders FOR DELETE
  USING (auth.uid() = user_id OR public.is_admin());

-- =============================================================
-- 7. Price books
-- Pronorm list prices are not in the app's code. Each sales year has one price-book file
-- (tools/build_pricebook.py) in a private bucket. Only signed-in people who have a profile can read it;
-- nobody can change or delete it through the API. A new book is uploaded by an administrator of the
-- Supabase project (dashboard: Storage > pricebook > Upload), named <year>-<first 8 hex of its sha256>.json.
-- =============================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('pricebook', 'pricebook', false, 10485760, ARRAY['application/json'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "pricebook_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'pricebook' AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()));

-- =============================================================
-- 8. Create your admin account
-- AFTER running this SQL, go to Supabase Auth → Users → create a user
-- with your email/password. Then, in the SQL editor, give it a profile:
--
--   INSERT INTO public.profiles (id, email, role, company_name)
--   SELECT id, email, 'admin', 'Your company' FROM auth.users WHERE email = 'your-email@example.com';
--
-- =============================================================
