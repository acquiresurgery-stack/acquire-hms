import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  MoreHorizontal,
  PhoneCall,
  PhoneOff,
  Search,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type { Appointment, Hospital, RoleMode } from '../types/hms';
import { apiFetch } from '../utils/api';
import {
  computeTodayConfirmationSummary,
  getActualAppointmentStatus,
  getConfirmationStatus,
  getAppointmentVisitType,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  getPendingArrivalAlerts,
  getPendingFollowUpAppointments,
  getRegisteredPatientId,
} from '../utils/hmsLogic';
import { ConfirmationBadge } from '../components/ConfirmationBadge';
import { StatusBadge } from '../components/StatusBadge';
import { VisitTypeBadge } from '../components/VisitTypeBadge';
import { SearchableSelect } from '../components/SearchableSelect';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';

interface PendingFollowUpViewProps {
  appointments: Appointment[];
  hospital: Hospital;
  role: RoleMode;
  onOpenTodayPopup: () => void;
  onReschedule: (apt: Appointment) => void;
  onNotConfirmed: (apt: Appointment) => void;
  onMarkArrived: (apt: Appointment) => void;
  onMarkNotArrived: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

type FollowUpFilter =
  | 'all-pending'
  | 'today'
  | 'pending-confirmation'
  | 'not-confirmed'
  | 'rnr';

interface FollowUpRowDropdownProps {
  appointment: Appointment;
  isToday: boolean;
  isConfirmed: boolean;
  isBusy: boolean;
  onCall: (apt: Appointment) => void;
  onConfirm: (apt: Appointment) => void;
  onRnr: (apt: Appointment) => void;
  onReschedule: (apt: Appointment) => void;
  onNotConfirmed: (apt: Appointment) => void;
  onMarkArrived: (apt: Appointment) => void;
  onMarkNotArrived: (apt: Appointment) => void;
}

const FollowUpRowDropdown: React.FC<FollowUpRowDropdownProps> = ({
  appointment,
  isToday,
  isConfirmed,
  isBusy,
  onCall,
  onConfirm,
  onRnr,
  onReschedule,
  onNotConfirmed,
  onMarkArrived,
  onMarkNotArrived,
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
    const itemCount = isToday ? 6 : 4;
    const approxHeight = itemCount * 36 + 44;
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
  }, [open, isToday]);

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
          className="z-[130] bg-white border border-slate-200/95 rounded-xl shadow-[0_14px_34px_-8px_rgba(15,23,42,0.18)] py-1.5"
        >
          <div className="px-3 py-1.5 border-b border-slate-100 mb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 truncate">
              {appointment.patientName}
            </span>
            <span className="text-[10.5px] font-medium text-slate-400 tabular-nums shrink-0">
              {appointment.appointmentTime}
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
            <span>Call</span>
          </a>

