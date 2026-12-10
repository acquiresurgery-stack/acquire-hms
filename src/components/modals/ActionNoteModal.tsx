import React, { useState, useEffect, useRef } from 'react';
import { AlertTriangle, PhoneOff, UserX, X } from 'lucide-react';
import type { Appointment, Hospital, RoleMode } from '../../types/hms';
import { validateActionNote } from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';

export type ActionNoteMode = 'not-confirmed' | 'not-arrived' | 'rnr';

interface ActionNoteModalProps {
  open: boolean;
  mode: ActionNoteMode;
  appointment: Appointment | null;
  role: RoleMode;
  selectedHospital: Hospital | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const ActionNoteModal: React.FC<ActionNoteModalProps> = ({
  open,
  mode,
  appointment,
  role,
  selectedHospital,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const initializedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open || !appointment) {
      initializedKeyRef.current = '';
      setNote('');
      setError('');
      setSubmitting(false);
      return;
    }

    const initKey = `${appointment.id}::${mode}`;
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;
    setNote('');
    setError('');
    setSubmitting(false);
  }, [open, appointment, mode]);

  if (!open || !appointment) return null;

  const isNotArrived = mode === 'not-arrived';
  const isRnr = mode === 'rnr';
  const title = isNotArrived
    ? 'Mark Appointment as Not Arrived'
    : isRnr
    ? 'Mark as Ring No Response (RNR)'
    : 'Mark Confirmation Unsuccessful';
  const subtitle = isNotArrived
    ? 'Record a required explanation for why the patient did not arrive.'
    : isRnr
    ? 'Record a note explaining the RNR attempt for follow-up.'
    : 'Record a note explaining why confirmation was pending or unsuccessful.';
  const label = isNotArrived
    ? 'Not Arrived Reason / Notes'
    : isRnr
    ? 'RNR Attempt Note / Details'
    : 'Confirmation Follow-Up Note';
  const placeholder = isNotArrived
    ? 'e.g. Called twice, no response; patient missed scheduled slot.'
    : isRnr
    ? 'e.g. Called at 10:15 AM, ringing with no response. Will retry call attempt later.'
    : 'e.g. Phone unanswered at 08:45 AM; retry follow-up call later.';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const emptyMsg = isNotArrived
      ? 'A note explaining why the patient did not arrive is required.'
      : isRnr
      ? 'Please enter a note explaining the RNR attempt.'
      : 'Please enter a note explaining the confirmation outcome.';
    const validationErr = validateActionNote(note, emptyMsg);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmitting(true);
    try {
      const updatedBy =
        role === 'admin'
          ? 'System Admin'
          : `${selectedHospital?.name || 'Hospital'} Staff`;

      const endpoint = isNotArrived
        ? `/api/appointments/${appointment.id}/arrival`
        : `/api/appointments/${appointment.id}/confirmation`;

      const payload = isNotArrived
        ? {
            status: 'Not Arrived',
            remarks: note.trim(),
            updatedBy,
          }
        : isRnr
        ? {
            confirmationStatus: 'RNR',
            confirmationNotes: note.trim(),
            updatedBy,
          }
        : {
            confirmationStatus: 'Not Confirmed',
            confirmationNotes: note.trim(),
            updatedBy,
          };

      const res = await apiFetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        let errMessage = 'Unable to save update.';
        try {
          const data = await res.json();
          if (data?.error) errMessage = data.error;
        } catch {
          // ignore parse error
        }
        throw new Error(errMessage);
      }

      onNotify(
        isNotArrived ? 'info' : isRnr ? 'info' : 'success',
        isNotArrived ? 'Marked as Not Arrived' : isRnr ? 'Marked as RNR' : 'Confirmation Status Updated',
        isNotArrived
          ? `${appointment.patientName} marked as Not Arrived with recorded note.`
          : isRnr
          ? `${appointment.patientName} marked as RNR with recorded attempt note.`
          : `${appointment.patientName} marked as Not Confirmed.`
      );
      await onSuccess();
      onClose();
    } catch (err) {
      onNotify(
        'error',
        'Update Failed',
        err instanceof Error ? err.message : 'Could not save the note.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="action-note-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                isNotArrived
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-amber-50 border-amber-200 text-amber-700'
              }`}
            >
              {isNotArrived ? <UserX className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h2 id="action-note-modal-title" className="font-display text-base font-bold text-slate-900">
                {title}
              </h2>
              <p className="text-xs text-slate-500 truncate tabular-nums">
                {appointment.patientName} · {appointment.appointmentTime}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close note modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col" noValidate>
          <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
            <p className="text-xs text-slate-600">{subtitle}</p>

            <div>
              <label
                htmlFor="action-note-textarea"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {label} <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="action-note-textarea"
                rows={3}
                required
                placeholder={placeholder}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setError('');
                }}
                className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                  error ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {error && <p className="text-xs text-rose-600 mt-1">{error}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`h-9 px-4 text-xs font-semibold text-white rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap transition-colors shadow-xs ${
                isNotArrived
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {submitting
                ? 'Saving...'
                : isNotArrived
                ? 'Save Not Arrived'
                : 'Save Not Confirmed'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
