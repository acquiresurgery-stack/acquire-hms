import React, { useState, useMemo } from 'react';
import {
  Search,
  Download,
  Eye,
  RefreshCw,
  History,
  Printer,
  UserCheck,
  XCircle,
  Calendar,
  CalendarClock,
  UserX,
  RotateCcw,
  X,
  Pencil,
  StickyNote,
} from 'lucide-react';
import type {
  Appointment,
  DateRangePreset,
  Department,
  Doctor,
  Hospital,
  Patient,
  VisitType,
} from '../types/hms';
import { SOURCE_LIST, STATUS_LIST } from '../types/hms';
import { VisitTypeBadge } from './VisitTypeBadge';
import {
  filterAppointments,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getLeadStatus,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  paginateItems,
  resolveDateRangeBounds,
  resolveDepartmentOptions,
  resolveRecordSource,
  formatBookedByDisplay,
} from '../utils/hmsLogic';
import { StatusBadge } from './StatusBadge';
import { Pagination } from './Pagination';
import { SearchableSelect } from './SearchableSelect';
import { ActionMenu } from './ActionMenu';
import { IconButtonWithTooltip } from './IconButtonWithTooltip';
import { UnifiedFilterPanel } from './UnifiedFilterPanel';
import { FrontDeskFilterControls } from './FrontDeskFilterControls';

interface AppointmentTableProps {
  appointments: Appointment[];
  hospitals: Hospital[];
  departments?: Department[];
  doctors: Doctor[];
  patients?: Patient[];
  loading: boolean;
  isAdmin: boolean;
  isFrontDesk?: boolean;
  scopedHospitalId?: string;
  defaultDateFilter?: string;
  excludeOpdRegistered?: boolean;
  excludeArrivedOrPostArrival?: boolean;
  allAppointmentsForVisitType?: Appointment[];
  canExport?: boolean;
  canRegisterArrival?: boolean;
  canEditAppointment?: (apt: Appointment) => boolean;
  onUpdateStatus: (apt: Appointment) => void;
  onViewDetails: (apt: Appointment) => void;
  onEditAppointment?: (apt: Appointment) => void;
  onViewPatientHistory: (apt: Appointment) => void;
  onQuickArrival: (apt: Appointment) => void;
  onCancelAppointment: (apt: Appointment) => void;
  onRescheduleAppointment?: (apt: Appointment) => void;
  onMarkNotArrived?: (apt: Appointment) => void;
  onScheduleRevisit?: (apt: Appointment) => void;
  onExportCSV: (filtered: Appointment[]) => void;
  onBookNew?: () => void;
  onAddPatientNote?: (apt: Appointment) => void;
  viewerRole?: string;
}

