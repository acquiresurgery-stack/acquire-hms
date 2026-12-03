import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, AlertCircle, UserCheck, ArrowRight, ArrowLeft } from 'lucide-react';
import type {
  Appointment,
  Doctor,
  Hospital,
  Patient,
  PatientRegistrationFormValues,
  RoleMode,
} from '../../types/hms';
import { SOURCE_LIST } from '../../types/hms';
import {
  buildPrimaryComplaintOptions,
  buildRegistrationFormFromAppointment,
  getLocalIsoDate,
  isSourceDetailsRequired,
  validatePatientRegistrationForm,
} from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';
import { SearchableSelect } from '../SearchableSelect';

interface PatientRegistrationModalProps {
  open: boolean;
  appointment: Appointment | null;
  appointments?: Appointment[];
  patients: Patient[];
  doctors: Doctor[];
  hospitals?: Hospital[];
  role: RoleMode;
  selectedHospital: Hospital | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const EMPTY_FORM: PatientRegistrationFormValues = {
  age: '',
  gender: '',
  mobile: '',
  condition: '',
  occupation: '',
  assignedDoctor: '',
  howDidYouHearAboutUs: SOURCE_LIST[0],
  hasInsurance: 'No',
  insuranceCompany: '',
  sourceDetails: '',
};

const GENDER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'Male', label: 'Male' },
  { value: 'Female', label: 'Female' },
  { value: 'Other', label: 'Other' },
];

