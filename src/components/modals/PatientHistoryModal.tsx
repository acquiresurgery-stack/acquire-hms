import React from 'react';
import { X, Printer, RotateCcw } from 'lucide-react';
import type { Appointment, Hospital, Patient } from '../../types/hms';
import {
  formatCurrency,
  getConfirmationStatus,
  getLeadStatus,
  getPatientAppointments,
} from '../../utils/hmsLogic';
import { StatusBadge } from '../StatusBadge';
import { ConfirmationBadge } from '../ConfirmationBadge';

interface PatientHistoryModalProps {
  open: boolean;
  patient: Patient | null;
  appointments: Appointment[];
  overrideAppointments?: Appointment[] | null;
  loading?: boolean;
  hospitals: Hospital[];
  onClose: () => void;
  onScheduleRevisit?: (patient: Patient) => void;
}

export const PatientHistoryModal: React.FC<PatientHistoryModalProps> = ({
  open,
  patient,
  appointments,
  overrideAppointments = null,
  loading = false,
  hospitals,
  onClose,
  onScheduleRevisit,
}) => {
  if (!open) return null;

  const patientApts =
    overrideAppointments !== null
      ? overrideAppointments
      : getPatientAppointments(patient, appointments);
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
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2 id="history-modal-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
              Patient Clinical Journey
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Complete profile, appointments, treatments, and status history.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {patient && onScheduleRevisit && (
              <button
                type="button"
                onClick={() => onScheduleRevisit(patient)}
                className="no-print h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Schedule Revisit</span>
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

        <div className="overflow-y-auto p-5 sm:p-6 space-y-5">
          {!patient ? (
            <p className="text-sm text-slate-500 text-center py-8">
              No patient profile record linked to this selection.
            </p>
          ) : (
            <>
              {/* Personal Info Summary */}
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{patient.name}</h3>
                    <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                      <span className="font-mono font-medium text-teal-800">{patient.patientId}</span>
                      {' · '}
                      {patient.age != null ? `${patient.age} yrs` : 'Age —'} /{' '}
                      {patient.gender || 'Gender —'}
                      {' · '}
                      Blood Group: {patient.bloodGroup || 'N/A'}
                    </p>
                  </div>
                  <span className="text-xs font-medium text-slate-700 tabular-nums">
                    {patient.mobile}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-xs text-slate-600">
                  <div>
                    <span className="font-medium text-slate-800">Condition:</span>{' '}
                    {patient.condition || 'Not recorded'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Occupation:</span>{' '}
                    {patient.occupation || 'Not recorded'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Assigned Doctor:</span>{' '}
                    {patient.assignedDoctor || 'Not assigned'}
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
                    <span className="font-medium text-slate-800">How Did You Hear About Us?:</span>{' '}
                    {patient.howDidYouHearAboutUs || 'Not recorded'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Source Name / Details:</span>{' '}
                    {patient.sourceDetails || 'Not provided'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Address:</span>{' '}
                    {patient.address || 'Not provided'}
                  </div>
                  <div>
                    <span className="font-medium text-slate-800">Email:</span>{' '}
                    {patient.email || 'Not provided'}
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
                        · Closed {new Date(patient.leadClosedAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  {patient.packageAmount != null && (
                    <div>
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
                      Registered on {new Date(patient.registeredAt).toLocaleString()}
                      {patient.registeredBy ? ` · by ${patient.registeredBy}` : ''}
                    </div>
                  )}
                </div>
              </div>

              {/* Appointments & Status Journey */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Visits & Treatment History ({patientApts.length})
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
                          className="p-4 rounded-lg border border-slate-200 bg-white space-y-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-semibold text-sm text-slate-900">
                                {apt.department}
                              </span>
                              <span className="text-slate-500">
                                {' · '}
                                {apt.doctorName}
                                {hosp ? ` · ${hosp.name}` : ''}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge status={apt.status} />
                              <ConfirmationBadge status={getConfirmationStatus(apt)} />
                            </div>
                          </div>

                          <div className="text-slate-600 tabular-nums">
                            Scheduled: <strong className="text-slate-800">{apt.appointmentDate}</strong> at{' '}
                            <strong className="text-slate-800">{apt.appointmentTime}</strong>
                            {' · '}Source: {apt.bookingSource}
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
                                {' · '}Old Patient Revisit
                              </span>
                            )}
                            {apt.rescheduledFrom && (
                              <span className="text-indigo-700 font-medium">
                                {' · '}Rescheduled from {apt.rescheduledFrom.date} {apt.rescheduledFrom.time}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-slate-600">
                            <div>
                              <span className="font-medium text-slate-800">Condition / Complaint:</span>{' '}
                              {apt.chiefComplaint || 'None'}
                            </div>
                            <div>
                              <span className="font-medium text-slate-800">Clinical Remarks:</span>{' '}
                              {apt.remarks || 'None'}
                            </div>
                            {apt.sourceDetails && (
                              <div>
                                <span className="font-medium text-slate-800">
                                  Source Name / Details:
                                </span>{' '}
                                {apt.sourceDetails}
                              </div>
                            )}
                            {apt.occupation && (
                              <div>
                                <span className="font-medium text-slate-800">Occupation:</span>{' '}
                                {apt.occupation}
                              </div>
                            )}
                            {apt.hasInsurance && (
                              <div>
                                <span className="font-medium text-slate-800">Insurance:</span>{' '}
                                {apt.hasInsurance === 'Yes'
                                  ? `Yes · ${apt.insuranceCompany || 'Insured'}`
                                  : 'No'}
                              </div>
                            )}
                            {apt.confirmedBy && (
                              <div>
                                <span className="font-medium text-slate-800">Confirmation Log:</span>{' '}
                                {apt.confirmedBy}
                                {apt.confirmationTimestamp
                                  ? ` · ${new Date(apt.confirmationTimestamp).toLocaleString()}`
                                  : ''}
                              </div>
                            )}
                            {apt.confirmationNotes && (
                              <div>
                                <span className="font-medium text-slate-800">Confirmation Note:</span>{' '}
                                {apt.confirmationNotes}
                              </div>
                            )}
                            {apt.notArrivedReason && (
                              <div className="sm:col-span-2 text-rose-700">
                                <span className="font-semibold">Not Arrived Note:</span>{' '}
                                {apt.notArrivedReason}
                                {apt.notArrivedUpdatedBy
                                  ? ` (${apt.notArrivedUpdatedBy}${
                                      apt.notArrivedAt
                                        ? ` · ${new Date(apt.notArrivedAt).toLocaleString()}`
                                        : ''
                                    })`
                                  : ''}
                              </div>
                            )}
                            {apt.followUpDate && (
                              <div>
                                <span className="font-medium text-slate-800">Follow-up Date:</span>{' '}
                                <span className="tabular-nums">{apt.followUpDate}</span>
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
                              <div>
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
                                        ? ` · ${new Date(apt.surgeryCancelledAt).toLocaleString()}`
                                        : ''
                                    })`
                                  : ''}
                              </div>
                            )}
                          </div>

                          {apt.statusHistory && apt.statusHistory.length > 0 && (
                            <div className="pt-2 border-t border-slate-100">
                              <div className="text-[11px] font-semibold text-slate-500 mb-1.5">
                                Status Transitions
                              </div>
                              <div className="space-y-1">
                                {apt.statusHistory.map((h, i) => (
                                  <div
                                    key={i}
                                    className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-slate-600"
                                  >
                                    <span>
                                      <strong className="text-slate-800">{h.status}</strong>
                                      {h.confirmationStatus ? ` [${h.confirmationStatus}]` : ''}
                                      {h.leadStatus === 'Closed' ? ' [Lead Closed]' : ''}
                                      {h.packageAmount != null
                                        ? ` (${formatCurrency(h.packageAmount)})`
                                        : ''}
                                      {h.cancellationReason ? ` [${h.cancellationReason}]` : ''} —{' '}
                                      {h.remarks}{' '}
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
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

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
