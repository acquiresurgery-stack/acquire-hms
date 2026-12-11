-- =============================================================================
-- Acquire HMS — Complete Idempotent Supabase Schema, Backfill & RLS Audit Script
-- Safe to run multiple times in Supabase SQL Editor without deleting data.
-- Ensures EVERY field across all tables stores and displays accurately.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. HOSPITALS (public.hms_hospitals)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hms_hospitals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text DEFAULT '',
  address text DEFAULT '',
  phone text DEFAULT '',
  email text DEFAULT '',
  contact_person text DEFAULT '',
  status text DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE IF EXISTS public.hms_hospitals
  ADD COLUMN IF NOT EXISTS code text DEFAULT '',
  ADD COLUMN IF NOT EXISTS address text DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone text DEFAULT '',
  ADD COLUMN IF NOT EXISTS email text DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_person text DEFAULT '',
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();

-- -----------------------------------------------------------------------------
-- 2. USER PROFILES (public.hms_user_profiles)
-- -----------------------------------------------------------------------------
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
  hospital_id uuid REFERENCES public.hms_hospitals(id) ON DELETE SET NULL,
  status text DEFAULT 'active',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE IF EXISTS public.hms_user_profiles
  ADD COLUMN IF NOT EXISTS auth_user_id uuid,
  ADD COLUMN IF NOT EXISTS phone_normalized text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS password text,
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS password_salt text,
  ADD COLUMN IF NOT EXISTS hospital_id uuid,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_hms_user_profiles_auth_user_id
  ON public.hms_user_profiles (auth_user_id);
CREATE INDEX IF NOT EXISTS idx_hms_user_profiles_phone_normalized
  ON public.hms_user_profiles (phone_normalized);
CREATE INDEX IF NOT EXISTS idx_hms_user_profiles_phone
  ON public.hms_user_profiles (phone);
CREATE INDEX IF NOT EXISTS idx_hms_user_profiles_email
  ON public.hms_user_profiles (email);

