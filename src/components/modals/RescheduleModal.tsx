import React, { useState, useEffect, useRef } from 'react';
import { CalendarClock, X } from 'lucide-react';
import type { Appointment, Hospital, RoleMode } from '../../types/hms';
import { TIME_SLOTS } from '../../types/hms';
import { validateRescheduleForm } from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';
import { apiFetch } from '../../utils/api';

interface RescheduleModalProps {
  open: boolean;
  appointment: Appointment | null;
  existingAppointments: Appointment[];
  role: RoleMode;
  selectedHospital: Hospital | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const RescheduleModal: React.FC<RescheduleModalProps> = ({
  open,
  appointment,
  existingAppointments,
  role,
  selectedHospital,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [appointmentDate, setAppointmentDate] = useState('');
  const [appointmentTime, setAppointmentTime] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const initializedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open || !appointment) {
      initializedKeyRef.current = '';
      setAppointmentDate('');
      setAppointmentTime('');
      setReason('');
      setErrors({});
      setSubmitting(false);
      return;
    }

    if (initializedKeyRef.current === appointment.id) {
      return;
    }
    initializedKeyRef.current = appointment.id;
    setAppointmentDate(appointment.appointmentDate || '');
    setAppointmentTime(appointment.appointmentTime || TIME_SLOTS[0]);
    setReason('');
    setErrors({});
    setSubmitting(false);
  }, [open, appointment]);

  if (!open || !appointment) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validationErrors = validateRescheduleForm(
      appointment,
      appointmentDate,
      appointmentTime,
      existingAppointments
    );
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    try {
      const updatedBy =
        role === 'admin'
          ? 'System Admin'
          : `${selectedHospital?.name || 'Hospital'} Staff`;

      const res = await apiFetch(`/api/appointments/${appointment.id}/reschedule`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appointmentDate,
          appointmentTime,
          reason: reason.trim(),
          updatedBy,
        }),
      });

      if (!res.ok) {
        let errMessage = 'Unable to reschedule appointment.';
        try {
          const data = await res.json();
          if (data?.error) errMessage = data.error;
        } catch {
          // ignore parse error
        }
        throw new Error(errMessage);
      }

      onNotify(
        'success',
        'Appointment Rescheduled',
        `${appointment.patientName} moved to ${appointmentDate} at ${appointmentTime}.`
      );
      await onSuccess();
      onClose();
    } catch (err) {
      onNotify(
        'error',
        'Reschedule Failed',
        err instanceof Error ? err.message : 'Unable to reschedule appointment.'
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
      aria-labelledby="reschedule-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="reschedule-modal-title" className="font-display text-base font-bold text-slate-900">
                Reschedule Appointment
              </h2>
              <p className="text-xs text-slate-500 truncate tabular-nums">
                {appointment.patientName} · {appointment.patientId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reschedule modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col" noValidate>
          <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
              <div>
                <span className="font-semibold text-slate-800">Current Schedule:</span>{' '}
                <span className="tabular-nums font-medium text-slate-900">
                  {appointment.appointmentDate} at {appointment.appointmentTime}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-800">Doctor:</span>{' '}
                {appointment.doctorName} · {appointment.department}
              </div>
            </div>

            <div>
              <label
                htmlFor="reschedule-date"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                New Appointment Date <span className="text-rose-600">*</span>
              </label>
              <input
                id="reschedule-date"
                type="date"
                value={appointmentDate}
                onChange={(e) => {
                  setAppointmentDate(e.target.value);
                  setErrors((prev) => ({ ...prev, appointmentDate: '', appointmentTime: '' }));
                }}
                className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                  errors.appointmentDate ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {errors.appointmentDate && (
                <p className="text-xs text-rose-600 mt-1">{errors.appointmentDate}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Available Time Slot <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select rescheduled time slot"
                value={appointmentTime}
                error={Boolean(errors.appointmentTime)}
                onChange={(val) => {
                  setAppointmentTime(val);
                  setErrors((prev) => ({ ...prev, appointmentTime: '' }));
                }}
                options={TIME_SLOTS.map((slot) => ({ value: slot, label: slot }))}
              />
              {errors.appointmentTime && (
                <p className="text-xs text-rose-600 mt-1">{errors.appointmentTime}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="reschedule-reason"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Reschedule Note / Patient Request Reason
              </label>
              <textarea
                id="reschedule-reason"
                rows={2}
                placeholder="e.g. Patient requested afternoon slot on next date..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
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
              className="h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap transition-colors shadow-xs"
            >
              {submitting ? 'Saving...' : 'Save Reschedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