export const AppointmentTable: React.FC<AppointmentTableProps> = ({
  appointments,
  hospitals,
  departments,
  doctors,
  patients,
  loading,
  isAdmin,
  isFrontDesk = false,
  scopedHospitalId,
  defaultDateFilter,
  excludeOpdRegistered,
  excludeArrivedOrPostArrival,
  allAppointmentsForVisitType,
  canExport = true,
  canRegisterArrival = true,
  canEditAppointment,
  onUpdateStatus,
  onViewDetails,
  onEditAppointment,
  onViewPatientHistory,
  onQuickArrival,
  onAddPatientNote,
  onCancelAppointment,
  onRescheduleAppointment,
  onMarkNotArrived,
  onScheduleRevisit,
  onExportCSV,
  onBookNew,
  viewerRole,
}) => {
  const departmentNames = useMemo(
    () => resolveDepartmentOptions(departments),
    [departments]
  );
  const todayDate = getLocalIsoDate();
  const initialDate = defaultDateFilter ?? '';
  const [searchTerm, setSearchTerm] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('All Sources');
  const [statusFilter, setStatusFilter] = useState('All');
  const [visitTypeFilter, setVisitTypeFilter] = useState('All');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [doctorFilter, setDoctorFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState(initialDate);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Front Desk multi-select & Date Range filter state
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePreset>(
    isFrontDesk ? 'today' : 'all'
  );
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [visitTypesFilter, setVisitTypesFilter] = useState<VisitType[]>([]);
  const [statusesFilter, setStatusesFilter] = useState<string[]>([]);

  // Unified Filter Panel state & draft controls
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftDate, setDraftDate] = useState(initialDate);
  const [draftStatus, setDraftStatus] = useState('All');
  const [draftDoctor, setDraftDoctor] = useState('All');
  const [draftVisitType, setDraftVisitType] = useState('All');
  const [draftDepartment, setDraftDepartment] = useState('All');
  const [draftSource, setDraftSource] = useState('All Sources');
  const [draftHospital, setDraftHospital] = useState('All');
  const [draftDateRangePreset, setDraftDateRangePreset] = useState<DateRangePreset>(
    isFrontDesk ? 'today' : 'all'
  );
  const [draftCustomStartDate, setDraftCustomStartDate] = useState('');
  const [draftCustomEndDate, setDraftCustomEndDate] = useState('');
  const [draftVisitTypes, setDraftVisitTypes] = useState<VisitType[]>([]);
  const [draftStatuses, setDraftStatuses] = useState<string[]>([]);

  const activeDateBounds = useMemo(() => {
    if (!isFrontDesk) return null;
    return resolveDateRangeBounds(dateRangePreset, todayDate, customStartDate, customEndDate);
  }, [isFrontDesk, dateRangePreset, todayDate, customStartDate, customEndDate]);

  const filtered = useMemo(() => {
    return filterAppointments(appointments, {
      searchTerm,
      statusFilter: isFrontDesk ? 'All' : statusFilter,
      statusFilters: isFrontDesk ? statusesFilter : undefined,
      visitTypeFilter: isFrontDesk ? 'All' : visitTypeFilter,
      visitTypeFilters: isFrontDesk ? visitTypesFilter : undefined,
      sourceFilter,
      dateFilter: isFrontDesk ? '' : dateFilter,
      dateStart: isFrontDesk ? activeDateBounds?.startDate : undefined,
      dateEnd: isFrontDesk ? activeDateBounds?.endDate : undefined,
      hospitalFilter: isAdmin ? hospitalFilter : 'All',
      departmentFilter,
      doctorFilter,
      scopedHospitalId: isAdmin ? undefined : scopedHospitalId,
      excludeOpdRegistered,
      excludeArrivedOrPostArrival,
      skipQueueDeduplication: isFrontDesk,
      allAppointmentsForVisitType,
      patientsForVisitType: patients,
    });
  }, [
    appointments,
    searchTerm,
    statusFilter,
    statusesFilter,
    visitTypeFilter,
    visitTypesFilter,
    sourceFilter,
    dateFilter,
    activeDateBounds,
    hospitalFilter,
    departmentFilter,
    doctorFilter,
    isAdmin,
    isFrontDesk,
    scopedHospitalId,
    excludeOpdRegistered,
    excludeArrivedOrPostArrival,
    allAppointmentsForVisitType,
    patients,
  ]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, pageSize),
    [filtered, page, pageSize]
  );

  const draftScopedDoctors = useMemo(() => {
    const list = isAdmin
      ? draftHospital === 'All'
        ? doctors
        : doctors.filter((d) => d.hospitalId === draftHospital)
      : doctors.filter((d) => d.hospitalId === scopedHospitalId);
    return list;
  }, [doctors, isAdmin, draftHospital, scopedHospitalId]);

  const isFrontDeskDateActive =
    dateRangePreset !== 'all' &&
    (dateRangePreset !== 'custom' || Boolean(customStartDate || customEndDate));

  const activeFilterCount = isFrontDesk
    ? (isFrontDeskDateActive ? 1 : 0) +
      visitTypesFilter.length +
      statusesFilter.length +
      (doctorFilter !== 'All' ? 1 : 0) +
      (departmentFilter !== 'All' ? 1 : 0) +
      (sourceFilter !== 'All Sources' ? 1 : 0)
    : (dateFilter !== '' ? 1 : 0) +
      (statusFilter !== 'All' ? 1 : 0) +
      (doctorFilter !== 'All' ? 1 : 0) +
      (visitTypeFilter !== 'All' ? 1 : 0) +
      (departmentFilter !== 'All' ? 1 : 0) +
      (sourceFilter !== 'All Sources' ? 1 : 0) +
      (isAdmin && hospitalFilter !== 'All' ? 1 : 0);

  const hasActiveFilters = searchTerm !== '' || activeFilterCount > 0;

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftDate(dateFilter);
      setDraftStatus(statusFilter);
      setDraftDoctor(doctorFilter);
      setDraftVisitType(visitTypeFilter);
      setDraftDepartment(departmentFilter);
      setDraftSource(sourceFilter);
      setDraftHospital(hospitalFilter);
      setDraftDateRangePreset(dateRangePreset);
      setDraftCustomStartDate(customStartDate);
      setDraftCustomEndDate(customEndDate);
      setDraftVisitTypes(visitTypesFilter);
      setDraftStatuses(statusesFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setDateFilter(draftDate);
    setStatusFilter(draftStatus);
    setDoctorFilter(draftDoctor);
    setVisitTypeFilter(draftVisitType);
    setDepartmentFilter(draftDepartment);
    setSourceFilter(draftSource);
    setDateRangePreset(draftDateRangePreset);
    setCustomStartDate(draftCustomStartDate);
    setCustomEndDate(draftCustomEndDate);
    setVisitTypesFilter(draftVisitTypes);
    setStatusesFilter(draftStatuses);
    if (isAdmin) {
      setHospitalFilter(draftHospital);
    }
    setPage(1);
  };

  const resetFilters = () => {
    setHospitalFilter('All');
    setSourceFilter('All Sources');
    setStatusFilter('All');
    setVisitTypeFilter('All');
    setDepartmentFilter('All');
    setDoctorFilter('All');
    setDateFilter('');
    setDateRangePreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setVisitTypesFilter([]);
    setStatusesFilter([]);
    setDraftHospital('All');
    setDraftSource('All Sources');
    setDraftStatus('All');
    setDraftVisitType('All');
    setDraftDepartment('All');
    setDraftDoctor('All');
    setDraftDate('');
    setDraftDateRangePreset('all');
    setDraftCustomStartDate('');
    setDraftCustomEndDate('');
    setDraftVisitTypes([]);
    setDraftStatuses([]);
    setPage(1);
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
      {/* Toolbar & Unified Filter Button */}
      <div className="p-4 sm:px-5 border-b border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search by patient name, ID, mobile, or doctor..."
              aria-label="Search appointments"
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

          {/* Top-Right Unified Filter & Export Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            <UnifiedFilterPanel
              open={filterPanelOpen}
              onToggle={handleToggleFilterPanel}
              onClose={() => setFilterPanelOpen(false)}
              onApply={handleApplyFilters}
              onReset={resetFilters}
              activeCount={activeFilterCount}
              panelWidth={isFrontDesk ? 580 : 520}
              resetLabel={isFrontDesk ? 'Clear All' : 'Reset Filters'}
              title="Scheduled Roster Filters"
              subtitle={
                isFrontDesk
                  ? 'Combine date range, visit type, stage/status, doctor, department, and source filters'
                  : 'Filter appointments by date, status, doctor, visit type, and more'
              }
            >
              {isFrontDesk ? (
                <div className="space-y-4">
                  <FrontDeskFilterControls
                    todayDate={todayDate}
                    datePreset={draftDateRangePreset}
                    onChangeDatePreset={setDraftDateRangePreset}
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

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200/80">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">Doctor</label>
                      <SearchableSelect
                        ariaLabel="Doctor"
                        value={draftDoctor}
                        onChange={setDraftDoctor}
                        options={[
                          { value: 'All', label: 'All Doctors' },
                          ...draftScopedDoctors.map((d) => ({
                            value: d.name,
                            label: d.name,
                            sublabel: d.department,
                          })),
                        ]}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Department
                      </label>
                      <SearchableSelect
                        ariaLabel="Department / Treatment"
                        value={draftDepartment}
                        onChange={setDraftDepartment}
                        options={[
                          { value: 'All', label: 'All Treatments / Depts' },
                          ...departmentNames.map((d) => ({ value: d, label: d })),
                        ]}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">Source</label>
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
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-bold text-slate-700">
                        Appointment Date
                      </label>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDraftDate(todayDate)}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                            draftDate === todayDate
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftDate('')}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                            draftDate === ''
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          All Dates
                        </button>
                      </div>
                    </div>
                    <input
                      type="date"
                      value={draftDate}
                      onChange={(e) => setDraftDate(e.target.value)}
                      aria-label="Appointment Date"
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Appointment Status
                    </label>
                    <SearchableSelect
                      ariaLabel="Appointment Status"
                      value={draftStatus}
                      onChange={setDraftStatus}
                      options={[
                        { value: 'All', label: 'All Statuses' },
                        ...STATUS_LIST.map((s) => ({ value: s, label: s })),
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Doctor
                    </label>
                    <SearchableSelect
                      ariaLabel="Doctor"
                      value={draftDoctor}
                      onChange={setDraftDoctor}
                      options={[
                        { value: 'All', label: 'All Doctors' },
                        ...draftScopedDoctors.map((d) => ({
                          value: d.name,
                          label: d.name,
                          sublabel: d.department,
                        })),
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Visit Type
                    </label>
                    <SearchableSelect
                      ariaLabel="Visit Type"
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

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Department / Treatment
                    </label>
                    <SearchableSelect
                      ariaLabel="Department / Treatment"
                      value={draftDepartment}
                      onChange={setDraftDepartment}
                      options={[
                        { value: 'All', label: 'All Treatments / Depts' },
                        ...departmentNames.map((d) => ({ value: d, label: d })),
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
                        Hospital
                      </label>
                      <SearchableSelect
                        ariaLabel="Hospital"
                        value={draftHospital}
                        onChange={(val) => {
                          setDraftHospital(val);
                          setDraftDoctor('All');
                        }}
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
                  )}
                </div>
              )}
            </UnifiedFilterPanel>

            {canExport && (
              <button
                type="button"
                onClick={() => onExportCSV(filtered)}
                className="h-10 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Table Content */}
      <div className="hms-table-wrap">
        <table className="hms-table w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="py-3.5 pl-4 pr-2 whitespace-nowrap">Patient ID</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Patient Name</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Mobile</th>
              {isAdmin && <th className="py-3.5 px-2 whitespace-nowrap">Hospital</th>}
              <th className="py-3.5 px-2 whitespace-nowrap">Booked By</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Treatment / Doctor</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Date & Time</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Source</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Visit Type</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Status</th>
              <th className="py-3.5 pl-2 pr-4 text-right whitespace-nowrap w-[142px]">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 text-[13px]">
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td colSpan={isAdmin ? 11 : 10} className="py-4 px-5">
                    <div className="h-4 bg-slate-100 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : paginated.items.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 11 : 10} className="py-14 px-4 text-center">
                  <div className="max-w-sm mx-auto space-y-2">
                    <Calendar className="w-9 h-9 text-slate-300 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">
                      No matching appointments found
                    </p>
                    <p className="text-xs text-slate-500">
                      {hasActiveFilters
                        ? 'Try adjusting or clearing your active search and filters.'
                        : onBookNew
                          ? 'Book a new appointment to begin tracking patient visits.'
                          : 'No appointments recorded yet.'}
                    </p>
                    {hasActiveFilters ? (
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-2 h-9 px-3.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
                      >
                        {isFrontDesk ? 'Clear All' : 'Reset Filters'}
                      </button>
                    ) : onBookNew ? (
                      <button
                        type="button"
                        onClick={onBookNew}
                        className="mt-2 h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
                      >
                        Book First Appointment
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ) : (
              paginated.items.map((apt) => {
                const hosp = hospitals.find((h) => h.id === apt.hospitalId);
                const linkedPatient = patients?.find(
                  (p) => p.patientId === apt.patientId || p.mobile === apt.patientMobile
                );
                const visitType = getAppointmentVisitType(
                  apt,
                  allAppointmentsForVisitType || appointments,
                  linkedPatient
                );
                const actualStatus = getActualAppointmentStatus(apt);
                const assignedPatientId = getRegisteredPatientId(
                  apt,
                  linkedPatient,
                  allAppointmentsForVisitType || appointments
                );

                return (
                  <tr
                    key={apt.id}
                    className="hover:bg-blue-50/40 transition-colors duration-150"
                  >
                    <td className="py-3.5 pl-3.5 pr-1.5 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                      {assignedPatientId}
                    </td>
                    <td className="py-3.5 px-1.5 align-middle">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                            apt.patientName
                          )}`}
                        >
                          {getPatientInitials(apt.patientName)}
                        </div>
                        <div
                          className="font-display text-[14px] font-bold text-slate-900 max-w-[150px] truncate"
                          title={apt.patientName}
                        >
                          {apt.patientName}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-1.5 align-middle text-slate-600 tabular-nums whitespace-nowrap">
                      {apt.patientMobile}
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-1.5 align-middle text-slate-700">
                        <div
                          className="max-w-[124px] truncate font-medium"
                          title={hosp ? hosp.name : 'Unknown'}
                        >
                          {hosp ? hosp.name : 'Unknown'}
                        </div>
                      </td>
                    )}
                    <td className="py-3.5 px-1.5 align-middle text-slate-700 whitespace-nowrap">
                      <div
                        className="max-w-[140px] truncate font-medium text-slate-900"
                        title={formatBookedByDisplay(
                          apt,
                          allAppointmentsForVisitType || appointments,
                          hospitals,
                          linkedPatient,
                          viewerRole || (isAdmin ? 'admin' : isFrontDesk ? 'front_desk' : 'hospital_admin')
                        )}
                      >
                        {formatBookedByDisplay(
                          apt,
                          allAppointmentsForVisitType || appointments,
                          hospitals,
                          linkedPatient,
                          viewerRole || (isAdmin ? 'admin' : isFrontDesk ? 'front_desk' : 'hospital_admin')
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-1.5 align-middle">
                      <div
                        className="font-semibold text-slate-900 max-w-[155px] truncate"
                        title={apt.chiefComplaint || apt.department}
                      >
                        {apt.chiefComplaint || apt.department}
                      </div>
                      <div
                        className="text-xs text-slate-500 max-w-[155px] truncate"
                        title={`${apt.doctorName}${apt.chiefComplaint && apt.department ? ` · ${apt.department}` : ''}`}
                      >
                        {apt.doctorName}
                        {apt.chiefComplaint && apt.department ? ` · ${apt.department}` : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-1.5 align-middle tabular-nums whitespace-nowrap">
                      <div className="font-medium text-slate-900">{apt.appointmentDate}</div>
                      <div className="text-xs text-slate-500">{apt.appointmentTime}</div>
                    </td>
                    <td className="py-3.5 px-1.5 align-middle text-xs font-medium text-slate-600 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                        {resolveRecordSource(
                          apt,
                          linkedPatient,
                          allAppointmentsForVisitType || appointments
                        )}
                      </span>
                    </td>
                    <td className="py-3.5 px-1.5 align-middle whitespace-nowrap">
                      <VisitTypeBadge visitType={visitType} />
                    </td>
                    <td className="py-3.5 px-1.5 align-middle whitespace-nowrap">
                      <StatusBadge status={actualStatus} />
                      {getLeadStatus(apt) === 'Closed' && (
                        <div className="text-[11px] font-semibold text-emerald-700 mt-1">
                          Lead: Closed
                        </div>
                      )}
                      {apt.cancellationReason && (
                        <div
                          className="text-[11px] font-medium text-rose-700 max-w-[160px] truncate mt-0.5"
                          title={apt.cancellationReason}
                        >
                          Reason: {apt.cancellationReason}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 pl-1.5 pr-3.5 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        {isFrontDesk ? (
                          <>
                            {onEditAppointment &&
                              (!canEditAppointment || canEditAppointment(apt)) && (
                                <IconButtonWithTooltip
                                  tooltip="Edit"
                                  icon={Pencil}
                                  variant="indigo"
                                  onClick={() => onEditAppointment(apt)}
                                />
                              )}
                            {canRegisterArrival && actualStatus !== 'Arrived' && !apt.registrationCompleted && (
                              <IconButtonWithTooltip
                                tooltip="Arrived"
                                icon={UserCheck}
                                variant="teal"
                                onClick={() => onQuickArrival(apt)}
                              />
                            )}
                            <ActionMenu
                              ariaLabel={`More actions for ${apt.patientName}`}
                              items={[
                                onAddPatientNote && {
                                  label: 'Add Note',
                                  icon: StickyNote,
                                  onClick: () => onAddPatientNote(apt),
                                },
                                (canRegisterArrival &&
                                  actualStatus !== 'Arrived' &&
                                  !apt.registrationCompleted) && {
                                  label: 'Mark Arrived',
                                  icon: UserCheck,
                                  onClick: () => onQuickArrival(apt),
                                },
                                (onEditAppointment &&
                                  (!canEditAppointment || canEditAppointment(apt))) && {
                                  label: 'Edit Record',
                                  icon: Pencil,
                                  onClick: () => onEditAppointment(apt),
                                },
                                {
                                  label: 'Update Status',
                                  icon: RefreshCw,
                                  onClick: () => onUpdateStatus(apt),
                                },
                                {
                                  label: 'View Patient History',
                                  icon: History,
                                  onClick: () => onViewPatientHistory(apt),
                                },
                                onScheduleRevisit && {
                                  label: 'Schedule Revisit',
                                  icon: RotateCcw,
                                  onClick: () => onScheduleRevisit(apt),
                                },
                                ((apt.status === 'Scheduled' || apt.status === 'Revisit') &&
                                  Boolean(onRescheduleAppointment)) && {
                                  label: 'Reschedule',
                                  icon: CalendarClock,
                                  onClick: () => onRescheduleAppointment!(apt),
                                },
                                {
                                  label: 'Print Slip',
                                  icon: Printer,
                                  onClick: () => onViewDetails(apt),
                                },
                                (apt.status !== 'Cancelled' && apt.status !== 'Not Arrived') && {
                                  label: 'Cancel Appointment',
                                  icon: XCircle,
                                  variant: 'danger' as const,
                                  onClick: () => onCancelAppointment(apt),
                                },
                              ].filter(Boolean) as any[]}
                            />
                          </>
                        ) : (
                          <>
                            {canRegisterArrival && actualStatus !== 'Arrived' && !apt.registrationCompleted && (
                              <IconButtonWithTooltip
                                tooltip="Mark Arrived"
                                icon={UserCheck}
                                variant="teal"
                                onClick={() => onQuickArrival(apt)}
                              />
                            )}
                            {onEditAppointment &&
                              (!canEditAppointment || canEditAppointment(apt)) && (
                                <IconButtonWithTooltip
                                  tooltip="Edit Record"
                                  icon={Pencil}
                                  variant="indigo"
                                  onClick={() => onEditAppointment(apt)}
                                />
                              )}
                            <IconButtonWithTooltip
                              tooltip="Update Status"
                              icon={RefreshCw}
                              variant="teal"
                              onClick={() => onUpdateStatus(apt)}
                            />
                            <ActionMenu
                              ariaLabel={`More actions for ${apt.patientName}`}
                              items={[
                                onAddPatientNote && {
                                  label: 'Add Note',
                                  icon: StickyNote,
                                  onClick: () => onAddPatientNote(apt),
                                },
                                (canRegisterArrival &&
                                  actualStatus !== 'Arrived' &&
                                  !apt.registrationCompleted) && {
                                  label: 'Mark Arrived',
                                  icon: UserCheck,
                                  onClick: () => onQuickArrival(apt),
                                },
                                (onEditAppointment &&
                                  (!canEditAppointment || canEditAppointment(apt))) && {
                                  label: 'Edit Record',
                                  icon: Pencil,
                                  onClick: () => onEditAppointment(apt),
                                },
                                {
                                  label: 'View Patient History',
                                  icon: History,
                                  onClick: () => onViewPatientHistory(apt),
                                },
                                onScheduleRevisit && {
                                  label: 'Schedule Revisit',
                                  icon: RotateCcw,
                                  onClick: () => onScheduleRevisit(apt),
                                },
                                (canRegisterArrival &&
                                  apt.status === 'Arrived' &&
                                  !apt.registrationCompleted) && {
                                  label: 'Complete Registration',
                                  icon: UserCheck,
                                  onClick: () => onQuickArrival(apt),
                                },
                                ((apt.status === 'Scheduled' || apt.status === 'Revisit') &&
                                  Boolean(onRescheduleAppointment)) && {
                                  label: 'Reschedule',
                                  icon: CalendarClock,
                                  onClick: () => onRescheduleAppointment!(apt),
                                },
                                ((apt.status === 'Scheduled' || apt.status === 'Revisit') &&
                                  Boolean(onMarkNotArrived)) && {
                                  label: 'Mark Not Arrived',
                                  icon: UserX,
                                  variant: 'danger' as const,
                                  onClick: () => onMarkNotArrived!(apt),
                                },
                                {
                                  label: 'Print Slip',
                                  icon: Printer,
                                  onClick: () => onViewDetails(apt),
                                },
                                (apt.status !== 'Cancelled' && apt.status !== 'Not Arrived') && {
                                  label: 'Cancel Appointment',
                                  icon: XCircle,
                                  variant: 'danger' as const,
                                  onClick: () => onCancelAppointment(apt),
                                },
                              ].filter(Boolean) as any[]}
                            />
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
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
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </div>
  );
};