-- -----------------------------------------------------------------------------
-- 3. HOSPITAL-WISE TREATMENTS & SURGERY COSTS (public.hms_hospital_treatments)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hms_hospital_treatments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid NOT NULL REFERENCES public.hms_hospitals(id) ON DELETE CASCADE,
  name text NOT NULL,
  department text DEFAULT 'General Surgery',
  description text DEFAULT '',
  price numeric(12, 2) DEFAULT 0,
  surgery_cost numeric(12, 2),
  min_price numeric(12, 2),
  max_price numeric(12, 2),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE IF EXISTS public.hms_hospital_treatments
  ADD COLUMN IF NOT EXISTS department text DEFAULT 'General Surgery',
  ADD COLUMN IF NOT EXISTS description text DEFAULT '',
  ADD COLUMN IF NOT EXISTS price numeric(12, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS surgery_cost numeric(12, 2),
  ADD COLUMN IF NOT EXISTS min_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS max_price numeric(12, 2),
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- Backfill surgery_cost from existing price without overwriting saved values
UPDATE public.hms_hospital_treatments
SET surgery_cost = price
WHERE surgery_cost IS NULL
  AND price IS NOT NULL
  AND price > 0;

UPDATE public.hms_hospital_treatments
SET
  min_price = COALESCE(NULLIF(min_price, 0), NULLIF(surgery_cost, 0), NULLIF(price, 0)),
  max_price = COALESCE(NULLIF(max_price, 0), NULLIF(min_price, 0), NULLIF(surgery_cost, 0), NULLIF(price, 0))
WHERE min_price IS NULL
   OR max_price IS NULL;

CREATE INDEX IF NOT EXISTS idx_hms_hospital_treatments_hospital_id
  ON public.hms_hospital_treatments (hospital_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'hms_hospital_treatments_surgery_cost_nonneg'
  ) THEN
    ALTER TABLE public.hms_hospital_treatments
      ADD CONSTRAINT hms_hospital_treatments_surgery_cost_nonneg
      CHECK (surgery_cost IS NULL OR surgery_cost >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'hms_hospital_treatments_price_range_valid'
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

-- -----------------------------------------------------------------------------
-- 4. DOCTORS, SCHEDULES & LONG LEAVES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hms_doctors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid REFERENCES public.hms_hospitals(id) ON DELETE CASCADE,
  name text NOT NULL,
  department text DEFAULT '',
  specialization text DEFAULT '',
  phone text DEFAULT '',
  availability_status text DEFAULT 'Available',
  availability_updated_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE IF EXISTS public.hms_doctors
  ADD COLUMN IF NOT EXISTS department text DEFAULT '',
  ADD COLUMN IF NOT EXISTS specialization text DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone text DEFAULT '',
  ADD COLUMN IF NOT EXISTS availability_status text DEFAULT 'Available',
  ADD COLUMN IF NOT EXISTS availability_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();

CREATE TABLE IF NOT EXISTS public.hms_doctor_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.hms_doctors(id) ON DELETE CASCADE,
  day_of_week text NOT NULL,
  start_time text NOT NULL,
  end_time text NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hms_doctor_schedules_doctor_id
  ON public.hms_doctor_schedules (doctor_id);

CREATE TABLE IF NOT EXISTS public.hms_doctor_long_leaves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id uuid NOT NULL REFERENCES public.hms_doctors(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hms_doctor_long_leaves_doctor_id
  ON public.hms_doctor_long_leaves (doctor_id);

-- -----------------------------------------------------------------------------
-- 5. PATIENTS (public.hms_patients) — Full Column Audit
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hms_patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id uuid REFERENCES public.hms_hospitals(id) ON DELETE SET NULL,
  patient_code text,
  case_number text,
  name text NOT NULL,
  mobile text DEFAULT '',
  mobile_normalized text,
  age integer,
  gender text DEFAULT '',
  address text DEFAULT '',
  email text DEFAULT '',
  blood_group text DEFAULT '',
  medical_history text DEFAULT '',
  condition text DEFAULT '',
  occupation text DEFAULT '',
  assigned_doctor text DEFAULT '',
  how_did_you_hear_about_us text DEFAULT '',
  has_insurance text DEFAULT 'No',
  insurance_company text DEFAULT '',
  source_details text DEFAULT '',
  registration_completed boolean DEFAULT false,
  registered_at timestamptz,
  registered_by text,
  appointment_id uuid,
  registered_appointment_ids jsonb DEFAULT '[]'::jsonb,
  lead_status text DEFAULT 'Open',
  lead_closed_at timestamptz,
  lead_closed_by text,
  package_amount numeric(12, 2),
  package_remarks text,
  package_updated_at timestamptz,
  cancellation_reason text,
  surgery_cancelled_at timestamptz,
  surgery_cancelled_by text,
  booked_by text,
  booked_by_user_id text,
  booked_by_role text,
  original_booked_by text,
  original_booked_by_user_id text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE IF EXISTS public.hms_patients
  ADD COLUMN IF NOT EXISTS patient_code text,
  ADD COLUMN IF NOT EXISTS case_number text,
  ADD COLUMN IF NOT EXISTS mobile_normalized text,
  ADD COLUMN IF NOT EXISTS age integer,
  ADD COLUMN IF NOT EXISTS gender text DEFAULT '',
  ADD COLUMN IF NOT EXISTS address text DEFAULT '',
  ADD COLUMN IF NOT EXISTS email text DEFAULT '',
  ADD COLUMN IF NOT EXISTS blood_group text DEFAULT '',
  ADD COLUMN IF NOT EXISTS medical_history text DEFAULT '',
  ADD COLUMN IF NOT EXISTS condition text DEFAULT '',
  ADD COLUMN IF NOT EXISTS occupation text DEFAULT '',
  ADD COLUMN IF NOT EXISTS assigned_doctor text DEFAULT '',
  ADD COLUMN IF NOT EXISTS how_did_you_hear_about_us text DEFAULT '',
  ADD COLUMN IF NOT EXISTS has_insurance text DEFAULT 'No',
  ADD COLUMN IF NOT EXISTS insurance_company text DEFAULT '',
  ADD COLUMN IF NOT EXISTS source_details text DEFAULT '',
  ADD COLUMN IF NOT EXISTS registration_completed boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS registered_at timestamptz,
  ADD COLUMN IF NOT EXISTS registered_by text,
  ADD COLUMN IF NOT EXISTS appointment_id uuid,
  ADD COLUMN IF NOT EXISTS registered_appointment_ids jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS lead_status text DEFAULT 'Open',
  ADD COLUMN IF NOT EXISTS lead_closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS lead_closed_by text,
  ADD COLUMN IF NOT EXISTS package_amount numeric(12, 2),
  ADD COLUMN IF NOT EXISTS package_remarks text,
  ADD COLUMN IF NOT EXISTS package_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS surgery_cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS surgery_cancelled_by text,
  ADD COLUMN IF NOT EXISTS booked_by text,
  ADD COLUMN IF NOT EXISTS booked_by_user_id text,
  ADD COLUMN IF NOT EXISTS booked_by_role text,
  ADD COLUMN IF NOT EXISTS original_booked_by text,
  ADD COLUMN IF NOT EXISTS original_booked_by_user_id text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_hms_patients_hospital_id
  ON public.hms_patients (hospital_id);
CREATE INDEX IF NOT EXISTS idx_hms_patients_patient_code
  ON public.hms_patients (patient_code);
CREATE INDEX IF NOT EXISTS idx_hms_patients_mobile_normalized
  ON public.hms_patients (mobile_normalized);

-- -----------------------------------------------------------------------------
-- 6. APPOINTMENTS (public.hms_appointments + mirror public.himas_appointments)
--    Adds ALL clinical, stage, follow-up, surgery, confirmation & ownership columns
-- -----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.hms_appointments
  ADD COLUMN IF NOT EXISTS patient_id text,
  ADD COLUMN IF NOT EXISTS patient_name text,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS age text,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS department text,
  ADD COLUMN IF NOT EXISTS doctor_name text,
  ADD COLUMN IF NOT EXISTS chief_complaint text,
  ADD COLUMN IF NOT EXISTS booking_source text,
  ADD COLUMN IF NOT EXISTS source_details text,
  ADD COLUMN IF NOT EXISTS visit_type text DEFAULT 'New',
  ADD COLUMN IF NOT EXISTS is_revisit boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS previous_appointment_id uuid,
  ADD COLUMN IF NOT EXISTS appointment_date date,
  ADD COLUMN IF NOT EXISTS appointment_time text,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'Scheduled',
  ADD COLUMN IF NOT EXISTS clinical_stage text DEFAULT 'OPD',
  ADD COLUMN IF NOT EXISTS confirmation_status text DEFAULT 'Pending Confirmation',
  ADD COLUMN IF NOT EXISTS confirmation_timestamp timestamptz,
  ADD COLUMN IF NOT EXISTS confirmed_by text,
  ADD COLUMN IF NOT EXISTS confirmation_notes text,
  ADD COLUMN IF NOT EXISTS not_arrived_reason text,
  ADD COLUMN IF NOT EXISTS not_arrived_updated_by text,
  ADD COLUMN IF NOT EXISTS not_arrived_at timestamptz,
  ADD COLUMN IF NOT EXISTS rescheduled_from jsonb,
  ADD COLUMN IF NOT EXISTS reschedule_history jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status_history jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS remarks text DEFAULT '',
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
  ADD COLUMN IF NOT EXISTS surgery_budget numeric(12, 2),
  ADD COLUMN IF NOT EXISTS package_amount numeric(12, 2),
  ADD COLUMN IF NOT EXISTS package_remarks text,
  ADD COLUMN IF NOT EXISTS package_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS final_surgery_amount numeric(12, 2),
  ADD COLUMN IF NOT EXISTS surgery_completed_date date,
  ADD COLUMN IF NOT EXISTS revenue numeric(12, 2),
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS surgery_cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS surgery_cancelled_by text,
  ADD COLUMN IF NOT EXISTS lead_status text DEFAULT 'Open',
  ADD COLUMN IF NOT EXISTS lead_closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS lead_closed_by text,
  ADD COLUMN IF NOT EXISTS occupation text,
  ADD COLUMN IF NOT EXISTS has_insurance text DEFAULT 'No',
  ADD COLUMN IF NOT EXISTS insurance_company text,
  ADD COLUMN IF NOT EXISTS registration_completed boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS registered_at timestamptz,
  ADD COLUMN IF NOT EXISTS registered_by text,
  ADD COLUMN IF NOT EXISTS registered_by_user_id text,
  ADD COLUMN IF NOT EXISTS arrival_date date,
  ADD COLUMN IF NOT EXISTS arrived_at timestamptz,
  ADD COLUMN IF NOT EXISTS booked_by text,
  ADD COLUMN IF NOT EXISTS booked_by_user_id text,
  ADD COLUMN IF NOT EXISTS booked_by_role text,
  ADD COLUMN IF NOT EXISTS original_booked_by text,
  ADD COLUMN IF NOT EXISTS original_booked_by_user_id text,
  ADD COLUMN IF NOT EXISTS salesperson_name text,
  ADD COLUMN IF NOT EXISTS acquire_opd_member_name text,
  ADD COLUMN IF NOT EXISTS booking_date date;

-- Mirror columns on public.himas_appointments (if the mirror table exists)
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
  ADD COLUMN IF NOT EXISTS surgery_budget numeric(12, 2),
  ADD COLUMN IF NOT EXISTS package_amount numeric(12, 2),
  ADD COLUMN IF NOT EXISTS package_remarks text,
  ADD COLUMN IF NOT EXISTS package_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS final_surgery_amount numeric(12, 2),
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
  ADD COLUMN IF NOT EXISTS revenue numeric(12, 2),
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS surgery_cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS surgery_cancelled_by text,
  ADD COLUMN IF NOT EXISTS occupation text,
  ADD COLUMN IF NOT EXISTS has_insurance text DEFAULT 'No',
  ADD COLUMN IF NOT EXISTS insurance_company text,
  ADD COLUMN IF NOT EXISTS registration_completed boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS registered_at timestamptz,
  ADD COLUMN IF NOT EXISTS registered_by text,
  ADD COLUMN IF NOT EXISTS registered_by_user_id text,
  ADD COLUMN IF NOT EXISTS arrival_date date,
  ADD COLUMN IF NOT EXISTS arrived_at timestamptz,
  ADD COLUMN IF NOT EXISTS booked_by text,
  ADD COLUMN IF NOT EXISTS booked_by_user_id text,
  ADD COLUMN IF NOT EXISTS booked_by_role text,
  ADD COLUMN IF NOT EXISTS original_booked_by text,
  ADD COLUMN IF NOT EXISTS original_booked_by_user_id text,
  ADD COLUMN IF NOT EXISTS salesperson_name text,
  ADD COLUMN IF NOT EXISTS acquire_opd_member_name text,
  ADD COLUMN IF NOT EXISTS booking_date date;

-- Backfill missing columns on hms_appointments from himas_appointments (if both tables exist)
DO $$
DECLARE
  a_booked_type text;
  a_orig_type text;
BEGIN
  IF to_regclass('public.himas_appointments') IS NOT NULL
     AND to_regclass('public.hms_appointments') IS NOT NULL THEN
    UPDATE public.hms_appointments a
    SET
      booked_by = COALESCE(a.booked_by, h.booked_by),
      booked_by_role = COALESCE(a.booked_by_role, h.booked_by_role),
      original_booked_by = COALESCE(a.original_booked_by, h.original_booked_by),
      doctor_name = COALESCE(a.doctor_name, h.doctor_name),
      department = COALESCE(a.department, h.department),
      chief_complaint = COALESCE(a.chief_complaint, h.chief_complaint),
      remarks = COALESCE(NULLIF(a.remarks, ''), h.remarks)
    FROM public.himas_appointments h
    WHERE h.id = a.id;

    SELECT data_type INTO a_booked_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'hms_appointments' AND column_name = 'booked_by_user_id';

    IF a_booked_type = 'uuid' THEN
      UPDATE public.hms_appointments a
      SET booked_by_user_id = h.booked_by_user_id::uuid
      FROM public.himas_appointments h
      WHERE h.id = a.id
        AND a.booked_by_user_id IS NULL
        AND h.booked_by_user_id IS NOT NULL
        AND h.booked_by_user_id::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
    ELSIF a_booked_type IS NOT NULL THEN
      UPDATE public.hms_appointments a
      SET booked_by_user_id = h.booked_by_user_id::text
      FROM public.himas_appointments h
      WHERE h.id = a.id
        AND (a.booked_by_user_id IS NULL OR a.booked_by_user_id = '')
        AND h.booked_by_user_id IS NOT NULL;
    END IF;

    SELECT data_type INTO a_orig_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'hms_appointments' AND column_name = 'original_booked_by_user_id';

    IF a_orig_type = 'uuid' THEN
      UPDATE public.hms_appointments a
      SET original_booked_by_user_id = h.original_booked_by_user_id::uuid
      FROM public.himas_appointments h
      WHERE h.id = a.id
        AND a.original_booked_by_user_id IS NULL
        AND h.original_booked_by_user_id IS NOT NULL
        AND h.original_booked_by_user_id::text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
    ELSIF a_orig_type IS NOT NULL THEN
      UPDATE public.hms_appointments a
      SET original_booked_by_user_id = h.original_booked_by_user_id::text
      FROM public.himas_appointments h
      WHERE h.id = a.id
        AND (a.original_booked_by_user_id IS NULL OR a.original_booked_by_user_id = '')
        AND h.original_booked_by_user_id IS NOT NULL;
    END IF;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_hms_appointments_booked_by_user
  ON public.hms_appointments (booked_by_user_id);

CREATE INDEX IF NOT EXISTS idx_hms_appointments_pending_followup_schedule
  ON public.hms_appointments (hospital_id, follow_up_status, next_follow_up_date, next_follow_up_time)
  WHERE follow_up_status IS DISTINCT FROM 'completed'
    AND (next_follow_up_date IS NOT NULL OR follow_up_date IS NOT NULL);

-- -----------------------------------------------------------------------------
-- 7. UNIFIED PATIENT FOLLOW-UPS (public.hms_patient_followups)
-- -----------------------------------------------------------------------------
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

ALTER TABLE IF EXISTS public.hms_patient_followups
  ADD COLUMN IF NOT EXISTS patient_record_id text,
  ADD COLUMN IF NOT EXISTS patient_mobile text DEFAULT '',
  ADD COLUMN IF NOT EXISTS hospital_id uuid REFERENCES public.hms_hospitals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS appointment_id uuid REFERENCES public.hms_appointments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS scheduled_time text DEFAULT '',
  ADD COLUMN IF NOT EXISTS latest_note text DEFAULT '',
  ADD COLUMN IF NOT EXISTS notes_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS assigned_staff_id text,
  ADD COLUMN IF NOT EXISTS assigned_staff_name text DEFAULT '',
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_date date,
  ADD COLUMN IF NOT EXISTS completed_time text DEFAULT '',
  ADD COLUMN IF NOT EXISTS completed_by text DEFAULT '',
  ADD COLUMN IF NOT EXISTS completed_by_user_id text,
  ADD COLUMN IF NOT EXISTS completed_notes text DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by text DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by_user_id text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_by text DEFAULT '';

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
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id::text = hms_patient_followups.hospital_id::text)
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
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id::text = hms_patient_followups.hospital_id::text)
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
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id::text = hms_patient_followups.hospital_id::text)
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

