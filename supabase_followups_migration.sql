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
  ADD COLUMN IF NOT EXISTS follow_up_type text,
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
  ADD COLUMN IF NOT EXISTS follow_up_type text,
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
  ADD COLUMN IF NOT EXISTS lead_closed_by text,
  ADD COLUMN IF NOT EXISTS not_arrived_reason text,
  ADD COLUMN IF NOT EXISTS not_arrived_updated_by text,
  ADD COLUMN IF NOT EXISTS not_arrived_at timestamptz,
  ADD COLUMN IF NOT EXISTS rescheduled_from jsonb,
  ADD COLUMN IF NOT EXISTS reschedule_history jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status_history jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS revenue numeric,
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS surgery_cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS surgery_cancelled_by text,
  ADD COLUMN IF NOT EXISTS occupation text,
  ADD COLUMN IF NOT EXISTS has_insurance text DEFAULT 'No',
  ADD COLUMN IF NOT EXISTS insurance_company text,
  ADD COLUMN IF NOT EXISTS registration_completed boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS registered_at timestamptz,
  ADD COLUMN IF NOT EXISTS registered_by text,
  ADD COLUMN IF NOT EXISTS arrival_date date,
  ADD COLUMN IF NOT EXISTS arrived_at timestamptz,
  ADD COLUMN IF NOT EXISTS booked_by text,
  ADD COLUMN IF NOT EXISTS booked_by_role text,
  ADD COLUMN IF NOT EXISTS original_booked_by text,
  ADD COLUMN IF NOT EXISTS salesperson_name text,
  ADD COLUMN IF NOT EXISTS acquire_opd_member_name text,
  ADD COLUMN IF NOT EXISTS booking_date date;

-- 3. New Follow-Up fields on hms_sales_followups
ALTER TABLE IF EXISTS public.hms_sales_followups
  ADD COLUMN IF NOT EXISTS follow_up_time text,
  ADD COLUMN IF NOT EXISTS next_follow_up_time text,
  ADD COLUMN IF NOT EXISTS follow_up_type text,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_by text;

-- 4. Dedicated Patient Follow-Ups table (supports Package, Surgery Recommended, General Follow-ups & notes history)
CREATE TABLE IF NOT EXISTS public.hms_patient_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id text NOT NULL,
  patient_record_id text,
  patient_name text NOT NULL,
  patient_mobile text DEFAULT '',
  hospital_id uuid REFERENCES public.hms_hospitals(id) ON DELETE SET NULL,
  appointment_id uuid REFERENCES public.hms_appointments(id) ON DELETE SET NULL,
  follow_up_type text NOT NULL DEFAULT 'General Follow-up'
    CHECK (follow_up_type IN ('Package Follow-up', 'Surgery Recommended Follow-up', 'General Follow-up')),
  scheduled_date date NOT NULL,
  scheduled_time text DEFAULT '',
  status text NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Follow-up Done', 'Rescheduled')),
  latest_note text DEFAULT '',
  notes_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  assigned_staff_id text,
  assigned_staff_name text DEFAULT '',
  completed_at timestamptz,
  completed_date date,
  completed_time text DEFAULT '',
  completed_by text DEFAULT '',
  completed_by_user_id text,
  completed_notes text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text DEFAULT '',
  created_by_user_id text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text DEFAULT ''
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hms_patient_followups_appointment_unique
  ON public.hms_patient_followups (appointment_id)
  WHERE appointment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_hms_patient_followups_schedule
  ON public.hms_patient_followups (status, scheduled_date, hospital_id);

CREATE INDEX IF NOT EXISTS idx_hms_patient_followups_patient
  ON public.hms_patient_followups (patient_id, updated_at DESC);

ALTER TABLE public.hms_patient_followups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hms_patient_followups_select_scoped ON public.hms_patient_followups;
CREATE POLICY hms_patient_followups_select_scoped
  ON public.hms_patient_followups
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND u.status IS DISTINCT FROM 'Inactive'
        AND (
          u.role = 'admin'
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id = hms_patient_followups.hospital_id)
          OR (
            u.role = 'sales'
            AND (
              u.id::text = hms_patient_followups.created_by_user_id
              OR u.id::text = hms_patient_followups.assigned_staff_id
              OR EXISTS (
                SELECT 1
                FROM public.hms_appointments a
                WHERE a.booked_by_user_id::text = u.id::text
                  AND (
                    (hms_patient_followups.appointment_id IS NOT NULL AND a.id = hms_patient_followups.appointment_id)
                    OR a.patient_id = hms_patient_followups.patient_id
                  )
              )
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS hms_patient_followups_write_scoped ON public.hms_patient_followups;
CREATE POLICY hms_patient_followups_write_scoped
  ON public.hms_patient_followups
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND u.status IS DISTINCT FROM 'Inactive'
        AND (
          u.role = 'admin'
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id = hms_patient_followups.hospital_id)
          OR (
            u.role = 'sales'
            AND (
              u.id::text = hms_patient_followups.created_by_user_id
              OR u.id::text = hms_patient_followups.assigned_staff_id
              OR EXISTS (
                SELECT 1
                FROM public.hms_appointments a
                WHERE a.booked_by_user_id::text = u.id::text
                  AND (
                    (hms_patient_followups.appointment_id IS NOT NULL AND a.id = hms_patient_followups.appointment_id)
                    OR a.patient_id = hms_patient_followups.patient_id
                  )
              )
            )
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND u.status IS DISTINCT FROM 'Inactive'
        AND (
          u.role = 'admin'
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id = hms_patient_followups.hospital_id)
          OR (
            u.role = 'sales'
            AND (
              u.id::text = hms_patient_followups.created_by_user_id
              OR u.id::text = hms_patient_followups.assigned_staff_id
              OR EXISTS (
                SELECT 1
                FROM public.hms_appointments a
                WHERE a.booked_by_user_id::text = u.id::text
                  AND (
                    (hms_patient_followups.appointment_id IS NOT NULL AND a.id = hms_patient_followups.appointment_id)
                    OR a.patient_id = hms_patient_followups.patient_id
                  )
              )
            )
          )
        )
    )
  );

-- 5. Index for due / scheduled / overdue Pending Follow-Ups queries
CREATE INDEX IF NOT EXISTS idx_hms_appointments_pending_followup_schedule
  ON public.hms_appointments (hospital_id, follow_up_status, next_follow_up_date, next_follow_up_time)
  WHERE follow_up_status IS DISTINCT FROM 'completed'
    AND (next_follow_up_date IS NOT NULL OR follow_up_date IS NOT NULL);

-- 6. Role-Based Row-Level Security (RLS) on hms_sales_followups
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

NOTIFY pgrst, 'reload schema';
