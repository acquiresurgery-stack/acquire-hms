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
  computeSourceWiseReportRows,
  computeTreatmentReportSummary,
  filterAppointmentsByDateRange,
  filterExactStatusQueue,
  filterHospitalQueue,
  formatCurrency,
  getHospitalCardCounts,
  getLocalIsoDate,
  isExactStatusMetricKey,
  normalizeIsoDateKey,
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
  exactStatusMetrics?: boolean;
  onViewAppointments?: () => void;
  onChangeTab?: (tab: HospitalTab) => void;
  onOpenBooking?: () => void;
  onViewAppointmentDetails?: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
  onFilteredAppointmentsChange?: (filtered: Appointment[], dateRangeLabel?: string) => void;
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
  exactStatusMetrics = false,
  onViewAppointments,
  onChangeTab,
  onOpenBooking,
  onViewAppointmentDetails,
  onAddPatientNote,
  onFilteredAppointmentsChange,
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
  const targetHospitalId = String(hospital.id || '').trim();
  const hospitalAppointments = useMemo(
    () => appointments.filter((a) => String(a.hospitalId || '').trim() === targetHospitalId),
    [appointments, targetHospitalId]
  );

  const hospitalDoctors = useMemo(
    () => doctors.filter((d) => String(d.hospitalId || '').trim() === targetHospitalId),
    [doctors, targetHospitalId]
  );

  const resolvedAllAppointments = allAppointmentsContext ?? hospitalAppointments;
  const todayDate = getLocalIsoDate();

  const overviewAppointments = useMemo(
    () => filterAppointmentsByDateRange(hospitalAppointments, overviewStartDate, overviewEndDate),
    [hospitalAppointments, overviewStartDate, overviewEndDate]
  );

  const getCardRecords = useMemo(() => {
    return (key: HospitalQueueCardFilter): Appointment[] => {
      if (key === 'today') {
        return overviewAppointments.filter((a) => normalizeIsoDateKey(a.appointmentDate) === todayDate);
      }
      if (exactStatusMetrics && isExactStatusMetricKey(key)) {
        return filterExactStatusQueue(overviewAppointments, key);
      }
      return filterHospitalQueue(overviewAppointments, key, todayDate);
    };
  }, [exactStatusMetrics, overviewAppointments, todayDate]);

  const cardCounts = useMemo(
    () => getHospitalCardCounts(overviewAppointments, todayDate),
    [overviewAppointments, todayDate]
  );

  const exactCardValue = (key: HospitalQueueCardFilter, fallback: number) =>
    exactStatusMetrics && isExactStatusMetricKey(key) ? getCardRecords(key).length : fallback;

  const kpiCards: Array<{
    key: HospitalQueueCardFilter;
    label: string;
    modalTitle?: string;
    statusHeading?: string;
    description: string;
    value: number;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    theme: KpiTheme;
  }> = [
    {
      key: 'Scheduled',
      label: 'Scheduled Appointments',
      description: 'Total booked appointments across all stages',
      value: cardCounts.Scheduled,
      icon: Clock,
      theme: 'violet',
    },
    {
      key: 'Arrived',
      label: 'Arrived Patients',
      description: 'Reached arrived stage and subsequent stages',
      value: cardCounts.Arrived,
      icon: UserCheck,
      theme: 'green',
    },
    {
      key: 'No Show',
      label: 'No-Show Patients',
      description: 'Patients in No-Show status',
      value: cardCounts['No Show'],
      icon: XCircle,
      theme: 'red',
    },
    {
      key: 'Medication Done',
      label: 'Total Medication',
      modalTitle: exactStatusMetrics ? 'Total Medication — Medication Done' : undefined,
      statusHeading: exactStatusMetrics ? 'Medication Done' : undefined,
      description: exactStatusMetrics
        ? 'Showing only patients currently in Medication Done status'
        : 'Patients marked as Medication Done',
      value: exactCardValue('Medication Done', cardCounts['Medication Done']),
      icon: ClipboardCheck,
      theme: 'teal',
    },
    {
      key: 'Surgery Recommended',
      label: 'Total Surgery Recommended',
      modalTitle: exactStatusMetrics ? 'Total Surgery Recommended' : undefined,
      statusHeading: exactStatusMetrics ? 'Surgery Recommended' : undefined,
      description: exactStatusMetrics
        ? 'Showing only patients currently in Surgery Recommended status'
        : 'Surgery recommended including subsequent stages',
      value: exactCardValue('Surgery Recommended', cardCounts['Surgery Recommended']),
      icon: Stethoscope,
      theme: 'orange',
    },
    {
      key: 'Package Proposal',
      label: 'Total Package Proposal',
      modalTitle: exactStatusMetrics ? 'Total Package Proposal — Package Done' : undefined,
      statusHeading: exactStatusMetrics ? 'Package Done / Package Proposal' : undefined,
      description: exactStatusMetrics
        ? 'Showing only patients currently in Package Proposal / Package Done status'
        : 'Package proposal including subsequent stages',
      value: exactCardValue('Package Proposal', cardCounts['Package Proposal']),
      icon: RefreshCw,
      theme: 'indigo',
    },
    {
      key: 'Surgery Scheduled',
      label: 'Total Surgery Scheduled',
      modalTitle: exactStatusMetrics ? 'Total Surgery Scheduled' : undefined,
      statusHeading: exactStatusMetrics ? 'Surgery Scheduled' : undefined,
      description: exactStatusMetrics
        ? 'Showing only patients currently in Surgery Scheduled status'
        : 'Confirmed operative theater cases',
      value: exactCardValue('Surgery Scheduled', cardCounts['Surgery Scheduled']),
      icon: Scissors,
      theme: 'cyan',
    },
    {
      key: 'Surgery Completed',
      label: 'Total Surgery',
      modalTitle: exactStatusMetrics ? 'Total Surgery Completed' : undefined,
      statusHeading: exactStatusMetrics ? 'Surgery Completed' : undefined,
      description: exactStatusMetrics
        ? 'Showing only patients currently in Surgery Completed status'
        : 'Surgery completed cases',
      value: exactCardValue('Surgery Completed', cardCounts['Surgery Completed']),
      icon: ShieldCheck,
      theme: 'emerald',
    },
    ...(exactStatusMetrics
      ? [
          {
            key: 'Surgery Cancelled' as HospitalQueueCardFilter,
            label: 'Surgery Cancelled',
            modalTitle: 'Surgery Cancelled',
            statusHeading: 'Surgery Cancelled',
            description: 'Showing only patients currently in Surgery Cancelled status',
            value: exactCardValue('Surgery Cancelled', cardCounts['Surgery Cancelled']),
            icon: XCircle,
            theme: 'red' as KpiTheme,
          },
        ]
      : []),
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

  useEffect(() => {
    onFilteredAppointmentsChange?.(overviewAppointments, activeDateRangeLabel);
  }, [onFilteredAppointmentsChange, overviewAppointments, activeDateRangeLabel]);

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
    ? getCardRecords(selectedOverviewCard)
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
            const cardRecords = getCardRecords(card.key);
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

      {/* Online & Offline Revenue Section */}
      <section aria-labelledby="revenue-section-heading" className="space-y-3.5">
        <div>
          <h2 id="revenue-section-heading" className="font-display text-base font-bold tracking-tight text-slate-900">
            Online &amp; Offline Revenue
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Realized revenue separated by online and offline payment channels
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Online Revenue</div>
            <div className="font-display text-2xl sm:text-[28px] font-bold text-emerald-700 tabular-nums mt-1.5">
              {formatCurrency(summaryCards.revenue.online)}
            </div>
            <p className="text-xs text-slate-500 mt-1">{summaryCards.revenue.onlineApts.length} completed surgical cases</p>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Offline Revenue</div>
            <div className="font-display text-2xl sm:text-[28px] font-bold text-blue-700 tabular-nums mt-1.5">
              {formatCurrency(summaryCards.revenue.offline)}
            </div>
            <p className="text-xs text-slate-500 mt-1">{summaryCards.revenue.offlineApts.length} completed surgical cases</p>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] border-l-4 border-l-blue-600">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Revenue</div>
            <div className="font-display text-2xl sm:text-[28px] font-bold text-slate-900 tabular-nums mt-1.5">
              {formatCurrency(summaryCards.revenue.total)}
            </div>
            <p className="text-xs text-slate-500 mt-1">Combined online &amp; offline revenue</p>
          </div>
        </div>
      </section>

      {/* Source-Wise Report Section */}
      <section aria-labelledby="source-wise-report-heading" className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="source-wise-report-heading" className="font-display text-base font-bold tracking-tight text-slate-900">
              Source-Wise Report
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Patient enquiries, arrivals, and surgical progression by lead source
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 tabular-nums">
              Total Sources: {sourceSummary.totalSources}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">Source Name</th>
                  <th className="py-3 px-4 text-center">Total Patients / Enquiries</th>
                  <th className="py-3 px-4 text-center">Arrived Patients</th>
                  <th className="py-3 px-4 text-center">Surgery Recommended</th>
                  <th className="py-3 px-4 text-center">Surgery Completed</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {computeSourceWiseReportRows(overviewAppointments).map((row) => (
                  <tr key={row.sourceName} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-900 flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${row.category === 'online' ? 'bg-emerald-500' : 'bg-blue-600'}`} />
                      <span>{row.sourceName}</span>
                    </td>
                    <td className="py-3 px-4 text-center font-bold text-slate-900 tabular-nums">{row.totalPatients}</td>
                    <td className="py-3 px-4 text-center font-semibold text-blue-700 tabular-nums">{row.arrivedCount}</td>
                    <td className="py-3 px-4 text-center font-semibold text-amber-700 tabular-nums">{row.surgeryRecommendedCount}</td>
                    <td className="py-3 px-4 text-center font-semibold text-emerald-700 tabular-nums">{row.surgeryCompletedCount}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveSourceModal({
                            title: `Source: ${row.sourceName}`,
                            subtitle: `Showing ${row.appointments.length} appointments for source "${row.sourceName}"`,
                            records: row.appointments,
                          })
                        }
                        className="h-7 px-3 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold transition-colors cursor-pointer"
                      >
                        View Records
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
          <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">Treatment Name</th>
                    <th className="py-3 px-4 text-center">Total Patients</th>
                    <th className="py-3 px-4 text-center">Arrived</th>
                    <th className="py-3 px-4 text-center">Surgery Recommended</th>
                    <th className="py-3 px-4 text-center">Surgery Completed</th>
                    <th className="py-3 px-4 text-right">Revenue</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {treatmentSummary.treatments.map((item) => (
                    <tr key={item.key} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        <div>{item.treatmentName}</div>
                        {item.department && <div className="text-[11px] text-slate-500 font-normal">{item.department}</div>}
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-slate-900 tabular-nums">{item.totalVisits}</td>
                      <td className="py-3 px-4 text-center font-semibold text-blue-700 tabular-nums">{item.arrivedCount}</td>
                      <td className="py-3 px-4 text-center font-semibold text-amber-700 tabular-nums">{item.surgeryRecommendedCount}</td>
                      <td className="py-3 px-4 text-center font-semibold text-emerald-700 tabular-nums">{item.surgeryCompletedCount}</td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-700 tabular-nums">{formatCurrency(item.totalRevenue)}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setActiveTreatmentModal({ key: item.key, metricFilter: 'all' })}
                          className="h-7 px-3 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold transition-colors cursor-pointer"
                        >
                          View Records
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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

        <OverviewCardModal
          open={selectedOverviewCard !== null}
          cardTitle={selectedCardMeta?.modalTitle || selectedCardMeta?.label || 'Overview Records'}
          cardDescription={selectedCardMeta?.description}
          statusHeading={selectedCardMeta?.statusHeading}
          hospitalName={hospital.name}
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
