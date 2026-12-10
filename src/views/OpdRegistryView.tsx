import React, { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Download,
  Search,
  X,
  StickyNote,
  Eye,
  RefreshCw,
  History,
  RotateCcw,
} from 'lucide-react';
import type { Appointment, Doctor, Hospital, Patient } from '../types/hms';
import { STATUS_LIST } from '../types/hms';
import {
  filterOpdRegistryAppointments,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getLocalIsoDate,
  getOpdArrivalDate,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  paginateItems,
} from '../utils/hmsLogic';
import { StatusBadge } from '../components/StatusBadge';
import { VisitTypeBadge } from '../components/VisitTypeBadge';
import { SearchableSelect } from '../components/SearchableSelect';
import { Pagination } from '../components/Pagination';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { ActionMenu } from '../components/ActionMenu';

interface OpdRegistryViewProps {
  hospital: Hospital;
  appointments: Appointment[];
  allAppointments: Appointment[];
  patients: Patient[];
  doctors: Doctor[];
  loading: boolean;
  title?: string;
  subtitle?: string;
  onUpdateStatus: (apt: Appointment) => void;
  onViewDetails: (apt: Appointment) => void;
  onViewPatientHistory: (patient: Patient | null) => void;
  onScheduleRevisit: (patient: Patient | null, sourceApt?: Appointment | null) => void;
  onExportCSV: (filtered: Appointment[]) => void;
  onAddPatientNote?: (apt: Appointment, pat: Patient | null) => void;
}

