import React, { useState, useMemo } from 'react';
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  IndianRupee,
  Package,
  Stethoscope,
  UserCheck,
  StickyNote,
  Eye,
} from 'lucide-react';
import type { Appointment, Department, Doctor, Hospital, Patient, UserRole } from '../types/hms';
import { SOURCE_LIST, STATUS_LIST } from '../types/hms';
import {
  computeClinicalWorkflowReport,
  computeDepartmentVolumeReport,
  computeDoctorVolumeReport,
  computeHospitalReportMetrics,
  computeLeadStatusSummary,
  computeSurgeryFinancialSummary,
  formatCurrency,
  getLeadStatus,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  HOSPITAL_REPORT_CARDS,
  resolveRecordSource,
  type ReportCardKey,
} from '../utils/hmsLogic';
import { AcquireLogo } from '../components/AcquireLogo';
import { SearchableSelect } from '../components/SearchableSelect';
import { StatusBadge } from '../components/StatusBadge';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { ReportRecordsModal } from '../components/modals/ReportRecordsModal';
import { ActionMenu } from '../components/ActionMenu';

interface ReportsViewProps {
  appointments: Appointment[];
  hospitals: Hospital[];
  departments?: Department[];
  doctors?: Doctor[];
  patients?: Patient[];
  isAdmin: boolean;
  scopedHospitalId?: string;
  currentUserRole?: UserRole;
  onExportCSV: (filtered: Appointment[]) => void;
  onRefreshData?: () => Promise<void> | void;
  onViewDetails?: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
}

const REPORT_CARD_VISUALS: Record<
  ReportCardKey,
  {
    Icon: React.ComponentType<{ className?: string }>;
    iconBox: string;
    accentText: string;
    hoverBorder: string;
  }
> = {
  scheduled: {
    Icon: CalendarClock,
    iconBox: 'bg-sky-50 border-sky-200/80 text-sky-700',
    accentText: 'text-sky-700',
    hoverBorder: 'hover:border-sky-300',
  },
  arrived: {
    Icon: UserCheck,
    iconBox: 'bg-emerald-50 border-emerald-200/80 text-emerald-700',
    accentText: 'text-emerald-700',
    hoverBorder: 'hover:border-emerald-300',
  },
  surgery_scheduled: {
    Icon: CalendarCheck,
    iconBox: 'bg-indigo-50 border-indigo-200/80 text-indigo-700',
    accentText: 'text-indigo-700',
    hoverBorder: 'hover:border-indigo-300',
  },
  surgery_completed: {
    Icon: CheckCircle2,
    iconBox: 'bg-teal-50 border-teal-200/80 text-teal-700',
    accentText: 'text-teal-700',
    hoverBorder: 'hover:border-teal-300',
  },
  surgery_recommended: {
    Icon: ClipboardCheck,
    iconBox: 'bg-amber-50 border-amber-200/80 text-amber-700',
    accentText: 'text-amber-700',
    hoverBorder: 'hover:border-amber-300',
  },
  package_proposal: {
    Icon: Package,
    iconBox: 'bg-violet-50 border-violet-200/80 text-violet-700',
    accentText: 'text-violet-700',
    hoverBorder: 'hover:border-violet-300',
  },
};

const PROGRESS_BAR_COLOR: Record<string, string> = {
  Arrived: 'bg-emerald-600',
  'Not Arrived': 'bg-rose-600',
  'No Show': 'bg-stone-500',
  'Medication Done': 'bg-teal-600',
  'Package Proposal': 'bg-violet-600',
  'Surgery Scheduled': 'bg-indigo-600',
  'Follow-Up Surgery': 'bg-amber-600',
  'Surgery Cancelled': 'bg-rose-600',
  'Surgery Completed': 'bg-green-600',
  Scheduled: 'bg-sky-600',
  'Follow Up': 'bg-orange-500',
  Revisit: 'bg-cyan-600',
};

