import React, { useState, useMemo } from 'react';
import {
  Building2,
  Calendar,
  Clock,
  AlertCircle,
  Users,
  Stethoscope,
  CalendarCheck,
  RefreshCw,
  Plus,
  Search,
  ExternalLink,
  Power,
  ShieldOff,
  Trash2,
  Eye,
  Pencil,
  ShieldAlert,
} from 'lucide-react';
import type {
  AdminTab,
  Appointment,
  Doctor,
  Hospital,
  HospitalStatus,
  Patient,
  Stats,
  UserAccount,
} from '../types/hms';
import {
  canAccessAdminTab,
  canExportReports,
  canRegisterPatientArrival,
  canUserEditAppointment,
  getDefaultAdminTabForRole,
  ROLE_LABELS,
} from '../utils/rbac';
import {
  formatCurrency,
  getLeadStatus,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  paginateItems,
} from '../utils/hmsLogic';
import { KpiCard, type KpiTheme } from '../components/KpiCard';
import { StatusBadge } from '../components/StatusBadge';
import { Pagination } from '../components/Pagination';
import { SearchableSelect } from '../components/SearchableSelect';
import { ActionMenu } from '../components/ActionMenu';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { AppointmentTable } from '../components/AppointmentTable';
import { PatientsDirectoryView } from './PatientsDirectoryView';
import { DoctorsDirectoryView } from './DoctorsDirectoryView';
import { ReportsView } from './ReportsView';
import { AdminArrivedPatientsView } from './AdminArrivedPatientsView';
import { AdminGlobalPatientRegistryView } from './AdminGlobalPatientRegistryView';
import { UsersPermissionsView } from './UsersPermissionsView';
import { SalesAppointmentsView } from './SalesAppointmentsView';

