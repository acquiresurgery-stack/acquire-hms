-- Idempotent Hospital-Wise Treatment Surgery Cost Migration for Acquire HMS
-- Safe to run multiple times without deleting or duplicating existing treatment records.

ALTER TABLE IF EXISTS public.hms_hospital_treatments
  ADD COLUMN IF NOT EXISTS surgery_cost numeric(12, 2);

-- Backfill surgery_cost from existing price column where surgery_cost is null
UPDATE public.hms_hospital_treatments
SET surgery_cost = price
WHERE surgery_cost IS NULL
  AND price IS NOT NULL
  AND price > 0;

-- Keep updated_at available for audit tracking when treatments are edited
ALTER TABLE IF EXISTS public.hms_hospital_treatments
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Ensure fast hospital-scoped treatment lookups
CREATE INDEX IF NOT EXISTS idx_hms_hospital_treatments_hospital_id
  ON public.hms_hospital_treatments (hospital_id);

-- Enforce non-negative surgery_cost when provided (idempotent constraint)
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
END $$;

NOTIFY pgrst, 'reload schema';
