import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  History,
  MessageSquarePlus,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  X,
  StickyNote,
  ArrowRightLeft,
} from 'lucide-react';
import {
  FOLLOW_UP_TYPES,
  FOLLOW_UP_WORKFLOW_STATUSES,
  type Appointment,
  type FollowUpRecord,
  type FollowUpStaffOption,
  type FollowUpType,
  type FollowUpWorkflowStatus,
  type Hospital,
  type Patient,
  type PatientNote,
  type SalesStageFollowUpTab,
  type UserAccount,
  type UserRole,
} from '../types/hms';
import { apiFetch } from '../utils/api';
import {
  STAGE_TAB_TO_FOLLOW_UP_TYPE,
  filterFollowUpRecords,
  formatFollowUpTimeDisplay,
  formatPatientNoteDateTime,
  formatPatientNoteRoleLabel,
  getActualAppointmentStatus,
  getFollowUpScheduleBucket,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  organizeFollowUpsDashboard,
  resolveHospitalName,
  resolveSynchronizedFollowUpRecords,
  sortPatientNotesNewestFirst,
} from '../utils/hmsLogic';
import { SearchableSelect } from './SearchableSelect';
import { ActionMenu } from './ActionMenu';
import { StatusBadge } from './StatusBadge';

export type FollowUpDashboardTab =
  | 'actionable'
  | 'due_today'
  | 'overdue'
  | 'upcoming'
  | 'completed';

const EXAMPLE_FOLLOWUP_NOTES: ReadonlyArray<string> = [
  'Patient requested more time.',
  'Patient will visit tomorrow.',
  'Patient interested in the surgery package.',
  'Patient requested a callback.',
];

function getFollowUpTypeBadgeClass(type: FollowUpType): string {
  switch (type) {
    case 'Package Follow-up':
      return 'bg-violet-50 text-violet-800 border-violet-200';
    case 'Surgery Recommended Follow-up':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'General Follow-up':
    default:
      return 'bg-sky-50 text-sky-800 border-sky-200';
  }
}

