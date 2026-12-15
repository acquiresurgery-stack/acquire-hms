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
  StickyNote,
} from 'lucide-react';
import type {
  AdminTab,
  Appointment,
  Department,
  Doctor,
  FollowUpRecord,
  FollowUpStaffOption,
  Hospital,
  HospitalStatus,
  Patient,
  Stats,
  UserAccount,
} from '../types/hms';
import {
  canAccessAdminTab,
  canAddDoctor,
  canBookAppointment,
  canExportReports,
  canRegisterPatientArrival,
  canUserEditAppointment,
  getDefaultAdminTabForRole,
  ROLE_LABELS,
} from '../utils/rbac';
import {
  filterAppointmentsByDateRange,
  formatCurrency,
  getLeadStatus,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  paginateItems,
  resolveRecordSource,
  type BookingFormValues,
  type MasterAdminPatientRow,
} from '../utils/hmsLogic';
import { KpiCard, type KpiTheme } from '../components/KpiCard';
import { StatusBadge } from '../components/StatusBadge';
import { Pagination } from '../components/Pagination';
import { SearchableSelect } from '../components/SearchableSelect';
import { ActionMenu } from '../components/ActionMenu';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { OverviewCardModal } from '../components/modals/OverviewCardModal';
import { AppointmentTable } from '../components/AppointmentTable';
import { PatientsDirectoryView } from './PatientsDirectoryView';
import { DoctorsDirectoryView } from './DoctorsDirectoryView';
import { MasterAdminReportsView } from './MasterAdminReportsView';
import { AdminArrivedPatientsView } from './AdminArrivedPatientsView';
import { AdminGlobalPatientRegistryView } from './AdminGlobalPatientRegistryView';
import { HospitalStaffManagementView } from './HospitalStaffManagementView';
import { SalesAppointmentsView } from './SalesAppointmentsView';
import { SalesPendingFollowUpsView } from './SalesPendingFollowUpsView';
import { SalesStageFollowUpView } from './SalesStageFollowUpView';
import { SalesHospitalDirectoryView } from './SalesHospitalDirectoryView';
import { SalesGlobalPatientDirectoryView } from './SalesGlobalPatientDirectoryView';
import { DepartmentsManagementView } from './DepartmentsManagementView';

