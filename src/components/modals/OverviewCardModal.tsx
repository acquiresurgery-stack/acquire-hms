import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Eye,
  LayoutGrid,
  Lock,
  RotateCcw,
  Search,
  X,
  StickyNote,
} from 'lucide-react';
import type {
  Appointment,
  Department,
  Doctor,
  Hospital,
  Patient,
  UserRole,
} from '../../types/hms';
import { SOURCE_LIST } from '../../types/hms';
import {
  formatBookedByDisplay,
  formatCurrency,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getLeadStatus,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  paginateItems,
  resolveDepartmentOptions,
  resolveRecordSource,
} from '../../utils/hmsLogic';
import { Pagination } from '../Pagination';
import { SearchableSelect } from '../SearchableSelect';
import { StatusBadge } from '../StatusBadge';
import { UnifiedFilterPanel } from '../UnifiedFilterPanel';
import { VisitTypeBadge } from '../VisitTypeBadge';
import { ActionMenu } from '../ActionMenu';

interface OverviewCardModalProps {
  open: boolean;
  mode?: 'appointments' | 'hospitals';
  cardTitle: string;
  cardDescription?: string;
  statusHeading?: string;
  hospitalName?: string;
  records: Appointment[];
  allAppointments: Appointment[];
  patients: Patient[];
  hospitals: Hospital[];
  departments?: Department[];
  doctors?: Doctor[];
  isAdmin: boolean;
  currentUserRole: UserRole;
  activeDateRangeLabel?: string;
  onClose: () => void;
  onViewDetails?: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
}

