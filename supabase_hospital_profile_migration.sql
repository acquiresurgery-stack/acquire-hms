-- =============================================================================
-- Acquire HMS — Hospital Profile, Media, Timings & Sales Directory Sync Migration
-- Safe & idempotent: can be run multiple times in the Supabase SQL Editor
-- without deleting or overwriting existing hospital records.
-- =============================================================================

-- 1. Add hospital profile columns to public.hms_hospitals
ALTER TABLE IF EXISTS public.hms_hospitals
  ADD COLUMN IF NOT EXISTS area text DEFAULT '',
  ADD COLUMN IF NOT EXISTS city text DEFAULT '',
  ADD COLUMN IF NOT EXISTS pin_code text DEFAULT '',
  ADD COLUMN IF NOT EXISTS landmark text DEFAULT '',
  ADD COLUMN IF NOT EXISTS google_maps_url text DEFAULT '',
  ADD COLUMN IF NOT EXISTS secondary_phones jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS timings text DEFAULT '',
  ADD COLUMN IF NOT EXISTS operating_hours jsonb,
  ADD COLUMN IF NOT EXISTS logo_url text DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- 2. Ensure existing rows have clean defaults (non-null JSON array for secondary_phones)
UPDATE public.hms_hospitals
SET
  area = COALESCE(area, ''),
  city = COALESCE(city, ''),
  pin_code = COALESCE(pin_code, ''),
  landmark = COALESCE(landmark, ''),
  google_maps_url = COALESCE(google_maps_url, ''),
  secondary_phones = COALESCE(secondary_phones, '[]'::jsonb),
  timings = COALESCE(timings, ''),
  logo_url = COALESCE(logo_url, ''),
  updated_at = COALESCE(updated_at, created_at, now())
WHERE area IS NULL
   OR city IS NULL
   OR pin_code IS NULL
   OR landmark IS NULL
   OR google_maps_url IS NULL
   OR secondary_phones IS NULL
   OR timings IS NULL
   OR logo_url IS NULL
   OR updated_at IS NULL;

-- 3. Add idempotent structural checks for JSONB columns
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hms_hospitals_secondary_phones_array_chk'
  ) THEN
    ALTER TABLE public.hms_hospitals
      ADD CONSTRAINT hms_hospitals_secondary_phones_array_chk
      CHECK (jsonb_typeof(secondary_phones) = 'array');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hms_hospitals_operating_hours_object_chk'
  ) THEN
    ALTER TABLE public.hms_hospitals
      ADD CONSTRAINT hms_hospitals_operating_hours_object_chk
      CHECK (operating_hours IS NULL OR jsonb_typeof(operating_hours) = 'object');
  END IF;
END $$;

-- 4. Indexes for fast Area filtering & active lookups in Sales Hospital Directory
CREATE INDEX IF NOT EXISTS idx_hms_hospitals_area_lower
  ON public.hms_hospitals (lower(btrim(area)));

CREATE INDEX IF NOT EXISTS idx_hms_hospitals_status
  ON public.hms_hospitals (status);

-- 5. Keep updated_at automatically synced on every hospital profile update
CREATE OR REPLACE FUNCTION public.set_hms_hospitals_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_hms_hospitals_updated_at ON public.hms_hospitals;
CREATE TRIGGER trg_hms_hospitals_updated_at
  BEFORE UPDATE ON public.hms_hospitals
  FOR EACH ROW
  EXECUTE FUNCTION public.set_hms_hospitals_updated_at();

-- 6. Row Level Security for public.hms_hospitals
--    - All active authenticated staff can read hospitals (Sales Directory & Portals)
--    - Master Admin can insert, update, and delete any hospital
--    - Hospital Admin can update strictly their own assigned hospital profile
ALTER TABLE IF EXISTS public.hms_hospitals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hms_hospitals_select_authenticated ON public.hms_hospitals;
CREATE POLICY hms_hospitals_select_authenticated
  ON public.hms_hospitals
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND lower(coalesce(u.status, 'active')) NOT IN ('inactive', 'suspended')
    )
  );

DROP POLICY IF EXISTS hms_hospitals_insert_admin_only ON public.hms_hospitals;
CREATE POLICY hms_hospitals_insert_admin_only
  ON public.hms_hospitals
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

DROP POLICY IF EXISTS hms_hospitals_update_admin_or_own_hospital ON public.hms_hospitals;
CREATE POLICY hms_hospitals_update_admin_or_own_hospital
  ON public.hms_hospitals
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND lower(coalesce(u.status, 'active')) NOT IN ('inactive', 'suspended')
        AND (
          u.role = 'admin'
          OR (
            u.role = 'hospital_admin'
            AND u.hospital_id IS NOT NULL
            AND u.hospital_id::text = hms_hospitals.id::text
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND lower(coalesce(u.status, 'active')) NOT IN ('inactive', 'suspended')
        AND (
          u.role = 'admin'
          OR (
            u.role = 'hospital_admin'
            AND u.hospital_id IS NOT NULL
            AND u.hospital_id::text = hms_hospitals.id::text
          )
        )
    )
  );

DROP POLICY IF EXISTS hms_hospitals_delete_admin_only ON public.hms_hospitals;
CREATE POLICY hms_hospitals_delete_admin_only
  ON public.hms_hospitals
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

-- 7. Reload PostgREST schema cache so Supabase API sees all new columns immediately
NOTIFY pgrst, 'reload schema';