-- -----------------------------------------------------------------------------
-- 8. SALES FOLLOW-UPS LOG (public.hms_sales_followups)
-- -----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.hms_sales_followups
  ADD COLUMN IF NOT EXISTS follow_up_time text,
  ADD COLUMN IF NOT EXISTS next_follow_up_time text,
  ADD COLUMN IF NOT EXISTS follow_up_type text,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_by text;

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
        AND u.status IS DISTINCT FROM 'Inactive'
        AND (
          u.role = 'admin'
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id::text = hms_sales_followups.hospital_id::text)
          OR (u.role = 'sales' AND u.id::text = hms_sales_followups.created_by_user_id::text)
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
        AND u.status IS DISTINCT FROM 'Inactive'
        AND (
          u.role = 'admin'
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id::text = hms_sales_followups.hospital_id::text)
          OR (u.role = 'sales' AND u.id::text = hms_sales_followups.created_by_user_id::text)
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
          OR (u.role IN ('front_desk', 'hospital_admin') AND u.hospital_id::text = hms_sales_followups.hospital_id::text)
          OR (u.role = 'sales' AND u.id::text = hms_sales_followups.created_by_user_id::text)
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 9. APPEND-ONLY SHARED PATIENT NOTES (public.hms_patient_notes)
--    Uses PostgreSQL DEFAULT now() for exact DB timestamp (displayed in IST)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hms_patient_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id text NOT NULL,
  case_number text DEFAULT '',
  patient_record_id text DEFAULT '',
  appointment_id uuid REFERENCES public.hms_appointments(id) ON DELETE SET NULL,
  patient_name text NOT NULL,
  patient_mobile text DEFAULT '',
  hospital_id uuid REFERENCES public.hms_hospitals(id) ON DELETE SET NULL,
  note text NOT NULL CHECK (char_length(btrim(note)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by_user_id text NOT NULL DEFAULT '',
  created_by_name text NOT NULL,
  created_by_role text NOT NULL
);

ALTER TABLE IF EXISTS public.hms_patient_notes
  ADD COLUMN IF NOT EXISTS case_number text DEFAULT '',
  ADD COLUMN IF NOT EXISTS patient_record_id text DEFAULT '',
  ADD COLUMN IF NOT EXISTS appointment_id uuid REFERENCES public.hms_appointments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS patient_mobile text DEFAULT '',
  ADD COLUMN IF NOT EXISTS hospital_id uuid REFERENCES public.hms_hospitals(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS created_by_user_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by_name text NOT NULL DEFAULT 'Staff',
  ADD COLUMN IF NOT EXISTS created_by_role text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_hms_patient_notes_patient_created
  ON public.hms_patient_notes (patient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_hms_patient_notes_appointment_created
  ON public.hms_patient_notes (appointment_id, created_at DESC)
  WHERE appointment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_hms_patient_notes_case_created
  ON public.hms_patient_notes (case_number, created_at DESC)
  WHERE case_number IS NOT NULL AND case_number <> '';

CREATE INDEX IF NOT EXISTS idx_hms_patient_notes_record_created
  ON public.hms_patient_notes (patient_record_id, created_at DESC)
  WHERE patient_record_id IS NOT NULL AND patient_record_id <> '';

CREATE INDEX IF NOT EXISTS idx_hms_patient_notes_mobile_created
  ON public.hms_patient_notes (patient_mobile, created_at DESC)
  WHERE patient_mobile IS NOT NULL AND patient_mobile <> '';

CREATE INDEX IF NOT EXISTS idx_hms_patient_notes_hospital_created
  ON public.hms_patient_notes (hospital_id, created_at DESC)
  WHERE hospital_id IS NOT NULL;

ALTER TABLE public.hms_patient_notes ENABLE ROW LEVEL SECURITY;

-- Append-only RBAC: Sales & Front Desk see all shared notes for accessible patients;
-- existing notes can NEVER be updated or deleted.
DROP POLICY IF EXISTS hms_patient_notes_select_scoped ON public.hms_patient_notes;
CREATE POLICY hms_patient_notes_select_scoped
  ON public.hms_patient_notes
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND u.status IS DISTINCT FROM 'Inactive'
        AND (
          u.role = 'admin'
          OR (
            u.role IN ('front_desk', 'hospital_admin')
            AND u.hospital_id IS NOT NULL
            AND (
              u.hospital_id::text = hms_patient_notes.hospital_id::text
              OR EXISTS (
                SELECT 1
                FROM public.hms_appointments a
                WHERE a.hospital_id::text = u.hospital_id::text
                  AND (
                    (hms_patient_notes.appointment_id IS NOT NULL AND a.id = hms_patient_notes.appointment_id)
                    OR a.patient_id = hms_patient_notes.patient_id
                    OR (hms_patient_notes.case_number <> '' AND a.patient_id = hms_patient_notes.case_number)
                  )
              )
            )
          )
          OR (
            u.role = 'sales'
            AND (
              u.id::text = hms_patient_notes.created_by_user_id
              OR EXISTS (
                SELECT 1
                FROM public.hms_appointments a
                WHERE a.booked_by_user_id::text = u.id::text
                  AND (
                    (hms_patient_notes.appointment_id IS NOT NULL AND a.id = hms_patient_notes.appointment_id)
                    OR a.patient_id = hms_patient_notes.patient_id
                    OR (
                      hms_patient_notes.case_number <> ''
                      AND a.patient_id = hms_patient_notes.case_number
                    )
                    OR (
                      hms_patient_notes.patient_mobile <> ''
                      AND right(regexp_replace(coalesce(a.phone, ''), '\D', '', 'g'), 10) =
                          right(regexp_replace(hms_patient_notes.patient_mobile, '\D', '', 'g'), 10)
                    )
                  )
              )
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS hms_patient_notes_insert_scoped ON public.hms_patient_notes;
CREATE POLICY hms_patient_notes_insert_scoped
  ON public.hms_patient_notes
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.hms_user_profiles u
      WHERE u.auth_user_id = auth.uid()
        AND u.status IS DISTINCT FROM 'Inactive'
        AND (
          u.role = 'admin'
          OR (
            u.role IN ('front_desk', 'hospital_admin')
            AND u.hospital_id IS NOT NULL
            AND u.hospital_id::text = hms_patient_notes.hospital_id::text
          )
          OR (
            u.role = 'sales'
            AND u.id::text = hms_patient_notes.created_by_user_id
          )
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 10. CENTRALIZED DEPARTMENTS MANAGEMENT (public.hms_departments)
-- -----------------------------------------------------------------------------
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

ALTER TABLE IF EXISTS public.hms_departments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS hms_departments_select_authenticated ON public.hms_departments;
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

DROP POLICY IF EXISTS hms_departments_insert_admin_only ON public.hms_departments;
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

DROP POLICY IF EXISTS hms_departments_update_admin_only ON public.hms_departments;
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

DROP POLICY IF EXISTS hms_departments_delete_admin_only ON public.hms_departments;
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

-- -----------------------------------------------------------------------------
-- 11. RELOAD POSTGREST SCHEMA CACHE
-- -----------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
