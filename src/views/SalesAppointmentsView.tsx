import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  RotateCcw,
  Eye,
  Pencil,
  History,
  CalendarClock,
  RefreshCw,
  XCircle,
  X,
  Calendar,
  Building2,
  Check,
  AlertTriangle,
  Clock,
  PlusCircle,
  ArrowRight,
} from 'lucide-react';
import type {
  Appointment,
  DateRangePreset,
  Hospital,
  Patient,
  SalesFollowUpCategory,
  UserAccount,
  VisitType,
} from '../types/hms';
import {
  FRONT_DESK_STAGE_STATUS_OPTIONS,
  computeSalesFollowUpSummary,
  filterAppointments,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getLeadStatus,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  paginateItems,
  resolveAppointmentBookedBy,
  resolveDateRangeBounds,
  resolveHospitalName,
  resolveRecordSource,
  formatBookedByDisplay,
} from '../utils/hmsLogic';
import { canUserEditAppointment } from '../utils/rbac';
import { StatusBadge } from '../components/StatusBadge';
import { VisitTypeBadge } from '../components/VisitTypeBadge';
import { Pagination } from '../components/Pagination';
import { SearchableSelect } from '../components/SearchableSelect';
import { ActionMenu } from '../components/ActionMenu';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';

const DATE_PRESET_OPTIONS: Array<{ value: DateRangePreset; label: string }> = [
  { value: 'all', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'custom', label: 'Custom Date Range' },
];

const VISIT_TYPE_OPTIONS: VisitType[] = ['New', 'Revisit'];

interface SalesAppointmentsViewProps {
  currentUser: UserAccount;
  appointments: Appointment[];
  hospitals: Hospital[];
  patients: Patient[];
  loading: boolean;
  onBookAppointment: () => void;
  onOpenRevisitSearch: () => void;
  onViewDetails: (apt: Appointment) => void;
  onEditAppointment?: (apt: Appointment) => void;
  onViewPatientHistory: (patient: Patient | null) => void;
  onScheduleRevisit: (patient: Patient | null, sourceApt: Appointment | null) => void;
  onRescheduleAppointment?: (apt: Appointment) => void;
  onUpdateStatus: (apt: Appointment) => void;
  onCancelAppointment: (apt: Appointment) => void;
  onOpenPendingFollowUps?: (category?: SalesFollowUpCategory | 'all') => void;
  onAddFollowUp?: (apt: Appointment) => void;
}

