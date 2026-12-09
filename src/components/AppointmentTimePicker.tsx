import React, { useEffect, useRef, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Clock } from 'lucide-react';
import type { Doctor } from '../types/hms';
import { getAppointmentTimeMinutes, formatMinutesTo12Hour, getWeekdayFromIsoDate, getDoctorAvailabilitySchedule, getDoctorAvailabilityStatus, getActiveLongLeaveForDate } from '../utils/hmsLogic';

export interface TimePickerParts {
  hour12: string; // '01' - '12'
  minute: string; // '00' - '59'
  period: 'AM' | 'PM';
}

export function parseTimePickerParts(raw: string): TimePickerParts | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;

  const ampmMatch = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i.exec(clean);
  if (ampmMatch) {
    const h = Number(ampmMatch[1]);
    const m = Number(ampmMatch[2]);
    if (h < 1 || h > 12 || m < 0 || m > 59) return null;
    return {
      hour12: String(h).padStart(2, '0'),
      minute: String(m).padStart(2, '0'),
      period: ampmMatch[3].toUpperCase() === 'PM' ? 'PM' : 'AM',
    };
  }

  const h24Match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(clean);
  if (h24Match) {
    const h24 = Number(h24Match[1]);
    const m = Number(h24Match[2]);
    if (h24 < 0 || h24 > 23 || m < 0 || m > 59) return null;
    const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return {
      hour12: String(h12).padStart(2, '0'),
      minute: String(m).padStart(2, '0'),
      period,
    };
  }

  return null;
}

export function formatTimePickerParts(parts: TimePickerParts): string {
  const hNum = Number(parts.hour12);
  const mNum = Number(parts.minute);
  const safeHour =
    Number.isFinite(hNum) && hNum >= 1 && hNum <= 12
      ? String(hNum).padStart(2, '0')
      : '09';
  const safeMin =
    Number.isFinite(mNum) && mNum >= 0 && mNum <= 59
      ? String(mNum).padStart(2, '0')
      : '00';
  const safePeriod = parts.period === 'PM' ? 'PM' : 'AM';
  return `${safeHour}:${safeMin} ${safePeriod}`;
}

export interface AvailableTimeOption {
  display: string; // e.g., "09 AM", "10 AM", "12 PM"
  hour12: string; // '09', '12'
  period: 'AM' | 'PM';
  minutes: number[]; // Available minute integers for this Hour + AM/PM
}

export const ALL_FIVE_MINUTE_INTERVALS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

export function computeAvailableTimeOptions(
  doctor: Doctor | undefined,
  appointmentDate: string
): AvailableTimeOption[] {
  if (!doctor || !appointmentDate) return [];
  if (getDoctorAvailabilityStatus(doctor) === 'On Leave') return [];
  if (getActiveLongLeaveForDate(doctor, appointmentDate)) return [];

  const weekday = getWeekdayFromIsoDate(appointmentDate);
  if (!weekday) return [];

  const daySchedules = getDoctorAvailabilitySchedule(doctor).filter(
    (s) => s.day === weekday
  );
  if (daySchedules.length === 0) return [];

  const docBreakStart = doctor.breakStart ? getAppointmentTimeMinutes(doctor.breakStart) : -1;
  const docBreakEnd = doctor.breakEnd ? getAppointmentTimeMinutes(doctor.breakEnd) : -1;

  // We determine valid operating minute ranges (intervals) for the doctor on this weekday,
  // then for every active hour, support all 5-minute intervals (00, 05, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55)
  // that fall within at least one working schedule slot (and outside break windows).
  const hourMap = new Map<string, { hour12: string; period: 'AM' | 'PM'; mins: Set<number> }>();

  for (const s of daySchedules) {
    const sStart = getAppointmentTimeMinutes(s.startTime);
    const sEnd = getAppointmentTimeMinutes(s.endTime);
    if (sStart < 0 || sEnd < 0 || sStart > sEnd) continue;

    const slotBreakStart = s.breakStart ? getAppointmentTimeMinutes(s.breakStart) : docBreakStart;
    const slotBreakEnd = s.breakEnd ? getAppointmentTimeMinutes(s.breakEnd) : docBreakEnd;
    const hasBreak = slotBreakStart >= 0 && slotBreakEnd > slotBreakStart;

    // Scan through all minutes of the day from 0 to 1439 in 5-minute steps
    for (let mins = 0; mins < 1440; mins += 5) {
      // Check if mins is within slot [sStart, sEnd] and outside break
      if (mins < sStart || mins > sEnd) continue;
      if (hasBreak && mins >= slotBreakStart && mins < slotBreakEnd) continue;

      const time12Str = formatMinutesTo12Hour(mins);
      const parsed = parseTimePickerParts(time12Str);
      if (!parsed) continue;

      const key = `${parsed.hour12} ${parsed.period}`;
      const entry = hourMap.get(key) || {
        hour12: parsed.hour12,
        period: parsed.period,
        mins: new Set<number>(),
      };
      entry.mins.add(Number(parsed.minute));
      hourMap.set(key, entry);
    }
  }

  const options: AvailableTimeOption[] = [];
  for (const [, data] of hourMap.entries()) {
    // Ensure all 5-minute intervals that are present in data.mins are included
    const availableMins = ALL_FIVE_MINUTE_INTERVALS.filter((m) => data.mins.has(m));
    if (availableMins.length > 0) {
      options.push({
        display: `${data.hour12} ${data.period}`,
        hour12: data.hour12,
        period: data.period,
        minutes: availableMins,
      });
    }
  }

  // Sort options chronologically
  return options.sort((a, b) => {
    const aMins = (Number(a.hour12) % 12 + (a.period === 'PM' ? 12 : 0)) * 60;
    const bMins = (Number(b.hour12) % 12 + (b.period === 'PM' ? 12 : 0)) * 60;
    return aMins - bMins;
  });
}

