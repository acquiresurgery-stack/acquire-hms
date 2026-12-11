import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  Clock,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type {
  Appointment,
  Department,
  Doctor,
  Hospital,
  HospitalTab,
  HospitalTreatment,
  Patient,
  UserRole,
} from '../types/hms';
import {
  classifyAppointmentSource,
  computeDashboardSummaryCards,
  computeSourceReportSummary,
  computeTreatmentReportSummary,
  filterAppointmentsByDateRange,
  filterHospitalQueue,
  formatCurrency,
  getHospitalCardCounts,
  getLocalIsoDate,
  type HospitalQueueCardFilter,
  type TreatmentMetricFilter,
} from '../utils/hmsLogic';
import { apiFetch } from '../utils/api';
import hospitalBannerImg from '../assets/images/hospital_exterior_banner_1795783451820.jpg';
import { KpiCard, type KpiTheme } from './KpiCard';
import { HospitalOverviewWidgets } from './HospitalOverviewWidgets';
import { UnifiedFilterPanel } from './UnifiedFilterPanel';
import { OverviewCardModal } from './modals/OverviewCardModal';
import { SourceReportModal } from './modals/SourceReportModal';
import { TreatmentReportModal } from './modals/TreatmentReportModal';

interface HospitalOverviewReportProps {
  hospital: Hospital;
  hospitals: Hospital[];
  departments?: Department[];
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  allAppointmentsContext?: Appointment[];
  currentUserRole: UserRole;
  showBanner?: boolean;
  onViewAppointments?: () => void;
  onChangeTab?: (tab: HospitalTab) => void;
  onOpenBooking?: () => void;
  onViewAppointmentDetails?: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
}

