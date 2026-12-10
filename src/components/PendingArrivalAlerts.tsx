import React from 'react';
import { AlertTriangle, CalendarClock, Clock, StickyNote, UserCheck, UserX } from 'lucide-react';
import type { Appointment } from '../types/hms';
import type { PendingArrivalAlertItem } from '../utils/hmsLogic';
import { resolveRecordSource } from '../utils/hmsLogic';
import { ConfirmationBadge } from './ConfirmationBadge';
import { ActionMenu } from './ActionMenu';

interface PendingArrivalAlertsProps {
  alerts: PendingArrivalAlertItem[];
  onMarkArrived: (apt: Appointment) => void;
  onMarkNotArrived: (apt: Appointment) => void;
  onReschedule: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
}

export const PendingArrivalAlerts: React.FC<PendingArrivalAlertsProps> = ({
  alerts,
  onMarkArrived,
  onMarkNotArrived,
  onReschedule,
  onAddPatientNote,
}) => {
  if (alerts.length === 0) return null;

  return (
    <section
      aria-labelledby="pending-arrival-alerts-heading"
      data-testid="pending-arrival-alerts"
      className="bg-white border border-amber-300/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 bg-amber-50/80 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="pending-arrival-alerts-heading"
                className="font-display text-[15px] font-bold text-amber-950"
              >
                Pending Arrival Alerts
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold tabular-nums">
                {alerts.length} Overdue
              </span>
            </div>
            <p className="text-xs text-amber-900/80 mt-0.5">
              Scheduled appointment time has passed and the patient has not yet been marked as Arrived.
            </p>
          </div>
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="hms-table w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="py-3 px-5 whitespace-nowrap">Patient Name</th>
              <th className="py-3 px-4 whitespace-nowrap">Appointment Time</th>
              <th className="py-3 px-4 whitespace-nowrap">Doctor Name</th>
              <th className="py-3 px-4 whitespace-nowrap">Source</th>
              <th className="py-3 px-4 whitespace-nowrap">Confirmation Status</th>
              <th className="py-3 px-4 whitespace-nowrap">Time Elapsed</th>
              <th className="py-3 px-5 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody className="text-[13px]">
            {alerts.map(({ appointment, confirmationStatus, elapsedLabel }) => (
              <tr key={appointment.id} className="hover:bg-amber-50/35 transition-colors">
                <td className="py-3.5 px-5 align-middle">
                  <div className="font-semibold text-slate-900">{appointment.patientName}</div>
                  <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                    {appointment.patientId} · {appointment.patientMobile}
                  </div>
                </td>
                <td className="py-3.5 px-4 align-middle tabular-nums whitespace-nowrap">
                  <div className="font-semibold text-slate-900">{appointment.appointmentTime}</div>
                  <div className="text-[11px] text-slate-500">{appointment.appointmentDate}</div>
                </td>
                <td className="py-3.5 px-4 align-middle">
                  <div className="font-medium text-slate-900">{appointment.doctorName}</div>
                  <div className="text-xs text-slate-500">{appointment.department}</div>
                </td>
                <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs font-medium text-slate-700">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                    {resolveRecordSource(appointment)}
                  </span>
                </td>
                <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                  <ConfirmationBadge status={confirmationStatus} />
                </td>
                <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold tabular-nums">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{elapsedLabel}</span>
                  </span>
                </td>
                <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => onMarkArrived(appointment)}
                      className="h-8 inline-flex items-center gap-1 px-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Mark as Arrived</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onMarkNotArrived(appointment)}
                      className="h-8 inline-flex items-center gap-1 px-2.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>Mark as Not Arrived</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onReschedule(appointment)}
                      className="h-8 inline-flex items-center gap-1 px-2.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Reschedule</span>
                    </button>
                    {onAddPatientNote && (
                      <ActionMenu
                        ariaLabel={`More actions for ${appointment.patientName}`}
                        items={[
                          {
                            label: 'Add Note',
                            icon: StickyNote,
                            onClick: () => onAddPatientNote(appointment),
                          },
                          {
                            label: 'Reschedule',
                            icon: CalendarClock,
                            onClick: () => onReschedule(appointment),
                          },
                        ]}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden divide-y divide-slate-100">
        {alerts.map(({ appointment, confirmationStatus, elapsedLabel }) => (
          <div key={appointment.id} className="p-4 space-y-2.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-sm text-slate-900">{appointment.patientName}</div>
                <div className="text-slate-500 mt-0.5">
                  {appointment.doctorName} · {appointment.appointmentTime}
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 font-semibold tabular-nums shrink-0">
                <Clock className="w-3 h-3" />
                <span>{elapsedLabel}</span>
              </span>
            </div>

            <div>
              <ConfirmationBadge status={confirmationStatus} />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => onMarkArrived(appointment)}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1 px-3 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Mark as Arrived</span>
              </button>
              <button
                type="button"
                onClick={() => onMarkNotArrived(appointment)}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1 px-3 font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg cursor-pointer"
              >
                <UserX className="w-3.5 h-3.5" />
                <span>Mark as Not Arrived</span>
              </button>
              <button
                type="button"
                onClick={() => onReschedule(appointment)}
                className="w-full h-9 inline-flex items-center justify-center gap-1 px-3 font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Reschedule</span>
              </button>
              {onAddPatientNote && (
                <button
                  type="button"
                  onClick={() => onAddPatientNote(appointment)}
                  className="w-full h-9 inline-flex items-center justify-center gap-1 px-3 font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <StickyNote className="w-3.5 h-3.5 text-blue-600" />
                  <span>Add Note</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
