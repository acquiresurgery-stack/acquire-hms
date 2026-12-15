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
    // Ensure current user is present
    if (currentUser?.id && !map.has(currentUser.id)) {
      options.push({ value: String(currentUser.id), label: String(currentUser.name || currentUser.email || 'Current User'), sublabel: 'Current User' });
    }
    return options;
  }, [appointments, currentUser]);

  const selectedHospitalName = useMemo(() => {
    if (selectedHospitalId === 'All') return 'All Hospitals';
    return resolveHospitalName(selectedHospitalId, hospitals);
  }, [selectedHospitalId, hospitals]);

  const dateDisplayStr = useMemo(() => {
    const s = startDate.trim();
    const e = endDate.trim();
    if (!s && !e) return 'All Dates';
    if (!e || s === e) return s || todayStr;
    return `${s} to ${e}`;
  }, [startDate, endDate, todayStr]);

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
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[2px]"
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
        className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] flex flex-col overflow-hidden max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/75 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="sales-daily-report-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-tight"
              >
                Daily Calling & OPD Report
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {step === 'config'
                  ? 'Select hospital, sales staff, and date range to generate calling and OPD metrics.'
                  : 'Review, edit values, and share report with the Acquire OPD Team on WhatsApp.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {step === 'config' ? (
            <form onSubmit={handleGenerate} className="space-y-4">
              {/* Select Hospital */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Select Hospital <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  ariaLabel="Select hospital for report"
                  value={selectedHospitalId}
                  onChange={setSelectedHospitalId}
                  options={hospitalOptions}
                />
                <p className="text-[11px] text-slate-500">
                  Choose a specific hospital or select All Hospitals for a consolidated summary.
                </p>
              </div>

              {/* Select Sales Staff */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Select Sales Staff <span className="text-red-500">*</span>
                </label>
                <SearchableSelect
                  ariaLabel="Select sales staff for new bookings"
                  value={selectedStaffId}
                  onChange={setSelectedStaffId}
                  options={staffOptions}
                />
                <p className="text-[11px] text-slate-500">
                  Filter new OPD bookings (Scheduled OPD Count) created by the selected Sales staff member.
                </p>
              </div>

              {/* Date Range Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <label htmlFor="sales-report-start-date" className="block text-xs font-bold text-slate-700">
                    Start Date <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="sales-report-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full h-10 pl-9 pr-3 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sales-report-end-date" className="block text-xs font-bold text-slate-700">
                    End Date <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="sales-report-end-date"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full h-10 pl-9 pr-3 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Total Lead Calls Initial Input */}
              <div className="space-y-1.5 pt-1">
                <label htmlFor="sales-report-initial-calls" className="block text-xs font-bold text-slate-700">
                  Total Lead Calls Count (Optional initial value)
                </label>
                <div className="relative">
                  <Calculator className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="sales-report-initial-calls"
                    type="number"
                    min="0"
                    value={totalLeadCalls}
                    onChange={(e) => setTotalLeadCalls(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full h-10 pl-9 pr-3 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  You can also edit call counts and other metrics in the preview screen before sharing.
                </p>
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <FileText className="w-4 h-4" />
                  <span>Generate Report</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Metric Breakdown Inputs for Quick Editing */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    1. Lead Calls
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={totalLeadCalls}
                    onChange={(e) => setTotalLeadCalls(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full h-9 px-2.5 text-xs font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums text-center"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1" title="New Bookings Created">
                    2. Scheduled OPD (New)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={scheduledOpdCount}
                    onChange={(e) => setScheduledOpdCount(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full h-9 px-2.5 text-xs font-bold text-blue-700 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums text-center"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    3. OPD Arrived
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={opdArrivedCount}
                    onChange={(e) => setOpdArrivedCount(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full h-9 px-2.5 text-xs font-bold text-emerald-700 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums text-center"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    4. No Show
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={totalNoShowCount}
                    onChange={(e) => setTotalNoShowCount(Math.max(0, parseInt(e.target.value) || 0))}
                    className="w-full h-9 px-2.5 text-xs font-bold text-amber-700 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums text-center"
                  />
                </div>
              </div>

              {/* Formatted Report Preview / Editor */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <span>Report Text Preview</span>
                    {isEditingText && (
                      <span className="text-[10px] font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                        Custom Edit Mode
                      </span>
                    )}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingText(!isEditingText)}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer flex items-center gap-1"
                    >
                      <Edit3 className="w-3 h-3 text-slate-500" />
                      <span>{isEditingText ? 'Lock View' : 'Edit Text'}</span>
                    </button>
                    {isEditingText && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingText(false);
                          setCustomReportText(defaultFormattedText);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3 text-slate-500" />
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
                    className="w-full p-3.5 text-xs font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 leading-relaxed"
                  />
                ) : (
                  <div className="p-4 bg-slate-900 text-slate-100 rounded-xl font-mono text-xs whitespace-pre-wrap leading-relaxed shadow-inner border border-slate-800">
                    {reportMessageText}
                  </div>
                )}
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex items-start gap-2.5 text-xs text-blue-900">
                <Share2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">WhatsApp Group: Acquire OPD Team</p>
                  <p className="text-blue-700 mt-0.5">
                    Clicking Share on WhatsApp will open WhatsApp with this report prefilled. Please select the <strong>Acquire OPD Team</strong> group in WhatsApp to send.
                  </p>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-between gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setStep('config')}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Back to Filters
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer flex items-center gap-1.5"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <FileText className="w-4 h-4" />}
                    <span>{copied ? 'Copied to Clipboard' : 'Copy Text'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleWhatsAppShare}
                    className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <Send className="w-4 h-4" />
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