export const PatientRegistrationModal: React.FC<PatientRegistrationModalProps> = ({
  open,
  appointment,
  appointments = [],
  patients,
  doctors,
  hospitals = [],
  role,
  selectedHospital,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState('');
  const [caseNumber, setCaseNumber] = useState('');
  const [form, setForm] = useState<PatientRegistrationFormValues>(EMPTY_FORM);
  const [autoFilledFields, setAutoFilledFields] = useState<
    Partial<Record<keyof PatientRegistrationFormValues | 'fullName' | 'caseNumber', boolean>>
  >({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [hydrating, setHydrating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const touchedFieldsRef = useRef<Set<string>>(new Set());

  const targetHospital = useMemo(() => {
    if (appointment?.hospitalId) {
      return (
        hospitals.find((h) => h.id === appointment.hospitalId) ||
        (selectedHospital?.id === appointment.hospitalId ? selectedHospital : null)
      );
    }
    return selectedHospital || hospitals[0] || null;
  }, [appointment?.hospitalId, hospitals, selectedHospital]);

  const generateUniqueCaseNumber = (): string => {
    const usedIds = new Set<string>();
    for (const p of patients) {
      if (p.patientId) usedIds.add(p.patientId.trim().toUpperCase());
      if (p.caseNumber) usedIds.add(p.caseNumber.trim().toUpperCase());
    }
    for (const a of appointments) {
      if (a.patientId) usedIds.add(a.patientId.trim().toUpperCase());
    }
    for (let attempt = 0; attempt < 50; attempt++) {
      const candidate = `PID-${Math.floor(1000 + Math.random() * 9000)}`;
      if (!usedIds.has(candidate.toUpperCase())) {
        return candidate;
      }
    }
    return `PID-${Date.now().toString().slice(-4)}`;
  };

  const findLocalPatientByAptOrMobile = (
    apt: Appointment | null,
    mobileInput?: string
  ): Patient | null => {
    if (apt?.patientId) {
      const byId = patients.find((p) => p.patientId === apt.patientId);
      if (byId) return byId;
    }
    const normMobile = (mobileInput ?? apt?.patientMobile ?? '').trim().toLowerCase();
    if (!normMobile) return null;
    return (
      patients.find((p) => (p.mobile || '').trim().toLowerCase() === normMobile) || null
    );
  };

  // Match an existing un-registered appointment for today if registering without a pre-selected appointment
  const matchedTodayAppointment = useMemo(() => {
    if (appointment) return appointment;
    const normMobile = form.mobile.trim().toLowerCase();
    if (!normMobile || normMobile.replace(/\D/g, '').length < 7) return null;
    const todayIso = getLocalIsoDate();
    return (
      appointments.find(
        (a) =>
          (!targetHospital || a.hospitalId === targetHospital.id) &&
          a.appointmentDate === todayIso &&
          a.status === 'Scheduled' &&
          !a.registrationCompleted &&
          (a.patientMobile || '').trim().toLowerCase() === normMobile
      ) || null
    );
  }, [appointment, appointments, form.mobile, targetHospital]);

  const effectiveAppointment = appointment || matchedTodayAppointment;

  useEffect(() => {
    if (!open) return;

    touchedFieldsRef.current = new Set();
    setStep(1);
    setErrors({});
    setServerError('');
    setSubmitting(false);

    if (appointment) {
      const localPatient = findLocalPatientByAptOrMobile(appointment);
      const initial = buildRegistrationFormFromAppointment(appointment, localPatient);
      const initialName = (appointment.patientName || localPatient?.name || '').trim();
      const initialCase = (
        localPatient?.caseNumber ||
        localPatient?.patientId ||
        appointment.patientId ||
        generateUniqueCaseNumber()
      ).trim();

      setFullName(initialName);
      setCaseNumber(initialCase);
      setForm(initial);
      setAutoFilledFields({
        fullName: Boolean(initialName),
        caseNumber: Boolean(initialCase),
        age: Boolean(initial.age),
        gender: Boolean(initial.gender),
        mobile: Boolean(initial.mobile),
        condition: Boolean(initial.condition),
        occupation: Boolean(initial.occupation),
        assignedDoctor: Boolean(initial.assignedDoctor),
        howDidYouHearAboutUs: Boolean(initial.howDidYouHearAboutUs),
        sourceDetails: Boolean(initial.sourceDetails),
      });

      let cancelled = false;
      setHydrating(true);
      apiFetch(`/api/appointments/${encodeURIComponent(appointment.id)}`)
        .then(async (res) => {
          if (!res.ok) return null;
          return (await res.json()) as {
            appointment?: Appointment;
            patient?: Patient | null;
          };
        })
        .then((payload) => {
          if (cancelled || !payload?.appointment) return;
          const resolvedPat = payload.patient ?? localPatient;
          const fresh = buildRegistrationFormFromAppointment(
            payload.appointment,
            resolvedPat
          );
          const freshName = (
            payload.appointment.patientName ||
            resolvedPat?.name ||
            initialName
          ).trim();
          const freshCase = (
            resolvedPat?.caseNumber ||
            resolvedPat?.patientId ||
            payload.appointment.patientId ||
            initialCase
          ).trim();

          const touched = touchedFieldsRef.current;
          if (!touched.has('fullName') && freshName) setFullName(freshName);
          if (!touched.has('caseNumber') && freshCase) setCaseNumber(freshCase);

          setForm((prev) => ({
            age: touched.has('age') ? prev.age : fresh.age,
            gender: touched.has('gender') ? prev.gender : fresh.gender,
            mobile: touched.has('mobile') ? prev.mobile : fresh.mobile,
            condition: touched.has('condition') ? prev.condition : fresh.condition,
            occupation: touched.has('occupation') ? prev.occupation : fresh.occupation,
            assignedDoctor: touched.has('assignedDoctor')
              ? prev.assignedDoctor
              : fresh.assignedDoctor,
            howDidYouHearAboutUs: touched.has('howDidYouHearAboutUs')
              ? prev.howDidYouHearAboutUs
              : fresh.howDidYouHearAboutUs,
            hasInsurance: touched.has('hasInsurance')
              ? prev.hasInsurance
              : fresh.hasInsurance,
            insuranceCompany: touched.has('insuranceCompany')
              ? prev.insuranceCompany
              : fresh.insuranceCompany,
            sourceDetails: touched.has('sourceDetails')
              ? prev.sourceDetails
              : fresh.sourceDetails,
          }));
          setAutoFilledFields((prev) => ({
            ...prev,
            fullName: prev.fullName || Boolean(freshName),
            caseNumber: prev.caseNumber || Boolean(freshCase),
            age: prev.age || Boolean(fresh.age),
            gender: prev.gender || Boolean(fresh.gender),
            mobile: prev.mobile || Boolean(fresh.mobile),
            condition: prev.condition || Boolean(fresh.condition),
            occupation: prev.occupation || Boolean(fresh.occupation),
            assignedDoctor: prev.assignedDoctor || Boolean(fresh.assignedDoctor),
            howDidYouHearAboutUs:
              prev.howDidYouHearAboutUs || Boolean(fresh.howDidYouHearAboutUs),
            sourceDetails: prev.sourceDetails || Boolean(fresh.sourceDetails),
          }));
        })
        .catch(() => {
          // Keep locally hydrated booking data if live fetch fails
        })
        .finally(() => {
          if (!cancelled) setHydrating(false);
        });

      return () => {
        cancelled = true;
      };
    } else {
      // Unified Patient Registration opened without a pre-selected appointment
      const defaultDocs = doctors.filter(
        (d) => !targetHospital || d.hospitalId === targetHospital.id
      );
      setFullName('');
      setCaseNumber(generateUniqueCaseNumber());
      setForm({
        ...EMPTY_FORM,
        assignedDoctor: defaultDocs[0]?.name || '',
      });
      setAutoFilledFields({});
      setHydrating(false);
    }
  }, [open, appointment?.id]);

  // When mobile is typed and no appointment was pre-selected, auto-fill from existing patient or today's appointment
  const handleMobileChange = (nextMobile: string) => {
    touchedFieldsRef.current.add('mobile');
    setForm((prev) => ({ ...prev, mobile: nextMobile }));
    setErrors((prev) => ({ ...prev, mobile: '' }));
    setServerError('');

    if (appointment) return;
    const norm = nextMobile.trim().toLowerCase();
    if (!norm || norm.replace(/\D/g, '').length < 7) return;

    const existingPat = findLocalPatientByAptOrMobile(null, nextMobile);
    const todayIso = getLocalIsoDate();
    const todayApt = appointments.find(
      (a) =>
        (!targetHospital || a.hospitalId === targetHospital.id) &&
        a.appointmentDate === todayIso &&
        a.status === 'Scheduled' &&
        !a.registrationCompleted &&
        (a.patientMobile || '').trim().toLowerCase() === norm
    );

    if (todayApt || existingPat) {
      const touched = touchedFieldsRef.current;
      const resolvedName = (todayApt?.patientName || existingPat?.name || '').trim();
      const resolvedCase = (
        existingPat?.caseNumber ||
        existingPat?.patientId ||
        todayApt?.patientId ||
        ''
      ).trim();

      if (!touched.has('fullName') && resolvedName) {
        setFullName(resolvedName);
      }
      if (!touched.has('caseNumber') && resolvedCase) {
        setCaseNumber(resolvedCase);
      }

      if (todayApt) {
        const prefill = buildRegistrationFormFromAppointment(todayApt, existingPat);
        setForm((prev) => ({
          ...prev,
          mobile: nextMobile,
          age: touched.has('age') && prev.age ? prev.age : prefill.age || prev.age,
          gender:
            touched.has('gender') && prev.gender ? prev.gender : prefill.gender || prev.gender,
          condition:
            touched.has('condition') && prev.condition
              ? prev.condition
              : prefill.condition || prev.condition,
          occupation:
            touched.has('occupation') && prev.occupation
              ? prev.occupation
              : prefill.occupation || prev.occupation,
          assignedDoctor:
            touched.has('assignedDoctor') && prev.assignedDoctor
              ? prev.assignedDoctor
              : prefill.assignedDoctor || prev.assignedDoctor,
          howDidYouHearAboutUs:
            touched.has('howDidYouHearAboutUs') && prev.howDidYouHearAboutUs
              ? prev.howDidYouHearAboutUs
              : prefill.howDidYouHearAboutUs || prev.howDidYouHearAboutUs,
          hasInsurance:
            touched.has('hasInsurance') ? prev.hasInsurance : prefill.hasInsurance,
          insuranceCompany:
            touched.has('insuranceCompany') && prev.insuranceCompany
              ? prev.insuranceCompany
              : prefill.insuranceCompany || prev.insuranceCompany,
          sourceDetails:
            touched.has('sourceDetails') && prev.sourceDetails
              ? prev.sourceDetails
              : prefill.sourceDetails || prev.sourceDetails,
        }));
      } else if (existingPat) {
        setForm((prev) => ({
          ...prev,
          mobile: nextMobile,
          age:
            touched.has('age') && prev.age
              ? prev.age
              : existingPat.age != null
                ? String(existingPat.age)
                : prev.age,
          gender:
            touched.has('gender') && prev.gender
              ? prev.gender
              : existingPat.gender || prev.gender,
          condition:
            touched.has('condition') && prev.condition
              ? prev.condition
              : existingPat.condition || prev.condition,
          occupation:
            touched.has('occupation') && prev.occupation
              ? prev.occupation
              : existingPat.occupation || prev.occupation,
          assignedDoctor:
            touched.has('assignedDoctor') && prev.assignedDoctor
              ? prev.assignedDoctor
              : existingPat.assignedDoctor || prev.assignedDoctor,
          howDidYouHearAboutUs:
            touched.has('howDidYouHearAboutUs') && prev.howDidYouHearAboutUs
              ? prev.howDidYouHearAboutUs
              : existingPat.howDidYouHearAboutUs || prev.howDidYouHearAboutUs,
          hasInsurance:
            touched.has('hasInsurance')
              ? prev.hasInsurance
              : existingPat.hasInsurance === 'Yes' || existingPat.hasInsurance === true
                ? 'Yes'
                : 'No',
          insuranceCompany:
            touched.has('insuranceCompany') && prev.insuranceCompany
              ? prev.insuranceCompany
              : existingPat.insuranceCompany || prev.insuranceCompany,
          sourceDetails:
            touched.has('sourceDetails') && prev.sourceDetails
              ? prev.sourceDetails
              : existingPat.sourceDetails || prev.sourceDetails,
        }));
      }
    }
  };

  const doctorOptions = useMemo(() => {
    const hospId = effectiveAppointment?.hospitalId || targetHospital?.id;
    const scoped = doctors.filter((d) => !hospId || d.hospitalId === hospId);
    const list = scoped.map((d) => ({
      value: d.name,
      label: d.name,
      sublabel: d.department,
    }));
    const currentVal = form.assignedDoctor.trim();
    if (currentVal && !list.some((opt) => opt.value === currentVal)) {
      list.unshift({
        value: currentVal,
        label: currentVal,
        sublabel: effectiveAppointment?.department || 'Assigned',
      });
    }
    return list;
  }, [doctors, effectiveAppointment, targetHospital?.id, form.assignedDoctor]);

  const treatmentOptions = useMemo(() => {
    const base = targetHospital
      ? buildPrimaryComplaintOptions(targetHospital.treatments || [], targetHospital.id)
      : buildPrimaryComplaintOptions([], '');
    const currentCond = form.condition.trim();
    if (currentCond && !base.some((opt) => opt.value === currentCond)) {
      return [{ value: currentCond, label: currentCond, sublabel: 'Booked Complaint' }, ...base];
    }
    return base;
  }, [targetHospital, form.condition]);

  const sourceOptions = useMemo(() => {
    const base: Array<{ value: string; label: string }> = SOURCE_LIST.map((src) => ({
      value: src,
      label: src,
    }));
    const current = form.howDidYouHearAboutUs.trim();
    if (current && !base.some((opt) => opt.value === current)) {
      base.unshift({ value: current, label: current });
    }
    return base;
  }, [form.howDidYouHearAboutUs]);

  if (!open) return null;

  const updateField = <K extends keyof PatientRegistrationFormValues>(
    field: K,
    value: PatientRegistrationFormValues[K]
  ) => {
    touchedFieldsRef.current.add(field);
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
    setServerError('');
  };

  const handleInsuranceChange = (selection: 'Yes' | 'No') => {
    touchedFieldsRef.current.add('hasInsurance');
    touchedFieldsRef.current.add('insuranceCompany');
    setForm((prev) => ({
      ...prev,
      hasInsurance: selection,
      insuranceCompany: selection === 'Yes' ? prev.insuranceCompany : '',
    }));
    setErrors((prev) => ({
      ...prev,
      hasInsurance: '',
      insuranceCompany: '',
    }));
    setServerError('');
  };

  const validateStep1 = (): boolean => {
    const normalizedPayload: PatientRegistrationFormValues = {
      ...form,
      insuranceCompany: form.hasInsurance === 'Yes' ? form.insuranceCompany : '',
    };

    const validationErrors = validatePatientRegistrationForm(normalizedPayload);
    if (!fullName.trim()) {
      validationErrors.fullName = 'Full name is required.';
    }
    if (!form.condition.trim()) {
      validationErrors.condition = 'Condition is required.';
    }
    if (
      isSourceDetailsRequired(form.howDidYouHearAboutUs) &&
      !form.sourceDetails.trim()
    ) {
      validationErrors.sourceDetails = 'Source name / details are required.';
    }

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return false;
    }
    setErrors({});
    return true;
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep1()) return;
    if (!caseNumber.trim()) {
      const existingPat = findLocalPatientByAptOrMobile(effectiveAppointment, form.mobile);
      setCaseNumber(
        existingPat?.caseNumber ||
          existingPat?.patientId ||
          effectiveAppointment?.patientId ||
          generateUniqueCaseNumber()
      );
    }
    setStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanCaseNum = caseNumber.trim();
    if (!cleanCaseNum) {
      setErrors({ caseNumber: 'Case Number is required.' });
      return;
    }

    const normMobile = form.mobile.trim().toLowerCase();
    const existingPatientForMobile = findLocalPatientByAptOrMobile(
      effectiveAppointment,
      form.mobile
    );

    const caseTakenByOtherPatient = patients.some(
      (p) =>
        (p.patientId?.trim().toLowerCase() === cleanCaseNum.toLowerCase() ||
          p.caseNumber?.trim().toLowerCase() === cleanCaseNum.toLowerCase()) &&
        p.id !== existingPatientForMobile?.id &&
        (p.mobile || '').trim().toLowerCase() !== normMobile
    );
    const caseTakenByOtherAppointment = appointments.some(
      (a) =>
        a.patientId?.trim().toLowerCase() === cleanCaseNum.toLowerCase() &&
        a.id !== effectiveAppointment?.id &&
        (a.patientMobile || '').trim().toLowerCase() !== normMobile
    );

    if (caseTakenByOtherPatient || caseTakenByOtherAppointment) {
      setErrors({
        caseNumber: `Case Number "${cleanCaseNum}" is already assigned to another patient. Please enter a unique Case Number.`,
      });
      return;
    }

    setSubmitting(true);
    setServerError('');
    try {
      const updatedBy =
        role === 'admin'
          ? 'System Admin'
          : `${targetHospital?.name || 'Hospital'} Front Desk`;

      const endpoint = effectiveAppointment
        ? `/api/appointments/${encodeURIComponent(effectiveAppointment.id)}/register-arrival`
        : '/api/patients/direct-register';

      const method = effectiveAppointment ? 'PUT' : 'POST';

      const res = await apiFetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hospitalId: effectiveAppointment?.hospitalId || targetHospital?.id,
          appointmentId: effectiveAppointment?.id,
          name: fullName.trim(),
          patientName: fullName.trim(),
          caseNumber: cleanCaseNum,
          patientId: cleanCaseNum,
          age: Number(form.age),
          gender: form.gender,
          mobile: form.mobile.trim(),
          condition: form.condition.trim(),
          occupation: form.occupation.trim(),
          assignedDoctor: form.assignedDoctor.trim(),
          howDidYouHearAboutUs: form.howDidYouHearAboutUs.trim(),
          hasInsurance: form.hasInsurance,
          insuranceCompany:
            form.hasInsurance === 'Yes' ? form.insuranceCompany.trim() : '',
          sourceDetails: form.sourceDetails.trim(),
          arrivalDate: getLocalIsoDate(),
          updatedBy,
        }),
      });

      if (!res.ok) {
        let message = 'Unable to complete patient registration.';
        try {
          const data = await res.json();
          if (data?.error) message = data.error;
        } catch {
          // ignore JSON parse failure
        }
        setServerError(message);
        setErrors({ caseNumber: message });
        onNotify('error', 'Registration Failed', message);
        return;
      }

      onNotify(
        'success',
        'Patient Registered & Arrived',
        `${fullName.trim()} (${cleanCaseNum}) registration saved and status updated to Arrived.`
      );
      await onSuccess();
      onClose();
    } catch {
      const message = 'Network error while saving patient registration. Please try again.';
      setServerError(message);
      onNotify('error', 'Registration Failed', message);
    } finally {
      setSubmitting(false);
    }
  };

  const renderAutoFilledHint = (
    field: keyof PatientRegistrationFormValues | 'fullName' | 'caseNumber'
  ) =>
    autoFilledFields[field] ? (
      <span className="text-[11px] font-normal text-teal-700 ml-1.5">Auto-filled</span>
    ) : null;

  const showSourceDetails =
    isSourceDetailsRequired(form.howDidYouHearAboutUs) || Boolean(form.sourceDetails.trim());

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="patient-registration-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2
              id="patient-registration-modal-title"
              className="text-base sm:text-lg font-bold text-slate-900"
            >
              Patient Registration {step === 2 ? '· Assign Case Number' : ''}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums break-words">
              {effectiveAppointment ? (
                <>
                  {fullName || effectiveAppointment.patientName} ·{' '}
                  <span className="font-mono">{caseNumber || effectiveAppointment.patientId}</span> ·{' '}
                  {effectiveAppointment.appointmentDate} at {effectiveAppointment.appointmentTime}
                  {hydrating ? ' · Syncing booking details…' : ''}
                </>
              ) : (
                <>
                  {targetHospital?.name || 'Hospital'} ·{' '}
                  {step === 1
                    ? 'Complete patient registration details'
                    : `Assign unique Case Number for ${fullName}`}
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close patient registration modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {step === 1 ? (
          <form
            onSubmit={handleNextStep}
            className="flex-1 min-h-0 flex flex-col"
            noValidate
          >
            <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
              {serverError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{serverError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* 1. Full Name */}
                <div className="sm:col-span-2">
                  <label
                    htmlFor="reg-full-name"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Full Name <span className="text-rose-600">*</span>
                    {renderAutoFilledHint('fullName')}
                  </label>
                  <input
                    id="reg-full-name"
                    type="text"
                    placeholder="Enter patient's full name"
                    value={fullName}
                    onChange={(e) => {
                      touchedFieldsRef.current.add('fullName');
                      setFullName(e.target.value);
                      setErrors((prev) => ({ ...prev, fullName: '' }));
                      setServerError('');
                    }}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                      errors.fullName ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {errors.fullName && (
                    <p className="text-xs text-rose-600 mt-1">{errors.fullName}</p>
                  )}
                </div>

                {/* 2. Age */}
                <div>
                  <label
                    htmlFor="reg-age"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Age <span className="text-rose-600">*</span>
                    {renderAutoFilledHint('age')}
                  </label>
                  <input
                    id="reg-age"
                    type="number"
                    min={0}
                    max={125}
                    placeholder="Enter age (years)"
                    value={form.age}
                    onChange={(e) => updateField('age', e.target.value)}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                      errors.age ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {errors.age && <p className="text-xs text-rose-600 mt-1">{errors.age}</p>}
                </div>

              {/* 3. Gender */}
              <div>
                <label
                  htmlFor="reg-gender"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Gender <span className="text-rose-600">*</span>
                  {renderAutoFilledHint('gender')}
                </label>
                <select
                  id="reg-gender"
                  value={form.gender}
                  onChange={(e) => updateField('gender', e.target.value)}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.gender ? 'border-rose-400' : 'border-slate-300'
                  } ${form.gender ? 'text-slate-900' : 'text-slate-400'}`}
                >
                  <option value="">Select gender</option>
                  {GENDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="text-slate-900">
                      {opt.label}
                    </option>
                  ))}
                </select>
                {errors.gender && <p className="text-xs text-rose-600 mt-1">{errors.gender}</p>}
              </div>

              {/* 4. Mobile */}
              <div>
                <label
                  htmlFor="reg-mobile"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Mobile <span className="text-rose-600">*</span>
                  {renderAutoFilledHint('mobile')}
                </label>
                <input
                  id="reg-mobile"
                  type="tel"
                  placeholder="+1 555-0000"
                  value={form.mobile}
                  onChange={(e) => handleMobileChange(e.target.value)}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.mobile ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.mobile && <p className="text-xs text-rose-600 mt-1">{errors.mobile}</p>}
              </div>

              {/* 5. Condition */}
              <div>
                <label
                  htmlFor="reg-condition"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Condition <span className="text-rose-600">*</span>
                  {renderAutoFilledHint('condition')}
                </label>
                {treatmentOptions.length > 0 ? (
                  <SearchableSelect
                    ariaLabel="Condition"
                    value={form.condition}
                    onChange={(val) => updateField('condition', val)}
                    options={treatmentOptions}
                    placeholder="Select condition / treatment"
                    searchPlaceholder="Search treatment..."
                    error={Boolean(errors.condition)}
                  />
                ) : (
                  <input
                    id="reg-condition"
                    type="text"
                    placeholder="Primary symptoms or medical condition"
                    value={form.condition}
                    onChange={(e) => updateField('condition', e.target.value)}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                      errors.condition ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                )}
                {errors.condition && (
                  <p className="text-xs text-rose-600 mt-1">{errors.condition}</p>
                )}
              </div>

              {/* 6. Occupation */}
              <div>
                <label
                  htmlFor="reg-occupation"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Occupation
                  {renderAutoFilledHint('occupation')}
                </label>
                <input
                  id="reg-occupation"
                  type="text"
                  placeholder="e.g. Software Engineer, Teacher, Retired"
                  value={form.occupation}
                  onChange={(e) => updateField('occupation', e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {/* 7. Assigned Doctor */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Assigned Doctor <span className="text-rose-600">*</span>
                  {renderAutoFilledHint('assignedDoctor')}
                </label>
                <SearchableSelect
                  ariaLabel="Assigned Doctor"
                  value={form.assignedDoctor}
                  onChange={(val) => updateField('assignedDoctor', val)}
                  options={doctorOptions}
                  placeholder="Select assigned doctor"
                  searchPlaceholder="Search doctor..."
                  error={Boolean(errors.assignedDoctor)}
                />
                {errors.assignedDoctor && (
                  <p className="text-xs text-rose-600 mt-1">{errors.assignedDoctor}</p>
                )}
              </div>

              {/* 8. How Did You Hear About Us? */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  How Did You Hear About Us?
                  {renderAutoFilledHint('howDidYouHearAboutUs')}
                </label>
                <SearchableSelect
                  ariaLabel="How Did You Hear About Us?"
                  value={form.howDidYouHearAboutUs}
                  onChange={(val) => updateField('howDidYouHearAboutUs', val)}
                  options={sourceOptions}
                  placeholder="Select lead source"
                  searchPlaceholder="Search source..."
                />
              </div>

              {/* 9. Insurance (Yes / No) */}
              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Insurance <span className="text-rose-600">*</span>
                </span>
                <div
                  role="radiogroup"
                  aria-label="Insurance"
                  className="grid grid-cols-2 gap-2"
                >
                  {(['Yes', 'No'] as const).map((choice) => {
                    const selected = form.hasInsurance === choice;
                    return (
                      <label
                        key={choice}
                        className={`h-10 flex items-center justify-center gap-2 rounded-lg border text-sm font-medium cursor-pointer transition-colors ${
                          selected
                            ? 'bg-blue-50 border-blue-600 text-blue-900'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="reg-insurance"
                          value={choice}
                          checked={selected}
                          onChange={() => handleInsuranceChange(choice)}
                          className="accent-blue-600"
                        />
                        <span>{choice}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Conditional Field: Insurance Company Name (ONLY shown when Insurance === 'Yes') */}
              {form.hasInsurance === 'Yes' && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="reg-insurance-company"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Insurance Company Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="reg-insurance-company"
                    type="text"
                    required
                    placeholder="Enter insurance provider name (e.g. BlueCross BlueShield, Aetna)"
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

              {/* 10. Source Name / Details (Conditionally shown when Doctor Recommended or Others) */}
              {showSourceDetails && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="reg-source-details"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Source Name / Details{' '}
                    {isSourceDetailsRequired(form.howDidYouHearAboutUs) && (
                      <span className="text-rose-600">*</span>
                    )}
                    {renderAutoFilledHint('sourceDetails')}
                  </label>
                  <input
                    id="reg-source-details"
                    type="text"
                    placeholder="Referring doctor name, campaign, or additional source details"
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
            </div>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="h-9 px-4 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 inline-flex items-center gap-1.5 px-5 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <span>Next: Assign Case Number</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="flex-1 min-h-0 flex flex-col"
            noValidate
          >
            <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
              {serverError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{serverError}</span>
                </div>
              )}

              <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-1.5">
                <div className="text-xs font-semibold text-blue-900">Patient Summary</div>
                <div className="text-sm font-bold text-slate-900">
                  {fullName} ({form.gender}, {form.age} yrs)
                </div>
                <div className="text-xs text-slate-600 font-mono tabular-nums">
                  Mobile: {form.mobile}
                </div>
                <div className="text-xs text-slate-600">
                  Condition: {form.condition} · Assigned Doctor: {form.assignedDoctor}
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-case-number"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Case Number <span className="text-rose-600">*</span>
                  {renderAutoFilledHint('caseNumber')}
                </label>
                <input
                  id="reg-case-number"
                  type="text"
                  placeholder="e.g. PID-1001"
                  value={caseNumber}
                  onChange={(e) => {
                    touchedFieldsRef.current.add('caseNumber');
                    setCaseNumber(e.target.value);
                    setErrors((prev) => ({ ...prev, caseNumber: '' }));
                    setServerError('');
                  }}
                  className={`w-full h-10 px-3 text-sm font-mono font-semibold bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.caseNumber ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.caseNumber && (
                  <p className="text-xs text-rose-600 mt-1">{errors.caseNumber}</p>
                )}
                <p className="text-[11px] text-slate-500 mt-1">
                  Existing patients retain their assigned Case Number; new patients receive a unique Case Number.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setStep(1);
                  setErrors({});
                  setServerError('');
                }}
                className="h-9 inline-flex items-center gap-1.5 px-4 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 inline-flex items-center gap-1.5 px-5 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                <span>
                  {submitting ? 'Submitting Registration...' : 'Submit Registration'}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
