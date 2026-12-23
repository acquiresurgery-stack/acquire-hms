import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  Calendar,
  Eye,
  Pencil,
  Phone,
  Search,
  UserCheck,
  Users,
  X,
  RotateCcw,
  StickyNote,
} from 'lucide-react';
import {
  STATUS_LIST,
  type DateRangePreset,
  type Hospital,
  type VisitType,
} from '../types/hms';
import {
  filterAndSortMasterAdminRows,
  formatCurrency,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  paginateItems,
  resolveDateRangeBounds,
  formatBookedByDisplay,
  type MasterAdminPatientRow,
  type MasterAdminSortDirection,
  type MasterAdminSortField,
} from '../utils/hmsLogic';
import { StatusBadge } from './StatusBadge';
import { VisitTypeBadge } from './VisitTypeBadge';
import { Pagination } from './Pagination';
import { SearchableSelect } from './SearchableSelect';
import { UnifiedFilterPanel } from './UnifiedFilterPanel';
import { FrontDeskFilterControls } from './FrontDeskFilterControls';
import { IconButtonWithTooltip } from './IconButtonWithTooltip';
import { ActionMenu } from './ActionMenu';
import { RevisitChoiceModal } from './modals/RevisitChoiceModal';

interface MasterAdminRegistryTableProps {
  mode: 'arrived' | 'global';
  rows: MasterAdminPatientRow[];
  hospitals: Hospital[];
  loading: boolean;
  isFrontDesk?: boolean;
  viewerRole?: string;
  onViewDetails: (row: MasterAdminPatientRow) => void;
  onEditRow?: (row: MasterAdminPatientRow) => void;
  canEditRow?: (row: MasterAdminPatientRow) => boolean;
  onUpdateRowStatus?: (row: MasterAdminPatientRow, newStatus: string) => Promise<void> | void;
  onRevisitSchedule?: (row: MasterAdminPatientRow) => void;
  onRevisitArrived?: (row: MasterAdminPatientRow) => void;
  onAddPatientNote?: (row: MasterAdminPatientRow) => void;
}

const COLUMNS: Array<{
  key: MasterAdminSortField;
  label: string;
  minWidthClass?: string;
}> = [
  { key: 'patientId', label: 'Patient ID', minWidthClass: 'w-[115px]' },
  { key: 'patientName', label: 'Patient Name', minWidthClass: 'min-w-[185px]' },
  { key: 'patientMobile', label: 'Mobile Number', minWidthClass: 'min-w-[135px]' },
  { key: 'hospitalName', label: 'Hospital Name', minWidthClass: 'min-w-[175px]' },
  { key: 'bookedBy', label: 'Booked By', minWidthClass: 'min-w-[155px]' },
  { key: 'bookingDate', label: 'Booking Date', minWidthClass: 'w-[125px]' },
  { key: 'appointmentDate', label: 'Appointment Date', minWidthClass: 'w-[140px]' },
  { key: 'source', label: 'Source', minWidthClass: 'min-w-[130px]' },
  { key: 'visitType', label: 'Visit Type', minWidthClass: 'w-[105px]' },
  { key: 'currentStatus', label: 'Current Status', minWidthClass: 'min-w-[150px]' },
];

const ARRIVED_EXTRA_SORT_COLUMNS: Array<{
  key: MasterAdminSortField;
  label: string;
  minWidthClass?: string;
}> = [
  { key: 'surgeryName', label: 'Surgery / Procedure', minWidthClass: 'min-w-[170px]' },
  { key: 'packageAmount', label: 'Package Amount', minWidthClass: 'min-w-[130px]' },
  { key: 'followUpDate', label: 'Follow-up Date', minWidthClass: 'w-[125px]' },
];