function getFollowUpStatusBadgeClass(status: FollowUpWorkflowStatus): string {
  switch (status) {
    case 'Follow-up Done':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Rescheduled':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'Pending':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

function formatDateTimeDisplay(iso?: string): string {
  return formatPatientNoteDateTime(iso);
}

const LOCKED_STAGE_META: Record<
  SalesStageFollowUpTab,
  {
    title: string;
    subtitle: string;
  }
> = {
  'package-followup': {
    title: 'Package Follow-up',
    subtitle: 'Manage follow-ups for patients in the Package Proposal stage, synced with Front Desk.',
  },
  'surgery-recommended-followup': {
    title: 'Surgery Recommended Follow-up',
    subtitle: 'Manage follow-ups for patients in the Surgery Recommended stage, synced with Front Desk.',
  },
  followup: {
    title: 'Follow-up',
    subtitle: 'Manage general Follow-up stage patients, notes, reschedules, and stage transitions.',
  },
};

interface PendingFollowUpsTableProps {
  followUps?: FollowUpRecord[];
  followUpStaff?: FollowUpStaffOption[];
  appointments: Appointment[];
  allAppointments?: Appointment[];
  hospitals: Hospital[];
  patients?: Patient[];
  currentUser?: UserAccount | null;
  currentUserRole?: UserRole;
  scopedHospitalId?: string;
  lockedStageTab?: SalesStageFollowUpTab;
  loading?: boolean;
  tableTestId?: string;
  showHospitalColumn?: boolean;
  onViewDetails?: (apt: Appointment) => void;
  onViewPatientHistory?: (patient: Patient | null) => void;
  onAddPatientNote?: (rec: FollowUpRecord) => void;
  onUpdatePatientStage?: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const PendingFollowUpsTable: React.FC<PendingFollowUpsTableProps> = ({
  followUps = [],
  followUpStaff = [],
  appointments,
  hospitals,
  patients = [],
  currentUser = null,
  scopedHospitalId,
  lockedStageTab,
  loading = false,
  tableTestId = 'pending-followups-table',
  showHospitalColumn = false,
  onViewDetails,
  onViewPatientHistory,
  onAddPatientNote,
  onUpdatePatientStage,
  onSuccess,
  onNotify,
}) => {
  const lockedFollowUpType: FollowUpType | null = lockedStageTab
    ? STAGE_TAB_TO_FOLLOW_UP_TYPE[lockedStageTab]
    : null;
  const lockedMeta = lockedStageTab ? LOCKED_STAGE_META[lockedStageTab] : null;
  const isPackageFollowUp = lockedStageTab === 'package-followup';

  const [now, setNow] = useState<Date>(() => new Date());
  const [activeTab, setActiveTab] = useState<FollowUpDashboardTab>('actionable');
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<FollowUpType | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<FollowUpWorkflowStatus | 'All'>('All');
  const [hospitalFilter, setHospitalFilter] = useState<string>('All');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setActiveTab('actionable');
    setSearchTerm('');
    setStatusFilter('All');
    setTypeFilter('All');
  }, [lockedStageTab]);

  // Create Follow-Up Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [createPatientKey, setCreatePatientKey] = useState('');
  const [createAppointmentId, setCreateAppointmentId] = useState('');
  const [createType, setCreateType] = useState<FollowUpType>('General Follow-up');
  const [createDate, setCreateDate] = useState('');
  const [createTime, setCreateTime] = useState('');
  const [createStaffId, setCreateStaffId] = useState('');
  const [createNote, setCreateNote] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSubmitting, setCreateSubmitting] = useState(false);

  // Update Note Modal State
  const [noteTarget, setNoteTarget] = useState<FollowUpRecord | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteSubmitting, setNoteSubmitting] = useState(false);

  // Update Status Modal State
  const [statusTarget, setStatusTarget] = useState<FollowUpRecord | null>(null);
  const [statusDraft, setStatusDraft] = useState<FollowUpWorkflowStatus>('Pending');
  const [statusTypeDraft, setStatusTypeDraft] = useState<FollowUpType>('General Follow-up');
  const [statusRescheduleDate, setStatusRescheduleDate] = useState('');
  const [statusRescheduleTime, setStatusRescheduleTime] = useState('');
  const [statusNoteDraft, setStatusNoteDraft] = useState('');
  const [statusStaffId, setStatusStaffId] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  // Notes History Modal State
  const [historyTarget, setHistoryTarget] = useState<FollowUpRecord | null>(null);

  // Package Follow-up Update Modal State (Package Follow-up Section)
  const [packageUpdateTarget, setPackageUpdateTarget] = useState<FollowUpRecord | null>(null);
  const [packageUpdateStatus, setPackageUpdateStatus] = useState<string>('Package Proposal');
  const [packageUpdateNextDate, setPackageUpdateNextDate] = useState('');
  const [packageUpdateNote, setPackageUpdateNote] = useState('');
  const [packageUpdateError, setPackageUpdateError] = useState<string | null>(null);
  const [packageUpdateSubmitting, setPackageUpdateSubmitting] = useState(false);

  // Unified Supabase Patient Notes (shared between Sales & Front Desk) for Note / History modals
  const [unifiedNotes, setUnifiedNotes] = useState<PatientNote[]>([]);
  const [unifiedNotesLoading, setUnifiedNotesLoading] = useState(false);

  const activeNotesModalTarget = noteTarget || historyTarget || packageUpdateTarget;

  useEffect(() => {
    if (!activeNotesModalTarget) {
      setUnifiedNotes([]);
      setUnifiedNotesLoading(false);
      return;
    }

    let cancelled = false;
    const loadUnifiedNotes = async () => {
      setUnifiedNotesLoading(true);
      try {
        const params = new URLSearchParams();
        if (activeNotesModalTarget.patientId) params.set('patientId', activeNotesModalTarget.patientId);
        if (activeNotesModalTarget.patientRecordId) {
          params.set('patientRecordId', activeNotesModalTarget.patientRecordId);
        }
        if (activeNotesModalTarget.patientMobile) {
          params.set('patientMobile', activeNotesModalTarget.patientMobile);
        }
        if (activeNotesModalTarget.appointmentId) {
          params.set('appointmentId', activeNotesModalTarget.appointmentId);
        }
        const res = await apiFetch(`/api/patient-notes?${params.toString()}`, {
          cache: 'no-store',
        });
        const data = await res.json().catch(() => null);
        if (!cancelled && res.ok && Array.isArray(data?.notes)) {
          setUnifiedNotes(sortPatientNotesNewestFirst(data.notes));
        }
      } catch {
        // fallback to follow-up notesHistory below
      } finally {
        if (!cancelled) {
          setUnifiedNotesLoading(false);
        }
      }
    };

    void loadUnifiedNotes();
    return () => {
      cancelled = true;
    };
  }, [activeNotesModalTarget]);

  // Auto-refresh clock so future follow-ups appear automatically when their date arrives
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const todayDate = getLocalIsoDate(now);

  const scopedFollowUps = useMemo(() => {
    return resolveSynchronizedFollowUpRecords(followUps, appointments, {
      stageTab: lockedStageTab,
      scopedHospitalId,
      todayDate,
    });
  }, [followUps, appointments, lockedStageTab, scopedHospitalId, todayDate]);

  const buckets = useMemo(
    () => organizeFollowUpsDashboard(scopedFollowUps, todayDate),
    [scopedFollowUps, todayDate]
  );

  const activeBucketRecords = useMemo(() => {
    if (isPackageFollowUp) {
      return buckets.activeDueAndOverdue;
    }
    switch (activeTab) {
      case 'due_today':
        return buckets.dueToday;
      case 'overdue':
        return buckets.overdue;
      case 'upcoming':
        return buckets.upcoming;
      case 'completed':
        return buckets.completed;
      case 'actionable':
      default:
        return buckets.activeDueAndOverdue;
    }
  }, [isPackageFollowUp, activeTab, buckets]);

  const filteredRecords = useMemo(() => {
    return filterFollowUpRecords(activeBucketRecords, {
      searchTerm,
      followUpType: lockedFollowUpType ?? typeFilter,
      statusFilter: activeTab === 'completed' ? 'All' : statusFilter,
      hospitalId: scopedHospitalId ? 'All' : hospitalFilter,
      hospitals,
    });
  }, [
    activeBucketRecords,
    searchTerm,
    lockedFollowUpType,
    typeFilter,
    activeTab,
    statusFilter,
    scopedHospitalId,
    hospitalFilter,
    hospitals,
  ]);

  const selectablePatients = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{
      key: string;
      patientId: string;
      patientRecordId: string;
      name: string;
      mobile: string;
      hospitalId: string;
    }> = [];

    for (const p of patients) {
      if (scopedHospitalId && p.hospitalId && p.hospitalId !== scopedHospitalId) continue;
      const pid = String(p.patientId || p.id || '').trim();
      if (!pid || seen.has(pid)) continue;
      seen.add(pid);
      list.push({
        key: p.id || pid,
        patientId: pid,
        patientRecordId: p.id || '',
        name: p.name || 'Unnamed Patient',
        mobile: p.mobile || '',
        hospitalId: p.hospitalId || scopedHospitalId || '',
      });
    }

    for (const a of appointments) {
      if (scopedHospitalId && a.hospitalId !== scopedHospitalId) continue;
      const pid = String(a.patientId || a.id || '').trim();
      if (!pid || seen.has(pid)) continue;
      seen.add(pid);
      list.push({
        key: pid,
        patientId: pid,
        patientRecordId: '',
        name: a.patientName || 'Unnamed Patient',
        mobile: a.patientMobile || '',
        hospitalId: a.hospitalId || scopedHospitalId || '',
      });
    }

    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [patients, appointments, scopedHospitalId]);

  const selectedCreatePatient = useMemo(
    () => selectablePatients.find((p) => p.key === createPatientKey) || null,
    [selectablePatients, createPatientKey]
  );

  const matchingCreateAppointments = useMemo(() => {
    if (!selectedCreatePatient) return [];
    const digits = String(selectedCreatePatient.mobile || '').replace(/\D/g, '').slice(-10);
    return appointments.filter(
      (a) =>
        (selectedCreatePatient.patientId && a.patientId === selectedCreatePatient.patientId) ||
        (digits && String(a.patientMobile || '').replace(/\D/g, '').slice(-10) === digits)
    );
  }, [selectedCreatePatient, appointments]);

  const staffOptions = useMemo(() => {
    if (followUpStaff.length > 0) return followUpStaff;
    if (currentUser) {
      return [
        {
          id: currentUser.id,
          name: currentUser.name,
          role: currentUser.role,
          hospitalId: currentUser.hospitalId || null,
        },
      ];
    }
    return [];
  }, [followUpStaff, currentUser]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setNow(new Date());
    try {
      await onSuccess();
    } finally {
      setRefreshing(false);
    }
  };

  const openCreateModal = () => {
    setCreatePatientKey('');
    setCreateAppointmentId('');
    setCreateType(lockedFollowUpType ?? 'General Follow-up');
    setCreateDate('');
    setCreateTime('');
    setCreateStaffId(currentUser?.id || staffOptions[0]?.id || '');
    setCreateNote('');
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createSubmitting) return;
    if (!selectedCreatePatient) {
      setCreateError('Please select a patient record.');
      return;
    }
    if (!createDate.trim()) {
      setCreateError('Please select a Follow-up Date.');
      return;
    }

    setCreateSubmitting(true);
    setCreateError(null);
    try {
      const staff = staffOptions.find((s) => s.id === createStaffId);
      const res = await apiFetch('/api/follow-ups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: selectedCreatePatient.patientId,
          patientRecordId: selectedCreatePatient.patientRecordId,
          patientName: selectedCreatePatient.name,
          patientMobile: selectedCreatePatient.mobile,
          hospitalId: selectedCreatePatient.hospitalId || scopedHospitalId || '',
          appointmentId: createAppointmentId || undefined,
          followUpType: createType,
          scheduledDate: createDate.trim(),
          scheduledTime: createTime.trim(),
          assignedStaffId: createStaffId || currentUser?.id || '',
          assignedStaffName: staff?.name || currentUser?.name || '',
          note: createNote.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not create follow-up.');
      }

      const targetDate = createDate.trim();
      const targetName = selectedCreatePatient.name;
      setCreateOpen(false);
      await onSuccess();
      setNow(new Date());

      if (targetDate > todayDate) {
        onNotify(
          'info',
          'Upcoming Follow-Up Scheduled',
          `Saved ${createType} for ${targetName} on ${targetDate}. It will appear in Due Follow-ups automatically on ${targetDate}.`
        );
      } else {
        onNotify(
          'success',
          'Follow-Up Created',
          `${createType} scheduled for ${targetName} (${targetDate}).`
        );
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create follow-up.');
    } finally {
      setCreateSubmitting(false);
    }
  };

  const openNoteModal = (rec: FollowUpRecord) => {
    setNoteTarget(rec);
    setNoteDraft('');
    setNoteError(null);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTarget || noteSubmitting) return;
    if (!noteDraft.trim()) {
      setNoteError('Please enter a follow-up note.');
      return;
    }

    setNoteSubmitting(true);
    setNoteError(null);
    try {
      const res = await apiFetch(`/api/follow-ups/${encodeURIComponent(noteTarget.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'note',
          note: noteDraft.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not update note.');
      }

      const patName = noteTarget.patientName;
      setNoteTarget(null);
      await onSuccess();
      setNow(new Date());
      onNotify(
        'success',
        'Note Added to History',
        `Saved updated follow-up note for ${patName} while preserving all previous notes.`
      );
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Unable to save note.');
    } finally {
      setNoteSubmitting(false);
    }
  };

  const openStatusModal = (rec: FollowUpRecord) => {
    setStatusTarget(rec);
    setStatusDraft(rec.status === 'Follow-up Done' ? 'Pending' : rec.status);
    setStatusTypeDraft(rec.followUpType);
    setStatusRescheduleDate(rec.scheduledDate || '');
    setStatusRescheduleTime(rec.scheduledTime || '');
    setStatusNoteDraft('');
    setStatusStaffId(rec.assignedStaffId || currentUser?.id || '');
    setStatusError(null);
  };

  const handleSaveStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTarget || statusSubmitting) return;

    if (statusDraft === 'Rescheduled') {
      if (!statusRescheduleDate.trim()) {
        setStatusError('Please select a new Follow-up Date when rescheduling.');
        return;
      }
      if (!statusNoteDraft.trim()) {
        setStatusError('Please enter an updated note explaining the reschedule.');
        return;
      }
    }

    setStatusSubmitting(true);
    setStatusError(null);
    try {
      const staff = staffOptions.find((s) => s.id === statusStaffId);
      const res = await apiFetch(`/api/follow-ups/${encodeURIComponent(statusTarget.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: statusDraft,
          followUpType: statusTypeDraft,
          scheduledDate:
            statusDraft === 'Rescheduled' ? statusRescheduleDate.trim() : statusTarget.scheduledDate,
          scheduledTime:
            statusDraft === 'Rescheduled' ? statusRescheduleTime.trim() : statusTarget.scheduledTime,
          note: statusNoteDraft.trim(),
          assignedStaffId: statusStaffId,
          assignedStaffName: staff?.name || statusTarget.assignedStaffName || '',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not update follow-up status.');
      }

      const patName = statusTarget.patientName;
      const savedStatus = statusDraft;
      const savedDate = statusRescheduleDate.trim();
      setStatusTarget(null);
      await onSuccess();
      setNow(new Date());

      if (savedStatus === 'Follow-up Done') {
        onNotify(
          'success',
          'Follow-up Done',
          `${patName} follow-up completed and moved to Follow-up History.`
        );
      } else if (savedStatus === 'Rescheduled') {
        onNotify(
          'info',
          'Follow-up Rescheduled',
          savedDate > todayDate
            ? `${patName} rescheduled for ${savedDate}. It will reappear in Pending Follow-ups on ${savedDate}.`
            : `${patName} follow-up rescheduled to ${savedDate}.`
        );
      } else {
        onNotify('success', 'Status Updated', `${patName} updated to ${savedStatus}.`);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setStatusSubmitting(false);
    }
  };

  const openPackageUpdateModal = (rec: FollowUpRecord) => {
    const linkedApt =
      (rec.appointmentId && appointments.find((a) => a.id === rec.appointmentId)) ||
      appointments.find(
        (a) =>
          (rec.patientId && a.patientId === rec.patientId) ||
          (rec.patientMobile &&
            String(a.patientMobile || '').replace(/\D/g, '').slice(-10) ===
              String(rec.patientMobile || '').replace(/\D/g, '').slice(-10))
      ) ||
      null;
    const currentStatus = linkedApt
      ? getActualAppointmentStatus(linkedApt)
      : rec.status !== 'Pending'
        ? rec.status
        : 'Package Proposal';

    setPackageUpdateTarget(rec);
    setPackageUpdateStatus(currentStatus);
    setPackageUpdateNextDate(rec.scheduledDate && rec.scheduledDate > todayDate ? rec.scheduledDate : '');
    setPackageUpdateNote('');
    setPackageUpdateError(null);
  };

  const handleSavePackageUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packageUpdateTarget || packageUpdateSubmitting) return;

    const cleanStatus = packageUpdateStatus.trim();
    const cleanNote = packageUpdateNote.trim();
    const cleanNextDate = packageUpdateNextDate.trim();

    if (!cleanStatus) {
      setPackageUpdateError('Please select a Status.');
      return;
    }
    if (!cleanNote) {
      setPackageUpdateError('Follow-up Note is required.');
      return;
    }
    if (cleanNextDate && !/^\d{4}-\d{2}-\d{2}$/.test(cleanNextDate)) {
      setPackageUpdateError('Please enter a valid Next Follow-up Date (YYYY-MM-DD).');
      return;
    }

    setPackageUpdateSubmitting(true);
    setPackageUpdateError(null);

    try {
      const res = await apiFetch(`/api/sales/package-followup/${encodeURIComponent(packageUpdateTarget.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appointmentId: packageUpdateTarget.appointmentId,
          status: cleanStatus,
          nextFollowUpDate: cleanNextDate,
          note: cleanNote,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not update package follow-up.');
      }

      const patName = packageUpdateTarget.patientName;
      setPackageUpdateTarget(null);
      await onSuccess();
      setNow(new Date());

      if (cleanStatus === 'Follow-up Done') {
        onNotify('success', 'Follow-up Completed', `${patName} marked as Follow-up Done and removed from active Package Follow-up.`);
      } else if (cleanNextDate && cleanNextDate > todayDate) {
        onNotify('info', 'Package Follow-up Scheduled', `${patName} follow-up scheduled for ${cleanNextDate}. Will automatically reappear on ${cleanNextDate}.`);
      } else if (cleanStatus !== 'Package Proposal') {
        onNotify('success', 'Status Updated', `${patName} status updated to ${cleanStatus}.`);
      } else {
        onNotify('success', 'Follow-up Updated', `Package follow-up note saved for ${patName}.`);
      }
    } catch (err) {
      setPackageUpdateError(err instanceof Error ? err.message : 'Unable to update package follow-up.');
    } finally {
      setPackageUpdateSubmitting(false);
    }
  };

  const handleOpenPatientProfile = (rec: FollowUpRecord) => {
    const matchedPatient =
      patients.find(
        (p) =>
          (rec.patientId && (p.patientId === rec.patientId || p.id === rec.patientId)) ||
          (rec.patientRecordId && p.id === rec.patientRecordId) ||
          (rec.patientMobile &&
            String(p.mobile || '').replace(/\D/g, '').slice(-10) ===
              String(rec.patientMobile || '').replace(/\D/g, '').slice(-10))
      ) || null;

    if (onViewPatientHistory && matchedPatient) {
      onViewPatientHistory(matchedPatient);
      return;
    }

    const matchedApt =
      (rec.appointmentId && appointments.find((a) => a.id === rec.appointmentId)) ||
      appointments.find((a) => a.patientId === rec.patientId);
    if (onViewDetails && matchedApt) {
      onViewDetails(matchedApt);
      return;
    }

    if (onViewPatientHistory) {
      onViewPatientHistory({
        id: rec.patientRecordId || rec.patientId,
        patientId: rec.patientId,
        name: rec.patientName,
        mobile: rec.patientMobile,
        age: null,
        gender: '',
        address: '',
        bloodGroup: '',
        medicalHistory: '',
        hospitalId: rec.hospitalId,
      });
    }
  };

  const summaryTabs: Array<{
    key: FollowUpDashboardTab;
    label: string;
    subtitle: string;
    count: number;
    accentClass: string;
    activeClass: string;
  }> = [
    {
      key: 'actionable',
      label: 'All Pending (Due & Overdue)',
      subtitle: 'Action needed now',
      count: buckets.counts.actionableTotal,
      accentClass: 'text-slate-900',
      activeClass: 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15',
    },
    {
      key: 'due_today',
      label: 'Due Today',
      subtitle: `Scheduled ${todayDate}`,
      count: buckets.counts.dueToday,
      accentClass: 'text-blue-700',
      activeClass: 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15',
    },
    {
      key: 'overdue',
      label: 'Overdue',
      subtitle: 'Past scheduled date',
      count: buckets.counts.overdue,
      accentClass: 'text-rose-700',
      activeClass: 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/15',
    },
    {
      key: 'upcoming',
      label: 'Upcoming',
      subtitle: 'Appears on due date',
      count: buckets.counts.upcoming,
      accentClass: 'text-indigo-700',
      activeClass: 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/15',
    },
    {
      key: 'completed',
      label: 'Follow-up Done',
      subtitle: 'Completed history',
      count: buckets.counts.completed,
      accentClass: 'text-emerald-700',
      activeClass: 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-600/15',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Main Dashboard Card */}
      <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        {/* Toolbar Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200/80 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="font-display text-[15px] font-bold text-slate-900">
                  {lockedMeta
                    ? `${lockedMeta.title} · ${summaryTabs.find((t) => t.key === activeTab)?.label || 'Due & Overdue'}`
                    : summaryTabs.find((t) => t.key === activeTab)?.label || 'Pending Follow-Ups'}
                </h2>
                <span
                  data-testid="pending-followups-count"
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 tabular-nums"
                >
                  {filteredRecords.length}
                </span>
                {activeTab !== 'actionable' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('actionable')}
                    className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
                  >
                    Back to Pending Follow-ups
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeTab === 'upcoming'
                  ? 'Future scheduled follow-ups stay here and move into Due Follow-ups automatically on their scheduled date.'
                  : activeTab === 'completed'
                    ? 'Completed follow-ups remain archived here and inside each patient profile with full note history.'
                    : lockedMeta
                      ? lockedMeta.subtitle
                      : 'Track Due Today and Overdue patient follow-ups across Package, Surgery Recommended, and General stages.'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="create-followup-btn"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Create Follow-up</span>
              </button>

              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={refreshing || loading}
                aria-label="Refresh follow-ups"
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </div>

          {/* Filters Row */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px] sm:max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search patient, mobile, note, staff..."
                aria-label="Search follow-ups"
                className="w-full h-9 pl-9 pr-8 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:border-slate-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {!lockedFollowUpType && (
              <select
                aria-label="Filter by Follow-up Type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as FollowUpType | 'All')}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="All">All Follow-up Types</option>
                {FOLLOW_UP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}

            {activeTab !== 'completed' && (
              <select
                aria-label="Filter by Follow-up Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as FollowUpWorkflowStatus | 'All')}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="All">All Active Statuses</option>
                <option value="Pending">Pending</option>
                <option value="Rescheduled">Rescheduled</option>
              </select>
            )}

            {!scopedHospitalId && hospitals.length > 1 && (
              <select
                aria-label="Filter by Hospital"
                value={hospitalFilter}
                onChange={(e) => setHospitalFilter(e.target.value)}
                className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 max-w-[210px]"
              >
                <option value="All">All Hospitals</option>
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="hms-table-wrap">
          <table data-testid={tableTestId} className="hms-table w-full text-left border-collapse">
            <thead>
              <tr>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[195px]">Patient Name</th>
                <th className="py-3.5 px-4 whitespace-nowrap w-[150px]">Patient Mobile Number</th>
                {showHospitalColumn && (
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[160px]">Hospital</th>
                )}
                {!isPackageFollowUp && (
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[195px]">Follow-up Type</th>
                )}
                <th className="py-3.5 px-4 whitespace-nowrap w-[155px]">
                  Scheduled Follow-up Date
                </th>
                {!isPackageFollowUp && (
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[235px]">
                    Latest Follow-up Note
                  </th>
                )}
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[140px]">Current Status</th>
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[140px]">Assigned Staff</th>
                <th className={`py-3.5 px-4 text-right whitespace-nowrap ${isPackageFollowUp ? 'w-[120px]' : 'w-[235px]'}`}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading && filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={isPackageFollowUp ? (showHospitalColumn ? 7 : 6) : (showHospitalColumn ? 9 : 8)} className="py-12 text-center text-xs text-slate-500">
                    Loading follow-up records...
                  </td>
                </tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={isPackageFollowUp ? (showHospitalColumn ? 7 : 6) : (showHospitalColumn ? 9 : 8)} className="py-12 text-center text-xs text-slate-500">
                    <div className="flex flex-col items-center gap-2">
                      <span>
                        {searchTerm.trim() || typeFilter !== 'All' || statusFilter !== 'All'
                          ? 'No follow-ups match your current filters.'
                          : activeTab === 'upcoming'
                            ? 'No future follow-ups scheduled.'
                            : activeTab === 'completed'
                              ? 'No completed follow-ups recorded yet.'
                              : activeTab === 'overdue'
                                ? 'No overdue follow-ups.'
                                : activeTab === 'due_today'
                                  ? 'No follow-ups due today.'
                                  : 'No due or overdue follow-ups right now.'}
                      </span>
                      {!isPackageFollowUp &&
                        activeTab === 'actionable' &&
                        !searchTerm.trim() &&
                        statusFilter === 'All' &&
                        buckets.counts.upcoming > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('upcoming')}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 cursor-pointer"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            <span>
                              View {buckets.counts.upcoming} Upcoming Follow-up
                              {buckets.counts.upcoming === 1 ? '' : 's'}
                            </span>
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const bucket = getFollowUpScheduleBucket(rec, todayDate);
                  const hospName = rec.hospitalId
                    ? resolveHospitalName(rec.hospitalId, hospitals)
                    : '';
                  const telDigits = String(rec.patientMobile || '').replace(/[^\d+]/g, '');
                  const noteCount = Array.isArray(rec.notesHistory) ? rec.notesHistory.length : 0;
                  const linkedApt =
                    (rec.appointmentId && appointments.find((a) => a.id === rec.appointmentId)) ||
                    appointments.find(
                      (a) =>
                        (rec.patientId && a.patientId === rec.patientId) ||
                        (rec.patientMobile &&
                          String(a.patientMobile || '').replace(/\D/g, '').slice(-10) ===
                            String(rec.patientMobile || '').replace(/\D/g, '').slice(-10))
                    ) ||
                    null;
                  const linkedStage = linkedApt ? getActualAppointmentStatus(linkedApt) : '';

                  return (
                    <tr
                      key={rec.id}
                      data-testid={`followup-row-${rec.id}`}
                      className="hover:bg-blue-50/35 transition-colors duration-150"
                    >
                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-8 h-8 rounded-full font-display text-[11px] font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                              rec.patientName
                            )}`}
                          >
                            {getPatientInitials(rec.patientName)}
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => handleOpenPatientProfile(rec)}
                              className="font-display text-[13.5px] font-bold text-slate-900 hover:text-blue-700 text-left truncate max-w-[170px] block cursor-pointer"
                            >
                              {rec.patientName || 'Unknown Patient'}
                            </button>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 truncate max-w-[180px]">
                              <span className="font-mono tabular-nums">{rec.patientId}</span>
                              {hospName && hospName !== 'Unknown Hospital' && (
                                <span className="truncate">· {hospName}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-800 font-medium tabular-nums">
                            {rec.patientMobile || '—'}
                          </span>
                          {telDigits && (
                            <a
                              href={`tel:${telDigits}`}
                              aria-label={`Call ${rec.patientName}`}
                              title={`Call ${rec.patientMobile}`}
                              className="p-1 rounded-md text-blue-600 hover:bg-blue-50 transition-colors"
                            >
                              <PhoneCall className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </td>

                      {showHospitalColumn && (
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <span className="text-xs font-semibold text-slate-800">
                            {hospName || '—'}
                          </span>
                        </td>
                      )}

                      {!isPackageFollowUp && (
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11.5px] font-semibold border ${getFollowUpTypeBadgeClass(
                                rec.followUpType
                              )}`}
                            >
                              {rec.followUpType}
                            </span>
                            {linkedStage && (
                              <div className="flex items-center gap-1">
                                <span className="text-[10.5px] font-medium text-slate-400">Stage:</span>
                                <StatusBadge status={linkedStage} />
                              </div>
                            )}
                          </div>
                        </td>
                      )}

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {rec.scheduledDate || '—'}
                        </div>
                        {rec.scheduledTime && (
                          <div className="text-[11px] text-slate-500">
                            {formatFollowUpTimeDisplay(rec.scheduledTime)}
                          </div>
                        )}
                        <div
                          className={`text-[11px] font-semibold mt-0.5 ${
                            bucket === 'overdue'
                              ? 'text-rose-700'
                              : bucket === 'due_today'
                                ? 'text-blue-700'
                                : bucket === 'upcoming'
                                  ? 'text-indigo-700'
                                  : 'text-emerald-700'
                          }`}
                        >
                          {bucket === 'overdue'
                            ? 'Overdue'
                            : bucket === 'due_today'
                              ? 'Due Today'
                              : bucket === 'upcoming'
                                ? 'Upcoming'
                                : rec.completedDate
                                  ? `Done ${rec.completedDate}`
                                  : 'Completed'}
                        </div>
                      </td>

                      {!isPackageFollowUp && (
                        <td className="py-3.5 px-4 align-middle text-slate-700">
                          <div className="max-w-[260px] space-y-1">
                            <p
                              className="line-clamp-2 text-xs leading-relaxed text-slate-700"
                              title={rec.latestNote || 'No note added yet'}
                            >
                              {rec.latestNote || (
                                <span className="text-slate-400 italic">No notes added yet</span>
                              )}
                            </p>
                            <button
                              type="button"
                              onClick={() => setHistoryTarget(rec)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-800 cursor-pointer"
                            >
                              <History className="w-3 h-3" />
                              <span>{noteCount > 0 ? `History (${noteCount})` : 'View Notes'}</span>
                            </button>
                          </div>
                        </td>
                      )}

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        {isPackageFollowUp ? (
                          <StatusBadge status={linkedStage || (rec.status !== 'Pending' ? rec.status : 'Package Proposal')} />
                        ) : (
                          <>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11.5px] font-semibold border ${getFollowUpStatusBadgeClass(
                                rec.status
                              )}`}
                            >
                              {rec.status}
                            </span>
                            {rec.status === 'Follow-up Done' && (rec.completedDate || rec.completedBy) && (
                              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                                {rec.completedDate}
                                {rec.completedTime ? ` · ${formatFollowUpTimeDisplay(rec.completedTime)}` : ''}
                                {rec.completedBy ? ` · ${rec.completedBy}` : ''}
                              </div>
                            )}
                          </>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                          <UserCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{rec.assignedStaffName || 'Unassigned'}</span>
                        </span>
                      </td>

                      <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                        {isPackageFollowUp ? (
                          <button
                            type="button"
                            onClick={() => openPackageUpdateModal(rec)}
                            data-testid={`package-followup-update-btn-${rec.id}`}
                            className="inline-flex items-center justify-center gap-1.5 h-8 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer shadow-xs"
                          >
                            Update
                          </button>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openNoteModal(rec)}
                              data-testid={`update-note-btn-${rec.id}`}
                              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:text-blue-700 rounded-lg transition-colors cursor-pointer"
                            >
                              <MessageSquarePlus className="w-3.5 h-3.5 text-blue-600" />
                              <span>Update Note</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openStatusModal(rec)}
                              data-testid={`update-status-btn-${rec.id}`}
                              className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Update Status</span>
                            </button>

                            {onUpdatePatientStage && linkedApt && (
                              <button
                                type="button"
                                onClick={() => onUpdatePatientStage(linkedApt)}
                                data-testid={`update-stage-btn-${rec.id}`}
                                className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer shadow-xs"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                                <span>Update Stage</span>
                              </button>
                            )}

                            <ActionMenu
                              ariaLabel={`More actions for ${rec.patientName}`}
                              items={[
                                ...(onUpdatePatientStage && linkedApt
                                  ? [
                                      {
                                        label: 'Update Stage',
                                        icon: ArrowRightLeft,
                                        onClick: () => onUpdatePatientStage(linkedApt),
                                      },
                                    ]
                                  : []),
                                ...(onAddPatientNote
                                  ? [
                                      {
                                        label: 'Add Note',
                                        icon: StickyNote,
                                        onClick: () => onAddPatientNote(rec),
                                      },
                                    ]
                                  : []),
                                {
                                  label: 'Update Note',
                                  icon: MessageSquarePlus,
                                  onClick: () => openNoteModal(rec),
                                },
                                {
                                  label: 'Update Status',
                                  icon: CheckCircle2,
                                  onClick: () => openStatusModal(rec),
                                },
                              ]}
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Follow-Up Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-followup-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
              <div>
                <h2
                  id="create-followup-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Create Patient Follow-up
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Link a follow-up category and scheduled date to an existing patient record.
                </p>
              </div>
              <button
                type="button"
                disabled={createSubmitting}
                onClick={() => setCreateOpen(false)}
                aria-label="Close create follow-up modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex-1 min-h-0 flex flex-col" noValidate>
              <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
                {createError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{createError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Patient Record <span className="text-rose-600">*</span>
                  </label>
                  <SearchableSelect
                    ariaLabel="Select patient for follow-up"
                    placeholder="Search patient by name, mobile, or ID..."
                    value={createPatientKey}
                    onChange={(val) => {
                      setCreatePatientKey(val);
                      setCreateAppointmentId('');
                      setCreateError(null);
                    }}
                    options={selectablePatients.map((p) => ({
                      value: p.key,
                      label: `${p.name} · ${p.mobile || 'No mobile'} (${p.patientId})`,
                    }))}
                  />
                </div>

                {matchingCreateAppointments.length > 0 && (
                  <div>
                    <label
                      htmlFor="create-fu-apt"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Linked Visit / Appointment (Optional)
                    </label>
                    <select
                      id="create-fu-apt"
                      value={createAppointmentId}
                      onChange={(e) => setCreateAppointmentId(e.target.value)}
                      className="w-full h-10 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    >
                      <option value="">Standalone patient follow-up</option>
                      {matchingCreateAppointments.map((apt) => (
                        <option key={apt.id} value={apt.id}>
                          {apt.appointmentDate} · {apt.department} ({apt.status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Follow-up Type <span className="text-rose-600">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(lockedFollowUpType ? [lockedFollowUpType] : FOLLOW_UP_TYPES).map((t) => {
                      const active = createType === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setCreateType(t)}
                          className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50 text-blue-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {t}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="create-fu-date"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Follow-up Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="create-fu-date"
                      type="date"
                      required
                      value={createDate}
                      onChange={(e) => {
                        setCreateDate(e.target.value);
                        setCreateError(null);
                      }}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="create-fu-time"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Preferred Time (Optional)
                    </label>
                    <input
                      id="create-fu-time"
                      type="time"
                      value={createTime}
                      onChange={(e) => setCreateTime(e.target.value)}
                      className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="create-fu-staff"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Assigned Staff
                  </label>
                  <select
                    id="create-fu-staff"
                    value={createStaffId}
                    onChange={(e) => setCreateStaffId(e.target.value)}
                    className="w-full h-10 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {staffOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.role.replace('_', ' ')})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="create-fu-note"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Follow-up Notes
                  </label>
                  <textarea
                    id="create-fu-note"
                    rows={3}
                    value={createNote}
                    onChange={(e) => setCreateNote(e.target.value)}
                    placeholder="Add initial follow-up notes..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {EXAMPLE_FOLLOWUP_NOTES.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => setCreateNote(sample)}
                        className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded-md border border-slate-200 transition-colors cursor-pointer"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
                <button
                  type="button"
                  disabled={createSubmitting}
                  onClick={() => setCreateOpen(false)}
                  className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  data-testid="submit-create-followup"
                  className="h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {createSubmitting ? 'Saving...' : 'Save Follow-up'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Note Modal (preserves previous notes in history) */}
      {noteTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-note-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
              <div className="min-w-0">
                <h2
                  id="update-note-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Update Follow-up Note
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {noteTarget.patientName} · {noteTarget.patientMobile} · {noteTarget.followUpType}
                </p>
              </div>
              <button
                type="button"
                disabled={noteSubmitting}
                onClick={() => setNoteTarget(null)}
                aria-label="Close update note modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNote} className="flex-1 min-h-0 flex flex-col" noValidate>
              <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
                {noteError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{noteError}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="update-note-textarea"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Add New Follow-up Note <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="update-note-textarea"
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => {
                      setNoteDraft(e.target.value);
                      setNoteError(null);
                    }}
                    placeholder="Enter updated conversation or callback note (previous notes remain preserved in history)..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {EXAMPLE_FOLLOWUP_NOTES.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setNoteDraft(sample);
                          setNoteError(null);
                        }}
                        className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded-md border border-slate-200 transition-colors cursor-pointer"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>

                {(unifiedNotesLoading ||
                  unifiedNotes.length > 0 ||
                  (Array.isArray(noteTarget.notesHistory) && noteTarget.notesHistory.length > 0)) && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <History className="w-3.5 h-3.5 text-slate-400" />
                      <span>
                        Previous Notes History (
                        {unifiedNotes.length > 0
                          ? unifiedNotes.length
                          : Array.isArray(noteTarget.notesHistory)
                            ? noteTarget.notesHistory.length
                            : 0}
                        )
                      </span>
                    </div>
                    {unifiedNotesLoading && unifiedNotes.length === 0 ? (
                      <p className="text-xs text-slate-500 py-2">Loading shared notes...</p>
                    ) : unifiedNotes.length > 0 ? (
                      <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                        {unifiedNotes.map((item) => (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs space-y-1"
                          >
                            <p className="text-slate-800 font-medium whitespace-pre-wrap break-words">
                              {item.note}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                              <span>
                                {item.createdByName || 'Staff'}
                                {item.createdByRole
                                  ? ` · ${formatPatientNoteRoleLabel(item.createdByRole)}`
                                  : ''}
                              </span>
                              <span>{formatDateTimeDisplay(item.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                        {[...noteTarget.notesHistory].reverse().map((item) => (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs space-y-1"
                          >
                            <p className="text-slate-800 font-medium whitespace-pre-wrap break-words">
                              {item.note}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                              <span>
                                {item.createdBy}
                                {item.status ? ` · ${item.status}` : ''}
                              </span>
                              <span>{formatDateTimeDisplay(item.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
                <button
                  type="button"
                  disabled={noteSubmitting}
                  onClick={() => setNoteTarget(null)}
                  className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={noteSubmitting}
                  data-testid="submit-update-note"
                  className="h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60 cursor-pointer"
                >
                  {noteSubmitting ? 'Saving...' : 'Save Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Status Modal (Pending / Follow-up Done / Rescheduled) */}
      {statusTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="update-status-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
              <div className="min-w-0">
                <h2
                  id="update-status-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Update Follow-up Status
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {statusTarget.patientName} · {statusTarget.patientMobile} · Scheduled{' '}
                  {statusTarget.scheduledDate}
                </p>
              </div>
              <button
                type="button"
                disabled={statusSubmitting}
                onClick={() => setStatusTarget(null)}
                aria-label="Close update status modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStatus} className="flex-1 min-h-0 flex flex-col" noValidate>
              <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
                {statusError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{statusError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Select Follow-up Status <span className="text-rose-600">*</span>
                  </label>
                  <div className="grid grid-cols-1 gap-2">
                    {FOLLOW_UP_WORKFLOW_STATUSES.map((st) => {
                      const active = statusDraft === st;
                      const description =
                        st === 'Pending'
                          ? 'Follow-up is still waiting for action.'
                          : st === 'Follow-up Done'
                            ? 'Completed — moves out of Pending Follow-ups and stores completion date, time, and staff history.'
                            : 'Select a new follow-up date and add an updated note.';
                      return (
                        <button
                          key={st}
                          type="button"
                          data-testid={`status-option-${st}`}
                          onClick={() => {
                            setStatusDraft(st);
                            setStatusError(null);
                          }}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900">{st}</span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getFollowUpStatusBadgeClass(
                                st
                              )}`}
                            >
                              {st}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-1">{description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {statusDraft === 'Rescheduled' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3.5 rounded-xl bg-blue-50/50 border border-blue-200/80">
                    <div>
                      <label
                        htmlFor="status-reschedule-date"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        New Follow-up Date <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="status-reschedule-date"
                        type="date"
                        required
                        value={statusRescheduleDate}
                        onChange={(e) => {
                          setStatusRescheduleDate(e.target.value);
                          setStatusError(null);
                        }}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="status-reschedule-time"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Preferred Time (Optional)
                      </label>
                      <input
                        id="status-reschedule-time"
                        type="time"
                        value={statusRescheduleTime}
                        onChange={(e) => setStatusRescheduleTime(e.target.value)}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                      />
                    </div>
                  </div>
                )}

                {statusDraft === 'Follow-up Done' && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950 space-y-1">
                    <div className="font-semibold">Completion Recording</div>
                    <p className="text-emerald-900">
                      This record will be removed from Pending Follow-Ups while keeping complete
                      history in the patient profile (Completed Date: {todayDate}, Staff:{' '}
                      {currentUser?.name || 'Staff'}).
                    </p>
                  </div>
                )}

                <div className={`grid grid-cols-1 ${lockedFollowUpType ? '' : 'sm:grid-cols-2'} gap-3.5`}>
                  {!lockedFollowUpType && (
                    <div>
                      <label
                        htmlFor="status-followup-type"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Follow-up Type
                      </label>
                      <select
                        id="status-followup-type"
                        value={statusTypeDraft}
                        onChange={(e) => setStatusTypeDraft(e.target.value as FollowUpType)}
                        className="w-full h-10 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      >
                        {FOLLOW_UP_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="status-assigned-staff"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Assigned Staff
                    </label>
                    <select
                      id="status-assigned-staff"
                      value={statusStaffId}
                      onChange={(e) => setStatusStaffId(e.target.value)}
                      className="w-full h-10 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    >
                      {staffOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.role.replace('_', ' ')})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="status-update-note"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    {statusDraft === 'Rescheduled' ? (
                      <>
                        Updated Follow-up Note <span className="text-rose-600">*</span>
                      </>
                    ) : statusDraft === 'Follow-up Done' ? (
                      'Completion Note (Optional)'
                    ) : (
                      'Updated Note (Optional)'
                    )}
                  </label>
                  <textarea
                    id="status-update-note"
                    rows={3}
                    value={statusNoteDraft}
                    onChange={(e) => {
                      setStatusNoteDraft(e.target.value);
                      setStatusError(null);
                    }}
                    placeholder={
                      statusDraft === 'Rescheduled'
                        ? 'Reason for rescheduling or patient callback request...'
                        : 'Add follow-up outcome or note (appended to history)...'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {EXAMPLE_FOLLOWUP_NOTES.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setStatusNoteDraft(sample);
                          setStatusError(null);
                        }}
                        className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded-md border border-slate-200 transition-colors cursor-pointer"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
                <button
                  type="button"
                  disabled={statusSubmitting}
                  onClick={() => setStatusTarget(null)}
                  className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={statusSubmitting}
                  data-testid="submit-update-status"
                  className={`h-9 px-4 text-xs font-semibold text-white rounded-lg disabled:opacity-60 cursor-pointer ${
                    statusDraft === 'Follow-up Done'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-blue-600 hover:bg-blue-700'
                  }`}
                >
                  {statusSubmitting
                    ? 'Saving...'
                    : statusDraft === 'Follow-up Done'
                      ? 'Mark Follow-up Done'
                      : statusDraft === 'Rescheduled'
                        ? 'Save Reschedule'
                        : 'Save Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Notes & Follow-Up History Timeline Modal */}
      {historyTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="followup-history-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
              <div className="min-w-0">
                <h2
                  id="followup-history-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Follow-up Notes History
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {historyTarget.patientName} · {historyTarget.patientMobile} ·{' '}
                  {historyTarget.followUpType}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                aria-label="Close history modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 sm:p-6 space-y-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span className="font-semibold text-slate-800 tabular-nums">
                    Scheduled: {historyTarget.scheduledDate}
                  </span>
                </div>
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getFollowUpStatusBadgeClass(
                    historyTarget.status
                  )}`}
                >
                  {historyTarget.status}
                </span>
              </div>

              {unifiedNotesLoading && unifiedNotes.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  Loading shared notes history...
                </p>
              ) : unifiedNotes.length > 0 ? (
                <div className="space-y-2.5">
                  {unifiedNotes.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                          <FileText className="w-3.5 h-3.5 text-blue-600" />
                          <span>{item.createdByName || 'Staff'}</span>
                          {item.createdByRole && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600">
                              {formatPatientNoteRoleLabel(item.createdByRole)}
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDateTimeDisplay(item.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                        {item.note}
                      </p>
                    </div>
                  ))}
                </div>
              ) : historyTarget.notesHistory.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  No notes recorded for this patient yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {[...historyTarget.notesHistory].reverse().map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                          <FileText className="w-3.5 h-3.5 text-blue-600" />
                          <span>
                            {item.action === 'completed'
                              ? 'Follow-up Done'
                              : item.action === 'rescheduled'
                                ? 'Rescheduled'
                                : item.action === 'created'
                                  ? 'Created'
                                  : 'Note Updated'}
                          </span>
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDateTimeDisplay(item.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                        {item.note}
                      </p>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                        <span>By {item.createdBy}</span>
                        {item.scheduledDate && (
                          <span className="tabular-nums flex items-center gap-1">
                            <CalendarClock className="w-3 h-3 text-slate-400" />
                            Date: {item.scheduledDate}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const target = historyTarget;
                  setHistoryTarget(null);
                  openNoteModal(target);
                }}
                className="h-9 px-3.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
              >
                Add Note
              </button>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Package Follow-up Update Modal (Sales Package Follow-up Section) */}
      {packageUpdateTarget && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="package-update-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
              <div className="min-w-0">
                <h2
                  id="package-update-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Update Package Follow-up
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5 truncate">
                  <span className="font-semibold text-slate-800">{packageUpdateTarget.patientName}</span>
                  {packageUpdateTarget.patientMobile && <span>· {packageUpdateTarget.patientMobile}</span>}
                  <span className="inline-flex items-center gap-1">
                    <span>· Current:</span>
                    <StatusBadge status={packageUpdateStatus} />
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={packageUpdateSubmitting}
                onClick={() => setPackageUpdateTarget(null)}
                aria-label="Close update modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePackageUpdate} className="flex-1 min-h-0 flex flex-col" noValidate>
              <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
                {packageUpdateError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{packageUpdateError}</span>
                  </div>
                )}

                {/* 1. Update Status (Status Dropdown) */}
                <div>
                  <label
                    htmlFor="package-update-status"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Update Status <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="package-update-status"
                    data-testid="package-update-status-select"
                    value={packageUpdateStatus}
                    onChange={(e) => {
                      setPackageUpdateStatus(e.target.value);
                      setPackageUpdateError(null);
                    }}
                    className="w-full h-10 px-3 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    <option value="Package Proposal">Package Proposal</option>
                    <option value="Surgery Recommended">Surgery Recommended</option>
                    <option value="Surgery Scheduled">Surgery Scheduled</option>
                    <option value="Follow Up">Follow Up</option>
                    <option value="Medication Done">Medication Done</option>
                    <option value="Surgery Completed">Surgery Completed</option>
                    <option value="Surgery Cancelled">Surgery Cancelled</option>
                    <option value="Follow-up Done">Follow-up Done</option>
                  </select>
                </div>

                {/* 2. Next Follow-up Date */}
                <div>
                  <label
                    htmlFor="package-update-next-date"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Next Follow-up Date
                  </label>
                  <input
                    id="package-update-next-date"
                    data-testid="package-update-next-date-input"
                    type="date"
                    value={packageUpdateNextDate}
                    onChange={(e) => {
                      setPackageUpdateNextDate(e.target.value);
                      setPackageUpdateError(null);
                    }}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Patients with future follow-up dates will remain hidden until their scheduled date arrives.
                  </p>
                </div>

                {/* 3. Follow-up Note */}
                <div>
                  <label
                    htmlFor="package-update-note"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Follow-up Note <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="package-update-note"
                    data-testid="package-update-note-input"
                    rows={3}
                    required
                    value={packageUpdateNote}
                    onChange={(e) => {
                      setPackageUpdateNote(e.target.value);
                      setPackageUpdateError(null);
                    }}
                    placeholder="Enter follow-up conversation notes, patient remarks, or package details discussed..."
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[
                      'Patient requested callback in 2 days.',
                      'Discussed package pricing and inclusions.',
                      'Patient interested in surgery package, discussing with family.',
                      'Patient requested a quote breakdown.',
                      'Patient agreed to proceed with surgery.',
                    ].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setPackageUpdateNote(sample);
                          setPackageUpdateError(null);
                        }}
                        className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded-md border border-slate-200 transition-colors cursor-pointer"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Previous Note History (if available) */}
                {(unifiedNotesLoading ||
                  unifiedNotes.length > 0 ||
                  (Array.isArray(packageUpdateTarget.notesHistory) && packageUpdateTarget.notesHistory.length > 0)) && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <History className="w-3.5 h-3.5 text-slate-400" />
                      <span>
                        Previous Notes History (
                        {unifiedNotes.length > 0
                          ? unifiedNotes.length
                          : Array.isArray(packageUpdateTarget.notesHistory)
                            ? packageUpdateTarget.notesHistory.length
                            : 0}
                        )
                      </span>
                    </div>
                    {unifiedNotesLoading && unifiedNotes.length === 0 ? (
                      <p className="text-xs text-slate-500 py-1">Loading shared notes...</p>
                    ) : unifiedNotes.length > 0 ? (
                      <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                        {unifiedNotes.map((item) => (
                          <div
                            key={item.id}
                            className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 text-xs space-y-0.5"
                          >
                            <p className="text-slate-800 font-medium whitespace-pre-wrap break-words">{item.note}</p>
                            <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-500 tabular-nums">
                              <span>
                                {item.createdByName || 'Staff'}
                                {item.createdByRole ? ` · ${formatPatientNoteRoleLabel(item.createdByRole)}` : ''}
                              </span>
                              <span>{formatDateTimeDisplay(item.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                        {[...packageUpdateTarget.notesHistory].reverse().map((item) => (
                          <div
                            key={item.id}
                            className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 text-xs space-y-0.5"
                          >
                            <p className="text-slate-800 font-medium whitespace-pre-wrap break-words">{item.note}</p>
                            <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-500 tabular-nums">
                              <span>{item.createdBy}</span>
                              <span>{formatDateTimeDisplay(item.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 4. Actions Footer with Submit button */}
              <div className="flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
                <button
                  type="button"
                  disabled={packageUpdateSubmitting}
                  onClick={() => setPackageUpdateTarget(null)}
                  className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={packageUpdateSubmitting}
                  data-testid="package-update-submit-btn"
                  className="h-9 px-5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-60 cursor-pointer shadow-xs"
                >
                  {packageUpdateSubmitting ? 'Submitting...' : 'Submit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
