import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileSearch,
  History,
  RotateCcw,
  Search,
  UserCheck,
  Users,
  X,
  StickyNote,
} from 'lucide-react';
import type { Appointment, Hospital, Patient } from '../types/hms';
import {
  buildGlobalPatientAuditRecords,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  isOpdRegisteredAppointment,
  paginateItems,
  resolveRecordSource,
  searchGlobalPatients,
} from '../utils/hmsLogic';
import { StatusBadge } from '../components/StatusBadge';
import { VisitTypeBadge } from '../components/VisitTypeBadge';
import { SearchableSelect } from '../components/SearchableSelect';
import { Pagination } from '../components/Pagination';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { ActionMenu } from '../components/ActionMenu';

interface GlobalSearchAuditViewProps {
  hospital: Hospital;
  patients: Patient[];
  hospitalAppointments: Appointment[];
  allAppointments: Appointment[];
  loading: boolean;
  onViewPatientHistory: (patient: Patient) => void;
  onViewAppointmentDetails: (apt: Appointment) => void;
  onScheduleRevisit: (patient: Patient, sourceApt?: Appointment | null) => void;
  onCompleteRegistration: (apt: Appointment) => void;
  onAddPatientNote?: (patient: Patient, sourceApt?: Appointment | null) => void;
}

