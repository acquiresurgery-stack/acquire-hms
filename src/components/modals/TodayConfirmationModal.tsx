import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  MoreHorizontal,
  PhoneCall,
  X,
} from 'lucide-react';
import type { Appointment, Hospital, RoleMode } from '../../types/hms';
import {
  getConfirmationStatus,
  getLocalIsoDate,
  getPatientInitials,
  getTodayPendingConfirmations,
  resolveRecordSource,
} from '../../utils/hmsLogic';
import { StatusBadge } from '../StatusBadge';
import { ConfirmationBadge } from '../ConfirmationBadge';
import { apiFetch } from '../../utils/api';

interface TodayConfirmationModalProps {
  open: boolean;
  appointments: Appointment[];
  hospital: Hospital | null;
  role: RoleMode;
  onClose: () => void;
  onReschedule: (apt: Appointment) => void;
  onNotConfirmed: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

interface ConfirmationActionDropdownProps {
  appointment: Appointment;
  isBusy: boolean;
  onCall: (apt: Appointment) => void;
  onConfirm: (apt: Appointment) => void;
  onReschedule: (apt: Appointment) => void;
  onNotConfirmed: (apt: Appointment) => void;
}

const ConfirmationActionDropdown: React.FC<ConfirmationActionDropdownProps> = ({
  appointment,
  isBusy,
  onCall,
  onConfirm,
  onReschedule,
  onNotConfirmed,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean }>({
    top: 0,
    left: 0,
    openUp: false,
  });

  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const computeCoords = () => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuWidth = 216;
    const approxHeight = 196;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < approxHeight && rect.top > approxHeight;

    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left: Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)),
      openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    computeCoords();

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    const handleViewportChange = () => setOpen(false);

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);

    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [open]);

  const menuPortal = open
    ? createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Actions menu for ${appointment.patientName}`}
          style={{
            position: 'fixed',
            top: coords.openUp ? 'auto' : coords.top,
            bottom: coords.openUp ? window.innerHeight - coords.top : 'auto',
            left: coords.left,
            width: 216,
          }}
          className="z-[130] bg-white border border-slate-200 rounded-xl shadow-[0_14px_34px_-8px_rgba(15,23,42,0.18)] py-1.5"
        >
          <div className="px-3 py-1.5 border-b border-slate-100 mb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700 truncate">
              {appointment.patientName}
            </span>
            <span className="text-[10.5px] font-medium text-rose-600 tabular-nums shrink-0">
              {appointment.appointmentDate} · {appointment.appointmentTime}
            </span>
          </div>

          <a
            href={`tel:${appointment.patientMobile}`}
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onCall(appointment);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50/70 hover:text-blue-900 transition-colors"
          >
            <PhoneCall className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>Call Patient</span>
          </a>

          <button
            type="button"
            role="menuitem"
            disabled={isBusy}
            onClick={() => {
              setOpen(false);
              onConfirm(appointment);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left text-emerald-700 hover:bg-emerald-50/80 transition-colors disabled:opacity-40"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Confirmed</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={isBusy}
            onClick={() => {
              setOpen(false);
              onReschedule(appointment);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left text-indigo-700 hover:bg-indigo-50/80 transition-colors disabled:opacity-40"
          >
            <CalendarClock className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>Reschedule</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={isBusy}
            onClick={() => {
              setOpen(false);
              onNotConfirmed(appointment);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left text-rose-700 hover:bg-rose-50/80 transition-colors disabled:opacity-40"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span>Not Confirmed</span>
          </button>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="inline-flex">
      <button
        ref={buttonRef}
        type="button"
        disabled={isBusy}
        aria-label={`Actions for ${appointment.patientName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          computeCoords();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg text-xs font-semibold border transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:opacity-50 cursor-pointer ${
          open
            ? 'bg-blue-50 text-blue-700 border-blue-300'
            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 hover:text-slate-900'
        }`}
      >
        <MoreHorizontal className="w-3.5 h-3.5 text-slate-500 sm:hidden" />
        <span>Actions</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180 text-blue-600' : ''
          }`}
        />
      </button>
      {menuPortal}
    </div>
  );
};

