import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  PhoneCall,
  PhoneOff,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { Appointment, Hospital, Patient, UserRole } from '../types/hms';
import { apiFetch } from '../utils/api';
import {
  formatBookedByDisplay,
  formatFollowUpTimeDisplay,
  getActionablePendingFollowUps,
  getActualAppointmentStatus,
  getEffectiveFollowUpNotes,
  getEffectiveSalesFollowUpDate,
  getEffectiveSalesFollowUpTime,
  getFollowUpDueState,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  normalizeFollowUpTime24,
  resolveHospitalName,
  resolveRecordSource,
} from '../utils/hmsLogic';
import { StatusBadge } from './StatusBadge';
import { ConfirmDialog } from './ConfirmDialog';

interface PendingFollowUpsTableProps {
  appointments: Appointment[];
  allAppointments?: Appointment[];
  hospitals: Hospital[];
  patients?: Patient[];
  currentUserRole?: UserRole;
  loading?: boolean;
  tableTestId?: string;
  onViewDetails?: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const PendingFollowUpsTable: React.FC<PendingFollowUpsTableProps> = ({
  appointments,
  allAppointments = [],
  hospitals,
  patients = [],
  currentUserRole,
  loading = false,
  tableTestId = 'pending-followups-table',
  onViewDetails,
  onSuccess,
  onNotify,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [searchTerm, setSearchTerm] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  // Confirmation dialogs for Confirm & RNR actions
  const [confirmTarget, setConfirmTarget] = useState<Appointment | null>(null);
  const [rnrTarget, setRnrTarget] = useState<Appointment | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Reschedule Follow-Up modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('10:00');
  const [rescheduleNotes, setRescheduleNotes] = useState('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);
  const [rescheduleSubmitting, setRescheduleSubmitting] = useState(false);

  // Live 15s tick + tab visibility refresh so rescheduled future follow-ups appear automatically when due
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const referenceAppointments = allAppointments.length > 0 ? allAppointments : appointments;

  const dueAndOverdueList = useMemo(
    () => getActionablePendingFollowUps(appointments, now),
    [appointments, now]
  );

  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return dueAndOverdueList;
    return dueAndOverdueList.filter((apt) => {
      const pat =
        patients.find(
          (p) =>
            (apt.patientId && p.patientId === apt.patientId) ||
            (apt.patientMobile && p.mobile === apt.patientMobile)
        ) || null;
      const hospitalName = resolveHospitalName(apt.hospitalId, hospitals);
      const bookedByLabel = formatBookedByDisplay(
        apt,
        referenceAppointments,
        hospitals,
        pat,
        currentUserRole
      );
      const notes = getEffectiveFollowUpNotes(apt);
      const followDate = getEffectiveSalesFollowUpDate(apt);
      const actualStatus = getActualAppointmentStatus(apt);
      return [
        apt.patientName,
        apt.patientMobile,
        hospitalName,
        followDate,
        notes,
        actualStatus,
        apt.confirmationStatus,
        bookedByLabel,
        getRegisteredPatientId(apt, pat, referenceAppointments),
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [dueAndOverdueList, searchTerm, patients, hospitals, referenceAppointments, currentUserRole]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setNow(new Date());
    try {
      await onSuccess();
    } finally {
      setRefreshing(false);
    }
  };

  const handleConfirmFollowUp = async () => {
    if (!confirmTarget) return;
    setActionBusyId(confirmTarget.id);
    try {
      const existingNotes = getEffectiveFollowUpNotes(confirmTarget);
      const res = await apiFetch(`/api/follow-ups/${confirmTarget.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmationStatus: 'Confirmed',
          remarks: existingNotes || 'Follow-up confirmed and completed',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not confirm follow-up.');
      }
      const targetName = confirmTarget.patientName;
      setConfirmTarget(null);
      await onSuccess();
      setNow(new Date());
      onNotify('success', 'Follow-Up Confirmed', `${targetName} has been confirmed and removed from pending follow-ups.`);
    } catch (err) {
      onNotify(
        'error',
        'Confirmation Failed',
        err instanceof Error ? err.message : 'Unable to confirm follow-up.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRnrFollowUp = async () => {
    if (!rnrTarget) return;
    setActionBusyId(rnrTarget.id);
    try {
      const res = await apiFetch(`/api/follow-ups/${rnrTarget.id}/rnr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not mark follow-up as RNR.');
      }
      const targetName = rnrTarget.patientName;
      setRnrTarget(null);
      await onSuccess();
      setNow(new Date());
      onNotify(
        'info',
        'Marked RNR (Pending)',
        `${targetName} marked as Ring No Response and kept in Pending Follow-Ups.`
      );
    } catch (err) {
      onNotify(
        'error',
        'RNR Update Failed',
        err instanceof Error ? err.message : 'Unable to mark follow-up as RNR.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const openRescheduleModal = (apt: Appointment) => {
    const existingDate = getEffectiveSalesFollowUpDate(apt) || getLocalIsoDate(now);
    const existingTime24 = normalizeFollowUpTime24(getEffectiveSalesFollowUpTime(apt)) || '10:00';
    setRescheduleTarget(apt);
    setRescheduleDate(existingDate);
    setRescheduleTime(existingTime24);
    setRescheduleNotes(getEffectiveFollowUpNotes(apt));
    setRescheduleError(null);
  };

  const handleSubmitReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    if (!rescheduleDate.trim()) {
      setRescheduleError('Please select a Follow-Up Date.');
      return;
    }
    if (!rescheduleTime.trim()) {
      setRescheduleError('Please select a Follow-Up Time.');
      return;
    }
    if (!rescheduleNotes.trim()) {
      setRescheduleError('Please enter Follow-Up Notes.');
      return;
    }

    setRescheduleSubmitting(true);
    setRescheduleError(null);
    try {
      const res = await apiFetch(`/api/follow-ups/${rescheduleTarget.id}/reschedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          followUpDate: rescheduleDate.trim(),
          followUpTime: rescheduleTime.trim(),
          notes: rescheduleNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not reschedule follow-up.');
      }

      const targetName = rescheduleTarget.patientName;
      const savedDate = rescheduleDate.trim();
      const savedTime = formatFollowUpTimeDisplay(rescheduleTime.trim());
      setRescheduleTarget(null);
      await onSuccess();
      setNow(new Date());
      onNotify(
        'success',
        'Follow-Up Rescheduled',
        `${targetName} follow-up updated for ${savedDate} at ${savedTime}.`
      );
    } catch (err) {
      setRescheduleError(err instanceof Error ? err.message : 'Unable to reschedule follow-up.');
    } finally {
      setRescheduleSubmitting(false);
    }
  };

  return (
    <>
      <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="font-display text-[15px] font-bold text-slate-900 whitespace-nowrap">
              Pending Follow-Ups
            </h2>
            <span
              data-testid="pending-followups-count"
              className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 tabular-nums"
            >
              {filteredList.length}
            </span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search patient, mobile, notes..."
                aria-label="Search pending follow-ups"
                className="w-full h-9 pl-9 pr-8 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:border-slate-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing || loading}
              aria-label="Refresh pending follow-ups"
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>

        <div className="hms-table-wrap">
          <table data-testid={tableTestId} className="hms-table w-full text-left border-collapse">
            <thead>
              <tr>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[185px]">Patient Name</th>
                <th className="py-3.5 px-4 whitespace-nowrap w-[135px]">Mobile Number</th>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">Hospital</th>
                <th className="py-3.5 px-4 whitespace-nowrap w-[135px]">Follow-Up Date</th>
                <th className="py-3.5 px-4 whitespace-nowrap w-[120px]">Follow-Up Time</th>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[210px]">Follow-Up Notes</th>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[130px]">Source</th>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">Current Status</th>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[130px]">Booking By</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap w-[285px]">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading && filteredList.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-xs text-slate-500">
                    Loading pending follow-ups...
                  </td>
                </tr>
              ) : filteredList.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-xs text-slate-500">
                    {searchTerm.trim()
                      ? 'No due or overdue pending follow-ups match your search.'
                      : 'No due or overdue pending follow-ups right now.'}
                  </td>
                </tr>
              ) : (
                filteredList.map((apt) => {
                  const pat =
                    patients.find(
                      (p) =>
                        (apt.patientId && p.patientId === apt.patientId) ||
                        (apt.patientMobile && p.mobile === apt.patientMobile)
                    ) || null;
                  const patientIdLabel = getRegisteredPatientId(apt, pat, referenceAppointments);
                  const hospitalName = resolveHospitalName(apt.hospitalId, hospitals);
                  const followUpDate = getEffectiveSalesFollowUpDate(apt);
                  const followUpTimeRaw = getEffectiveSalesFollowUpTime(apt);
                  const followUpTimeDisplay = followUpTimeRaw
                    ? formatFollowUpTimeDisplay(followUpTimeRaw)
                    : '—';
                  const followUpNotes = getEffectiveFollowUpNotes(apt) || '—';
                  const dueState = getFollowUpDueState(apt, now);
                  const actualStatus = getActualAppointmentStatus(apt);
                  const bookedByLabel = formatBookedByDisplay(
                    apt,
                    referenceAppointments,
                    hospitals,
                    pat,
                    currentUserRole
                  );
                  const telDigits = String(apt.patientMobile || '').replace(/[^\d+]/g, '');
                  const isBusy = actionBusyId === apt.id;
                  const isRnr = apt.confirmationStatus === 'RNR';

                  return (
                    <tr
                      key={apt.id}
                      data-testid={`pending-followup-row-${apt.id}`}
                      className="hover:bg-blue-50/35 transition-colors duration-150"
                    >
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-full font-display text-[11px] font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                              apt.patientName
                            )}`}
                          >
                            {getPatientInitials(apt.patientName)}
                          </div>
                          <div className="min-w-0">
                            {onViewDetails ? (
                              <button
                                type="button"
                                onClick={() => onViewDetails(apt)}
                                className="font-display text-[13.5px] font-bold text-slate-900 hover:text-blue-700 text-left truncate max-w-[165px] block cursor-pointer"
                              >
                                {apt.patientName}
                              </button>
                            ) : (
                              <div className="font-display text-[13.5px] font-bold text-slate-900 truncate max-w-[165px]">
                                {apt.patientName}
                              </div>
                            )}
                            {patientIdLabel && (
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                                {patientIdLabel}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle text-slate-700 font-medium tabular-nums whitespace-nowrap">
                        {apt.patientMobile || '—'}
                      </td>

                      <td className="py-3.5 px-4 align-middle text-slate-700 font-medium">
                        <div className="max-w-[180px] truncate" title={hospitalName}>
                          {hospitalName}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-slate-900">{followUpDate || '—'}</div>
                        <div
                          className={`text-[11px] font-semibold mt-0.5 ${
                            dueState === 'overdue' ? 'text-rose-700' : 'text-blue-700'
                          }`}
                        >
                          {dueState === 'overdue' ? 'Overdue' : 'Due Today'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-slate-700 font-medium">
                        {followUpTimeDisplay}
                      </td>

                      <td className="py-3.5 px-4 align-middle text-slate-600">
                        <div
                          className="max-w-[240px] line-clamp-2 leading-relaxed text-xs"
                          title={followUpNotes}
                        >
                          {followUpNotes}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs font-medium text-slate-700">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                          {resolveRecordSource(apt, pat, referenceAppointments)}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={actualStatus} />
                          {isRnr && (
                            <span
                              data-testid={`rnr-status-indicator-${apt.id}`}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200"
                            >
                              <PhoneOff className="w-3 h-3" />
                              RNR (Pending)
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs font-semibold text-slate-700">
                        {bookedByLabel}
                      </td>

                      <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <a
                            href={telDigits ? `tel:${telDigits}` : undefined}
                            aria-label={`Call ${apt.patientName}`}
                            title={`Call ${apt.patientMobile}`}
                            onClick={(e) => {
                              if (!telDigits) {
                                e.preventDefault();
                                onNotify('error', 'No Phone Number', 'Mobile number is missing for this record.');
                              }
                            }}
                            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:text-blue-700 rounded-lg transition-colors"
                          >
                            <PhoneCall className="w-3.5 h-3.5 text-blue-600" />
                            <span>Call</span>
                          </a>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmTarget(apt)}
                            aria-label={`Confirm follow-up for ${apt.patientName}`}
                            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirm</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setRnrTarget(apt)}
                            aria-label={`Mark RNR for ${apt.patientName}`}
                            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <PhoneOff className="w-3.5 h-3.5" />
                            <span>RNR</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openRescheduleModal(apt)}
                            aria-label={`Reschedule follow-up for ${apt.patientName}`}
                            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            <span>Reschedule</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirm Follow-Up Dialog */}
      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title="Confirm Follow-Up Completion"
        description={
          confirmTarget
            ? `Mark follow-up for ${confirmTarget.patientName} (${confirmTarget.patientMobile}) as confirmed/completed and remove it from the active Pending Follow-Up list?`
            : ''
        }
        confirmLabel="Yes, Confirm"
        cancelLabel="Cancel"
        variant="primary"
        busy={Boolean(confirmTarget && actionBusyId === confirmTarget.id)}
        onConfirm={handleConfirmFollowUp}
        onCancel={() => setConfirmTarget(null)}
      />

      {/* RNR Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(rnrTarget)}
        title="Mark Ring No Response (RNR)"
        description={
          rnrTarget
            ? `Mark ${rnrTarget.patientName} (${rnrTarget.patientMobile}) as RNR? The entry will remain pending in this table so you can follow up again.`
            : ''
        }
        confirmLabel="Mark RNR"
        cancelLabel="Cancel"
        variant="primary"
        busy={Boolean(rnrTarget && actionBusyId === rnrTarget.id)}
        onConfirm={handleRnrFollowUp}
        onCancel={() => setRnrTarget(null)}
      />

      {/* Reschedule Follow-Up Modal */}
      {rescheduleTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reschedule-followup-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white">
              <div className="min-w-0">
                <h2
                  id="reschedule-followup-modal-title"
                  className="text-base font-bold text-slate-900"
                >
                  Reschedule Follow-Up
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {rescheduleTarget.patientName} · {rescheduleTarget.patientMobile}
                </p>
              </div>
              <button
                type="button"
                disabled={rescheduleSubmitting}
                onClick={() => setRescheduleTarget(null)}
                aria-label="Close reschedule modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitReschedule} noValidate>
              <div className="p-5 sm:p-6 space-y-4">
                {rescheduleError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{rescheduleError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="pending-reschedule-date"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Follow-Up Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="pending-reschedule-date"
                      type="date"
                      value={rescheduleDate}
                      onChange={(e) => {
                        setRescheduleDate(e.target.value);
                        setRescheduleError(null);
                      }}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pending-reschedule-time"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Follow-Up Time <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="pending-reschedule-time"
                      type="time"
                      value={rescheduleTime}
                      onChange={(e) => {
                        setRescheduleTime(e.target.value);
                        setRescheduleError(null);
                      }}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pending-reschedule-notes"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Follow-Up Notes <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="pending-reschedule-notes"
                    rows={3}
                    value={rescheduleNotes}
                    onChange={(e) => {
                      setRescheduleNotes(e.target.value);
                      setRescheduleError(null);
                    }}
                    placeholder="Enter updated follow-up notes..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80">
                <button
                  type="button"
                  disabled={rescheduleSubmitting}
                  onClick={() => setRescheduleTarget(null)}
                  className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={rescheduleSubmitting}
                  className="h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {rescheduleSubmitting ? 'Saving...' : 'Save Reschedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