export const GlobalSearchAuditView: React.FC<GlobalSearchAuditViewProps> = ({
  hospital,
  patients,
  hospitalAppointments,
  allAppointments,
  loading,
  onViewPatientHistory,
  onViewAppointmentDetails,
  onScheduleRevisit,
  onCompleteRegistration,
  onAddPatientNote,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [visitTypeFilter, setVisitTypeFilter] = useState('All');
  const [registrationFilter, setRegistrationFilter] = useState('All');
  const [expandedPatientId, setExpandedPatientId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Unified Filter Panel state & draft controls
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftVisitType, setDraftVisitType] = useState('All');
  const [draftRegistration, setDraftRegistration] = useState('All');

  const allRecords = useMemo(
    () => buildGlobalPatientAuditRecords(patients, hospitalAppointments, hospital.id),
    [patients, hospitalAppointments, hospital.id]
  );

  const filtered = useMemo(
    () =>
      searchGlobalPatients(allRecords, {
        searchTerm,
        visitTypeFilter,
        registrationFilter,
      }),
    [allRecords, searchTerm, visitTypeFilter, registrationFilter]
  );

  const paginated = useMemo(
    () => paginateItems(filtered, page, pageSize),
    [filtered, page, pageSize]
  );

  const revisitCount = useMemo(
    () => allRecords.filter((r) => r.visitType === 'Revisit').length,
    [allRecords]
  );

  const activeFilterCount =
    (visitTypeFilter !== 'All' ? 1 : 0) +
    (registrationFilter !== 'All' ? 1 : 0);

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftVisitType(visitTypeFilter);
      setDraftRegistration(registrationFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setVisitTypeFilter(draftVisitType);
    setRegistrationFilter(draftRegistration);
    setPage(1);
  };

  const handleResetFilters = () => {
    setVisitTypeFilter('All');
    setRegistrationFilter('All');
    setDraftVisitType('All');
    setDraftRegistration('All');
    setPage(1);
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
      {/* Header & Unified Filter Bar */}
      <div className="p-4 sm:px-5 border-b border-slate-200">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0">
              <FileSearch className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-[15px] sm:text-base font-bold text-slate-900">
                  Global Search & Audit
                </h2>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-xs font-semibold tabular-nums">
                  {filtered.length} {filtered.length === 1 ? 'Patient' : 'Patients'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Search all {hospital.name} patients by name, mobile, Patient ID, or previous
                treatment history ({revisitCount} revisit{' '}
                {revisitCount === 1 ? 'patient' : 'patients'})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Name, Mobile, Patient ID, doctor..."
                aria-label="Global patient and history search"
                className="w-full h-10 pl-9 pr-8 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setPage(1);
                  }}
                  aria-label="Clear global search"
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
              onReset={handleResetFilters}
              activeCount={activeFilterCount}
              title="Global Search & Audit Filters"
              subtitle="Filter global hospital patient records by visit type and registration status"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
                      { value: 'New', label: 'New Patients' },
                      { value: 'Revisit', label: 'Revisit Patients' },
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Registration Status
                  </label>
                  <SearchableSelect
                    ariaLabel="Registration Status"
                    searchable={false}
                    value={draftRegistration}
                    onChange={setDraftRegistration}
                    options={[
                      { value: 'All', label: 'All Registration States' },
                      { value: 'Registered', label: 'Registration Completed' },
                      { value: 'Pending Registration', label: 'Pending Registration' },
                    ]}
                  />
                </div>
              </div>
            </UnifiedFilterPanel>
          </div>
        </div>
      </div>

      {/* Global Patient Audit Table */}
      <div className="hms-table-wrap">
        <table className="hms-table w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="py-3.5 pl-4 pr-2 whitespace-nowrap">Patient ID</th>
              <th className="py-3.5 px-2 whitespace-nowrap min-w-[175px]">Patient Name</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Mobile</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Age / Gender</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Source</th>
              <th className="py-3.5 px-2 whitespace-nowrap">Visit Type</th>
              <th className="py-3.5 px-2 whitespace-nowrap min-w-[190px]">
                Latest Visit & Treatment
              </th>
              <th className="py-3.5 px-2 whitespace-nowrap min-w-[165px]">Registration Status</th>
              <th className="py-3.5 px-2 text-right whitespace-nowrap">Visits</th>
              <th className="py-3.5 pl-2 pr-4 text-right whitespace-nowrap w-[152px]">Action</th>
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
                  <Users className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">
                    No matching hospital patients found
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Try searching by Patient Name, Mobile Number, Patient ID, doctor, or treatment
                    history.
                  </p>
                </td>
              </tr>
            ) : (
              paginated.items.map((rec) => {
                const { patient, appointments: patApts, latestAppointment, pendingRegistrationAppointment } = rec;
                const isExpanded = expandedPatientId === patient.id;
                const isRegistered =
                  Boolean(patient.registrationCompleted) ||
                  patApts.some((a) => isOpdRegisteredAppointment(a));
                const assignedPatientId = getRegisteredPatientId(null, patient, patApts);
                const needsArrivedReg =
                  pendingRegistrationAppointment?.status === 'Arrived';

                return (
                  <React.Fragment key={patient.id}>
                    <tr className="transition-colors duration-150">
                      <td className="py-3.5 pl-4 pr-2 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedPatientId(isExpanded ? null : patient.id)
                            }
                            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} audit history for ${patient.name}`}
                            className="p-0.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 shrink-0 cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                          <span>{assignedPatientId}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-2 align-middle">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                              patient.name
                            )}`}
                          >
                            {getPatientInitials(patient.name)}
                          </div>
                          <div className="font-display text-[14px] font-bold text-slate-900 truncate max-w-[165px]">
                            {patient.name}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-2 align-middle text-slate-700 tabular-nums whitespace-nowrap">
                        {patient.mobile}
                      </td>
                      <td className="py-3.5 px-2 align-middle text-slate-600 tabular-nums whitespace-nowrap">
                        {patient.age != null ? `${patient.age}y` : '—'} / {patient.gender || '—'}
                      </td>
                      <td className="py-3.5 px-2 align-middle whitespace-nowrap text-xs font-medium text-slate-700">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                          {resolveRecordSource(latestAppointment, patient, allAppointments)}
                        </span>
                      </td>
                      <td className="py-3.5 px-2 align-middle whitespace-nowrap">
                        <VisitTypeBadge visitType={rec.visitType} />
                      </td>
                      <td className="py-3.5 px-2 align-middle">
                        {latestAppointment ? (
                          <div className="space-y-0.5">
                            <div
                              className="font-medium text-slate-900 max-w-[205px] truncate"
                              title={latestAppointment.chiefComplaint || latestAppointment.department}
                            >
                              {latestAppointment.chiefComplaint || latestAppointment.department}
                            </div>
                            <div className="text-[11.5px] text-slate-500 tabular-nums">
                              {latestAppointment.appointmentDate} · {latestAppointment.doctorName}
                            </div>
                            <div className="pt-0.5">
                              <StatusBadge status={getActualAppointmentStatus(latestAppointment)} />
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No visits logged</span>
                        )}
                      </td>
                      <td className="py-3.5 px-2 align-middle text-xs">
                        {isRegistered ? (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-teal-800">Completed</div>
                            {patient.registeredAt && (
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {new Date(patient.registeredAt).toLocaleDateString()}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                              {patient.hasInsurance === 'Yes'
                                ? `Ins: ${patient.insuranceCompany || 'Yes'}`
                                : 'Ins: No'}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="font-semibold text-amber-700">
                              {needsArrivedReg ? 'Arrived · Reg Pending' : 'Not Registered'}
                            </div>
                            {pendingRegistrationAppointment && (
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                Visit {pendingRegistrationAppointment.appointmentDate}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-2 align-middle text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {rec.totalVisits}
                      </td>
                      <td className="py-3.5 pl-2 pr-4 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <IconButtonWithTooltip
                            tooltip="View Complete Patient History"
                            icon={History}
                            onClick={() => onViewPatientHistory(patient)}
                          />
                          {pendingRegistrationAppointment && (
                            <IconButtonWithTooltip
                              tooltip={
                                needsArrivedReg
                                  ? 'Complete Patient Registration'
                                  : 'Mark Arrived & Register'
                              }
                              icon={UserCheck}
                              variant="indigo"
                              onClick={() =>
                                onCompleteRegistration(pendingRegistrationAppointment)
                              }
                            />
                          )}
                          <IconButtonWithTooltip
                            tooltip="Schedule Revisit Appointment"
                            icon={RotateCcw}
                            variant="teal"
                            onClick={() => onScheduleRevisit(patient, latestAppointment)}
                          />
                          <ActionMenu
                            ariaLabel={`More actions for ${patient.name}`}
                            items={[
                              onAddPatientNote && {
                                label: 'Add Note',
                                icon: StickyNote,
                                onClick: () => onAddPatientNote(patient, latestAppointment),
                              },
                              {
                                label: 'View Complete History',
                                icon: History,
                                onClick: () => onViewPatientHistory(patient),
                              },
                              pendingRegistrationAppointment && {
                                label: needsArrivedReg
                                  ? 'Complete Registration'
                                  : 'Mark Arrived & Register',
                                icon: UserCheck,
                                onClick: () =>
                                  onCompleteRegistration(pendingRegistrationAppointment),
                              },
                              {
                                label: 'Schedule Revisit',
                                icon: RotateCcw,
                                onClick: () => onScheduleRevisit(patient, latestAppointment),
                              },
                            ].filter(Boolean) as any[]}
                          />
                        </div>
                      </td>
                    </tr>

                    {/* Inline Audit Trail Expansion */}
                    {isExpanded && (
                      <tr className="bg-slate-50/85">
                        <td colSpan={10} className="px-5 py-4 border-t border-slate-200/80">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                                Appointment & Treatment Audit Trail ({patApts.length}{' '}
                                {patApts.length === 1 ? 'Visit' : 'Visits'})
                              </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {pendingRegistrationAppointment && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onCompleteRegistration(pendingRegistrationAppointment)
                                      }
                                      className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer"
                                    >
                                      <UserCheck className="w-3.5 h-3.5" />
                                      <span>Complete Registration</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onScheduleRevisit(patient, latestAppointment)}
                                    className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Schedule New Appointment (Revisit)</span>
                                  </button>
                                </div>
                            </div>

                            {patApts.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                No previous appointments recorded for this patient.
                              </p>
                            ) : (
                              <div className="overflow-x-auto bg-white border border-slate-200 rounded-xl">
                                <table className="w-full text-left border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                                      <th className="py-2.5 px-3 whitespace-nowrap">Date & Time</th>
                                      <th className="py-2.5 px-3 whitespace-nowrap">Source</th>
                                      <th className="py-2.5 px-3 whitespace-nowrap">Visit Type</th>
                                      <th className="py-2.5 px-3 whitespace-nowrap">
                                        Complaint / Treatment
                                      </th>
                                      <th className="py-2.5 px-3 whitespace-nowrap">Doctor</th>
                                      <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                                      <th className="py-2.5 px-3 whitespace-nowrap">Audit Notes</th>
                                      <th className="py-2.5 px-3 text-right whitespace-nowrap">
                                        Record
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {patApts.map((apt) => {
                                      const vType = getAppointmentVisitType(
                                        apt,
                                        allAppointments,
                                        patient
                                      );
                                      return (
                                        <tr key={apt.id} className="hover:bg-slate-50/70">
                                          <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                                            <div className="font-semibold text-slate-900">
                                              {apt.appointmentDate}
                                            </div>
                                            <div className="text-slate-500">
                                              {apt.appointmentTime}
                                            </div>
                                            {apt.rescheduledFrom && (
                                              <div className="text-[11px] text-indigo-700">
                                                Orig: {apt.rescheduledFrom.date}{' '}
                                                {apt.rescheduledFrom.time}
                                              </div>
                                            )}
                                          </td>
                                          <td className="py-2.5 px-3 whitespace-nowrap text-xs font-medium text-slate-700">
                                            {resolveRecordSource(apt, patient, allAppointments)}
                                          </td>
                                          <td className="py-2.5 px-3 whitespace-nowrap">
                                            <VisitTypeBadge visitType={vType} />
                                          </td>
                                          <td className="py-2.5 px-3">
                                            <div className="font-medium text-slate-900">
                                              {apt.chiefComplaint || apt.department}
                                            </div>
                                            {apt.surgeryName && (
                                              <div className="text-[11px] text-slate-500">
                                                Surgery: {apt.surgeryName}
                                                {apt.surgeryDate ? ` (${apt.surgeryDate})` : ''}
                                              </div>
                                            )}
                                          </td>
                                          <td className="py-2.5 px-3 whitespace-nowrap">
                                            <div className="text-slate-800">{apt.doctorName}</div>
                                            <div className="text-[11px] text-slate-500">
                                              {apt.department}
                                            </div>
                                          </td>
                                          <td className="py-2.5 px-3 whitespace-nowrap">
                                            <StatusBadge status={getActualAppointmentStatus(apt)} />
                                            {apt.registrationCompleted && (
                                              <div className="text-[10.5px] text-teal-700 font-medium mt-0.5">
                                                OPD Registered
                                              </div>
                                            )}
                                          </td>
                                          <td className="py-2.5 px-3 max-w-[240px]">
                                            <div className="text-slate-600 truncate" title={apt.remarks}>
                                              {apt.cancellationReason
                                                ? `Cancelled: ${apt.cancellationReason}`
                                                : apt.packageRemarks
                                                  ? `Package: ${apt.packageRemarks}`
                                                  : apt.remarks || '—'}
                                            </div>
                                          </td>
                                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                              <div className="inline-flex items-center justify-end gap-2">
                                                {onAddPatientNote && (
                                                  <button
                                                    type="button"
                                                    onClick={() => onAddPatientNote(patient, apt)}
                                                    className="text-xs font-semibold text-slate-700 hover:text-blue-700 cursor-pointer"
                                                  >
                                                    Add Note
                                                  </button>
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() => onViewAppointmentDetails(apt)}
                                                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                                                >
                                                  Details
                                                </button>
                                              </div>
                                            </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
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
