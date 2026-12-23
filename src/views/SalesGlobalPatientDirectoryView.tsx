import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  Calendar,
  Check,
  History,
  Phone,
  RefreshCw,
  RotateCcw,
  Search,
  Stethoscope,
  StickyNote,
  Users,
  X,
} from 'lucide-react';
import type {
  Appointment,
  DateRangePreset,
  Hospital,
  Patient,
  VisitType,
} from '../types/hms';
import {
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  matchesDateRange,
  paginateItems,
  resolveDateRangeBounds,
  type MasterAdminPatientRow,
} from '../utils/hmsLogic';
import { apiFetch } from '../utils/api';
import { StatusBadge } from '../components/StatusBadge';
import { VisitTypeBadge } from '../components/VisitTypeBadge';
import { Pagination } from '../components/Pagination';
import { SearchableSelect } from '../components/SearchableSelect';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { RevisitChoiceModal } from '../components/modals/RevisitChoiceModal';

export interface GlobalPatientDirectoryRow {
  id: string;
  appointmentId: string;
  patientRecordId: string;
  patientId: string;
  patientName: string;
  patientMobile: string;
  age: number | null;
  gender: string;
  hospitalId: string;
  hospitalName: string;
  treatment: string;
  department: string;
  doctorName: string;
  source: string;
  sourceDetails: string;
  bookedBy: string;
  bookedByRole: string;
  bookingDate: string;
  appointmentDate: string;
  appointmentTime: string;
  followUpDate: string;
  followUpTime?: string;
  followUpType?: string;
  followUpNotes: string;
  chiefComplaint?: string;
  remarks?: string;
  packageAmount?: number | null;
  surgeryBudget?: number | null;
  packageRemarks?: string;
  surgeryName?: string;
  surgeryDate?: string;
  surgeryCompletedDate?: string;
  finalSurgeryAmount?: number | null;
  cancellationReason?: string;
  confirmationStatus?: string;
  registrationCompleted?: boolean;
  leadStatus?: string;
  isRevisit?: boolean;
  visitType: VisitType;
  currentStatus: string;
  totalVisits: number;
  canEdit: boolean;
}

type DirectorySortField =
  | 'patientId'
  | 'patientName'
  | 'hospitalName'
  | 'treatment'
  | 'appointmentDate'
  | 'source'
  | 'visitType'
  | 'currentStatus';

type DirectorySortDir = 'asc' | 'desc';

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

const DIRECTORY_STATUS_OPTIONS: string[] = [
  'Scheduled',
  'Arrived',
  'Medication Done',
  'Package Proposal',
  'Surgery Recommended',
  'Surgery Scheduled',
  'Follow-Up Surgery',
  'Follow Up',
  'Surgery Completed',
  'Surgery Cancelled',
  'Surgery Lost',
  'Not Arrived',
  'No Show',
];

const SORT_OPTIONS: Array<{ value: DirectorySortField; label: string }> = [
  { value: 'appointmentDate', label: 'Appointment Date' },
  { value: 'patientName', label: 'Patient Name' },
  { value: 'patientId', label: 'Patient ID' },
  { value: 'hospitalName', label: 'Hospital Name' },
  { value: 'treatment', label: 'Treatment' },
  { value: 'source', label: 'Booking Source' },
  { value: 'visitType', label: 'Visit Type' },
  { value: 'currentStatus', label: 'Current Stage / Status' },
];

interface SalesGlobalPatientDirectoryViewProps {
  hospitals: Hospital[];
  loading: boolean;
  refreshVersion?: number;
  onRevisitArrived: (row: MasterAdminPatientRow) => void;
  onRevisitSchedule: (patient: Patient, appointment: Appointment | null) => void;
  onUpdateStage: (appointment: Appointment) => void;
  onViewHistory: (patient: Patient) => void;
  onAddNote: (patient: Patient, appointment: Appointment | null) => void;
}

function buildRowPatient(row: GlobalPatientDirectoryRow): Patient {
  return {
    id: row.patientRecordId || row.id,
    patientId: row.patientId,
    name: row.patientName,
    mobile: row.patientMobile,
    age: row.age,
    gender: row.gender,
    address: '',
    bloodGroup: '',
    medicalHistory: row.treatment,
    condition: row.treatment,
    assignedDoctor: row.doctorName,
    howDidYouHearAboutUs: row.source,
    sourceDetails: row.sourceDetails,
    hospitalId: row.hospitalId,
    bookedBy: row.bookedBy,
    bookedByRole: row.bookedByRole,
    createdAt: row.bookingDate,
  };
}