interface AdminDashboardProps {
  currentUser: UserAccount;
  activeTab: AdminTab;
  onChangeTab: (tab: AdminTab) => void;
  hospitals: Hospital[];
  departments?: Department[];
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  followUps?: FollowUpRecord[];
  followUpStaff?: FollowUpStaffOption[];
  stats: Stats;
  loading: boolean;
  onOpenBooking: (initialMobile?: string) => void;
  onOpenDirectoryBooking?: (prefill: Partial<BookingFormValues>) => void;
  onOpenNewHospital: () => void;
  onEditHospital: (hospital: Hospital) => void;
  onChangeHospitalStatus: (hospital: Hospital, nextStatus: HospitalStatus) => void;
  onDeleteHospital: (hospital: Hospital) => void;
  onHospitalProfileUpdated?: (updatedHospital: Hospital) => Promise<void> | void;
  onEnterHospitalPortal: (hospital: Hospital) => void;
  onManageTreatments: (hospital: Hospital) => void;
  onOpenStatusModal: (apt: Appointment, targetStatus?: string) => void;
  onViewAppointmentDetails: (apt: Appointment) => void;
  onEditAppointment?: (apt: Appointment) => void;
  onViewPatientHistory: (patient: Patient | null) => void;
  onViewRegistryDetails: (
    patient: Patient | null,
    appointment: Appointment | null,
    context?: 'arrived-patient' | 'registry'
  ) => void;
  onViewGlobalDirectoryDetails?: (patient: Patient, appointment: Appointment | null) => void;
  onViewGlobalDirectoryHistory?: (patient: Patient) => void;
  onEditRegistryRecord?: (
    mode: 'appointment' | 'patient',
    patient: Patient | null,
    appointment: Appointment | null,
    context?: 'arrived-patient' | 'registry'
  ) => void;
  registryRefreshKey?: number;
  onQuickArrival: (apt: Appointment) => void;
  onCancelAppointment: (apt: Appointment) => void;
  onRescheduleAppointment?: (apt: Appointment) => void;
  onMarkNotArrived?: (apt: Appointment) => void;
  onScheduleRevisit?: (patient: Patient | null, sourceApt?: Appointment | null) => void;
  onOpenRevisitSearch?: () => void;
  onOpenAddDoctor: () => void;
  onEditDoctor?: (doctor: Doctor) => void;
  onExportCSV: (filtered: Appointment[]) => void;
  onRefreshData?: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onAddFollowUp?: (apt: Appointment) => void;
  onEditFollowUp?: (apt: Appointment) => void;
  onCompleteFollowUp?: (apt: Appointment) => void;
  onAddStageFollowUpNote?: (apt: Appointment, linkedFollowUp: FollowUpRecord | null) => void;
  onOpenNextStageStatusModal?: (apt: Appointment) => void;
  onRevisitArrived?: (row: MasterAdminPatientRow) => void;
  onScheduleRevisitBooking?: (patient: Patient | null, sourceApt?: Appointment | null) => void;
  onAddPatientNote?: (payload: {
    appointment?: Appointment | null;
    patient?: Patient | null;
    followUp?: FollowUpRecord | null;
  }) => void;
  reportsTriggerKey?: number;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  activeTab,
  onChangeTab,
  hospitals,
  departments,
  doctors,
  patients,
  appointments,
  followUps = [],
  followUpStaff = [],
  stats,
  loading,
  onOpenBooking,
  onOpenDirectoryBooking,
  onOpenNewHospital,
  onEditHospital,
  onChangeHospitalStatus,
  onDeleteHospital,
  onHospitalProfileUpdated,
  onEnterHospitalPortal,
  onManageTreatments,
  onOpenStatusModal,
  onViewAppointmentDetails,
  onEditAppointment,
  onViewPatientHistory,
  onViewRegistryDetails,
  onViewGlobalDirectoryDetails,
  onViewGlobalDirectoryHistory,
  onEditRegistryRecord,
  registryRefreshKey = 0,
  onQuickArrival,
  onCancelAppointment,
  onRescheduleAppointment,
  onMarkNotArrived,
  onScheduleRevisit,
  onOpenRevisitSearch,
  onOpenAddDoctor,
  onEditDoctor,
  onExportCSV,
  onRefreshData,
  onNotify,
  onAddFollowUp,
  onEditFollowUp,
  onCompleteFollowUp,
  onAddStageFollowUpNote,
  onOpenNextStageStatusModal,
  onRevisitArrived,
  onScheduleRevisitBooking,
  onAddPatientNote,
  reportsTriggerKey = 0,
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
          String(h.phone || '').toLowerCase().includes(q)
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

  // Dashboard Overview Date Range Filter state
  const [overviewStartDate, setOverviewStartDate] = useState('');
  const [overviewEndDate, setOverviewEndDate] = useState('');
  const [overviewFilterOpen, setOverviewFilterOpen] = useState(false);
  const [draftOverviewStartDate, setDraftOverviewStartDate] = useState('');
  const [draftOverviewEndDate, setDraftOverviewEndDate] = useState('');

  type AdminOverviewCardKey =
    | 'hospitals'
    | 'total_appointments'
    | 'today'
    | 'Scheduled'
    | 'Arrived'
    | 'Package Proposal'
    | 'Surgery Scheduled'
    | 'Follow Up';

  const [selectedOverviewCard, setSelectedOverviewCard] =
    useState<AdminOverviewCardKey | null>(null);

  const todayDate = getLocalIsoDate();
  const hasOverviewDateFilter = overviewStartDate !== '' || overviewEndDate !== '';

  const overviewAppointments = useMemo(
    () => filterAppointmentsByDateRange(appointments, overviewStartDate, overviewEndDate),
    [appointments, overviewStartDate, overviewEndDate]
  );

