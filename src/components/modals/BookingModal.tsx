import React, { useState, useEffect, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import type {
  Appointment,
  Doctor,
  Hospital,
  HospitalTreatment,
  Patient,
  RoleMode,
} from '../../types/hms';
import { SOURCE_LIST } from '../../types/hms';
import {
  buildHospitalTreatmentOptions,
  findHospitalTreatmentBySelection,
  formatCurrency,
  formatDoctorAvailabilitySummary,
  getActiveLongLeaveForDate,
  getAvailableTimeSlotsForDoctor,
  getDoctorAvailabilityStatus,
  getLocalIsoDate,
  getTreatmentSurgeryCost,
  getWeekdayFromIsoDate,
  isSourceDetailsRequired,
  isTimeWithinDoctorAvailability,
  validateBookingForm,
  type BookingFormValues,
} from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';
import { AppointmentTimePicker } from '../AppointmentTimePicker';
import { SearchableSelect } from '../SearchableSelect';

export interface BookingRevisitContext {
  patientId: string;
  patientRecordId?: string;
  previousAppointmentId?: string;
  patientName: string;
}

interface BookingModalProps {
  open: boolean;
  role: RoleMode;
  selectedHospital: Hospital | null;
  hospitals: Hospital[];
  doctors: Doctor[];
  patients: Patient[];
  existingAppointments: Appointment[];
  initialMobile?: string;
  initialPrefill?: Partial<BookingFormValues> | null;
  revisitContext?: BookingRevisitContext | null;
  editingAppointment?: Appointment | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error', title: string, message?: string) => void;
}

const makeInitialForm = (
  role: RoleMode,
  selectedHospital: Hospital | null,
  initialMobile = '',
  initialPrefill?: Partial<BookingFormValues> | null,
  editingAppointment?: Appointment | null
): BookingFormValues => {
  if (editingAppointment) {
    return {
      hospitalId:
        editingAppointment.hospitalId ||
        (role === 'hospital' && selectedHospital ? selectedHospital.id : ''),
      bookingSource: editingAppointment.bookingSource || SOURCE_LIST[0],
      sourceDetails: editingAppointment.sourceDetails || '',
      patientMobile: editingAppointment.patientMobile || initialMobile,
      patientName: editingAppointment.patientName || '',
      department: editingAppointment.department || '',
      doctorName: editingAppointment.doctorName || '',
      appointmentDate: editingAppointment.appointmentDate || getLocalIsoDate(),
      appointmentTime: editingAppointment.appointmentTime || '',
      chiefComplaint: editingAppointment.chiefComplaint || '',
      remarks: editingAppointment.sourceDetails || '',
    };
  }
  return {
    hospitalId:
      initialPrefill?.hospitalId ||
      (role === 'hospital' && selectedHospital ? selectedHospital.id : ''),
    bookingSource: initialPrefill?.bookingSource || SOURCE_LIST[0],
    sourceDetails: initialPrefill?.sourceDetails || '',
    patientMobile: initialPrefill?.patientMobile || initialMobile,
    patientName: initialPrefill?.patientName || '',
    department: initialPrefill?.department || '',
    doctorName: initialPrefill?.doctorName || '',
    appointmentDate:
      initialPrefill?.appointmentDate !== undefined
        ? initialPrefill.appointmentDate
        : getLocalIsoDate(),
    appointmentTime: initialPrefill?.appointmentTime || '',
    chiefComplaint: initialPrefill?.chiefComplaint || '',
    remarks: initialPrefill?.remarks || '',
  };
};

export const BookingModal: React.FC<BookingModalProps> = ({
  open,
  role,
  selectedHospital,
  hospitals,
  doctors,
  existingAppointments,
  initialMobile = '',
  initialPrefill = null,
  revisitContext = null,
  editingAppointment = null,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const isEditMode = Boolean(editingAppointment);
  const isRevisitMode = Boolean(!isEditMode && revisitContext);
  const [form, setForm] = useState<BookingFormValues>(() =>
    makeInitialForm(role, selectedHospital, initialMobile, initialPrefill, editingAppointment)
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [hospitalTreatments, setHospitalTreatments] = useState<HospitalTreatment[]>([]);
  const [loadingTreatments, setLoadingTreatments] = useState(false);
  const [treatmentsError, setTreatmentsError] = useState('');
  const [liveDoctors, setLiveDoctors] = useState<Doctor[]>(doctors);
  const [loadingDoctors, setLoadingDoctors] = useState(false);
  const [doctorsError, setDoctorsError] = useState('');
  const initializedSessionRef = useRef<string>('');

  useEffect(() => {
    setLiveDoctors(doctors);
  }, [doctors]);

  useEffect(() => {
    if (!open) {
      initializedSessionRef.current = '';
      setForm(makeInitialForm(role, selectedHospital, '', null, null));
      setErrors({});
      setSubmitting(false);
      return;
    }

    const prefillKey = initialPrefill
      ? JSON.stringify({
          h: initialPrefill.hospitalId || '',
          d: initialPrefill.doctorName || '',
          c: initialPrefill.chiefComplaint || '',
          s: initialPrefill.bookingSource || '',
          n: initialPrefill.patientName || '',
          m: initialPrefill.patientMobile || '',
          ad: initialPrefill.appointmentDate ?? '',
          at: initialPrefill.appointmentTime ?? '',
        })
      : '';
    const revisitKey = revisitContext
      ? `${revisitContext.patientId}::${revisitContext.previousAppointmentId || ''}`
      : '';
    const sessionKey = `${editingAppointment?.id || 'new'}::${revisitKey}::${role}::${selectedHospital?.id || ''}::${initialMobile || ''}::${prefillKey}`;
    if (initializedSessionRef.current !== sessionKey) {
      initializedSessionRef.current = sessionKey;
      setForm(
        makeInitialForm(role, selectedHospital, initialMobile, initialPrefill, editingAppointment)
      );
      setErrors({});
      setSubmitting(false);
    }
  }, [open, role, selectedHospital, initialMobile, initialPrefill, revisitContext, editingAppointment]);

  const activeHospitalId =
    role === 'hospital' && selectedHospital ? selectedHospital.id : form.hospitalId;

  useEffect(() => {
    if (!open) {
      setLoadingDoctors(false);
      setDoctorsError('');
      return;
    }

    let cancelled = false;
    setLoadingDoctors(true);
    setDoctorsError('');

    const doctorsUrl = activeHospitalId
      ? `/api/doctors?hospitalId=${encodeURIComponent(activeHospitalId)}`
      : '/api/doctors';

    apiFetch(doctorsUrl, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Unable to load doctor availability.');
        }
        return (await res.json()) as Doctor[];
      })
      .then((data) => {
        if (cancelled) return;
        const freshDoctors = Array.isArray(data)
          ? data.filter((d) => (activeHospitalId ? d.hospitalId === activeHospitalId : true))
          : [];
        setLiveDoctors(freshDoctors);

        setForm((prev) => {
          if (!prev.doctorName) {
            return prev;
          }
          const matchedDoc = freshDoctors.find(
            (d) =>
              d.name === prev.doctorName &&
              (!activeHospitalId || d.hospitalId === activeHospitalId)
          );
          const isUnchangedEditSchedule =
            Boolean(editingAppointment) &&
            activeHospitalId === (editingAppointment?.hospitalId || '') &&
            prev.doctorName === (editingAppointment?.doctorName || '') &&
            prev.appointmentDate === (editingAppointment?.appointmentDate || '') &&
            prev.appointmentTime === (editingAppointment?.appointmentTime || '');

          if (!matchedDoc) {
            if (isUnchangedEditSchedule) {
              return prev;
            }
            return { ...prev, doctorName: '', appointmentTime: '' };
          }
          const nextTime =
            prev.appointmentTime &&
            (isUnchangedEditSchedule ||
              isTimeWithinDoctorAvailability(matchedDoc, prev.appointmentDate, prev.appointmentTime))
              ? prev.appointmentTime
              : '';
          if (nextTime === prev.appointmentTime && matchedDoc.department === prev.department) {
            return prev;
          }
          return {
            ...prev,
            department: matchedDoc.department || prev.department,
            appointmentTime: nextTime,
          };
        });
      })
      .catch(() => {
        if (cancelled) return;
        setDoctorsError('Unable to refresh live doctor timings. Using latest synced list.');
      })
      .finally(() => {
        if (!cancelled) setLoadingDoctors(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, activeHospitalId, editingAppointment]);

  useEffect(() => {
    if (!open || !activeHospitalId) {
      setHospitalTreatments([]);
      setLoadingTreatments(false);
      setTreatmentsError('');
      return;
    }

    let cancelled = false;
    const cachedHospitalTreatments =
      hospitals.find((h) => h.id === activeHospitalId)?.treatments || [];
    setHospitalTreatments(cachedHospitalTreatments);
    setLoadingTreatments(true);
    setTreatmentsError('');

    apiFetch(`/api/hospitals/${encodeURIComponent(activeHospitalId)}/treatments`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Unable to load hospital treatments.');
        }
        return (await res.json()) as HospitalTreatment[];
      })
      .then((data) => {
        if (cancelled) return;
        const scoped = Array.isArray(data)
          ? data.filter(
              (t) =>
                Boolean(t && String(t.name || '').trim()) &&
                (!t.hospitalId || t.hospitalId === activeHospitalId)
            )
          : [];
        setHospitalTreatments(scoped);

        const validValues = new Set(
          buildHospitalTreatmentOptions(scoped, activeHospitalId).map((opt) => opt.value)
        );
        const preservedEditComplaint =
          editingAppointment && activeHospitalId === (editingAppointment.hospitalId || '')
            ? editingAppointment.chiefComplaint
            : '';
        setForm((prev) =>
          prev.chiefComplaint &&
          validValues.size > 0 &&
          !validValues.has(prev.chiefComplaint) &&
          prev.chiefComplaint !== initialPrefill?.chiefComplaint &&
          prev.chiefComplaint !== preservedEditComplaint
            ? { ...prev, chiefComplaint: '' }
            : prev
        );
      })
      .catch(() => {
        if (cancelled) return;
        setHospitalTreatments(cachedHospitalTreatments);
        setTreatmentsError('Unable to load treatments for this hospital. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setLoadingTreatments(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, activeHospitalId, hospitals, initialPrefill?.chiefComplaint, editingAppointment]);

  const availableDoctors = useMemo(() => {
    return liveDoctors.filter((d) =>
      activeHospitalId ? d.hospitalId === activeHospitalId : true
    );
  }, [liveDoctors, activeHospitalId]);

  const treatmentOptions = useMemo(() => {
    const base = buildHospitalTreatmentOptions(hospitalTreatments, activeHospitalId);
    const preservedComplaint = (
      form.chiefComplaint ||
      initialPrefill?.chiefComplaint ||
      (editingAppointment && activeHospitalId === editingAppointment.hospitalId
        ? editingAppointment.chiefComplaint
        : '') ||
      ''
    ).trim();
    if (preservedComplaint && !base.some((opt) => opt.value === preservedComplaint)) {
      return [{ value: preservedComplaint, label: preservedComplaint }, ...base];
    }
    return base;
  }, [
    hospitalTreatments,
    activeHospitalId,
    form.chiefComplaint,
    initialPrefill?.chiefComplaint,
    editingAppointment,
  ]);

  const leadSourceOptions = useMemo(() => {
    const base: Array<{ value: string; label: string }> = SOURCE_LIST.map((src) => ({
      value: src,
      label: src,
    }));
    if (
      (form.bookingSource === 'Sales' ||
        initialPrefill?.bookingSource === 'Sales' ||
        editingAppointment?.bookingSource === 'Sales') &&
      !base.some((opt) => opt.value === 'Sales')
    ) {
      return [{ value: 'Sales', label: 'Sales' }, ...base];
    }
    if (
      form.bookingSource &&
      !base.some((opt) => opt.value === form.bookingSource)
    ) {
      return [{ value: form.bookingSource, label: form.bookingSource }, ...base];
    }
    return base;
  }, [form.bookingSource, initialPrefill?.bookingSource, editingAppointment?.bookingSource]);

  const selectedTreatmentObj = useMemo(
    () =>
      findHospitalTreatmentBySelection(
        hospitalTreatments,
        activeHospitalId,
        form.chiefComplaint || ''
      ),
    [hospitalTreatments, activeHospitalId, form.chiefComplaint]
  );
  const selectedTreatmentCost = getTreatmentSurgeryCost(selectedTreatmentObj);
  const activeHospitalObj = useMemo(
    () =>
      (role === 'hospital' && selectedHospital) ||
      hospitals.find((h) => h.id === activeHospitalId) ||
      null,
    [role, selectedHospital, hospitals, activeHospitalId]
  );

  if (!open) return null;

  const selectedDoctorObj = availableDoctors.find((d) => d.name === form.doctorName);
  const selectedDoctorStatus = selectedDoctorObj
    ? getDoctorAvailabilityStatus(selectedDoctorObj)
    : null;
  const activeLongLeave = getActiveLongLeaveForDate(
    selectedDoctorObj,
    form.appointmentDate
  );
  const availableTimeSlots = getAvailableTimeSlotsForDoctor(
    selectedDoctorObj,
    form.appointmentDate
  );

  const doctorOptions = availableDoctors.map((d) => {
    const hosp = hospitals.find((h) => h.id === d.hospitalId);
    return {
      value: d.name,
      label: d.name,
      sublabel: `${d.department}${hosp && !activeHospitalId ? ` · ${hosp.name}` : ''} · ${formatDoctorAvailabilitySummary(d)}`,
    };
  });
  if (
    isEditMode &&
    form.doctorName &&
    !doctorOptions.some((opt) => opt.value === form.doctorName)
  ) {
    doctorOptions.unshift({
      value: form.doctorName,
      label: form.doctorName,
      sublabel: form.department || 'Assigned Doctor',
    });
  }

  const showSourceDetails =
    isSourceDetailsRequired(form.bookingSource) ||
    (isEditMode && Boolean((form.sourceDetails || '').trim()));

  const handleMobileChange = (mobile: string) => {
    setForm((prev) => ({ ...prev, patientMobile: mobile }));
    setErrors((prev) => ({ ...prev, patientMobile: '' }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validationErrors = validateBookingForm(
      form,
      role,
      existingAppointments,
      selectedHospital?.id,
      liveDoctors,
      hospitalTreatments,
      isEditMode
        ? {
            isEditMode: true,
            originalAppointment: editingAppointment,
          }
        : undefined
    );
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      const matchedDoc = availableDoctors.find((d) => d.name === form.doctorName);
      const effectiveDepartment = matchedDoc?.department || form.department || 'General Medicine';
      const effectiveHospitalId = activeHospitalId || matchedDoc?.hospitalId || hospitals[0]?.id || '';
      const finalSourceDetails = isSourceDetailsRequired(form.bookingSource)
        ? (form.sourceDetails || form.remarks || '').trim()
        : (form.sourceDetails || '').trim();

      const res =
        isEditMode && editingAppointment
          ? await apiFetch(`/api/appointments/${encodeURIComponent(editingAppointment.id)}/edit`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                hospitalId: effectiveHospitalId,
                patientName: form.patientName.trim(),
                patientMobile: form.patientMobile.trim(),
                chiefComplaint: form.chiefComplaint || '',
                appointmentDate: form.appointmentDate,
                doctorName: form.doctorName,
                department: effectiveDepartment,
                appointmentTime: form.appointmentTime,
                bookingSource: form.bookingSource || SOURCE_LIST[0],
                sourceDetails: finalSourceDetails,
              }),
            })
          : await apiFetch('/api/appointments', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...form,
                hospitalId: effectiveHospitalId,
                department: effectiveDepartment,
                bookingSource: form.bookingSource || SOURCE_LIST[0],
                sourceDetails: finalSourceDetails,
                remarks: finalSourceDetails,
                chiefComplaint: form.chiefComplaint || '',
                ...(isRevisitMode && revisitContext
                  ? {
                      isRevisit: true,
                      visitType: 'Revisit',
                      patientId: revisitContext.patientId,
                      previousAppointmentId: revisitContext.previousAppointmentId || '',
                    }
                  : {}),
                ...(selectedTreatmentCost !== null
                  ? {
                      surgeryBudget: selectedTreatmentCost,
                      treatmentSurgeryCost: selectedTreatmentCost,
                    }
                  : {}),
                bookedBy:
                  role === 'hospital'
                    ? selectedHospital?.contactPerson || `${selectedHospital?.name || 'Hospital'} Staff`
                    : 'Admin User',
                bookedByRole: role === 'hospital' ? 'Front Office' : 'Admin',
                updatedBy: role === 'admin' ? 'Admin User' : 'Hospital Staff',
              }),
            });

      if (!res.ok) {
        let msg = isEditMode
          ? 'Unable to update appointment. Please try again.'
          : isRevisitMode
            ? 'Unable to schedule revisit appointment. Please try again.'
            : 'Unable to save appointment. Please try again.';
        try {
          const errData = await res.json();
          if (errData?.error) msg = errData.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      onNotify(
        'success',
        isEditMode
          ? 'Appointment Updated'
          : isRevisitMode
            ? 'Revisit Appointment Booked'
            : 'Appointment Booked',
        isEditMode
          ? `Updated appointment for ${form.patientName} on ${form.appointmentDate} at ${form.appointmentTime}.`
          : isRevisitMode
            ? `Scheduled Revisit for ${form.patientName} (${revisitContext?.patientId || ''}) on ${form.appointmentDate} at ${form.appointmentTime}.`
            : `Scheduled for ${form.patientName} on ${form.appointmentDate} at ${form.appointmentTime}.`
      );
      await onSuccess();
      onClose();
    } catch (err) {
      onNotify(
        'error',
        isEditMode ? 'Update Failed' : 'Booking Failed',
        err instanceof Error ? err.message : 'Unable to save appointment. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="booking-modal-title" className="text-base sm:text-lg font-bold text-slate-900">
                {isEditMode
                  ? 'Edit Appointment'
                  : isRevisitMode
                    ? 'Book Revisit Appointment'
                    : 'Book Appointment'}
              </h2>
              {isRevisitMode && revisitContext && (
                <span
                  data-testid="booking-visit-type-revisit-badge"
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
                >
                  Visit Type: Revisit · {revisitContext.patientId}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEditMode
                ? `Update booking details for ${editingAppointment?.patientId || editingAppointment?.id || 'selected appointment'} without creating duplicate records.`
                : isRevisitMode && revisitContext
                  ? `Linked to existing patient ${revisitContext.patientName} (${revisitContext.patientId}). Select hospital, treatment, doctor, date, and time slot.`
                  : 'Enter patient details and appointment schedule.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEditMode ? 'Close edit appointment dialog' : 'Close booking dialog'}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body - Exactly 9 Fields in Requested Order */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col" noValidate>
          <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* 1. Full Name */}
              <div>
                <label
                  htmlFor="booking-fullname"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Full Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="booking-fullname"
                  type="text"
                  placeholder="Patient full name"
                  value={form.patientName}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, patientName: e.target.value }));
                    setErrors((prev) => ({ ...prev, patientName: '' }));
                  }}
                  className={`w-full h-10 px-3.5 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors ${
                    errors.patientName ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                  }`}
                />
              {errors.patientName && (
                <p className="text-xs text-rose-600 mt-1">{errors.patientName}</p>
              )}
            </div>

            {/* 2. Mobile Number */}
            <div>
              <label
                htmlFor="booking-mobile"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Mobile Number <span className="text-rose-600">*</span>
              </label>
              <input
                id="booking-mobile"
                type="tel"
                placeholder="+1 555-0192"
                value={form.patientMobile}
                onChange={(e) => handleMobileChange(e.target.value)}
              className={`w-full h-10 px-3.5 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums transition-colors ${
                  errors.patientMobile ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                }`}
              />
              {errors.patientMobile && (
                <p className="text-xs text-rose-600 mt-1">{errors.patientMobile}</p>
              )}
            </div>

            {/* 3. Primary Complaint */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Primary Complaint <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select primary complaint"
                placeholder={
                  !activeHospitalId
                    ? 'Select a hospital first to view treatments'
                    : loadingTreatments
                      ? 'Loading hospital treatments...'
                      : treatmentOptions.length === 0
                        ? 'No treatments or conditions configured for this hospital'
                        : 'Select treatment / condition'
                }
                searchPlaceholder="Search hospital treatments or conditions..."
                emptyMessage={
                  !activeHospitalId
                    ? 'Please select a hospital first.'
                    : 'No treatments or conditions configured for this hospital.'
                }
                disabled={loadingTreatments}
                error={Boolean(errors.chiefComplaint)}
                value={
                  treatmentOptions.some((opt) => opt.value === form.chiefComplaint)
                    ? form.chiefComplaint || ''
                    : ''
                }
                onChange={(val) => {
                  setForm((prev) => ({ ...prev, chiefComplaint: val }));
                  setErrors((prev) => ({ ...prev, chiefComplaint: '' }));
                }}
                options={treatmentOptions}
              />
              {!activeHospitalId && !errors.chiefComplaint && (
                <p className="text-xs text-slate-500 mt-1">
                  Select a hospital below to load its configured treatments and conditions.
                </p>
              )}
              {activeHospitalId &&
                !loadingTreatments &&
                !treatmentsError &&
                treatmentOptions.length === 0 && (
                  <p className="text-xs text-amber-700 mt-1">
                    No treatments or conditions configured for this hospital yet.
                  </p>
                )}
              {selectedTreatmentObj && selectedTreatmentCost !== null && (
                <div
                  data-testid="booking-selected-treatment-cost"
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
                <p className="text-xs text-rose-600 mt-1">{treatmentsError}</p>
              )}
              {errors.chiefComplaint && (
                <p className="text-xs text-rose-600 mt-1">{errors.chiefComplaint}</p>
              )}
            </div>

            {/* 4. Appt Date */}
            <div>
              <label
                htmlFor="booking-date"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Appt Date <span className="text-rose-600">*</span>
              </label>
              <input
                id="booking-date"
                type="date"
                value={form.appointmentDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    appointmentDate: nextDate,
                    appointmentTime:
                      prev.appointmentTime &&
                      (!selectedDoctorObj ||
                        isTimeWithinDoctorAvailability(
                          selectedDoctorObj,
                          nextDate,
                          prev.appointmentTime
                        ))
                        ? prev.appointmentTime
                        : '',
                  }));
                  setErrors((prev) => ({
                    ...prev,
                    appointmentDate: '',
                    appointmentTime: '',
                  }));
                }}
                className={`w-full h-10 px-3.5 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums transition-colors ${
                  errors.appointmentDate ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                }`}
              />
              {activeLongLeave && !errors.appointmentDate && (
                <p className="text-[11px] font-medium text-rose-600 mt-1">
                  On Long Leave ({activeLongLeave.startDate} to {activeLongLeave.endDate})
                  {activeLongLeave.reason ? ` — ${activeLongLeave.reason}` : ''}
                </p>
              )}
              {errors.appointmentDate && (
                <p className="text-xs text-rose-600 mt-1">{errors.appointmentDate}</p>
              )}
            </div>

            {/* 5. Preferred Doctor */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Preferred Doctor <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select preferred doctor"
                placeholder="Choose preferred doctor"
                error={Boolean(errors.doctorName)}
                value={form.doctorName}
                onChange={(val) => {
                  const doc = availableDoctors.find((d) => d.name === val);
                  setForm((prev) => ({
                    ...prev,
                    doctorName: val,
                    department: doc?.department || prev.department,
                    hospitalId: prev.hospitalId || doc?.hospitalId || '',
                    appointmentTime:
                      prev.appointmentTime &&
                      isTimeWithinDoctorAvailability(
                        doc,
                        form.appointmentDate,
                        prev.appointmentTime
                      )
                        ? prev.appointmentTime
                        : '',
                  }));
                  setErrors((prev) => ({
                    ...prev,
                    doctorName: '',
                    hospitalId: '',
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
              {doctorsError && (
                <p className="text-[11px] text-amber-700 mt-1">{doctorsError}</p>
              )}
              {errors.doctorName && (
                <p className="text-xs text-rose-600 mt-1">{errors.doctorName}</p>
              )}
            </div>

            {/* 6. Appt Time Slot */}
            <div>
              <label
                htmlFor="booking-time"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Appt Time Slot <span className="text-rose-600">*</span>
              </label>
              <AppointmentTimePicker
                id="booking-time"
                ariaLabel="Select appt time slot"
                disabled={loadingDoctors}
                doctor={selectedDoctorObj}
                appointmentDate={form.appointmentDate}
                placeholder="--:-- --"
                defaultDraftTime={availableTimeSlots[0] || '09:00 AM'}
                value={form.appointmentTime}
                error={Boolean(errors.appointmentTime)}
                onChange={(val) => {
                  setForm((prev) => ({ ...prev, appointmentTime: val }));
                  setErrors((prev) => ({ ...prev, appointmentTime: '' }));
                }}
              />
              {selectedDoctorObj &&
                selectedDoctorStatus === 'Available' &&
                !activeLongLeave &&
                availableTimeSlots.length === 0 &&
                form.appointmentDate && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Not scheduled on {getWeekdayFromIsoDate(form.appointmentDate) || 'selected date'}.
                  </p>
                )}
              {errors.appointmentTime && (
                <p className="text-xs text-rose-600 mt-1">{errors.appointmentTime}</p>
              )}
            </div>

            {/* 7. Hospital */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Hospital <span className="text-rose-600">*</span>
              </label>
              {role === 'hospital' && selectedHospital ? (
                <div className="w-full h-10 px-3.5 flex items-center bg-slate-50 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800">
                  {selectedHospital.name}
                </div>
              ) : (
                <SearchableSelect
                  ariaLabel="Select hospital"
                  placeholder="Choose registered hospital"
                  error={Boolean(errors.hospitalId)}
                  value={activeHospitalId}
                  onChange={(val) => {
                    setForm((prev) => {
                      const docStillValid = prev.hospitalId === val;
                      return {
                        ...prev,
                        hospitalId: val,
                        doctorName: docStillValid ? prev.doctorName : '',
                        appointmentTime: docStillValid ? prev.appointmentTime : '',
                        chiefComplaint: docStillValid ? prev.chiefComplaint : '',
                      };
                    });
                    setErrors((prev) => ({
                      ...prev,
                      hospitalId: '',
                      doctorName: '',
                      appointmentTime: '',
                      chiefComplaint: '',
                    }));
                  }}
                  options={hospitals
                    .filter((h) => h.status === 'active')
                    .map((h) => ({
                      value: h.id,
                      label: h.name,
                      sublabel: `${h.code} · ${h.address}`,
                    }))}
                />
              )}
              {errors.hospitalId && (
                <p className="text-xs text-rose-600 mt-1">{errors.hospitalId}</p>
              )}
            </div>

            {/* 8. Lead Source */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Lead Source <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select lead source"
                value={form.bookingSource || SOURCE_LIST[0]}
                onChange={(val) => {
                  setForm((prev) => ({ ...prev, bookingSource: val }));
                  setErrors((prev) => ({ ...prev, bookingSource: '', sourceDetails: '' }));
                }}
                options={leadSourceOptions}
              />
            </div>

            {/* 9. Source Name / Details (Conditionally visible when Lead Source is 'Doctor Recommended' or 'Others') */}
            {showSourceDetails && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="booking-source-details"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Source Name / Details <span className="text-rose-600">*</span>
                </label>
                <input
                  id="booking-source-details"
                  type="text"
                  placeholder={
                    form.bookingSource === 'Doctor Recommended'
                      ? 'Referring doctor name, hospital, or clinic'
                      : 'Specify referral, billboard location, or source notes'
                  }
                  value={form.sourceDetails ?? form.remarks ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm((prev) => ({ ...prev, sourceDetails: val, remarks: val }));
                    setErrors((prev) => ({ ...prev, sourceDetails: '' }));
                  }}
                  className={`w-full h-10 px-3.5 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors ${
                    errors.sourceDetails ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                  }`}
                />
                {errors.sourceDetails && (
                  <p className="text-xs text-rose-600 mt-1">{errors.sourceDetails}</p>
                )}
              </div>
            )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 px-4 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-5 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? isEditMode
                  ? 'Saving...'
                  : isRevisitMode
                    ? 'Booking Revisit...'
                    : 'Booking...'
                : isEditMode
                  ? 'Save Changes'
                  : isRevisitMode
                    ? 'Confirm Revisit Booking'
                    : 'Confirm Booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
