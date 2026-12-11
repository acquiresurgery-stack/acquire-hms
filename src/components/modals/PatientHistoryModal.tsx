import React, { useMemo, useState } from 'react';
import {
  X,
  Printer,
  RotateCcw,
  CalendarClock,
  CheckCircle2,
  StickyNote,
  Clock,
  User,
  ArrowRight,
  GitCommitHorizontal,
  Building2,
  Calendar,
} from 'lucide-react';
import type {
  Appointment,
  FollowUpRecord,
  FollowUpType,
  FollowUpWorkflowStatus,
  Hospital,
  Patient,
  PatientNote,
} from '../../types/hms';
import {
  buildUnifiedPatientNotesHistory,
  buildUnifiedStatusHistory,
  formatCurrency,
  formatFollowUpTimeDisplay,
  formatIstDateAndTimeParts,
  formatPatientNoteDateTime,
  getConfirmationStatus,
  getLeadStatus,
  getPatientAppointments,
  getPatientFollowUpHistory,
} from '../../utils/hmsLogic';
import { StatusBadge } from '../StatusBadge';
import { ConfirmationBadge } from '../ConfirmationBadge';

function getFollowUpTypeBadgeClass(type: FollowUpType): string {
  switch (type) {
    case 'Package Follow-up':
      return 'bg-violet-50 text-violet-800 border-violet-200';
    case 'Surgery Recommended Follow-up':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'General Follow-up':
    default:
      return 'bg-sky-50 text-sky-800 border-sky-200';
  }
}