export const OverviewCardModal: React.FC<OverviewCardModalProps> = ({
  open,
  mode = 'appointments',
  cardTitle,
  cardDescription,
  statusHeading,
  hospitalName,
  records,
  allAppointments,
  patients,
  hospitals,
  departments,
  doctors = [],
  isAdmin,
  currentUserRole,
  activeDateRangeLabel,
  onClose,
  onViewDetails,
  onAddPatientNote,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('All');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [doctorFilter, setDoctorFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('All Sources');
  const [visitTypeFilter, setVisitTypeFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('');
  const [hospStatusFilter, setHospStatusFilter] = useState('All');

  // Unified Filter Panel state & draft controls
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftHospital, setDraftHospital] = useState('All');
  const [draftDepartment, setDraftDepartment] = useState('All');
  const [draftDoctor, setDraftDoctor] = useState('All');
  const [draftSource, setDraftSource] = useState('All Sources');
  const [draftVisitType, setDraftVisitType] = useState('All');
  const [draftDate, setDraftDate] = useState('');
  const [draftHospStatus, setDraftHospStatus] = useState('All');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Reset additional modal filters when opening a different card (card's base records stay locked)
  useEffect(() => {
    if (!open) {
      setFilterPanelOpen(false);
      return;
    }
    setSearchTerm('');
    setHospitalFilter('All');
    setDepartmentFilter('All');
    setDoctorFilter('All');
    setSourceFilter('All Sources');
    setVisitTypeFilter('All');
    setDateFilter('');
    setHospStatusFilter('All');

    setDraftHospital('All');
    setDraftDepartment('All');
    setDraftDoctor('All');
    setDraftSource('All Sources');
    setDraftVisitType('All');
    setDraftDate('');
    setDraftHospStatus('All');
    setCurrentPage(1);
  }, [open, cardTitle, statusHeading, mode]);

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

  const departmentOptions = useMemo(
    () => resolveDepartmentOptions(departments),
    [departments]
  );

  const doctorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const doc of doctors) {
      if (doc.name?.trim()) {
        map.set(doc.name.trim(), doc.department || '');
      }
    }
    for (const apt of records) {
      const dName = String(apt.doctorName || '').trim();
      if (dName && !map.has(dName)) {
        map.set(dName, apt.department || '');
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, dept]) => ({
        value: name,
        label: name,
        sublabel: dept || undefined,
      }));
  }, [doctors, records]);

  // Filter additional controls on top of the selected card's already-filtered records
  const filteredAppointments = useMemo(() => {
    if (mode !== 'appointments') return [];
    const q = searchTerm.trim().toLowerCase();

    const matched = records.filter((apt) => {
      if (isAdmin && hospitalFilter !== 'All' && apt.hospitalId !== hospitalFilter) {
        return false;
      }
      if (departmentFilter !== 'All' && apt.department !== departmentFilter) {
        return false;
      }
      if (doctorFilter !== 'All' && apt.doctorName !== doctorFilter) {
        return false;
      }
      if (sourceFilter !== 'All Sources' && apt.bookingSource !== sourceFilter) {
        return false;
      }
      if (dateFilter && apt.appointmentDate !== dateFilter) {
        return false;
      }

      const normMob = String(apt.patientMobile || '').trim().toLowerCase();
      const linkedPat =
        patients.find(
          (p) =>
            (apt.patientId &&
              (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
            (normMob && String(p.mobile || '').trim().toLowerCase() === normMob)
        ) || null;

      if (visitTypeFilter !== 'All') {
        const vType = getAppointmentVisitType(apt, allAppointments, linkedPat);
        if (vType !== visitTypeFilter) {
          return false;
        }
      }

      if (q) {
        const regPid = getRegisteredPatientId(apt, linkedPat, allAppointments);
        const bookedBy = formatBookedByDisplay(
          apt,
          allAppointments,
          hospitals,
          linkedPat,
          currentUserRole
        );
        const haystacks = [
          regPid,
          apt.patientId,
          apt.patientName,
          apt.patientMobile,
          apt.doctorName,
          apt.department,
          apt.chiefComplaint,
          apt.surgeryName,
          apt.bookingSource,
          bookedBy,
        ];
        if (!haystacks.some((val) => String(val || '').toLowerCase().includes(q))) {
          return false;
        }
      }

      return true;
    });

    return [...matched].sort((a, b) => {
      const dateCmp = String(b.appointmentDate || '').localeCompare(
        String(a.appointmentDate || '')
      );
      if (dateCmp !== 0) return dateCmp;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }, [
    mode,
    records,
    searchTerm,
    isAdmin,
    hospitalFilter,
    departmentFilter,
    doctorFilter,
    sourceFilter,
    dateFilter,
    visitTypeFilter,
    patients,
    allAppointments,
    hospitals,
    currentUserRole,
  ]);

  const filteredHospitals = useMemo(() => {
    if (mode !== 'hospitals') return [];
    const q = searchTerm.trim().toLowerCase();
    return hospitals.filter((h) => {
      if (hospStatusFilter !== 'All' && h.status !== hospStatusFilter) {
        return false;
      }
      if (q) {
        return (
          h.name.toLowerCase().includes(q) ||
          h.code.toLowerCase().includes(q) ||
          h.contactPerson.toLowerCase().includes(q) ||
          h.phone.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [mode, hospitals, searchTerm, hospStatusFilter]);

  const totalItems =
    mode === 'hospitals' ? filteredHospitals.length : filteredAppointments.length;

  const paginatedAppointments = useMemo(
    () => paginateItems(filteredAppointments, currentPage, pageSize),
    [filteredAppointments, currentPage, pageSize]
  );

  const paginatedHospitals = useMemo(
    () => paginateItems(filteredHospitals, currentPage, pageSize),
    [filteredHospitals, currentPage, pageSize]
  );

  const pagination = mode === 'hospitals' ? paginatedHospitals : paginatedAppointments;

  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    hospitalFilter,
    departmentFilter,
    doctorFilter,
    sourceFilter,
    visitTypeFilter,
    dateFilter,
    hospStatusFilter,
  ]);

  const activeAdditionalFilterCount =
    mode === 'hospitals'
      ? hospStatusFilter !== 'All'
        ? 1
        : 0
      : (isAdmin && hospitalFilter !== 'All' ? 1 : 0) +
        (departmentFilter !== 'All' ? 1 : 0) +
        (doctorFilter !== 'All' ? 1 : 0) +
        (sourceFilter !== 'All Sources' ? 1 : 0) +
        (visitTypeFilter !== 'All' ? 1 : 0) +
        (dateFilter !== '' ? 1 : 0);

  const hasAnyAdditionalFilter =
    activeAdditionalFilterCount > 0 || searchTerm.trim() !== '';

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftHospital(hospitalFilter);
      setDraftDepartment(departmentFilter);
      setDraftDoctor(doctorFilter);
      setDraftSource(sourceFilter);
      setDraftVisitType(visitTypeFilter);
      setDraftDate(dateFilter);
      setDraftHospStatus(hospStatusFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyAdditionalFilters = () => {
    if (mode === 'hospitals') {
      setHospStatusFilter(draftHospStatus);
    } else {
      if (isAdmin) {
        setHospitalFilter(draftHospital);
      }
      setDepartmentFilter(draftDepartment);
      setDoctorFilter(draftDoctor);
      setSourceFilter(draftSource);
      setVisitTypeFilter(draftVisitType);
      setDateFilter(draftDate);
    }
    setCurrentPage(1);
  };

  // Clears additional modal filters ONLY — selected card default filter stays active
  const handleClearAdditionalFilters = () => {
    setSearchTerm('');
    setHospitalFilter('All');
    setDepartmentFilter('All');
    setDoctorFilter('All');
    setSourceFilter('All Sources');
    setVisitTypeFilter('All');
    setDateFilter('');
    setHospStatusFilter('All');

    setDraftHospital('All');
    setDraftDepartment('All');
    setDraftDoctor('All');
    setDraftSource('All Sources');
    setDraftVisitType('All');
    setDraftDate('');
    setDraftHospStatus('All');
    setCurrentPage(1);
  };

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-5 bg-slate-900/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !filterPanelOpen) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="overview-card-modal-title"
        data-testid="overview-card-modal"
        className="w-full max-w-[1160px] max-h-[92vh] bg-white border border-slate-200 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/75 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
              {mode === 'hospitals' ? (
                <Building2 className="w-5 h-5" />
              ) : (
                <LayoutGrid className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="overview-card-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-tight truncate"
              >
                {cardTitle}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-slate-500">
                {hospitalName && (
                  <>
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                      <Building2 className="w-3 h-3 text-slate-500 shrink-0" />
                      <span>{hospitalName}</span>
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>{statusHeading ? `Status: ${statusHeading}` : `Card Filter: ${cardTitle}`}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-medium text-slate-700">
                  {totalItems} {totalItems === 1 ? 'record' : 'records'}
                </span>
                {activeDateRangeLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums text-slate-600">
                      Date: {activeDateRangeLabel}
                    </span>
                  </>
                )}
                {cardDescription && !activeDateRangeLabel && (
                  <>
                    <span aria-hidden="true" className="hidden sm:inline">·</span>
                    <span className="hidden sm:inline truncate">{cardDescription}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close popup"
            data-testid="overview-modal-close"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Toolbar: Search + Additional Filter + Clear Additional + Close */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200/80 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="relative flex-1 min-w-0 sm:max-w-[340px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                mode === 'hospitals'
                  ? 'Search hospital name, code, contact...'
                  : 'Search patient, ID, mobile, doctor...'
              }
              aria-label="Search records in popup"
              data-testid="overview-modal-search"
              className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
            {hasAnyAdditionalFilter && (
              <button
                type="button"
                onClick={handleClearAdditionalFilters}
                data-testid="overview-modal-clear-filters"
                className="h-10 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Filter</span>
              </button>
            )}

            <UnifiedFilterPanel
              open={filterPanelOpen}
              onToggle={handleToggleFilterPanel}
              onClose={() => setFilterPanelOpen(false)}
              onApply={handleApplyAdditionalFilters}
              onReset={handleClearAdditionalFilters}
              activeCount={activeAdditionalFilterCount}
              title={`Filter ${cardTitle}`}
              subtitle="Add additional filters. Clearing preserves this card's default filter."
              applyLabel="Apply Filter"
              resetLabel="Clear Filter"
            >
              {mode === 'hospitals' ? (
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Hospital Status
                  </label>
                  <SearchableSelect
                    ariaLabel="Hospital Status"
                    searchable={false}
                    value={draftHospStatus}
                    onChange={setDraftHospStatus}
                    options={[
                      { value: 'All', label: 'All Statuses' },
                      { value: 'active', label: 'Active' },
                      { value: 'inactive', label: 'Inactive' },
                      { value: 'suspended', label: 'Suspended' },
                    ]}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Department
                    </label>
                    <SearchableSelect
                      ariaLabel="Department"
                      value={draftDepartment}
                      onChange={setDraftDepartment}
                      options={[
                        { value: 'All', label: 'All Departments' },
                        ...departmentOptions.map((dept) => ({ value: dept, label: dept })),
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
                      options={[{ value: 'All', label: 'All Doctors' }, ...doctorOptions]}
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
                    <label htmlFor="overview-modal-date" className="block text-xs font-bold text-slate-700">
                      Appointment Date
                    </label>
                    <input
                      id="overview-modal-date"
                      type="date"
                      value={draftDate}
                      onChange={(e) => setDraftDate(e.target.value)}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                    />
                  </div>

                  {isAdmin && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Hospital
                      </label>
                      <SearchableSelect
                        ariaLabel="Hospital"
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
              )}
            </UnifiedFilterPanel>

            <button
              type="button"
              onClick={onClose}
              className="h-10 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Table Content */}
        <div className="flex-1 min-h-0 overflow-auto">
          <div className="hms-table-wrap">
            {mode === 'hospitals' ? (
              <table className="hms-table w-full text-left border-collapse">
                <thead>
                  <tr>
                    <th className="py-3.5 px-5 whitespace-nowrap">Hospital Name</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Code</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Contact Person</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Phone</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap">Appointments</th>
                    <th className="py-3.5 px-5 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="text-[13px]">
                  {paginatedHospitals.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-14 px-6 text-center text-xs text-slate-500">
                        No hospitals match the current filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedHospitals.items.map((h) => {
                      const hospAptCount = records.filter((a) => a.hospitalId === h.id).length;
                      return (
                        <tr key={h.id} className="transition-colors duration-150">
                          <td className="py-3.5 px-5 align-middle font-semibold text-slate-900">
                            <div>{h.name}</div>
                            {h.address && (
                              <div className="text-[11.5px] text-slate-500 font-normal mt-0.5 truncate max-w-[260px]">
                                {h.address}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 align-middle font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                            {h.code}
                          </td>
                          <td className="py-3.5 px-4 align-middle text-slate-700 whitespace-nowrap">
                            {h.contactPerson || '—'}
                          </td>
                          <td className="py-3.5 px-4 align-middle text-slate-700 tabular-nums whitespace-nowrap">
                            {h.phone || '—'}
                          </td>
                          <td className="py-3.5 px-4 align-middle text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {hospAptCount}
                          </td>
                          <td className="py-3.5 px-5 align-middle whitespace-nowrap">
                            <StatusBadge status={h.status} />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            ) : (
              <table className="hms-table w-full text-left border-collapse">
                <thead>
                  <tr>
                    <th className="py-3.5 px-4 sm:px-5 whitespace-nowrap w-[110px]">
                      Patient ID
                    </th>
                    <th className="py-3.5 px-4 whitespace-nowrap min-w-[185px]">
                      Patient Name
                    </th>
                    {isAdmin && (
                      <th className="py-3.5 px-4 whitespace-nowrap min-w-[155px]">
                        Hospital
                      </th>
                    )}
                    <th className="py-3.5 px-4 whitespace-nowrap min-w-[180px]">
                      Department / Doctor
                    </th>
                    <th className="py-3.5 px-4 whitespace-nowrap w-[135px]">
                      Schedule
                    </th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Booked By</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Source</th>
                    <th className="py-3.5 px-4 whitespace-nowrap w-[100px]">
                      Visit Type
                    </th>
                    <th className="py-3.5 px-4 whitespace-nowrap min-w-[150px]">
                      Status
                    </th>
                    {(onViewDetails || onAddPatientNote) && (
                      <th className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap w-[108px]">
                        Action
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="text-[13px]">
                  {paginatedAppointments.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={
                          isAdmin
                            ? onViewDetails || onAddPatientNote
                              ? 10
                              : 9
                            : onViewDetails || onAddPatientNote
                              ? 9
                              : 8
                        }
                        className="py-14 px-6 text-center"
                      >
                        <div className="max-w-sm mx-auto space-y-2">
                          <p className="font-display text-sm font-bold text-slate-800">
                            No matching records in {cardTitle}
                          </p>
                          <p className="text-xs text-slate-500">
                            {hasAnyAdditionalFilter
                              ? 'No records match your additional filter criteria.'
                              : 'No records are available for the selected card and date range.'}
                          </p>
                          {hasAnyAdditionalFilter && (
                            <div className="pt-2">
                              <button
                                type="button"
                                onClick={handleClearAdditionalFilters}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Clear Filter</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedAppointments.items.map((apt) => {
                      const hosp = hospitals.find((h) => h.id === apt.hospitalId);
                      const normMob = String(apt.patientMobile || '').trim().toLowerCase();
                      const linkedPat =
                        patients.find(
                          (p) =>
                            (apt.patientId &&
                              (p.patientId === apt.patientId ||
                                p.caseNumber === apt.patientId)) ||
                            (normMob &&
                              String(p.mobile || '').trim().toLowerCase() === normMob)
                        ) || null;
                      const assignedPid = getRegisteredPatientId(
                        apt,
                        linkedPat,
                        allAppointments
                      );
                      const visitType = getAppointmentVisitType(
                        apt,
                        allAppointments,
                        linkedPat
                      );
                      const actualStatus =
                        apt.status === 'Not Arrived'
                          ? 'Not Arrived'
                          : getActualAppointmentStatus(apt);
                      const bookedBy = formatBookedByDisplay(
                        apt,
                        allAppointments,
                        hospitals,
                        linkedPat,
                        currentUserRole
                      );

                      return (
                        <tr
                          key={apt.id}
                          className="hover:bg-blue-50/40 transition-colors duration-150"
                        >
                          <td className="py-3.5 px-4 sm:px-5 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                            {assignedPid || '—'}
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
                              <div className="min-w-0">
                                <div className="font-display text-[13.5px] font-bold text-slate-900 max-w-[180px] truncate">
                                  {apt.patientName}
                                </div>
                                <div className="text-[11.5px] text-slate-500 tabular-nums">
                                  {apt.patientMobile || '—'}
                                </div>
                              </div>
                            </div>
                          </td>
                          {isAdmin && (
                            <td className="py-3.5 px-4 align-middle text-slate-700 font-medium">
                              <div className="max-w-[170px] truncate">
                                {hosp?.name || 'Unknown'}
                              </div>
                            </td>
                          )}
                          <td className="py-3.5 px-4 align-middle">
                            <div className="text-slate-900 font-semibold">
                              {apt.chiefComplaint || apt.department}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {apt.doctorName}
                              {apt.chiefComplaint && apt.department
                                ? ` · ${apt.department}`
                                : ''}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-middle tabular-nums whitespace-nowrap">
                            <div className="font-medium text-slate-900">
                              {apt.appointmentDate}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {apt.appointmentTime}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 align-middle text-slate-700 font-medium whitespace-nowrap">
                            {bookedBy}
                          </td>
                          <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs font-medium text-slate-700">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                              {resolveRecordSource(apt, linkedPat, allAppointments)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                            <VisitTypeBadge visitType={visitType} />
                          </td>
                          <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                            <StatusBadge status={actualStatus} />
                            {getLeadStatus(apt) === 'Closed' && (
                              <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                                Lead: Closed
                              </div>
                            )}
                            {apt.finalSurgeryAmount != null &&
                              actualStatus === 'Surgery Completed' && (
                                <div className="text-[11px] font-semibold text-emerald-700 tabular-nums mt-0.5">
                                  Final: {formatCurrency(apt.finalSurgeryAmount)}
                                </div>
                              )}
                          </td>
                          {(onViewDetails || onAddPatientNote) && (
                            <td className="py-3.5 px-4 sm:px-5 align-middle text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {onViewDetails && (
                                  <button
                                    type="button"
                                    onClick={() => onViewDetails(apt)}
                                    aria-label={`View details for ${apt.patientName}`}
                                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50 transition-colors cursor-pointer"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                )}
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
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Pagination */}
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
