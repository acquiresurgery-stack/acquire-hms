import React, { useState, useMemo, useRef } from 'react';
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarDays,
  Clock,
  Filter,
  HeartPulse,
  Settings,
  Stethoscope,
  User,
  UserCheck,
  ClipboardCheck,
  RefreshCw,
  Scissors,
  ShieldCheck,
  Users,
  X,
  XCircle,
  Search,
  UserPlus,
  Eye,
  History,
  CalendarClock,
  UserX,
  RotateCcw,
  ShieldAlert,
  Pencil,
} from 'lucide-react';
import {
  DEPARTMENTS,
  SOURCE_LIST,
  STATUS_LIST,
  type Appointment,
  type Doctor,
  type Hospital,
  type HospitalTab,
  type Patient,
  type Stats,
  type UserAccount,
} from '../types/hms';
import {
  canAccessHospitalTab,
  canExportReports,
  canUserEditAppointment,
  getDefaultHospitalTabForRole,
  ROLE_LABELS,
} from '../utils/rbac';
import {
  filterHospitalQueue,
  formatCurrency,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getHospitalCardCounts,
  getLeadStatus,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  HOSPITAL_CARD_FILTER_LABELS,
  type HospitalQueueCardFilter,
} from '../utils/hmsLogic';
import hospitalBannerImg from '../assets/images/hospital_exterior_banner_1795783451820.jpg';
import { KpiCard, type KpiTheme } from '../components/KpiCard';
import { HospitalOverviewWidgets } from '../components/HospitalOverviewWidgets';
import { StatusBadge } from '../components/StatusBadge';
import { VisitTypeBadge } from '../components/VisitTypeBadge';
import { ActionMenu } from '../components/ActionMenu';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { SearchableSelect } from '../components/SearchableSelect';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { AppointmentTable } from '../components/AppointmentTable';
import { PendingFollowUpView } from './PendingFollowUpView';
import { OpdRegistryView } from './OpdRegistryView';
import { GlobalSearchAuditView } from './GlobalSearchAuditView';
import { PatientsDirectoryView } from './PatientsDirectoryView';
import { DoctorsDirectoryView } from './DoctorsDirectoryView';
import { ReportsView } from './ReportsView';
import { AdminArrivedPatientsView } from './AdminArrivedPatientsView';
import { AdminGlobalPatientRegistryView } from './AdminGlobalPatientRegistryView';
import { UsersPermissionsView } from './UsersPermissionsView';

interface HospitalDashboardProps {
  currentUser: UserAccount;
  activeTab: HospitalTab;
  onChangeTab: (tab: HospitalTab) => void;
  hospital: Hospital;
  hospitals: Hospital[];
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  stats: Stats;
  loading: boolean;
  onOpenBooking: (initialMobile?: string) => void;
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
  onOpenTodayConfirmationPopup: () => void;
  onRescheduleAppointment: (apt: Appointment) => void;
  onMarkNotConfirmed: (apt: Appointment) => void;
  onMarkNotArrived: (apt: Appointment) => void;
  onScheduleRevisit: (patient: Patient | null, sourceApt?: Appointment | null) => void;
  onRefreshData: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onOpenAddDoctor: () => void;
  onOpenDoctorAvailability: (doctor: Doctor) => void;
  onExportCSV: (filtered: Appointment[]) => void;
}