function buildRowAppointment(row: GlobalPatientDirectoryRow): Appointment | null {
  if (!row.appointmentId) return null;
  return {
    id: row.appointmentId,
    hospitalId: row.hospitalId,
    patientId: row.patientId,
    patientName: row.patientName,
    patientMobile: row.patientMobile,
    age: row.age,
    gender: row.gender,
    department: row.department,
    doctorName: row.doctorName,
    appointmentDate: row.appointmentDate,
    appointmentTime: row.appointmentTime,
    bookingSource: row.source,
    sourceDetails: row.sourceDetails,
    status: row.currentStatus,
    confirmationStatus: (row.confirmationStatus as Appointment['confirmationStatus']) || 'Pending Confirmation',
    registrationCompleted: row.registrationCompleted,
    leadStatus: row.leadStatus === 'Closed' ? 'Closed' : 'Open',
    isRevisit: row.isRevisit ?? row.visitType === 'Revisit',
    chiefComplaint: row.chiefComplaint || row.treatment,
    remarks: row.remarks || '',
    followUpDate: row.followUpDate,
    followUpTime: row.followUpTime || '',
    nextFollowUpDate: row.followUpDate,
    nextFollowUpTime: row.followUpTime || '',
    followUpNotes: row.followUpNotes,
    followUpRemarks: row.followUpNotes,
    packageAmount: row.packageAmount ?? null,
    surgeryBudget: row.surgeryBudget ?? row.packageAmount ?? null,
    packageRemarks: row.packageRemarks || '',
    surgeryDate: row.surgeryDate || '',
    surgeryName: row.surgeryName || '',
    surgeryCompletedDate: row.surgeryCompletedDate || '',
    finalSurgeryAmount: row.finalSurgeryAmount ?? null,
    cancellationReason: row.cancellationReason || '',
    surgeonName: '',
    visitType: row.visitType,
    bookedBy: row.bookedBy,
    bookedByRole: row.bookedByRole,
    bookingDate: row.bookingDate,
    statusHistory: [],
    createdAt: row.bookingDate,
  };
}

function formatRoleBadge(role: string): string {
  const norm = String(role || '').trim().toLowerCase();
  if (!norm) return '';
  if (norm === 'sales' || norm === 'sales team') return 'Sales';
  if (norm === 'front_desk' || norm === 'front office') return 'Front Desk';
  if (norm === 'hospital_admin' || norm === 'hospital admin') return 'Hospital Admin';
  if (norm === 'admin') return 'Admin';
  return role;
}

function buildMasterAdminRowFromDirectory(
  row: GlobalPatientDirectoryRow
): MasterAdminPatientRow {
  const patient = buildRowPatient(row);
  const appointment = buildRowAppointment(row);
  return {
    id: row.id,
    patientId: row.patientId,
    patientRecordId: row.patientRecordId || row.id,
    appointmentId: row.appointmentId || '',
    patientName: row.patientName,
    patientMobile: row.patientMobile,
    hospitalId: row.hospitalId,
    hospitalName: row.hospitalName,
    source: row.source || 'Others',
    bookedBy: row.bookedBy || '',
    bookedByRole: row.bookedByRole || '',
    bookingDate: row.bookingDate || '',
    appointmentDate: row.appointmentDate || '',
    appointmentTime: row.appointmentTime || '',
    visitType: row.visitType,
    currentStatus: row.currentStatus || 'Scheduled',
    totalVisits: row.totalVisits || 1,
    patient,
    appointment,
    canEdit: row.canEdit,
  };
}

