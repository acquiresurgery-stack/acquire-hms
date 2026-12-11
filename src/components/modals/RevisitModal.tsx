import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, RotateCcw, AlertCircle } from 'lucide-react';
import type {
  Appointment,
  Doctor,
  Hospital,
  HospitalTreatment,
  Patient,
  RoleMode,
} from '../../types/hms';
import { TIME_SLOTS } from '../../types/hms';
import {
  buildPrimaryComplaintOptions,
  findHospitalTreatmentBySelection,
  formatCurrency,
  formatDoctorAvailabilitySummary,
  getActiveLongLeaveForDate,
  getAvailableTimeSlotsForDoctor,
  getDoctorAvailabilityStatus,
  getLocalIsoDate,
  getPatientAppointments,
  getTreatmentSurgeryCost,
  getWeekdayFromIsoDate,
  validateBookingForm,
} from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';
import { SearchableSelect } from '../SearchableSelect';

interface RevisitModalProps {
  open: boolean;
  patient: Patient | null;
  sourceAppointment?: Appointment | null;
  role: RoleMode;
  userName?: string;
  isSales?: boolean;
  selectedHospital: Hospital | null;
  hospitals: Hospital[];
  doctors: Doctor[];
  existingAppointments: Appointment[];
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const RevisitModal: React.FC<RevisitModalProps> = ({
  open,
  patient,
  sourceAppointment = null,
  role,
  userName,
  isSales = false,
  selectedHospital,
  hospitals,
  doctors,
  existingAppointments,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const defaultHospitalId =
    role === 'hospital' && selectedHospital
      ? selectedHospital.id
      : sourceAppointment?.hospitalId || patient?.hospitalId || '';

  const [hospitalId, setHospitalId] = useState(defaultHospitalId);
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [department, setDepartment] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(getLocalIsoDate());
  const [appointmentTime, setAppointmentTime] = useState('10:00 AM');
  const [remarks, setRemarks] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('');
  const [occupation, setOccupation] = useState('');
  const [hasInsurance, setHasInsurance] = useState<'Yes' | 'No' | ''>('');
  const [insuranceCompany, setInsuranceCompany] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [hospitalTreatments, setHospitalTreatments] = useState<HospitalTreatment[]>([]);
  const [loadingTreatments, setLoadingTreatments] = useState(false);
  const [treatmentsError, setTreatmentsError] = useState('');
  const initializedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open || !patient) {
      initializedKeyRef.current = '';
      setChiefComplaint('');
      setDoctorName('');
      setDepartment('');
      setRemarks('');
      setAge('');
      setGender('');
      setOccupation('');
      setHasInsurance('');
      setInsuranceCompany('');
      setErrors({});
      setServerError('');
      setSubmitting(false);
      return;
    }

    const initKey = `${patient.id || patient.patientId}::${sourceAppointment?.id || ''}`;
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;

    const initHospId =
      role === 'hospital' && selectedHospital
        ? selectedHospital.id
        : sourceAppointment?.hospitalId || patient.hospitalId || '';
    const initDoctor = sourceAppointment?.doctorName || patient.assignedDoctor || '';
    const matchedDoc = doctors.find(
      (d) => d.name === initDoctor && (!initHospId || d.hospitalId === initHospId)
    );
    const today = getLocalIsoDate();
    const initSlots = getAvailableTimeSlotsForDoctor(matchedDoc, today, TIME_SLOTS);
    const rawAge = patient.age ?? sourceAppointment?.age;
    const rawGender = (patient.gender || sourceAppointment?.gender || '').trim();
    const rawOcc = (patient.occupation || sourceAppointment?.occupation || '').trim();
    const rawIns = patient.hasInsurance || sourceAppointment?.hasInsurance;
    const normIns: 'Yes' | 'No' | '' =
      rawIns === 'Yes' ? 'Yes' : rawIns === 'No' ? 'No' : '';
    const rawInsCompany =
      normIns === 'Yes'
        ? (patient.insuranceCompany || sourceAppointment?.insuranceCompany || '').trim()
        : '';

    setHospitalId(initHospId);
    setChiefComplaint('');
    setDoctorName(matchedDoc ? matchedDoc.name : '');
    setDepartment(matchedDoc?.department || sourceAppointment?.department || '');
    setAppointmentDate(today);
    setAppointmentTime(initSlots[0] || '10:00 AM');
    setRemarks('');
    setAge(rawAge != null && !Number.isNaN(Number(rawAge)) ? String(rawAge) : '');
    setGender(rawGender);
    setOccupation(rawOcc);
    setHasInsurance(normIns);
    setInsuranceCompany(rawInsCompany);
    setErrors({});
    setServerError('');
    setSubmitting(false);
  }, [open, patient, sourceAppointment, role, selectedHospital, doctors]);

  const activeHospitalId =
    role === 'hospital' && selectedHospital ? selectedHospital.id : hospitalId;

  useEffect(() => {
    if (!open || !activeHospitalId) {
      setHospitalTreatments([]);
      setLoadingTreatments(false);
      setTreatmentsError('');
      return;
    }

    let cancelled = false;
    setLoadingTreatments(true);
    setTreatmentsError('');
    setHospitalTreatments([]);

    apiFetch(`/api/hospitals/${encodeURIComponent(activeHospitalId)}/treatments`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load hospital treatments.');
        return (await res.json()) as HospitalTreatment[];
      })
      .then((data) => {
        if (cancelled) return;
        const scoped = Array.isArray(data)
          ? data.filter((t) => !t.hospitalId || t.hospitalId === activeHospitalId)
          : [];
        setHospitalTreatments(scoped);

        const validValues = new Set(
          buildPrimaryComplaintOptions(scoped, activeHospitalId).map((opt) => opt.value)
        );
        setChiefComplaint((prev) =>
          prev && validValues.size > 0 && !validValues.has(prev) ? '' : prev
        );
      })
      .catch(() => {
        if (cancelled) return;
        setHospitalTreatments([]);
        setTreatmentsError('Unable to load hospital-specific treatments. Demo complaints remain available.');
      })
      .finally(() => {
        if (!cancelled) setLoadingTreatments(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, activeHospitalId]);

  const availableDoctors = useMemo(
    () => doctors.filter((d) => (activeHospitalId ? d.hospitalId === activeHospitalId : true)),
    [doctors, activeHospitalId]
  );

  const treatmentOptions = useMemo(
    () => buildPrimaryComplaintOptions(hospitalTreatments, activeHospitalId),
    [hospitalTreatments, activeHospitalId]
  );

  const selectedTreatmentObj = useMemo(
    () =>
      findHospitalTreatmentBySelection(
        hospitalTreatments,
        activeHospitalId,
        chiefComplaint
      ),
    [hospitalTreatments, activeHospitalId, chiefComplaint]
  );
  const selectedTreatmentCost = getTreatmentSurgeryCost(selectedTreatmentObj);
  const activeHospitalObj = useMemo(
    () =>
      (role === 'hospital' && selectedHospital) ||
      hospitals.find((h) => h.id === activeHospitalId) ||
      null,
    [role, selectedHospital, hospitals, activeHospitalId]
  );

  const priorVisits = useMemo(
    () => getPatientAppointments(patient, existingAppointments),
    [patient, existingAppointments]
  );

  if (!open || !patient) return null;

  const selectedDoctorObj = availableDoctors.find((d) => d.name === doctorName);
  const selectedDoctorStatus = selectedDoctorObj
    ? getDoctorAvailabilityStatus(selectedDoctorObj)
    : null;
  const activeLongLeave = getActiveLongLeaveForDate(selectedDoctorObj, appointmentDate);
  const availableTimeSlots = getAvailableTimeSlotsForDoctor(
    selectedDoctorObj,
    appointmentDate,
    TIME_SLOTS
  );

  const doctorOptions = availableDoctors.map((d) => {
    const hosp = hospitals.find((h) => h.id === d.hospitalId);
    return {
      value: d.name,
      label: d.name,
      sublabel: `${d.department}${hosp && !activeHospitalId ? ` · ${hosp.name}` : ''} · ${formatDoctorAvailabilitySummary(d)}`,
    };
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validationErrors = validateBookingForm(
      {
        hospitalId: activeHospitalId,
        patientMobile: patient.mobile,
        patientName: patient.name,
        doctorName,
        department,
        appointmentDate,
        appointmentTime,
        chiefComplaint,
        bookingSource: 'Self / Old Patient / Relative',
      },
      role,
      existingAppointments,
      selectedHospital?.id,
      doctors,
      hospitalTreatments
    );
    const nextErrors: Record<string, string> = { ...validationErrors };
    const missingPriorAge = patient.age == null && sourceAppointment?.age == null;
    if (missingPriorAge && !age.trim()) {
      nextErrors.age = 'Age is required to complete revisit registration.';
    } else if (age.trim() !== '') {
      const ageNum = Number(age);
      if (Number.isNaN(ageNum) || ageNum < 0 || ageNum > 125) {
        nextErrors.age = 'Enter a valid age (0–125).';
      }
    }

    const missingPriorGender = !(patient.gender || sourceAppointment?.gender || '').trim();
    if (missingPriorGender && !gender.trim()) {
      nextErrors.gender = 'Gender is required to complete revisit registration.';
    }

    if (hasInsurance === 'Yes' && !insuranceCompany.trim()) {
      nextErrors.insuranceCompany = 'Insurance Company Name is required when Insurance is Yes.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setServerError('');
    try {
      const updatedBy =
        userName ||
        (role === 'admin'
          ? isSales
            ? 'Sales Team'
            : 'System Admin'
          : `${selectedHospital?.name || 'Hospital'} Front Desk`);

      const res = await apiFetch(
        `/api/patients/${encodeURIComponent(patient.patientId)}/revisit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            hospitalId: activeHospitalId,
            chiefComplaint: chiefComplaint.trim(),
            doctorName,
            department: selectedDoctorObj?.department || department || 'General Medicine',
            appointmentDate,
            appointmentTime,
            remarks: remarks.trim(),
            previousAppointmentId: sourceAppointment?.id || '',
            updatedBy,
            ...(age.trim() !== '' ? { age: Number(age) } : {}),
            ...(gender.trim() ? { gender: gender.trim() } : {}),
            occupation: occupation.trim(),
            ...(hasInsurance ? { hasInsurance } : {}),
            insuranceCompany: hasInsurance === 'Yes' ? insuranceCompany.trim() : '',
          }),
        }
      );

      if (!res.ok) {
        let msg = 'Unable to schedule revisit appointment.';
        try {
          const data = await res.json();
          if (data?.error) msg = data.error;
        } catch {
          // ignore
        }
        setServerError(msg);
        onNotify('error', 'Revisit Scheduling Failed', msg);
        return;
      }

      onNotify(
        'success',
        'Revisit Scheduled',
        `New revisit appointment linked to ${patient.name} (${patient.patientId}) for ${appointmentDate} at ${appointmentTime}.`
      );
      await onSuccess();
      onClose();
    } catch {
      const msg = 'Network error while scheduling revisit appointment.';
      setServerError(msg);
      onNotify('error', 'Revisit Scheduling Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[92] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="revisit-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2 id="revisit-modal-title" className="text-base sm:text-lg font-bold text-slate-900">
              Old Patient – Schedule Revisit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Links a new visit directly to the existing patient profile while preserving all prior history.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close revisit modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col" noValidate>
          <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
            {/* Linked Existing Patient Summary */}
            <div className="p-3.5 rounded-lg bg-blue-50/60 border border-blue-200/80 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-slate-900 text-sm truncate">{patient.name}</span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-semibold shrink-0">
                    Visit Type: Revisit
                  </span>
                </div>
                <span className="font-mono font-semibold text-blue-800 tabular-nums">
                  {patient.patientId}
                </span>
              </div>
              <div className="text-slate-600 tabular-nums">
                {patient.mobile} · {patient.age != null ? `${patient.age} yrs` : 'Age —'} /{' '}
                {patient.gender || 'Gender —'} · {priorVisits.length} previous{' '}
                {priorVisits.length === 1 ? 'visit' : 'visits'} preserved
              </div>
            </div>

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
            {/* Hospital (selectable in Admin mode, fixed to portal hospital in Hospital mode) */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Hospital <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select hospital for revisit"
                placeholder="Choose hospital"
                disabled={role === 'hospital' && Boolean(selectedHospital)}
                error={Boolean(errors.hospitalId)}
                value={activeHospitalId}
                onChange={(val) => {
                  setHospitalId(val);
                  const docValid = doctors.some(
                    (d) => d.name === doctorName && d.hospitalId === val
                  );
                  if (!docValid) {
                    setDoctorName('');
                    setDepartment('');
                  }
                  setChiefComplaint('');
                  setErrors((prev) => ({ ...prev, hospitalId: '', chiefComplaint: '' }));
                }}
                options={hospitals
                  .filter((h) => h.status === 'active')
                  .map((h) => ({
                    value: h.id,
                    label: h.name,
                    sublabel: `${h.code} · ${h.address}`,
                  }))}
              />
              {errors.hospitalId && (
                <p className="text-xs text-rose-600 mt-1">{errors.hospitalId}</p>
              )}
            </div>

            {/* Primary Complaint / Treatment */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Primary Complaint / Treatment <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select primary complaint for revisit"
                placeholder={
                  loadingTreatments
                    ? 'Loading primary complaints...'
                    : 'Select primary complaint (e.g. Piles, Hernia, Gallstones...)'
                }
                searchPlaceholder="Search primary complaints or treatments..."
                disabled={loadingTreatments}
                error={Boolean(errors.chiefComplaint)}
                value={
                  treatmentOptions.some((opt) => opt.value === chiefComplaint)
                    ? chiefComplaint
                    : ''
                }
                onChange={(val) => {
                  setChiefComplaint(val);
                  setErrors((prev) => ({ ...prev, chiefComplaint: '' }));
                }}
                options={treatmentOptions}
              />
              {selectedTreatmentObj && selectedTreatmentCost !== null && (
                <div
                  data-testid="revisit-selected-treatment-cost"
                  className="mt-2 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50/80 border border-emerald-200/80 text-xs"
                >
                  <span className="text-emerald-900 font-medium truncate">
                    Surgery Cost
                    {activeHospitalObj?.name ? ` (${activeHospitalObj.name})` : ''}
                  </span>
                  <span className="font-bold text-emerald-800 tabular-nums shrink-0">
                    {formatCurrency(selectedTreatmentCost)}
                  </span>
                </div>
              )}
              {treatmentsError && (
                <p className="text-xs text-amber-700 mt-1">{treatmentsError}</p>
              )}
              {errors.chiefComplaint && (
                <p className="text-xs text-rose-600 mt-1">{errors.chiefComplaint}</p>
              )}
            </div>

            {/* Preferred Doctor */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Assigned Doctor <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select doctor for revisit"
                placeholder="Choose doctor"
                error={Boolean(errors.doctorName)}
                value={doctorName}
                onChange={(val) => {
                  const doc = availableDoctors.find((d) => d.name === val);
                  const nextSlots = getAvailableTimeSlotsForDoctor(
                    doc,
                    appointmentDate,
                    TIME_SLOTS
                  );
                  setDoctorName(val);
                  setDepartment(doc?.department || '');
                  if (!activeHospitalId && doc?.hospitalId) {
                    setHospitalId(doc.hospitalId);
                  }
                  if (nextSlots.length > 0 && !nextSlots.includes(appointmentTime)) {
                    setAppointmentTime(nextSlots[0]);
                  }
                  setErrors((prev) => ({
                    ...prev,
                    doctorName: '',
                    appointmentDate: '',
                    appointmentTime: '',
                  }));
                }}
                options={doctorOptions}
              />
              {selectedDoctorObj && (
                <p
                  className={`text-[11px] mt-1 ${
                    selectedDoctorStatus === 'On Leave'
                      ? 'text-rose-600 font-medium'
                      : 'text-teal-700'
                  }`}
                >
                  {selectedDoctorStatus === 'On Leave'
                    ? `${selectedDoctorObj.name} is currently On Leave.`
                    : `${selectedDoctorObj.department} · Schedule: ${formatDoctorAvailabilitySummary(selectedDoctorObj)}`}
                </p>
              )}
              {errors.doctorName && (
                <p className="text-xs text-rose-600 mt-1">{errors.doctorName}</p>
              )}
            </div>

            {/* Revisit Date */}
            <div>
              <label
                htmlFor="revisit-date"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Revisit Date <span className="text-rose-600">*</span>
              </label>
              <input
                id="revisit-date"
                type="date"
                value={appointmentDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  const nextSlots = getAvailableTimeSlotsForDoctor(
                    selectedDoctorObj,
                    nextDate,
                    TIME_SLOTS
                  );
                  setAppointmentDate(nextDate);
                  if (nextSlots.length > 0 && !nextSlots.includes(appointmentTime)) {
                    setAppointmentTime(nextSlots[0]);
                  }
                  setErrors((prev) => ({
                    ...prev,
                    appointmentDate: '',
                    appointmentTime: '',
                  }));
                }}
                className={`w-full h-10 px-3 text-sm bg-white border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                  errors.appointmentDate ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {activeLongLeave && !errors.appointmentDate && (
                <p className="text-[11px] font-medium text-rose-600 mt-1">
                  On Long Leave ({activeLongLeave.startDate} to {activeLongLeave.endDate})
                </p>
              )}
              {errors.appointmentDate && (
                <p className="text-xs text-rose-600 mt-1">{errors.appointmentDate}</p>
              )}
            </div>

            {/* Time Slot */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Time Slot <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select revisit time slot"
                placeholder={
                  activeLongLeave
                    ? 'Doctor on Long Leave'
                    : selectedDoctorObj && availableTimeSlots.length === 0
                      ? 'No slots on selected day'
                      : 'Select time slot'
                }
                error={Boolean(errors.appointmentTime)}
                value={availableTimeSlots.includes(appointmentTime) ? appointmentTime : ''}
                onChange={(val) => {
                  setAppointmentTime(val);
                  setErrors((prev) => ({ ...prev, appointmentTime: '' }));
                }}
                options={availableTimeSlots.map((t) => ({ value: t, label: t }))}
              />
              {selectedDoctorObj &&
                selectedDoctorStatus === 'Available' &&
                !activeLongLeave &&
                availableTimeSlots.length === 0 &&
                appointmentDate && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Not scheduled on {getWeekdayFromIsoDate(appointmentDate) || 'selected date'}.
                  </p>
                )}
              {errors.appointmentTime && (
                <p className="text-xs text-rose-600 mt-1">{errors.appointmentTime}</p>
              )}
            </div>

            {/* Revisit Registration Details */}
            <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50/85 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Revisit Patient Registration Details
                </span>
                <span className="text-[11px] text-slate-500">
                  Updates existing profile without creating duplicates
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="revisit-age"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Age{' '}
                    {patient.age == null && sourceAppointment?.age == null && (
                      <span className="text-rose-600">*</span>
                    )}
                  </label>
                  <input
                    id="revisit-age"
                    type="number"
                    min={0}
                    max={125}
                    placeholder="e.g. 38"
                    value={age}
                    onChange={(e) => {
                      setAge(e.target.value);
                      setErrors((prev) => ({ ...prev, age: '' }));
                    }}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                      errors.age ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {errors.age && <p className="text-xs text-rose-600 mt-1">{errors.age}</p>}
                </div>

                <div>
                  <label
                    htmlFor="revisit-gender"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Gender{' '}
                    {!(patient.gender || sourceAppointment?.gender || '').trim() && (
                      <span className="text-rose-600">*</span>
                    )}
                  </label>
                  <select
                    id="revisit-gender"
                    value={gender}
                    onChange={(e) => {
                      setGender(e.target.value);
                      setErrors((prev) => ({ ...prev, gender: '' }));
                    }}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                      errors.gender ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  >
                    <option value="">Select gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                  {errors.gender && <p className="text-xs text-rose-600 mt-1">{errors.gender}</p>}
                </div>

                <div>
                  <label
                    htmlFor="revisit-occupation"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Occupation
                  </label>
                  <input
                    id="revisit-occupation"
                    type="text"
                    placeholder="e.g. Engineer, Teacher"
                    value={occupation}
                    onChange={(e) => setOccupation(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="revisit-insurance"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Health Insurance
                  </label>
                  <select
                    id="revisit-insurance"
                    value={hasInsurance}
                    onChange={(e) => {
                      const val = e.target.value as 'Yes' | 'No' | '';
                      setHasInsurance(val);
                      if (val !== 'Yes') setInsuranceCompany('');
                      setErrors((prev) => ({ ...prev, insuranceCompany: '' }));
                    }}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    <option value="">Not specified</option>
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>

                {hasInsurance === 'Yes' && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="revisit-insurance-company"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Insurance Company Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="revisit-insurance-company"
                      type="text"
                      placeholder="Enter insurance provider name"
                      value={insuranceCompany}
                      onChange={(e) => {
                        setInsuranceCompany(e.target.value);
                        setErrors((prev) => ({ ...prev, insuranceCompany: '' }));
                      }}
                      className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                        errors.insuranceCompany ? 'border-rose-400' : 'border-slate-300'
                      }`}
                    />
                    {errors.insuranceCompany && (
                      <p className="text-xs text-rose-600 mt-1">{errors.insuranceCompany}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Revisit Remarks */}
            <div className="sm:col-span-2">
              <label
                htmlFor="revisit-remarks"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Revisit Notes / Reason
              </label>
              <textarea
                id="revisit-remarks"
                rows={2}
                placeholder="Optional notes for this returning visit (e.g. post-op review, recurring symptom)..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 px-4 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 inline-flex items-center gap-1.5 px-5 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{submitting ? 'Scheduling Revisit...' : 'Schedule Revisit Appointment'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