export const HospitalDashboard: React.FC<HospitalDashboardProps> = ({
  currentUser,
  activeTab,
  onChangeTab,
  hospital,
  hospitals,
  doctors,
  patients,
  appointments,
  stats,
  loading,
  onOpenBooking,
  onOpenStatusModal,
  onViewAppointmentDetails,
  onEditAppointment,
  onViewPatientHistory,
  onViewRegistryDetails,
  onEditRegistryRecord,
  registryRefreshKey = 0,
  onQuickArrival,
  onCancelAppointment,
  onOpenTodayConfirmationPopup,
  onRescheduleAppointment,
  onMarkNotConfirmed,
  onMarkNotArrived,
  onScheduleRevisit,
  onRefreshData,
  onNotify,
  onOpenAddDoctor,
  onOpenDoctorAvailability,
  onExportCSV,
}) => {
  const [arrivalQuery, setArrivalQuery] = useState('');
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [foundPatient, setFoundPatient] = useState<Patient | null>(null);
  const [activeCardFilter, setActiveCardFilter] = useState<HospitalQueueCardFilter>('all');
  const [queueSearch, setQueueSearch] = useState('');
  const [queueDateFilter, setQueueDateFilter] = useState('');
  const [queueStageFilter, setQueueStageFilter] = useState('All');
  const [queueVisitTypeFilter, setQueueVisitTypeFilter] = useState('All');
  const [queueDoctorFilter, setQueueDoctorFilter] = useState('All');
  const [queueDeptFilter, setQueueDeptFilter] = useState('All');
  const [queueSourceFilter, setQueueSourceFilter] = useState('All Sources');

  // Unified Filter Panel state & draft controls for Active Patient Queue
  const [queueFilterOpen, setQueueFilterOpen] = useState(false);
  const [draftQueueDate, setDraftQueueDate] = useState('');
  const [draftQueueStage, setDraftQueueStage] = useState('All');
  const [draftQueueVisitType, setDraftQueueVisitType] = useState('All');
  const [draftQueueDoctor, setDraftQueueDoctor] = useState('All');
  const [draftQueueDept, setDraftQueueDept] = useState('All');
  const [draftQueueSource, setDraftQueueSource] = useState('All Sources');

  const [bannerImgError, setBannerImgError] = useState(false);
  const queueSectionRef = useRef<HTMLDivElement | null>(null);

  const hospitalAppointments = useMemo(
    () => appointments.filter((a) => a.hospitalId === hospital.id),
    [appointments, hospital.id]
  );

  const hospitalDoctors = useMemo(
    () => doctors.filter((d) => d.hospitalId === hospital.id),
    [doctors, hospital.id]
  );

  const todayDate = getLocalIsoDate();
  const isFrontDesk = currentUser.role === 'front_desk';

  const cardCounts = useMemo(
    () => getHospitalCardCounts(hospitalAppointments, todayDate),
    [hospitalAppointments, todayDate]
  );

  const hospitalPatients = useMemo(() => {
    const ids = new Set(hospitalAppointments.map((a) => a.patientId));
    const mobiles = new Set(hospitalAppointments.map((a) => a.patientMobile));
    return patients.filter((p) => ids.has(p.patientId) || mobiles.has(p.mobile));
  }, [patients, hospitalAppointments]);

  const kpiCards: Array<{
    key: HospitalQueueCardFilter;
    label: string;
    description: string;
    value: number;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    theme: KpiTheme;
  }> = [
    {
      key: 'today',
      label: "Today's Total Bookings",
      description: 'All visits scheduled for today',
      value: cardCounts.today,
      icon: CalendarDays,
      theme: 'blue',
    },
    {
      key: 'Scheduled',
      label: 'Scheduled Appointments',
      description: 'Confirmed upcoming patient visits',
      value: cardCounts.Scheduled,
      icon: Clock,
      theme: 'violet',
    },
    {
      key: 'Arrived',
      label: 'Arrived Patients',
      description: 'Checked in at front desk',
      value: cardCounts.Arrived,
      icon: UserCheck,
      theme: 'green',
    },
    {
      key: 'Medication Done',
      label: 'Medication Done',
      description: 'Consultation & Rx completed',
      value: cardCounts['Medication Done'],
      icon: ClipboardCheck,
      theme: 'teal',
    },
    {
      key: 'Follow Up',
      label: 'Follow-up Cases',
      description: 'Scheduled post-visit reviews',
      value: cardCounts['Follow Up'],
      icon: RefreshCw,
      theme: 'orange',
    },
    {
      key: 'Surgery Scheduled',
      label: 'Surgery Scheduled',
      description: 'Confirmed operative theater cases',
      value: cardCounts['Surgery Scheduled'],
      icon: Scissors,
      theme: 'indigo',
    },
    {
      key: 'Surgery Completed',
      label: 'Surgery Completed',
      description: 'Post-op procedures concluded',
      value: cardCounts['Surgery Completed'],
      icon: ShieldCheck,
      theme: 'emerald',
    },
    {
      key: 'Cancelled',
      label: 'Cancelled Appointments',
      description: 'Closed or withdrawn bookings',
      value: cardCounts.Cancelled,
      icon: XCircle,
      theme: 'red',
    },
  ];

  const handleSelectCardFilter = (filterKey: HospitalQueueCardFilter) => {
    setActiveCardFilter(filterKey);
    setQueueStageFilter('All');
    requestAnimationFrame(() => {
      queueSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleArrivalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = arrivalQuery.trim().toLowerCase();
    if (!q) return;
    const match = patients.find(
      (p) =>
        p.mobile.toLowerCase().includes(q) ||
        p.patientId.toLowerCase() === q ||
        p.name.toLowerCase().includes(q)
    );
    setFoundPatient(match || null);
    setSearchedOnce(true);
  };

  if (activeTab === 'overview') {
    const activeQueue = filterHospitalQueue(hospitalAppointments, activeCardFilter, todayDate, {
      searchTerm: queueSearch,
      dateFilter: queueDateFilter,
      departmentFilter: queueDeptFilter,
      sourceFilter: queueSourceFilter,
      stageFilter: queueStageFilter,
      doctorFilter: queueDoctorFilter,
      visitTypeFilter: queueVisitTypeFilter,
      allAppointmentsForVisitType: appointments,
      patientsForVisitType: patients,
    });
    const activeFilterLabel =
      activeCardFilter === 'all' && queueStageFilter !== 'All'
        ? queueStageFilter
        : HOSPITAL_CARD_FILTER_LABELS[activeCardFilter];
    const totalCount = hospitalAppointments.length;
    const calcPct = (val: number) => (totalCount > 0 ? Math.round((val / totalCount) * 100) : 0);

    const departmentOptions = Array.from(
      new Set([
        ...DEPARTMENTS,
        ...hospitalAppointments.map((a) => a.department).filter(Boolean),
      ])
    ).sort((a, b) => a.localeCompare(b));

    const activeQueueFilterCount =
      (activeCardFilter !== 'all' ? 1 : 0) +
      (queueDateFilter !== '' ? 1 : 0) +
      (queueStageFilter !== 'All' ? 1 : 0) +
      (queueVisitTypeFilter !== 'All' ? 1 : 0) +
      (queueDoctorFilter !== 'All' ? 1 : 0) +
      (queueDeptFilter !== 'All' ? 1 : 0) +
      (queueSourceFilter !== 'All Sources' ? 1 : 0);

    const hasAnyQueueFilter =
      activeQueueFilterCount > 0 || queueSearch.trim() !== '';

    const handleToggleQueueFilter = () => {
      if (!queueFilterOpen) {
        setDraftQueueDate(queueDateFilter);
        setDraftQueueStage(queueStageFilter);
        setDraftQueueVisitType(queueVisitTypeFilter);
        setDraftQueueDoctor(queueDoctorFilter);
        setDraftQueueDept(queueDeptFilter);
        setDraftQueueSource(queueSourceFilter);
      }
      setQueueFilterOpen((prev) => !prev);
    };

    const handleApplyQueueFilters = () => {
      setQueueDateFilter(draftQueueDate);
      setQueueStageFilter(draftQueueStage);
      setQueueVisitTypeFilter(draftQueueVisitType);
      setQueueDoctorFilter(draftQueueDoctor);
      setQueueDeptFilter(draftQueueDept);
      setQueueSourceFilter(draftQueueSource);
      if (draftQueueStage !== 'All') {
        setActiveCardFilter('all');
      }
    };

    const handleResetQueueFilters = () => {
      setActiveCardFilter('all');
      setQueueDateFilter('');
      setQueueStageFilter('All');
      setQueueVisitTypeFilter('All');
      setQueueDoctorFilter('All');
      setQueueDeptFilter('All');
      setQueueSourceFilter('All Sources');
      setDraftQueueDate('');
      setDraftQueueStage('All');
      setDraftQueueVisitType('All');
      setDraftQueueDoctor('All');
      setDraftQueueDept('All');
      setDraftQueueSource('All Sources');
    };

    return (
      <div className="space-y-5">
        {/* Hero Banner */}
        <section
          aria-label="Hospital welcome banner"
          className="relative overflow-hidden rounded-2xl border border-blue-200/75 bg-[#d6e9ff] min-h-[164px] flex items-center shadow-[0_2px_8px_-2px_rgba(37,99,235,0.08)]"
        >
          {!bannerImgError && (
            <div className="pointer-events-none absolute inset-y-0 right-0 w-full md:w-[68%]">
              <img
                src={hospitalBannerImg}
                alt={`${hospital.name} exterior`}
                referrerPolicy="no-referrer"
                onError={() => setBannerImgError(true)}
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#d6e9ff] via-[#d6e9ff]/92 via-65% to-[#d6e9ff]/55 md:via-[#d6e9ff]/80 md:via-30% md:to-transparent" />
            </div>
          )}

          <div className="relative z-10 p-5 sm:px-8 sm:py-6 max-w-xl">
            <h2 className="font-display text-xl sm:text-[26px] font-bold tracking-tight text-slate-900 leading-snug">
              Better Care. Healthier Tomorrow.
            </h2>
            <p className="text-xs sm:text-[13px] font-medium text-slate-700 mt-1">
              Advanced Healthcare · Trusted Doctors · Patient First
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => onChangeTab('appointments')}
                className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-xs sm:text-[13px] font-semibold text-white bg-[#123c8c] hover:bg-[#0e3072] shadow-sm transition-colors cursor-pointer"
              >
                <span>View Appointments</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Hospital Operations Overview Cards */}
        <section aria-labelledby="hospital-operations-heading" className="space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2
                id="hospital-operations-heading"
                className="font-display text-base font-bold tracking-tight text-slate-900"
              >
                Hospital Operations Overview
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Monitor daily appointments, patient arrivals, treatment progress, and surgical
                activity.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {kpiCards.map((card) => (
              <KpiCard
                key={card.key}
                label={card.label}
                description={card.description}
                value={card.value}
                percentage={calcPct(card.value)}
                icon={card.icon}
                theme={card.theme}
                active={activeCardFilter === card.key}
                onClick={() => handleSelectCardFilter(card.key)}
              />
            ))}
          </div>
        </section>

        {/* Analytics & Quick Actions Bento Row */}
        <HospitalOverviewWidgets
          appointments={hospitalAppointments}
          todayDate={todayDate}
          onChangeTab={onChangeTab}
          onOpenBooking={() => onOpenBooking()}
        />

        {/* Active Patient Queue */}
        <div
          ref={queueSectionRef}
          className="scroll-mt-20 bg-white border border-slate-200/85 rounded-2xl shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] overflow-hidden"
        >
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-500/25">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-[15px] font-bold text-slate-900 whitespace-nowrap">
                    Active Patient Queue
                  </h2>
                  <span
                    data-testid="active-queue-filter-indicator"
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold border tabular-nums ${
                      activeCardFilter === 'all' && queueStageFilter === 'All'
                        ? 'bg-slate-100 text-slate-700 border-slate-200'
                        : 'bg-blue-50 text-blue-800 border-blue-200'
                    }`}
                  >
                    <span>{activeFilterLabel}</span>
                    <span className="font-bold">({activeQueue.length})</span>
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeCardFilter === 'all' && queueStageFilter === 'All'
                    ? 'Patients scheduled, arrived, or currently in treatment.'
                    : `Showing ${activeQueue.length} matching ${
                        activeQueue.length === 1 ? 'record' : 'records'
                      } for ${activeFilterLabel}.`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 w-full lg:w-auto min-w-0">
              {/* Patient Search */}
              <div className="relative w-full sm:w-56 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  placeholder="Search patient, ID, doctor..."
                  aria-label="Search patient in queue"
                  className="w-full h-[38px] pl-9 pr-8 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:border-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                />
                {queueSearch && (
                  <button
                    type="button"
                    onClick={() => setQueueSearch('')}
                    aria-label="Clear patient search"
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Unified Filter Button & Panel */}
              <UnifiedFilterPanel
                open={queueFilterOpen}
                onToggle={handleToggleQueueFilter}
                onClose={() => setQueueFilterOpen(false)}
                onApply={handleApplyQueueFilters}
                onReset={handleResetQueueFilters}
                activeCount={activeQueueFilterCount}
                title="Active Patient Queue Filters"
                subtitle="Filter active queue by date, patient status, visit type, doctor, department, and source"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-bold text-slate-700">
                        Appointment Date
                      </label>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDraftQueueDate(todayDate)}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                            draftQueueDate === todayDate
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftQueueDate('')}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                            draftQueueDate === ''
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
                      value={draftQueueDate}
                      onChange={(e) => setDraftQueueDate(e.target.value)}
                      aria-label="Appointment Date"
                      className="w-full h-[38px] px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 tabular-nums"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Patient Status
                    </label>
                    <SearchableSelect
                      ariaLabel="Patient Status"
                      value={draftQueueStage}
                      onChange={setDraftQueueStage}
                      options={[
                        { value: 'All', label: 'All Statuses' },
                        ...STATUS_LIST.map((stage) => ({ value: stage, label: stage })),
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
                      value={draftQueueVisitType}
                      onChange={setDraftQueueVisitType}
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
                      value={draftQueueDoctor}
                      onChange={setDraftQueueDoctor}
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

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Department
                    </label>
                    <SearchableSelect
                      ariaLabel="Department"
                      value={draftQueueDept}
                      onChange={setDraftQueueDept}
                      options={[
                        { value: 'All', label: 'All Departments' },
                        ...departmentOptions.map((dept) => ({ value: dept, label: dept })),
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Source
                    </label>
                    <SearchableSelect
                      ariaLabel="Source"
                      value={draftQueueSource}
                      onChange={setDraftQueueSource}
                      options={[
                        { value: 'All Sources', label: 'All Sources' },
                        ...SOURCE_LIST.map((src) => ({ value: src, label: src })),
                      ]}
                    />
                  </div>
                </div>
              </UnifiedFilterPanel>

              <button
                type="button"
                onClick={() => onChangeTab('appointments')}
                className="w-full sm:w-auto h-[38px] px-4 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 rounded-xl shadow-sm shadow-blue-600/20 transition-all whitespace-nowrap text-center cursor-pointer"
              >
                Manage All Appointments →
              </button>
            </div>
          </div>

          <div className="hms-table-wrap">
            <table className="hms-table w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#f4f7fb] border-b border-slate-200 text-xs font-bold text-slate-700 tracking-[0.015em]">
                  <th className="py-3.5 px-5 whitespace-nowrap w-[120px]">
                    <span>Patient ID</span>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[180px]">
                    <span className="inline-flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-blue-600" />
                      <span>Patient Name</span>
                    </span>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap w-[165px]">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-blue-600" />
                      <span>Time Slot</span>
                    </span>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[215px]">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Department / Doctor</span>
                    </span>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap w-[115px]">
                    <span className="inline-flex items-center gap-1.5">
                      <RotateCcw className="w-3.5 h-3.5 text-blue-600" />
                      <span>Visit Type</span>
                    </span>
                  </th>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">
                    <span className="inline-flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-blue-600" />
                      <span>Status</span>
                    </span>
                  </th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap w-[144px]">
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <Settings className="w-3.5 h-3.5 text-blue-600" />
                      <span>Actions</span>
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13.5px]">
                {activeQueue.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-xs text-slate-500">
                      {hasAnyQueueFilter
                        ? `No appointments match your active filters right now.`
                        : 'No active patients in queue right now.'}
                    </td>
                  </tr>
                ) : (
                  activeQueue.map((apt) => {
                    const pat =
                      patients.find(
                        (p) =>
                          p.patientId === apt.patientId || p.mobile === apt.patientMobile
                      ) || null;
                    const visitType = getAppointmentVisitType(apt, appointments, pat);
                    const actualStatus = getActualAppointmentStatus(apt);
                    const assignedPatientId = getRegisteredPatientId(apt, pat, appointments);

                    return (
                    <tr
                      key={apt.id}
                      className="odd:bg-white even:bg-slate-50/35 hover:bg-blue-50/35 transition-colors duration-150"
                    >
                      <td className="py-4 px-5 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {assignedPatientId}
                      </td>
                      <td className="py-4 px-4 align-middle">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                              apt.patientName
                            )}`}
                          >
                            {getPatientInitials(apt.patientName)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-display text-[14px] font-bold text-slate-900 max-w-[200px] truncate leading-tight">
                              {apt.patientName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 align-middle whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                            <Clock className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-display text-[13.5px] font-bold text-slate-900 tabular-nums leading-tight">
                              {apt.appointmentTime}
                            </div>
                            <div className="text-[11.5px] font-mono text-slate-500 tabular-nums mt-0.5">
                              {apt.appointmentDate}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 align-middle">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                            {apt.department === 'Cardiology' ? (
                              <HeartPulse className="w-4 h-4" />
                            ) : (
                              <Stethoscope className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 leading-tight">
                              {apt.chiefComplaint || apt.department}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {apt.doctorName}
                              {apt.chiefComplaint && apt.department ? ` · ${apt.department}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-4 align-middle whitespace-nowrap">
                        <VisitTypeBadge visitType={visitType} />
                      </td>
                      <td className="py-4 px-4 align-middle whitespace-nowrap">
                        <StatusBadge status={actualStatus} />
                        {getLeadStatus(apt) === 'Closed' && (
                          <div className="text-[11px] font-semibold text-emerald-700 mt-1">
                            Lead: Closed
                          </div>
                        )}
                        {(apt.packageAmount != null || apt.surgeryBudget != null) && (
                          <div className="text-[11px] font-medium text-violet-800 tabular-nums mt-1">
                            Package: {formatCurrency((apt.packageAmount ?? apt.surgeryBudget)!)}
                          </div>
                        )}
                        {apt.finalSurgeryAmount != null && (
                          <div className="text-[11px] font-semibold text-emerald-700 tabular-nums mt-0.5">
                            Final: {formatCurrency(apt.finalSurgeryAmount)}
                          </div>
                        )}
                        {apt.cancellationReason && (
                          <div
                            className="text-[11px] font-medium text-rose-700 max-w-[180px] truncate mt-0.5"
                            title={apt.cancellationReason}
                          >
                            Reason: {apt.cancellationReason}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {apt.status === 'Scheduled' && (
                            <IconButtonWithTooltip
                              tooltip="Mark Arrived"
                              icon={UserCheck}
                              variant="indigo"
                              rounded="full"
                              onClick={() => onQuickArrival(apt)}
                            />
                          )}
                          <IconButtonWithTooltip
                            tooltip="Update Status"
                            icon={RefreshCw}
                            variant="blue"
                            rounded="full"
                            onClick={() => onOpenStatusModal(apt)}
                          />
                          <ActionMenu
                            rounded="full"
                            ariaLabel={`More actions for ${apt.patientName}`}
                            items={[
                              {
                                label: 'View Details',
                                icon: Eye,
                                onClick: () => onViewAppointmentDetails(apt),
                              },
                              ...(onEditAppointment && canUserEditAppointment(currentUser, apt)
                                ? [
                                    {
                                      label: 'Edit Record',
                                      icon: Pencil,
                                      onClick: () => onEditAppointment(apt),
                                    },
                                  ]
                                : []),
                              {
                                label: 'View Patient History',
                                icon: History,
                                onClick: () => {
                                  const pat =
                                    patients.find(
                                      (p) =>
                                        p.patientId === apt.patientId ||
                                        p.mobile === apt.patientMobile
                                    ) || null;
                                  onViewPatientHistory(pat);
                                },
                              },
                              {
                                label: 'Schedule Revisit',
                                icon: RotateCcw,
                                onClick: () => {
                                  const pat =
                                    patients.find(
                                      (p) =>
                                        p.patientId === apt.patientId ||
                                        p.mobile === apt.patientMobile
                                    ) || null;
                                  onScheduleRevisit(pat, apt);
                                },
                              },
                              ...(apt.status === 'Scheduled'
                                ? [
                                    {
                                      label: 'Reschedule',
                                      icon: CalendarClock,
                                      onClick: () => onRescheduleAppointment(apt),
                                    },
                                    {
                                      label: 'Mark Not Arrived',
                                      icon: UserX,
                                      variant: 'danger' as const,
                                      onClick: () => onMarkNotArrived(apt),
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
        </div>
      </div>
    );
  }

  if (!canAccessHospitalTab(currentUser.role, activeTab)) {
    const fallbackTab = getDefaultHospitalTabForRole(currentUser.role);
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

  if (activeTab === 'pending-followup') {
    return (
      <PendingFollowUpView
        appointments={hospitalAppointments}
        hospital={hospital}
        role="hospital"
        onOpenTodayPopup={onOpenTodayConfirmationPopup}
        onReschedule={onRescheduleAppointment}
        onNotConfirmed={onMarkNotConfirmed}
        onMarkArrived={onQuickArrival}
        onMarkNotArrived={onMarkNotArrived}
        onSuccess={onRefreshData}
        onNotify={onNotify}
      />
    );
  }

  if (activeTab === 'opd-registry') {
    return (
      <OpdRegistryView
        hospital={hospital}
        appointments={hospitalAppointments}
        allAppointments={appointments}
        patients={patients}
        doctors={doctors}
        loading={loading}
        onUpdateStatus={onOpenStatusModal}
        onViewDetails={onViewAppointmentDetails}
        onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
        onScheduleRevisit={(pat, sourceApt) => onScheduleRevisit(pat, sourceApt)}
        onExportCSV={onExportCSV}
      />
    );
  }

  if (activeTab === 'global-search') {
    return (
      <GlobalSearchAuditView
        hospital={hospital}
        patients={patients}
        hospitalAppointments={hospitalAppointments}
        allAppointments={appointments}
        loading={loading}
        onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
        onViewAppointmentDetails={(apt) => onViewAppointmentDetails(apt)}
        onScheduleRevisit={(pat, sourceApt) => onScheduleRevisit(pat, sourceApt)}
        onCompleteRegistration={onQuickArrival}
      />
    );
  }

  if (activeTab === 'appointments') {
    return (
      <AppointmentTable
        appointments={appointments}
        hospitals={hospitals}
        doctors={doctors}
        loading={loading}
        isAdmin={false}
        isFrontDesk={isFrontDesk}
        scopedHospitalId={hospital.id}
        patients={patients}
        defaultDateFilter={todayDate}
        excludeOpdRegistered={true}
        excludeArrivedOrPostArrival={true}
        allAppointmentsForVisitType={appointments}
        canExport={canExportReports(currentUser.role)}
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
        onScheduleRevisit={(apt) => {
          const pat =
            patients.find(
              (p) => p.patientId === apt.patientId || p.mobile === apt.patientMobile
            ) || null;
          onScheduleRevisit(pat, apt);
        }}
        onExportCSV={onExportCSV}
        onBookNew={() => onOpenBooking()}
      />
    );
  }

  if (activeTab === 'registration') {
    return (
      <div className="space-y-5">
        <OpdRegistryView
          title="Patient Registration"
          subtitle="Synchronized registry of arrived and registered patients with real-time visit type, arrival date, lead source, and clinical status"
          hospital={hospital}
          appointments={hospitalAppointments}
          allAppointments={appointments}
          patients={patients}
          doctors={doctors}
          loading={loading}
          onUpdateStatus={onOpenStatusModal}
          onViewDetails={onViewAppointmentDetails}
          onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
          onScheduleRevisit={(pat, sourceApt) => onScheduleRevisit(pat, sourceApt)}
          onExportCSV={onExportCSV}
        />
      </div>
    );
  }

  if (activeTab === 'patients') {
    return (
      <PatientsDirectoryView
        patients={hospitalPatients}
        appointments={hospitalAppointments}
        loading={loading}
        onViewHistory={(pat) => onViewPatientHistory(pat)}
        onBookForPatient={(mobile) => onOpenBooking(mobile)}
        onScheduleRevisit={(pat) => onScheduleRevisit(pat, null)}
      />
    );
  }

  if (activeTab === 'doctors') {
    return (
      <DoctorsDirectoryView
        doctors={doctors}
        hospitals={hospitals}
        isAdmin={false}
        scopedHospitalId={hospital.id}
        loading={loading}
        onAddDoctor={onOpenAddDoctor}
        onUpdateAvailability={onOpenDoctorAvailability}
      />
    );
  }

  if (activeTab === 'arrived-patients') {
    return (
      <AdminArrivedPatientsView
        currentUser={currentUser}
        appointments={hospitalAppointments}
        patients={hospitalPatients}
        hospitals={[hospital]}
        scopedHospital={hospital}
        isFrontDesk={isFrontDesk}
        loading={loading}
        refreshVersion={registryRefreshKey}
        onViewDetails={onViewRegistryDetails}
        onEditRecord={
          onEditRegistryRecord
            ? (pat, apt) => onEditRegistryRecord('appointment', pat, apt)
            : undefined
        }
        onOpenStatusModal={isFrontDesk ? onOpenStatusModal : undefined}
        onRefreshData={onRefreshData}
        onNotify={onNotify}
      />
    );
  }

  if (activeTab === 'global-patient-registry') {
    return (
      <AdminGlobalPatientRegistryView
        currentUser={currentUser}
        patients={hospitalPatients}
        appointments={hospitalAppointments}
        hospitals={[hospital]}
        scopedHospital={hospital}
        isFrontDesk={isFrontDesk}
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

  if (activeTab === 'users') {
    return (
      <UsersPermissionsView
        currentUser={currentUser}
        hospitals={[hospital]}
        scopedHospital={hospital}
        onNotify={onNotify}
      />
    );
  }

  return (
    <ReportsView
      appointments={appointments}
      hospitals={hospitals}
      doctors={doctors}
      isAdmin={false}
      scopedHospitalId={hospital.id}
      onExportCSV={onExportCSV}
    />
  );
};
