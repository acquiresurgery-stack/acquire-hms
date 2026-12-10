import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  CalendarClock,
  CheckCircle2,
  Clock,
  MessageSquare,
  FileText,
  History,
  AlertCircle,
} from 'lucide-react';
import { FOLLOW_UP_TYPES, type Appointment, type FollowUpType, type Hospital } from '../../types/hms';
import {
  formatFollowUpTimeDisplay,
  getActualAppointmentStatus,
  getEffectiveSalesFollowUpDate,
  getEffectiveSalesFollowUpTime,
  getLocalIsoDate,
  inferFollowUpTypeFromAppointment,
  normalizeFollowUpTime24,
  resolveHospitalName,
} from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';
import { StatusBadge } from '../StatusBadge';

export type SalesFollowUpModalMode = 'add' | 'edit' | 'complete';

interface SalesFollowUpModalProps {
  open: boolean;
  mode: SalesFollowUpModalMode;
  appointment: Appointment | null;
  hospitals: Hospital[];
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

function getDefaultCurrentTime(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatTimeForDisplay(rawTime: string): string {
  const clean = String(rawTime || '').trim();
  if (!clean) return '—';
  return clean;
}

export const SalesFollowUpModal: React.FC<SalesFollowUpModalProps> = ({
  open,
  mode,
  appointment,
  hospitals,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [followUpType, setFollowUpType] = useState<FollowUpType>('General Follow-up');
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpTime, setFollowUpTime] = useState('');
  const [remarks, setRemarks] = useState('');
  const [conversationNotes, setConversationNotes] = useState('');
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [nextFollowUpTime, setNextFollowUpTime] = useState('');
  const [editingEntryId, setEditingEntryId] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const initializedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open || !appointment) {
      initializedKeyRef.current = '';
      setFollowUpType('General Follow-up');
      setFollowUpDate('');
      setFollowUpTime('');
      setRemarks('');
      setConversationNotes('');
      setNextFollowUpDate('');
      setNextFollowUpTime('');
      setEditingEntryId('');
      setError('');
      setSubmitting(false);
      return;
    }

    const initKey = `${appointment.id}::${mode}`;
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;

    const today = getLocalIsoDate();
    const history = Array.isArray(appointment.followUpHistory) ? appointment.followUpHistory : [];
    const latestEntry = history.length > 0 ? history[history.length - 1] : null;
    const currentEffectiveNext = getEffectiveSalesFollowUpDate(appointment);
    const currentEffectiveNextTime = getEffectiveSalesFollowUpTime(appointment);
    setFollowUpType(inferFollowUpTypeFromAppointment(appointment));

    if (mode === 'edit') {
      setEditingEntryId(latestEntry?.id || '');
      setFollowUpDate(
        latestEntry?.followUpDate || appointment.lastFollowUpDate || today
      );
      setFollowUpTime(
        normalizeFollowUpTime24(
          latestEntry?.followUpTime || appointment.lastFollowUpTime || getDefaultCurrentTime()
        )
      );
      setRemarks(
        latestEntry?.remarks || appointment.followUpRemarks || appointment.remarks || ''
      );
      setConversationNotes(
        latestEntry?.conversationNotes || appointment.followUpConversationNotes || ''
      );
      setNextFollowUpDate(
        latestEntry?.nextFollowUpDate || currentEffectiveNext || ''
      );
      setNextFollowUpTime(
        normalizeFollowUpTime24(
          latestEntry?.nextFollowUpTime || currentEffectiveNextTime || ''
        )
      );
    } else if (mode === 'complete') {
      setEditingEntryId('');
      setFollowUpDate(today);
      setFollowUpTime(getDefaultCurrentTime());
      setRemarks(appointment.followUpRemarks || latestEntry?.remarks || '');
      setConversationNotes(
        appointment.followUpConversationNotes || latestEntry?.conversationNotes || ''
      );
      setNextFollowUpDate('');
      setNextFollowUpTime('');
    } else {
      // 'add'
      setEditingEntryId('');
      setFollowUpDate(today);
      setFollowUpTime(getDefaultCurrentTime());
      setRemarks('');
      setConversationNotes('');
      setNextFollowUpDate('');
      setNextFollowUpTime('');
    }
    setError('');
  }, [open, mode, appointment]);

  if (!open || !appointment) return null;

  const hospitalName = resolveHospitalName(appointment.hospitalId, hospitals);
  const actualStatus = getActualAppointmentStatus(appointment);
  const history = Array.isArray(appointment.followUpHistory) ? [...appointment.followUpHistory].reverse() : [];
  const currentNextDate = getEffectiveSalesFollowUpDate(appointment);
  const currentNextTime = getEffectiveSalesFollowUpTime(appointment);

  const modalTitle =
    mode === 'add'
      ? 'Add Follow-Up'
      : mode === 'edit'
        ? 'Edit Follow-Up'
        : 'Mark Follow-Up Completed';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode !== 'complete') {
      if (!followUpDate.trim()) {
        setError('Follow-Up Date is required.');
        return;
      }
      if (!followUpTime.trim()) {
        setError('Follow-Up Time is required.');
        return;
      }
      if (!remarks.trim()) {
        setError('Follow-Up Remarks are required.');
        return;
      }
    }

    setSubmitting(true);
    try {
      let url = `/api/sales/follow-ups/${encodeURIComponent(appointment.id)}`;
      let method: 'POST' | 'PUT' = 'POST';
      let payload: Record<string, unknown>;

      if (mode === 'add') {
        method = 'POST';
        payload = {
          followUpType,
          followUpDate: followUpDate.trim(),
          followUpTime: followUpTime.trim(),
          remarks: remarks.trim(),
          conversationNotes: conversationNotes.trim(),
          nextFollowUpDate: nextFollowUpDate.trim(),
          nextFollowUpTime: nextFollowUpDate.trim() ? nextFollowUpTime.trim() : '',
        };
      } else if (mode === 'edit') {
        method = 'PUT';
        payload = {
          entryId: editingEntryId || undefined,
          followUpType,
          followUpDate: followUpDate.trim(),
          followUpTime: followUpTime.trim(),
          remarks: remarks.trim(),
          conversationNotes: conversationNotes.trim(),
          nextFollowUpDate: nextFollowUpDate.trim(),
          nextFollowUpTime: nextFollowUpDate.trim() ? nextFollowUpTime.trim() : '',
        };
      } else {
        url = `/api/sales/follow-ups/${encodeURIComponent(appointment.id)}/complete`;
        method = 'POST';
        payload = {
          followUpType,
          followUpTime: followUpTime.trim(),
          remarks: remarks.trim(),
          conversationNotes: conversationNotes.trim(),
          nextFollowUpDate: nextFollowUpDate.trim(),
          nextFollowUpTime: nextFollowUpDate.trim() ? nextFollowUpTime.trim() : '',
        };
      }

      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body?.error || 'Could not save follow-up details. Please try again.');
        return;
      }

      await onSuccess();
      if (mode === 'complete') {
        onNotify(
          'success',
          nextFollowUpDate.trim() ? 'Follow-Up Rescheduled' : 'Follow-Up Completed',
          nextFollowUpDate.trim()
            ? `${appointment.patientName} remains in Pending Follow-Ups for ${nextFollowUpDate.trim()}.`
            : `${appointment.patientName} was marked completed and removed from Pending Follow-Ups.`
        );
      } else if (mode === 'edit') {
        onNotify('success', 'Follow-Up Updated', `Updated follow-up record for ${appointment.patientName}.`);
      } else {
        onNotify(
          'success',
          'Follow-Up Logged',
          nextFollowUpDate.trim()
            ? `Saved follow-up for ${appointment.patientName}. Next follow-up: ${nextFollowUpDate.trim()}.`
            : `Saved follow-up for ${appointment.patientName}.`
        );
      }
      onClose();
    } catch {
      setError('Network error while saving follow-up. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sales-followup-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-xl w-full max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {mode === 'complete' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <CalendarClock className="w-5 h-5 text-blue-600 shrink-0" />
              )}
              <h2
                id="sales-followup-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900"
              >
                {modalTitle}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {appointment.patientName} ·{' '}
              <span className="font-mono font-semibold text-slate-700">
                {appointment.patientId || appointment.id}
              </span>{' '}
              · {hospitalName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close follow-up modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col text-sm">
          <div className="overflow-y-auto flex-1 p-5 sm:p-6 space-y-4">
          {/* Patient Context Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block text-[11px]">Primary Complaint</span>
              <span className="font-semibold text-slate-900">
                {appointment.chiefComplaint || appointment.department || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Current Workflow Stage</span>
              <div className="mt-0.5">
                <StatusBadge status={actualStatus} />
              </div>
            </div>
            <div>
              <span className="text-slate-500 block text-[11px]">Scheduled Follow-Up</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {currentNextDate
                  ? `${currentNextDate}${
                      currentNextTime ? ` · ${formatFollowUpTimeDisplay(currentNextTime)}` : ''
                    }`
                  : 'Not scheduled'}
              </span>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mode !== 'complete' && (
            <div>
              <label
                htmlFor="sfu-followup-type"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Follow-up Type <span className="text-rose-500">*</span>
              </label>
              <select
                id="sfu-followup-type"
                value={followUpType}
                onChange={(e) => setFollowUpType(e.target.value as FollowUpType)}
                className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {FOLLOW_UP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'complete' ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <p className="font-semibold">Confirm Follow-Up Completion</p>
                <p className="text-emerald-800/90 leading-relaxed">
                  Marking this follow-up completed removes the lead from Pending Follow-Ups unless
                  you schedule another Next Follow-Up Date below. Your patient details, appointment
                  record, and clinical workflow stage ({actualStatus}) remain unchanged.
                </p>
              </div>

              <div>
                <label
                  htmlFor="sfu-complete-remarks"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Completion Remarks
                </label>
                <input
                  id="sfu-complete-remarks"
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Summary of outcome (e.g., Patient confirmed surgery date)"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="sfu-complete-notes"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Conversation Notes (Optional)
                </label>
                <textarea
                  id="sfu-complete-notes"
                  rows={2}
                  value={conversationNotes}
                  onChange={(e) => setConversationNotes(e.target.value)}
                  placeholder="Optional conversation details to preserve in follow-up history..."
                  className="w-full p-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sfu-complete-next-date"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Schedule Another Follow-Up Date (Optional)
                  </label>
                  <input
                    id="sfu-complete-next-date"
                    type="date"
                    value={nextFollowUpDate}
                    onChange={(e) => setNextFollowUpDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sfu-complete-next-time"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Next Follow-Up Time (Optional)
                  </label>
                  <input
                    id="sfu-complete-next-time"
                    type="time"
                    value={nextFollowUpTime}
                    onChange={(e) => setNextFollowUpTime(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
                <p className="sm:col-span-2 text-[11px] text-slate-500">
                  Leave empty to mark completed and clear from the Pending Follow-Ups queue.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sfu-date"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Follow-Up Date <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="sfu-date"
                    type="date"
                    required
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sfu-time"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Follow-Up Time <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="sfu-time"
                      type="time"
                      required
                      value={followUpTime}
                      onChange={(e) => setFollowUpTime(e.target.value)}
                      className="w-full h-10 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="sfu-remarks"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    Follow-Up Remarks <span className="text-rose-500">*</span>
                  </span>
                </label>
                <input
                  id="sfu-remarks"
                  type="text"
                  required
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Short outcome summary (e.g., Requested package callback on Friday)"
                  className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="sfu-notes"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                  <span>Conversation Notes</span>
                </label>
                <textarea
                  id="sfu-notes"
                  rows={3}
                  value={conversationNotes}
                  onChange={(e) => setConversationNotes(e.target.value)}
                  placeholder="Detailed call notes, patient questions, budget concerns, or preferences..."
                  className="w-full p-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sfu-next-date"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Next Follow-Up Date
                  </label>
                  <input
                    id="sfu-next-date"
                    type="date"
                    value={nextFollowUpDate}
                    onChange={(e) => setNextFollowUpDate(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sfu-next-time"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Next Follow-Up Time
                  </label>
                  <input
                    id="sfu-next-time"
                    type="time"
                    value={nextFollowUpTime}
                    onChange={(e) => setNextFollowUpTime(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
                <p className="sm:col-span-2 text-[11px] text-slate-500">
                  Enter a date &amp; time to keep this lead scheduled in Follow-Ups until completed, or
                  leave blank if no further follow-up is needed.
                </p>
              </div>
            </div>
          )}

          {/* Follow-Up History Timeline */}
          {history.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <History className="w-3.5 h-3.5 text-slate-400" />
                <span>Previous Follow-Up History ({history.length})</span>
              </div>
              <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800 tabular-nums">
                        {item.followUpDate} · {formatTimeForDisplay(item.followUpTime)}
                      </span>
                      <span
                        className={`font-semibold ${
                          item.status === 'completed' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {item.status === 'completed' ? 'Completed' : 'Scheduled'}
                      </span>
                    </div>
                    <p className="text-slate-700 font-medium">{item.remarks}</p>
                    {item.conversationNotes && (
                      <p className="text-slate-500 leading-relaxed">{item.conversationNotes}</p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-400 pt-0.5">
                      <span>Logged by {item.createdBy}</span>
                      {item.nextFollowUpDate && (
                        <span className="text-blue-700 font-medium tabular-nums">
                          Next: {item.nextFollowUpDate}
                          {item.nextFollowUpTime
                            ? ` · ${formatFollowUpTimeDisplay(item.nextFollowUpTime)}`
                            : ''}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          </div>

          {/* Footer Actions */}
          <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="sales-followup-submit-btn"
              className={`h-9 px-4 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 shadow-xs ${
                mode === 'complete'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {submitting
                ? 'Saving...'
                : mode === 'add'
                  ? 'Save Follow-Up'
                  : mode === 'edit'
                    ? 'Update Follow-Up'
                    : nextFollowUpDate.trim()
                      ? 'Complete & Schedule Next'
                      : 'Mark Completed'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
