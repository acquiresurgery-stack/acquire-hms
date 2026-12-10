import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FileSpreadsheet,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  StickyNote,
  Eye,
  X,
} from 'lucide-react';
import type { Appointment, Hospital, Patient, UserRole } from '../../types/hms';
import { DEPARTMENTS, SOURCE_LIST, STATUS_LIST } from '../../types/hms';
import {
  applyReportPopupFilters,
  formatBookedByDisplay,
  formatCurrency,
  getAppointmentVisitType,
  getCompletedSurgeryRevenueAmount,
  getPatientAvatarClasses,
  getPatientInitials,
  HOSPITAL_REPORT_CARDS,
  paginateItems,
  resolveRecordSource,
  type ReportCardKey,
} from '../../utils/hmsLogic';
import { apiFetch } from '../../utils/api';
import { Pagination } from '../Pagination';
import { SearchableSelect } from '../SearchableSelect';
import { UnifiedFilterPanel } from '../UnifiedFilterPanel';
import { VisitTypeBadge } from '../VisitTypeBadge';
import { ActionMenu } from '../ActionMenu';

export interface ReportInitialFilters {
  hospitalFilter?: string;
  sourceFilter?: string;
  stageFilter?: string;
  startDate?: string;
  endDate?: string;
}

interface ReportRecordsModalProps {
  open: boolean;
  cardKey: ReportCardKey | null;
  appointments: Appointment[];
  patients: Patient[];
  hospitals: Hospital[];
  isAdmin: boolean;
  scopedHospitalId?: string;
  currentUserRole?: UserRole;
  initialFilters?: ReportInitialFilters;
  onClose: () => void;
  onRefreshData?: () => Promise<void> | void;
  onViewDetails?: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
}

