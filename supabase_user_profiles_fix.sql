-- Idempotent Supabase SQL Migration to ensure hms_user_profiles and user authentication columns exist and are accessible
-- Run this in your Supabase SQL Editor to fix login and user data persistence issues.

-- 1. Ensure hms_user_profiles table exists with all required columns for local & scrypt authentication
CREATE TABLE IF NOT EXISTS public.hms_user_profiles (
  id text PRIMARY KEY,
  auth_user_id uuid,
  name text NOT NULL,
  phone text NOT NULL,
  phone_normalized text,
  email text,
  role text NOT NULL,
  password text,
  password_hash text,
  password_salt text,
  hospital_id text,
  status text DEFAULT 'active',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 2. Safely add missing columns if hms_user_profiles already existed without them
ALTER TABLE IF EXISTS public.hms_user_profiles
  ADD COLUMN IF NOT EXISTS auth_user_id uuid,
  ADD COLUMN IF NOT EXISTS phone_normalized text,
  ADD COLUMN IF NOT EXISTS password text,
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS password_salt text,
  ADD COLUMN IF NOT EXISTS hospital_id text,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- 3. Create indexes for fast phone and email lookups
CREATE INDEX IF NOT EXISTS idx_hms_user_profiles_phone_normalized
  ON public.hms_user_profiles (phone_normalized);

CREATE INDEX IF NOT EXISTS idx_hms_user_profiles_phone
  ON public.hms_user_profiles (phone);

CREATE INDEX IF NOT EXISTS idx_hms_user_profiles_email
  ON public.hms_user_profiles (email);

-- 4. Enable Row-Level Security (RLS) and grant permissive access for backend API integration
ALTER TABLE IF EXISTS public.hms_user_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hms_user_profiles_all_access ON public.hms_user_profiles;
CREATE POLICY hms_user_profiles_all_access
  ON public.hms_user_profiles
  FOR ALL
  USING (true)
  WITH CHECK (true);

-- 5. Refresh PostgREST schema cache so Supabase immediately recognizes the table and columns
NOTIFY pgrst, 'reload schema';