  const kpiCards: Array<{
    key: AdminOverviewCardKey;
    label: string;
    description: string;
    value: number;
    icon: React.ComponentType<{ className?: string }>;
    theme: KpiTheme;
  }> = [
    {
      key: 'hospitals',
      label: 'Total Hospitals',
      description: 'Active network facilities',
      value: stats.totalHospitals ?? hospitals.length,
      icon: Building2,
      theme: 'teal',
    },
    {
      key: 'total_appointments',
      label: 'Total Appointments',
      description: 'All scheduled & completed visits',
      value: hasOverviewDateFilter
        ? overviewAppointments.length
        : (stats.totalAppointments ?? overviewAppointments.length),
      icon: Calendar,
      theme: 'blue',
    },
    {
      key: 'today',
      label: "Today's Appointments",
      description: 'Appointments scheduled for today',
      value: hasOverviewDateFilter
        ? overviewAppointments.filter((a) => a.appointmentDate === todayDate).length
        : (stats.todaysAppointments ??
          overviewAppointments.filter((a) => a.appointmentDate === todayDate).length),
      icon: Clock,
      theme: 'cyan',
    },
    {
      key: 'Scheduled',
      label: 'Scheduled / Pending',
      description: 'Awaiting arrival at hospital',
      value: hasOverviewDateFilter
        ? overviewAppointments.filter((a) => a.status === 'Scheduled').length
        : (stats.scheduled ??
          overviewAppointments.filter((a) => a.status === 'Scheduled').length),
      icon: AlertCircle,
      theme: 'purple',
    },
    {
      key: 'Arrived',
      label: 'Arrived Patients',
      description: 'Checked in for consultation',
      value: hasOverviewDateFilter
        ? overviewAppointments.filter((a) => a.status === 'Arrived').length
        : (stats.arrived ??
          overviewAppointments.filter((a) => a.status === 'Arrived').length),
      icon: Users,
      theme: 'green',
    },
    {
      key: 'Package Proposal',
      label: 'Package Proposal',
      description: 'Surgical package quotes shared',
      value: hasOverviewDateFilter
        ? overviewAppointments.filter((a) => a.status === 'Package Proposal').length
        : (stats.packageProposal ??
          overviewAppointments.filter((a) => a.status === 'Package Proposal').length),
      icon: Stethoscope,
      theme: 'purple',
    },
    {
      key: 'Surgery Scheduled',
      label: 'Surgery Scheduled',
      description: 'Confirmed operative cases',
      value: hasOverviewDateFilter
        ? overviewAppointments.filter((a) => a.status === 'Surgery Scheduled').length
        : (stats.surgeryScheduled ??
          overviewAppointments.filter((a) => a.status === 'Surgery Scheduled').length),
      icon: CalendarCheck,
      theme: 'indigo',
    },
    {
      key: 'Follow Up',
      label: 'Follow-up Visits',
      description: 'Scheduled post-visit reviews',
      value: hasOverviewDateFilter
        ? overviewAppointments.filter((a) => a.status === 'Follow Up').length
        : (stats.followUp ??
          overviewAppointments.filter((a) => a.status === 'Follow Up').length),
      icon: RefreshCw,
      theme: 'orange',
    },
  ];

