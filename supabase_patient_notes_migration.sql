-- Idempotent Centralized Patient Notes Schema & Append-Only RLS Migration for Acquire HMS
-- Safe to run multiple times without modifying existing data.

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
  ADD COLUMN IF NOT EXISTS appointment_id uuid REFERENCES public.hms_appointments(id) ON DELETE SET NULL;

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

-- Append-only RBAC policies: authorized staff can read & insert notes for accessible patients;
-- existing notes cannot be overwritten, updated, or deleted.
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
              u.hospital_id = hms_patient_notes.hospital_id
              OR EXISTS (
                SELECT 1
                FROM public.hms_appointments a
                WHERE a.hospital_id = u.hospital_id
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
            AND u.hospital_id = hms_patient_notes.hospital_id
          )
          OR (
            u.role = 'sales'
            AND u.id::text = hms_patient_notes.created_by_user_id
          )
        )
    )
  );

NOTIFY pgrst, 'reload schema';
