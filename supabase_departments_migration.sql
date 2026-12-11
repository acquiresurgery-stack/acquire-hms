-- Idempotent Centralized Departments Management Migration for Acquire HMS
-- Safe to run multiple times without duplicating or restoring deleted departments.

CREATE TABLE IF NOT EXISTS public.hms_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) > 0),
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE IF EXISTS public.hms_departments
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_hms_departments_name_unique
  ON public.hms_departments (lower(btrim(name)));

-- Seed core departments only on first initialization when the table is empty
-- so Master Admin deletions remain deleted on subsequent runs.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.hms_departments) THEN
    INSERT INTO public.hms_departments (id, name, is_active, display_order)
    VALUES
      ('11111111-1111-4111-8111-000000000001', 'Gastroenterology', true, 1),
      ('11111111-1111-4111-8111-000000000002', 'General Surgery', true, 2),
      ('11111111-1111-4111-8111-000000000003', 'General Medicine', true, 3),
      ('11111111-1111-4111-8111-000000000004', 'Orthopaedics', true, 4),
      ('11111111-1111-4111-8111-000000000005', 'Gynaecology', true, 5),
      ('11111111-1111-4111-8111-000000000006', 'Urology', true, 6),
      ('11111111-1111-4111-8111-000000000007', 'Cardiology', true, 7),
      ('11111111-1111-4111-8111-000000000008', 'Neurology', true, 8),
      ('11111111-1111-4111-8111-000000000009', 'ENT', true, 9),
      ('11111111-1111-4111-8111-000000000010', 'Dermatology', true, 10),
      ('11111111-1111-4111-8111-000000000011', 'Paediatrics', true, 11),
      ('11111111-1111-4111-8111-000000000012', 'Oncology', true, 12)
    ON CONFLICT DO NOTHING;

    -- Preserve any existing custom departments already referenced by doctors, treatments, or appointments
    INSERT INTO public.hms_departments (name, is_active, display_order)
    SELECT DISTINCT btrim(src.dept) AS name, true, 100
    FROM (
      SELECT department AS dept FROM public.hms_doctors WHERE coalesce(btrim(department), '') <> ''
      UNION
      SELECT department AS dept FROM public.hms_hospital_treatments WHERE coalesce(btrim(department), '') <> ''
      UNION
      SELECT department AS dept FROM public.hms_appointments WHERE coalesce(btrim(department), '') <> ''
    ) src
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- Enforce Row Level Security:
-- All active authenticated users can read departments for dynamic dropdowns;
-- ONLY active Master Admin (role = 'admin') can add, rename, or delete departments.
ALTER TABLE IF EXISTS public.hms_departments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'hms_departments'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.hms_departments', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY hms_departments_select_authenticated
  ON public.hms_departments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND lower(coalesce(u.status, 'active')) NOT IN ('inactive', 'suspended')
    )
  );

CREATE POLICY hms_departments_insert_admin_only
  ON public.hms_departments
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND lower(coalesce(u.status, 'active')) NOT IN ('inactive', 'suspended')
        AND u.role = 'admin'
    )
  );

CREATE POLICY hms_departments_update_admin_only
  ON public.hms_departments
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND lower(coalesce(u.status, 'active')) NOT IN ('inactive', 'suspended')
        AND u.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND lower(coalesce(u.status, 'active')) NOT IN ('inactive', 'suspended')
        AND u.role = 'admin'
    )
  );

CREATE POLICY hms_departments_delete_admin_only
  ON public.hms_departments
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND lower(coalesce(u.status, 'active')) NOT IN ('inactive', 'suspended')
        AND u.role = 'admin'
    )
  );

NOTIFY pgrst, 'reload schema';
