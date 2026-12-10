-- Idempotent Follow-Up Schema & RLS Migration for Acquire HMS
-- Safe to run multiple times without modifying existing data.

-- 1. New Follow-Up & Surgery Completed fields on hms_appointments
ALTER TABLE IF EXISTS public.hms_appointments
  ADD COLUMN IF NOT EXISTS follow_up_date date,
  ADD COLUMN IF NOT EXISTS follow_up_time text,
  ADD COLUMN IF NOT EXISTS next_follow_up_date date,
  ADD COLUMN IF NOT EXISTS next_follow_up_time text,
  ADD COLUMN IF NOT EXISTS last_follow_up_date date,
  ADD COLUMN IF NOT EXISTS last_follow_up_time text,
  ADD COLUMN IF NOT EXISTS follow_up_remarks text,
  ADD COLUMN IF NOT EXISTS follow_up_notes text,
  ADD COLUMN IF NOT EXISTS follow_up_conversation_notes text,
  ADD COLUMN IF NOT EXISTS follow_up_status text,
  ADD COLUMN IF NOT EXISTS follow_up_completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS follow_up_completed_by text,
  ADD COLUMN IF NOT EXISTS follow_up_history jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS surgery_date date,
  ADD COLUMN IF NOT EXISTS surgery_name text,
  ADD COLUMN IF NOT EXISTS surgeon_name text,
  ADD COLUMN IF NOT EXISTS surgery_budget numeric,
  ADD COLUMN IF NOT EXISTS package_amount numeric,
  ADD COLUMN IF NOT EXISTS package_remarks text,
  ADD COLUMN IF NOT EXISTS package_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS final_surgery_amount numeric,
  ADD COLUMN IF NOT EXISTS surgery_completed_date date,
  ADD COLUMN IF NOT EXISTS lead_status text DEFAULT 'Open',
  ADD COLUMN IF NOT EXISTS lead_closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS lead_closed_by text;

-- 2. Mirror Follow-Up & Surgery Completed fields on himas_appointments (if present)
ALTER TABLE IF EXISTS public.himas_appointments
  ADD COLUMN IF NOT EXISTS booking_status text,
  ADD COLUMN IF NOT EXISTS follow_up_date date,
  ADD COLUMN IF NOT EXISTS follow_up_time text,
  ADD COLUMN IF NOT EXISTS next_follow_up_date date,
  ADD COLUMN IF NOT EXISTS next_follow_up_time text,
  ADD COLUMN IF NOT EXISTS last_follow_up_date date,
  ADD COLUMN IF NOT EXISTS last_follow_up_time text,
  ADD COLUMN IF NOT EXISTS follow_up_notes text,
  ADD COLUMN IF NOT EXISTS follow_up_status text,
  ADD COLUMN IF NOT EXISTS follow_up_completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS follow_up_completed_by text,
  ADD COLUMN IF NOT EXISTS surgery_date date,
  ADD COLUMN IF NOT EXISTS surgery_name text,
  ADD COLUMN IF NOT EXISTS surgeon_name text,
  ADD COLUMN IF NOT EXISTS surgery_budget numeric,
  ADD COLUMN IF NOT EXISTS package_amount numeric,
  ADD COLUMN IF NOT EXISTS package_remarks text,
  ADD COLUMN IF NOT EXISTS package_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS final_surgery_amount numeric,
  ADD COLUMN IF NOT EXISTS surgery_completed_date date,
  ADD COLUMN IF NOT EXISTS lead_status text DEFAULT 'Open',
  ADD COLUMN IF NOT EXISTS lead_closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS lead_closed_by text;

-- 3. New Follow-Up fields on hms_sales_followups
ALTER TABLE IF EXISTS public.hms_sales_followups
  ADD COLUMN IF NOT EXISTS follow_up_time text,
  ADD COLUMN IF NOT EXISTS next_follow_up_time text,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_by text;

-- 4. Index for due / scheduled / overdue Pending Follow-Ups queries
CREATE INDEX IF NOT EXISTS idx_hms_appointments_pending_followup_schedule
  ON public.hms_appointments (hospital_id, follow_up_status, next_follow_up_date, next_follow_up_time)
  WHERE follow_up_status IS DISTINCT FROM 'completed'
    AND (next_follow_up_date IS NOT NULL OR follow_up_date IS NOT NULL);

-- 5. Role-Based Row-Level Security (RLS) on hms_sales_followups
ALTER TABLE IF EXISTS public.hms_sales_followups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hms_followups_select_scoped ON public.hms_sales_followups;
CREATE POLICY hms_followups_select_scoped
  ON public.hms_sales_followups
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND (
          u.role = 'admin'
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id = hms_sales_followups.hospital_id)
          OR (u.role = 'sales' AND u.id = hms_sales_followups.created_by_user_id)
        )
    )
  );

DROP POLICY IF EXISTS hms_followups_write_scoped ON public.hms_sales_followups;
CREATE POLICY hms_followups_write_scoped
  ON public.hms_sales_followups
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND (
          u.role = 'admin'
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id = hms_sales_followups.hospital_id)
          OR (u.role = 'sales' AND u.id = hms_sales_followups.created_by_user_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND (
          u.role = 'admin'
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id = hms_sales_followups.hospital_id)
          OR (u.role = 'sales' AND u.id = hms_sales_followups.created_by_user_id)
        )
    )
  );