export const SalesAppointmentsView: React.FC<SalesAppointmentsViewProps> = ({
  currentUser,
  appointments,
  hospitals,
  patients,
  loading,
  onBookAppointment,
  onOpenRevisitSearch,
  onViewDetails,
  onEditAppointment,
  onViewPatientHistory,
  onScheduleRevisit,
  onRescheduleAppointment,
  onUpdateStatus,
  onCancelAppointment,
  onOpenPendingFollowUps,
  onAddFollowUp,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);
  const todayDate = getLocalIsoDate(now);
  const [searchTerm, setSearchTerm] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('All');
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePreset>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [visitTypesFilter, setVisitTypesFilter] = useState<VisitType[]>([]);
  const [statusesFilter, setStatusesFilter] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Unified Filter Panel draft state
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftHospital, setDraftHospital] = useState('All');
  const [draftDatePreset, setDraftDatePreset] = useState<DateRangePreset>('all');
  const [draftCustomStartDate, setDraftCustomStartDate] = useState('');
  const [draftCustomEndDate, setDraftCustomEndDate] = useState('');
  const [draftVisitTypes, setDraftVisitTypes] = useState<VisitType[]>([]);
  const [draftStatuses, setDraftStatuses] = useState<string[]>([]);

  const activeDateBounds = useMemo(
    () => resolveDateRangeBounds(dateRangePreset, todayDate, customStartDate, customEndDate),
    [dateRangePreset, todayDate, customStartDate, customEndDate]
  );

  const draftDateBounds = useMemo(
    () =>
      resolveDateRangeBounds(
        draftDatePreset,
        todayDate,
        draftCustomStartDate,
        draftCustomEndDate
      ),
    [draftDatePreset, todayDate, draftCustomStartDate, draftCustomEndDate]
  );

  const followUpSummary = useMemo(
    () => computeSalesFollowUpSummary(appointments, todayDate, now),
    [appointments, todayDate, now]
  );

  const filtered = useMemo(() => {
    const base = filterAppointments(appointments, {
      searchTerm: '',
      statusFilter: 'All',
      statusFilters: statusesFilter,
      visitTypeFilter: 'All',
      visitTypeFilters: visitTypesFilter,
      dateFilter: '',
      dateStart: activeDateBounds?.startDate,
      dateEnd: activeDateBounds?.endDate,
      hospitalFilter,
      skipQueueDeduplication: true,
      excludeArrivedOrPostArrival: false,
      excludeOpdRegistered: false,
      allAppointmentsForVisitType: appointments,
      patientsForVisitType: patients,
    });

    const q = searchTerm.trim().toLowerCase();
    if (!q) return base;

    return base.filter((apt) => {
      const linkedPat =
        patients.find(
          (p) =>
            (apt.patientId &&
              (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
            (apt.patientMobile &&
              p.mobile.trim().toLowerCase() === apt.patientMobile.trim().toLowerCase())
        ) || null;
      const hospName = resolveHospitalName(apt.hospitalId, hospitals);
      const creator = resolveAppointmentBookedBy(apt, appointments, hospitals, linkedPat);
      const haystacks = [
        linkedPat?.caseNumber,
        linkedPat?.patientId,
        apt.patientId,
        apt.patientName,
        apt.patientMobile,
        hospName,
        apt.doctorName,
        apt.department,
        apt.chiefComplaint,
        creator.name,
        getActualAppointmentStatus(apt),
      ];
      return haystacks.some((val) => String(val || '').toLowerCase().includes(q));
    });
  }, [
    appointments,
    patients,
    hospitals,
    statusesFilter,
    visitTypesFilter,
    activeDateBounds,
    hospitalFilter,
    searchTerm,
  ]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, pageSize),
    [filtered, page, pageSize]
  );

  const isDateActive =
    dateRangePreset !== 'all' &&
    (dateRangePreset !== 'custom' || Boolean(customStartDate || customEndDate));

  const activeFilterCount =
    (hospitalFilter !== 'All' ? 1 : 0) +
    (isDateActive ? 1 : 0) +
    visitTypesFilter.length +
    statusesFilter.length;

  const hasActiveFilters = searchTerm.trim() !== '' || activeFilterCount > 0;

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftHospital(hospitalFilter);
      setDraftDatePreset(dateRangePreset);
      setDraftCustomStartDate(customStartDate);
      setDraftCustomEndDate(customEndDate);
      setDraftVisitTypes(visitTypesFilter);
      setDraftStatuses(statusesFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setHospitalFilter(draftHospital);
    setDateRangePreset(draftDatePreset);
    setCustomStartDate(draftCustomStartDate);
    setCustomEndDate(draftCustomEndDate);
    setVisitTypesFilter(draftVisitTypes);
    setStatusesFilter(draftStatuses);
    setPage(1);
  };

  const handleClearAllFilters = () => {
    setHospitalFilter('All');
    setDateRangePreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setVisitTypesFilter([]);
    setStatusesFilter([]);
    setDraftHospital('All');
    setDraftDatePreset('all');
    setDraftCustomStartDate('');
    setDraftCustomEndDate('');
    setDraftVisitTypes([]);
    setDraftStatuses([]);
    setPage(1);
  };

  const rangeHint = draftDateBounds
    ? draftDateBounds.startDate && draftDateBounds.endDate
      ? draftDateBounds.startDate === draftDateBounds.endDate
        ? draftDateBounds.startDate
        : `${draftDateBounds.startDate} to ${draftDateBounds.endDate}`
      : draftDateBounds.startDate
        ? `From ${draftDateBounds.startDate}`
        : `Up to ${draftDateBounds.endDate}`
    : 'All historical & upcoming dates';

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
      {/* Top Section Header with Primary Sales Actions */}
      <div className="p-4 sm:px-5 border-b border-slate-200 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            My Sales Appointments & Leads
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track every booking, revisit, hospital arrival, and surgical stage across all your
            assigned leads ({filtered.length}{' '}
            {filtered.length === 1 ? 'record' : 'records'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenRevisitSearch}
            data-testid="sales-revisit-search-button"
            className="h-10 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-blue-600" />
            <span>Search Existing Patient / Revisit</span>
          </button>

          <button
            type="button"
            onClick={onBookAppointment}
            data-testid="sales-book-appointment-button"
            className="h-10 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Book Appointment</span>
          </button>
        </div>
      </div>

      {/* Pending Follow-Ups Summary Cards */}
      {onOpenPendingFollowUps && (
        <div className="p-4 sm:px-5 border-b border-slate-200 bg-slate-50/60">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Pending Follow-Up Priority Tracker
                </h3>
                <p className="text-[11.5px] text-slate-500">
                  Real-time patient follow-ups requiring callback, confirmation, or clinical counseling.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenPendingFollowUps('all')}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-colors self-start lg:self-auto cursor-pointer whitespace-nowrap"
            >
              <span>View All Pending Follow-Ups</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
            {/* Total Pending Card */}
            <button
              type="button"
              onClick={() => onOpenPendingFollowUps('all')}
              data-testid="sales-pending-followups-indicator"
              className="group text-left p-3 sm:p-3.5 rounded-xl bg-white border border-slate-200/90 hover:border-blue-400 hover:shadow-xs transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[11px] font-semibold text-slate-500">Total Pending</span>
                <span className="w-2 h-2 rounded-full bg-blue-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  data-testid="sales-pending-followups-count"
                  className="font-mono text-xl sm:text-2xl font-extrabold text-slate-900 tabular-nums"
                >
                  {followUpSummary.totalPending}
                </span>
                <span className="text-[11px] text-blue-600 group-hover:underline">View queue →</span>
              </div>
            </button>

            {/* Overdue Card */}
            <button
              type="button"
              onClick={() => onOpenPendingFollowUps('overdue')}
              data-testid="sales-overdue-followups-indicator"
              className={`group text-left p-3 sm:p-3.5 rounded-xl border transition-all cursor-pointer ${
                followUpSummary.overdue > 0
                  ? 'bg-rose-50/70 border-rose-300 hover:border-rose-500 hover:bg-rose-100/60 shadow-xs'
                  : 'bg-white border-slate-200/90 hover:border-rose-300'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span
                  className={`text-[11px] font-semibold flex items-center gap-1 ${
                    followUpSummary.overdue > 0 ? 'text-rose-800' : 'text-slate-500'
                  }`}
                >
                  <AlertTriangle
                    className={`w-3.5 h-3.5 ${
                      followUpSummary.overdue > 0 ? 'text-rose-600' : 'text-slate-400'
                    }`}
                  />
                  Overdue
                </span>
                {followUpSummary.overdue > 0 && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">
                    Action Required
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  className={`font-mono text-xl sm:text-2xl font-extrabold tabular-nums ${
                    followUpSummary.overdue > 0 ? 'text-rose-700' : 'text-slate-700'
                  }`}
                >
                  {followUpSummary.overdue}
                </span>
                <span className="text-[11px] text-rose-600 group-hover:underline">
                  {followUpSummary.overdue > 0 ? 'Resolve now →' : 'Clear'}
                </span>
              </div>
            </button>

            {/* Today Card */}
            <button
              type="button"
              onClick={() => onOpenPendingFollowUps('today')}
              data-testid="sales-today-followups-indicator"
              className={`group text-left p-3 sm:p-3.5 rounded-xl border transition-all cursor-pointer ${
                followUpSummary.today > 0
                  ? 'bg-amber-50/70 border-amber-300 hover:border-amber-500 hover:bg-amber-100/60 shadow-xs'
                  : 'bg-white border-slate-200/90 hover:border-amber-300'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span
                  className={`text-[11px] font-semibold flex items-center gap-1 ${
                    followUpSummary.today > 0 ? 'text-amber-900' : 'text-slate-500'
                  }`}
                >
                  <Clock
                    className={`w-3.5 h-3.5 ${
                      followUpSummary.today > 0 ? 'text-amber-600' : 'text-slate-400'
                    }`}
                  />
                  Due Today
                </span>
                {followUpSummary.today > 0 && (
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                )}
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  className={`font-mono text-xl sm:text-2xl font-extrabold tabular-nums ${
                    followUpSummary.today > 0 ? 'text-amber-900' : 'text-slate-700'
                  }`}
                >
                  {followUpSummary.today}
                </span>
                <span className="text-[11px] text-amber-700 group-hover:underline">Today's calls →</span>
              </div>
            </button>

            {/* Upcoming Card */}
            <button
              type="button"
              onClick={() => onOpenPendingFollowUps('upcoming')}
              className="group text-left p-3 sm:p-3.5 rounded-xl bg-white border border-slate-200/90 hover:border-teal-400 hover:shadow-xs transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-teal-600" />
                  Upcoming
                </span>
                <span className="w-2 h-2 rounded-full bg-teal-500" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-xl sm:text-2xl font-extrabold text-teal-900 tabular-nums">
                  {followUpSummary.upcoming}
                </span>
                <span className="text-[11px] text-teal-700 group-hover:underline">Scheduled →</span>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Search & Unified Filter Toolbar */}
      <div className="p-4 sm:px-5 border-b border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Search by Patient ID, name, mobile, hospital, or doctor..."
            aria-label="Search sales appointments"
            className="w-full h-10 pl-9 pr-8 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setPage(1);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <UnifiedFilterPanel
            open={filterPanelOpen}
            onToggle={handleToggleFilterPanel}
            onClose={() => setFilterPanelOpen(false)}
            onApply={handleApplyFilters}
            onReset={handleClearAllFilters}
            activeCount={activeFilterCount}
            panelWidth={580}
            resetLabel="Clear All"
            title="Sales Appointments Filters"
            subtitle="Combine hospital, date range, workflow stage/status, and visit type filters"
          >
            <div className="space-y-4">
              {/* Hospital */}
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>Hospital</span>
                </label>
                <SearchableSelect
                  ariaLabel="Filter by Hospital"
                  value={draftHospital}
                  onChange={setDraftHospital}
                  options={[
                    { value: 'All', label: 'All Hospitals' },
                    ...hospitals.map((h) => ({
                      value: h.id,
                      label: h.name,
                      sublabel: h.code,
                    })),
                  ]}
                />
              </div>

              {/* Date Range */}
              <div className="space-y-2 pt-3 border-t border-slate-200/80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    <span>Date Range</span>
                  </label>
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                    {rangeHint}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Date Range Presets">
                  {DATE_PRESET_OPTIONS.map((opt) => {
                    const active = draftDatePreset === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDraftDatePreset(opt.value)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 hover:border-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {draftDatePreset === 'custom' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1.5">
                    <div>
                      <label
                        htmlFor="sales-filter-start-date"
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
                        From Date
                      </label>
                      <input
                        id="sales-filter-start-date"
                        type="date"
                        value={draftCustomStartDate}
                        onChange={(e) => setDraftCustomStartDate(e.target.value)}
                        aria-label="Custom Start Date"
                        className="w-full h-[36px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 tabular-nums"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sales-filter-end-date"
                        className="block text-[11px] font-semibold text-slate-600 mb-1"
                      >
                        To Date
                      </label>
                      <input
                        id="sales-filter-end-date"
                        type="date"
                        value={draftCustomEndDate}
                        onChange={(e) => setDraftCustomEndDate(e.target.value)}
                        aria-label="Custom End Date"
                        className="w-full h-[36px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Visit Type (Multi-select) */}
              <div className="space-y-2 pt-3 border-t border-slate-200/80">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">Visit Type</span>
                  <span className="text-[11px] text-slate-500">
                    {draftVisitTypes.length === 0
                      ? 'All visit types'
                      : `${draftVisitTypes.length} selected`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Visit Type Filter">
                  {VISIT_TYPE_OPTIONS.map((vt) => {
                    const selected = draftVisitTypes.includes(vt);
                    return (
                      <button
                        key={vt}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          setDraftVisitTypes((prev) =>
                            prev.includes(vt) ? prev.filter((item) => item !== vt) : [...prev, vt]
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-blue-50 text-blue-800 border-blue-400'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                            selected
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {selected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                        </span>
                        <span>{vt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Workflow Stage / Status (Multi-select) */}
              <div className="space-y-2 pt-3 border-t border-slate-200/80">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    Workflow Stage / Status
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {draftStatuses.length === 0
                      ? 'All stages'
                      : `${draftStatuses.length} selected`}
                  </span>
                </div>
                <div
                  className="flex flex-wrap gap-1.5"
                  role="group"
                  aria-label="Workflow Stage / Status Filter"
                >
                  {FRONT_DESK_STAGE_STATUS_OPTIONS.map((st) => {
                    const selected = draftStatuses.includes(st);
                    return (
                      <button
                        key={st}
                        type="button"
                        aria-pressed={selected}
                        onClick={() =>
                          setDraftStatuses((prev) =>
                            prev.includes(st) ? prev.filter((item) => item !== st) : [...prev, st]
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-blue-50 text-blue-800 border-blue-400'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                            selected
                              ? 'bg-blue-600 border-blue-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {selected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                        </span>
                        <span>{st}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </UnifiedFilterPanel>
        </div>
      </div>

      {/* Desktop 12-Column Table */}
      <div className="hidden md:block hms-table-wrap">
        <table className="hms-table w-full text-left border-collapse" data-testid="sales-appointments-table">
          <thead>
            <tr>
              <th className="py-3.5 px-4 whitespace-nowrap w-[112px]">Patient ID</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">Patient Name</th>
              <th className="py-3.5 px-4 whitespace-nowrap w-[135px]">Mobile Number</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[155px]">Hospital Name</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[150px]">Doctor Name</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[155px]">Primary Complaint</th>
              <th className="py-3.5 px-4 whitespace-nowrap w-[118px]">Appointment Date</th>
              <th className="py-3.5 px-4 whitespace-nowrap w-[108px]">Appointment Time</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[130px]">Source</th>
              <th className="py-3.5 px-4 whitespace-nowrap w-[95px]">Visit Type</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[150px]">
                Current Stage / Status
              </th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[130px]">Booked By</th>
              <th className="py-3.5 px-4 text-right whitespace-nowrap w-[136px]">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[13px]">
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td colSpan={13} className="py-4 px-5">
                    <div className="h-4 bg-slate-100 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : paginated.items.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-14 px-4 text-center">
                  <Calendar className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-slate-700">
                    No appointments found
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {hasActiveFilters
                      ? 'Try adjusting or clearing your filters to view your appointments.'
                      : 'Book a new appointment or search an existing patient for a revisit.'}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm('');
                          handleClearAllFilters();
                        }}
                        className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Clear All Filters
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onBookAppointment}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                    >
                      Book Appointment
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              paginated.items.map((apt) => {
                const pat =
                  patients.find(
                    (p) =>
                      (apt.patientId &&
                        (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
                      (apt.patientMobile &&
                        p.mobile.trim().toLowerCase() === apt.patientMobile.trim().toLowerCase())
                  ) || null;
                const displayPatientId = (
                  pat?.caseNumber ||
                  pat?.patientId ||
                  apt.patientId ||
                  '—'
                ).trim();
                const hospName = resolveHospitalName(apt.hospitalId, hospitals);
                const visitType = getAppointmentVisitType(apt, appointments, pat);
                const actualStatus = getActualAppointmentStatus(apt);
                const creator = resolveAppointmentBookedBy(apt, appointments, hospitals, pat);
                const canEdit = canUserEditAppointment(currentUser, apt);
                const isInactive =
                  apt.status === 'Cancelled' ||
                  apt.status === 'Surgery Cancelled' ||
                  apt.status === 'Surgery Completed' ||
                  apt.status === 'Not Arrived';

                return (
                  <tr
                    key={apt.id}
                    data-testid={`sales-apt-row-${apt.id}`}
                    className="hover:bg-blue-50/40 transition-colors duration-150"
                  >
                    {/* 1. Patient ID */}
                    <td className="py-3.5 px-4 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                      {displayPatientId}
                    </td>

                    {/* 2. Patient Name */}
                    <td className="py-3.5 px-4 align-middle">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-8 h-8 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                            apt.patientName
                          )}`}
                        >
                          {getPatientInitials(apt.patientName)}
                        </div>
                        <div className="font-display text-[13.5px] font-bold text-slate-900 max-w-[180px] truncate">
                          {apt.patientName}
                        </div>
                      </div>
                    </td>

                    {/* 3. Mobile Number */}
                    <td className="py-3.5 px-4 align-middle text-slate-700 tabular-nums whitespace-nowrap">
                      {apt.patientMobile}
                    </td>

                    {/* 4. Hospital Name */}
                    <td className="py-3.5 px-4 align-middle text-slate-700 font-medium">
                      <div className="max-w-[175px] truncate" title={hospName}>
                        {hospName}
                      </div>
                    </td>

                    {/* 5. Doctor Name */}
                    <td className="py-3.5 px-4 align-middle text-slate-700">
                      <div className="font-medium text-slate-900 max-w-[165px] truncate">
                        {apt.doctorName}
                      </div>
                      {apt.department && (
                        <div className="text-[11px] text-slate-500 truncate">{apt.department}</div>
                      )}
                    </td>

                    {/* 6. Primary Complaint */}
                    <td className="py-3.5 px-4 align-middle text-slate-700">
                      <div
                        className="max-w-[175px] truncate font-medium text-slate-800"
                        title={apt.chiefComplaint || apt.department || ''}
                      >
                        {apt.chiefComplaint || apt.department || '—'}
                      </div>
                    </td>

                    {/* 7. Appointment Date */}
                    <td className="py-3.5 px-4 align-middle font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {apt.appointmentDate}
                    </td>

                    {/* 8. Appointment Time */}
                    <td className="py-3.5 px-4 align-middle text-slate-600 tabular-nums whitespace-nowrap">
                      {apt.appointmentTime}
                    </td>

                    {/* 9. Source */}
                    <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs font-medium text-slate-700">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                        {resolveRecordSource(apt, pat, appointments)}
                      </span>
                    </td>

                    {/* 10. Visit Type – New / Revisit */}
                    <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                      <VisitTypeBadge visitType={visitType} />
                    </td>

                    {/* 10. Current Stage / Status */}
                    <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                      <StatusBadge status={actualStatus} />
                      {getLeadStatus(apt) === 'Closed' && (
                        <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                          Lead: Closed
                        </div>
                      )}
                      {apt.followUpDate && (
                        <div className="text-[11px] text-amber-700 tabular-nums mt-0.5">
                          Follow-up: {apt.followUpDate}
                        </div>
                      )}
                      {apt.surgeryDate && (
                        <div className="text-[11px] text-purple-700 tabular-nums mt-0.5">
                          Surgery: {apt.surgeryDate}
                        </div>
                      )}
                    </td>

                    {/* 11. Booked By */}
                    <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                      <div
                        className="text-xs font-semibold text-slate-800 max-w-[140px] truncate"
                        title={formatBookedByDisplay(apt, appointments, hospitals, pat, currentUser.role)}
                      >
                        {formatBookedByDisplay(apt, appointments, hospitals, pat, currentUser.role)}
                      </div>
                    </td>

                    {/* 12. Action */}
                    <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        <IconButtonWithTooltip
                          tooltip="View Details"
                          icon={Eye}
                          onClick={() => onViewDetails(apt)}
                        />
                        {onEditAppointment && canEdit && (
                          <IconButtonWithTooltip
                            tooltip="Edit Record"
                            icon={Pencil}
                            variant="indigo"
                            onClick={() => onEditAppointment(apt)}
                          />
                        )}
                        <ActionMenu
                          ariaLabel={`More actions for ${apt.patientName}`}
                          items={[
                            {
                              label: 'View Patient History',
                              icon: History,
                              onClick: () => onViewPatientHistory(pat),
                            },
                            {
                              label: 'Book Revisit',
                              icon: RotateCcw,
                              onClick: () => onScheduleRevisit(pat, apt),
                            },
                            {
                              label: 'Update Stage / Status',
                              icon: RefreshCw,
                              onClick: () => onUpdateStatus(apt),
                            },
                            ...(onAddFollowUp
                              ? [
                                  {
                                    label: 'Add Follow-Up',
                                    icon: PlusCircle,
                                    onClick: () => onAddFollowUp(apt),
                                  },
                                ]
                              : []),
                            ...(!isInactive && onRescheduleAppointment
                              ? [
                                  {
                                    label: 'Reschedule',
                                    icon: CalendarClock,
                                    onClick: () => onRescheduleAppointment(apt),
                                  },
                                ]
                              : []),
                            ...(!isInactive
                              ? [
                                  {
                                    label: 'Cancel Appointment',
                                    icon: XCircle,
                                    variant: 'danger' as const,
                                    onClick: () => onCancelAppointment(apt),
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden divide-y divide-slate-200">
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">Loading appointments...</div>
        ) : paginated.items.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">No appointments found</p>
            <p className="text-xs text-slate-500">
              {hasActiveFilters
                ? 'Adjust or clear your filters to view your appointments.'
                : 'Book a new appointment or search an existing patient for a revisit.'}
            </p>
          </div>
        ) : (
          paginated.items.map((apt) => {
            const pat =
              patients.find(
                (p) =>
                  (apt.patientId &&
                    (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
                  (apt.patientMobile &&
                    p.mobile.trim().toLowerCase() === apt.patientMobile.trim().toLowerCase())
              ) || null;
            const displayPatientId = (
              pat?.caseNumber ||
              pat?.patientId ||
              apt.patientId ||
              '—'
            ).trim();
            const hospName = resolveHospitalName(apt.hospitalId, hospitals);
            const visitType = getAppointmentVisitType(apt, appointments, pat);
            const actualStatus = getActualAppointmentStatus(apt);
            const creator = resolveAppointmentBookedBy(apt, appointments, hospitals, pat);
            const canEdit = canUserEditAppointment(currentUser, apt);
            const isInactive =
              apt.status === 'Cancelled' ||
              apt.status === 'Surgery Cancelled' ||
              apt.status === 'Surgery Completed' ||
              apt.status === 'Not Arrived';

            return (
              <div key={apt.id} className="p-4 space-y-3 bg-white">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-teal-800">
                        {displayPatientId}
                      </span>
                      <VisitTypeBadge visitType={visitType} />
                    </div>
                    <div className="font-display text-sm font-bold text-slate-900 mt-1">
                      {apt.patientName}
                    </div>
                    <div className="text-xs text-slate-600 tabular-nums">{apt.patientMobile}</div>
                  </div>
                  <StatusBadge status={actualStatus} />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Hospital</span>
                    <span className="font-medium text-slate-800">{hospName}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Doctor</span>
                    <span className="font-medium text-slate-800">{apt.doctorName}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Primary Complaint</span>
                    <span className="font-medium text-slate-800">
                      {apt.chiefComplaint || apt.department || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Schedule</span>
                    <span className="font-medium text-slate-800 tabular-nums">
                      {apt.appointmentDate} · {apt.appointmentTime}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Source</span>
                    <span className="font-medium text-slate-800">
                      {resolveRecordSource(apt, pat, appointments)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Booked By</span>
                    <span className="font-medium text-slate-800">{creator.name}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onViewDetails(apt)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
                  >
                    Details
                  </button>
                  {onEditAppointment && canEdit && (
                    <button
                      type="button"
                      onClick={() => onEditAppointment(apt)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 rounded-lg"
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onScheduleRevisit(pat, apt)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-cyan-800 bg-cyan-50 rounded-lg"
                  >
                    Book Revisit
                  </button>
                  {!isInactive && onRescheduleAppointment && (
                    <button
                      type="button"
                      onClick={() => onRescheduleAppointment(apt)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
                    >
                      Reschedule
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      <Pagination
        currentPage={paginated.currentPage}
        totalPages={paginated.totalPages}
        totalItems={paginated.totalItems}
        startIndex={paginated.startIndex}
        endIndex={paginated.endIndex}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
      />
    </div>
  );
};