          <button
            type="button"
            role="menuitem"
            disabled={isBusy || isConfirmed}
            onClick={() => {
              setOpen(false);
              onConfirm(appointment);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left text-emerald-700 hover:bg-emerald-50/80 transition-colors disabled:opacity-40 disabled:pointer-events-none"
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

          <button
            type="button"
            role="menuitem"
            disabled={isBusy}
            onClick={() => {
              setOpen(false);
              onRnr(appointment);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left text-orange-800 hover:bg-orange-50/80 transition-colors disabled:opacity-40"
          >
            <PhoneOff className="w-3.5 h-3.5 text-orange-600 shrink-0" />
            <span>RNR</span>
          </button>

          {isToday && (
            <>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => {
                  setOpen(false);
                  onMarkArrived(appointment);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left text-teal-800 hover:bg-teal-50/80 transition-colors disabled:opacity-40"
              >
                <UserCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                <span>Arrived</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => {
                  setOpen(false);
                  onMarkNotArrived(appointment);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-left text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
              >
                <UserX className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Not Arrived</span>
              </button>
            </>
          )}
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
        className={`inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg text-xs font-semibold border transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/30 disabled:opacity-50 ${
          open
            ? 'bg-blue-50 text-blue-700 border-blue-300'
            : 'bg-white text-slate-700 border-slate-200/90 hover:bg-slate-50 hover:text-slate-900 hover:border-slate-300 shadow-2xs'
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

export const PendingFollowUpView: React.FC<PendingFollowUpViewProps> = ({
  appointments,
  hospital,
  role,
  onReschedule,
  onNotConfirmed,
  onMarkArrived,
  onMarkNotArrived,
  onSuccess,
  onNotify,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<FollowUpFilter>('all-pending');
  const [dateFilter, setDateFilter] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('All');
  const [visitTypeFilter, setVisitTypeFilter] = useState('All');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Unified Filter Panel state & draft controls
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftFilterMode, setDraftFilterMode] = useState<FollowUpFilter>('all-pending');
  const [draftDate, setDraftDate] = useState('');
  const [draftDoctor, setDraftDoctor] = useState('All');
  const [draftVisitType, setDraftVisitType] = useState('All');

  const todayDate = getLocalIsoDate();

  const followUpQueue = useMemo(
    () => getPendingFollowUpAppointments(appointments, todayDate),
    [appointments, todayDate]
  );

  const availableDoctors = useMemo(() => {
    const names = Array.from(
      new Set(followUpQueue.map((a) => a.doctorName).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));
    return names;
  }, [followUpQueue]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return followUpQueue.filter((apt) => {
      const conf = getConfirmationStatus(apt);
      if (filterMode === 'today') {
        if (apt.appointmentDate !== todayDate) return false;
      } else if (filterMode === 'pending-confirmation') {
        if (conf !== 'Pending Confirmation') return false;
      } else if (filterMode === 'not-confirmed') {
        if (conf !== 'Not Confirmed') return false;
      } else if (filterMode === 'rnr') {
        if (conf !== 'RNR') return false;
      }

      if (dateFilter && apt.appointmentDate !== dateFilter) {
        return false;
      }
      if (doctorFilter !== 'All' && apt.doctorName !== doctorFilter) {
        return false;
      }
      if (visitTypeFilter !== 'All') {
        const vType = getAppointmentVisitType(apt, appointments);
        if (vType !== visitTypeFilter) return false;
      }

      if (q) {
        return (
          apt.patientName.toLowerCase().includes(q) ||
          apt.patientId.toLowerCase().includes(q) ||
          apt.patientMobile.toLowerCase().includes(q) ||
          apt.doctorName.toLowerCase().includes(q) ||
          apt.department.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    followUpQueue,
    filterMode,
    dateFilter,
    doctorFilter,
    visitTypeFilter,
    searchTerm,
    todayDate,
    appointments,
  ]);

  const activeFilterCount =
    (filterMode !== 'all-pending' ? 1 : 0) +
    (dateFilter !== '' ? 1 : 0) +
    (doctorFilter !== 'All' ? 1 : 0) +
    (visitTypeFilter !== 'All' ? 1 : 0);

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftFilterMode(filterMode);
      setDraftDate(dateFilter);
      setDraftDoctor(doctorFilter);
      setDraftVisitType(visitTypeFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setFilterMode(draftFilterMode);
    setDateFilter(draftDate);
    setDoctorFilter(draftDoctor);
    setVisitTypeFilter(draftVisitType);
  };

  const handleResetFilters = () => {
    setFilterMode('all-pending');
    setDateFilter('');
    setDoctorFilter('All');
    setVisitTypeFilter('All');
    setDraftFilterMode('all-pending');
    setDraftDate('');
    setDraftDoctor('All');
    setDraftVisitType('All');
  };

  const handleConfirm = async (apt: Appointment) => {
    if (busyId) return;
    setBusyId(apt.id);
    try {
      const updatedBy =
        role === 'admin' ? 'System Admin' : `${hospital.name} Staff`;
      const res = await apiFetch(`/api/appointments/${apt.id}/confirmation`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmationStatus: 'Confirmed',
          confirmationNotes: 'Confirmed attendance via Pending Follow-Up desk.',
          updatedBy,
        }),
      });
      if (!res.ok) throw new Error('Failed to confirm');
      onNotify(
        'success',
        'Patient Confirmed',
        `${apt.patientName} confirmed for ${apt.appointmentDate} at ${apt.appointmentTime}.`
      );
      await onSuccess();
    } catch {
      onNotify('error', 'Confirmation Failed', 'Unable to update confirmation status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRnr = async (apt: Appointment) => {
    if (busyId) return;
    setBusyId(apt.id);
    try {
      const updatedBy =
        role === 'admin' ? 'System Admin' : `${hospital.name} Staff`;
      const res = await apiFetch(`/api/appointments/${apt.id}/confirmation`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmationStatus: 'RNR',
          confirmationNotes: 'RNR (Ring No Response) logged via Pending Follow-Up desk.',
          updatedBy,
        }),
      });
      if (!res.ok) throw new Error('Failed to mark RNR');
      onNotify(
        'info',
        'Marked RNR',
        `${apt.patientName} marked as RNR (Ring No Response).`
      );
      await onSuccess();
    } catch {
      onNotify('error', 'Update Failed', 'Unable to update confirmation status to RNR.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCall = (apt: Appointment) => {
    onNotify(
      'info',
      `Calling ${apt.patientName}`,
      `Dialing registered mobile number: ${apt.patientMobile}`
    );
  };

  return (
    <div className="space-y-5">
      {/* Pending Follow-Up Directory */}
      <div className="bg-white border border-slate-200/85 rounded-2xl shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-200/80">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search patient name, ID, mobile, or doctor..."
                  aria-label="Search pending follow-up appointments"
                  className="w-full h-[38px] pl-9 pr-8 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Clear follow-up search"
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                {filtered.length} pending {filtered.length === 1 ? 'lead' : 'leads'}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2.5 shrink-0">
              <UnifiedFilterPanel
                open={filterPanelOpen}
                onToggle={handleToggleFilterPanel}
                onClose={() => setFilterPanelOpen(false)}
                onApply={handleApplyFilters}
                onReset={handleResetFilters}
                activeCount={activeFilterCount}
                title="Pending Follow-Up Filters"
                subtitle="Filter pending follow-up leads by confirmation status, appointment date, visit type, and doctor"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Confirmation Status
                    </label>
                    <SearchableSelect
                      ariaLabel="Confirmation Status"
                      searchable={false}
                      value={draftFilterMode}
                      onChange={(val) => setDraftFilterMode(val as FollowUpFilter)}
                      options={[
                        { value: 'all-pending', label: 'All Pending' },
                        { value: 'today', label: 'Today Only' },
                        { value: 'pending-confirmation', label: 'Pending Confirmation' },
                        { value: 'not-confirmed', label: 'Not Confirmed' },
                        { value: 'rnr', label: 'RNR (Ring No Response)' },
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-bold text-slate-700">
                        Appointment Date
                      </label>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDraftDate(todayDate)}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                            draftDate === todayDate
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftDate('')}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                            draftDate === ''
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          All Dates
                        </button>
                      </div>
                    </div>
                    <input
                      type="date"
                      value={draftDate}
                      onChange={(e) => setDraftDate(e.target.value)}
                      aria-label="Appointment Date"
                      className="w-full h-[38px] px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Visit Type
                    </label>
                    <SearchableSelect
                      ariaLabel="Visit Type"
                      searchable={false}
                      value={draftVisitType}
                      onChange={setDraftVisitType}
                      options={[
                        { value: 'All', label: 'All Visit Types' },
                        { value: 'New', label: 'New' },
                        { value: 'Revisit', label: 'Revisit' },
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Doctor
                    </label>
                    <SearchableSelect
                      ariaLabel="Doctor"
                      value={draftDoctor}
                      onChange={setDraftDoctor}
                      options={[
                        { value: 'All', label: 'All Doctors' },
                        ...availableDoctors.map((docName) => ({
                          value: docName,
                          label: docName,
                        })),
                      ]}
                    />
                  </div>
                </div>
              </UnifiedFilterPanel>
            </div>
          </div>
        </div>

        {/* Mobile Card Stack */}
        <div className="md:hidden divide-y divide-slate-100">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-500">
              No scheduled appointments match this follow-up filter.
            </div>
          ) : (
            filtered.map((apt) => {
              const confStatus = getConfirmationStatus(apt);
              const isToday = apt.appointmentDate === todayDate;
              const isConfirmed = confStatus === 'Confirmed';
              const isBusy = busyId === apt.id;

              return (
                <div key={apt.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 text-xs font-bold flex items-center justify-center shrink-0">
                        {getPatientInitials(apt.patientName)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {apt.patientName}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-xs font-semibold text-slate-900">
                        {apt.appointmentTime}
                        {isToday && <span className="text-blue-700"> · Today</span>}
                      </div>
                      <div className="text-[11px] text-slate-500">{apt.appointmentDate}</div>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600">
                    <span className="font-medium text-slate-800">{apt.department}</span> ·{' '}
                    {apt.doctorName}
                  </div>

                  {apt.confirmationNotes && !/^Rescheduled from\b/i.test(apt.confirmationNotes) && (
                    <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                      Note: {apt.confirmationNotes}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <StatusBadge status={getActualAppointmentStatus(apt)} />
                      <ConfirmationBadge status={confStatus} />
                      <VisitTypeBadge visitType={getAppointmentVisitType(apt, appointments)} />
                    </div>
                    <div className="shrink-0">
                      <FollowUpRowDropdown
                        appointment={apt}
                        isToday={isToday}
                        isConfirmed={isConfirmed}
                        isBusy={isBusy}
                        onCall={handleCall}
                        onConfirm={handleConfirm}
                        onRnr={handleRnr}
                        onReschedule={onReschedule}
                        onNotConfirmed={onNotConfirmed}
                        onMarkArrived={onMarkArrived}
                        onMarkNotArrived={onMarkNotArrived}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#f4f7fb] border-b border-slate-200 text-xs font-bold text-slate-700 tracking-[0.015em]">
                <th className="py-3.5 px-5 whitespace-nowrap">Patient ID</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Patient Name</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Mobile</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Schedule</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Department / Doctor</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Visit Type</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Appointment Status</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Confirmation Status</th>
                <th className="py-3.5 px-5 text-right whitespace-nowrap w-[130px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center text-xs text-slate-500">
                    No scheduled appointments match this follow-up filter.
                  </td>
                </tr>
              ) : (
                filtered.map((apt) => {
                  const confStatus = getConfirmationStatus(apt);
                  const isToday = apt.appointmentDate === todayDate;
                  const isConfirmed = confStatus === 'Confirmed';
                  const isBusy = busyId === apt.id;
                  const visitType = getAppointmentVisitType(apt, appointments);
                  const assignedPatientId = getRegisteredPatientId(apt);

                  return (
                    <tr
                      key={apt.id}
                      className="odd:bg-white even:bg-slate-50/40 hover:bg-blue-50/35 transition-colors duration-150"
                    >
                      <td className="py-3.5 px-5 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {assignedPatientId}
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                              apt.patientName
                            )}`}
                          >
                            {getPatientInitials(apt.patientName)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-display text-[14px] font-bold text-slate-900 truncate">
                              {apt.patientName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle text-slate-700 tabular-nums whitespace-nowrap">
                        {apt.patientMobile}
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <span>{apt.appointmentTime}</span>
                          {isToday && (
                            <span className="text-[11px] font-bold text-blue-700">· Today</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">{apt.appointmentDate}</div>
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div className="font-medium text-slate-900">{apt.department}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{apt.doctorName}</div>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <VisitTypeBadge visitType={visitType} />
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <StatusBadge status={getActualAppointmentStatus(apt)} />
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <ConfirmationBadge status={confStatus} />
                        {apt.confirmedBy && apt.confirmationTimestamp && (
                          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            {apt.confirmedBy}
                          </div>
                        )}
                        {apt.confirmationNotes && !/^Rescheduled from\b/i.test(apt.confirmationNotes) && (
                          <div
                            className="text-[11px] text-slate-500 mt-0.5 max-w-[220px] truncate"
                            title={apt.confirmationNotes}
                          >
                            {apt.confirmationNotes}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                        <FollowUpRowDropdown
                          appointment={apt}
                          isToday={isToday}
                          isConfirmed={isConfirmed}
                          isBusy={isBusy}
                          onCall={handleCall}
                          onConfirm={handleConfirm}
                          onRnr={handleRnr}
                          onReschedule={onReschedule}
                          onNotConfirmed={onNotConfirmed}
                          onMarkArrived={onMarkArrived}
                          onMarkNotArrived={onMarkNotArrived}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