export const OpdRegistryView: React.FC<OpdRegistryViewProps> = ({
  hospital,
  appointments,
  allAppointments,
  patients,
  doctors,
  loading,
  title = 'OPD Registry',
  subtitle,
  onUpdateStatus,
  onViewDetails,
  onViewPatientHistory,
  onScheduleRevisit,
  onExportCSV,
  onAddPatientNote,
}) => {
  const todayDate = getLocalIsoDate();
  const [dateFilter, setDateFilter] = useState<string>(todayDate);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [doctorFilter, setDoctorFilter] = useState('All');
  const [visitTypeFilter, setVisitTypeFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Unified Filter Panel state & draft values
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftDate, setDraftDate] = useState<string>(todayDate);
  const [draftStatus, setDraftStatus] = useState<string>('All');
  const [draftVisitType, setDraftVisitType] = useState<string>('All');
  const [draftDoctor, setDraftDoctor] = useState<string>('All');

  const isPatientRegistrationSection = title === 'Patient Registration';
  const dateFieldLabel = isPatientRegistrationSection ? 'Date' : 'Registration Date';

  const hospitalDoctors = useMemo(
    () => doctors.filter((d) => d.hospitalId === hospital.id),
    [doctors, hospital.id]
  );

  const filtered = useMemo(
    () =>
      filterOpdRegistryAppointments(
        appointments,
        {
          hospitalId: hospital.id,
          dateFilter,
          searchTerm,
          statusFilter,
          doctorFilter,
          visitTypeFilter,
        },
        allAppointments,
        patients
      ),
    [
      appointments,
      hospital.id,
      dateFilter,
      searchTerm,
      statusFilter,
      doctorFilter,
      visitTypeFilter,
      allAppointments,
      patients,
    ]
  );

  const paginated = useMemo(
    () => paginateItems(filtered, page, pageSize),
    [filtered, page, pageSize]
  );

  const totalRegisteredAllDates = useMemo(
    () =>
      filterOpdRegistryAppointments(
        appointments,
        { hospitalId: hospital.id },
        allAppointments,
        patients
      ).length,
    [appointments, hospital.id, allAppointments, patients]
  );

  const activeFilterCount =
    (dateFilter !== todayDate ? 1 : 0) +
    (statusFilter !== 'All' ? 1 : 0) +
    (visitTypeFilter !== 'All' ? 1 : 0) +
    (doctorFilter !== 'All' ? 1 : 0);

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftDate(dateFilter);
      setDraftStatus(statusFilter);
      setDraftVisitType(visitTypeFilter);
      setDraftDoctor(doctorFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setDateFilter(draftDate);
    setStatusFilter(draftStatus);
    setVisitTypeFilter(draftVisitType);
    setDoctorFilter(draftDoctor);
    setPage(1);
  };

  const resetFilters = () => {
    setDateFilter(todayDate);
    setStatusFilter('All');
    setDoctorFilter('All');
    setVisitTypeFilter('All');
    setDraftDate(todayDate);
    setDraftStatus('All');
    setDraftDoctor('All');
    setDraftVisitType('All');
    setPage(1);
  };

  const resolvePatient = (apt: Appointment): Patient | null =>
    patients.find(
      (p) =>
        (apt.patientId && p.patientId === apt.patientId) ||
        p.mobile.trim().toLowerCase() === apt.patientMobile.trim().toLowerCase()
    ) || null;

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
      {/* Header & Unified Filter Toolbar */}
      <div className="p-4 sm:px-5 border-b border-slate-200 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-teal-50 border border-teal-200/80 text-teal-700 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-[15px] sm:text-base font-bold text-slate-900">
                  {title}
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200 text-xs font-semibold tabular-nums">
                  {filtered.length} {dateFilter === todayDate ? 'Today' : dateFilter || 'All Dates'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {subtitle ||
                  `Arrived patients who have completed reception registration (${totalRegisteredAllDates} total registered OPD visits)`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, mobile, ID, complaint..."
                aria-label={`Search ${title}`}
                className="w-full h-10 pl-9 pr-8 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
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

            <UnifiedFilterPanel
              open={filterPanelOpen}
              onToggle={handleToggleFilterPanel}
              onClose={() => setFilterPanelOpen(false)}
              onApply={handleApplyFilters}
              onReset={resetFilters}
              activeCount={activeFilterCount}
              title={`${title} Filters`}
              subtitle={`Filter records by ${dateFieldLabel.toLowerCase()}, patient status, visit type, and doctor`}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-slate-700">
                      {dateFieldLabel}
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
                    aria-label={dateFieldLabel}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Patient Status
                  </label>
                  <SearchableSelect
                    ariaLabel="Patient Status"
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
                    Doctor
                  </label>
                  <SearchableSelect
                    ariaLabel="Doctor"
                    value={draftDoctor}
                    onChange={setDraftDoctor}
                    options={[
                      { value: 'All', label: 'All Doctors' },
                      ...hospitalDoctors.map((d) => ({
                        value: d.name,
                        label: d.name,
                        sublabel: d.department,
                      })),
                    ]}
                  />
                </div>
              </div>
            </UnifiedFilterPanel>

            <button
              type="button"
              onClick={() => onExportCSV(filtered)}
              className="h-10 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </div>

      {/* OPD Registry Table */}
      <div className="hms-table-wrap">
        <table className="hms-table w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="py-3.5 pl-4 pr-2.5 whitespace-nowrap">Patient ID</th>
              <th className="py-3.5 px-2.5 whitespace-nowrap">Patient Name</th>
              <th className="py-3.5 px-2.5 whitespace-nowrap">Gender</th>
              <th className="py-3.5 px-2.5 whitespace-nowrap">Mobile</th>
              <th className="py-3.5 px-2.5 whitespace-nowrap">Primary Complaint</th>
              <th className="py-3.5 px-2.5 whitespace-nowrap">Arrival Date</th>
              <th className="py-3.5 px-2.5 whitespace-nowrap">Visit Type</th>
              <th className="py-3.5 px-2.5 whitespace-nowrap">Source</th>
              <th className="py-3.5 px-2.5 whitespace-nowrap">Status</th>
              <th className="py-3.5 pl-2.5 pr-4 text-right whitespace-nowrap">Actions</th>
            </tr>
          </thead>

          <tbody className="text-[13px]">
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td colSpan={10} className="py-4 px-5">
                    <div className="h-4 bg-slate-100 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : paginated.items.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-14 px-4 text-center">
                  <ClipboardCheck className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">
                    No registered OPD patients found
                    {dateFilter ? ` for ${dateFilter}` : ''}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Patients appear here automatically once marked Arrived and Patient Registration
                    is completed.
                  </p>
                  {dateFilter && totalRegisteredAllDates > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDateFilter('');
                        setPage(1);
                      }}
                      className="mt-3 px-3.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors"
                    >
                      View All {totalRegisteredAllDates} Registered OPD Records
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              paginated.items.map((apt) => {
                const pat = resolvePatient(apt);
                const visitType = getAppointmentVisitType(apt, allAppointments, pat);
                const arrivalDate = getOpdArrivalDate(apt);
                const arrivalTimeText = apt.arrivedAt || apt.registeredAt
                  ? new Date(apt.arrivedAt || apt.registeredAt!).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : apt.appointmentTime;
                const actualStatus = getActualAppointmentStatus(apt);
                const patientName = apt.patientName || pat?.name || '—';
                const assignedPatientId = getRegisteredPatientId(apt, pat, allAppointments);
                const patientMobile = apt.patientMobile || pat?.mobile || '—';
                const primaryComplaint =
                  apt.chiefComplaint || pat?.condition || apt.department || '—';
                const gender = apt.gender || pat?.gender || '—';
                const leadSource = apt.bookingSource || pat?.howDidYouHearAboutUs || '—';
                const sourceDetail = apt.sourceDetails || pat?.sourceDetails || '';

                return (
                  <tr
                    key={apt.id}
                    className="transition-colors duration-150"
                  >
                    <td className="py-3.5 pl-4 pr-2.5 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                      {assignedPatientId}
                    </td>
                    <td className="py-3.5 px-2.5 align-middle">
                      <button
                        type="button"
                        onClick={() => onViewDetails(apt)}
                        className="flex items-center gap-3 text-left group focus:outline-none cursor-pointer"
                        title={`View details for ${patientName}`}
                      >
                        <div
                          className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                            patientName
                          )}`}
                        >
                          {getPatientInitials(patientName)}
                        </div>
                        <div className="font-display text-[14px] font-bold text-slate-900 group-hover:text-teal-700 transition-colors max-w-[175px] truncate">
                          {patientName}
                        </div>
                      </button>
                    </td>
                    <td className="py-3.5 px-2.5 align-middle text-slate-700 whitespace-nowrap">
                      {gender}
                    </td>
                    <td className="py-3.5 px-2.5 align-middle text-slate-700 tabular-nums whitespace-nowrap">
                      {patientMobile}
                    </td>
                    <td className="py-3.5 px-2.5 align-middle">
                      <div
                        className="text-slate-900 font-medium max-w-[190px] truncate"
                        title={primaryComplaint}
                      >
                        {primaryComplaint}
                      </div>
                    </td>
                    <td className="py-3.5 px-2.5 align-middle tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{arrivalDate}</div>
                      <div className="text-[11.5px] text-slate-500">{arrivalTimeText}</div>
                    </td>
                    <td className="py-3.5 px-2.5 align-middle whitespace-nowrap">
                      <VisitTypeBadge visitType={visitType} />
                    </td>
                    <td className="py-3.5 px-2.5 align-middle">
                      <div
                        className="text-xs font-medium text-slate-700 max-w-[170px] truncate"
                        title={sourceDetail ? `${leadSource} — ${sourceDetail}` : leadSource}
                      >
                        {leadSource}
                        {sourceDetail ? ` · ${sourceDetail}` : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-2.5 align-middle whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onUpdateStatus(apt)}
                        title="Click to update patient status"
                        className="focus:outline-none hover:opacity-90 transition-opacity cursor-pointer"
                      >
                        <StatusBadge status={actualStatus} />
                      </button>
                    </td>
                    <td className="py-3.5 pl-2.5 pr-4 align-middle text-right whitespace-nowrap">
                      <ActionMenu
                        ariaLabel={`More actions for ${patientName}`}
                        items={[
                          onAddPatientNote && {
                            label: 'Add Note',
                            icon: StickyNote,
                            onClick: () => onAddPatientNote(apt, pat),
                          },
                          {
                            label: 'View Details',
                            icon: Eye,
                            onClick: () => onViewDetails(apt),
                          },
                          {
                            label: 'Update Status',
                            icon: RefreshCw,
                            onClick: () => onUpdateStatus(apt),
                          },
                          {
                            label: 'View Patient History',
                            icon: History,
                            onClick: () => onViewPatientHistory(pat),
                          },
                          {
                            label: 'Schedule Revisit',
                            icon: RotateCcw,
                            onClick: () => onScheduleRevisit(pat, apt),
                          },
                        ].filter(Boolean) as any[]}
                      />
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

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
