-- Idempotent Hospital-Wise Treatment Surgery Price Range Migration for Acquire HMS
-- Safe to run multiple times without deleting or duplicating existing treatment records.

ALTER TABLE IF EXISTS public.hms_hospital_treatments
  ADD COLUMN IF NOT EXISTS surgery_cost numeric(12, 2);

ALTER TABLE IF EXISTS public.hms_hospital_treatments
  ADD COLUMN IF NOT EXISTS min_price numeric(12, 2);

ALTER TABLE IF EXISTS public.hms_hospital_treatments
  ADD COLUMN IF NOT EXISTS max_price numeric(12, 2);

-- Backfill surgery_cost from existing price column where surgery_cost is null
UPDATE public.hms_hospital_treatments
SET surgery_cost = price
WHERE surgery_cost IS NULL
  AND price IS NOT NULL
  AND price > 0;

-- Backfill min_price and max_price from [HMS_RANGE:min:max] tag if present in description
UPDATE public.hms_hospital_treatments
SET
  min_price = LEAST(
    NULLIF((regexp_match(description, '\[HMS_RANGE:(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)\]'))[1]::numeric, 0),
    NULLIF((regexp_match(description, '\[HMS_RANGE:(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)\]'))[2]::numeric, 0)
  ),
  max_price = GREATEST(
    NULLIF((regexp_match(description, '\[HMS_RANGE:(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)\]'))[1]::numeric, 0),
    NULLIF((regexp_match(description, '\[HMS_RANGE:(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)\]'))[2]::numeric, 0)
  )
WHERE (min_price IS NULL OR max_price IS NULL)
  AND description ~ '\[HMS_RANGE:\d+(?:\.\d+)?:\d+(?:\.\d+)?\]';

-- Backfill remaining min_price / max_price from surgery_cost or price
UPDATE public.hms_hospital_treatments
SET
  min_price = COALESCE(NULLIF(min_price, 0), NULLIF(surgery_cost, 0), NULLIF(price, 0)),
  max_price = COALESCE(NULLIF(max_price, 0), NULLIF(min_price, 0), NULLIF(surgery_cost, 0), NULLIF(price, 0))
WHERE min_price IS NULL
   OR max_price IS NULL;

-- Keep updated_at available for audit tracking when treatments are edited
ALTER TABLE IF EXISTS public.hms_hospital_treatments
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Ensure fast hospital-scoped treatment lookups
CREATE INDEX IF NOT EXISTS idx_hms_hospital_treatments_hospital_id
  ON public.hms_hospital_treatments (hospital_id);

-- Enforce non-negative surgery_cost and valid min_price <= max_price range (idempotent constraints)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hms_hospital_treatments_surgery_cost_nonneg'
  ) THEN
    ALTER TABLE public.hms_hospital_treatments
      ADD CONSTRAINT hms_hospital_treatments_surgery_cost_nonneg
      CHECK (surgery_cost IS NULL OR surgery_cost >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hms_hospital_treatments_price_range_valid'
  ) THEN
    ALTER TABLE public.hms_hospital_treatments
      ADD CONSTRAINT hms_hospital_treatments_price_range_valid
      CHECK (
        (min_price IS NULL OR min_price >= 0)
        AND (max_price IS NULL OR max_price >= 0)
        AND (min_price IS NULL OR max_price IS NULL OR min_price <= max_price)
      );
  END IF;
END $$;

-- Enforce Row Level Security: Master Admin exclusively manages treatments & pricing;
-- Hospital Admin & Front Desk have read-only access scoped to their assigned hospital.
ALTER TABLE IF EXISTS public.hms_hospital_treatments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'hms_hospital_treatments'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.hms_hospital_treatments', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY hms_hospital_treatments_select_scoped
  ON public.hms_hospital_treatments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND lower(coalesce(u.status, 'active')) NOT IN ('inactive', 'suspended')
        AND (
          u.role IN ('admin', 'sales')
          OR (
            u.role IN ('hospital_admin', 'front_desk')
            AND u.hospital_id IS NOT NULL
            AND u.hospital_id::text = hms_hospital_treatments.hospital_id::text
          )
        )
    )
  );

CREATE POLICY hms_hospital_treatments_insert_admin_only
  ON public.hms_hospital_treatments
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

CREATE POLICY hms_hospital_treatments_update_admin_only
  ON public.hms_hospital_treatments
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

CREATE POLICY hms_hospital_treatments_delete_admin_only
  ON public.hms_hospital_treatments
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
