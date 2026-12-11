import React, { useEffect, useState, useMemo } from 'react';
import {
  X,
  Printer,
  Edit3,
  Pencil,
  User,
  Calendar,
  Building2,
  FileText,
  Clock,
  Phone,
  ShieldCheck,
  CalendarClock,
} from 'lucide-react';
import type { Appointment, Hospital, Patient } from '../../types/hms';
import {
  formatCurrency,
  formatFollowUpTimeDisplay,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getConfirmationStatus,
  getEffectiveFollowUpNotes,
  getEffectiveSalesFollowUpDate,
  getEffectiveSalesFollowUpTime,
  getLeadStatus,
  getRegisteredPatientId,
  resolveAppointmentBookedBy,
  resolveBookingDate,
  resolveHospitalName,
} from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';
import { StatusBadge } from '../StatusBadge';
import { ConfirmationBadge } from '../ConfirmationBadge';
import { VisitTypeBadge } from '../VisitTypeBadge';

interface AppointmentDetailsModalProps {
  open: boolean;
  appointment: Appointment | null;
  patient?: Patient | null;
  patients?: Patient[];
  appointments?: Appointment[];
  hospitals: Hospital[];
  canEdit?: boolean;
  onClose: () => void;
  onUpdateStatus?: (apt: Appointment) => void;
  onEditRecord?: (target: { appointment: Appointment | null; patient: Patient | null }) => void;
}

