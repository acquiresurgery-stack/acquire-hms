import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Save, AlertCircle, Building2, UserCheck, Calendar } from 'lucide-react';
import type {
  Appointment,
  Doctor,
  Hospital,
  HospitalTreatment,
  Patient,
} from '../../types/hms';
import { SOURCE_LIST, TIME_SLOTS } from '../../types/hms';
import {
  buildPrimaryComplaintOptions,
  getActiveLongLeaveForDate,
  getAvailableTimeSlotsForDoctor,
  getDoctorAvailabilityStatus,
  getWeekdayFromIsoDate,
  isSourceDetailsRequired,
  resolveAppointmentBookedBy,
  resolveBookingDate,
  resolveHospitalName,
  validatePatientAppointmentEditForm,
  type PatientAppointmentEditFormValues,
} from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';
import { SearchableSelect } from '../SearchableSelect';

interface EditRecordModalProps {
  open: boolean;
  mode: 'appointment' | 'patient';
  appointment: Appointment | null;
  patient: Patient | null;
  hospitals: Hospital[];
  doctors: Doctor[];
  existingAppointments: Appointment[];
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS = ['Male', 'Female', 'Other'];

const EMPTY_FORM: PatientAppointmentEditFormValues = {
  patientName: '',
  patientMobile: '',
  age: '',
  gender: '',
  address: '',
  bloodGroup: '',
  occupation: '',
  medicalHistory: '',
  hasInsurance: 'No',
  insuranceCompany: '',
  chiefComplaint: '',
  doctorName: '',
  department: '',
  appointmentDate: '',
  appointmentTime: '',
  bookingSource: SOURCE_LIST[0],
  sourceDetails: '',
  followUpDate: '',
  remarks: '',
};

function buildInitialEditValues(
  apt: Appointment | null,
  pat: Patient | null
): PatientAppointmentEditFormValues {
  const rawAge = pat?.age ?? apt?.age;
  const ageStr =
    rawAge !== null && rawAge !== undefined && !Number.isNaN(Number(rawAge))
      ? String(rawAge)
      : '';
  const hasIns = apt?.hasInsurance ?? pat?.hasInsurance;
  const normalizedInsurance: 'Yes' | 'No' =
    hasIns === 'Yes' || hasIns === true ? 'Yes' : 'No';

  return {
    patientName: (pat?.name || apt?.patientName || '').trim(),
    patientMobile: (pat?.mobile || apt?.patientMobile || '').trim(),
    age: ageStr,
    gender: (pat?.gender || apt?.gender || '').trim(),
    address: (pat?.address || '').trim(),
    bloodGroup: (pat?.bloodGroup || '').trim(),
    occupation: (apt?.occupation || pat?.occupation || '').trim(),
    medicalHistory: (pat?.medicalHistory || '').trim(),
    hasInsurance: normalizedInsurance,
    insuranceCompany:
      normalizedInsurance === 'Yes'
        ? (apt?.insuranceCompany || pat?.insuranceCompany || '').trim()
        : '',
    chiefComplaint: (apt?.chiefComplaint || pat?.condition || '').trim(),
    doctorName: (apt?.doctorName || pat?.assignedDoctor || '').trim(),
    department: (apt?.department || '').trim(),
    appointmentDate: (apt?.appointmentDate || '').trim(),
    appointmentTime: (apt?.appointmentTime || '').trim(),
    bookingSource: (apt?.bookingSource || pat?.howDidYouHearAboutUs || SOURCE_LIST[0]).trim(),
    sourceDetails: (apt?.sourceDetails || pat?.sourceDetails || '').trim(),
    followUpDate: (apt?.followUpDate || '').trim(),
    remarks: (apt?.remarks || '').trim(),
  };
}

export const EditRecordModal: React.FC<EditRecordModalProps> = ({
  open,
  mode,
  appointment,
  patient,
  hospitals,
  doctors,
  existingAppointments,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [liveAppointment, setLiveAppointment] = useState<Appointment | null>(appointment);
  const [livePatient, setLivePatient] = useState<Patient | null>(patient);
  const [editableAptIds, setEditableAptIds] = useState<string[] | null>(null);
  const [form, setForm] = useState<PatientAppointmentEditFormValues>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [hydrating, setHydrating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [hospitalTreatments, setHospitalTreatments] = useState<HospitalTreatment[]>([]);
  const initializedKeyRef = useRef<string>('');
  const touchedFieldsRef = useRef<Set<keyof PatientAppointmentEditFormValues>>(new Set());

  const targetHospitalId = useMemo(
    () => liveAppointment?.hospitalId || livePatient?.hospitalId || '',
    [liveAppointment?.hospitalId, livePatient?.hospitalId]
  );

  useEffect(() => {
    if (!open) {
      initializedKeyRef.current = '';
      touchedFieldsRef.current.clear();
      setLiveAppointment(null);
      setLivePatient(null);
      setEditableAptIds(null);
      setForm(EMPTY_FORM);
      setErrors({});
      setServerError('');
      setHydrating(false);
      setSubmitting(false);
      return;
    }

    const recordKey = `${mode}::${appointment?.id || ''}::${patient?.id || patient?.patientId || ''}`;
    if (initializedKeyRef.current === recordKey) {
      return;
    }
    initializedKeyRef.current = recordKey;
    touchedFieldsRef.current.clear();

    setLiveAppointment(appointment);
    setLivePatient(patient);
    setEditableAptIds(null);
    setForm(buildInitialEditValues(appointment, patient));
    setErrors({});
    setServerError('');
    setSubmitting(false);

    const patientKey = (
      patient?.patientId ||
      patient?.caseNumber ||
      patient?.id ||
      appointment?.patientId ||
      ''
    ).trim();

    let cancelled = false;
    setHydrating(true);

    const mergeHydratedWithTouched = (
      hydrated: PatientAppointmentEditFormValues
    ) => {
      setForm((prev) => {
        const merged = { ...hydrated };
        touchedFieldsRef.current.forEach((field) => {
          (merged as Record<string, unknown>)[field] = prev[field];
        });
        return merged;
      });
    };

    const hydrate = async () => {
      try {
        if (patientKey) {
          const res = await apiFetch(
            `/api/patients/${encodeURIComponent(patientKey)}/details`,
            { cache: 'no-store' }
          );
          if (res.ok && !cancelled) {
            const payload = (await res.json()) as {
              patient?: Patient;
              appointments?: Appointment[];
              canEditAppointmentIds?: string[];
            };
            const freshPat = payload.patient ?? patient;
            const apts = Array.isArray(payload.appointments) ? payload.appointments : [];
            const canEditIds = Array.isArray(payload.canEditAppointmentIds)
              ? payload.canEditAppointmentIds
              : null;
            if (canEditIds) setEditableAptIds(canEditIds);

            let resolvedApt: Appointment | null = appointment;
            if (appointment) {
              resolvedApt = apts.find((a) => a.id === appointment.id) || appointment;
            } else if (apts.length > 0) {
              if (canEditIds !== null) {
                resolvedApt = apts.find((a) => canEditIds.includes(a.id)) || null;
              } else {
                resolvedApt = apts[0];
              }
            }

            setLivePatient(freshPat || null);
            setLiveAppointment(resolvedApt);
            mergeHydratedWithTouched(buildInitialEditValues(resolvedApt, freshPat || null));
            return;
          }
        }
        if (appointment?.id) {
          const res = await apiFetch(`/api/appointments/${encodeURIComponent(appointment.id)}`, {
            cache: 'no-store',
          });
          if (res.ok && !cancelled) {
            const payload = (await res.json()) as {
              appointment?: Appointment;
              patient?: Patient | null;
            };
            const freshApt = payload.appointment || appointment;
            const freshPat = payload.patient ?? patient;
            setLiveAppointment(freshApt);
            setLivePatient(freshPat || null);
            mergeHydratedWithTouched(buildInitialEditValues(freshApt, freshPat || null));
          }
        }
      } catch {
        // Keep initial form values if live sync fails
      } finally {
        if (!cancelled) setHydrating(false);
      }
    };

    hydrate();
    return () => {
      cancelled = true;
    };
  }, [open, mode, appointment, patient]);

  useEffect(() => {
    if (!open || !targetHospitalId) {
      setHospitalTreatments([]);
      return;
    }
    let cancelled = false;
    apiFetch(`/api/hospitals/${encodeURIComponent(targetHospitalId)}/treatments`)
      .then(async (res) => (res.ok ? ((await res.json()) as HospitalTreatment[]) : []))
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setHospitalTreatments(
            list.filter((t) => !t.hospitalId || t.hospitalId === targetHospitalId)
          );
        }
      })
      .catch(() => {
        if (!cancelled) setHospitalTreatments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, targetHospitalId]);

  const scopedDoctors = useMemo(() => {
    return doctors.filter((d) => !targetHospitalId || d.hospitalId === targetHospitalId);
  }, [doctors, targetHospitalId]);

  const complaintOptions = useMemo(() => {
    const base = buildPrimaryComplaintOptions(hospitalTreatments, targetHospitalId);
    const currentVal = form.chiefComplaint.trim();
    if (currentVal && !base.some((o) => o.value === currentVal)) {
      return [{ value: currentVal, label: currentVal, sublabel: 'Recorded Complaint' }, ...base];
    }
    return base;
  }, [hospitalTreatments, targetHospitalId, form.chiefComplaint]);

  const doctorOptions = useMemo(() => {
    const list = scopedDoctors.map((d) => ({
      value: d.name,
      label: d.name,
      sublabel: d.department,
    }));
    const currentDoc = form.doctorName.trim();
    if (currentDoc && !list.some((o) => o.value === currentDoc)) {
      list.unshift({
        value: currentDoc,
        label: currentDoc,
        sublabel: liveAppointment?.department || 'Assigned',
      });
    }
    return list;
  }, [scopedDoctors, form.doctorName, liveAppointment?.department]);

  const selectedDoctorObj = useMemo(
    () => scopedDoctors.find((d) => d.name === form.doctorName),
    [scopedDoctors, form.doctorName]
  );

  const timeSlotOptions = useMemo(() => {
    const slots = getAvailableTimeSlotsForDoctor(
      selectedDoctorObj,
      form.appointmentDate,
      TIME_SLOTS
    );
    const merged = [...slots];
    const currentSlot = form.appointmentTime.trim();
    if (currentSlot && !merged.includes(currentSlot)) {
      merged.unshift(currentSlot);
    }
    return merged.map((t) => ({ value: t, label: t }));
  }, [selectedDoctorObj, form.appointmentDate, form.appointmentTime]);

  if (!open || (!liveAppointment && !livePatient)) return null;

  const canEditLinkedApt =
    Boolean(liveAppointment) &&
    (!editableAptIds || editableAptIds.includes(liveAppointment!.id));

  const hasEditableAppointment = Boolean(liveAppointment && canEditLinkedApt);
  const hospitalName = resolveHospitalName(targetHospitalId, hospitals);
  const creator = resolveAppointmentBookedBy(
    liveAppointment,
    existingAppointments,
    hospitals,
    livePatient
  );
  const bookingDate = resolveBookingDate(liveAppointment, livePatient);
  const displayPatientId =
    livePatient?.caseNumber || livePatient?.patientId || liveAppointment?.patientId || '—';

  const scheduleChanged = Boolean(
    hasEditableAppointment &&
      liveAppointment &&
      (form.appointmentDate !== liveAppointment.appointmentDate ||
        form.appointmentTime !== liveAppointment.appointmentTime ||
        form.doctorName !== liveAppointment.doctorName)
  );

  const activeLongLeave =
    scheduleChanged && form.appointmentDate
      ? getActiveLongLeaveForDate(selectedDoctorObj, form.appointmentDate)
      : null;

  const showSourceDetails =
    isSourceDetailsRequired(form.bookingSource) || Boolean(form.sourceDetails.trim());

  const updateField = <K extends keyof PatientAppointmentEditFormValues>(
    field: K,
    val: PatientAppointmentEditFormValues[K]
  ) => {
    touchedFieldsRef.current.add(field);
    setForm((prev) => ({ ...prev, [field]: val }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
    setServerError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validationErrors = validatePatientAppointmentEditForm(form, {
      hasAppointment: hasEditableAppointment,
      editingAppointmentId: liveAppointment?.id,
      hospitalId: targetHospitalId,
      existingAppointments,
      doctors: scopedDoctors,
      hospitalTreatments,
      initialComplaint: liveAppointment?.chiefComplaint || livePatient?.condition || '',
      scheduleChanged,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    setServerError('');
    try {
      const matchedDoc = scopedDoctors.find((d) => d.name === form.doctorName);
      const nextDepartment =
        matchedDoc?.department || form.department || liveAppointment?.department || 'General Medicine';

      const useAppointmentEndpoint = mode === 'appointment' && liveAppointment;
      const endpoint = useAppointmentEndpoint
        ? `/api/appointments/${encodeURIComponent(liveAppointment!.id)}/edit`
        : `/api/patients/${encodeURIComponent(
            livePatient?.patientId || livePatient?.id || liveAppointment!.patientId
          )}/edit`;

      const res = await apiFetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appointmentId: hasEditableAppointment ? liveAppointment?.id : undefined,
          patientName: form.patientName.trim(),
          patientMobile: form.patientMobile.trim(),
          age: form.age.trim() === '' ? '' : Number(form.age),
          gender: form.gender.trim(),
          address: form.address.trim(),
          bloodGroup: form.bloodGroup.trim(),
          occupation: form.occupation.trim(),
          medicalHistory: form.medicalHistory.trim(),
          hasInsurance: form.hasInsurance,
          insuranceCompany: form.hasInsurance === 'Yes' ? form.insuranceCompany.trim() : '',
          chiefComplaint: form.chiefComplaint.trim(),
          doctorName: form.doctorName.trim(),
          department: nextDepartment,
          appointmentDate: form.appointmentDate.trim(),
          appointmentTime: form.appointmentTime.trim(),
          bookingSource: form.bookingSource.trim(),
          sourceDetails: showSourceDetails ? form.sourceDetails.trim() : '',
          followUpDate: form.followUpDate.trim(),
          remarks: form.remarks.trim(),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Unable to save record changes.');
      }

      onNotify(
        'success',
        'Record Updated',
        `Saved updated details for ${form.patientName.trim()} (${displayPatientId}).`
      );
      await onSuccess();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save record changes.';
      setServerError(msg);
      onNotify('error', 'Update Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-record-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2
              id="edit-record-modal-title"
              className="font-display text-base sm:text-lg font-bold text-slate-900"
            >
              Edit Patient &amp; Appointment Record
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Update patient profile or booking fields. Hospital mapping, booking creator, and
              clinical history remain preserved.
              {hydrating ? ' · Syncing latest record…' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close edit modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col" noValidate>
          <div className="overflow-y-auto p-5 sm:p-6 space-y-5">
          {serverError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          )}

          {/* Preserved Attribution Metadata */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 text-xs">
            <div>
              <span className="text-slate-400 block text-[11px]">Patient ID</span>
              <span className="font-mono font-semibold text-slate-800">{displayPatientId}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Hospital Name</span>
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1 truncate max-w-full">
                <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                <span className="truncate">{hospitalName}</span>
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Booked By (Preserved)</span>
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1 truncate max-w-full">
                <UserCheck className="w-3 h-3 text-teal-600 shrink-0" />
                <span className="truncate">{creator.name}</span>
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">Booking Date</span>
              <span className="font-medium text-slate-700 tabular-nums">
                {bookingDate || '—'}
              </span>
            </div>
          </div>

          {/* Section 1: Patient Details */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-1.5">
              Patient Registration Details
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label
                  htmlFor="edit-patient-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Full Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="edit-patient-name"
                  type="text"
                  value={form.patientName}
                  onChange={(e) => updateField('patientName', e.target.value)}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.patientName ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.patientName && (
                  <p className="text-xs text-rose-600 mt-1">{errors.patientName}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-patient-mobile"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Mobile Number <span className="text-rose-600">*</span>
                </label>
                <input
                  id="edit-patient-mobile"
                  type="tel"
                  value={form.patientMobile}
                  onChange={(e) => updateField('patientMobile', e.target.value)}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.patientMobile ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.patientMobile && (
                  <p className="text-xs text-rose-600 mt-1">{errors.patientMobile}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-age"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Age (Years)
                </label>
                <input
                  id="edit-age"
                  type="number"
                  min={0}
                  max={125}
                  placeholder="Age"
                  value={form.age}
                  onChange={(e) => updateField('age', e.target.value)}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.age ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.age && <p className="text-xs text-rose-600 mt-1">{errors.age}</p>}
              </div>

              <div>
                <label
                  htmlFor="edit-gender"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Gender
                </label>
                <select
                  id="edit-gender"
                  value={form.gender}
                  onChange={(e) => updateField('gender', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="">Select gender</option>
                  {GENDERS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-occupation"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Occupation
                </label>
                <input
                  id="edit-occupation"
                  type="text"
                  placeholder="Patient occupation"
                  value={form.occupation}
                  onChange={(e) => updateField('occupation', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-blood-group"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Blood Group
                </label>
                <select
                  id="edit-blood-group"
                  value={form.bloodGroup}
                  onChange={(e) => updateField('bloodGroup', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="">Not recorded</option>
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <span className="block text-xs font-semibold text-slate-700 mb-1">Insurance</span>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Insurance">
                  {(['Yes', 'No'] as const).map((choice) => {
                    const selected = form.hasInsurance === choice;
                    return (
                      <label
                        key={choice}
                        className={`h-10 flex items-center justify-center gap-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                          selected
                            ? 'bg-blue-50 border-blue-600 text-blue-900'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="edit-insurance"
                          value={choice}
                          checked={selected}
                          onChange={() => {
                            touchedFieldsRef.current.add('hasInsurance');
                            touchedFieldsRef.current.add('insuranceCompany');
                            setForm((prev) => ({
                              ...prev,
                              hasInsurance: choice,
                              insuranceCompany: choice === 'Yes' ? prev.insuranceCompany : '',
                            }));
                            setErrors((prev) => ({ ...prev, insuranceCompany: '' }));
                          }}
                          className="accent-blue-600"
                        />
                        <span>{choice}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {form.hasInsurance === 'Yes' && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-insurance-company"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Insurance Company Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="edit-insurance-company"
                    type="text"
                    placeholder="Insurance provider name"
                    value={form.insuranceCompany}
                    onChange={(e) => updateField('insuranceCompany', e.target.value)}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                      errors.insuranceCompany ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {errors.insuranceCompany && (
                    <p className="text-xs text-rose-600 mt-1">{errors.insuranceCompany}</p>
                  )}
                </div>
              )}

              <div className="sm:col-span-2">
                <label
                  htmlFor="edit-address"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Address
                </label>
                <input
                  id="edit-address"
                  type="text"
                  placeholder="Patient residential address"
                  value={form.address}
                  onChange={(e) => updateField('address', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="edit-medical-history"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Medical History
                </label>
                <textarea
                  id="edit-medical-history"
                  rows={2}
                  placeholder="Known allergies, chronic conditions, or prior surgeries"
                  value={form.medicalHistory}
                  onChange={(e) => updateField('medicalHistory', e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Appointment Details */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-1.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-teal-600" />
              <span>
                {hasEditableAppointment
                  ? 'Appointment & Booking Details'
                  : 'Clinical Source & Assignment'}
              </span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Primary Complaint / Condition{' '}
                  {hasEditableAppointment && <span className="text-rose-600">*</span>}
                </label>
                <SearchableSelect
                  ariaLabel="Edit primary complaint"
                  placeholder="Select primary complaint"
                  searchPlaceholder="Search complaints or treatments..."
                  value={form.chiefComplaint}
                  error={Boolean(errors.chiefComplaint)}
                  onChange={(val) => updateField('chiefComplaint', val)}
                  options={complaintOptions}
                />
                {errors.chiefComplaint && (
                  <p className="text-xs text-rose-600 mt-1">{errors.chiefComplaint}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assigned / Preferred Doctor{' '}
                  {hasEditableAppointment && <span className="text-rose-600">*</span>}
                </label>
                <SearchableSelect
                  ariaLabel="Edit assigned doctor"
                  placeholder="Select doctor"
                  value={form.doctorName}
                  error={Boolean(errors.doctorName)}
                  onChange={(val) => {
                    touchedFieldsRef.current.add('doctorName');
                    touchedFieldsRef.current.add('department');
                    const doc = scopedDoctors.find((d) => d.name === val);
                    setForm((prev) => ({
                      ...prev,
                      doctorName: val,
                      department: doc?.department || prev.department,
                    }));
                    setErrors((prev) => ({ ...prev, doctorName: '' }));
                  }}
                  options={doctorOptions}
                />
                {errors.doctorName && (
                  <p className="text-xs text-rose-600 mt-1">{errors.doctorName}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Patient Source
                </label>
                <SearchableSelect
                  ariaLabel="Edit patient source"
                  value={form.bookingSource}
                  onChange={(val) => {
                    updateField('bookingSource', val);
                    setErrors((prev) => ({ ...prev, sourceDetails: '' }));
                  }}
                  options={SOURCE_LIST.map((src) => ({ value: src, label: src }))}
                />
              </div>

              {hasEditableAppointment && (
                <>
                  <div>
                    <label
                      htmlFor="edit-appointment-date"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Appointment Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="edit-appointment-date"
                      type="date"
                      value={form.appointmentDate}
                      onChange={(e) => updateField('appointmentDate', e.target.value)}
                      className={`w-full h-10 px-3 text-sm bg-white border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                        errors.appointmentDate ? 'border-rose-400' : 'border-slate-300'
                      }`}
                    />
                    {activeLongLeave && !errors.appointmentDate && (
                      <p className="text-[11px] text-rose-600 mt-1">
                        Doctor on Long Leave ({activeLongLeave.startDate} to{' '}
                        {activeLongLeave.endDate})
                      </p>
                    )}
                    {errors.appointmentDate && (
                      <p className="text-xs text-rose-600 mt-1">{errors.appointmentDate}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Appointment Time <span className="text-rose-600">*</span>
                    </label>
                    <SearchableSelect
                      ariaLabel="Edit appointment time"
                      placeholder="Select time slot"
                      value={form.appointmentTime}
                      error={Boolean(errors.appointmentTime)}
                      onChange={(val) => updateField('appointmentTime', val)}
                      options={timeSlotOptions}
                    />
                    {errors.appointmentTime && (
                      <p className="text-xs text-rose-600 mt-1">{errors.appointmentTime}</p>
                    )}
                  </div>
                </>
              )}

              {showSourceDetails && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-source-details"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Source Name / Details{' '}
                    {isSourceDetailsRequired(form.bookingSource) && (
                      <span className="text-rose-600">*</span>
                    )}
                  </label>
                  <input
                    id="edit-source-details"
                    type="text"
                    placeholder="Referring doctor name or source details"
                    value={form.sourceDetails}
                    onChange={(e) => updateField('sourceDetails', e.target.value)}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                      errors.sourceDetails ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {errors.sourceDetails && (
                    <p className="text-xs text-rose-600 mt-1">{errors.sourceDetails}</p>
                  )}
                </div>
              )}

              {hasEditableAppointment && (
                <>
                  <div>
                    <label
                      htmlFor="edit-followup-date"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Follow-Up Date
                    </label>
                    <input
                      id="edit-followup-date"
                      type="date"
                      value={form.followUpDate}
                      onChange={(e) => updateField('followUpDate', e.target.value)}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="edit-remarks"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Clinical Remarks / Booking Notes
                    </label>
                    <textarea
                      id="edit-remarks"
                      rows={2}
                      placeholder="Clinical notes or booking remarks"
                      value={form.remarks}
                      onChange={(e) => updateField('remarks', e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || hydrating}
              className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{submitting ? 'Saving Changes...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