export const MasterAdminRegistryTable: React.FC<MasterAdminRegistryTableProps> = ({
  mode,
  rows,
  hospitals,
  loading,
  isFrontDesk = false,
  viewerRole,
  onViewDetails,
  onEditRow,
  canEditRow,
  onUpdateRowStatus,
  onRevisitSchedule,
  onRevisitArrived,
  onAddPatientNote,
}) => {
  const todayDate = getLocalIsoDate();
  const isArrivedMode = mode === 'arrived';
  const defaultFrontDeskPreset: DateRangePreset = 'all';

  const [searchTerm, setSearchTerm] = useState('');
  const [revisitPopupRow, setRevisitPopupRow] = useState<MasterAdminPatientRow | null>(null);
  const [hospitalFilter, setHospitalFilter] = useState('All');
  const [appointmentDateFilter, setAppointmentDateFilter] = useState('');
  const [bookingDateFilter, setBookingDateFilter] = useState('');
  const [visitTypeFilter, setVisitTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState<MasterAdminSortField>('appointmentDate');
  const [sortDir, setSortDir] = useState<MasterAdminSortDirection>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Front Desk multi-select & Date Range filter state
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePreset>(
    isFrontDesk ? defaultFrontDeskPreset : 'all'
  );
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [visitTypesFilter, setVisitTypesFilter] = useState<VisitType[]>([]);
  const [statusesFilter, setStatusesFilter] = useState<string[]>([]);

  // Unified Filter Panel state & draft controls
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftHospital, setDraftHospital] = useState('All');
  const [draftAppointmentDate, setDraftAppointmentDate] = useState('');
  const [draftBookingDate, setDraftBookingDate] = useState('');
  const [draftVisitType, setDraftVisitType] = useState('All');
  const [draftStatus, setDraftStatus] = useState('All');
  const [draftDateRangePreset, setDraftDateRangePreset] = useState<DateRangePreset>(
    isFrontDesk ? defaultFrontDeskPreset : 'all'
  );
  const [draftCustomStartDate, setDraftCustomStartDate] = useState('');
  const [draftCustomEndDate, setDraftCustomEndDate] = useState('');
  const [draftVisitTypes, setDraftVisitTypes] = useState<VisitType[]>([]);
  const [draftStatuses, setDraftStatuses] = useState<string[]>([]);

  const activeDateBounds = useMemo(() => {
    if (!isFrontDesk && mode !== 'global') return null;
    return resolveDateRangeBounds(dateRangePreset, todayDate, customStartDate, customEndDate);
  }, [isFrontDesk, mode, dateRangePreset, todayDate, customStartDate, customEndDate]);

  const filteredAndSorted = useMemo(() => {
    if (isFrontDesk) {
      return filterAndSortMasterAdminRows(rows, {
        searchTerm,
        hospitalFilter,
        dateStart: activeDateBounds?.startDate,
        dateEnd: activeDateBounds?.endDate,
        dateMatchFallbackToBooking: mode === 'global',
        visitTypeFilters: visitTypesFilter,
        statusFilters: statusesFilter,
        sortBy,
        sortDir,
      });
    }
    return filterAndSortMasterAdminRows(rows, {
      searchTerm,
      hospitalFilter,
      dateStart: mode === 'global' ? activeDateBounds?.startDate : undefined,
      dateEnd: mode === 'global' ? activeDateBounds?.endDate : undefined,
      dateMatchFallbackToBooking: mode === 'global',
      appointmentDateFilter: activeDateBounds ? '' : appointmentDateFilter,
      bookingDateFilter,
      visitTypeFilter,
      statusFilter: isArrivedMode ? 'All' : statusFilter,
      sortBy,
      sortDir,
    });
  }, [
    isFrontDesk,
    mode,
    rows,
    searchTerm,
    hospitalFilter,
    activeDateBounds,
    visitTypesFilter,
    statusesFilter,
    appointmentDateFilter,
    bookingDateFilter,
    visitTypeFilter,
    statusFilter,
    isArrivedMode,
    sortBy,
    sortDir,
  ]);

  const paginated = useMemo(
    () => paginateItems(filteredAndSorted, page, pageSize),
    [filteredAndSorted, page, pageSize]
  );

  const isDateRangeActive =
    dateRangePreset !== 'all' &&
    (dateRangePreset !== 'custom' || Boolean(customStartDate || customEndDate));

  const activeFilterCount = isFrontDesk
    ? (isDateRangeActive ? 1 : 0) +
      visitTypesFilter.length +
      statusesFilter.length +
      (hospitalFilter !== 'All' ? 1 : 0)
    : (hospitalFilter !== 'All' ? 1 : 0) +
      (mode === 'global' && isDateRangeActive ? 1 : appointmentDateFilter !== '' ? 1 : 0) +
      (bookingDateFilter !== '' ? 1 : 0) +
      (visitTypeFilter !== 'All' ? 1 : 0) +
      (!isArrivedMode && statusFilter !== 'All' ? 1 : 0);

  const handleToggleSort = (field: MasterAdminSortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'appointmentDate' || field === 'bookingDate' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftHospital(hospitalFilter);
      setDraftAppointmentDate(appointmentDateFilter);
      setDraftBookingDate(bookingDateFilter);
      setDraftVisitType(visitTypeFilter);
      setDraftStatus(statusFilter);
      setDraftDateRangePreset(dateRangePreset);
      setDraftCustomStartDate(customStartDate);
      setDraftCustomEndDate(customEndDate);
      setDraftVisitTypes(visitTypesFilter);
      setDraftStatuses(statusesFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setHospitalFilter(draftHospital);
    setAppointmentDateFilter(draftAppointmentDate);
    setBookingDateFilter(draftBookingDate);
    setVisitTypeFilter(draftVisitType);
    setDateRangePreset(draftDateRangePreset);
    setCustomStartDate(draftCustomStartDate);
    setCustomEndDate(draftCustomEndDate);
    setVisitTypesFilter(draftVisitTypes);
    setStatusesFilter(draftStatuses);
    if (!isArrivedMode) {
      setStatusFilter(draftStatus);
    }
    setPage(1);
  };

  const handleResetFilters = () => {
    setHospitalFilter('All');
    setAppointmentDateFilter('');
    setBookingDateFilter('');
    setVisitTypeFilter('All');
    setStatusFilter('All');
    setDateRangePreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setVisitTypesFilter([]);
    setStatusesFilter([]);
    setDraftHospital('All');
    setDraftAppointmentDate('');
    setDraftBookingDate('');
    setDraftVisitType('All');
    setDraftStatus('All');
    setDraftDateRangePreset('all');
    setDraftCustomStartDate('');
    setDraftCustomEndDate('');
    setDraftVisitTypes([]);
    setDraftStatuses([]);
    setPage(1);
  };

  const renderStatusCell = (status: string) => {
    if (status === 'Not Arrived') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11.5px] font-semibold border border-rose-200 bg-rose-50 text-rose-800 whitespace-nowrap">
          <span>Not Arrived</span>
        </span>
      );
    }
    return <StatusBadge status={status} />;
  };

  const renderSortIcon = (field: MasterAdminSortField) => {
    if (sortBy !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-blue-600 shrink-0" />
    );
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 sm:px-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0 max-w-lg">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder={
              isArrivedMode
                ? 'Search arrived patient ID, name, mobile, hospital, or booked by...'
                : 'Search patient ID, name, mobile, hospital, booked by, or status...'
            }
            aria-label={isArrivedMode ? 'Search arrived patients' : 'Search global patient registry'}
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

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 shrink-0">
          <div className="text-xs text-slate-500 tabular-nums mr-1">
            {isArrivedMode ? 'Arrived Patients:' : 'Registered Patients:'}{' '}
            <strong className="text-slate-900 font-semibold">{filteredAndSorted.length}</strong>
          </div>

          {/* Mobile / Quick Sort Control */}
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Sort by column"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as MasterAdminSortField);
                setPage(1);
              }}
              className="h-10 bg-white border border-slate-300 rounded-lg px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
            >
              {(isArrivedMode ? [...COLUMNS, ...ARRIVED_EXTRA_SORT_COLUMNS] : COLUMNS).map((col) => (
                <option key={col.key} value={col.key}>
                  Sort: {col.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              aria-label={`Sort direction: ${sortDir === 'asc' ? 'Ascending' : 'Descending'}`}
              title={sortDir === 'asc' ? 'Ascending order' : 'Descending order'}
              className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              {sortDir === 'asc' ? (
                <ArrowUp className="w-4 h-4 text-blue-600" />
              ) : (
                <ArrowDown className="w-4 h-4 text-blue-600" />
              )}
            </button>
          </div>

          <UnifiedFilterPanel
            open={filterPanelOpen}
            onToggle={handleToggleFilterPanel}
            onClose={() => setFilterPanelOpen(false)}
            onApply={handleApplyFilters}
            onReset={handleResetFilters}
            activeCount={activeFilterCount}
            panelWidth={isFrontDesk ? 580 : 520}
            resetLabel={isFrontDesk ? 'Clear All' : 'Reset Filters'}
            title={
              isArrivedMode ? 'Arrived Patients Filters' : 'Global Patient Registry Filters'
            }
            subtitle={
              isFrontDesk
                ? isArrivedMode
                  ? 'Filter arrived patients by date range, visit type, and stage / status'
                  : 'Filter patient registry by date range, visit type, and stage / status'
                : isArrivedMode
                  ? 'Filter arrived patients across all registered hospitals by hospital, dates, and visit type'
                  : 'Filter centralized patient records across all hospitals by hospital, dates, visit type, and status'
            }
          >
            {isFrontDesk ? (
              <div className="space-y-4">
                {hospitals.length > 1 && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">Hospital</label>
                    <SearchableSelect
                      ariaLabel="Hospital Filter"
                      value={draftHospital}
                      onChange={setDraftHospital}
                      options={[
                        { value: 'All', label: 'All Registered Hospitals' },
                        ...hospitals.map((h) => ({
                          value: h.id,
                          label: h.name,
                          sublabel: h.code,
                        })),
                      ]}
                    />
                  </div>
                )}
                <FrontDeskFilterControls
                  todayDate={todayDate}
                  datePreset={draftDateRangePreset}
                  onChangeDatePreset={(preset) => {
                    setDraftDateRangePreset(preset);
                    if (preset !== 'custom') {
                      setDraftCustomStartDate('');
                      setDraftCustomEndDate('');
                    }
                  }}
                  customStartDate={draftCustomStartDate}
                  onChangeCustomStartDate={setDraftCustomStartDate}
                  customEndDate={draftCustomEndDate}
                  onChangeCustomEndDate={setDraftCustomEndDate}
                  selectedVisitTypes={draftVisitTypes}
                  onToggleVisitType={(vt) =>
                    setDraftVisitTypes((prev) =>
                      prev.includes(vt) ? prev.filter((item) => item !== vt) : [...prev, vt]
                    )
                  }
                  selectedStatuses={draftStatuses}
                  onToggleStatus={(st) =>
                    setDraftStatuses((prev) =>
                      prev.includes(st) ? prev.filter((item) => item !== st) : [...prev, st]
                    )
                  }
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {hospitals.length > 1 && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700">Hospital</label>
                    <SearchableSelect
                      ariaLabel="Hospital Filter"
                      value={draftHospital}
                      onChange={setDraftHospital}
                      options={[
                        { value: 'All', label: 'All Registered Hospitals' },
                        ...hospitals.map((h) => ({
                          value: h.id,
                          label: h.name,
                          sublabel: h.code,
                        })),
                      ]}
                    />
                  </div>
                )}

                {mode === 'global' && (
                  <div className="space-y-2.5 sm:col-span-2 pb-2 border-b border-slate-100">
                    <label className="block text-xs font-bold text-slate-700">
                      Date Range Preset
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { value: 'all', label: 'All Dates' },
                          { value: 'today', label: 'Today' },
                          { value: 'yesterday', label: 'Yesterday' },
                          { value: 'last_7_days', label: 'Last 7 Days' },
                          { value: 'last_30_days', label: 'Last 30 Days' },
                          { value: 'this_month', label: 'This Month' },
                          { value: 'custom', label: 'Custom Range' },
                        ] as Array<{ value: DateRangePreset; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            setDraftDateRangePreset(opt.value);
                            if (opt.value !== 'all') {
                              setDraftAppointmentDate('');
                            }
                            if (opt.value !== 'custom') {
                              setDraftCustomStartDate('');
                              setDraftCustomEndDate('');
                            }
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                            draftDateRangePreset === opt.value
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {draftDateRangePreset === 'custom' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Start Date
                          </label>
                          <input
                            type="date"
                            value={draftCustomStartDate}
                            onChange={(e) => setDraftCustomStartDate(e.target.value)}
                            aria-label="Custom Start Date"
                            className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            End Date
                          </label>
                          <input
                            type="date"
                            value={draftCustomEndDate}
                            onChange={(e) => setDraftCustomEndDate(e.target.value)}
                            aria-label="Custom End Date"
                            className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Appointment Date
                    </label>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftAppointmentDate(todayDate);
                          setDraftDateRangePreset('all');
                          setDraftCustomStartDate('');
                          setDraftCustomEndDate('');
                        }}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                          draftAppointmentDate === todayDate
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftAppointmentDate('')}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                          draftAppointmentDate === ''
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        All
                      </button>
                    </div>
                  </div>
                  <input
                    type="date"
                    value={draftAppointmentDate}
                    onChange={(e) => {
                      setDraftAppointmentDate(e.target.value);
                      if (e.target.value) {
                        setDraftDateRangePreset('all');
                        setDraftCustomStartDate('');
                        setDraftCustomEndDate('');
                      }
                    }}
                    aria-label="Appointment Date Filter"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-slate-700">
                      Booking Date
                    </label>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setDraftBookingDate(todayDate)}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                          draftBookingDate === todayDate
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftBookingDate('')}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                          draftBookingDate === ''
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        All
                      </button>
                    </div>
                  </div>
                  <input
                    type="date"
                    value={draftBookingDate}
                    onChange={(e) => setDraftBookingDate(e.target.value)}
                    aria-label="Booking Date Filter"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Visit Type</label>
                  <SearchableSelect
                    ariaLabel="Visit Type Filter"
                    searchable={false}
                    value={draftVisitType}
                    onChange={setDraftVisitType}
                    options={[
                      { value: 'All', label: 'All Visit Types' },
                      { value: 'New', label: 'New' },
                      { value: 'Revisit', label: 'Revisit' },
                    ]}
                  />
                </div>

                {!isArrivedMode && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Current Status
                    </label>
                    <SearchableSelect
                      ariaLabel="Current Status Filter"
                      value={draftStatus}
                      onChange={setDraftStatus}
                      options={[
                        { value: 'All', label: 'All Statuses' },
                        ...STATUS_LIST.map((s) => ({ value: s, label: s })),
                        { value: 'Surgery Lost', label: 'Surgery Lost' },
                        { value: 'Not Arrived', label: 'Not Arrived' },
                      ]}
                    />
                  </div>
                )}
              </div>
            )}
          </UnifiedFilterPanel>
        </div>
      </div>

      {/* Desktop Table View */}
      <div className="hidden md:block hms-table-wrap">
        <table className="hms-table w-full text-left border-collapse">
          <thead>
            <tr>
              {COLUMNS.map((col, idx) => (
                <th
                  key={col.key}
                  className={`py-3.5 ${
                    idx === 0 ? 'pl-5 pr-3' : 'px-3.5'
                  } whitespace-nowrap ${col.minWidthClass || ''}`}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleSort(col.key)}
                    className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 transition-colors cursor-pointer"
                  >
                    <span>{col.label}</span>
                    {renderSortIcon(col.key)}
                  </button>
                </th>
              ))}
              {isArrivedMode &&
                ARRIVED_EXTRA_SORT_COLUMNS.map((col) => (
                  <th
                    key={col.key}
                    className={`py-3.5 px-3.5 whitespace-nowrap ${col.minWidthClass || ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSort(col.key)}
                      className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 transition-colors cursor-pointer"
                    >
                      <span>{col.label}</span>
                      {renderSortIcon(col.key)}
                    </button>
                  </th>
                ))}
              {isArrivedMode && (
                <th className="py-3.5 px-3.5 whitespace-nowrap min-w-[200px] font-display text-xs font-bold text-slate-700">
                  Clinical Remarks &amp; Notes
                </th>
              )}
              <th className="py-3.5 pl-2.5 pr-5 text-right whitespace-nowrap w-[112px] font-display text-xs font-bold text-slate-700">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="text-[13px]">
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td colSpan={COLUMNS.length + (isArrivedMode ? 5 : 1)} className="py-4 px-5">
                    <div className="h-4 bg-slate-100 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : paginated.items.length === 0 ? (
              <tr>
                <td colSpan={COLUMNS.length + (isArrivedMode ? 5 : 1)} className="py-14 px-4 text-center">
                  {isArrivedMode ? (
                    <UserCheck className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                  ) : (
                    <Users className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                  )}
                  <p className="text-sm font-semibold text-slate-700">
                    {isArrivedMode
                      ? 'No arrived patients found'
                      : 'No registered patients found'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {searchTerm || activeFilterCount > 0
                      ? 'Adjust your search query or filters to view matching records.'
                      : isArrivedMode
                        ? 'Patients marked as Arrived across any registered hospital will appear here.'
                        : 'Registered patients from all hospitals will appear here automatically.'}
                  </p>
                  {isFrontDesk && (searchTerm || activeFilterCount > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchTerm('');
                        handleResetFilters();
                      }}
                      className="mt-3 px-3.5 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 cursor-pointer"
                    >
                      Clear All
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              paginated.items.map((row) => {
                const allowEdit =
                  Boolean(onEditRow) &&
                  (canEditRow ? canEditRow(row) : row.canEdit !== false);
                const allowStatusEdit =
                  Boolean(onUpdateRowStatus) &&
                  (canEditRow ? canEditRow(row) : row.canEdit !== false);
                const bookedByDisplay = formatBookedByDisplay(
                  row.appointment,
                  [],
                  hospitals,
                  row.patient,
                  viewerRole || (isFrontDesk ? 'front_desk' : 'admin')
                );
                return (
                <tr
                  key={row.id}
                  className="hover:bg-blue-50/40 transition-colors duration-150 group"
                >
                  <td className="py-3.5 pl-5 pr-3 font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                    {row.patientId}
                  </td>
                  <td className="py-3.5 px-3.5">
                    <button
                      type="button"
                      onClick={() => onViewDetails(row)}
                      className="flex items-center gap-3 text-left w-full group-hover:text-blue-700 transition-colors cursor-pointer"
                    >
                      <div
                        className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                          row.patientName
                        )}`}
                      >
                        {getPatientInitials(row.patientName)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-[13.5px] font-bold text-slate-900 group-hover:text-blue-700 truncate max-w-[180px]">
                          {row.patientName || 'Unknown Patient'}
                        </div>
                        {row.appointment?.doctorName && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                            {row.appointment.doctorName}
                          </div>
                        )}
                      </div>
                    </button>
                  </td>
                  <td className="py-3.5 px-3.5 text-slate-700 tabular-nums whitespace-nowrap">
                    {row.patientMobile || '—'}
                  </td>
                  <td className="py-3.5 px-3.5 text-slate-800 font-medium">
                    <div className="max-w-[190px] truncate" title={row.hospitalName}>
                      {row.hospitalName}
                    </div>
                  </td>
                  <td className="py-3.5 px-3.5">
                    <div className="font-medium text-slate-800 max-w-[165px] truncate" title={bookedByDisplay}>
                      {bookedByDisplay}
                    </div>
                  </td>
                  <td className="py-3.5 px-3.5 text-slate-700 tabular-nums whitespace-nowrap">
                    {row.bookingDate || '—'}
                  </td>
                  <td className="py-3.5 px-3.5 tabular-nums whitespace-nowrap">
                    <div className="font-medium text-slate-900">
                      {row.appointmentDate || '—'}
                    </div>
                    {row.appointmentTime && (
                      <div className="text-[11px] text-slate-500">{row.appointmentTime}</div>
                    )}
                  </td>
                  <td className="py-3.5 px-3.5 whitespace-nowrap text-xs font-medium text-slate-700">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                      {row.source || '—'}
                    </span>
                  </td>
                  <td className="py-3.5 px-3.5 whitespace-nowrap">
                    <VisitTypeBadge visitType={row.visitType} />
                  </td>
                  <td className="py-3.5 px-3.5 whitespace-nowrap">
                    {isArrivedMode && allowStatusEdit && onUpdateRowStatus ? (
                      <select
                        aria-label={`Workflow status for ${row.patientName}`}
                        value={row.currentStatus === 'Follow-Up' ? 'Follow Up' : row.currentStatus}
                        onChange={(e) => onUpdateRowStatus(row, e.target.value)}
                        className="h-[32px] px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 cursor-pointer"
                      >
                        {STATUS_LIST.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    ) : (
                      renderStatusCell(row.currentStatus)
                    )}
                  </td>
                  {isArrivedMode && (() => {
                    const pkgAmt =
                      row.packageAmount ??
                      row.appointment?.packageAmount ??
                      row.appointment?.surgeryBudget ??
                      null;
                    const surgName = String(
                      row.surgeryName || row.appointment?.surgeryName || ''
                    ).trim();
                    const fuDate = String(
                      row.followUpDate ||
                        row.appointment?.nextFollowUpDate ||
                        row.appointment?.followUpDate ||
                        ''
                    ).trim();
                    const clinRemarks = String(
                      row.clinicalRemarks ||
                        row.appointment?.packageRemarks ||
                        row.appointment?.remarks ||
                        row.appointment?.followUpNotes ||
                        ''
                    ).trim();
                    return (
                      <>
                        <td className="py-3.5 px-3.5 text-slate-800 font-medium">
                          <div className="max-w-[180px] truncate" title={surgName || undefined}>
                            {surgName || '—'}
                          </div>
                        </td>
                        <td className="py-3.5 px-3.5 font-semibold text-violet-800 tabular-nums whitespace-nowrap">
                          {pkgAmt != null ? formatCurrency(pkgAmt) : '—'}
                        </td>
                        <td className="py-3.5 px-3.5 text-slate-700 tabular-nums whitespace-nowrap">
                          {fuDate || '—'}
                        </td>
                        <td className="py-3.5 px-3.5 text-slate-700">
                          <div className="max-w-[220px] truncate" title={clinRemarks || undefined}>
                            {clinRemarks || '—'}
                          </div>
                        </td>
                      </>
                    );
                  })()}
                  <td className="py-3.5 pl-2.5 pr-5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {mode === 'global' && (Boolean(onRevisitArrived) || Boolean(onRevisitSchedule)) && (
                        <button
                          type="button"
                          onClick={() => setRevisitPopupRow(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 hover:bg-teal-100 cursor-pointer shadow-2xs"
                          title="Patient Revisit"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Revisit</span>
                        </button>
                      )}
                      <IconButtonWithTooltip
                        tooltip="View Details"
                        icon={Eye}
                        onClick={() => onViewDetails(row)}
                      />
                      {allowEdit && onEditRow && (
                        <IconButtonWithTooltip
                          tooltip="Edit Record"
                          icon={Pencil}
                          variant="indigo"
                          onClick={() => onEditRow(row)}
                        />
                      )}
                      <ActionMenu
                        ariaLabel={`More actions for ${row.patientName}`}
                        items={[
                          onAddPatientNote && {
                            label: 'Add Note',
                            icon: StickyNote,
                            onClick: () => onAddPatientNote(row),
                          },
                          {
                            label: 'View Details',
                            icon: Eye,
                            onClick: () => onViewDetails(row),
                          },
                          allowEdit &&
                            onEditRow && {
                              label: 'Edit Record',
                              icon: Pencil,
                              onClick: () => onEditRow(row),
                            },
                          mode === 'global' &&
                            (Boolean(onRevisitArrived) || Boolean(onRevisitSchedule)) && {
                              label: 'Patient Revisit',
                              icon: RotateCcw,
                              onClick: () => setRevisitPopupRow(row),
                            },
                        ].filter(Boolean) as any[]}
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

      {/* Responsive Mobile Cards */}
      <div className="md:hidden divide-y divide-slate-100">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="bg-white rounded-xl border border-slate-200 p-4 animate-pulse space-y-2.5"
            >
              <div className="h-4 bg-slate-100 rounded w-1/2" />
              <div className="h-3 bg-slate-100 rounded w-3/4" />
            </div>
          ))
        ) : paginated.items.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 py-12 px-4 text-center">
            {isArrivedMode ? (
              <UserCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            ) : (
              <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            )}
            <p className="text-sm font-semibold text-slate-700">
              {isArrivedMode ? 'No arrived patients found' : 'No registered patients found'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {searchTerm || activeFilterCount > 0
                ? 'Adjust your search query or filters.'
                : 'Matching records will appear here automatically.'}
            </p>
            {isFrontDesk && (searchTerm || activeFilterCount > 0) && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  handleResetFilters();
                }}
                className="mt-3 px-3.5 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>
        ) : (
          paginated.items.map((row) => {
            const allowEdit =
              Boolean(onEditRow) &&
              (canEditRow ? canEditRow(row) : row.canEdit !== false);
            const allowStatusEdit =
              Boolean(onUpdateRowStatus) &&
              (canEditRow ? canEditRow(row) : row.canEdit !== false);
            const bookedByDisplay = formatBookedByDisplay(
              row.appointment,
              [],
              hospitals,
              row.patient,
              viewerRole || (isFrontDesk ? 'front_desk' : 'admin')
            );
            return (
            <div
              key={row.id}
              className="w-full text-left bg-white p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                      row.patientName
                    )}`}
                  >
                    {getPatientInitials(row.patientName)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-slate-900 truncate">
                      {row.patientName || 'Unknown Patient'}
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-slate-600 tabular-nums">
                      {row.patientId}
                    </div>
                  </div>
                </div>
                <VisitTypeBadge visitType={row.visitType} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {isArrivedMode && allowStatusEdit && onUpdateRowStatus ? (
                  <select
                    aria-label={`Workflow status for ${row.patientName}`}
                    value={row.currentStatus === 'Follow-Up' ? 'Follow Up' : row.currentStatus}
                    onChange={(e) => onUpdateRowStatus(row, e.target.value)}
                    className="h-[32px] px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 cursor-pointer"
                  >
                    {STATUS_LIST.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                ) : (
                  renderStatusCell(row.currentStatus)
                )}
                <span className="inline-flex items-center gap-1 text-xs text-slate-600 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  {row.patientMobile || '—'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-100 text-xs">
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Hospital Name</div>
                  <div className="font-semibold text-slate-800 flex items-center gap-1 mt-0.5 truncate">
                    <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{row.hospitalName}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Booked By</div>
                  <div className="font-semibold text-slate-800 mt-0.5 truncate" title={bookedByDisplay}>
                    {bookedByDisplay}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Booking Date</div>
                  <div className="font-medium text-slate-700 tabular-nums mt-0.5 flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{row.bookingDate || '—'}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 font-medium">Appointment Date</div>
                  <div className="font-medium text-slate-800 tabular-nums mt-0.5">
                    {row.appointmentDate || '—'}
                    {row.appointmentTime ? ` · ${row.appointmentTime}` : ''}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-[11px] text-slate-400 font-medium">Source</div>
                  <div className="font-medium text-slate-800 mt-0.5">
                    {row.source || '—'}
                  </div>
                </div>
                {isArrivedMode && (() => {
                  const pkgAmt =
                    row.packageAmount ??
                    row.appointment?.packageAmount ??
                    row.appointment?.surgeryBudget ??
                    null;
                  const surgName = String(
                    row.surgeryName || row.appointment?.surgeryName || ''
                  ).trim();
                  const fuDate = String(
                    row.followUpDate ||
                      row.appointment?.nextFollowUpDate ||
                      row.appointment?.followUpDate ||
                      ''
                  ).trim();
                  const clinRemarks = String(
                    row.clinicalRemarks ||
                      row.appointment?.packageRemarks ||
                      row.appointment?.remarks ||
                      row.appointment?.followUpNotes ||
                      ''
                  ).trim();
                  return (
                    <>
                      <div>
                        <div className="text-[11px] text-slate-400 font-medium">
                          Surgery / Procedure
                        </div>
                        <div className="font-semibold text-slate-800 mt-0.5 truncate">
                          {surgName || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400 font-medium">
                          Package Amount
                        </div>
                        <div className="font-semibold text-violet-800 tabular-nums mt-0.5">
                          {pkgAmt != null ? formatCurrency(pkgAmt) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400 font-medium">
                          Follow-up Date
                        </div>
                        <div className="font-medium text-slate-800 tabular-nums mt-0.5">
                          {fuDate || '—'}
                        </div>
                      </div>
                      <div className="col-span-2">
                        <div className="text-[11px] text-slate-400 font-medium">
                          Clinical Remarks &amp; Consultation Notes
                        </div>
                        <div className="font-medium text-slate-700 mt-0.5 break-words">
                          {clinRemarks || '—'}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                {onAddPatientNote && (
                  <button
                    type="button"
                    onClick={() => onAddPatientNote(row)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700 cursor-pointer"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span>Add Note</span>
                  </button>
                )}
                {mode === 'global' && (Boolean(onRevisitArrived) || Boolean(onRevisitSchedule)) && (
                  <button
                    type="button"
                    onClick={() => setRevisitPopupRow(row)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 hover:bg-teal-100 cursor-pointer shadow-2xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Revisit</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onViewDetails(row)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-slate-600" />
                  <span>View Details</span>
                </button>
                {allowEdit && onEditRow && (
                  <button
                    type="button"
                    onClick={() => onEditRow(row)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
              </div>
            </div>
            );
          })
        )}
      </div>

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

      <RevisitChoiceModal
        open={Boolean(revisitPopupRow)}
        patientName={revisitPopupRow?.patientName || ''}
        patientId={revisitPopupRow?.patientId || ''}
        onClose={() => setRevisitPopupRow(null)}
        onArrived={
          onRevisitArrived && revisitPopupRow
            ? () => {
                const row = revisitPopupRow;
                setRevisitPopupRow(null);
                onRevisitArrived(row);
              }
            : undefined
        }
        onSchedule={
          onRevisitSchedule && revisitPopupRow
            ? () => {
                const row = revisitPopupRow;
                setRevisitPopupRow(null);
                onRevisitSchedule(row);
              }
            : undefined
        }
      />
    </div>
  );
};