export const ReportsView: React.FC<ReportsViewProps> = ({
  appointments,
  hospitals,
  departments,
  doctors = [],
  patients = [],
  isAdmin,
  scopedHospitalId,
  currentUserRole,
  onExportCSV,
  onRefreshData,
  onViewDetails,
  onAddPatientNote,
}) => {
  const [hospitalFilter, setHospitalFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('All Sources');
  const [stageFilter, setStageFilter] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Selected card for interactive filtered report popup
  const [activeReportCard, setActiveReportCard] = useState<ReportCardKey | null>(null);

  // Unified Filter Panel state & draft controls
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftHospital, setDraftHospital] = useState('All');
  const [draftSource, setDraftSource] = useState('All Sources');
  const [draftStage, setDraftStage] = useState('All');
  const [draftStartDate, setDraftStartDate] = useState('');
  const [draftEndDate, setDraftEndDate] = useState('');

  const effectiveHospitalScope = isAdmin
    ? hospitalFilter !== 'All'
      ? hospitalFilter
      : undefined
    : scopedHospitalId;

  const filtered = useMemo(() => {
    return appointments.filter((a) => {
      if (!isAdmin && scopedHospitalId && a.hospitalId !== scopedHospitalId) return false;
      if (isAdmin && hospitalFilter !== 'All' && a.hospitalId !== hospitalFilter) return false;
      if (sourceFilter !== 'All Sources' && a.bookingSource !== sourceFilter) return false;
      if (stageFilter !== 'All' && a.status !== stageFilter) return false;
      if (startDate && a.appointmentDate < startDate) return false;
      if (endDate && a.appointmentDate > endDate) return false;
      return true;
    });
  }, [appointments, isAdmin, scopedHospitalId, hospitalFilter, sourceFilter, stageFilter, startDate, endDate]);

  const reportMetrics = useMemo(() => computeHospitalReportMetrics(filtered), [filtered]);
  const workflowReport = useMemo(() => computeClinicalWorkflowReport(filtered), [filtered]);
  const surgerySummary = useMemo(() => computeSurgeryFinancialSummary(filtered), [filtered]);
  const leadSummary = useMemo(() => computeLeadStatusSummary(filtered), [filtered]);
  const departmentVolume = useMemo(() => computeDepartmentVolumeReport(filtered), [filtered]);
  const doctorVolume = useMemo(
    () => computeDoctorVolumeReport(filtered, doctors, effectiveHospitalScope),
    [filtered, doctors, effectiveHospitalScope]
  );

  const workflowActionRecords = useMemo(
    () =>
      filtered.filter(
        (a) =>
          a.status === 'Package Proposal' ||
          a.status === 'Surgery Completed' ||
          a.status === 'Surgery Cancelled' ||
          a.packageAmount != null ||
          Boolean(a.packageRemarks) ||
          Boolean(a.cancellationReason) ||
          getLeadStatus(a) === 'Closed'
      ),
    [filtered]
  );

  const maxDeptPatients = Math.max(1, ...departmentVolume.map((d) => d.totalPatients));
  const maxDocPatients = Math.max(1, ...doctorVolume.map((d) => d.totalPatients));

  const activeFilterCount =
    (isAdmin && hospitalFilter !== 'All' ? 1 : 0) +
    (sourceFilter !== 'All Sources' ? 1 : 0) +
    (stageFilter !== 'All' ? 1 : 0) +
    (startDate !== '' ? 1 : 0) +
    (endDate !== '' ? 1 : 0);

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftHospital(hospitalFilter);
      setDraftSource(sourceFilter);
      setDraftStage(stageFilter);
      setDraftStartDate(startDate);
      setDraftEndDate(endDate);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    if (isAdmin) {
      setHospitalFilter(draftHospital);
    }
    setSourceFilter(draftSource);
    setStageFilter(draftStage);
    setStartDate(draftStartDate);
    setEndDate(draftEndDate);
  };

  const handleResetFilters = () => {
    setHospitalFilter('All');
    setSourceFilter('All Sources');
    setStageFilter('All');
    setStartDate('');
    setEndDate('');
    setDraftHospital('All');
    setDraftSource('All Sources');
    setDraftStage('All');
    setDraftStartDate('');
    setDraftEndDate('');
  };

  return (
    <div className="space-y-5">
      {/* Unified Filter & Export Bar */}
      <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <AcquireLogo className="h-9 sm:h-10 w-auto max-w-[130px] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-[15px] font-bold text-slate-900">
              Clinical &amp; Financial Analytics Reports
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Analyzing <strong className="text-slate-800 tabular-nums">{filtered.length}</strong>{' '}
              matching appointment records across care stages, departments, and physicians.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <UnifiedFilterPanel
            open={filterPanelOpen}
            onToggle={handleToggleFilterPanel}
            onClose={() => setFilterPanelOpen(false)}
            onApply={handleApplyFilters}
            onReset={handleResetFilters}
            activeCount={activeFilterCount}
            title="Analytics & Reports Filters"
            subtitle="Filter clinical and financial report tables by date range, patient stage, source, and hospital"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label htmlFor="report-start" className="block text-xs font-bold text-slate-700">
                  From Date
                </label>
                <input
                  id="report-start"
                  type="date"
                  value={draftStartDate}
                  onChange={(e) => setDraftStartDate(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="report-end" className="block text-xs font-bold text-slate-700">
                  To Date
                </label>
                <input
                  id="report-end"
                  type="date"
                  value={draftEndDate}
                  onChange={(e) => setDraftEndDate(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Patient Stage
                </label>
                <SearchableSelect
                  ariaLabel="Patient Stage"
                  value={draftStage}
                  onChange={setDraftStage}
                  options={[
                    { value: 'All', label: 'All Statuses' },
                    ...STATUS_LIST.map((stage) => ({ value: stage, label: stage })),
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Source
                </label>
                <SearchableSelect
                  ariaLabel="Source"
                  value={draftSource}
                  onChange={setDraftSource}
                  options={[
                    { value: 'All Sources', label: 'All Sources' },
                    ...SOURCE_LIST.map((src) => ({ value: src, label: src })),
                  ]}
                />
              </div>

              {isAdmin && (
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Hospital Scope
                  </label>
                  <SearchableSelect
                    ariaLabel="Hospital Scope"
                    value={draftHospital}
                    onChange={setDraftHospital}
                    options={[
                      { value: 'All', label: 'All Hospitals' },
                      ...hospitals.map((h) => ({ value: h.id, label: h.name })),
                    ]}
                  />
                </div>
              )}
            </div>
          </UnifiedFilterPanel>

          <button
            type="button"
            onClick={() => onExportCSV(filtered)}
            className="h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({filtered.length})</span>
          </button>
        </div>
      </div>

      {/* Total Revenue Summary Section (Strictly Completed Surgeries Final Amount) */}
      <section
        aria-labelledby="reports-total-revenue-heading"
        data-testid="total-revenue-section"
        className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
            <IndianRupee className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2
              id="reports-total-revenue-heading"
              className="font-display text-sm font-bold text-slate-900 leading-tight"
            >
              Total Revenue
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Sum of final discharge amounts from{' '}
              <strong className="font-semibold text-slate-700 tabular-nums">
                {reportMetrics.completedRevenueCount}
              </strong>{' '}
              completed {reportMetrics.completedRevenueCount === 1 ? 'surgery' : 'surgeries'}
              <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
              <span>Excludes package proposals, scheduled estimates, cancelled &amp; lost cases</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between md:justify-end gap-4 shrink-0">
          <div className="md:text-right">
            <div
              data-testid="reports-total-revenue"
              className="font-display text-2xl sm:text-[28px] font-bold text-emerald-700 tabular-nums tracking-tight leading-none"
            >
              {formatCurrency(reportMetrics.totalRevenue)}
            </div>
            <div className="text-[11.5px] font-medium text-slate-500 mt-1">
              Realized Surgical Revenue (INR)
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveReportCard('surgery_completed')}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200/90 hover:bg-emerald-100/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>View Completed</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Six Interactive Workflow Report Cards */}
      <section aria-labelledby="hospital-report-cards-heading">
        <div className="flex items-center justify-between gap-2 mb-3 px-0.5">
          <div>
            <h2
              id="hospital-report-cards-heading"
              className="font-display text-sm font-bold text-slate-900"
            >
              Workflow Stage Reports
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any report card to inspect filtered patient records, refine criteria, and refresh live data
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {HOSPITAL_REPORT_CARDS.map((card) => {
            const visual = REPORT_CARD_VISUALS[card.key];
            const Icon = visual.Icon;
            const count = reportMetrics.counts[card.key];

            return (
              <button
                key={card.key}
                type="button"
                onClick={() => setActiveReportCard(card.key)}
                data-testid={`report-card-${card.key}`}
                className={`group text-left bg-white border border-slate-200/90 ${visual.hoverBorder} rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:shadow-[0_8px_22px_-8px_rgba(15,23,42,0.12)] transition-all duration-150 flex flex-col justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/30 cursor-pointer`}
              >
                <div className="flex items-start justify-between gap-3 w-full">
                  <div className="min-w-0">
                    <div className="font-display text-[13.5px] font-bold text-slate-800 leading-snug">
                      {card.title}
                    </div>
                    <div
                      data-testid={`report-card-count-${card.key}`}
                      className="font-display text-2xl sm:text-[28px] font-bold text-slate-900 tabular-nums mt-2 leading-none"
                    >
                      {count}
                    </div>
                  </div>
                  <div
                    className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${visual.iconBox}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 w-full">
                  <span className="text-xs text-slate-500 truncate" title={card.description}>
                    {card.description}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${visual.accentText} whitespace-nowrap shrink-0`}
                  >
                    <span>View</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 1. Clinical Workflow Breakdown */}
      <section
        aria-labelledby="clinical-workflow-heading"
        className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="clinical-workflow-heading"
                className="font-display text-[15px] font-bold text-slate-900 leading-tight"
              >
                Clinical Workflow Breakdown
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Patient stage counts and revenue generated across care stages
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-right tabular-nums">
            <div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Total Patients
              </div>
              <div className="font-display text-base font-bold text-slate-900">
                {workflowReport.totalPatients}
              </div>
            </div>
            <div className="hidden sm:block h-8 w-px bg-slate-200" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Closed / Open Leads
              </div>
              <div
                data-testid="closed-open-leads-summary"
                className="font-display text-base font-bold text-slate-900"
              >
                <span className="text-emerald-700">{leadSummary.closedLeads}</span>
                <span className="text-slate-400 font-normal mx-1">/</span>
                <span className="text-slate-700">{leadSummary.openLeads}</span>
              </div>
            </div>
            <div className="hidden sm:block h-8 w-px bg-slate-200" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Package Proposals
              </div>
              <div
                data-testid="total-surgery-budget"
                className="font-display text-base font-bold text-violet-800"
              >
                {formatCurrency(surgerySummary.totalSurgeryBudget)}
              </div>
            </div>
            <div className="hidden sm:block h-8 w-px bg-slate-200" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Final Surgery Total
              </div>
              <div
                data-testid="final-surgery-total"
                className="font-display text-base font-bold text-teal-700"
              >
                {formatCurrency(surgerySummary.totalFinalSurgeryAmount)}
              </div>
            </div>
            <div className="hidden sm:block h-8 w-px bg-slate-200" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Overall Revenue
              </div>
              <div
                data-testid="overall-total-revenue"
                className="font-display text-base font-bold text-emerald-700"
              >
                {formatCurrency(workflowReport.totalRevenue)}
              </div>
            </div>
          </div>
        </div>

        <div className="hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse">
            <thead>
              <tr>
                <th className="py-3.5 px-3 sm:px-5 whitespace-nowrap sm:min-w-[210px]">
                  Patient Stage
                </th>
                <th className="hidden sm:table-cell py-3.5 px-4 whitespace-nowrap min-w-[180px]">
                  Stage Share
                </th>
                <th className="py-3.5 px-2 sm:px-4 text-right whitespace-nowrap sm:w-[130px]">
                  <span className="sm:hidden">Count</span>
                  <span className="hidden sm:inline">Patient Count</span>
                </th>
                <th className="py-3.5 px-3 sm:px-5 text-right whitespace-nowrap sm:w-[160px]">
                  <span className="sm:hidden">Revenue</span>
                  <span className="hidden sm:inline">Revenue Generated</span>
                </th>
              </tr>
            </thead>
            <tbody className="text-[13px]">
              {workflowReport.stages.map((stage) => (
                <tr
                  key={stage.status}
                  className="transition-colors duration-150"
                >
                  <td className="py-3.5 px-3 sm:px-5 align-middle whitespace-nowrap">
                    <StatusBadge status={stage.status} />
                  </td>
                  <td className="hidden sm:table-cell py-3.5 px-4 align-middle">
                    <div className="flex items-center gap-3">
                      <div className="flex-1 bg-slate-100 rounded-full h-2 min-w-[90px]">
                        <div
                          className={`${
                            PROGRESS_BAR_COLOR[stage.status] || 'bg-blue-600'
                          } h-2 rounded-full transition-all`}
                          style={{ width: `${stage.pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold text-slate-500 tabular-nums w-9 text-right">
                        {stage.pct}%
                      </span>
                    </div>
                  </td>
                  <td className="py-3.5 px-2 sm:px-4 align-middle text-right font-bold text-slate-900 tabular-nums">
                    {stage.count}
                  </td>
                  <td className="py-3.5 px-3 sm:px-5 align-middle text-right font-semibold tabular-nums">
                    {stage.isRevenueStage ? (
                      <span className={stage.revenue > 0 ? 'text-emerald-700' : 'text-slate-500'}>
                        {formatCurrency(stage.revenue)}
                      </span>
                    ) : (
                      <span className="text-slate-400 font-normal">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50/90 border-t border-slate-200 font-bold text-slate-900">
                <td className="py-3.5 px-3 sm:px-5 text-xs uppercase tracking-wider text-slate-600">
                  Overall Total
                </td>
                <td className="hidden sm:table-cell py-3.5 px-4" />
                <td className="py-3.5 px-2 sm:px-4 text-right tabular-nums text-sm">
                  {workflowReport.totalPatients}
                </td>
                <td className="py-3.5 px-3 sm:px-5 text-right tabular-nums text-sm text-emerald-700">
                  {formatCurrency(workflowReport.totalRevenue)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* 1b. Package Proposals, Surgery Cancellations & Closed Leads */}
      <section
        aria-labelledby="workflow-actions-report-heading"
        className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-violet-50 border border-violet-200/80 text-violet-700 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="workflow-actions-report-heading"
                className="font-display text-[15px] font-bold text-slate-900 leading-tight"
              >
                Package Proposals, Surgery Cancellations & Lead Status
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Proposed package amounts & remarks, closed surgical leads, and cancellation reasons
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600 tabular-nums">
            <span>
              Closed Leads: <strong className="text-emerald-700">{leadSummary.closedLeads}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              Packages: <strong className="text-violet-800">{leadSummary.packageProposalCount}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              Cancelled: <strong className="text-rose-700">{leadSummary.surgeryCancelledCount}</strong>
            </span>
          </div>
        </div>

        <div className="hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse">
            <thead>
              <tr>
                <th className="py-3.5 px-5 whitespace-nowrap">Patient ID</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Patient Name</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Doctor / Date</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Source</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Stage</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Lead Status</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Package Amount</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Package Remarks</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Cancellation Reason</th>
                {(onAddPatientNote || onViewDetails) && (
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="text-[13px]">
              {workflowActionRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={onAddPatientNote || onViewDetails ? 10 : 9}
                    className="py-10 text-center text-xs text-slate-400"
                  >
                    No package proposals, completed surgeries, or surgery cancellations in the selected scope.
                  </td>
                </tr>
              ) : (
                workflowActionRecords.map((apt) => {
                  const leadStatus = getLeadStatus(apt);
                  const pkgAmount = apt.packageAmount ?? apt.surgeryBudget;
                  const assignedPatientId = getRegisteredPatientId(apt);
                  return (
                    <tr
                      key={apt.id}
                      className="transition-colors duration-150"
                    >
                      <td className="py-3.5 px-5 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {assignedPatientId}
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                              apt.patientName
                            )}`}
                          >
                            {getPatientInitials(apt.patientName)}
                          </div>
                          <div className="font-display text-[14px] font-bold text-slate-900 whitespace-nowrap">
                            {apt.patientName}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <div className="font-medium text-slate-900">{apt.doctorName}</div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {apt.appointmentDate} · {apt.appointmentTime}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs font-medium text-slate-700">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                          {resolveRecordSource(apt, null, appointments)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <StatusBadge status={apt.status} />
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <span
                          className={`text-xs font-semibold ${
                            leadStatus === 'Closed' ? 'text-emerald-700' : 'text-slate-600'
                          }`}
                        >
                          {leadStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-middle text-right tabular-nums whitespace-nowrap">
                        {pkgAmount != null ? (
                          <span className="font-semibold text-violet-800">
                            {formatCurrency(pkgAmount)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        {apt.packageRemarks ? (
                          <div className="text-xs text-slate-600 max-w-[240px] truncate" title={apt.packageRemarks}>
                            {apt.packageRemarks}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        {apt.cancellationReason ? (
                          <span className="text-xs font-medium text-rose-700">
                            {apt.cancellationReason}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      {(onAddPatientNote || onViewDetails) && (
                        <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                          <ActionMenu
                            ariaLabel={`More actions for ${apt.patientName}`}
                            items={[
                              onAddPatientNote && {
                                label: 'Add Note',
                                icon: StickyNote,
                                onClick: () => onAddPatientNote(apt),
                              },
                              onViewDetails && {
                                label: 'View Details',
                                icon: Eye,
                                onClick: () => onViewDetails(apt),
                              },
                            ].filter(Boolean) as any[]}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Department-Wise Volume & 3. Doctor-Wise Volume */}
      <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-5">
        {/* 2. Department-Wise Volume (or Hospital-Wise for Admin) */}
        <section
          aria-labelledby="department-volume-heading"
          className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden"
        >
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-teal-50 border border-teal-200/80 text-teal-700 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="department-volume-heading"
                  className="font-display text-[15px] font-bold text-slate-900 leading-tight"
                >
                  {isAdmin ? 'Hospital-Wise Volume' : 'Department-Wise Volume'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isAdmin
                    ? 'Total patient volume by registered hospital'
                    : 'Total patients across hospital departments'}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-slate-100 text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap shrink-0">
              {isAdmin ? hospitals.length : departmentVolume.length}{' '}
              {isAdmin ? 'Hospitals' : 'Departments'}
            </span>
          </div>

          <div className="hms-table-wrap flex-1">
            <table className="hms-table w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="py-3.5 px-5 whitespace-nowrap">
                    {isAdmin ? 'Hospital' : 'Department'}
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap w-[140px]">Volume Share</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap w-[130px]">
                    Total Patients
                  </th>
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {isAdmin ? (
                  hospitals.map((h) => {
                    const count = filtered.filter((a) => a.hospitalId === h.id).length;
                    const pct =
                      filtered.length > 0 ? Math.round((count / filtered.length) * 100) : 0;
                    return (
                      <tr
                        key={h.id}
                        className="transition-colors duration-150"
                      >
                        <td className="py-3.5 px-5 align-middle font-semibold text-slate-900">
                          {h.name}
                        </td>
                        <td className="py-3.5 px-4 align-middle">
                          <div className="w-full bg-slate-100 rounded-full h-2">
                            <div
                              className="bg-teal-600 h-2 rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3.5 px-5 align-middle text-right font-bold tabular-nums text-slate-900">
                          {count}
                        </td>
                      </tr>
                    );
                  })
                ) : departmentVolume.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-12 text-center text-xs text-slate-400">
                      No departmental records for selected date range.
                    </td>
                  </tr>
                ) : (
                  departmentVolume.map((dept) => (
                    <tr
                      key={dept.department}
                      className="transition-colors duration-150"
                    >
                      <td className="py-3.5 px-5 align-middle font-semibold text-slate-900">
                        {dept.department}
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-slate-100 rounded-full h-2">
                            <div
                              className="bg-teal-600 h-2 rounded-full transition-all"
                              style={{
                                width: `${Math.round(
                                  (dept.totalPatients / maxDeptPatients) * 100
                                )}%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-medium text-slate-500 tabular-nums w-8 text-right">
                            {dept.pct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 align-middle text-right font-bold tabular-nums text-slate-900">
                        {dept.totalPatients}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50/90 border-t border-slate-200 font-bold text-slate-900">
                  <td className="py-3.5 px-5 text-xs uppercase tracking-wider text-slate-600" colSpan={2}>
                    Total Patients
                  </td>
                  <td className="py-3.5 px-5 text-right tabular-nums text-sm">
                    {filtered.length}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* 3. Doctor-Wise Volume */}
        <section
          aria-labelledby="doctor-volume-heading"
          className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden"
        >
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-violet-50 border border-violet-200/80 text-violet-700 flex items-center justify-center shrink-0">
                <Stethoscope className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2
                  id="doctor-volume-heading"
                  className="font-display text-[15px] font-bold text-slate-900 leading-tight"
                >
                  Doctor-Wise Volume
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Total patients handled by each doctor
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-slate-100 text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap shrink-0">
              {doctorVolume.length} Doctors
            </span>
          </div>

          <div className="hms-table-wrap flex-1">
            <table className="hms-table w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="py-3.5 px-5 whitespace-nowrap">Doctor</th>
                  <th className="py-3.5 px-4 whitespace-nowrap w-[140px]">Patient Load</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap w-[130px]">
                    Total Patients
                  </th>
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {doctorVolume.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-12 text-center text-xs text-slate-400">
                      No doctor volume records for selected date range.
                    </td>
                  </tr>
                ) : (
                  doctorVolume.map((doc) => (
                    <tr
                      key={doc.doctorName}
                      className="transition-colors duration-150"
                    >
                      <td className="py-3.5 px-5 align-middle">
                        <div className="font-semibold text-slate-900">{doc.doctorName}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{doc.department}</div>
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 bg-slate-100 rounded-full h-2">
                            <div
                              className="bg-violet-600 h-2 rounded-full transition-all"
                              style={{
                                width: `${
                                  doc.totalPatients > 0
                                    ? Math.round((doc.totalPatients / maxDocPatients) * 100)
                                    : 0
                                }%`,
                              }}
                            />
                          </div>
                          <span className="text-xs font-medium text-slate-500 tabular-nums w-8 text-right">
                            {doc.pct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-5 align-middle text-right font-bold tabular-nums text-slate-900">
                        {doc.totalPatients}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50/90 border-t border-slate-200 font-bold text-slate-900">
                  <td className="py-3.5 px-5 text-xs uppercase tracking-wider text-slate-600" colSpan={2}>
                    Total Patients Handled
                  </td>
                  <td className="py-3.5 px-5 text-right tabular-nums text-sm">
                    {filtered.length}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      </div>

      {/* Interactive Report Records Popup */}
      <ReportRecordsModal
        open={activeReportCard !== null}
        cardKey={activeReportCard}
        appointments={appointments}
        patients={patients}
        hospitals={hospitals}
        departments={departments}
        isAdmin={isAdmin}
        scopedHospitalId={scopedHospitalId}
        currentUserRole={currentUserRole}
        initialFilters={{
          hospitalFilter,
          sourceFilter,
          stageFilter,
          startDate,
          endDate,
        }}
        onClose={() => setActiveReportCard(null)}
        onRefreshData={onRefreshData}
        onViewDetails={onViewDetails}
        onAddPatientNote={onAddPatientNote}
      />
    </div>
  );
};