export const AppointmentDetailsModal: React.FC<AppointmentDetailsModalProps> = ({
  open,
  appointment,
  patient = null,
  patients = [],
  appointments = [],
  hospitals,
  canEdit = false,
  onClose,
  onUpdateStatus,
  onEditRecord,
}) => {
  const [hydratedPatient, setHydratedPatient] = useState<Patient | null>(null);
  const [hydratedAppointments, setHydratedAppointments] = useState<Appointment[] | null>(null);
  const [serverCanEdit, setServerCanEdit] = useState<boolean | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const lookupPatientKey = useMemo(() => {
    return (
      patient?.patientId ||
      patient?.caseNumber ||
      patient?.id ||
      appointment?.patientId ||
      ''
    ).trim();
  }, [patient, appointment]);

  useEffect(() => {
    if (!open) {
      setHydratedPatient(null);
      setHydratedAppointments(null);
      setServerCanEdit(null);
      setLoadingDetails(false);
      return;
    }

    if (!lookupPatientKey && !appointment?.id) return;

    let cancelled = false;
    setLoadingDetails(true);

    const fetchDetails = async () => {
      try {
        if (lookupPatientKey) {
          const res = await apiFetch(
            `/api/patients/${encodeURIComponent(lookupPatientKey)}/details`,
            { cache: 'no-store' }
          );
          if (res.ok && !cancelled) {
            const data = (await res.json()) as {
              patient?: Patient;
              appointments?: Appointment[];
              canEdit?: boolean;
            };
            if (data.patient) setHydratedPatient(data.patient);
            if (Array.isArray(data.appointments)) setHydratedAppointments(data.appointments);
            if (typeof data.canEdit === 'boolean') setServerCanEdit(data.canEdit);
            return;
          }
        }
        if (appointment?.id) {
          const res = await apiFetch(`/api/appointments/${encodeURIComponent(appointment.id)}`, {
            cache: 'no-store',
          });
          if (res.ok && !cancelled) {
            const data = (await res.json()) as {
              appointment?: Appointment;
              patient?: Patient | null;
            };
            if (data.patient) setHydratedPatient(data.patient);
            if (data.appointment) setHydratedAppointments([data.appointment]);
          }
        }
      } catch {
        // Retain locally provided appointment/patient props when network hydration is unavailable
      } finally {
        if (!cancelled) setLoadingDetails(false);
      }
    };

    fetchDetails();
    return () => {
      cancelled = true;
    };
  }, [open, lookupPatientKey, appointment?.id]);

  if (!open || (!appointment && !patient)) return null;

  const localPatientMatch =
    patient ||
    (appointment
      ? patients.find(
          (p) =>
            (appointment.patientId &&
              (p.patientId === appointment.patientId || p.caseNumber === appointment.patientId)) ||
            (appointment.patientMobile &&
              p.mobile.trim().toLowerCase() === appointment.patientMobile.trim().toLowerCase())
        ) || null
      : null);

  const mergedPatient: Patient | null = hydratedPatient
    ? { ...(localPatientMatch || ({} as Patient)), ...hydratedPatient }
    : localPatientMatch;

  const allKnownAppointments =
    hydratedAppointments && hydratedAppointments.length > 0
      ? hydratedAppointments
      : appointments;

  const activeAppointment: Appointment | null =
    (appointment && hydratedAppointments?.find((a) => a.id === appointment.id)) ||
    appointment ||
    hydratedAppointments?.[0] ||
    null;

  const effectiveHospitalId =
    activeAppointment?.hospitalId || mergedPatient?.hospitalId || '';
  const hosp = hospitals.find((h) => h.id === effectiveHospitalId);
  const hospitalDisplay = hosp
    ? `${hosp.name}${hosp.code ? ` (${hosp.code})` : ''}`
    : resolveHospitalName(effectiveHospitalId, hospitals);

  const displayPatientId = activeAppointment
    ? getRegisteredPatientId(activeAppointment, mergedPatient, allKnownAppointments)
    : mergedPatient?.caseNumber || mergedPatient?.patientId || '—';

  const displayName =
    mergedPatient?.name || activeAppointment?.patientName || 'Unknown Patient';
  const displayMobile =
    mergedPatient?.mobile || activeAppointment?.patientMobile || '—';
  const displayAge = mergedPatient?.age ?? activeAppointment?.age ?? null;
  const displayGender = mergedPatient?.gender || activeAppointment?.gender || '';
  const displayAddress = mergedPatient?.address || '';
  const displayBloodGroup = mergedPatient?.bloodGroup || '';
  const displayOccupation =
    activeAppointment?.occupation || mergedPatient?.occupation || '';
  const displayMedicalHistory = mergedPatient?.medicalHistory || '';
  const displayInsurance =
    activeAppointment?.hasInsurance ?? mergedPatient?.hasInsurance;
  const displayInsuranceCompany =
    activeAppointment?.insuranceCompany || mergedPatient?.insuranceCompany || '';

  const creator = resolveAppointmentBookedBy(
    activeAppointment,
    allKnownAppointments,
    hospitals,
    mergedPatient
  );
  const bookingDate = resolveBookingDate(activeAppointment, mergedPatient);

  const visitType = activeAppointment
    ? getAppointmentVisitType(activeAppointment, allKnownAppointments, mergedPatient)
    : 'New';

  const actualStatus = activeAppointment
    ? getActualAppointmentStatus(activeAppointment)
    : mergedPatient?.registrationCompleted
      ? 'Arrived'
      : 'Scheduled';

  const effectiveComplaint =
    activeAppointment?.chiefComplaint || mergedPatient?.condition || '';
  const effectiveSource =
    activeAppointment?.bookingSource || mergedPatient?.howDidYouHearAboutUs || '';
  const effectiveSourceDetails =
    activeAppointment?.sourceDetails || mergedPatient?.sourceDetails || '';
  const effectiveDoctor =
    activeAppointment?.doctorName || mergedPatient?.assignedDoctor || '';

  const effectiveCanEdit = canEdit && serverCanEdit !== false;
  const allowEditButton = Boolean(onEditRecord && effectiveCanEdit);

  return (
    <div
      className="fixed inset-0 z-[85] flex justify-end bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="details-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white border-l border-slate-200 shadow-2xl max-w-2xl w-full h-full flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="details-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900"
              >
                Patient &amp; Appointment Details
              </h2>
              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200">
                {displayPatientId}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <span>{hospitalDisplay}</span>
              </span>
              {loadingDetails && (
                <span className="text-blue-600 font-medium">· Syncing complete record…</span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close patient details"
            className="no-print p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-5 sm:p-6 space-y-5 text-sm">
          {/* Top Summary Banner */}
          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="font-display text-base font-bold text-slate-900">
                {displayName}
              </div>
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  {displayMobile}
                </span>
                <span>
                  {displayAge != null ? `${displayAge} yrs` : 'Age —'} ·{' '}
                  {displayGender || 'Gender —'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <VisitTypeBadge visitType={visitType} />
              <StatusBadge status={actualStatus} />
            </div>
          </div>

          {/* 1. Patient Details */}
          <section aria-labelledby="section-patient-details" className="space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <User className="w-4 h-4 text-blue-600" />
              <h3
                id="section-patient-details"
                className="font-display text-xs font-bold uppercase tracking-wider text-slate-700"
              >
                Patient Details
              </h3>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3 text-xs bg-white border border-slate-200/80 rounded-xl p-4">
              <div>
                <dt className="text-slate-500">Patient ID</dt>
                <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                  {displayPatientId}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Patient Name</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">{displayName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Mobile Number</dt>
                <dd className="font-medium text-slate-900 mt-0.5 tabular-nums">
                  {displayMobile}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Age / Gender</dt>
                <dd className="font-medium text-slate-900 mt-0.5 tabular-nums">
                  {displayAge != null ? `${displayAge} yrs` : 'Not recorded'} /{' '}
                  {displayGender || 'Not recorded'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Occupation</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {displayOccupation || 'Not recorded'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Blood Group</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {displayBloodGroup || 'Not recorded'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">Insurance</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {displayInsurance === 'Yes' || displayInsurance === true
                    ? `Yes · ${displayInsuranceCompany || 'Provider recorded'}`
                    : displayInsurance === 'No' || displayInsurance === false
                      ? 'No'
                      : 'Not recorded'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">Address</dt>
                <dd className="font-medium text-slate-900 mt-0.5 break-words">
                  {displayAddress || 'Not recorded'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">Medical History</dt>
                <dd className="font-medium text-slate-900 mt-0.5 break-words">
                  {displayMedicalHistory || 'None recorded'}
                </dd>
              </div>
              {(mergedPatient?.registeredAt || activeAppointment?.registeredAt) && (
                <div className="sm:col-span-2 pt-2 border-t border-slate-100 text-[11px] text-teal-800 flex items-center gap-1.5 tabular-nums">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Front Office Registered on{' '}
                    {new Date(
                      (mergedPatient?.registeredAt || activeAppointment?.registeredAt)!
                    ).toLocaleString()}
                    {mergedPatient?.registeredBy || activeAppointment?.registeredBy
                      ? ` · by ${mergedPatient?.registeredBy || activeAppointment?.registeredBy}`
                      : ''}
                  </span>
                </div>
              )}
            </dl>
          </section>

          {/* 2. Appointment Details */}
          <section aria-labelledby="section-appointment-details" className="space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <Calendar className="w-4 h-4 text-teal-600" />
              <h3
                id="section-appointment-details"
                className="font-display text-xs font-bold uppercase tracking-wider text-slate-700"
              >
                Appointment Details
              </h3>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3 text-xs bg-white border border-slate-200/80 rounded-xl p-4">
              <div>
                <dt className="text-slate-500">Appointment ID</dt>
                <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                  {activeAppointment?.id || 'Not scheduled'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Hospital Name</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">{hospitalDisplay}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Appointment Date</dt>
                <dd className="font-medium text-slate-900 mt-0.5 tabular-nums">
                  {activeAppointment?.appointmentDate || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Appointment Time</dt>
                <dd className="font-medium text-slate-900 mt-0.5 tabular-nums">
                  {activeAppointment?.appointmentTime || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Doctor Name</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {effectiveDoctor || 'Not assigned'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Department</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {activeAppointment?.department || 'Not specified'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">Primary Complaint</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {effectiveComplaint || 'None recorded'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Visit Type</dt>
                <dd className="mt-1">
                  <VisitTypeBadge visitType={visitType} />
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Appointment Status</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={actualStatus} />
                  {activeAppointment && (
                    <ConfirmationBadge status={getConfirmationStatus(activeAppointment)} />
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Patient Source</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {effectiveSource || 'Not recorded'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Source Name / Details</dt>
                <dd className="font-medium text-slate-900 mt-0.5">
                  {effectiveSourceDetails || 'Not provided'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Booking Date</dt>
                <dd className="font-medium text-slate-900 mt-0.5 tabular-nums">
                  {bookingDate || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Booked By</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {creator.name}
                  {creator.role ? (
                    <span className="font-normal text-slate-500"> · {creator.role}</span>
                  ) : null}
                </dd>
              </div>
            </dl>
          </section>

          {/* 3. Additional Information & Booking History */}
          <section aria-labelledby="section-additional-info" className="space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
              <FileText className="w-4 h-4 text-indigo-600" />
              <h3
                id="section-additional-info"
                className="font-display text-xs font-bold uppercase tracking-wider text-slate-700"
              >
                Additional Information &amp; History
              </h3>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200/90 rounded-xl text-xs space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-500 block">Clinical Remarks</span>
                  <span className="font-medium text-slate-900">
                    {activeAppointment?.remarks || 'None recorded'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Follow-Up Date &amp; Time</span>
                  <span className="font-medium text-slate-900 tabular-nums">
                    {activeAppointment?.followUpDate
                      ? `${activeAppointment.followUpDate}${
                          activeAppointment.followUpTime
                            ? ` · ${formatFollowUpTimeDisplay(activeAppointment.followUpTime)}`
                            : ''
                        }`
                      : 'Not scheduled'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Lead Status</span>
                  <span
                    className={`font-semibold ${
                      (activeAppointment
                        ? getLeadStatus(activeAppointment)
                        : mergedPatient?.leadStatus) === 'Closed'
                        ? 'text-emerald-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {activeAppointment
                      ? getLeadStatus(activeAppointment)
                      : mergedPatient?.leadStatus || 'Open'}
                    {activeAppointment?.leadClosedAt
                      ? ` · ${new Date(activeAppointment.leadClosedAt).toLocaleDateString()}`
                      : ''}
                  </span>
                </div>
                {(activeAppointment?.confirmedBy || activeAppointment?.confirmationNotes) && (
                  <div>
                    <span className="text-slate-500 block">Confirmation Log</span>
                    <span className="font-medium text-slate-900 tabular-nums">
                      {activeAppointment.confirmedBy || 'Staff'}
                      {activeAppointment.confirmationTimestamp
                        ? ` · ${new Date(activeAppointment.confirmationTimestamp).toLocaleString()}`
                        : ''}
                      {activeAppointment.confirmationNotes
                        ? ` — ${activeAppointment.confirmationNotes}`
                        : ''}
                    </span>
                  </div>
                )}
                {(activeAppointment?.packageAmount != null ||
                  activeAppointment?.surgeryBudget != null ||
                  activeAppointment?.treatmentSurgeryCost != null ||
                  mergedPatient?.packageAmount != null) && (
                  <div>
                    <span className="text-slate-500 block">
                      {activeAppointment?.packageAmount != null || mergedPatient?.packageAmount != null
                        ? 'Package Proposal Amount'
                        : 'Hospital Surgery Cost'}
                    </span>
                    <span
                      data-testid="details-surgery-budget"
                      className="font-semibold text-violet-800 tabular-nums"
                    >
                      {formatCurrency(
                        (activeAppointment?.packageAmount ??
                          activeAppointment?.surgeryBudget ??
                          activeAppointment?.treatmentSurgeryCost ??
                          mergedPatient?.packageAmount)!
                      )}
                    </span>
                    {(activeAppointment?.packageRemarks || mergedPatient?.packageRemarks) && (
                      <span className="text-slate-600 block mt-0.5">
                        {activeAppointment?.packageRemarks || mergedPatient?.packageRemarks}
                      </span>
                    )}
                  </div>
                )}
                {activeAppointment?.finalSurgeryAmount != null && (
                  <div>
                    <span className="text-slate-500 block">Final Surgery Amount</span>
                    <span
                      data-testid="details-final-surgery-amount"
                      className="font-semibold text-emerald-700 tabular-nums"
                    >
                      {formatCurrency(activeAppointment.finalSurgeryAmount)}
                    </span>
                  </div>
                )}
              </div>

              {activeAppointment?.rescheduledFrom && (
                <div className="pt-2 border-t border-slate-200 text-indigo-800">
                  <span className="font-semibold">Rescheduled From:</span>{' '}
                  {activeAppointment.rescheduledFrom.date} at{' '}
                  {activeAppointment.rescheduledFrom.time}
                  {activeAppointment.rescheduledFrom.reason
                    ? ` — ${activeAppointment.rescheduledFrom.reason}`
                    : ''}
                </div>
              )}

              {activeAppointment?.notArrivedReason && (
                <div className="pt-2 border-t border-slate-200 text-rose-700">
                  <span className="font-semibold">Not Arrived Note:</span>{' '}
                  {activeAppointment.notArrivedReason}
                  {activeAppointment.notArrivedUpdatedBy
                    ? ` (${activeAppointment.notArrivedUpdatedBy}${
                        activeAppointment.notArrivedAt
                          ? ` · ${new Date(activeAppointment.notArrivedAt).toLocaleString()}`
                          : ''
                      })`
                    : ''}
                </div>
              )}

              {(activeAppointment?.cancellationReason || mergedPatient?.cancellationReason) && (
                <div className="pt-2 border-t border-slate-200 text-rose-700">
                  <span className="font-semibold">Surgery Cancellation Reason:</span>{' '}
                  {activeAppointment?.cancellationReason || mergedPatient?.cancellationReason}
                </div>
              )}

              {(activeAppointment?.surgeryName || activeAppointment?.surgeryDate) && (
                <div className="pt-2 border-t border-slate-200 text-slate-700">
                  <span className="font-semibold">Surgery Details:</span>{' '}
                  {activeAppointment.surgeryName || 'Procedure'}{' '}
                  {activeAppointment.surgeryDate ? `on ${activeAppointment.surgeryDate}` : ''}
                  {activeAppointment.surgeonName ? ` (${activeAppointment.surgeonName})` : ''}
                </div>
              )}
            </div>

            {/* Sales Follow-Up Summary & History */}
            {(activeAppointment?.lastFollowUpDate ||
              activeAppointment?.nextFollowUpDate ||
              activeAppointment?.followUpDate ||
              activeAppointment?.followUpNotes ||
              activeAppointment?.followUpRemarks ||
              (activeAppointment?.followUpHistory &&
                activeAppointment.followUpHistory.length > 0)) && (() => {
              const effectiveNextDate = getEffectiveSalesFollowUpDate(activeAppointment!);
              const effectiveNextTime = getEffectiveSalesFollowUpTime(activeAppointment!);
              const effectiveNotes =
                activeAppointment?.followUpNotes ||
                activeAppointment?.followUpRemarks ||
                getEffectiveFollowUpNotes(activeAppointment!);
              return (
              <div className="bg-white border border-slate-200/80 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <CalendarClock className="w-3.5 h-3.5 text-blue-600" />
                    <span>Follow-Up Tracking &amp; History</span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold ${
                      activeAppointment?.followUpStatus === 'completed'
                        ? 'text-emerald-700'
                        : effectiveNextDate
                          ? 'text-amber-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {activeAppointment?.followUpStatus === 'completed'
                      ? 'Completed'
                      : effectiveNextDate
                        ? 'Pending Follow-Up'
                        : 'No Pending Follow-Up'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 rounded-lg p-3 border border-slate-200/70">
                  {activeAppointment?.followUpType && (
                    <div className="sm:col-span-2">
                      <span className="text-slate-500 block">Follow-Up Category</span>
                      <span className="font-semibold text-indigo-800">
                        {activeAppointment.followUpType}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500 block">Last Follow-Up Date</span>
                    <span className="font-medium text-slate-900 tabular-nums">
                      {activeAppointment?.lastFollowUpDate
                        ? `${activeAppointment.lastFollowUpDate}${
                            activeAppointment.lastFollowUpTime
                              ? ` · ${formatFollowUpTimeDisplay(activeAppointment.lastFollowUpTime)}`
                              : ''
                          }`
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Next Follow-Up Date &amp; Time</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {effectiveNextDate
                        ? `${effectiveNextDate}${
                            effectiveNextTime
                              ? ` · ${formatFollowUpTimeDisplay(effectiveNextTime)}`
                              : ''
                          }`
                        : 'Not scheduled'}
                    </span>
                  </div>
                  {effectiveNotes && (
                    <div className="sm:col-span-2">
                      <span className="text-slate-500 block">Latest Follow-Up Notes</span>
                      <span className="font-medium text-slate-900">
                        {effectiveNotes}
                      </span>
                    </div>
                  )}
                  {activeAppointment?.followUpConversationNotes && (
                    <div className="sm:col-span-2">
                      <span className="text-slate-500 block">Conversation Notes</span>
                      <span className="text-slate-700 leading-relaxed">
                        {activeAppointment.followUpConversationNotes}
                      </span>
                    </div>
                  )}
                </div>

                {activeAppointment?.followUpHistory &&
                  activeAppointment.followUpHistory.length > 0 && (
                    <div className="space-y-2">
                      {[...activeAppointment.followUpHistory].reverse().map((entry) => (
                        <div
                          key={entry.id}
                          className="text-[11px] text-slate-600 pb-2 border-b last:border-b-0 border-slate-100 space-y-0.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {entry.followUpDate} · {entry.followUpTime ? formatFollowUpTimeDisplay(entry.followUpTime) : '—'}
                            </span>
                            <span
                              className={`font-semibold ${
                                entry.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              {entry.status === 'completed' ? 'Completed' : 'Pending'}
                            </span>
                          </div>
                          <div className="text-slate-800 font-medium">{entry.remarks}</div>
                          {entry.conversationNotes && (
                            <div className="text-slate-500">{entry.conversationNotes}</div>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400">
                            <span>By {entry.createdBy}</span>
                            {entry.nextFollowUpDate && (
                              <span className="text-blue-700 tabular-nums">
                                Next: {entry.nextFollowUpDate}
                                {entry.nextFollowUpTime
                                  ? ` · ${formatFollowUpTimeDisplay(entry.nextFollowUpTime)}`
                                  : ''}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
              );
            })()}

            {/* Status & Booking History */}
            {activeAppointment?.statusHistory && activeAppointment.statusHistory.length > 0 && (
              <div className="bg-white border border-slate-200/80 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  <span>Booking &amp; Status History</span>
                </div>
                <div className="space-y-2">
                  {activeAppointment.statusHistory.map((h, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-slate-600 pb-1.5 border-b last:border-b-0 border-slate-100"
                    >
                      <span>
                        <strong className="text-slate-900">{h.status}</strong>
                        {h.confirmationStatus ? ` [${h.confirmationStatus}]` : ''}
                        {h.leadStatus === 'Closed' ? ' [Lead Closed]' : ''}
                        {h.packageAmount != null ? ` (${formatCurrency(h.packageAmount)})` : ''}
                        {h.cancellationReason ? ` [${h.cancellationReason}]` : ''} — {h.remarks}{' '}
                        <span className="text-slate-400">({h.updatedBy})</span>
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {new Date(h.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Slip</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              Close
            </button>
            {allowEditButton && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditRecord!({
                    appointment: activeAppointment,
                    patient: mergedPatient,
                  });
                }}
                className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg whitespace-nowrap cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Record</span>
              </button>
            )}
            {activeAppointment && onUpdateStatus && effectiveCanEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onUpdateStatus(activeAppointment);
                }}
                className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap cursor-pointer transition-colors shadow-xs"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Update Status</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