interface AdminDashboardProps {
  currentUser: UserAccount;
  activeTab: AdminTab;
  onChangeTab: (tab: AdminTab) => void;
  hospitals: Hospital[];
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  stats: Stats;
  loading: boolean;
  onOpenBooking: (initialMobile?: string) => void;
  onOpenNewHospital: () => void;
  onEditHospital: (hospital: Hospital) => void;
  onChangeHospitalStatus: (hospital: Hospital, nextStatus: HospitalStatus) => void;
  onDeleteHospital: (hospital: Hospital) => void;
  onEnterHospitalPortal: (hospital: Hospital) => void;
  onManageTreatments: (hospital: Hospital) => void;
  onOpenStatusModal: (apt: Appointment) => void;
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
  onRescheduleAppointment?: (apt: Appointment) => void;
  onMarkNotArrived?: (apt: Appointment) => void;
  onScheduleRevisit?: (patient: Patient | null, sourceApt?: Appointment | null) => void;
  onOpenRevisitSearch?: () => void;
  onOpenAddDoctor: () => void;
  onExportCSV: (filtered: Appointment[]) => void;
  onRefreshData?: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  activeTab,
  onChangeTab,
  hospitals,
  doctors,
  patients,
  appointments,
  stats,
  loading,
  onOpenBooking,
  onOpenNewHospital,
  onEditHospital,
  onChangeHospitalStatus,
  onDeleteHospital,
  onEnterHospitalPortal,
  onManageTreatments,
  onOpenStatusModal,
  onViewAppointmentDetails,
  onEditAppointment,
  onViewPatientHistory,
  onViewRegistryDetails,
  onEditRegistryRecord,
  registryRefreshKey = 0,
  onQuickArrival,
  onCancelAppointment,
  onRescheduleAppointment,
  onMarkNotArrived,
  onScheduleRevisit,
  onOpenRevisitSearch,
  onOpenAddDoctor,
  onExportCSV,
  onRefreshData,
  onNotify,
}) => {
  const [hospSearch, setHospSearch] = useState('');
  const [hospStatusFilter, setHospStatusFilter] = useState('All');
  const [hospPage, setHospPage] = useState(1);
  const [hospPageSize, setHospPageSize] = useState(8);

  // Unified Filter Panel state & draft controls for Hospitals Directory
  const [hospFilterOpen, setHospFilterOpen] = useState(false);
  const [draftHospStatus, setDraftHospStatus] = useState('All');

  const filteredHospitals = useMemo(() => {
    const q = hospSearch.trim().toLowerCase();
    return hospitals.filter((h) => {
      if (hospStatusFilter !== 'All' && h.status !== hospStatusFilter) return false;
      if (q) {
        return (
          h.name.toLowerCase().includes(q) ||
          h.code.toLowerCase().includes(q) ||
          h.contactPerson.toLowerCase().includes(q) ||
          h.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [hospitals, hospSearch, hospStatusFilter]);

  const paginatedHospitals = useMemo(
    () => paginateItems(filteredHospitals, hospPage, hospPageSize),
    [filteredHospitals, hospPage, hospPageSize]
  );

  const hospActiveFilterCount = hospStatusFilter !== 'All' ? 1 : 0;

  const handleToggleHospFilter = () => {
    if (!hospFilterOpen) {
      setDraftHospStatus(hospStatusFilter);
    }
    setHospFilterOpen((prev) => !prev);
  };

  const handleApplyHospFilter = () => {
    setHospStatusFilter(draftHospStatus);
    setHospPage(1);
  };

  const handleResetHospFilter = () => {
    setHospStatusFilter('All');
    setDraftHospStatus('All');
    setHospPage(1);
  };

  const kpiCards: Array<{
    label: string;
    value: number;
    icon: React.ComponentType<{ className?: string }>;
    theme: KpiTheme;
  }> = [
    {
      label: 'Total Hospitals',
      value: stats.totalHospitals ?? hospitals.length,
      icon: Building2,
      theme: 'teal',
    },
    {
      label: 'Total Appointments',
      value: stats.totalAppointments ?? 0,
      icon: Calendar,
      theme: 'blue',
    },
    {
      label: "Today's Appointments",
      value: stats.todaysAppointments ?? 0,
      icon: Clock,
      theme: 'cyan',
    },
    {
      label: 'Scheduled / Pending',
      value: stats.scheduled ?? 0,
      icon: AlertCircle,
      theme: 'purple',
    },
    {
      label: 'Arrived Patients',
      value: stats.arrived ?? 0,
      icon: Users,
      theme: 'green',
    },
    {
      label: 'Package Proposal',
      value: stats.packageProposal ?? 0,
      icon: Stethoscope,
      theme: 'purple',
    },
    {
      label: 'Surgery Scheduled',
      value: stats.surgeryScheduled ?? 0,
      icon: CalendarCheck,
      theme: 'indigo',
    },
    {
      label: 'Follow-up Visits',
      value: stats.followUp ?? 0,
      icon: RefreshCw,
      theme: 'orange',
    },
  ];

  if (!canAccessAdminTab(currentUser.role, activeTab)) {
    const fallbackTab = getDefaultAdminTabForRole(currentUser.role);
    return (
      <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center max-w-lg mx-auto my-8 space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-600">
          {ROLE_LABELS[currentUser.role]} accounts do not have permission to view this section.
        </p>
        <button
          type="button"
          onClick={() => onChangeTab(fallbackTab)}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
        >
          Return to Permitted Workspace
        </button>
      </div>
    );
  }

  if (activeTab === 'overview') {
    const recentAppointments = appointments.slice(0, 6);
    return (
      <div className="space-y-6">
        {/* Colorful KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpiCards.map((card) => (
            <KpiCard
              key={card.label}
              label={card.label}
              value={card.value}
              icon={card.icon}
              theme={card.theme}
            />
          ))}
        </div>

        {/* Recent Activity Table */}
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent Bookings Overview</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Latest appointments synchronized across all connected hospitals.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onChangeTab('appointments')}
                className="h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                View All Appointments →
              </button>
            </div>
          </div>

          <div className="hms-table-wrap">
            <table className="hms-table w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#f4f7fb] border-b border-slate-200 text-xs font-bold text-slate-700 tracking-[0.015em]">
                  <th className="py-3.5 px-5 whitespace-nowrap w-[115px]">Patient ID</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[175px]">Patient Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">Hospital</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[180px]">
                    Department / Doctor
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap w-[135px]">Schedule</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">Status</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap w-[124px]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {recentAppointments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-xs text-slate-500">
                      No appointments recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentAppointments.map((apt) => {
                    const hosp = hospitals.find((h) => h.id === apt.hospitalId);
                    const pat =
                      patients.find(
                        (p) =>
                          p.patientId === apt.patientId || p.mobile === apt.patientMobile
                      ) || null;
                    const assignedPatientId = getRegisteredPatientId(apt, pat, appointments);
                    return (
                      <tr
                        key={apt.id}
                        className="odd:bg-white even:bg-slate-50/45 hover:bg-blue-50/40 transition-colors duration-150"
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
                            <div className="font-display text-[14px] font-bold text-slate-900 max-w-[200px] truncate">
                              {apt.patientName}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-700 font-medium">
                          <div className="max-w-[180px] truncate">
                            {hosp?.name || 'Unknown'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-middle">
                          <div className="text-slate-900 font-semibold">
                            {apt.chiefComplaint || apt.department}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {apt.doctorName}
                            {apt.chiefComplaint && apt.department ? ` · ${apt.department}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-middle tabular-nums whitespace-nowrap">
                          <div className="font-medium text-slate-900">{apt.appointmentDate}</div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {apt.appointmentTime}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <StatusBadge status={apt.status} />
                          {getLeadStatus(apt) === 'Closed' && (
                            <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                              Lead: Closed
                            </div>
                          )}
                          {(apt.packageAmount != null || apt.surgeryBudget != null) && (
                            <div className="text-[11px] font-medium text-violet-800 tabular-nums mt-0.5">
                              Package: {formatCurrency((apt.packageAmount ?? apt.surgeryBudget)!)}
                            </div>
                          )}
                          {apt.cancellationReason && (
                            <div
                              className="text-[11px] font-medium text-rose-700 max-w-[165px] truncate mt-0.5"
                              title={apt.cancellationReason}
                            >
                              Reason: {apt.cancellationReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <IconButtonWithTooltip
                              tooltip="View Details"
                              icon={Eye}
                              onClick={() => onViewAppointmentDetails(apt)}
                            />
                            {onEditAppointment && canUserEditAppointment(currentUser, apt) && (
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
                              onClick={() => onOpenStatusModal(apt)}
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
        </div>
      </div>
    );
  }

  if (activeTab === 'hospitals') {
    return (
      <div className="bg-white border border-slate-200/90 rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={hospSearch}
              onChange={(e) => {
                setHospSearch(e.target.value);
                setHospPage(1);
              }}
              placeholder="Search hospital name, code, or contact..."
              aria-label="Search hospitals"
              className="w-full h-[38px] pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            <UnifiedFilterPanel
              open={hospFilterOpen}
              onToggle={handleToggleHospFilter}
              onClose={() => setHospFilterOpen(false)}
              onApply={handleApplyHospFilter}
              onReset={handleResetHospFilter}
              activeCount={hospActiveFilterCount}
              title="Hospitals Directory Filters"
              subtitle="Filter registered facilities by portal access status"
              panelWidth={400}
            >
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Access Status
                </label>
                <SearchableSelect
                  ariaLabel="Access Status"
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
            </UnifiedFilterPanel>

            <button
              type="button"
              onClick={onOpenNewHospital}
              className="h-[38px] inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register Hospital</span>
            </button>
          </div>
        </div>

        <div className="hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#f4f7fb] border-b border-slate-200 text-xs font-bold text-slate-700 tracking-[0.015em]">
                <th className="py-3.5 px-5 whitespace-nowrap min-w-[200px]">Facility Name</th>
                <th className="py-3.5 px-4 whitespace-nowrap w-[85px]">Code</th>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[145px]">Primary Contact</th>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[175px]">
                  Phone / Portal Email
                </th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap w-[95px]">Bookings</th>
                <th className="py-3.5 px-4 whitespace-nowrap w-[135px]">Access Status</th>
                <th className="py-3.5 px-5 text-right whitespace-nowrap w-[144px]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={7} className="py-4 px-5">
                      <div className="h-4 bg-slate-100 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : paginatedHospitals.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-4 text-center">
                    <Building2 className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">No hospitals found</p>
                    <p className="text-xs text-slate-500 mt-1">
                      Register a new hospital or adjust your search filter.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedHospitals.items.map((h) => {
                  const aptCount = appointments.filter((a) => a.hospitalId === h.id).length;
                  return (
                    <tr
                      key={h.id}
                      className="odd:bg-white even:bg-slate-50/45 hover:bg-sky-50/55 transition-colors duration-150"
                    >
                      <td className="py-3.5 px-5 align-middle">
                        <div className="font-semibold text-slate-900">{h.name}</div>
                        <div className="text-xs text-slate-500 max-w-[240px] truncate mt-0.5">
                          {h.address}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                        {h.code}
                      </td>
                      <td className="py-3.5 px-4 align-middle text-slate-700 font-medium whitespace-nowrap">
                        {h.contactPerson}
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <div className="text-slate-700 tabular-nums">{h.phone}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{h.email}</div>
                      </td>
                      <td className="py-3.5 px-4 align-middle text-right text-slate-900 font-bold tabular-nums whitespace-nowrap">
                        {aptCount}
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <StatusBadge status={h.status} />
                      </td>
                      <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <IconButtonWithTooltip
                            tooltip="Manage Hospital Treatments"
                            icon={Stethoscope}
                            variant="indigo"
                            onClick={() => onManageTreatments(h)}
                          />
                          <IconButtonWithTooltip
                            tooltip="Edit Facility Details"
                            icon={RefreshCw}
                            onClick={() => onEditHospital(h)}
                          />
                          <ActionMenu
                            ariaLabel={`More actions for ${h.name}`}
                            items={[
                              {
                                label:
                                  h.status === 'active'
                                    ? 'Deactivate Access'
                                    : 'Activate Access',
                                icon: Power,
                                onClick: () =>
                                  onChangeHospitalStatus(
                                    h,
                                    h.status === 'active' ? 'inactive' : 'active'
                                  ),
                              },
                              ...(h.status !== 'suspended'
                                ? [
                                    {
                                      label: 'Suspend Access',
                                      icon: ShieldOff,
                                      variant: 'danger' as const,
                                      onClick: () => onChangeHospitalStatus(h, 'suspended'),
                                    },
                                  ]
                                : []),
                              {
                                label: 'Delete Hospital',
                                icon: Trash2,
                                variant: 'danger',
                                onClick: () => onDeleteHospital(h),
                              },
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

        <Pagination
          currentPage={paginatedHospitals.currentPage}
          totalPages={paginatedHospitals.totalPages}
          totalItems={paginatedHospitals.totalItems}
          startIndex={paginatedHospitals.startIndex}
          endIndex={paginatedHospitals.endIndex}
          pageSize={hospPageSize}
          onPageChange={setHospPage}
          onPageSizeChange={(s) => {
            setHospPageSize(s);
            setHospPage(1);
          }}
        />
      </div>
    );
  }

  if (activeTab === 'appointments') {
    if (currentUser.role === 'sales') {
      return (
        <SalesAppointmentsView
          currentUser={currentUser}
          appointments={appointments}
          hospitals={hospitals}
          patients={patients}
          loading={loading}
          onBookAppointment={() => onOpenBooking()}
          onOpenRevisitSearch={() => onOpenRevisitSearch?.()}
          onViewDetails={onViewAppointmentDetails}
          onEditAppointment={onEditAppointment}
          onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
          onScheduleRevisit={(pat, apt) => onScheduleRevisit?.(pat, apt)}
          onRescheduleAppointment={onRescheduleAppointment}
          onUpdateStatus={onOpenStatusModal}
          onCancelAppointment={onCancelAppointment}
        />
      );
    }

    return (
      <AppointmentTable
        appointments={appointments}
        hospitals={hospitals}
        doctors={doctors}
        patients={patients}
        loading={loading}
        isAdmin={true}
        excludeArrivedOrPostArrival={true}
        canExport={canExportReports(currentUser.role)}
        canRegisterArrival={canRegisterPatientArrival(currentUser.role)}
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
        onScheduleRevisit={
          onScheduleRevisit
            ? (apt) => {
                const pat =
                  patients.find(
                    (p) => p.patientId === apt.patientId || p.mobile === apt.patientMobile
                  ) || null;
                onScheduleRevisit(pat, apt);
              }
            : undefined
        }
        onExportCSV={onExportCSV}
        onBookNew={() => onOpenBooking()}
      />
    );
  }

  if (activeTab === 'arrived-patients') {
    return (
      <AdminArrivedPatientsView
        currentUser={currentUser}
        appointments={appointments}
        patients={patients}
        hospitals={hospitals}
        loading={loading}
        refreshVersion={registryRefreshKey}
        onViewDetails={onViewRegistryDetails}
        onEditRecord={
          onEditRegistryRecord
            ? (pat, apt) => onEditRegistryRecord('appointment', pat, apt)
            : undefined
        }
        onRefreshData={onRefreshData}
        onNotify={onNotify}
      />
    );
  }

  if (activeTab === 'global-patient-registry') {
    return (
      <AdminGlobalPatientRegistryView
        currentUser={currentUser}
        patients={patients}
        appointments={appointments}
        hospitals={hospitals}
        loading={loading}
        refreshVersion={registryRefreshKey}
        onViewDetails={onViewRegistryDetails}
        onEditRecord={
          onEditRegistryRecord
            ? (pat, apt) => onEditRegistryRecord('patient', pat, apt)
            : undefined
        }
        onRefreshData={onRefreshData}
      />
    );
  }

  if (activeTab === 'patients') {
    return (
      <PatientsDirectoryView
        patients={patients}
        appointments={appointments}
        loading={loading}
        onViewHistory={(pat) => onViewPatientHistory(pat)}
        onBookForPatient={(mobile) => onOpenBooking(mobile)}
        onScheduleRevisit={
          onScheduleRevisit ? (pat) => onScheduleRevisit(pat, null) : undefined
        }
      />
    );
  }

  if (activeTab === 'doctors') {
    return (
      <DoctorsDirectoryView
        doctors={doctors}
        hospitals={hospitals}
        isAdmin={true}
        loading={loading}
        onAddDoctor={onOpenAddDoctor}
      />
    );
  }

  if (activeTab === 'users') {
    return (
      <UsersPermissionsView
        currentUser={currentUser}
        hospitals={hospitals}
        onNotify={onNotify}
      />
    );
  }

  return (
    <ReportsView
      appointments={appointments}
      hospitals={hospitals}
      doctors={doctors}
      isAdmin={true}
      onExportCSV={onExportCSV}
    />
  );
};
