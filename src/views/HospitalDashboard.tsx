import React, { useState, useMemo } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Clock,
  UserCheck,
  ClipboardCheck,
  RefreshCw,
  Scissors,
  ShieldCheck,
  XCircle,
  ShieldAlert,
} from 'lucide-react';
import type {
  Appointment,
  Doctor,
  Hospital,
  HospitalTab,
  Patient,
  Stats,
  UserAccount,
} from '../types/hms';
import {
  canAccessHospitalTab,
  canExportReports,
  canUserEditAppointment,
  getDefaultHospitalTabForRole,
  ROLE_LABELS,
} from '../utils/rbac';
import {
  classifyAppointmentSource,
  computeDashboardSummaryCards,
  computeSourceReportSummary,
  filterAppointmentsByDateRange,
  filterHospitalQueue,
  formatCurrency,
  getHospitalCardCounts,
  getLocalIsoDate,
  type HospitalQueueCardFilter,
  type MasterAdminPatientRow,
} from '../utils/hmsLogic';
import hospitalBannerImg from '../assets/images/hospital_exterior_banner_1795783451820.jpg';
import { KpiCard, type KpiTheme } from '../components/KpiCard';
import { HospitalOverviewWidgets } from '../components/HospitalOverviewWidgets';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { OverviewCardModal } from '../components/modals/OverviewCardModal';
import { SourceReportModal } from '../components/modals/SourceReportModal';
import { AppointmentTable } from '../components/AppointmentTable';
import { PendingFollowUpView } from './PendingFollowUpView';
import { OpdRegistryView } from './OpdRegistryView';
import { GlobalSearchAuditView } from './GlobalSearchAuditView';
import { PatientsDirectoryView } from './PatientsDirectoryView';
import { DoctorsDirectoryView } from './DoctorsDirectoryView';
import { ReportsView } from './ReportsView';
import { AdminArrivedPatientsView } from './AdminArrivedPatientsView';
import { AdminGlobalPatientRegistryView } from './AdminGlobalPatientRegistryView';
import { UsersPermissionsView } from './UsersPermissionsView';

interface HospitalDashboardProps {
  currentUser: UserAccount;
  activeTab: HospitalTab;
  onChangeTab: (tab: HospitalTab) => void;
  hospital: Hospital;
  hospitals: Hospital[];
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  stats: Stats;
  loading: boolean;
  onOpenBooking: (initialMobile?: string) => void;
  onOpenStatusModal: (apt: Appointment, targetStatus?: string) => void;
  onViewAppointmentDetails: (apt: Appointment) => void;
  onEditAppointment?: (apt: Appointment) => void;
  onViewPatientHistory: (patient: Patient | null) => void;
  onViewRegistryDetails: (patient: Patient | null, appointment: Appointment | null) => void;
  onEditRegistryRecord?: (
    mode: 'appointment' | 'patient',
    patient: Patient | null,
    appointment: Appointment | null
  ) => void;
  registryRefreshKey?: number;
  onQuickArrival: (apt: Appointment) => void;
  onCancelAppointment: (apt: Appointment) => void;
  onOpenTodayConfirmationPopup: () => void;
  onRescheduleAppointment: (apt: Appointment) => void;
  onMarkNotConfirmed: (apt: Appointment) => void;
  onMarkNotArrived: (apt: Appointment) => void;
  onScheduleRevisit: (patient: Patient | null, sourceApt?: Appointment | null) => void;
  onRefreshData: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onOpenAddDoctor: () => void;
  onOpenDoctorAvailability: (doctor: Doctor) => void;
  onExportCSV: (filtered: Appointment[]) => void;
  onRevisitArrived?: (row: MasterAdminPatientRow) => void;
}

