import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CalendarOff,
  CheckCircle2,
  Clock,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Doctor,
  DoctorAvailabilityStatus,
  DoctorLongLeave,
  DoctorScheduleSlot,
  Hospital,
  RoleMode,
  WeekDay,
} from '../../types/hms';
import { DOCTOR_SHIFT_TIMES, WEEK_DAYS } from '../../types/hms';
import { apiFetch } from '../../utils/api';
import {
  getAppointmentTimeMinutes,
  getDoctorAvailabilitySchedule,
  getDoctorAvailabilityStatus,
  getDoctorLongLeaves,
  sortDoctorScheduleSlots,
  validateDoctorAvailabilityUpdate,
  validateDoctorScheduleEntry,
  validateLongLeaveEntry,
  WEEKDAY_FULL_NAMES,
} from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';

interface DoctorAvailabilityModalProps {
  open: boolean;
  doctor: Doctor | null;
  role: RoleMode;
  selectedHospital: Hospital | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

function suggestNextTimeRange(daySlots: DoctorScheduleSlot[]): { start: string; end: string } {
  if (daySlots.length === 0) {
    return { start: '09:00 AM', end: '01:00 PM' };
  }
  const latestEndMins = Math.max(
    ...daySlots.map((s) => getAppointmentTimeMinutes(s.endTime))
  );
  // Suggest a slot starting 30–60 minutes after the latest slot ends
  const candidateStart = DOCTOR_SHIFT_TIMES.find(
    (t) => getAppointmentTimeMinutes(t) >= latestEndMins + 30
  );
  if (candidateStart) {
    const startMins = getAppointmentTimeMinutes(candidateStart);
    const candidateEnd =
      DOCTOR_SHIFT_TIMES.find((t) => getAppointmentTimeMinutes(t) >= startMins + 120) ||
      DOCTOR_SHIFT_TIMES[DOCTOR_SHIFT_TIMES.length - 1];
    if (getAppointmentTimeMinutes(candidateEnd) > startMins) {
      return { start: candidateStart, end: candidateEnd };
    }
  }
  return { start: '05:30 PM', end: '08:00 PM' };
}

export const DoctorAvailabilityModal: React.FC<DoctorAvailabilityModalProps> = ({
  open,
  doctor,
  role,
  selectedHospital,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [availabilityStatus, setAvailabilityStatus] =
    useState<DoctorAvailabilityStatus>('Available');
  const [schedules, setSchedules] = useState<DoctorScheduleSlot[]>([]);
  const [selectedDay, setSelectedDay] = useState<WeekDay>('Mon');

  // New slot inputs for the selected weekday
  const [newStartTime, setNewStartTime] = useState<string>('09:00 AM');
  const [newEndTime, setNewEndTime] = useState<string>('01:00 PM');

  // Inline editing state for an individual time slot
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [editStartTime, setEditStartTime] = useState<string>('09:00 AM');
  const [editEndTime, setEditEndTime] = useState<string>('05:00 PM');

  // Long Leave state (directly inside the same section, no separate tab)
  const [longLeaves, setLongLeaves] = useState<DoctorLongLeave[]>([]);
  const [leaveStartDate, setLeaveStartDate] = useState('');
  const [leaveEndDate, setLeaveEndDate] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [editingLeaveId, setEditingLeaveId] = useState<string | null>(null);

  const [entryError, setEntryError] = useState('');
  const [leaveError, setLeaveError] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const initializedDoctorIdRef = useRef<string>('');

  useEffect(() => {
    if (!open || !doctor) {
      initializedDoctorIdRef.current = '';
      setEditingSlotId(null);
      setLeaveStartDate('');
      setLeaveEndDate('');
      setLeaveReason('');
      setEditingLeaveId(null);
      setEntryError('');
      setLeaveError('');
      setFormError('');
      setSubmitting(false);
      return;
    }

    if (initializedDoctorIdRef.current === doctor.id) {
      return;
    }
    initializedDoctorIdRef.current = doctor.id;

    const existingSchedules = getDoctorAvailabilitySchedule(doctor);
    const existingLeaves = getDoctorLongLeaves(doctor);
    const initialDay: WeekDay = existingSchedules[0]?.day || 'Mon';
    const daySlots = existingSchedules.filter((s) => s.day === initialDay);
    const suggested = suggestNextTimeRange(daySlots);

    setAvailabilityStatus(getDoctorAvailabilityStatus(doctor));
    setSchedules(existingSchedules);
    setSelectedDay(initialDay);
    setNewStartTime(suggested.start);
    setNewEndTime(suggested.end);
    setEditingSlotId(null);

    setLongLeaves(existingLeaves);
    setLeaveStartDate('');
    setLeaveEndDate('');
    setLeaveReason('');
    setEditingLeaveId(null);

    setEntryError('');
    setLeaveError('');
    setFormError('');
    setSubmitting(false);
  }, [open, doctor]);

  if (!open || !doctor) return null;

  const isAuthorized =
    role === 'hospital' &&
    Boolean(selectedHospital) &&
    selectedHospital?.id === doctor.hospitalId;

  const selectedDaySlots = schedules.filter((s) => s.day === selectedDay);

  const handleSelectWeekday = (day: WeekDay) => {
    setSelectedDay(day);
    setEditingSlotId(null);
    setEntryError('');
    setFormError('');
    const slotsForDay = schedules.filter((s) => s.day === day);
    const suggested = suggestNextTimeRange(slotsForDay);
    setNewStartTime(suggested.start);
    setNewEndTime(suggested.end);
  };

  const handleAddTimeSlot = () => {
    setEntryError('');
    setFormError('');
    const err = validateDoctorScheduleEntry(
      { day: selectedDay, startTime: newStartTime, endTime: newEndTime },
      schedules
    );
    if (err) {
      setEntryError(err);
      return;
    }

    const nextSlot: DoctorScheduleSlot = {
      id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      day: selectedDay,
      startTime: newStartTime,
      endTime: newEndTime,
    };
    const nextList = sortDoctorScheduleSlots([...schedules, nextSlot]);
    setSchedules(nextList);

    const updatedDaySlots = nextList.filter((s) => s.day === selectedDay);
    const suggested = suggestNextTimeRange(updatedDaySlots);
    setNewStartTime(suggested.start);
    setNewEndTime(suggested.end);
  };

  const handleStartEditSlot = (slot: DoctorScheduleSlot) => {
    setSelectedDay(slot.day);
    setEditingSlotId(slot.id);
    setEditStartTime(slot.startTime);
    setEditEndTime(slot.endTime);
    setEntryError('');
    setFormError('');
  };

  const handleSaveEditSlot = (slotId: string) => {
    setEntryError('');
    setFormError('');
    const err = validateDoctorScheduleEntry(
      { day: selectedDay, startTime: editStartTime, endTime: editEndTime },
      schedules,
      slotId
    );
    if (err) {
      setEntryError(err);
      return;
    }

    setSchedules((prev) =>
      sortDoctorScheduleSlots(
        prev.map((s) =>
          s.id === slotId
            ? { ...s, day: selectedDay, startTime: editStartTime, endTime: editEndTime }
            : s
        )
      )
    );
    setEditingSlotId(null);
  };

  const handleRemoveSlot = (slotId: string) => {
    const nextList = schedules.filter((s) => s.id !== slotId);
    setSchedules(nextList);
    if (editingSlotId === slotId) {
      setEditingSlotId(null);
    }
    setEntryError('');
    setFormError('');
  };

  const handleAddOrUpdateLongLeave = () => {
    setLeaveError('');
    setFormError('');
    const err = validateLongLeaveEntry(
      { startDate: leaveStartDate, endDate: leaveEndDate, reason: leaveReason },
      longLeaves,
      editingLeaveId || undefined
    );
    if (err) {
      setLeaveError(err);
      return;
    }

    const trimmedReason = leaveReason.trim();
    if (editingLeaveId) {
      setLongLeaves((prev) =>
        [...prev.map((l) =>
          l.id === editingLeaveId
            ? { ...l, startDate: leaveStartDate, endDate: leaveEndDate, reason: trimmedReason }
            : l
        )].sort((a, b) => a.startDate.localeCompare(b.startDate))
      );
      setEditingLeaveId(null);
    } else {
      const nextLeave: DoctorLongLeave = {
        id: `leave-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        startDate: leaveStartDate,
        endDate: leaveEndDate,
        reason: trimmedReason,
      };
      setLongLeaves((prev) =>
        [...prev, nextLeave].sort((a, b) => a.startDate.localeCompare(b.startDate))
      );
    }

    setLeaveStartDate('');
    setLeaveEndDate('');
    setLeaveReason('');
  };

  const handleStartEditLeave = (leave: DoctorLongLeave) => {
    setEditingLeaveId(leave.id);
    setLeaveStartDate(leave.startDate);
    setLeaveEndDate(leave.endDate);
    setLeaveReason(leave.reason);
    setLeaveError('');
    setFormError('');
  };

  const handleCancelEditLeave = () => {
    setEditingLeaveId(null);
    setLeaveStartDate('');
    setLeaveEndDate('');
    setLeaveReason('');
    setLeaveError('');
  };

  const handleRemoveLeave = (leaveId: string) => {
    setLongLeaves((prev) => prev.filter((l) => l.id !== leaveId));
    if (editingLeaveId === leaveId) {
      handleCancelEditLeave();
    }
    setLeaveError('');
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!isAuthorized) {
      setFormError('Only authorized staff from this hospital can update doctor availability.');
      return;
    }
    if (editingSlotId) {
      setFormError('Apply or cancel your open time slot edit before saving.');
      return;
    }

    // If user entered Long Leave fields without pressing "Add Long Leave", validate and include automatically
    let finalLongLeaves = [...longLeaves];
    const hasPendingLeaveInput =
      Boolean(leaveStartDate.trim()) ||
      Boolean(leaveEndDate.trim()) ||
      Boolean(leaveReason.trim());

    if (hasPendingLeaveInput) {
      const pendingLeaveErr = validateLongLeaveEntry(
        { startDate: leaveStartDate, endDate: leaveEndDate, reason: leaveReason },
        finalLongLeaves,
        editingLeaveId || undefined
      );
      if (pendingLeaveErr) {
        setLeaveError(pendingLeaveErr);
        setFormError(pendingLeaveErr);
        return;
      }
      if (editingLeaveId) {
        finalLongLeaves = finalLongLeaves.map((l) =>
          l.id === editingLeaveId
            ? {
                ...l,
                startDate: leaveStartDate,
                endDate: leaveEndDate,
                reason: leaveReason.trim(),
              }
            : l
        );
      } else {
        finalLongLeaves.push({
          id: `leave-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          startDate: leaveStartDate,
          endDate: leaveEndDate,
          reason: leaveReason.trim(),
        });
      }
      finalLongLeaves.sort((a, b) => a.startDate.localeCompare(b.startDate));
    }

    const validationError = validateDoctorAvailabilityUpdate(
      availabilityStatus,
      schedules,
      finalLongLeaves
    );
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSubmitting(true);
    setFormError('');
    setLeaveError('');
    try {
      const updatedBy = `${selectedHospital?.name || 'Hospital'} Staff`;
      const res = await apiFetch(`/api/doctors/${doctor.id}/availability`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role,
          hospitalId: selectedHospital?.id,
          availabilityStatus,
          availability: sortDoctorScheduleSlots(schedules),
          longLeaves: finalLongLeaves,
          updatedBy,
        }),
      });

      if (!res.ok) {
        let message = 'Unable to update doctor availability.';
        try {
          const data = await res.json();
          if (data?.error) message = data.error;
        } catch {
          // ignore parse error
        }
        throw new Error(message);
      }

      onNotify(
        'success',
        'Availability Updated',
        `${doctor.name}'s timings and leave schedule have been saved.`
      );
      await onSuccess();
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to save doctor availability.';
      setFormError(msg);
      onNotify('error', 'Update Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const timeOptions = DOCTOR_SHIFT_TIMES.map((t) => ({ value: t, label: t }));
  const activeDaysCount = new Set(schedules.map((s) => s.day)).size;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doctor-availability-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="doctor-availability-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug"
              >
                Update Doctor Availability &amp; Timings
              </h2>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {doctor.name} · {doctor.department}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close availability modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0" noValidate>
          <div className="overflow-y-auto flex-1 p-5 sm:p-6 space-y-4">
          {/* Section 1: Availability Status */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Current Availability Status
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setAvailabilityStatus('Available');
                  setFormError('');
                }}
                className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                  availabilityStatus === 'Available'
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <CheckCircle2
                  className={`w-4 h-4 ${
                    availabilityStatus === 'Available' ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                />
                <span>Available</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAvailabilityStatus('On Leave');
                  setFormError('');
                }}
                className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition-colors ${
                  availabilityStatus === 'On Leave'
                    ? 'bg-rose-50 border-rose-500 text-rose-800 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <AlertCircle
                  className={`w-4 h-4 ${
                    availabilityStatus === 'On Leave' ? 'text-rose-600' : 'text-slate-400'
                  }`}
                />
                <span>On Leave</span>
              </button>
            </div>
            {availabilityStatus === 'On Leave' && (
              <p className="text-[11.5px] text-rose-700 bg-rose-50/70 border border-rose-200/80 rounded-lg px-3 py-2">
                Doctor is marked On Leave indefinitely until switched back to Available. For specific leave dates, use the Long Leave section below.
              </p>
            )}
          </div>

          {/* Section 2: Weekday Slot Manager */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Weekly Timings
                </label>
                <p className="text-[11.5px] text-slate-500 mt-0.5">
                  Click any weekday to add, edit, or remove multiple time slots for that day.
                </p>
              </div>
              <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded-md px-2 py-1 tabular-nums shrink-0">
                {schedules.length} {schedules.length === 1 ? 'slot' : 'slots'} · {activeDaysCount}d
              </span>
            </div>

            {/* Clickable Weekday Strip */}
            <div
              className="grid grid-cols-4 sm:grid-cols-7 gap-1.5"
              role="group"
              aria-label="Select weekday to configure time slots"
            >
              {WEEK_DAYS.map((day) => {
                const count = schedules.filter((s) => s.day === day).length;
                const isSelected = selectedDay === day;
                return (
                  <button
                    key={day}
                    type="button"
                    aria-label={WEEKDAY_FULL_NAMES[day]}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectWeekday(day)}
                    className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                        : count > 0
                          ? 'bg-blue-50/80 border-blue-200 text-blue-900 hover:bg-blue-100/70'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>{day}</span>
                    {count > 0 && (
                      <span
                        className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-md text-[10px] font-bold tabular-nums ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-blue-600/10 text-blue-800'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Weekday Time Slots Panel */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900">
                    {WEEKDAY_FULL_NAMES[selectedDay]} Time Slots
                  </h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                  {selectedDaySlots.length}{' '}
                  {selectedDaySlots.length === 1 ? 'time slot' : 'time slots'}
                </span>
              </div>

              {selectedDaySlots.length === 0 ? (
                <div className="py-4 px-3 text-center bg-white border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
                  No time slots configured for {WEEKDAY_FULL_NAMES[selectedDay]}. Add one below.
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {selectedDaySlots.map((slot, idx) => {
                    const isEditing = editingSlotId === slot.id;
                    if (isEditing) {
                      return (
                        <div key={slot.id} className="p-3 bg-blue-50/40 space-y-2.5">
                          <div className="text-[11px] font-semibold text-blue-800 uppercase tracking-wider">
                            Editing {WEEKDAY_FULL_NAMES[selectedDay]} Slot {idx + 1}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Start Time
                              </label>
                              <SearchableSelect
                                ariaLabel="Edit start time"
                                searchable={false}
                                value={editStartTime}
                                onChange={(val) => {
                                  setEditStartTime(val);
                                  setEntryError('');
                                }}
                                options={timeOptions}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                End Time
                              </label>
                              <SearchableSelect
                                ariaLabel="Edit end time"
                                searchable={false}
                                value={editEndTime}
                                onChange={(val) => {
                                  setEditEndTime(val);
                                  setEntryError('');
                                }}
                                options={timeOptions}
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSlotId(null);
                                setEntryError('');
                              }}
                              className="h-8 px-3 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEditSlot(slot.id)}
                              className="h-8 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                            >
                              Apply Change
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={slot.id}
                        className={`px-2.5 sm:px-3 py-2.5 flex items-center justify-between gap-2 ${
                          availabilityStatus === 'On Leave' ? 'opacity-65' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80 text-[11px] font-semibold shrink-0 tabular-nums">
                            <span className="sm:hidden">#{idx + 1}</span>
                            <span className="hidden sm:inline">Slot {idx + 1}</span>
                          </span>
                          <span className="text-xs sm:text-[13px] font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                            {slot.startTime} – {slot.endTime}
                          </span>
                        </div>

                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditSlot(slot)}
                            aria-label={`Edit ${slot.day} ${slot.startTime} to ${slot.endTime}`}
                            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50/70 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSlot(slot.id)}
                            aria-label={`Remove ${slot.day} ${slot.startTime} to ${slot.endTime}`}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add Time Slot under Selected Weekday */}
              <div className="pt-1 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Start Time
                    </label>
                    <SearchableSelect
                      ariaLabel="New schedule start time"
                      searchable={false}
                      value={newStartTime}
                      onChange={(val) => {
                        setNewStartTime(val);
                        setEntryError('');
                      }}
                      options={timeOptions}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      End Time
                    </label>
                    <SearchableSelect
                      ariaLabel="New schedule end time"
                      searchable={false}
                      value={newEndTime}
                      onChange={(val) => {
                        setNewEndTime(val);
                        setEntryError('');
                      }}
                      options={timeOptions}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <button
                      type="button"
                      onClick={handleAddTimeSlot}
                      className="w-full h-10 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-blue-700 bg-white border border-blue-300 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Time Slot</span>
                    </button>
                  </div>
                </div>

                {entryError && (
                  <p role="alert" className="text-xs font-medium text-rose-600">
                    {entryError}
                  </p>
                )}
              </div>
            </div>

            {/* Compact Weekly Summary of All Scheduled Days */}
            {schedules.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {WEEK_DAYS.map((day) => {
                  const slots = schedules.filter((s) => s.day === day);
                  if (slots.length === 0) return null;
                  const isActive = day === selectedDay;
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => handleSelectWeekday(day)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] tabular-nums transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-blue-50 border-blue-300 text-blue-900 font-semibold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className="font-bold">{day}:</span>
                      <span>
                        {slots.map((s) => `${s.startTime}–${s.endTime}`).join(', ')}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 3: Long Leave (Same Section — No Tabs) */}
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/35 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                  <CalendarOff className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Long Leave
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    Select leave start date, end date, and reason to block booking during leave dates.
                  </p>
                </div>
              </div>
              {longLeaves.length > 0 && (
                <span className="text-[11px] font-semibold text-rose-700 bg-rose-100/80 border border-rose-200 rounded-md px-2 py-0.5 tabular-nums shrink-0">
                  {longLeaves.length} {longLeaves.length === 1 ? 'leave' : 'leaves'}
                </span>
              )}
            </div>

            {longLeaves.length > 0 && (
              <div className="bg-white border border-rose-200/80 rounded-lg divide-y divide-rose-100">
                {longLeaves.map((leave) => (
                  <div
                    key={leave.id}
                    className={`px-3 py-2.5 flex items-center justify-between gap-2 ${
                      editingLeaveId === leave.id ? 'bg-rose-50/70' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-semibold text-slate-900 tabular-nums">
                        {leave.startDate} to {leave.endDate}
                      </div>
                      <div className="text-[11.5px] text-slate-600 truncate">
                        {leave.reason}
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEditLeave(leave)}
                        aria-label={`Edit leave ${leave.startDate} to ${leave.endDate}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveLeave(leave.id)}
                        aria-label={`Remove leave ${leave.startDate} to ${leave.endDate}`}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="long-leave-start-date"
                  className="block text-[11px] font-medium text-slate-700 mb-1"
                >
                  Leave Start Date
                </label>
                <input
                  id="long-leave-start-date"
                  type="date"
                  value={leaveStartDate}
                  onChange={(e) => {
                    setLeaveStartDate(e.target.value);
                    setLeaveError('');
                    setFormError('');
                  }}
                  className="w-full h-10 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="long-leave-end-date"
                  className="block text-[11px] font-medium text-slate-700 mb-1"
                >
                  Leave End Date
                </label>
                <input
                  id="long-leave-end-date"
                  type="date"
                  value={leaveEndDate}
                  onChange={(e) => {
                    setLeaveEndDate(e.target.value);
                    setLeaveError('');
                    setFormError('');
                  }}
                  className="w-full h-10 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                />
              </div>

              <div className="sm:col-span-2 flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                <div className="flex-1">
                  <label
                    htmlFor="long-leave-reason"
                    className="block text-[11px] font-medium text-slate-700 mb-1"
                  >
                    Leave Reason
                  </label>
                  <input
                    id="long-leave-reason"
                    type="text"
                    placeholder="e.g. Medical conference, Annual vacation, Personal leave..."
                    value={leaveReason}
                    onChange={(e) => {
                      setLeaveReason(e.target.value);
                      setLeaveError('');
                      setFormError('');
                    }}
                    className="w-full h-10 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {editingLeaveId && (
                    <button
                      type="button"
                      onClick={handleCancelEditLeave}
                      className="h-10 px-3 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddOrUpdateLongLeave}
                    className="h-10 inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-semibold text-rose-800 bg-white border border-rose-300 hover:bg-rose-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{editingLeaveId ? 'Update Long Leave' : 'Add Long Leave'}</span>
                  </button>
                </div>
              </div>
            </div>

            {leaveError && (
              <p role="alert" className="text-xs font-medium text-rose-600">
                {leaveError}
              </p>
            )}
          </div>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700"
              >
                {formError}
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="shrink-0 flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80">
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
              disabled={submitting || !isAuthorized}
              className="h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              {submitting ? 'Saving...' : 'Save Availability'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