export const TodayConfirmationModal: React.FC<TodayConfirmationModalProps> = ({
  open,
  appointments,
  hospital,
  role,
  onClose,
  onReschedule,
  onNotConfirmed,
  onSuccess,
  onNotify,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const todayDate = getLocalIsoDate();

  const pendingRows = useMemo(
    () => getTodayPendingConfirmations(appointments, todayDate),
    [appointments, todayDate]
  );

  if (!open) return null;

  const handleConfirmPatient = async (apt: Appointment) => {
    if (busyId) return;
    setBusyId(apt.id);
    try {
      const updatedBy =
        role === 'admin'
          ? 'System Admin'
          : `${hospital?.name || 'Hospital'} Staff`;

      const res = await apiFetch(`/api/appointments/${apt.id}/confirmation`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmationStatus: 'Confirmed',
          confirmationNotes: 'Confirmed attendance via morning phone check-in.',
          updatedBy,
        }),
      });
      if (!res.ok) throw new Error('Confirmation update failed');

      onNotify(
        'success',
        'Attendance Confirmed',
        `${apt.patientName} confirmed for ${apt.appointmentTime}. Clinical status remains Scheduled until arrival.`
      );
      await onSuccess();
    } catch {
      onNotify('error', 'Update Failed', 'Unable to update confirmation status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCallPatient = (apt: Appointment) => {
    onNotify(
      'info',
      `Calling ${apt.patientName}`,
      `Dialing registered mobile number: ${apt.patientMobile}`
    );
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="today-confirmation-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        {/* Clean Clinical Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2
                id="today-confirmation-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug"
              >
                Today's Appointment Confirmation
              </h2>
              <span
                data-testid="popup-pending-count"
                className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold tabular-nums"
              >
                {pendingRows.length} Pending
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close today's appointment confirmation popup"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Patient Table Body */}
        <div className="overflow-y-auto flex-1 p-5 sm:p-6">
          {pendingRows.length === 0 ? (
            <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/40">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">
                No pending confirmations for today
              </p>
            </div>
          ) : (
            <>
              {/* Desktop / Tablet Table */}
              <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-semibold text-slate-600 tracking-[0.01em]">
                      <th className="py-3 px-4 whitespace-nowrap">Patient</th>
                      <th className="py-3 px-3 whitespace-nowrap">Date & Time</th>
                      <th className="py-3 px-3 whitespace-nowrap">Department / Doctor</th>
                      <th className="py-3 px-3 whitespace-nowrap">Source</th>
                      <th className="py-3 px-3 whitespace-nowrap">Status</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap w-[124px]">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[13px]">
                    {pendingRows.map((apt) => {
                      const confStatus = getConfirmationStatus(apt);
                      const isBusy = busyId === apt.id;
                      return (
                        <tr
                          key={apt.id}
                          className="bg-white hover:bg-slate-50/80 transition-colors duration-150"
                        >
                          <td className="py-3 px-4 align-middle">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold flex items-center justify-center shrink-0">
                                {getPatientInitials(apt.patientName)}
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">
                                  {apt.patientName}
                                </div>
                                <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 truncate">
                                  {apt.patientId} · {apt.patientMobile}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 align-middle whitespace-nowrap tabular-nums">
                            <div className="font-semibold text-slate-900">{apt.appointmentDate}</div>
                            <div className="text-xs text-slate-600 mt-0.5">{apt.appointmentTime}</div>
                          </td>
                          <td className="py-3 px-3 align-middle">
                            <div className="font-medium text-slate-900">{apt.department}</div>
                            <div className="text-xs text-slate-500 mt-0.5">{apt.doctorName}</div>
                          </td>
                          <td className="py-3 px-3 align-middle whitespace-nowrap text-xs font-medium text-slate-700">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                              {resolveRecordSource(apt, null, appointments)}
                            </span>
                          </td>
                          <td className="py-3 px-3 align-middle">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge status={apt.status} />
                              <ConfirmationBadge status={confStatus} />
                            </div>
                          </td>
                          <td className="py-3 px-4 align-middle text-right whitespace-nowrap">
                            <ConfirmationActionDropdown
                              appointment={apt}
                              isBusy={isBusy}
                              onCall={handleCallPatient}
                              onConfirm={handleConfirmPatient}
                              onReschedule={onReschedule}
                              onNotConfirmed={onNotConfirmed}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact Responsive Table Rows */}
              <div className="md:hidden border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
                {pendingRows.map((apt) => {
                  const confStatus = getConfirmationStatus(apt);
                  const isBusy = busyId === apt.id;
                  return (
                    <div key={apt.id} className="p-3.5 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold flex items-center justify-center shrink-0">
                            {getPatientInitials(apt.patientName)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-slate-900 truncate">
                              {apt.patientName}
                            </div>
                            <div className="text-[11.5px] font-mono text-slate-500 tabular-nums truncate mt-0.5">
                              {apt.patientId} · {apt.patientMobile}
                            </div>
                          </div>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <div className="font-semibold text-rose-700">{apt.appointmentTime}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {apt.appointmentDate}
                          </div>
                        </div>
                      </div>

                      <div className="text-slate-600">
                        <span className="font-medium text-slate-800">{apt.department}</span> ·{' '}
                        {apt.doctorName}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <StatusBadge status={apt.status} />
                          <ConfirmationBadge status={confStatus} />
                        </div>
                        <div className="shrink-0">
                          <ConfirmationActionDropdown
                            appointment={apt}
                            isBusy={isBusy}
                            onCall={handleCallPatient}
                            onConfirm={handleConfirmPatient}
                            onReschedule={onReschedule}
                            onNotConfirmed={onNotConfirmed}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Minimal Footer */}
        <div className="flex items-center justify-end px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