export const HospitalDashboard: React.FC<HospitalDashboardProps> = ({
  currentUser,
  activeTab,
  onChangeTab,
  hospital,
  hospitals,
  doctors,
  patients,
  appointments,
  stats,
  loading,
  onOpenBooking,
  onOpenStatusModal,
  onViewAppointmentDetails,
  onEditAppointment,
  onViewPatientHistory,
  onViewRegistryDetails,
  onEditRegistryRecord,
  registryRefreshKey = 0,
  onQuickArrival,
  onCancelAppointment,
  onOpenTodayConfirmationPopup,
  onRescheduleAppointment,
  onMarkNotConfirmed,
  onMarkNotArrived,
  onScheduleRevisit,
  onRefreshData,
  onNotify,
  onOpenAddDoctor,
  onOpenDoctorAvailability,
  onExportCSV,
  onRevisitArrived,
}) => {
  // Dashboard Overview custom Date Range Filter state
  const [overviewStartDate, setOverviewStartDate] = useState('');
  const [overviewEndDate, setOverviewEndDate] = useState('');
  const [overviewFilterOpen, setOverviewFilterOpen] = useState(false);
  const [draftOverviewStartDate, setDraftOverviewStartDate] = useState('');
  const [draftOverviewEndDate, setDraftOverviewEndDate] = useState('');

  // Dashboard Overview Card popup state (popup-only; preserves Overview date range)
  const [selectedOverviewCard, setSelectedOverviewCard] =
    useState<HospitalQueueCardFilter | null>(null);

  const [activeSourceModal, setActiveSourceModal] = useState<{
    title: string;
    subtitle?: string;
    records: Appointment[];
  } | null>(null);

  const [bannerImgError, setBannerImgError] = useState(false);

  const hospitalAppointments = useMemo(
    () => appointments.filter((a) => a.hospitalId === hospital.id),
    [appointments, hospital.id]
  );

  const hospitalDoctors = useMemo(
    () => doctors.filter((d) => d.hospitalId === hospital.id),
    [doctors, hospital.id]
  );

  const todayDate = getLocalIsoDate();
  const isFrontDesk = currentUser.role === 'front_desk';

  const overviewAppointments = useMemo(
    () => filterAppointmentsByDateRange(hospitalAppointments, overviewStartDate, overviewEndDate),
    [hospitalAppointments, overviewStartDate, overviewEndDate]
  );

  const cardCounts = useMemo(
    () => getHospitalCardCounts(overviewAppointments, todayDate),
    [overviewAppointments, todayDate]
  );

  const hospitalPatients = useMemo(() => {
    const ids = new Set(hospitalAppointments.map((a) => a.patientId));
    const mobiles = new Set(hospitalAppointments.map((a) => a.patientMobile));
    return patients.filter((p) => ids.has(p.patientId) || mobiles.has(p.mobile));
  }, [patients, hospitalAppointments]);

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

  if (activeTab === 'overview') {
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

    return (
      <div className="space-y-5">
        {/* Hero Banner */}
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
            <div className="mt-4">
              <button
                type="button"
                onClick={() => onChangeTab('appointments')}
                className="inline-flex items-center gap-2 h-10 px-4 sm:px-5 rounded-lg text-xs sm:text-[13px] font-semibold text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>View Appointments</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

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
          onOpenBooking={() => onOpenBooking()}
        />

        {/* Four Restructured Summary Cards with Online/Offline Bottom Breakdown */}
        {(() => {
          const summaryCards = computeDashboardSummaryCards(overviewAppointments);
          const sourceSummary = computeSourceReportSummary(overviewAppointments);
          return (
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
                        <span className="font-bold text-violet-900 tabular-nums">{formatCurrency(summaryCards.packageProposals.onlineAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600">
                        <span className="font-medium">Offline Amount:</span>
                        <span className="font-bold text-slate-900 tabular-nums">{formatCurrency(summaryCards.packageProposals.offlineAmount)}</span>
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
                        <span className="font-bold text-teal-800 tabular-nums">{formatCurrency(summaryCards.surgeriesCompleted.onlineAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600">
                        <span className="font-medium">Offline Amount:</span>
                        <span className="font-bold text-blue-800 tabular-nums">{formatCurrency(summaryCards.surgeriesCompleted.offlineAmount)}</span>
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
                        <span className="font-bold text-rose-800 tabular-nums">{formatCurrency(summaryCards.surgeriesCancelled.onlineAmount)}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600">
                        <span className="font-medium">Offline Amount:</span>
                        <span className="font-bold text-slate-900 tabular-nums">{formatCurrency(summaryCards.surgeriesCancelled.offlineAmount)}</span>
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
                allAppointments={appointments}
                patients={patients}
                hospitals={hospitals}
                currentUserRole={currentUser.role}
                activeDateRangeLabel={activeDateRangeLabel}
                onClose={() => setActiveSourceModal(null)}
                onViewDetails={onViewAppointmentDetails}
              />
            </div>
          );
        })()}

        <OverviewCardModal
          open={selectedOverviewCard !== null}
          mode="appointments"
          cardTitle={selectedCardMeta?.label || 'Overview Records'}
          cardDescription={selectedCardMeta?.description}
          records={selectedCardRecords}
          allAppointments={appointments}
          patients={patients}
          hospitals={hospitals}
          doctors={hospitalDoctors}
          isAdmin={false}
          currentUserRole={currentUser.role}
          activeDateRangeLabel={activeDateRangeLabel}
          onClose={() => setSelectedOverviewCard(null)}
          onViewDetails={onViewAppointmentDetails}
        />
      </div>
    );
  }

  if (!canAccessHospitalTab(currentUser.role, activeTab)) {
    const fallbackTab = getDefaultHospitalTabForRole(currentUser.role);
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-8 text-center max-w-lg mx-auto my-8 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-600">
          {ROLE_LABELS[currentUser.role]} accounts do not have permission to view this section.
        </p>
        <button
          type="button"
          onClick={() => onChangeTab(fallbackTab)}
          className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors"
        >
          Return to Permitted Workspace
        </button>
      </div>
    );
  }

  if (activeTab === 'pending-followup') {
    return (
      <PendingFollowUpView
        appointments={hospitalAppointments}
        allAppointments={appointments}
        hospital={hospital}
        hospitals={hospitals}
        patients={patients}
        currentUserRole={currentUser.role}
        loading={loading}
        role="hospital"
        onOpenTodayPopup={onOpenTodayConfirmationPopup}
        onReschedule={onRescheduleAppointment}
        onNotConfirmed={onMarkNotConfirmed}
        onMarkArrived={onQuickArrival}
        onMarkNotArrived={onMarkNotArrived}
        onViewDetails={onViewAppointmentDetails}
        onSuccess={onRefreshData}
        onNotify={onNotify}
      />
    );
  }

  if (activeTab === 'opd-registry') {
    return (
      <OpdRegistryView
        hospital={hospital}
        appointments={hospitalAppointments}
        allAppointments={appointments}
        patients={patients}
        doctors={doctors}
        loading={loading}
        onUpdateStatus={onOpenStatusModal}
        onViewDetails={onViewAppointmentDetails}
        onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
        onScheduleRevisit={(pat, sourceApt) => onScheduleRevisit(pat, sourceApt)}
        onExportCSV={onExportCSV}
      />
    );
  }

  if (activeTab === 'global-search') {
    return (
      <GlobalSearchAuditView
        hospital={hospital}
        patients={patients}
        hospitalAppointments={hospitalAppointments}
        allAppointments={appointments}
        loading={loading}
        onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
        onViewAppointmentDetails={(apt) => onViewAppointmentDetails(apt)}
        onScheduleRevisit={(pat, sourceApt) => onScheduleRevisit(pat, sourceApt)}
        onCompleteRegistration={onQuickArrival}
      />
    );
  }

  if (activeTab === 'appointments') {
    return (
      <AppointmentTable
        appointments={appointments}
        hospitals={hospitals}
        doctors={doctors}
        loading={loading}
        isAdmin={false}
        isFrontDesk={isFrontDesk}
        scopedHospitalId={hospital.id}
        patients={patients}
        defaultDateFilter={todayDate}
        excludeOpdRegistered={true}
        excludeArrivedOrPostArrival={true}
        allAppointmentsForVisitType={appointments}
        canExport={canExportReports(currentUser.role)}
        canEditAppointment={(apt) => canUserEditAppointment(currentUser, apt)}
        onUpdateStatus={onOpenStatusModal}
        onViewDetails={onViewAppointmentDetails}
        onEditAppointment={onEditAppointment}
        onViewPatientHistory={(apt) => {
          const pat =
            patients.find(
              (p) => p.patientId === apt.patientId || p.mobile === apt.patientMobile
            ) || null;
          onViewPatientHistory(pat);
        }}
        onQuickArrival={onQuickArrival}
        onCancelAppointment={onCancelAppointment}
        onRescheduleAppointment={onRescheduleAppointment}
        onMarkNotArrived={onMarkNotArrived}
        onScheduleRevisit={(apt) => {
          const pat =
            patients.find(
              (p) => p.patientId === apt.patientId || p.mobile === apt.patientMobile
            ) || null;
          onScheduleRevisit(pat, apt);
        }}
        onExportCSV={onExportCSV}
        onBookNew={() => onOpenBooking()}
      />
    );
  }

  if (activeTab === 'registration') {
    return (
      <div className="space-y-5">
        <OpdRegistryView
          title="Patient Registration"
          subtitle="Synchronized registry of arrived and registered patients with real-time visit type, arrival date, lead source, and clinical status"
          hospital={hospital}
          appointments={hospitalAppointments}
          allAppointments={appointments}
          patients={patients}
          doctors={doctors}
          loading={loading}
          onUpdateStatus={onOpenStatusModal}
          onViewDetails={onViewAppointmentDetails}
          onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
          onScheduleRevisit={(pat, sourceApt) => onScheduleRevisit(pat, sourceApt)}
          onExportCSV={onExportCSV}
        />
      </div>
    );
  }

  if (activeTab === 'patients') {
    return (
      <PatientsDirectoryView
        patients={hospitalPatients}
        appointments={hospitalAppointments}
        loading={loading}
        onViewHistory={(pat) => onViewPatientHistory(pat)}
        onBookForPatient={(mobile) => onOpenBooking(mobile)}
        onScheduleRevisit={(pat) => onScheduleRevisit(pat, null)}
      />
    );
  }

  if (activeTab === 'doctors') {
    return (
      <DoctorsDirectoryView
        doctors={doctors}
        hospitals={hospitals}
        isAdmin={false}
        scopedHospitalId={hospital.id}
        loading={loading}
        onAddDoctor={onOpenAddDoctor}
        onUpdateAvailability={onOpenDoctorAvailability}
      />
    );
  }

  if (activeTab === 'arrived-patients') {
    return (
      <AdminArrivedPatientsView
        currentUser={currentUser}
        appointments={hospitalAppointments}
        patients={hospitalPatients}
        hospitals={[hospital]}
        scopedHospital={hospital}
        isFrontDesk={isFrontDesk}
        loading={loading}
        refreshVersion={registryRefreshKey}
        onViewDetails={onViewRegistryDetails}
        onEditRecord={
          onEditRegistryRecord
            ? (pat, apt) => onEditRegistryRecord('appointment', pat, apt)
            : undefined
        }
        onOpenStatusModal={onOpenStatusModal}
        onRefreshData={onRefreshData}
        onNotify={onNotify}
      />
    );
  }

  if (activeTab === 'global-patient-registry') {
    return (
      <AdminGlobalPatientRegistryView
        currentUser={currentUser}
        patients={hospitalPatients}
        appointments={hospitalAppointments}
        hospitals={[hospital]}
        scopedHospital={hospital}
        isFrontDesk={isFrontDesk}
        loading={loading}
        refreshVersion={registryRefreshKey}
        onViewDetails={onViewRegistryDetails}
        onEditRecord={
          onEditRegistryRecord
            ? (pat, apt) => onEditRegistryRecord('patient', pat, apt)
            : undefined
        }
        onRefreshData={onRefreshData}
        onScheduleRevisit={onScheduleRevisit}
        onRevisitArrived={onRevisitArrived}
      />
    );
  }

  if (activeTab === 'reports') {
    return (
      <ReportsView
        appointments={appointments}
        hospitals={hospitals}
        doctors={doctors}
        patients={patients}
        isAdmin={false}
        scopedHospitalId={hospital.id}
        currentUserRole={currentUser.role}
        onExportCSV={onExportCSV}
        onRefreshData={onRefreshData}
        onViewDetails={onViewAppointmentDetails}
      />
    );
  }

  return null;
};