export const ReportRecordsModal: React.FC<ReportRecordsModalProps> = ({
  open,
  cardKey,
  appointments,
  patients,
  hospitals,
  isAdmin,
  scopedHospitalId,
  currentUserRole,
  initialFilters,
  onClose,
  onRefreshData,
  onViewDetails,
  onAddPatientNote,
}) => {
  const [liveAppointments, setLiveAppointments] = useState<Appointment[] | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');

  // Additional filters (independent from locked cardKey)
  const [searchTerm, setSearchTerm] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('All Sources');
  const [visitTypeFilter, setVisitTypeFilter] = useState('All');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [stageFilter, setStageFilter] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Unified Filter Panel state & draft controls
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftHospital, setDraftHospital] = useState('All');
  const [draftSource, setDraftSource] = useState('All Sources');
  const [draftVisitType, setDraftVisitType] = useState('All');
  const [draftDepartment, setDraftDepartment] = useState('All');
  const [draftStage, setDraftStage] = useState('All');
  const [draftStartDate, setDraftStartDate] = useState('');
  const [draftEndDate, setDraftEndDate] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const cardDef = useMemo(
    () => HOSPITAL_REPORT_CARDS.find((c) => c.key === cardKey) || null,
    [cardKey]
  );

  const fetchLatestReportsData = useCallback(async () => {
    setIsRefreshing(true);
    setRefreshError('');
    try {
      const params = new URLSearchParams();
      if (!isAdmin && scopedHospitalId) {
        params.set('hospitalId', scopedHospitalId);
      }
      const qs = params.toString();
      const res = await apiFetch(qs ? `/api/reports?${qs}` : '/api/reports', {
        cache: 'no-store',
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to refresh report records');
      }
      const data = (await res.json()) as Appointment[];
      if (Array.isArray(data)) {
        setLiveAppointments(data);
      }
      if (onRefreshData) {
        await onRefreshData();
      }
    } catch (err) {
      setRefreshError(
        err instanceof Error ? err.message : 'Unable to refresh report data right now.'
      );
    } finally {
      setIsRefreshing(false);
    }
  }, [isAdmin, scopedHospitalId, onRefreshData]);

  // Reset additional filters & sync fresh data whenever modal opens for a card
  useEffect(() => {
    if (!open || !cardKey) {
      setFilterPanelOpen(false);
      return;
    }

    const initHosp = isAdmin ? initialFilters?.hospitalFilter || 'All' : 'All';
    const initSource = initialFilters?.sourceFilter || 'All Sources';
    const initStage = initialFilters?.stageFilter || 'All';
    const initStart = initialFilters?.startDate || '';
    const initEnd = initialFilters?.endDate || '';

    setSearchTerm('');
    setHospitalFilter(initHosp);
    setSourceFilter(initSource);
    setVisitTypeFilter('All');
    setDepartmentFilter('All');
    setStageFilter(initStage);
    setStartDate(initStart);
    setEndDate(initEnd);

    setDraftHospital(initHosp);
    setDraftSource(initSource);
    setDraftVisitType('All');
    setDraftDepartment('All');
    setDraftStage(initStage);
    setDraftStartDate(initStart);
    setDraftEndDate(initEnd);

    setCurrentPage(1);
    setLiveAppointments(null);
    setRefreshError('');

    void fetchLatestReportsData();
  }, [
    open,
    cardKey,
    isAdmin,
    initialFilters?.hospitalFilter,
    initialFilters?.sourceFilter,
    initialFilters?.stageFilter,
    initialFilters?.startDate,
    initialFilters?.endDate,
    fetchLatestReportsData,
  ]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !filterPanelOpen) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, filterPanelOpen, onClose]);

  const effectiveAppointments = liveAppointments ?? appointments;

  const departmentOptions = useMemo(() => {
    const set = new Set<string>(DEPARTMENTS);
    for (const apt of effectiveAppointments) {
      if (apt.department?.trim()) {
        set.add(apt.department.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [effectiveAppointments]);

  const statusOptions = useMemo(() => {
    const list: string[] = [...STATUS_LIST];
    if (!list.includes('Not Arrived')) {
      list.push('Not Arrived');
    }
    return list;
  }, []);

  const filteredRecords = useMemo(() => {
    if (!cardKey) return [];
    const results = applyReportPopupFilters(effectiveAppointments, cardKey, {
      searchTerm,
      hospitalFilter: isAdmin ? hospitalFilter : 'All',
      sourceFilter,
      visitTypeFilter,
      departmentFilter,
      stageFilter,
      startDate,
      endDate,
      scopedHospitalId: isAdmin ? undefined : scopedHospitalId,
      viewerRole: currentUserRole,
      allAppointments: effectiveAppointments,
      patients,
      hospitals,
    });
    return [...results].sort((a, b) => {
      const dateCmp = String(b.appointmentDate || '').localeCompare(
        String(a.appointmentDate || '')
      );
      if (dateCmp !== 0) return dateCmp;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }, [
    cardKey,
    effectiveAppointments,
    searchTerm,
    isAdmin,
    hospitalFilter,
    sourceFilter,
    visitTypeFilter,
    departmentFilter,
    stageFilter,
    startDate,
    endDate,
    scopedHospitalId,
    currentUserRole,
    patients,
    hospitals,
  ]);

  const pagination = useMemo(
    () => paginateItems(filteredRecords, currentPage, pageSize),
    [filteredRecords, currentPage, pageSize]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    hospitalFilter,
    sourceFilter,
    visitTypeFilter,
    departmentFilter,
    stageFilter,
    startDate,
    endDate,
    cardKey,
  ]);

  const activeAdditionalFilterCount =
    (isAdmin && hospitalFilter !== 'All' ? 1 : 0) +
    (sourceFilter !== 'All Sources' ? 1 : 0) +
    (visitTypeFilter !== 'All' ? 1 : 0) +
    (departmentFilter !== 'All' ? 1 : 0) +
    (stageFilter !== 'All' ? 1 : 0) +
    (startDate !== '' ? 1 : 0) +
    (endDate !== '' ? 1 : 0);

  const hasAnyAdditionalFilter = activeAdditionalFilterCount > 0 || searchTerm.trim() !== '';

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftHospital(hospitalFilter);
      setDraftSource(sourceFilter);
      setDraftVisitType(visitTypeFilter);
      setDraftDepartment(departmentFilter);
      setDraftStage(stageFilter);
      setDraftStartDate(startDate);
      setDraftEndDate(endDate);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyAdditionalFilters = () => {
    if (isAdmin) {
      setHospitalFilter(draftHospital);
    }
    setSourceFilter(draftSource);
    setVisitTypeFilter(draftVisitType);
    setDepartmentFilter(draftDepartment);
    setStageFilter(draftStage);
    setStartDate(draftStartDate);
    setEndDate(draftEndDate);
    setCurrentPage(1);
  };

  // Clears additional filters ONLY — never clears the selected cardKey filter
  const handleClearAdditionalFilters = () => {
    setSearchTerm('');
    setHospitalFilter('All');
    setSourceFilter('All Sources');
    setVisitTypeFilter('All');
    setDepartmentFilter('All');
    setStageFilter('All');
    setStartDate('');
    setEndDate('');

    setDraftHospital('All');
    setDraftSource('All Sources');
    setDraftVisitType('All');
    setDraftDepartment('All');
    setDraftStage('All');
    setDraftStartDate('');
    setDraftEndDate('');
    setCurrentPage(1);
  };

  const scopedHospitalName = useMemo(() => {
    if (isAdmin) return 'All Hospitals';
    return hospitals.find((h) => h.id === scopedHospitalId)?.name || 'Assigned Hospital';
  }, [isAdmin, hospitals, scopedHospitalId]);

  if (!open || !cardKey || !cardDef) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-2.5 sm:p-5 bg-slate-900/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !filterPanelOpen) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
        data-testid="report-records-modal"
        className="w-full max-w-[1160px] max-h-[92vh] bg-white border border-slate-200 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/75 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="report-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-tight truncate"
              >
                {cardDef.title}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Default Filter: {cardDef.title}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-medium text-slate-700">
                  {filteredRecords.length}{' '}
                  {filteredRecords.length === 1 ? 'record' : 'records'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{scopedHospitalName}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close report popup"
            data-testid="report-modal-close"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar: Search + Additional Filter + Clear Additional + Refresh */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200/80 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="relative flex-1 min-w-0 sm:max-w-[340px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search patient, mobile, booked by, treatment..."
              aria-label="Search report records"
              data-testid="report-modal-search"
              className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
            {hasAnyAdditionalFilter && (
              <button
                type="button"
                onClick={handleClearAdditionalFilters}
                data-testid="report-modal-clear-filters"
                className="h-10 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Filters</span>
              </button>
            )}

            <UnifiedFilterPanel
              open={filterPanelOpen}
              onToggle={handleToggleFilterPanel}
              onClose={() => setFilterPanelOpen(false)}
              onApply={handleApplyAdditionalFilters}
              onReset={handleClearAdditionalFilters}
              activeCount={activeAdditionalFilterCount}
              title={`Filter ${cardDef.title}`}
              subtitle="Add filters on top of this report view. Clearing keeps the report card filter active."
              resetLabel="Clear Additional Filters"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="modal-filter-start" className="block text-xs font-bold text-slate-700">
                    From Date
                  </label>
                  <input
                    id="modal-filter-start"
                    type="date"
                    value={draftStartDate}
                    onChange={(e) => setDraftStartDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="modal-filter-end" className="block text-xs font-bold text-slate-700">
                    To Date
                  </label>
                  <input
                    id="modal-filter-end"
                    type="date"
                    value={draftEndDate}
                    onChange={(e) => setDraftEndDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Source</label>
                  <SearchableSelect
                    ariaLabel="Report Source Filter"
                    value={draftSource}
                    onChange={setDraftSource}
                    options={[
                      { value: 'All Sources', label: 'All Sources' },
                      ...SOURCE_LIST.map((src) => ({ value: src, label: src })),
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Visit Type</label>
                  <SearchableSelect
                    ariaLabel="Report Visit Type Filter"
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
                  <label className="block text-xs font-bold text-slate-700">Department</label>
                  <SearchableSelect
                    ariaLabel="Report Department Filter"
                    value={draftDepartment}
                    onChange={setDraftDepartment}
                    options={[
                      { value: 'All', label: 'All Departments' },
                      ...departmentOptions.map((dept) => ({ value: dept, label: dept })),
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Current Status</label>
                  <SearchableSelect
                    ariaLabel="Report Status Filter"
                    value={draftStage}
                    onChange={setDraftStage}
                    options={[
                      { value: 'All', label: 'All Current Statuses' },
                      ...statusOptions.map((st) => ({ value: st, label: st })),
                    ]}
                  />
                </div>

                {isAdmin && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700">Hospital</label>
                    <SearchableSelect
                      ariaLabel="Report Hospital Filter"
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
              onClick={() => void fetchLatestReportsData()}
              disabled={isRefreshing}
              data-testid="report-modal-refresh"
              className="h-10 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:border-slate-400 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-blue-600' : ''}`} />
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {refreshError && (
          <div className="px-4 sm:px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-xs font-medium text-rose-700 flex items-center justify-between gap-2 shrink-0">
            <span>{refreshError}</span>
            <button
              type="button"
              onClick={() => void fetchLatestReportsData()}
              className="underline font-semibold hover:text-rose-900 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Table Body */}
        <div className="flex-1 min-h-0 overflow-auto">
          <div className="hms-table-wrap">
            <table className="hms-table w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="py-3.5 px-4 sm:px-5 whitespace-nowrap">Patient Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Mobile Number</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Booked By</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Treatment</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Source</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Visit Type</th>
                  <th className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap">
                    Surgery Amount
                  </th>
                  {onAddPatientNote && (
                    <th className="py-3.5 px-4 text-right whitespace-nowrap w-[80px]">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {isRefreshing && pagination.items.length === 0 ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={`skeleton-${idx}`}>
                      <td colSpan={onAddPatientNote ? 8 : 7} className="py-4 px-5">
                        <div className="h-5 bg-slate-100 rounded animate-pulse w-full" />
                      </td>
                    </tr>
                  ))
                ) : pagination.items.length === 0 ? (
                  <tr>
                    <td colSpan={onAddPatientNote ? 8 : 7} className="py-14 px-6 text-center">
                      <div className="max-w-sm mx-auto space-y-2">
                        <p className="font-display text-sm font-bold text-slate-800">
                          No matching records in {cardDef.title}
                        </p>
                        <p className="text-xs text-slate-500">
                          {hasAnyAdditionalFilter
                            ? 'No patient appointments match your additional search or filter criteria.'
                            : 'There are currently no appointment records recorded in this stage.'}
                        </p>
                        {hasAnyAdditionalFilter && (
                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={handleClearAdditionalFilters}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Clear Additional Filters</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  pagination.items.map((apt) => {
                    const normMobile = String(apt.patientMobile || '').trim().toLowerCase();
                    const linkedPatient =
                      patients.find(
                        (p) =>
                          (apt.patientId &&
                            (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
                          (normMobile && String(p.mobile || '').trim().toLowerCase() === normMobile)
                      ) || null;
                    const bookedBy = formatBookedByDisplay(
                      apt,
                      effectiveAppointments,
                      hospitals,
                      linkedPatient,
                      currentUserRole
                    );
                    const visitType = getAppointmentVisitType(
                      apt,
                      effectiveAppointments,
                      linkedPatient
                    );
                    const treatment =
                      String(apt.surgeryName || '').trim() ||
                      String(apt.chiefComplaint || '').trim() ||
                      String(apt.department || '').trim() ||
                      '—';
                    const surgeryAmount = getCompletedSurgeryRevenueAmount(apt);

                    return (
                      <tr
                        key={apt.id}
                        onClick={onViewDetails ? () => onViewDetails(apt) : undefined}
                        className={`transition-colors duration-150 ${
                          onViewDetails ? 'hover:bg-slate-50/90 cursor-pointer' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4 sm:px-5 align-middle">
                          <div className="flex items-center gap-3 min-w-[170px]">
                            <div
                              className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                                apt.patientName
                              )}`}
                            >
                              {getPatientInitials(apt.patientName)}
                            </div>
                            <div className="min-w-0">
                              <div className="font-display text-[13.5px] font-bold text-slate-900 truncate">
                                {apt.patientName}
                              </div>
                              <div className="text-[11.5px] text-slate-500 tabular-nums whitespace-nowrap">
                                {apt.appointmentDate} · {apt.appointmentTime}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-700 font-medium tabular-nums whitespace-nowrap">
                          {apt.patientMobile || '—'}
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-800 font-medium whitespace-nowrap">
                          {bookedBy}
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-700 max-w-[230px]">
                          <div className="truncate font-medium" title={treatment}>
                            {treatment}
                          </div>
                          {apt.department && treatment !== apt.department && (
                            <div className="text-[11px] text-slate-500 truncate">
                              {apt.department}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-700 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                            {resolveRecordSource(apt, linkedPatient, effectiveAppointments)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <VisitTypeBadge visitType={visitType} />
                        </td>
                        <td className="py-3.5 px-4 sm:px-5 align-middle text-right tabular-nums whitespace-nowrap">
                          {surgeryAmount !== null ? (
                            <span className="font-bold text-emerald-700">
                              {formatCurrency(surgeryAmount)}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        {onAddPatientNote && (
                          <td
                            className="py-3.5 px-4 align-middle text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ActionMenu
                              ariaLabel={`More actions for ${apt.patientName}`}
                              items={[
                                {
                                  label: 'Add Note',
                                  icon: StickyNote,
                                  onClick: () => onAddPatientNote(apt),
                                },
                                ...(onViewDetails
                                  ? [
                                      {
                                        label: 'View Details',
                                        icon: Eye,
                                        onClick: () => onViewDetails(apt),
                                      },
                                    ]
                                  : []),
                              ]}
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
        </div>

        {/* Pagination Footer */}
        <Pagination
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          startIndex={pagination.startIndex}
          endIndex={pagination.endIndex}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>
    </div>,
    document.body
  );
};