  if (!canAccessAdminTab(currentUser.role, activeTab)) {
    const fallbackTab = getDefaultAdminTabForRole(currentUser.role);
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-8 text-center max-w-lg mx-auto my-8 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-600">
          {ROLE_LABELS[currentUser.role]} accounts do not have permission to view this section.
        </p>
        <button
          type="button"
          onClick={() => onChangeTab(fallbackTab)}
          className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors"
        >
          Return to Permitted Workspace
        </button>
      </div>
    );
  }

  if (activeTab === 'overview') {
    const recentAppointments = overviewAppointments.slice(0, 6);
    const activeOverviewFilterCount =
      (overviewStartDate !== '' ? 1 : 0) + (overviewEndDate !== '' ? 1 : 0);

    const activeDateRangeLabel = hasOverviewDateFilter
      ? overviewStartDate && overviewEndDate
        ? `${overviewStartDate} to ${overviewEndDate}`
        : overviewStartDate
          ? `From ${overviewStartDate}`
          : `Until ${overviewEndDate}`
      : undefined;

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

    const selectedCardRecords: Appointment[] = (() => {
      switch (selectedOverviewCard) {
        case 'hospitals':
        case 'total_appointments':
          return overviewAppointments;
        case 'today':
          return overviewAppointments.filter((a) => a.appointmentDate === todayDate);
        case 'Scheduled':
        case 'Arrived':
        case 'Package Proposal':
        case 'Surgery Scheduled':
        case 'Follow Up':
          return overviewAppointments.filter((a) => a.status === selectedOverviewCard);
        default:
          return [];
      }
    })();

    return (
      <div className="space-y-6">
        {/* Dashboard Overview Heading + Date Range Filter */}
        <section aria-labelledby="admin-overview-heading" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  id="admin-overview-heading"
                  className="font-display text-base font-bold tracking-tight text-slate-900"
                >
                  Dashboard Overview
                </h2>
                {activeDateRangeLabel && (
                  <span
                    data-testid="admin-overview-active-date-range"
                    className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md px-2 py-0.5 tabular-nums"
                  >
                    {activeDateRangeLabel}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                Monitor hospital network bookings, arrivals, surgical pipeline, and follow-up
                volume.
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
                      htmlFor="admin-overview-start-date"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Start Date
                    </label>
                    <input
                      id="admin-overview-start-date"
                      type="date"
                      value={draftOverviewStartDate}
                      onChange={(e) => setDraftOverviewStartDate(e.target.value)}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="admin-overview-end-date"
                      className="block text-xs font-bold text-slate-700"
                    >
                      End Date
                    </label>
                    <input
                      id="admin-overview-end-date"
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

          {/* KPI Overview Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {kpiCards.map((card) => (
              <KpiCard
                key={card.key}
                label={card.label}
                description={card.description}
                value={card.value}
                icon={card.icon}
                theme={card.theme}
                active={selectedOverviewCard === card.key}
                onClick={() => setSelectedOverviewCard(card.key)}
              />
            ))}
          </div>
        </section>

        {/* Recent Activity Table */}
        <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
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
                className="h-9 px-3.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                View All Appointments →
              </button>
            </div>
          </div>

          <div className="hms-table-wrap">
            <table className="hms-table w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="py-3.5 px-5 whitespace-nowrap w-[115px]">Patient ID</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[175px]">Patient Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">Hospital</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[180px]">
                    Department / Doctor
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap w-[135px]">Schedule</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[130px]">Source</th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">Status</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap w-[124px]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {recentAppointments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                        {hasOverviewDateFilter
                          ? 'No appointments match the selected date range.'
                          : 'No appointments recorded yet.'}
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
                          className="hover:bg-blue-50/40 transition-colors duration-150"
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
                          <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs font-medium text-slate-700">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                              {resolveRecordSource(apt, pat, appointments)}
                            </span>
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
                              <ActionMenu
                                ariaLabel={`More actions for ${apt.patientName}`}
                                items={[
                                  onAddPatientNote && {
                                    label: 'Add Note',
                                    icon: StickyNote,
                                    onClick: () =>
                                      onAddPatientNote({ appointment: apt, patient: pat }),
                                  },
                                  {
                                    label: 'View Details',
                                    icon: Eye,
                                    onClick: () => onViewAppointmentDetails(apt),
                                  },
                                  onEditAppointment &&
                                    canUserEditAppointment(currentUser, apt) && {
                                      label: 'Edit Record',
                                      icon: Pencil,
                                      onClick: () => onEditAppointment(apt),
                                    },
                                  {
                                    label: 'Update Status',
                                    icon: RefreshCw,
                                    onClick: () => onOpenStatusModal(apt),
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
          </div>

          <OverviewCardModal
            open={selectedOverviewCard !== null}
            mode={selectedOverviewCard === 'hospitals' ? 'hospitals' : 'appointments'}
            cardTitle={selectedCardMeta?.label || 'Overview Records'}
            cardDescription={selectedCardMeta?.description}
            records={selectedCardRecords}
            allAppointments={appointments}
            patients={patients}
            hospitals={hospitals}
            departments={departments}
            doctors={doctors}
            isAdmin={true}
            currentUserRole={currentUser.role}
            activeDateRangeLabel={activeDateRangeLabel}
            onClose={() => setSelectedOverviewCard(null)}
            onViewDetails={onViewAppointmentDetails}
            onAddPatientNote={
              onAddPatientNote
                ? (apt) => onAddPatientNote({ appointment: apt })
                : undefined
            }
          />
        </div>
      );
    }

  if (activeTab === 'hospital-directory') {
    return (
      <SalesHospitalDirectoryView
        role={currentUser.role === 'admin' ? 'admin' : 'sales'}
        hospitals={hospitals}
        doctors={doctors}
        onBookAppointment={
          canBookAppointment(currentUser.role)
            ? (prefill) => {
                if (onOpenDirectoryBooking) {
                  onOpenDirectoryBooking(prefill);
                } else {
                  onOpenBooking(prefill.patientMobile);
                }
              }
            : undefined
        }
        onManageHospitalTreatments={
          currentUser.role === 'admin' ? onManageTreatments : undefined
        }
        onEditDoctor={currentUser.role === 'admin' ? onEditDoctor : undefined}
        onNotify={onNotify}
      />
    );
  }

  if (activeTab === 'hospitals') {
    return (
      <HospitalStaffManagementView
        currentUser={currentUser}
        hospitals={hospitals}
        doctors={doctors}
        onNotify={onNotify}
        onManageTreatments={onManageTreatments}
        onEditHospital={onEditHospital}
        onChangeHospitalStatus={onChangeHospitalStatus}
        onDeleteHospital={onDeleteHospital}
        onRefreshHospitals={() => onRefreshData?.()}
        onHospitalProfileUpdated={onHospitalProfileUpdated}
      />
    );
  }

  if (activeTab === 'departments') {
    return (
      <DepartmentsManagementView
        currentUser={currentUser}
        departments={departments || []}
        doctors={doctors}
        hospitals={hospitals}
        appointments={appointments}
        loading={loading}
        onRefreshData={onRefreshData}
        onNotify={onNotify}
      />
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
          onViewDetails={onViewAppointmentDetails}
          onEditAppointment={onEditAppointment}
          onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
          onScheduleRevisit={(pat, apt) => onScheduleRevisit?.(pat, apt)}
          onRescheduleAppointment={onRescheduleAppointment}
          onQuickArrival={onQuickArrival}
          onMarkNotArrived={onMarkNotArrived}
          onUpdateStatus={onOpenStatusModal}
          onCancelAppointment={onCancelAppointment}
          onAddPatientNote={
            onAddPatientNote
              ? (apt) => onAddPatientNote({ appointment: apt })
              : undefined
          }
        />
      );
    }

    return (
      <AppointmentTable
        appointments={appointments}
        hospitals={hospitals}
        departments={departments}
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
          canBookAppointment(currentUser.role) && onScheduleRevisit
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
        onBookNew={canBookAppointment(currentUser.role) ? () => onOpenBooking() : undefined}
        onAddPatientNote={
          onAddPatientNote
            ? (apt) => onAddPatientNote({ appointment: apt })
            : undefined
        }
      />
    );
  }

  if (
    activeTab === 'package-followup' ||
    activeTab === 'surgery-recommended-followup' ||
    activeTab === 'followup'
  ) {
    return (
      <SalesStageFollowUpView
        stageTab={activeTab}
        appointments={appointments}
        followUps={followUps}
        followUpStaff={followUpStaff}
        hospitals={hospitals}
        patients={patients}
        currentUser={currentUser}
        currentUserRole={currentUser.role}
        loading={loading}
        onViewDetails={onViewAppointmentDetails}
        onViewPatientHistory={onViewPatientHistory}
        onUpdateStatus={(apt) =>
          onOpenNextStageStatusModal
            ? onOpenNextStageStatusModal(apt)
            : onOpenStatusModal(apt)
        }
        onAddPatientNote={
          onAddPatientNote
            ? (rec) => onAddPatientNote({ followUp: rec })
            : undefined
        }
        onSuccess={() => onRefreshData?.()}
        onNotify={onNotify}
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
        onViewDetails={(pat, apt) => onViewRegistryDetails(pat, apt, 'arrived-patient')}
        onEditRecord={
          onEditRegistryRecord
            ? (pat, apt) => onEditRegistryRecord('appointment', pat, apt, 'arrived-patient')
            : undefined
        }
        onOpenStatusModal={onOpenStatusModal}
        onRefreshData={onRefreshData}
        onNotify={onNotify}
        onAddPatientNote={
          onAddPatientNote
            ? (pat, apt) => onAddPatientNote({ patient: pat, appointment: apt })
            : undefined
        }
      />
    );
  }

  if (activeTab === 'global-patient-directory') {
    return (
      <SalesGlobalPatientDirectoryView
        hospitals={hospitals}
        loading={loading}
        refreshVersion={registryRefreshKey}
        onRevisitArrived={(row) => {
          onRevisitArrived?.(row);
        }}
        onRevisitSchedule={(pat, apt) => {
          if (onScheduleRevisitBooking) {
            onScheduleRevisitBooking(pat, apt);
          } else {
            onScheduleRevisit?.(pat, apt);
          }
        }}
        onUpdateStage={(apt) => {
          onOpenStatusModal(apt);
        }}
        onViewHistory={(pat) => {
          if (onViewGlobalDirectoryHistory) {
            onViewGlobalDirectoryHistory(pat);
          } else {
            onViewPatientHistory(pat);
          }
        }}
        onAddNote={(pat, apt) => {
          onAddPatientNote?.({ patient: pat, appointment: apt });
        }}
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
        onScheduleRevisit={canBookAppointment(currentUser.role) ? onScheduleRevisit : undefined}
        onRevisitArrived={canRegisterPatientArrival(currentUser.role) ? onRevisitArrived : undefined}
        onAddPatientNote={
          onAddPatientNote
            ? (pat, apt) => onAddPatientNote({ patient: pat, appointment: apt })
            : undefined
        }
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
        onBookForPatient={
          canBookAppointment(currentUser.role)
            ? (mobile) => onOpenBooking(mobile)
            : undefined
        }
        onScheduleRevisit={
          canBookAppointment(currentUser.role) && onScheduleRevisit
            ? (pat) => onScheduleRevisit(pat, null)
            : undefined
        }
        onAddPatientNote={
          onAddPatientNote
            ? (pat) => onAddPatientNote({ patient: pat })
            : undefined
        }
      />
    );
  }

  if (activeTab === 'doctors') {
    return (
      <DoctorsDirectoryView
        doctors={doctors}
        hospitals={hospitals}
        departments={departments}
        isAdmin={true}
        loading={loading}
        onAddDoctor={canAddDoctor(currentUser.role) ? onOpenAddDoctor : undefined}
        onEditDoctor={onEditDoctor}
      />
    );
  }

  return (
    <MasterAdminReportsView
      currentUser={currentUser}
      hospitals={hospitals}
      departments={departments}
      doctors={doctors}
      patients={patients}
      appointments={appointments}
      loading={loading}
      selectorTriggerKey={reportsTriggerKey}
      onExportCSV={onExportCSV}
      onRefreshData={onRefreshData}
      onViewAppointmentDetails={onViewAppointmentDetails}
      onAddPatientNote={
        onAddPatientNote
          ? (apt) => onAddPatientNote({ appointment: apt })
          : undefined
      }
    />
  );
};