export const SalesGlobalPatientDirectoryView: React.FC<SalesGlobalPatientDirectoryViewProps> = ({
  hospitals,
  loading,
  refreshVersion = 0,
  onRevisitArrived,
  onRevisitSchedule,
  onUpdateStage,
  onViewHistory,
  onAddNote,
}) => {
  const todayDate = getLocalIsoDate();

  const [rows, setRows] = useState<GlobalPatientDirectoryRow[]>([]);
  const [fetching, setFetching] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [revisitPopupRow, setRevisitPopupRow] = useState<GlobalPatientDirectoryRow | null>(null);

  // Active filter & sort state
  const [searchTerm, setSearchTerm] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('All');
  const [treatmentFilter, setTreatmentFilter] = useState('All');
  const [statusesFilter, setStatusesFilter] = useState<string[]>([]);
  const [dateRangePreset, setDateRangePreset] = useState<DateRangePreset>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [visitTypesFilter, setVisitTypesFilter] = useState<VisitType[]>([]);
  const [sortBy, setSortBy] = useState<DirectorySortField>('appointmentDate');
  const [sortDir, setSortDir] = useState<DirectorySortDir>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Draft filter state inside UnifiedFilterPanel
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftHospital, setDraftHospital] = useState('All');
  const [draftTreatment, setDraftTreatment] = useState('All');
  const [draftStatuses, setDraftStatuses] = useState<string[]>([]);
  const [draftDatePreset, setDraftDatePreset] = useState<DateRangePreset>('all');
  const [draftCustomStart, setDraftCustomStart] = useState('');
  const [draftCustomEnd, setDraftCustomEnd] = useState('');
  const [draftVisitTypes, setDraftVisitTypes] = useState<VisitType[]>([]);

  const loadGlobalDirectory = useCallback(async () => {
    setFetching(true);
    setFetchError(null);
    try {
      const res = await apiFetch('/api/admin/global-patients', { cache: 'no-store' });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData?.error || 'Unable to load Global Patient Directory.');
      }
      const data = (await res.json()) as Array<Record<string, any>>;
      if (!Array.isArray(data)) {
        setRows([]);
        return;
      }
      const mapped: GlobalPatientDirectoryRow[] = data.map((item) => ({
        id: String(item.id || item.appointmentId || item.patientRecordId || item.patientId || ''),
        appointmentId: String(item.appointmentId || ''),
        patientRecordId: String(item.patientRecordId || ''),
        patientId: String(item.patientId || '—'),
        patientName: String(item.patientName || 'Unknown Patient'),
        patientMobile: String(item.patientMobile || ''),
        age: item.age != null && !Number.isNaN(Number(item.age)) ? Number(item.age) : null,
        gender: String(item.gender || ''),
        hospitalId: String(item.hospitalId || ''),
        hospitalName: String(item.hospitalName || 'Unassigned'),
        treatment: String(item.treatment || item.department || '').trim(),
        department: String(item.department || '').trim(),
        doctorName: String(item.doctorName || '').trim(),
        source: String(item.source || 'Direct / Walk-in').trim(),
        sourceDetails: String(item.sourceDetails || '').trim(),
        bookedBy: String(item.bookedBy || 'Front Office').trim(),
        bookedByRole: String(item.bookedByRole || '').trim(),
        bookingDate: String(item.bookingDate || '').trim(),
        appointmentDate: String(item.appointmentDate || '').trim(),
        appointmentTime: String(item.appointmentTime || '').trim(),
        followUpDate: String(item.followUpDate || '').trim(),
        followUpTime: String(item.followUpTime || '').trim(),
        followUpType: String(item.followUpType || '').trim(),
        followUpNotes: String(item.followUpNotes || '').trim(),
        chiefComplaint: String(item.chiefComplaint || '').trim(),
        remarks: String(item.remarks || '').trim(),
        packageAmount: item.packageAmount != null ? Number(item.packageAmount) : null,
        surgeryBudget: item.surgeryBudget != null ? Number(item.surgeryBudget) : null,
        packageRemarks: String(item.packageRemarks || '').trim(),
        surgeryName: String(item.surgeryName || '').trim(),
        surgeryDate: String(item.surgeryDate || '').trim(),
        surgeryCompletedDate: String(item.surgeryCompletedDate || '').trim(),
        finalSurgeryAmount: item.finalSurgeryAmount != null ? Number(item.finalSurgeryAmount) : null,
        cancellationReason: String(item.cancellationReason || '').trim(),
        confirmationStatus: String(item.confirmationStatus || 'Pending Confirmation').trim(),
        registrationCompleted: Boolean(item.registrationCompleted),
        leadStatus: String(item.leadStatus || 'Open').trim(),
        isRevisit: Boolean(item.isRevisit),
        visitType: item.visitType === 'Revisit' ? 'Revisit' : 'New',
        currentStatus: String(item.currentStatus || 'Scheduled').trim(),
        totalVisits: Number(item.totalVisits ?? 0),
        canEdit: Boolean(item.canEdit),
      }));
      setRows(mapped);
    } catch (err) {
      setFetchError(
        err instanceof Error ? err.message : 'Unable to load Global Patient Directory.'
      );
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    void loadGlobalDirectory();
  }, [loadGlobalDirectory, refreshVersion]);

  const treatmentOptions = useMemo(() => {
    const unique = new Map<string, string>();
    for (const row of rows) {
      const tr = row.treatment.trim();
      if (tr) {
        const key = tr.toLowerCase();
        if (!unique.has(key)) unique.set(key, tr);
      }
      const dept = row.department.trim();
      if (dept) {
        const key = dept.toLowerCase();
        if (!unique.has(key)) unique.set(key, dept);
      }
    }
    for (const h of hospitals) {
      for (const tr of h.treatments || []) {
        const name = String(tr.name || '').trim();
        if (name) {
          const key = name.toLowerCase();
          if (!unique.has(key)) unique.set(key, name);
        }
      }
    }
    return Array.from(unique.values()).sort((a, b) => a.localeCompare(b));
  }, [rows, hospitals]);

  const activeDateBounds = useMemo(
    () => resolveDateRangeBounds(dateRangePreset, todayDate, customStartDate, customEndDate),
    [dateRangePreset, todayDate, customStartDate, customEndDate]
  );

  const draftDateBounds = useMemo(
    () => resolveDateRangeBounds(draftDatePreset, todayDate, draftCustomStart, draftCustomEnd),
    [draftDatePreset, todayDate, draftCustomStart, draftCustomEnd]
  );

  const filteredAndSorted = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const targetTreatment = treatmentFilter !== 'All' ? treatmentFilter.trim().toLowerCase() : '';

    const filtered = rows.filter((row) => {
      if (
        hospitalFilter !== 'All' &&
        String(row.hospitalId || '').trim() !== String(hospitalFilter).trim()
      ) {
        return false;
      }

      if (targetTreatment) {
        const rowTreatment = row.treatment.toLowerCase();
        const rowDept = row.department.toLowerCase();
        if (rowTreatment !== targetTreatment && rowDept !== targetTreatment) {
          return false;
        }
      }

      if (statusesFilter.length > 0) {
        const lower = String(row.currentStatus || '').trim().toLowerCase();
        const normalized =
          lower === 'cancelled' || lower === 'surgery cancelled'
            ? 'Surgery Cancelled'
            : lower === 'follow-up' || lower === 'follow up'
              ? 'Follow Up'
              : lower === 'package done' || lower === 'package proposal'
                ? 'Package Proposal'
                : lower === 'surgery lost'
                  ? 'Surgery Lost'
                  : lower === 'no-show' || lower === 'no show'
                    ? 'No Show'
                    : row.currentStatus;
        if (!statusesFilter.includes(row.currentStatus) && !statusesFilter.includes(normalized)) {
          return false;
        }
      }

      if (visitTypesFilter.length > 0 && !visitTypesFilter.includes(row.visitType)) {
        return false;
      }

      if (activeDateBounds && (activeDateBounds.startDate || activeDateBounds.endDate)) {
        const targetDate = row.appointmentDate || row.bookingDate;
        if (
          !matchesDateRange(targetDate, {
            startDate: activeDateBounds.startDate || '',
            endDate: activeDateBounds.endDate || '',
          })
        ) {
          return false;
        }
      }

      if (q) {
        const haystacks = [
          row.patientId,
          row.patientName,
          row.patientMobile,
          row.hospitalName,
          row.treatment,
          row.department,
          row.doctorName,
          row.source,
          row.sourceDetails,
          row.bookedBy,
          row.bookedByRole,
          row.appointmentDate,
          row.currentStatus,
          row.visitType,
        ];
        if (!haystacks.some((val) => String(val || '').toLowerCase().includes(q))) {
          return false;
        }
      }

      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'appointmentDate') {
        const dA = a.appointmentDate || a.bookingDate || '';
        const dB = b.appointmentDate || b.bookingDate || '';
        if (!dA && dB) return 1;
        if (dA && !dB) return -1;
        cmp = dA.localeCompare(dB);
      } else {
        cmp = String(a[sortBy] || '').localeCompare(String(b[sortBy] || ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        });
      }
      if (cmp !== 0) return cmp * dir;
      return a.patientName.localeCompare(b.patientName, undefined, { sensitivity: 'base' });
    });
  }, [
    rows,
    hospitalFilter,
    treatmentFilter,
    statusesFilter,
    visitTypesFilter,
    activeDateBounds,
    searchTerm,
    sortBy,
    sortDir,
  ]);

  const paginated = useMemo(
    () => paginateItems(filteredAndSorted, page, pageSize),
    [filteredAndSorted, page, pageSize]
  );

  const isDateActive =
    dateRangePreset !== 'all' &&
    (dateRangePreset !== 'custom' || Boolean(customStartDate || customEndDate));

  const activeFilterCount =
    (hospitalFilter !== 'All' ? 1 : 0) +
    (treatmentFilter !== 'All' ? 1 : 0) +
    (isDateActive ? 1 : 0) +
    visitTypesFilter.length +
    statusesFilter.length;

  const hasActiveFilters = searchTerm.trim() !== '' || activeFilterCount > 0;

  const handleToggleSort = (field: DirectorySortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'appointmentDate' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftHospital(hospitalFilter);
      setDraftTreatment(treatmentFilter);
      setDraftStatuses(statusesFilter);
      setDraftDatePreset(dateRangePreset);
      setDraftCustomStart(customStartDate);
      setDraftCustomEnd(customEndDate);
      setDraftVisitTypes(visitTypesFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setHospitalFilter(draftHospital);
    setTreatmentFilter(draftTreatment);
    setStatusesFilter(draftStatuses);
    setDateRangePreset(draftDatePreset);
    setCustomStartDate(draftCustomStart);
    setCustomEndDate(draftCustomEnd);
    setVisitTypesFilter(draftVisitTypes);
    setPage(1);
  };

  const handleClearAllFilters = () => {
    setHospitalFilter('All');
    setTreatmentFilter('All');
    setStatusesFilter([]);
    setDateRangePreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setVisitTypesFilter([]);
    setDraftHospital('All');
    setDraftTreatment('All');
    setDraftStatuses([]);
    setDraftDatePreset('all');
    setDraftCustomStart('');
    setDraftCustomEnd('');
    setDraftVisitTypes([]);
    setPage(1);
  };

  const renderSortIcon = (field: DirectorySortField) => {
    if (sortBy !== field) return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-blue-600 shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-blue-600 shrink-0" />
    );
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

  const isBusy = loading || (fetching && rows.length === 0);

  return (
    <div
      className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden"
      data-testid="sales-global-patient-directory"
    >
      {/* Top Info & Search / Filter Toolbar */}
      <div className="p-4 sm:px-5 border-b border-slate-200 bg-white space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 text-slate-600">
            <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>
              Centralized patient directory across all hospitals. Book revisits, update workflow
              stages, view complete status &amp; clinical history, and log permanent notes.
            </span>
          </div>
          <div className="text-xs text-slate-500 tabular-nums shrink-0">
            Showing <strong className="text-slate-900 font-semibold">{filteredAndSorted.length}</strong>{' '}
            of <strong className="text-slate-900 font-semibold">{rows.length}</strong> records
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0 max-w-lg">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search patient ID, name, mobile, hospital, treatment, source, or doctor..."
              aria-label="Search global patient directory"
              data-testid="sales-global-directory-search"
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
            {/* Sort Selector */}
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Sort global patient directory"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as DirectorySortField);
                  setPage(1);
                }}
                className="h-10 bg-white border border-slate-300 rounded-lg px-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    Sort: {opt.label}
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
              onReset={handleClearAllFilters}
              activeCount={activeFilterCount}
              panelWidth={600}
              resetLabel="Clear All"
              title="Global Patient Directory Filters"
              subtitle="Filter records across all hospitals by hospital, treatment, status, date range, and visit type"
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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

                  {/* Treatment */}
                  <div className="space-y-1.5">
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <Stethoscope className="w-3.5 h-3.5 text-blue-600" />
                      <span>Treatment</span>
                    </label>
                    <SearchableSelect
                      ariaLabel="Filter by Treatment"
                      value={draftTreatment}
                      onChange={setDraftTreatment}
                      options={[
                        { value: 'All', label: 'All Treatments' },
                        ...treatmentOptions.map((tr) => ({
                          value: tr,
                          label: tr,
                        })),
                      ]}
                    />
                  </div>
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
                          onClick={() => {
                            setDraftDatePreset(opt.value);
                            if (opt.value !== 'custom') {
                              setDraftCustomStart('');
                              setDraftCustomEnd('');
                            }
                          }}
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
                          htmlFor="global-dir-start-date"
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          From Date
                        </label>
                        <input
                          id="global-dir-start-date"
                          type="date"
                          value={draftCustomStart}
                          onChange={(e) => setDraftCustomStart(e.target.value)}
                          className="w-full h-[36px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="global-dir-end-date"
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          To Date
                        </label>
                        <input
                          id="global-dir-end-date"
                          type="date"
                          value={draftCustomEnd}
                          onChange={(e) => setDraftCustomEnd(e.target.value)}
                          className="w-full h-[36px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 tabular-nums"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Visit Type */}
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

                {/* Status */}
                <div className="space-y-2 pt-3 border-t border-slate-200/80">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">Current Stage / Status</span>
                    <span className="text-[11px] text-slate-500">
                      {draftStatuses.length === 0
                        ? 'All statuses'
                        : `${draftStatuses.length} selected`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status Filter">
                    {DIRECTORY_STATUS_OPTIONS.map((st) => {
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
      </div>

      {fetchError && (
        <div className="px-5 py-3 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-3 text-xs text-rose-800">
          <span>{fetchError}</span>
          <button
            type="button"
            onClick={() => void loadGlobalDirectory()}
            className="font-semibold underline hover:text-rose-950 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Desktop Table View */}
      <div className="hidden md:block hms-table-wrap">
        <table
          className="hms-table w-full text-left border-collapse"
          data-testid="sales-global-directory-table"
        >
          <thead>
            <tr>
              <th className="py-3.5 pl-5 pr-3 whitespace-nowrap w-[112px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('patientId')}
                  className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 cursor-pointer"
                >
                  <span>Patient ID</span>
                  {renderSortIcon('patientId')}
                </button>
              </th>
              <th className="py-3.5 px-3.5 whitespace-nowrap min-w-[205px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('patientName')}
                  className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 cursor-pointer"
                >
                  <span>Patient Details</span>
                  {renderSortIcon('patientName')}
                </button>
              </th>
              <th className="py-3.5 px-3.5 whitespace-nowrap min-w-[175px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('hospitalName')}
                  className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 cursor-pointer"
                >
                  <span>Hospital Name</span>
                  {renderSortIcon('hospitalName')}
                </button>
              </th>
              <th className="py-3.5 px-3.5 whitespace-nowrap min-w-[175px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('treatment')}
                  className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 cursor-pointer"
                >
                  <span>Treatment</span>
                  {renderSortIcon('treatment')}
                </button>
              </th>
              <th className="py-3.5 px-3.5 whitespace-nowrap w-[135px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('appointmentDate')}
                  className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 cursor-pointer"
                >
                  <span>Appointment Date</span>
                  {renderSortIcon('appointmentDate')}
                </button>
              </th>
              <th className="py-3.5 px-3.5 whitespace-nowrap min-w-[165px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('source')}
                  className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 cursor-pointer"
                >
                  <span>Booking Source</span>
                  {renderSortIcon('source')}
                </button>
              </th>
              <th className="py-3.5 px-3.5 whitespace-nowrap w-[95px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('visitType')}
                  className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 cursor-pointer"
                >
                  <span>Visit Type</span>
                  {renderSortIcon('visitType')}
                </button>
              </th>
              <th className="py-3.5 px-3.5 whitespace-nowrap min-w-[155px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('currentStatus')}
                  className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-700 hover:text-blue-700 cursor-pointer"
                >
                  <span>Current Stage / Status</span>
                  {renderSortIcon('currentStatus')}
                </button>
              </th>
              <th className="py-3.5 pl-2.5 pr-5 text-right whitespace-nowrap w-[164px] font-display text-xs font-bold text-slate-700">
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[13px]">
            {isBusy ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={idx} className="animate-pulse">
                  <td colSpan={9} className="py-4 px-5">
                    <div className="h-4 bg-slate-100 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : paginated.items.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-14 px-4 text-center">
                  <Users className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-slate-700">No patient records found</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {hasActiveFilters
                      ? 'Adjust or clear your filters to view patients across all hospitals.'
                      : 'Patient records across all hospitals will appear here automatically.'}
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchTerm('');
                        handleClearAllFilters();
                      }}
                      className="mt-3.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Clear All Filters
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              paginated.items.map((row) => {
                const roleLabel = formatRoleBadge(row.bookedByRole);
                const demographicSummary = [
                  row.age != null ? `${row.age} yrs` : '',
                  row.gender,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <tr
                    key={row.id}
                    data-testid={`global-dir-row-${row.id}`}
                    className="hover:bg-blue-50/40 transition-colors duration-150 group"
                  >
                    {/* Patient ID */}
                    <td className="py-3.5 pl-5 pr-3 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                      {row.patientId}
                    </td>

                    {/* Patient Details */}
                    <td className="py-3.5 px-3.5 align-middle">
                      <button
                        type="button"
                        onClick={() => onViewHistory(buildRowPatient(row))}
                        className="flex items-center gap-2.5 text-left w-full cursor-pointer group/name"
                      >
                        <div
                          className={`w-8 h-8 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                            row.patientName
                          )}`}
                        >
                          {getPatientInitials(row.patientName)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-[13.5px] font-bold text-slate-900 group-hover/name:text-blue-700 truncate max-w-[175px]">
                            {row.patientName}
                          </div>
                          <div className="text-[11.5px] text-slate-500 tabular-nums truncate">
                            {row.patientMobile || '—'}
                            {demographicSummary ? ` · ${demographicSummary}` : ''}
                          </div>
                        </div>
                      </button>
                    </td>

                    {/* Hospital Name */}
                    <td className="py-3.5 px-3.5 align-middle">
                      <div
                        className="inline-flex items-center gap-1.5 text-slate-800 font-medium max-w-[185px]"
                        title={row.hospitalName}
                      >
                        <Building2 className="w-3.5 h-3.5 text-blue-600/80 shrink-0" />
                        <span className="truncate">{row.hospitalName}</span>
                      </div>
                    </td>

                    {/* Treatment */}
                    <td className="py-3.5 px-3.5 align-middle">
                      <div
                        className="font-semibold text-slate-900 max-w-[180px] truncate"
                        title={row.treatment || row.department || 'Not specified'}
                      >
                        {row.treatment || row.department || '—'}
                      </div>
                      {(row.doctorName || (row.department && row.department !== row.treatment)) && (
                        <div className="text-[11px] text-slate-500 max-w-[180px] truncate">
                          {[
                            row.doctorName,
                            row.department && row.department !== row.treatment ? row.department : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </td>

                    {/* Appointment Date */}
                    <td className="py-3.5 px-3.5 align-middle tabular-nums whitespace-nowrap">
                      <div className="font-medium text-slate-900">{row.appointmentDate || '—'}</div>
                      {row.appointmentTime && (
                        <div className="text-[11px] text-slate-500">{row.appointmentTime}</div>
                      )}
                    </td>

                    {/* Booking Source */}
                    <td className="py-3.5 px-3.5 align-middle">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium max-w-[165px] truncate">
                        {row.source}
                      </span>
                      <div
                        className="text-[11px] text-slate-500 mt-0.5 max-w-[175px] truncate"
                        title={`${row.bookedBy}${roleLabel ? ` (${roleLabel})` : ''}`}
                      >
                        By {row.bookedBy}
                        {roleLabel ? ` · ${roleLabel}` : ''}
                      </div>
                    </td>

                    {/* Visit Type */}
                    <td className="py-3.5 px-3.5 align-middle whitespace-nowrap">
                      <VisitTypeBadge visitType={row.visitType} />
                    </td>

                    {/* Current Stage / Status */}
                    <td className="py-3.5 px-3.5 align-middle whitespace-nowrap">
                      <StatusBadge status={row.currentStatus} />
                      {row.followUpDate && (
                        <div className="text-[11px] text-amber-700 tabular-nums mt-0.5">
                          Follow-up: {row.followUpDate}
                        </div>
                      )}
                    </td>

                    {/* Action Buttons */}
                    <td className="py-3.5 pl-2.5 pr-5 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <IconButtonWithTooltip
                          tooltip="Book Revisit"
                          icon={RotateCcw}
                          variant="blue"
                          testId={`global-dir-revisit-${row.id}`}
                          onClick={() => setRevisitPopupRow(row)}
                        />
                        <IconButtonWithTooltip
                          tooltip={
                            row.appointmentId
                              ? 'Update Stage'
                              : 'No active appointment to update stage'
                          }
                          icon={RefreshCw}
                          variant="teal"
                          disabled={!row.appointmentId}
                          testId={`global-dir-stage-${row.id}`}
                          onClick={() => {
                            const apt = buildRowAppointment(row);
                            if (apt) onUpdateStage(apt);
                          }}
                        />
                        <IconButtonWithTooltip
                          tooltip="View Patient History"
                          icon={History}
                          variant="indigo"
                          testId={`global-dir-history-${row.id}`}
                          onClick={() => onViewHistory(buildRowPatient(row))}
                        />
                        <IconButtonWithTooltip
                          tooltip="Add Note"
                          icon={StickyNote}
                          variant="amber"
                          testId={`global-dir-note-${row.id}`}
                          onClick={() =>
                            onAddNote(buildRowPatient(row), buildRowAppointment(row))
                          }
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
      <div className="md:hidden divide-y divide-slate-200">
        {isBusy ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Loading global patient directory...
          </div>
        ) : paginated.items.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">No patient records found</p>
            <p className="text-xs text-slate-500">
              {hasActiveFilters
                ? 'Adjust or clear your filters to see patients across all hospitals.'
                : 'Patient records across all hospitals will appear here automatically.'}
            </p>
          </div>
        ) : (
          paginated.items.map((row) => {
            const roleLabel = formatRoleBadge(row.bookedByRole);
            return (
              <div key={row.id} className="p-4 space-y-3 bg-white">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-teal-800">
                        {row.patientId}
                      </span>
                      <VisitTypeBadge visitType={row.visitType} />
                    </div>
                    <div className="font-display text-sm font-bold text-slate-900 mt-1 truncate">
                      {row.patientName}
                    </div>
                    <div className="inline-flex items-center gap-1 text-xs text-slate-600 tabular-nums">
                      <Phone className="w-3 h-3 text-slate-400" />
                      <span>{row.patientMobile || '—'}</span>
                    </div>
                  </div>
                  <StatusBadge status={row.currentStatus} />
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-100 text-xs">
                  <div>
                    <span className="text-[11px] text-slate-400 block">Hospital Name</span>
                    <span className="font-semibold text-slate-800">{row.hospitalName}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Treatment</span>
                    <span className="font-semibold text-slate-800">
                      {row.treatment || row.department || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Appointment Date</span>
                    <span className="font-medium text-slate-800 tabular-nums">
                      {row.appointmentDate || '—'}
                      {row.appointmentTime ? ` · ${row.appointmentTime}` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">Booking Source</span>
                    <span className="font-medium text-slate-800">{row.source}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[11px] text-slate-400 block">Booked By</span>
                    <span className="font-medium text-slate-700">
                      {row.bookedBy}
                      {roleLabel ? ` · ${roleLabel}` : ''}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setRevisitPopupRow(row)}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Book Revisit</span>
                  </button>
                  <button
                    type="button"
                    disabled={!row.appointmentId}
                    onClick={() => {
                      const apt = buildRowAppointment(row);
                      if (apt) onUpdateStage(apt);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span>Update Stage</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewHistory(buildRowPatient(row))}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span>Patient History</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAddNote(buildRowPatient(row), buildRowAppointment(row))
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
                  >
                    <StickyNote className="w-3.5 h-3.5 shrink-0" />
                    <span>Add Note</span>
                  </button>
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
          revisitPopupRow
            ? () => {
                const target = revisitPopupRow;
                setRevisitPopupRow(null);
                onRevisitArrived(buildMasterAdminRowFromDirectory(target));
              }
            : undefined
        }
        onSchedule={
          revisitPopupRow
            ? () => {
                const target = revisitPopupRow;
                setRevisitPopupRow(null);
                onRevisitSchedule(buildRowPatient(target), buildRowAppointment(target));
              }
            : undefined
        }
      />
    </div>
  );
};
