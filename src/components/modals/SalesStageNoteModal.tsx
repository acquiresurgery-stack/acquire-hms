import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CalendarClock, History, MessageSquarePlus, X } from 'lucide-react';
import type { Appointment, FollowUpRecord } from '../../types/hms';
import {
  getActualAppointmentStatus,
  getEffectiveStageNextFollowUpDate,
  getLastFollowUpInfo,
  getLocalIsoDate,
} from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';
import { StatusBadge } from '../StatusBadge';

interface SalesStageNoteModalProps {
  open: boolean;
  appointment: Appointment | null;
  followUpRecord?: FollowUpRecord | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error', title: string, message?: string) => void;
}

export const SalesStageNoteModal: React.FC<SalesStageNoteModalProps> = ({
  open,
  appointment,
  followUpRecord = null,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [nextFollowUpDate, setNextFollowUpDate] = useState('');
  const [newNote, setNewNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const initializedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open || !appointment) {
      initializedKeyRef.current = '';
      setNextFollowUpDate('');
      setNewNote('');
      setError('');
      setSubmitting(false);
      return;
    }

    const initKey = `${appointment.id}`;
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;

    setNextFollowUpDate(getEffectiveStageNextFollowUpDate(appointment));
    setNewNote('');
    setError('');
    setSubmitting(false);
  }, [open, appointment]);

  if (!open || !appointment) return null;

  const todayDate = getLocalIsoDate();
  const actualStage = getActualAppointmentStatus(appointment);
  const lastInfo = getLastFollowUpInfo(appointment, followUpRecord, todayDate);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const cleanNote = newNote.trim();
    if (!cleanNote) {
      setError('New Follow-up Note is required.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/sales/stage-followups/${encodeURIComponent(appointment.id)}/note`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            note: cleanNote,
            nextFollowUpDate: nextFollowUpDate.trim(),
          }),
        }
      );

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body?.error || 'Could not save follow-up note. Please try again.');
        return;
      }

      await onSuccess();
      onNotify(
        'success',
        'Follow-up Note Saved',
        nextFollowUpDate.trim()
          ? `${appointment.patientName} updated. Next follow-up set for ${nextFollowUpDate.trim()}.`
          : `Follow-up note saved for ${appointment.patientName}.`
      );
      onClose();
    } catch {
      setError('Network error while saving follow-up note. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stage-note-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <MessageSquarePlus className="w-5 h-5 text-blue-600 shrink-0" />
              <h2
                id="stage-note-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900"
              >
                Add Follow-up Note
              </h2>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Current Stage:</span>
              <StatusBadge status={actualStage} />
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close Add Follow-up Note modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col" noValidate>
          <div className="overflow-y-auto flex-1 p-5 sm:p-6 space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Patient Name (Read-Only) */}
            <div>
              <label
                htmlFor="stage-note-patient-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Patient Name
              </label>
              <input
                id="stage-note-patient-name"
                type="text"
                readOnly
                value={appointment.patientName}
                className="w-full h-10 px-3 text-sm font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none cursor-default"
              />
            </div>

            {/* Last Follow-up Date & Auto-Calculated Days Since Last Follow-up */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="stage-note-last-date"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Last Follow-up Date
                </label>
                <input
                  id="stage-note-last-date"
                  type="text"
                  readOnly
                  value={lastInfo.date || 'Not recorded yet'}
                  className="w-full h-10 px-3 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg tabular-nums focus:outline-none cursor-default"
                />
              </div>

              <div>
                <label
                  htmlFor="stage-note-days-since"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Days Since Last Follow-up
                </label>
                <input
                  id="stage-note-days-since"
                  type="text"
                  readOnly
                  data-testid="days-since-last-followup"
                  value={lastInfo.daysSinceLabel}
                  className="w-full h-10 px-3 text-sm font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg tabular-nums focus:outline-none cursor-default"
                />
              </div>
            </div>

            {/* Previous Follow-up Note */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Previous Follow-up Note
              </label>
              <div
                data-testid="previous-followup-note"
                className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed min-h-[52px]"
              >
                {lastInfo.note || (
                  <span className="text-slate-400">No previous follow-up note recorded.</span>
                )}
              </div>
            </div>

            {/* Next Follow-up Date */}
            <div>
              <label
                htmlFor="stage-note-next-date"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1"
              >
                <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                <span>Next Follow-up Date</span>
              </label>
              <input
                id="stage-note-next-date"
                type="date"
                value={nextFollowUpDate}
                onChange={(e) => {
                  setNextFollowUpDate(e.target.value);
                  setError('');
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
              />
            </div>

            {/* New Follow-up Note (Required) */}
            <div>
              <label
                htmlFor="stage-note-new-note"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                New Follow-up Note <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="stage-note-new-note"
                rows={3}
                required
                value={newNote}
                onChange={(e) => {
                  setNewNote(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter latest conversation summary, patient feedback, or next step..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {/* Previous Note History */}
            {lastInfo.history.length > 1 && (
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <History className="w-3.5 h-3.5 text-slate-400" />
                  <span>Note History ({lastInfo.history.length})</span>
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                  {lastInfo.history.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                        <span className="font-medium text-slate-700">
                          {item.date || '—'}
                          {item.time ? ` · ${item.time}` : ''}
                        </span>
                        <span>{item.createdBy}</span>
                      </div>
                      <p className="text-slate-700">{item.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="save-stage-followup-btn"
              className="h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 shadow-xs"
            >
              {submitting ? 'Saving...' : 'Save Follow-up'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