function getFollowUpStatusBadgeClass(status: FollowUpWorkflowStatus): string {
  switch (status) {
    case 'Follow-up Done':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Rescheduled':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'Pending':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

function getNoteTypeBadgeClass(noteType: string): string {
  const norm = String(noteType || '').trim().toLowerCase();
  if (norm.includes('sales')) return 'bg-blue-50 text-blue-800 border-blue-200';
  if (norm.includes('front desk')) return 'bg-teal-50 text-teal-800 border-teal-200';
  if (norm.includes('hospital admin') || norm.includes('admin')) {
    return 'bg-slate-100 text-slate-800 border-slate-300';
  }
  if (norm.includes('clinical')) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (norm.includes('consultation')) return 'bg-cyan-50 text-cyan-800 border-cyan-200';
  if (norm.includes('follow-up') || norm.includes('followup')) {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (norm.includes('surgery') || norm.includes('package')) {
    return 'bg-violet-50 text-violet-800 border-violet-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

type NoteFilterCategory = 'all' | 'staff' | 'clinical' | 'followup' | 'surgery';

function matchesNoteFilter(noteType: string, filter: NoteFilterCategory): boolean {
  if (filter === 'all') return true;
  const norm = String(noteType || '').trim().toLowerCase();
  if (filter === 'staff') {
    return (
      norm.includes('sales') ||
      norm.includes('front desk') ||
      norm.includes('admin') ||
      norm.includes('staff')
    );
  }
  if (filter === 'clinical') {
    return norm.includes('clinical') || norm.includes('consultation');
  }
  if (filter === 'followup') {
    return norm.includes('follow-up') || norm.includes('followup');
  }
  if (filter === 'surgery') {
    return norm.includes('surgery') || norm.includes('package');
  }
  return true;
}

interface PatientHistoryModalProps {
  open: boolean;
  patient: Patient | null;
  appointments: Appointment[];
  overrideAppointments?: Appointment[] | null;
  followUps?: FollowUpRecord[];
  patientNotes?: PatientNote[];
  loading?: boolean;
  hospitals: Hospital[];
  onClose: () => void;
  onScheduleRevisit?: (patient: Patient) => void;
  onAddNote?: (patient: Patient) => void;
}

export const PatientHistoryModal: React.FC<PatientHistoryModalProps> = ({
  open,
  patient,
  appointments,
  overrideAppointments = null,
  followUps = [],
  patientNotes = [],
  loading = false,
  hospitals,
  onClose,
  onScheduleRevisit,
  onAddNote,
}) => {
  const [noteFilter, setNoteFilter] = useState<NoteFilterCategory>('all');

  const patientApts = useMemo(
    () =>
      overrideAppointments !== null
        ? overrideAppointments
        : getPatientAppointments(patient, appointments),
    [overrideAppointments, patient, appointments]
  );

  const patientFollowUps = useMemo(
    () => getPatientFollowUpHistory(patient, followUps),
    [patient, followUps]
  );

  const statusTimeline = useMemo(
    () => buildUnifiedStatusHistory(patientApts, hospitals),
    [patientApts, hospitals]
  );

  const completeNotes = useMemo(
    () => buildUnifiedPatientNotesHistory(patientNotes, patientApts, patientFollowUps, hospitals),
    [patientNotes, patientApts, patientFollowUps, hospitals]
  );

  const filteredNotes = useMemo(
    () => completeNotes.filter((item) => matchesNoteFilter(item.noteType, noteFilter)),
    [completeNotes, noteFilter]
  );

  if (!open) return null;

  const resolvedPatientLeadStatus =
    patient?.leadStatus ||
    (patientApts.some((a) => getLeadStatus(a) === 'Closed') ? 'Closed' : 'Open');

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2
              id="history-modal-title"
              className="font-display text-base sm:text-lg font-bold text-slate-900"
            >
              Patient History &amp; Clinical Timeline
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Permanent centralized record of visits, workflow status transitions, clinical remarks, and team notes.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {patient && onAddNote && (
              <button
                type="button"
                onClick={() => onAddNote(patient)}
                data-testid="history-modal-add-note-btn"
                className="no-print h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg whitespace-nowrap cursor-pointer transition-colors"
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Add Note</span>
              </button>
            )}
            {patient && onScheduleRevisit && (
              <button
                type="button"
                onClick={() => onScheduleRevisit(patient)}
                data-testid="history-modal-revisit-btn"
                className="no-print h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Book Revisit</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close patient history"
              className="no-print p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-6">
          {!patient ? (
            <p className="text-sm text-slate-500 text-center py-8">
              No patient profile record linked to this selection.
            </p>
          ) : (
            <>
              {/* 1. Patient Profile Summary */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{patient.name}</h3>
                    <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                      <span className="font-mono font-semibold text-teal-800">{patient.patientId}</span>
                      {' · '}
                      {patient.age != null ? `${patient.age} yrs` : 'Age —'} /{' '}
                      {patient.gender || 'Gender —'}
                      {' · '}
                      Blood Group: {patient.bloodGroup || 'N/A'}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-slate-700 tabular-nums">
                    {patient.mobile}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2.5 border-t border-slate-200 text-xs text-slate-600">
                  <div>
                    <span className="font-medium text-slate-800">Condition / Treatment:</span>{' '}
                    {patient.condition || 'Not recorded'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Assigned Doctor:</span>{' '}
                    {patient.assignedDoctor || 'Not assigned'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Occupation:</span>{' '}
                    {patient.occupation || 'Not recorded'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Insurance:</span>{' '}
                    {patient.hasInsurance === 'Yes'
                      ? `Yes · ${patient.insuranceCompany || 'Provider recorded'}`
                      : patient.hasInsurance === 'No'
                        ? 'No'
                        : 'Not recorded'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Booking Source:</span>{' '}
                    {patient.howDidYouHearAboutUs || 'Not recorded'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Lead Status:</span>{' '}
                    <span
                      className={
                        resolvedPatientLeadStatus === 'Closed'
                          ? 'font-semibold text-emerald-700'
                          : 'font-medium text-slate-700'
                      }
                    >
                      {resolvedPatientLeadStatus}
                    </span>
                    {patient.leadClosedAt && resolvedPatientLeadStatus === 'Closed' && (
                      <span className="text-slate-500 tabular-nums">
                        {' '}
                        · Closed {formatIstDateAndTimeParts(patient.leadClosedAt).date}
                      </span>
                    )}
                  </div>
                  {patient.packageAmount != null && (
                    <div className="sm:col-span-2">
                      <span className="font-medium text-slate-800">Latest Package Proposal:</span>{' '}
                      <span className="font-semibold text-violet-800 tabular-nums">
                        {formatCurrency(patient.packageAmount)}
                      </span>
                      {patient.packageRemarks ? ` — ${patient.packageRemarks}` : ''}
                    </div>
                  )}
                  {patient.cancellationReason && (
                    <div className="sm:col-span-2 text-rose-700">
                      <span className="font-semibold">Latest Surgery Cancellation Reason:</span>{' '}
                      {patient.cancellationReason}
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <span className="font-medium text-slate-800">Medical History:</span>{' '}
                    {patient.medicalHistory || 'None reported'}
                  </div>
                  {patient.registeredAt && (
                    <div className="sm:col-span-2 text-[11px] text-teal-800 pt-1 border-t border-slate-200/80 tabular-nums">
                      Registered on {formatPatientNoteDateTime(patient.registeredAt)}
                      {patient.registeredBy ? ` · by ${patient.registeredBy}` : ''}
                    </div>
                  )}
                </div>
              </div>

              {/* 2. Dedicated Status History Section (Chronological Timeline, Newest First) */}
              <div className="space-y-3" data-testid="patient-status-history-section">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <GitCommitHorizontal className="w-4 h-4 text-teal-600" />
                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Status History ({statusTimeline.length})
                    </h3>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Newest first · IST (Asia/Kolkata)
                  </span>
                </div>

                {loading && statusTimeline.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                    Loading permanent status history...
                  </p>
                ) : statusTimeline.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                    No status transitions recorded for this patient yet.
                  </p>
                ) : (
                  <ol
                    className="relative border-l-2 border-slate-200 ml-2.5 pl-5 space-y-3.5"
                    data-testid="patient-status-history-timeline"
                  >
                    {statusTimeline.map((entry, idx) => {
                      const ist = formatIstDateAndTimeParts(entry.timestamp);
                      return (
                        <li
                          key={entry.id}
                          className="relative rounded-xl border border-slate-200 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] space-y-2 text-xs"
                        >
                          <span
                            className={`absolute -left-[27px] top-4 w-3 h-3 rounded-full border-2 border-white ${
                              idx === 0 ? 'bg-teal-600 ring-2 ring-teal-100' : 'bg-slate-400'
                            }`}
                            aria-hidden="true"
                          />

                          {/* Previous Status -> New Status */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium">
                                {entry.previousStatus}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <StatusBadge status={entry.newStatus} />
                            </div>
                            <div className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-600 tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-400" />
                                {ist.date}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">|</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {ist.time}
                              </span>
                            </div>
                          </div>

                          {/* Updated By, Role, Hospital */}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <User className="w-3 h-3 text-slate-400" />
                              <span className="text-slate-500">Updated By:</span>
                              <strong className="text-slate-800">{entry.updatedBy}</strong>
                            </span>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/80 text-[10.5px] font-semibold">
                              {entry.updatedByRole}
                            </span>
                            {entry.hospitalName && (
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <Building2 className="w-3 h-3 text-slate-400" />
                                {entry.hospitalName}
                              </span>
                            )}
                          </div>

                          {/* Remarks */}
                          {entry.remarks && (
                            <div className="pt-1.5 border-t border-slate-100 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                              <span className="font-semibold text-slate-800">Remarks: </span>
                              {entry.remarks}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>

              {/* 3. Complete Notes & Clinical Notes History */}
              <div className="space-y-3" data-testid="patient-complete-notes-section">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <StickyNote className="w-4 h-4 text-amber-600" />
                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Complete Notes &amp; Clinical Notes History ({filteredNotes.length}
                      {noteFilter !== 'all' ? ` / ${completeNotes.length}` : ''})
                    </h3>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Newest first · IST (Asia/Kolkata)
                  </span>
                </div>

                {/* Compact Note Category Filter */}
                {completeNotes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 no-print" role="group" aria-label="Filter notes by type">
                    {(
                      [
                        { id: 'all', label: 'All Notes' },
                        { id: 'staff', label: 'Sales / Front Desk / Admin' },
                        { id: 'clinical', label: 'Clinical & Consultation' },
                        { id: 'followup', label: 'Follow-Up' },
                        { id: 'surgery', label: 'Surgery & Package' },
                      ] as Array<{ id: NoteFilterCategory; label: string }>
                    ).map((tab) => {
                      const active = noteFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setNoteFilter(tab.id)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {loading && completeNotes.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                    Loading notes and clinical remarks...
                  </p>
                ) : filteredNotes.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                    {completeNotes.length === 0
                      ? 'No notes, clinical remarks, or follow-up notes recorded yet.'
                      : 'No notes match the selected category filter.'}
                  </p>
                ) : (
                  <div
                    className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white overflow-hidden"
                    data-testid="patient-complete-notes-list"
                  >
                    {filteredNotes.map((noteItem) => {
                      const ist = formatIstDateAndTimeParts(noteItem.createdAt);
                      return (
                        <div key={noteItem.id} className="p-3.5 space-y-2 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getNoteTypeBadgeClass(
                                  noteItem.noteType
                                )}`}
                              >
                                {noteItem.noteType}
                              </span>
                              <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                                <User className="w-3 h-3 text-slate-400" />
                                {noteItem.addedBy}
                              </span>
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10.5px] font-medium">
                                {noteItem.role}
                              </span>
                              {noteItem.hospitalName && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                  <Building2 className="w-3 h-3 text-slate-400" />
                                  {noteItem.hospitalName}
                                </span>
                              )}
                            </div>
                            <div className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-600 tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-400" />
                                {ist.date}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">|</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {ist.time}
                              </span>
                            </div>
                          </div>
                          <p className="text-xs sm:text-[13px] text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
                            {noteItem.noteContent}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 4. Visits & Treatment History (Appointments & Revisits) */}
              <div className="space-y-3" data-testid="patient-visits-history-section">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Appointments &amp; Revisits History ({patientApts.length})
                </h3>

                {loading && patientApts.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                    Loading patient visits and treatment history...
                  </p>
                ) : patientApts.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                    No appointments recorded for this patient.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {patientApts.map((apt) => {
                      const hosp = hospitals.find((h) => h.id === apt.hospitalId);
                      return (
                        <div
                          key={apt.id}
                          className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-semibold text-sm text-slate-900">
                                {apt.chiefComplaint || apt.department || 'General Consultation'}
                              </span>
                              <span className="text-slate-500">
                                {' · '}
                                {apt.doctorName || 'Doctor TBD'}
                                {hosp ? ` · ${hosp.name}` : ''}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge status={apt.status} />
                              <ConfirmationBadge status={getConfirmationStatus(apt)} />
                            </div>
                          </div>

                          <div className="text-slate-600 tabular-nums">
                            Scheduled:{' '}
                            <strong className="text-slate-800">{apt.appointmentDate || '—'}</strong> at{' '}
                            <strong className="text-slate-800">{apt.appointmentTime || '—'}</strong>
                            {' · '}Department: {apt.department || '—'}
                            {' · '}Source: {apt.bookingSource || '—'}
                            {' · '}Lead:{' '}
                            <strong
                              className={
                                getLeadStatus(apt) === 'Closed'
                                  ? 'text-emerald-700'
                                  : 'text-slate-700'
                              }
                            >
                              {getLeadStatus(apt)}
                            </strong>
                            {(apt.isRevisit || apt.status === 'Revisit') && (
                              <span className="text-cyan-700 font-semibold">
                                {' · '}Revisit
                              </span>
                            )}
                            {apt.rescheduledFrom && (
                              <span className="text-indigo-700 font-medium">
                                {' · '}Rescheduled from {apt.rescheduledFrom.date}{' '}
                                {apt.rescheduledFrom.time}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-slate-600">
                            <div>
                              <span className="font-medium text-slate-800">Treatment / Complaint:</span>{' '}
                              {apt.chiefComplaint || 'None'}
                            </div>
                            <div>
                              <span className="font-medium text-slate-800">Booked By:</span>{' '}
                              {apt.bookedBy || 'Staff'}
                            </div>
                            {apt.remarks && (
                              <div className="sm:col-span-2">
                                <span className="font-medium text-slate-800">Clinical Remarks:</span>{' '}
                                {apt.remarks}
                              </div>
                            )}
                            {(apt.surgeryName || apt.surgeryDate) && (
                              <div>
                                <span className="font-medium text-slate-800">Surgery:</span>{' '}
                                {apt.surgeryName || 'Procedure'}{' '}
                                {apt.surgeryDate ? `(${apt.surgeryDate})` : ''}
                                {apt.surgeonName ? ` · ${apt.surgeonName}` : ''}
                              </div>
                            )}
                            {(apt.packageAmount != null || apt.surgeryBudget != null) && (
                              <div>
                                <span className="font-medium text-slate-800">Package Amount:</span>{' '}
                                <span className="font-semibold text-violet-800 tabular-nums">
                                  {formatCurrency((apt.packageAmount ?? apt.surgeryBudget)!)}
                                </span>
                              </div>
                            )}
                            {apt.packageRemarks && (
                              <div className="sm:col-span-2">
                                <span className="font-medium text-slate-800">Package Remarks:</span>{' '}
                                {apt.packageRemarks}
                              </div>
                            )}
                            {apt.finalSurgeryAmount != null && (
                              <div>
                                <span className="font-medium text-slate-800">
                                  Final Surgery Amount:
                                </span>{' '}
                                <span className="font-semibold text-emerald-700 tabular-nums">
                                  {formatCurrency(apt.finalSurgeryAmount)}
                                </span>
                              </div>
                            )}
                            {apt.cancellationReason && (
                              <div className="sm:col-span-2 text-rose-700">
                                <span className="font-semibold">Surgery Cancellation Reason:</span>{' '}
                                {apt.cancellationReason}
                                {apt.surgeryCancelledBy
                                  ? ` (${apt.surgeryCancelledBy}${
                                      apt.surgeryCancelledAt
                                        ? ` · ${formatPatientNoteDateTime(apt.surgeryCancelledAt)}`
                                        : ''
                                    })`
                                  : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 5. Follow-up Records Section */}
              <div className="space-y-3" data-testid="patient-followup-history-section">
                <div className="flex items-center gap-1.5">
                  <CalendarClock className="w-4 h-4 text-blue-600" />
                  <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Follow-Up Records ({patientFollowUps.length})
                  </h3>
                </div>

                {patientFollowUps.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                    No follow-up records logged for this patient yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {patientFollowUps.map((fu) => {
                      const fuHosp = hospitals.find((h) => h.id === fu.hospitalId);
                      const notesChronological = [...(fu.notesHistory || [])].reverse();
                      return (
                        <div
                          key={fu.id}
                          className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getFollowUpTypeBadgeClass(
                                  fu.followUpType
                                )}`}
                              >
                                {fu.followUpType}
                              </span>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getFollowUpStatusBadgeClass(
                                  fu.status
                                )}`}
                              >
                                {fu.status}
                              </span>
                            </div>
                            <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                              Scheduled: <strong className="text-slate-900">{fu.scheduledDate || '—'}</strong>
                              {fu.scheduledTime
                                ? ` · ${formatFollowUpTimeDisplay(fu.scheduledTime)}`
                                : ''}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                            <span>
                              <strong className="text-slate-800">Assigned Staff:</strong>{' '}
                              {fu.assignedStaffName || 'Unassigned'}
                            </span>
                            {fuHosp && (
                              <span>
                                <strong className="text-slate-800">Hospital:</strong> {fuHosp.name}
                              </span>
                            )}
                          </div>

                          {fu.latestNote && (
                            <div className="p-2.5 rounded-md bg-slate-50 border border-slate-200/80 text-slate-800">
                              <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 block mb-0.5">
                                Latest Follow-Up Note
                              </span>
                              {fu.latestNote}
                            </div>
                          )}

                          {fu.status === 'Follow-up Done' && (
                            <div className="p-2.5 rounded-md bg-emerald-50/70 border border-emerald-200 text-emerald-950 space-y-1">
                              <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>
                                  Follow-up Completed
                                  {fu.completedDate ? ` on ${fu.completedDate}` : ''}
                                  {fu.completedTime ? ` at ${fu.completedTime}` : ''}
                                  {fu.completedBy ? ` · by ${fu.completedBy}` : ''}
                                </span>
                              </div>
                              {fu.completedNotes && (
                                <p className="text-[11px] text-emerald-900">
                                  Completion Note: {fu.completedNotes}
                                </p>
                              )}
                            </div>
                          )}

                          {notesChronological.length > 0 && (
                            <div className="pt-2 border-t border-slate-100 space-y-1.5">
                              <div className="text-[11px] font-semibold text-slate-500">
                                Follow-Up Log ({notesChronological.length})
                              </div>
                              <div className="space-y-1.5">
                                {notesChronological.map((item) => (
                                  <div
                                    key={item.id}
                                    className="p-2 rounded-md bg-slate-50/90 border border-slate-200/70 text-[11px] space-y-0.5"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="font-semibold text-slate-800">
                                        {item.status}
                                        {item.scheduledDate ? ` · Scheduled ${item.scheduledDate}` : ''}
                                      </span>
                                      <span className="font-mono text-[10.5px] text-slate-400 tabular-nums">
                                        {formatPatientNoteDateTime(item.createdAt)}
                                      </span>
                                    </div>
                                    <p className="text-slate-700">{item.note}</p>
                                    <div className="text-[10.5px] text-slate-500">
                                      By {item.createdBy}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="no-print flex items-center justify-end px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
