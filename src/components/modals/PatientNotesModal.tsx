import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { StickyNote, X, Loader2, AlertTriangle, Send, Clock, User } from 'lucide-react';
import { PatientNote, PatientNoteTarget, PatientNoteType, UserRole } from '../../types/hms';
import {
  formatIstDateAndTimeParts,
  formatPatientNoteRoleLabel,
  getDefaultNoteTypeForRole,
  parsePatientNoteTypeAndContent,
  sortPatientNotesNewestFirst,
} from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';

const SELECTABLE_NOTE_TYPES: PatientNoteType[] = [
  'Sales Note',
  'Front Desk Note',
  'Hospital Admin Note',
  'Admin Note',
  'Clinical Note',
  'Consultation Remark',
  'Follow-Up Note',
  'Surgery & Package Remark',
];

interface PatientNotesModalProps {
  isOpen: boolean;
  target: PatientNoteTarget | null;
  currentUserRole?: UserRole | string;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onNoteSaved?: (note: PatientNote) => void;
}

export const PatientNotesModal: React.FC<PatientNotesModalProps> = ({
  isOpen,
  target,
  currentUserRole,
  onClose,
  onNotify,
  onNoteSaved,
}) => {
  const defaultNoteType = getDefaultNoteTypeForRole(currentUserRole);
  const [notes, setNotes] = useState<PatientNote[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [newNote, setNewNote] = useState('');
  const [noteType, setNoteType] = useState<PatientNoteType>(defaultNoteType);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const patientIdentifierDisplay = React.useMemo(() => {
    if (!target) return '—';
    const pid = String(target.patientId || '').trim();
    const cno = String(target.caseNumber || '').trim();
    if (cno && pid && cno.toLowerCase() !== pid.toLowerCase()) {
      return `${pid} · Case ${cno}`;
    }
    return pid || cno || '—';
  }, [target]);

  const loadNotes = async (t: PatientNoteTarget) => {
    setLoading(true);
    setFetchError(null);
    try {
      const params = new URLSearchParams();
      if (t.patientId) params.set('patientId', t.patientId);
      if (t.caseNumber) params.set('caseNumber', t.caseNumber);
      if (t.patientRecordId) params.set('patientRecordId', t.patientRecordId);
      if (t.patientMobile) params.set('patientMobile', t.patientMobile);
      if (t.appointmentId) params.set('appointmentId', t.appointmentId);

      const res = await apiFetch(`/api/patient-notes?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as {
        notes?: PatientNote[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to load patient notes history.');
      }
      setNotes(sortPatientNotesNewestFirst(Array.isArray(data?.notes) ? data.notes : []));
    } catch (err: any) {
      setFetchError(err?.message || 'Unable to load patient notes history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !target) return;
    setNewNote('');
    setNoteType(getDefaultNoteTypeForRole(currentUserRole));
    setFormError(null);
    setFetchError(null);
    setNotes([]);
    void loadNotes(target);
  }, [
    isOpen,
    currentUserRole,
    target?.patientId,
    target?.caseNumber,
    target?.patientRecordId,
    target?.patientMobile,
    target?.appointmentId,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen || !target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNote.trim();
    if (!trimmed) {
      setFormError('Please enter a note before saving.');
      textareaRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const res = await apiFetch('/api/patient-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: target.patientId,
          caseNumber: target.caseNumber || '',
          patientRecordId: target.patientRecordId || '',
          appointmentId: target.appointmentId || '',
          patientName: target.patientName,
          patientMobile: target.patientMobile || '',
          hospitalId: target.hospitalId || '',
          note: trimmed,
          noteType,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        note?: PatientNote;
        notes?: PatientNote[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data?.error || 'Could not save patient note.');
      }

      if (Array.isArray(data?.notes)) {
        setNotes(sortPatientNotesNewestFirst(data.notes));
      } else if (data?.note) {
        const savedNote = data.note;
        setNotes((prev) => sortPatientNotesNewestFirst<PatientNote>([savedNote, ...prev]));
      }
      setNewNote('');
      onNotify('success', `Note saved for ${target.patientName}.`);
      if (data?.note && onNoteSaved) {
        onNoteSaved(data.note);
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not save patient note.';
      setFormError(msg);
      onNotify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="patient-notes-modal-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0">
              <StickyNote className="w-4 h-4" />
            </div>
            <div>
              <h3
                id="patient-notes-modal-title"
                className="text-base font-semibold text-slate-900 leading-tight"
              >
                Patient Notes
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Centralized clinical & follow-up notes across all staff teams
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close patient notes popup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Read-only Patient Identity Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Patient Name
              </p>
              <p
                className="text-sm font-semibold text-slate-900 mt-0.5 break-words"
                data-testid="patient-notes-patient-name"
              >
                {target.patientName || '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Patient ID / Case Number
              </p>
              <p
                className="text-sm font-medium text-slate-800 mt-0.5 tabular-nums break-words"
                data-testid="patient-notes-patient-id"
              >
                {patientIdentifierDisplay}
              </p>
            </div>
          </div>

          {/* Add New Note Form */}
          <form onSubmit={handleSubmit} className="space-y-3" autoComplete="off">
            <div>
              <label
                htmlFor="patient-note-type-select"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Note Type
              </label>
              <select
                id="patient-note-type-select"
                value={noteType}
                onChange={(e) => setNoteType(e.target.value as PatientNoteType)}
                data-testid="patient-notes-type-select"
                className="w-full sm:w-64 h-9 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 cursor-pointer"
              >
                {SELECTABLE_NOTE_TYPES.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="patient-new-note-input"
                  className="block text-sm font-medium text-slate-800"
                >
                  New Note <span className="text-red-500">*</span>
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {newNote.length} / 5000
                </span>
              </div>
              <textarea
                id="patient-new-note-input"
                ref={textareaRef}
                value={newNote}
                onChange={(e) => {
                  setNewNote(e.target.value);
                  if (formError) setFormError(null);
                }}
                rows={3}
                maxLength={5000}
                required
                placeholder="Enter call summary, consultation outcome, next steps, or patient request..."
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 resize-y min-h-[84px]"
                data-testid="patient-notes-textarea"
              />
              {formError && (
                <p className="mt-1.5 text-xs font-medium text-red-600" role="alert">
                  {formError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-50"
                data-testid="patient-notes-save-btn"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Save Note
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Previous Notes Timeline */}
          <div className="pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold text-slate-900">
                Patient Notes History {!loading && notes.length > 0 ? `(${notes.length})` : ''}
              </h4>
              <span className="text-xs text-slate-500">Latest first</span>
            </div>

            {loading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                Loading patient notes history...
              </div>
            ) : fetchError ? (
              <div className="rounded-lg border border-red-200 bg-red-50/70 px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-red-700">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{fetchError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadNotes(target)}
                  className="text-xs font-medium text-red-700 underline hover:text-red-800 shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : notes.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-7 text-center">
                <p className="text-sm font-medium text-slate-600">No notes saved yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Add the first note above to start a permanent timeline for this patient.
                </p>
              </div>
            ) : (
              <ul
                className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white"
                data-testid="patient-notes-history-list"
              >
                {notes.map((item) => {
                  const parsed = parsePatientNoteTypeAndContent(
                    item.note,
                    item.createdByRole,
                    item.noteType
                  );
                  const ist = formatIstDateAndTimeParts(item.createdAt);
                  return (
                    <li key={item.id} className="p-4 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold">
                            {parsed.noteType}
                          </span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            {item.createdByName || 'Staff'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-blue-700">
                            {formatPatientNoteRoleLabel(item.createdByRole)}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          {ist.date} · {ist.time}
                        </span>
                      </div>
                      <p className="text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                        {parsed.content}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