function resolveInitialDraftParts(
  value: string,
  availableOptions: AvailableTimeOption[],
  defaultDraftTime?: string
): TimePickerParts {
  const parsedValue = parseTimePickerParts(value);
  if (parsedValue) {
    return parsedValue;
  }
  const parsedHint = defaultDraftTime ? parseTimePickerParts(defaultDraftTime) : null;
  if (parsedHint) return parsedHint;

  if (availableOptions.length > 0) {
    const firstOpt = availableOptions[0];
    return {
      hour12: firstOpt.hour12,
      minute: String(firstOpt.minutes[0] ?? 0).padStart(2, '0'),
      period: firstOpt.period,
    };
  }

  return { hour12: '09', minute: '00', period: 'AM' };
}

interface AppointmentTimePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  doctor?: Doctor;
  appointmentDate?: string;
  defaultDraftTime?: string;
  placeholder?: string;
  ariaLabel?: string;
  error?: boolean;
  disabled?: boolean;
  className?: string;
}

export const AppointmentTimePicker: React.FC<AppointmentTimePickerProps> = ({
  id,
  value,
  onChange,
  doctor,
  appointmentDate = '',
  defaultDraftTime,
  placeholder = 'Select time slot',
  ariaLabel = 'Select appointment time slot',
  error = false,
  disabled = false,
  className = '',
}) => {
  const availableOptions = useMemo(
    () => computeAvailableTimeOptions(doctor, appointmentDate),
    [doctor, appointmentDate]
  );

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<TimePickerParts>(() =>
    resolveInitialDraftParts(value, availableOptions, defaultDraftTime)
  );
  const [activeColumn, setActiveColumn] = useState<'hourPeriod' | 'minute'>('hourPeriod');
  const [popupPos, setPopupPos] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  }>({ top: 0, left: 0, width: 232, openUp: false });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const hourPeriodColRef = useRef<HTMLDivElement>(null);
  const minuteColRef = useRef<HTMLDivElement>(null);

  // When available options change or modal opens, sync draft if current draft is not available
  useEffect(() => {
    if (availableOptions.length === 0) return;
    const currentOptValid = availableOptions.some(
      (opt) => opt.hour12 === draft.hour12 && opt.period === draft.period && opt.minutes.includes(Number(draft.minute))
    );
    if (!currentOptValid) {
      const firstOpt = availableOptions[0];
      setDraft({
        hour12: firstOpt.hour12,
        minute: String(firstOpt.minutes[0] ?? 0).padStart(2, '0'),
        period: firstOpt.period,
      });
    }
  }, [availableOptions]);

  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popupWidth = Math.min(240, Math.max(210, window.innerWidth - 16));
    const estimatedHeight = 280;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - popupWidth - 8)
    );
    setPopupPos({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left,
      width: popupWidth,
      openUp,
    });
  };

  const scrollColumnToValue = (
    container: HTMLDivElement | null,
    selectorValue: string,
    behavior: ScrollBehavior = 'auto'
  ) => {
    if (!container) return;
    const target = container.querySelector<HTMLElement>(
      `[data-time-key="${selectorValue}"]`
    );
    if (!target) return;
    const nextTop =
      target.offsetTop - container.clientHeight / 2 + target.offsetHeight / 2;
    container.scrollTo({
      top: Math.max(0, nextTop),
      behavior,
    });
  };

  const openPicker = () => {
    if (disabled || availableOptions.length === 0) return;
    if (open) {
      setOpen(false);
      return;
    }
    const nextDraft = resolveInitialDraftParts(value, availableOptions, defaultDraftTime);
    setDraft(nextDraft);
    setActiveColumn('hourPeriod');
    updatePosition();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;

    const rafId = window.requestAnimationFrame(() => {
      updatePosition();
      scrollColumnToValue(hourPeriodColRef.current, `${draft.hour12} ${draft.period}`, 'auto');
      scrollColumnToValue(minuteColRef.current, draft.minute, 'auto');
    });

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleScrollOrResize = (e: Event) => {
      const target = e.target as Node | null;
      if (target && target.nodeType && popupRef.current?.contains(target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.visualViewport?.addEventListener('resize', handleScrollOrResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.visualViewport?.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open]);

  const confirmSelection = () => {
    onChange(formatTimePickerParts(draft));
    setOpen(false);
  };

  // Active Hour + AM/PM Option object
  const activeHourOption = useMemo(() => {
    return (
      availableOptions.find(
        (opt) => opt.hour12 === draft.hour12 && opt.period === draft.period
      ) || availableOptions[0]
    );
  }, [availableOptions, draft.hour12, draft.period]);

  // Valid minute strings for currently selected Hour + AM/PM in 5-minute intervals (00 to 55)
  const activeMinuteStrings = useMemo(() => {
    if (!activeHourOption) return ['00', '15', '30', '45'];
    return activeHourOption.minutes.map((m) => String(m).padStart(2, '0'));
  }, [activeHourOption]);

  const handlePopupKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      confirmSelection();
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveColumn((prev) => (prev === 'hourPeriod' ? 'minute' : 'hourPeriod'));
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      if (activeColumn === 'hourPeriod' && availableOptions.length > 0) {
        const curIdx = availableOptions.findIndex(
          (opt) => opt.hour12 === draft.hour12 && opt.period === draft.period
        );
        const nextIdx =
          (curIdx !== -1 ? curIdx + delta : 0 + delta + availableOptions.length) %
          availableOptions.length;
        const nextOpt = availableOptions[nextIdx];
        const nextMinNum = nextOpt.minutes.includes(Number(draft.minute))
          ? Number(draft.minute)
          : nextOpt.minutes[0];
        setDraft({
          hour12: nextOpt.hour12,
          period: nextOpt.period,
          minute: String(nextMinNum).padStart(2, '0'),
        });
        scrollColumnToValue(hourPeriodColRef.current, `${nextOpt.hour12} ${nextOpt.period}`, 'smooth');
      } else if (activeColumn === 'minute' && activeMinuteStrings.length > 0) {
        const curMinStr = draft.minute;
        const curIdx = activeMinuteStrings.indexOf(curMinStr);
        const nextIdx =
          (curIdx !== -1 ? curIdx + delta : 0 + delta + activeMinuteStrings.length) %
          activeMinuteStrings.length;
        const nextMin = activeMinuteStrings[nextIdx];
        setDraft((prev) => ({ ...prev, minute: nextMin }));
        scrollColumnToValue(minuteColRef.current, nextMin, 'smooth');
      }
    }
  };

  const formattedDisplay = value
    ? formatTimePickerParts(parseTimePickerParts(value) || resolveInitialDraftParts(value, availableOptions, defaultDraftTime))
    : '';
  const draftFormatted = formatTimePickerParts(draft);
  const hasNoSlots = availableOptions.length === 0;

  return (
    <div className={`relative ${className}`}>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled || hasNoSlots}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openPicker}
        className={`w-full h-10 px-3.5 text-sm bg-white border rounded-lg flex items-center justify-between gap-2 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
          error ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
        } ${disabled || hasNoSlots ? 'opacity-60 cursor-not-allowed bg-slate-50' : 'cursor-pointer hover:border-slate-400'}`}
      >
        <span className={formattedDisplay ? 'text-slate-900 font-medium tracking-tight' : 'text-slate-400 tracking-wider'}>
          {hasNoSlots ? 'No available time slots' : formattedDisplay || placeholder}
        </span>
        <Clock className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {open &&
        !hasNoSlots &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label="Appointment time slot picker"
            tabIndex={-1}
            onKeyDown={handlePopupKeyDown}
            style={{
              position: 'fixed',
              top: popupPos.top,
              left: popupPos.left,
              width: popupPos.width,
              transform: popupPos.openUp ? 'translateY(-100%)' : undefined,
              zIndex: 120,
            }}
            className="bg-white border border-slate-300 rounded-md shadow-xl outline-none select-none"
          >
            {/* Two Columns: 1. Hour + AM/PM combined, 2. Available Minutes (00-55 in 5-min intervals) */}
            <div className="grid grid-cols-2 gap-2 p-2">
              {/* Column 1: Hour with AM/PM combined (e.g. 09 AM, 12 PM) */}
              <div
                ref={hourPeriodColRef}
                role="listbox"
                aria-label="Hour and AM or PM"
                onMouseEnter={() => setActiveColumn('hourPeriod')}
                className="relative h-[224px] max-h-[42vh] overflow-y-auto overscroll-contain touch-pan-y py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {availableOptions.map((opt) => {
                  const key = `${opt.hour12} ${opt.period}`;
                  const isSelected = draft.hour12 === opt.hour12 && draft.period === opt.period;
                  const isFocused = isSelected && activeColumn === 'hourPeriod';
                  return (
                    <button
                      key={key}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-time-key={key}
                      onClick={() => {
                        setActiveColumn('hourPeriod');
                        const firstMinStr = String(opt.minutes[0] ?? 0).padStart(2, '0');
                        const nextMin = opt.minutes.includes(Number(draft.minute))
                          ? draft.minute
                          : firstMinStr;
                        setDraft({
                          hour12: opt.hour12,
                          period: opt.period,
                          minute: nextMin,
                        });
                        scrollColumnToValue(hourPeriodColRef.current, key, 'smooth');
                      }}
                      className={`w-full h-8 flex items-center justify-center rounded-[4px] text-[15px] font-medium leading-none tabular-nums transition-colors cursor-pointer ${
                        isSelected
                          ? `bg-[#0066ff] text-white font-bold ${isFocused ? 'ring-2 ring-slate-900 ring-inset' : ''}`
                          : 'text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      {key}
                    </button>
                  );
                })}
              </div>

              {/* Column 2: Available Minutes for the selected Hour (00 to 55 in 5-min increments) */}
              <div
                ref={minuteColRef}
                role="listbox"
                aria-label="Minute"
                onMouseEnter={() => setActiveColumn('minute')}
                className="relative h-[224px] max-h-[42vh] overflow-y-auto overscroll-contain touch-pan-y py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {activeMinuteStrings.map((min) => {
                  const isSelected = draft.minute === min;
                  const isFocused = isSelected && activeColumn === 'minute';
                  return (
                    <button
                      key={min}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-time-key={min}
                      onClick={() => {
                        setActiveColumn('minute');
                        setDraft((prev) => ({ ...prev, minute: min }));
                        scrollColumnToValue(minuteColRef.current, min, 'smooth');
                      }}
                      className={`w-full h-8 flex items-center justify-center rounded-[4px] text-[15px] font-medium leading-none tabular-nums transition-colors cursor-pointer ${
                        isSelected
                          ? `bg-[#0066ff] text-white font-bold ${isFocused ? 'ring-2 ring-slate-900 ring-inset' : ''}`
                          : 'text-slate-900 hover:bg-slate-100'
                      }`}
                    >
                      {min}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Compact Confirmation Footer */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-slate-200 bg-slate-50/80 rounded-b-md">
              <span className="text-xs font-semibold text-slate-800 tabular-nums">
                Selected: {draftFormatted}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmSelection}
                  className="px-3 py-1 text-xs font-semibold text-white bg-[#0066ff] hover:bg-blue-700 rounded transition-colors cursor-pointer"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
