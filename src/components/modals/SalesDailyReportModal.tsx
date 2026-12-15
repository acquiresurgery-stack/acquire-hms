import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Calendar,
  FileText,
  Share2,
  X,
  Check,
  Edit3,
  RotateCcw,
  Send,
  Calculator,
  UserCheck,
  Sparkles,
  PhoneCall,
  Clock,
  ChevronRight,
} from 'lucide-react';
import type { Appointment, Hospital, UserAccount } from '../../types/hms';
import {
  filterAppointmentsByDateRange,
  getLocalIsoDate,
  hasAppointmentReachedArrived,
  resolveHospitalName,
} from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';

interface SalesDailyReportModalProps {
  open: boolean;
  onClose: () => void;
  appointments: Appointment[];
  hospitals: Hospital[];
  currentUser: UserAccount;
}

function formatDateBadge(dateStr: string): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = months[parseInt(m, 10) - 1] || m;
  return `${d} ${monthName} ${y}`;
}

function formatDateRangeForReport(start: string, end: string): string {
  const s = start.trim();
  const e = end.trim();
  if (!s && !e) return 'All Dates';
  if (!e || s === e) return formatDateBadge(s);
  return `${formatDateBadge(s)} – ${formatDateBadge(e)}`;
}

export const SalesDailyReportModal: React.FC<SalesDailyReportModalProps> = ({
  open,
  onClose,
  appointments,
  hospitals,
  currentUser,
}) => {
  const todayStr = getLocalIsoDate(new Date());

  const [step, setStep] = useState<'config' | 'preview'>('config');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('All');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('All');
  const [startDate, setStartDate] = useState<string>(todayStr);
  const [endDate, setEndDate] = useState<string>(todayStr);

  // Report metric values (editable)
  const [totalLeadCalls, setTotalLeadCalls] = useState<number>(0);
  const [scheduledOpdCount, setScheduledOpdCount] = useState<number>(0);
  const [opdArrivedCount, setOpdArrivedCount] = useState<number>(0);
  const [totalNoShowCount, setTotalNoShowCount] = useState<number>(0);
  const [customReportText, setCustomReportText] = useState<string>('');
  const [isEditingText, setIsEditingText] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    setStep('config');
    setSelectedHospitalId(currentUser.hospitalId || 'All');
    setSelectedStaffId(currentUser.id ? String(currentUser.id) : 'All');
    setStartDate(todayStr);
    setEndDate(todayStr);
    setTotalLeadCalls(0);
    setCustomReportText('');
    setIsEditingText(false);
    setCopied(false);
  }, [open, todayStr, currentUser.hospitalId, currentUser.id]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const applyDatePreset = (preset: 'today' | 'yesterday' | 'last_7_days' | 'this_month') => {
    const now = new Date();
    const today = getLocalIsoDate(now);
    if (preset === 'today') {
      setStartDate(today);
      setEndDate(today);
    } else if (preset === 'yesterday') {
      const yest = new Date(now.getTime() - 86400000);
      const yestStr = getLocalIsoDate(yest);
      setStartDate(yestStr);
      setEndDate(yestStr);
    } else if (preset === 'last_7_days') {
      const past = new Date(now.getTime() - 6 * 86400000);
      setStartDate(getLocalIsoDate(past));
      setEndDate(today);
    } else if (preset === 'this_month') {
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, '0');
      setStartDate(`${y}-${m}-01`);
      setEndDate(today);
    }
  };

  const activeDatePreset = useMemo(() => {
    const now = new Date();
    const today = getLocalIsoDate(now);
    const yest = getLocalIsoDate(new Date(now.getTime() - 86400000));
    const past7 = getLocalIsoDate(new Date(now.getTime() - 6 * 86400000));
    const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

    if (startDate === today && endDate === today) return 'today';
    if (startDate === yest && endDate === yest) return 'yesterday';
    if (startDate === past7 && endDate === today) return 'last_7_days';
    if (startDate === monthStart && endDate === today) return 'this_month';
    return 'custom';
  }, [startDate, endDate]);

  const hospitalOptions = useMemo(
    () => [
      { value: 'All', label: 'All Hospitals', sublabel: 'Combined report across all locations' },
      ...hospitals.map((h) => ({
        value: h.id,
        label: h.name,
        sublabel: [h.code, h.address].filter(Boolean).join(' · '),
      })),
    ],
    [hospitals]
  );

  const staffOptions = useMemo(() => {
    const map = new Map<string, string>();
    appointments.forEach((apt) => {
      const uid = String(apt.bookedByUserId || apt.originalBookedByUserId || '').trim();
      const uname = String(apt.bookedBy || apt.originalBookedBy || '').trim();
      if (uid && uname) {
        map.set(uid, uname);
      }
    });
    const options = [
      { value: 'All', label: 'All Sales Staff / All Staff', sublabel: 'Include all bookings regardless of creator' },
    ];
    map.forEach((name, id) => {
      options.push({ value: id, label: name, sublabel: `ID: ${id}` });
    });
    if (currentUser?.id && !map.has(currentUser.id)) {
      options.push({
        value: String(currentUser.id),
        label: String(currentUser.name || currentUser.email || 'Current User'),
        sublabel: 'Current User',
      });
    }
    return options;
  }, [appointments, currentUser]);

  const selectedHospitalName = useMemo(() => {
    if (selectedHospitalId === 'All') return 'All Hospitals';
    return resolveHospitalName(selectedHospitalId, hospitals);
  }, [selectedHospitalId, hospitals]);

  const selectedStaffName = useMemo(() => {
    if (selectedStaffId === 'All') return 'All Sales Staff';
    const found = staffOptions.find((o) => o.value === selectedStaffId);
    return found ? found.label : selectedStaffId;
  }, [selectedStaffId, staffOptions]);

  const dateDisplayStr = useMemo(() => {
    return formatDateRangeForReport(startDate, endDate);
  }, [startDate, endDate]);

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();

    // 1. Filter appointments by hospital
    let scopedHosp = appointments;
    if (selectedHospitalId !== 'All') {
      scopedHosp = scopedHosp.filter((apt) => apt.hospitalId === selectedHospitalId);
    }

    // 2. Scheduled OPD Count (New Bookings created during date range based on createdAt, filtered by Sales staff)
    const cleanStart = startDate.trim();
    const cleanEnd = endDate.trim();
    const [effStart, effEnd] =
      cleanStart && cleanEnd && cleanStart > cleanEnd ? [cleanEnd, cleanStart] : [cleanStart, cleanEnd];

    const newBookings = scopedHosp.filter((apt) => {
      const createdTs = String(apt.createdAt || apt.bookingDate || '').trim().slice(0, 10);
      if (!createdTs) return false;
      if (effStart && createdTs < effStart) return false;
      if (effEnd && createdTs > effEnd) return false;

      // Filter by Sales staff ID if selected
      if (selectedStaffId && selectedStaffId !== 'All') {
        const bookerId = String(apt.bookedByUserId || apt.originalBookedByUserId || '').trim();
        if (bookerId && bookerId !== selectedStaffId) return false;
      }
      return true;
    });

    // Deduplicate by appointment ID
    const uniqueNewBookingsMap = new Map<string, Appointment>();
    newBookings.forEach((apt) => {
      if (apt.id) uniqueNewBookingsMap.set(apt.id, apt);
    });
    const scheduledCount = uniqueNewBookingsMap.size;

    // 3. OPD Arrived Count & No Show Count (based on appointment date range and hospital)
    const ranged = filterAppointmentsByDateRange(scopedHosp, startDate, endDate);
    const arrivedCount = ranged.filter(
      (apt) => apt.status === 'Arrived' || hasAppointmentReachedArrived(apt)
    ).length;
    const noShowCount = ranged.filter((apt) => apt.status === 'No Show').length;

    setScheduledOpdCount(scheduledCount);
    setOpdArrivedCount(arrivedCount);
    setTotalNoShowCount(noShowCount);
    if (totalLeadCalls === 0) {
      setTotalLeadCalls(0);
    }
    setStep('preview');
  };

  const defaultFormattedText = useMemo(() => {
    return [
      `DAILY CALLING & OPD`,
      ``,
      `Visited in Hospital Name: ${selectedHospitalName}`,
      `Date: ${dateDisplayStr}`,
      ``,
      `1. Total Lead Calls Count: ${totalLeadCalls}`,
      `2. Scheduled OPD Count: ${scheduledOpdCount}`,
      `3. OPD Arrived Count: ${opdArrivedCount}`,
      `4. Total No Show Count: ${totalNoShowCount}`,
    ].join('\n');
  }, [selectedHospitalName, dateDisplayStr, totalLeadCalls, scheduledOpdCount, opdArrivedCount, totalNoShowCount]);

  useEffect(() => {
    if (!isEditingText) {
      setCustomReportText(defaultFormattedText);
    }
  }, [defaultFormattedText, isEditingText]);

  const reportMessageText = isEditingText ? customReportText : defaultFormattedText;

  const handleWhatsAppShare = () => {
    const encoded = encodeURIComponent(reportMessageText);
    const url = `https://api.whatsapp.com/send?text=${encoded}`;
    window.open(url, '_blank');
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(reportMessageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // fallback
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-900/60 backdrop-blur-[2px] overflow-y-auto overscroll-contain"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sales-daily-report-modal-title"
        data-testid="sales-daily-report-modal"
        className="w-full max-w-lg md:max-w-xl lg:max-w-2xl bg-white border border-slate-200/90 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] flex flex-col overflow-hidden max-h-[calc(100dvh-1rem)] sm:max-h-[90vh] my-auto"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="sales-daily-report-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug truncate"
              >
                Daily Calling & OPD Report
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
                {step === 'config'
                  ? 'Select hospital, sales staff, and date range to calculate metrics.'
                  : 'Review, edit values, and share with Acquire OPD Team on WhatsApp.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 active:bg-slate-300/80 flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-5 md:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1 overscroll-contain">
          {step === 'config' ? (
            <form onSubmit={handleGenerate} className="space-y-4 sm:space-y-5">
              {/* Select Hospital */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Select Hospital</span>
                  <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  ariaLabel="Select hospital for report"
                  value={selectedHospitalId}
                  onChange={setSelectedHospitalId}
                  options={hospitalOptions}
                />
                <p className="text-[11px] text-slate-500">
                  Choose a specific hospital or select All Hospitals for consolidated metrics.
                </p>
              </div>

              {/* Select Sales Staff */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Select Sales Staff</span>
                  <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  ariaLabel="Select sales staff for new bookings"
                  value={selectedStaffId}
                  onChange={setSelectedStaffId}
                  options={staffOptions}
                />
                <p className="text-[11px] text-slate-500">
                  Filters Scheduled OPD Count (new bookings created by this sales staff member).
                </p>
              </div>

              {/* Date Range Selection & Quick Presets */}
              <div className="space-y-2.5 pt-1 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Select Date Range</span>
                    <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[11px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md tabular-nums">
                    {dateDisplayStr}
                  </span>
                </div>

                {/* Quick Date Presets */}
                <div className="flex flex-wrap gap-1.5 sm:gap-2" role="group" aria-label="Quick Date Presets">
                  <button
                    type="button"
                    onClick={() => applyDatePreset('today')}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer min-h-[34px] flex items-center justify-center ${
                      activeDatePreset === 'today'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 active:bg-slate-100'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('yesterday')}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer min-h-[34px] flex items-center justify-center ${
                      activeDatePreset === 'yesterday'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 active:bg-slate-100'
                    }`}
                  >
                    Yesterday
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('last_7_days')}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer min-h-[34px] flex items-center justify-center ${
                      activeDatePreset === 'last_7_days'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 active:bg-slate-100'
                    }`}
                  >
                    Last 7 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDatePreset('this_month')}
                    className={`px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer min-h-[34px] flex items-center justify-center ${
                      activeDatePreset === 'this_month'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 active:bg-slate-100'
                    }`}
                  >
                    This Month
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <label htmlFor="sales-report-start-date" className="block text-xs font-medium text-slate-600">
                      Start Date
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="sales-report-start-date"
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px]"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="sales-report-end-date" className="block text-xs font-medium text-slate-600">
                      End Date
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="sales-report-end-date"
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 min-h-[42px]"
                        required
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Total Lead Calls Initial Input */}
              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                <label htmlFor="sales-report-initial-calls" className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <PhoneCall className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Total Lead Calls Count (Manual Entry)</span>
                </label>
                <div className="relative">
                  <Calculator className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="sales-report-initial-calls"
                    type="number"
                    min="0"
                    value={totalLeadCalls}
                    onChange={(e) => setTotalLeadCalls(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums min-h-[42px]"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Enter number of calls made today or during this period. Default is 0.
                </p>
              </div>

              {/* Parameter Preview Chip */}
              <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3 text-xs text-slate-600 flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-700">Scope:</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-800 font-medium truncate max-w-[200px]">
                  {selectedHospitalName}
                </span>
                <span className="text-slate-400">·</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-800 font-medium">
                  {dateDisplayStr}
                </span>
                <span className="text-slate-400">·</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-800 font-medium truncate max-w-[180px]">
                  {selectedStaffName}
                </span>
              </div>

              <div className="pt-3 sm:pt-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 sm:gap-3 border-t border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 active:bg-slate-100 cursor-pointer text-center min-h-[42px] sm:min-h-0 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto px-5 py-2.5 sm:py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-lg shadow-xs cursor-pointer flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-0 transition-colors"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>Generate Report</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4 sm:space-y-5">
              {/* Summary Header Chips */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-slate-800">{selectedHospitalName}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-600 tabular-nums">{dateDisplayStr}</span>
                </div>
                <div className="text-[11px] text-slate-500 font-medium">
                  Staff: {selectedStaffName}
                </div>
              </div>

              {/* Metric Breakdown Cards (Mobile-friendly responsive grid) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Report Metrics (Editable)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                  {/* Metric 1: Lead Calls */}
                  <div className="bg-slate-50/90 border border-slate-200 p-2.5 sm:p-3 rounded-xl flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold text-slate-700 truncate">1. Lead Calls</span>
                        <span className="text-[9px] font-semibold bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded shrink-0">
                          Manual
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500 block mt-0.5">Calls made</span>
                    </div>
                    <div className="mt-2">
                      <input
                        type="number"
                        min="0"
                        value={totalLeadCalls}
                        onChange={(e) => setTotalLeadCalls(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full h-10 sm:h-9 px-2 text-xs sm:text-sm font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums text-center min-h-[40px] sm:min-h-0"
                      />
                    </div>
                  </div>

                  {/* Metric 2: Scheduled OPD */}
                  <div className="bg-blue-50/70 border border-blue-200/90 p-2.5 sm:p-3 rounded-xl flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold text-blue-950 truncate">2. Scheduled</span>
                        <span className="text-[9px] font-semibold bg-blue-200 text-blue-800 px-1.5 py-0.5 rounded shrink-0">
                          New
                        </span>
                      </div>
                      <span className="text-[10px] text-blue-700 block mt-0.5">New bookings</span>
                    </div>
                    <div className="mt-2">
                      <input
                        type="number"
                        min="0"
                        value={scheduledOpdCount}
                        onChange={(e) => setScheduledOpdCount(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full h-10 sm:h-9 px-2 text-xs sm:text-sm font-bold text-blue-700 bg-white border border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums text-center min-h-[40px] sm:min-h-0"
                      />
                    </div>
                  </div>

                  {/* Metric 3: OPD Arrived */}
                  <div className="bg-emerald-50/70 border border-emerald-200/90 p-2.5 sm:p-3 rounded-xl flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold text-emerald-950 truncate">3. Arrived</span>
                        <span className="text-[9px] font-semibold bg-emerald-200 text-emerald-800 px-1.5 py-0.5 rounded shrink-0">
                          Auto
                        </span>
                      </div>
                      <span className="text-[10px] text-emerald-700 block mt-0.5">Patient arrived</span>
                    </div>
                    <div className="mt-2">
                      <input
                        type="number"
                        min="0"
                        value={opdArrivedCount}
                        onChange={(e) => setOpdArrivedCount(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full h-10 sm:h-9 px-2 text-xs sm:text-sm font-bold text-emerald-700 bg-white border border-emerald-300 rounded-lg focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 tabular-nums text-center min-h-[40px] sm:min-h-0"
                      />
                    </div>
                  </div>

                  {/* Metric 4: No Show */}
                  <div className="bg-amber-50/70 border border-amber-200/90 p-2.5 sm:p-3 rounded-xl flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold text-amber-950 truncate">4. No Show</span>
                        <span className="text-[9px] font-semibold bg-amber-200 text-amber-800 px-1.5 py-0.5 rounded shrink-0">
                          Auto
                        </span>
                      </div>
                      <span className="text-[10px] text-amber-700 block mt-0.5">Marked no show</span>
                    </div>
                    <div className="mt-2">
                      <input
                        type="number"
                        min="0"
                        value={totalNoShowCount}
                        onChange={(e) => setTotalNoShowCount(Math.max(0, parseInt(e.target.value) || 0))}
                        className="w-full h-10 sm:h-9 px-2 text-xs sm:text-sm font-bold text-amber-700 bg-white border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600 tabular-nums text-center min-h-[40px] sm:min-h-0"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Formatted Report Preview / Editor */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <span>Report Text Preview</span>
                    {isEditingText && (
                      <span className="text-[10px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                        Custom Edit Mode
                      </span>
                    )}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsEditingText(!isEditingText)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 active:bg-slate-100 cursor-pointer flex items-center gap-1 transition-colors min-h-[30px]"
                    >
                      <Edit3 className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>{isEditingText ? 'Lock View' : 'Edit Text'}</span>
                    </button>
                    {isEditingText && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingText(false);
                          setCustomReportText(defaultFormattedText);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 active:bg-slate-100 cursor-pointer flex items-center gap-1 transition-colors min-h-[30px]"
                      >
                        <RotateCcw className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                {isEditingText ? (
                  <textarea
                    rows={8}
                    value={customReportText}
                    onChange={(e) => setCustomReportText(e.target.value)}
                    className="w-full p-3 sm:p-3.5 text-xs font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 leading-relaxed min-h-[140px] sm:min-h-[160px] resize-y break-words"
                  />
                ) : (
                  <div className="p-3.5 sm:p-4 bg-slate-900 text-slate-100 rounded-xl font-mono text-xs whitespace-pre-wrap break-words leading-relaxed shadow-inner border border-slate-800 overflow-x-hidden select-text max-h-[220px] sm:max-h-[260px] overflow-y-auto">
                    {reportMessageText}
                  </div>
                )}
              </div>

              {/* WhatsApp Group Notification Info */}
              <div className="bg-emerald-50/80 border border-emerald-200/90 rounded-xl p-3 sm:p-3.5 flex items-start gap-2.5 sm:gap-3 text-xs text-emerald-950">
                <Share2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold text-emerald-900">WhatsApp Group: Acquire OPD Team</p>
                  <p className="text-emerald-800 text-[11px] sm:text-xs mt-0.5 leading-normal">
                    Clicking Share on WhatsApp opens WhatsApp with this report prefilled. Select the <strong>Acquire OPD Team</strong> group to send.
                  </p>
                </div>
              </div>

              {/* Responsive Footer Action Buttons */}
              <div className="pt-3 sm:pt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 border-t border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => setStep('config')}
                  className="w-full sm:w-auto order-3 sm:order-1 px-4 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 active:bg-slate-100 cursor-pointer text-center min-h-[42px] sm:min-h-0 transition-colors"
                >
                  Back to Filters
                </button>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto order-1 sm:order-2">
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="w-full sm:w-auto px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 active:bg-slate-100 cursor-pointer flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-0 transition-colors"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600 shrink-0" /> : <FileText className="w-4 h-4 shrink-0" />}
                    <span>{copied ? 'Copied to Clipboard' : 'Copy Text'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleWhatsAppShare}
                    className="w-full sm:w-auto px-5 py-2.5 sm:py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 rounded-lg shadow-sm cursor-pointer flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 transition-colors"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>Share on WhatsApp</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