export const HospitalOverviewReport: React.FC<HospitalOverviewReportProps> = ({
  hospital,
  hospitals,
  departments,
  doctors,
  patients,
  appointments,
  allAppointmentsContext,
  currentUserRole,
  showBanner = true,
  onViewAppointments,
  onChangeTab,
  onOpenBooking,
  onViewAppointmentDetails,
  onAddPatientNote,
}) => {
  const [overviewStartDate, setOverviewStartDate] = useState('');
  const [overviewEndDate, setOverviewEndDate] = useState('');
  const [overviewFilterOpen, setOverviewFilterOpen] = useState(false);
  const [draftOverviewStartDate, setDraftOverviewStartDate] = useState('');
  const [draftOverviewEndDate, setDraftOverviewEndDate] = useState('');

  const [selectedOverviewCard, setSelectedOverviewCard] =
    useState<HospitalQueueCardFilter | null>(null);

  const [activeSourceModal, setActiveSourceModal] = useState<{
    title: string;
    subtitle?: string;
    records: Appointment[];
  } | null>(null);

  const [fetchedTreatments, setFetchedTreatments] = useState<HospitalTreatment[] | null>(null);
  const [activeTreatmentModal, setActiveTreatmentModal] = useState<{
    key: string;
    metricFilter: TreatmentMetricFilter;
  } | null>(null);

  const [bannerImgError, setBannerImgError] = useState(false);

  // Reset overview filters and popups whenever switching hospitals
  useEffect(() => {
    setOverviewStartDate('');
    setOverviewEndDate('');
    setOverviewFilterOpen(false);
    setDraftOverviewStartDate('');
    setDraftOverviewEndDate('');
    setSelectedOverviewCard(null);
    setActiveSourceModal(null);
    setActiveTreatmentModal(null);
    setFetchedTreatments(null);
    setBannerImgError(false);
  }, [hospital.id]);

  // Keep treatment list synchronized with the hospital's configured treatments endpoint
  useEffect(() => {
    let cancelled = false;
    setFetchedTreatments(null);

    const loadTreatments = async () => {
      try {
        const res = await apiFetch(`/api/hospitals/${encodeURIComponent(hospital.id)}/treatments`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data)) {
          setFetchedTreatments(data as HospitalTreatment[]);
        }
      } catch {
        // Silently fall back to hospital.treatments provided via props
      }
    };

    void loadTreatments();
    return () => {
      cancelled = true;
    };
  }, [hospital.id, hospital.treatments]);

  // Strictly scope all calculations and records by hospital.id
  const hospitalAppointments = useMemo(
    () => appointments.filter((a) => a.hospitalId === hospital.id),
    [appointments, hospital.id]
  );

  const hospitalDoctors = useMemo(
    () => doctors.filter((d) => d.hospitalId === hospital.id),
    [doctors, hospital.id]
  );

  const resolvedAllAppointments = allAppointmentsContext ?? hospitalAppointments;
  const todayDate = getLocalIsoDate();

  const overviewAppointments = useMemo(
    () => filterAppointmentsByDateRange(hospitalAppointments, overviewStartDate, overviewEndDate),
    [hospitalAppointments, overviewStartDate, overviewEndDate]
  );

  const cardCounts = useMemo(
    () => getHospitalCardCounts(overviewAppointments, todayDate),
    [overviewAppointments, todayDate]
  );

  const kpiCards: Array<{
    key: HospitalQueueCardFilter;
    label: string;
    description: string;
    value: number;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    theme: KpiTheme;
  }> = [
    {
      key: 'today',
      label: "Today's Total Bookings",
      description: 'All visits scheduled for today',
      value: cardCounts.today,
      icon: CalendarDays,
      theme: 'blue',
    },
    {
      key: 'Scheduled',
      label: 'Scheduled Appointments',
      description: 'Confirmed upcoming patient visits',
      value: cardCounts.Scheduled,
      icon: Clock,
      theme: 'violet',
    },
    {
      key: 'Arrived',
      label: 'Arrived Patients',
      description: 'Checked in at front desk',
      value: cardCounts.Arrived,
      icon: UserCheck,
      theme: 'green',
    },
    {
      key: 'Medication Done',
      label: 'Medication Done',
      description: 'Consultation & Rx completed',
      value: cardCounts['Medication Done'],
      icon: ClipboardCheck,
      theme: 'teal',
    },
    {
      key: 'Follow Up',
      label: 'Follow-up Cases',
      description: 'Scheduled post-visit reviews',
      value: cardCounts['Follow Up'],
      icon: RefreshCw,
      theme: 'orange',
    },
    {
      key: 'Surgery Scheduled',
      label: 'Surgery Scheduled',
      description: 'Confirmed operative theater cases',
      value: cardCounts['Surgery Scheduled'],
      icon: Scissors,
      theme: 'indigo',
    },
    {
      key: 'Surgery Completed',
      label: 'Surgery Completed',
      description: 'Post-op procedures concluded',
      value: cardCounts['Surgery Completed'],
      icon: ShieldCheck,
      theme: 'emerald',
    },
    {
      key: 'Cancelled',
      label: 'Cancelled Appointments',
      description: 'Closed or withdrawn bookings',
      value: cardCounts.Cancelled,
      icon: XCircle,
      theme: 'red',
    },
  ];

  const totalCount = overviewAppointments.length;
  const calcPct = (val: number) => (totalCount > 0 ? Math.round((val / totalCount) * 100) : 0);

  const hasOverviewDateFilter = overviewStartDate !== '' || overviewEndDate !== '';
  const activeOverviewFilterCount =
    (overviewStartDate !== '' ? 1 : 0) + (overviewEndDate !== '' ? 1 : 0);

  const activeDateRangeLabel = hasOverviewDateFilter
    ? overviewStartDate && overviewEndDate
      ? `${overviewStartDate} to ${overviewEndDate}`
      : overviewStartDate
        ? `From ${overviewStartDate}`
        : `Until ${overviewEndDate}`
    : undefined;

  const handleToggleOverviewFilter = () => {
    if (!overviewFilterOpen) {
      setDraftOverviewStartDate(overviewStartDate);
      setDraftOverviewEndDate(overviewEndDate);
    }
    setOverviewFilterOpen((prev) => !prev);
  };

  const handleApplyOverviewFilter = () => {
    let nextStart = draftOverviewStartDate;
    let nextEnd = draftOverviewEndDate;
    if (nextStart && nextEnd && nextStart > nextEnd) {
      [nextStart, nextEnd] = [nextEnd, nextStart];
    }
    setOverviewStartDate(nextStart);
    setOverviewEndDate(nextEnd);
    setDraftOverviewStartDate(nextStart);
    setDraftOverviewEndDate(nextEnd);
  };

  const handleClearOverviewFilter = () => {
    setOverviewStartDate('');
    setOverviewEndDate('');
    setDraftOverviewStartDate('');
    setDraftOverviewEndDate('');
  };

  const selectedCardMeta = selectedOverviewCard
    ? kpiCards.find((card) => card.key === selectedOverviewCard) || null
    : null;

  const selectedCardRecords = selectedOverviewCard
    ? filterHospitalQueue(overviewAppointments, selectedOverviewCard, todayDate)
    : [];

  const summaryCards = useMemo(
    () => computeDashboardSummaryCards(overviewAppointments),
    [overviewAppointments]
  );

  const sourceSummary = useMemo(
    () => computeSourceReportSummary(overviewAppointments),
    [overviewAppointments]
  );

  const resolvedTreatments = useMemo(
    () => fetchedTreatments ?? hospital.treatments ?? [],
    [fetchedTreatments, hospital.treatments]
  );

  const treatmentSummary = useMemo(
    () => computeTreatmentReportSummary(overviewAppointments, resolvedTreatments, hospital.id, patients),
    [overviewAppointments, resolvedTreatments, hospital.id, patients]
  );

  const activeTreatmentItem = useMemo(
    () =>
      activeTreatmentModal
        ? treatmentSummary.treatments.find((t) => t.key === activeTreatmentModal.key) || null
        : null,
    [activeTreatmentModal, treatmentSummary.treatments]
  );

  return (
    <div className="space-y-5">
      {/* Optional Hero Banner (Hospital Portal Overview) */}
      {showBanner && (
        <section
          aria-label="Hospital welcome banner"
          className="relative overflow-hidden rounded-2xl border border-blue-200/75 bg-[#d6e9ff] min-h-[164px] flex items-center shadow-[0_2px_8px_-2px_rgba(37,99,235,0.08)]"
        >
          {!bannerImgError && (
            <div className="pointer-events-none absolute inset-y-0 right-0 w-full md:w-[68%]">
              <img
                src={hospitalBannerImg}
                alt={`${hospital.name} exterior`}
                referrerPolicy="no-referrer"
                onError={() => setBannerImgError(true)}
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#d6e9ff] via-[#d6e9ff]/92 via-65% to-[#d6e9ff]/55 md:via-[#d6e9ff]/80 md:via-30% md:to-transparent" />
            </div>
          )}

          <div className="relative z-10 p-5 sm:px-8 sm:py-6 max-w-xl">
            <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-slate-900 leading-snug">
              Better Care. Healthier Tomorrow.
            </h2>
            <p className="text-xs sm:text-[13px] font-medium text-slate-700 mt-1">
              Advanced Healthcare · Trusted Doctors · Patient First
            </p>
            {onViewAppointments && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={onViewAppointments}
                  className="inline-flex items-center gap-2 h-10 px-4 sm:px-5 rounded-lg text-xs sm:text-[13px] font-semibold text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>View Appointments</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Hospital Operations Overview Cards */}
      <section aria-labelledby="hospital-operations-heading" className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="hospital-operations-heading"
                className="font-display text-base font-bold tracking-tight text-slate-900"
              >
                Hospital Operations Overview
              </h2>
              {activeDateRangeLabel && (
                <span
                  data-testid="overview-active-date-range"
                  className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md px-2 py-0.5 tabular-nums"
                >
                  {activeDateRangeLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Monitor daily appointments, patient arrivals, treatment progress, and surgical
              activity.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
            <UnifiedFilterPanel
              open={overviewFilterOpen}
              onToggle={handleToggleOverviewFilter}
              onClose={() => setOverviewFilterOpen(false)}
              onApply={handleApplyOverviewFilter}
              onReset={handleClearOverviewFilter}
              activeCount={activeOverviewFilterCount}
              title="Overview Date Range Filter"
              subtitle="Filter dashboard cards and summaries by appointment date"
              applyLabel="Apply Filter"
              resetLabel="Clear Filter"
              panelWidth={420}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="hospital-overview-start-date"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Start Date
                  </label>
                  <input
                    id="hospital-overview-start-date"
                    type="date"
                    value={draftOverviewStartDate}
                    onChange={(e) => setDraftOverviewStartDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="hospital-overview-end-date"
                    className="block text-xs font-bold text-slate-700"
                  >
                    End Date
                  </label>
                  <input
                    id="hospital-overview-end-date"
                    type="date"
                    value={draftOverviewEndDate}
                    onChange={(e) => setDraftOverviewEndDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
              </div>
            </UnifiedFilterPanel>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpiCards.map((card) => {
            const cardRecords =
              card.key === 'today'
                ? overviewAppointments.filter((a) => a.appointmentDate === todayDate)
                : filterHospitalQueue(overviewAppointments, card.key, todayDate);
            const onlineCount = cardRecords.filter(
              (a) => classifyAppointmentSource(a).category === 'online'
            ).length;
            const offlineCount = cardRecords.length - onlineCount;

            return (
              <KpiCard
                key={card.key}
                label={card.label}
                value={card.value}
                percentage={calcPct(card.value)}
                onlineCount={onlineCount}
                offlineCount={offlineCount}
                icon={card.icon}
                theme={card.theme}
                active={selectedOverviewCard === card.key}
                onClick={() => setSelectedOverviewCard(card.key)}
              />
            );
          })}
        </div>
      </section>

      {/* Analytics & Quick Actions Bento Row */}
      <HospitalOverviewWidgets
        appointments={overviewAppointments}
        todayDate={todayDate}
        onChangeTab={onChangeTab}
        onOpenBooking={onOpenBooking}
      />

      {/* Online & Offline Revenue + Source-Wise Report */}
      <div className="space-y-6 pt-2">
        <section aria-labelledby="summary-cards-heading" className="space-y-3.5">
          <div>
            <h2
              id="summary-cards-heading"
              className="font-display text-base font-bold tracking-tight text-slate-900"
            >
              Online &amp; Offline Revenue
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Realized revenue and surgical metrics by acquisition channel
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {/* 1. Package Proposals Card */}
            <button
              type="button"
              onClick={() =>
                setActiveSourceModal({
                  title: 'Package Proposals',
                  subtitle: 'Showing all active package proposal cases',
                  records: summaryCards.packageProposals.apts,
                })
              }
              className="group text-left bg-white border border-slate-200/90 hover:border-violet-300 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_8px_20px_-6px_rgba(139,92,246,0.15)] transition-all cursor-pointer flex flex-col justify-between gap-4"
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Package Proposals
                </div>
                <div className="font-display text-2xl sm:text-[28px] font-bold text-violet-800 tabular-nums mt-1.5 leading-none">
                  {formatCurrency(summaryCards.packageProposals.totalAmount)}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 w-full space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-medium">Online Amount:</span>
                  <span className="font-bold text-violet-900 tabular-nums">
                    {formatCurrency(summaryCards.packageProposals.onlineAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-medium">Offline Amount:</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {formatCurrency(summaryCards.packageProposals.offlineAmount)}
                  </span>
                </div>
              </div>
            </button>

            {/* 2. Total Surgeries Completed Card */}
            <button
              type="button"
              onClick={() =>
                setActiveSourceModal({
                  title: 'Total Surgeries Completed',
                  subtitle: 'Showing all completed operative cases contributing to revenue',
                  records: summaryCards.surgeriesCompleted.apts,
                })
              }
              className="group text-left bg-white border border-slate-200/90 hover:border-teal-300 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_8px_20px_-6px_rgba(20,184,166,0.15)] transition-all cursor-pointer flex flex-col justify-between gap-4"
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Total Surgeries Completed
                </div>
                <div className="font-display text-2xl sm:text-[28px] font-bold text-teal-700 tabular-nums mt-1.5 leading-none">
                  {formatCurrency(summaryCards.surgeriesCompleted.totalAmount)}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 w-full space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-medium">Online Amount:</span>
                  <span className="font-bold text-teal-800 tabular-nums">
                    {formatCurrency(summaryCards.surgeriesCompleted.onlineAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-medium">Offline Amount:</span>
                  <span className="font-bold text-blue-800 tabular-nums">
                    {formatCurrency(summaryCards.surgeriesCompleted.offlineAmount)}
                  </span>
                </div>
              </div>
            </button>

            {/* 3. Total Surgeries Cancelled Card */}
            <button
              type="button"
              onClick={() =>
                setActiveSourceModal({
                  title: 'Total Surgeries Cancelled',
                  subtitle: 'Showing all cancelled or lost surgical cases',
                  records: summaryCards.surgeriesCancelled.apts,
                })
              }
              className="group text-left bg-white border border-slate-200/90 hover:border-rose-300 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_8px_20px_-6px_rgba(244,63,94,0.15)] transition-all cursor-pointer flex flex-col justify-between gap-4"
            >
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Total Surgeries Cancelled
                </div>
                <div className="font-display text-2xl sm:text-[28px] font-bold text-rose-700 tabular-nums mt-1.5 leading-none">
                  {formatCurrency(summaryCards.surgeriesCancelled.totalAmount)}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 w-full space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-medium">Online Amount:</span>
                  <span className="font-bold text-rose-800 tabular-nums">
                    {formatCurrency(summaryCards.surgeriesCancelled.onlineAmount)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-medium">Offline Amount:</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {formatCurrency(summaryCards.surgeriesCancelled.offlineAmount)}
                  </span>
                </div>
              </div>
            </button>
          </div>
        </section>

        {/* Source-Wise Report Section */}
        <section aria-labelledby="source-wise-report-heading" className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id="source-wise-report-heading"
                className="font-display text-base font-bold tracking-tight text-slate-900"
              >
                Source-Wise Report
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Patient acquisition channels breakdown across offline and online sources
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 tabular-nums">
                Total Sources: {sourceSummary.totalSources}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Offline Sources Card */}
            <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-3">
                <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                  <span>Offline Sources</span>
                </h3>
                <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200/80 rounded-md px-2 py-0.5 tabular-nums">
                  Total Offline: {sourceSummary.totalOffline}
                </span>
              </div>

              <div className="space-y-2">
                {sourceSummary.offlineSources.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() =>
                      setActiveSourceModal({
                        title: `Offline Source: ${item.label}`,
                        subtitle: `Showing appointments attributed to offline channel "${item.label}"`,
                        records: item.appointments,
                      })
                    }
                    className="w-full flex items-center justify-between p-2.5 rounded-lg border border-slate-100 hover:border-blue-200 hover:bg-blue-50/40 transition-all text-left cursor-pointer group"
                  >
                    <span className="text-xs font-semibold text-slate-800 group-hover:text-blue-700 transition-colors">
                      {item.label}
                    </span>
                    <span className="text-xs font-bold text-slate-900 bg-slate-100 group-hover:bg-blue-100/70 group-hover:text-blue-800 px-2.5 py-1 rounded-md tabular-nums transition-colors">
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Online Sources Card */}
            <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-3">
                <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <span>Online Sources</span>
                </h3>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 rounded-md px-2 py-0.5 tabular-nums">
                  Total Online: {sourceSummary.totalOnline}
                </span>
              </div>

              <div className="space-y-2">
                {sourceSummary.onlineSources.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() =>
                      setActiveSourceModal({
                        title: `Online Source: ${item.label}`,
                        subtitle: `Showing appointments attributed to online channel "${item.label}"`,
                        records: item.appointments,
                      })
                    }
                    className="w-full flex items-center justify-between p-2.5 rounded-lg border border-slate-100 hover:border-emerald-200 hover:bg-emerald-50/40 transition-all text-left cursor-pointer group"
                  >
                    <span className="text-xs font-semibold text-slate-800 group-hover:text-emerald-700 transition-colors">
                      {item.label}
                    </span>
                    <span className="text-xs font-bold text-slate-900 bg-slate-100 group-hover:bg-emerald-100/70 group-hover:text-emerald-800 px-2.5 py-1 rounded-md tabular-nums transition-colors">
                      {item.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <SourceReportModal
          open={activeSourceModal !== null}
          title={activeSourceModal?.title || ''}
          subtitle={activeSourceModal?.subtitle}
          records={activeSourceModal?.records || []}
          allAppointments={resolvedAllAppointments}
          patients={patients}
          hospitals={hospitals}
          currentUserRole={currentUserRole}
          activeDateRangeLabel={activeDateRangeLabel}
          onClose={() => setActiveSourceModal(null)}
          onViewDetails={onViewAppointmentDetails}
          onAddPatientNote={onAddPatientNote}
        />

        {/* Treatment-Wise Report Section */}
        <section
          aria-labelledby="treatment-wise-report-heading"
          data-testid="treatment-wise-report-section"
          className="space-y-3.5 pt-2"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2
                id="treatment-wise-report-heading"
                className="font-display text-base font-bold tracking-tight text-slate-900"
              >
                Treatment-Wise Report
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Treatment volume, workflow progression, and completed surgical revenue across this
                hospital
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 shrink-0 tabular-nums">
              <span>
                Treatments:{' '}
                <strong className="text-slate-900">{treatmentSummary.treatments.length}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                Completed Revenue:{' '}
                <strong className="text-emerald-700">
                  {formatCurrency(treatmentSummary.totalRevenue)}
                </strong>
              </span>
            </div>
          </div>

          {treatmentSummary.treatments.length === 0 ? (
            <div className="bg-white border border-slate-200/90 rounded-xl p-8 text-center">
              <div className="w-10 h-10 mx-auto rounded-lg bg-slate-50 border border-slate-200 text-slate-400 flex items-center justify-center mb-2.5">
                <Stethoscope className="w-5 h-5" />
              </div>
              <p className="font-display text-sm font-bold text-slate-800">
                No treatments configured or recorded yet
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Configure treatments for this hospital or book appointments to view treatment-wise
                analytics.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {treatmentSummary.treatments.map((item) => {
                const arrivalPct =
                  item.totalVisits > 0
                    ? Math.round((item.arrivedCount / item.totalVisits) * 100)
                    : 0;
                const completionPct =
                  item.totalVisits > 0
                    ? Math.round((item.surgeryCompletedCount / item.totalVisits) * 100)
                    : 0;

                const stageMetrics: Array<{
                  filter: TreatmentMetricFilter;
                  label: string;
                  count: number;
                  accentClass: string;
                }> = [
                  {
                    filter: 'scheduled',
                    label: 'Total Scheduled',
                    count: item.scheduledCount,
                    accentClass: 'text-violet-700',
                  },
                  {
                    filter: 'arrived',
                    label: 'Total Arrived',
                    count: item.arrivedCount,
                    accentClass: 'text-blue-700',
                  },
                  {
                    filter: 'surgery_recommended',
                    label: 'Total Surgery Recommended',
                    count: item.surgeryRecommendedCount,
                    accentClass: 'text-amber-700',
                  },
                  {
                    filter: 'package_proposal',
                    label: 'Total Package Proposal',
                    count: item.packageProposalCount,
                    accentClass: 'text-indigo-700',
                  },
                  {
                    filter: 'surgery_scheduled',
                    label: 'Total Surgery Scheduled',
                    count: item.surgeryScheduledCount,
                    accentClass: 'text-cyan-700',
                  },
                  {
                    filter: 'surgery_completed',
                    label: 'Total Surgery Completed',
                    count: item.surgeryCompletedCount,
                    accentClass: 'text-emerald-700',
                  },
                ];

                return (
                  <article
                    key={item.key}
                    data-testid={`treatment-card-${item.key}`}
                    className="bg-white border border-slate-200/90 hover:border-blue-300 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_8px_20px_-6px_rgba(37,99,235,0.12)] transition-all flex flex-col justify-between gap-3.5"
                  >
                    {/* Card Header: Treatment Name + Total Revenue */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveTreatmentModal({ key: item.key, metricFilter: 'all' })
                          }
                          className="text-left font-display text-[15px] font-bold text-slate-900 hover:text-blue-700 transition-colors cursor-pointer leading-snug break-words"
                        >
                          {item.treatmentName}
                        </button>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {item.department ? `${item.department} · ` : ''}
                          {item.totalVisits} {item.totalVisits === 1 ? 'visit' : 'visits'}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setActiveTreatmentModal({
                            key: item.key,
                            metricFilter: 'surgery_completed',
                          })
                        }
                        title="View completed surgeries contributing to revenue"
                        className="text-right shrink-0 group cursor-pointer rounded-lg px-2 py-1 -mx-2 -my-1 hover:bg-emerald-50/70 transition-colors"
                      >
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 group-hover:text-emerald-700">
                          Total Revenue
                        </div>
                        <div className="font-display text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                          {formatCurrency(item.totalRevenue)}
                        </div>
                      </button>
                    </div>

                    {/* Workflow Stage Metrics */}
                    <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-x-3 gap-y-2">
                      {stageMetrics.map((metric) => (
                        <button
                          key={metric.filter}
                          type="button"
                          onClick={() =>
                            setActiveTreatmentModal({
                              key: item.key,
                              metricFilter: metric.filter,
                            })
                          }
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-slate-50 transition-colors cursor-pointer group"
                        >
                          <span className="text-[11.5px] font-medium text-slate-600 group-hover:text-slate-900 truncate">
                            {metric.label}
                          </span>
                          <span
                            className={`text-xs font-bold tabular-nums shrink-0 ${
                              metric.count > 0 ? metric.accentClass : 'text-slate-400'
                            }`}
                          >
                            {metric.count}
                          </span>
                        </button>
                      ))}
                    </div>

                    {/* Interactive Progress Chart Footer */}
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTreatmentModal({ key: item.key, metricFilter: 'all' })
                      }
                      aria-label={`View all ${item.treatmentName} records and stage distribution`}
                      className="pt-2.5 border-t border-slate-100 w-full text-left group cursor-pointer space-y-1.5"
                    >
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden relative">
                        <div
                          className="h-full bg-blue-200 transition-all duration-300"
                          style={{ width: `${arrivalPct}%` }}
                        />
                        <div
                          className="h-full bg-emerald-500 absolute inset-y-0 left-0 transition-all duration-300"
                          style={{ width: `${completionPct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                        <span>
                          {arrivalPct}% arrived · {completionPct}% completed
                        </span>
                        <span className="font-semibold text-blue-600 group-hover:text-blue-700 inline-flex items-center gap-1">
                          <span>View Records</span>
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <TreatmentReportModal
          open={activeTreatmentItem !== null}
          treatmentName={activeTreatmentItem?.treatmentName || ''}
          department={activeTreatmentItem?.department}
          records={activeTreatmentItem?.appointments || []}
          allAppointments={resolvedAllAppointments}
          patients={patients}
          hospitals={hospitals}
          scopedHospitalId={hospital.id}
          currentUserRole={currentUserRole}
          initialMetricFilter={activeTreatmentModal?.metricFilter || 'all'}
          activeDateRangeLabel={activeDateRangeLabel}
          onClose={() => setActiveTreatmentModal(null)}
          onViewDetails={onViewAppointmentDetails}
          onAddPatientNote={onAddPatientNote}
        />
      </div>

      <OverviewCardModal
        open={selectedOverviewCard !== null}
        mode="appointments"
        cardTitle={selectedCardMeta?.label || 'Overview Records'}
        cardDescription={selectedCardMeta?.description}
        records={selectedCardRecords}
        allAppointments={resolvedAllAppointments}
        patients={patients}
        hospitals={hospitals}
        departments={departments}
        doctors={hospitalDoctors}
        isAdmin={false}
        currentUserRole={currentUserRole}
        activeDateRangeLabel={activeDateRangeLabel}
        onClose={() => setSelectedOverviewCard(null)}
        onViewDetails={onViewAppointmentDetails}
        onAddPatientNote={onAddPatientNote}
      />
    </div>
  );
};
