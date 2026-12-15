import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  Building2,
  Calendar,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileSearch,
  FileText,
  Layers,
  Menu,
  PhoneCall,
  Plus,
  Lock,
  Settings,
  Stethoscope,
  UserCheck,
  UserPlus,
  Users,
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
  HospitalTab,
  Patient,
  PatientNote,
  PatientNoteTarget,
  RoleMode,
  Stats,
  ToastMessage,
  UserAccount,
} from './types/hms';
import {
  computePendingArrivalTasks,
  getSalesTodayPendingTasks,
  resolveHospitalName,
  getAppointmentVisitType,
  resolveRecordSource,
  formatBookedByDisplay,
  formatAppointmentsCSV,
  getActualAppointmentStatus,
  getLocalIsoDate,
  getSynchronizedStageFollowUpCounts,
  getValidNextStageStatuses,
  organizeFollowUpsDashboard,
  resolvePatientNoteTarget,
  resolveSynchronizedFollowUpRecords,
  type BookingFormValues,
  type MasterAdminPatientRow,
} from './utils/hmsLogic';
import {
  canAccessAdminTab,
  canAccessHospitalTab,
  canAddDoctor,
  canBookAppointment,
  canExportReports,
  canManageDoctors,
  canManageTreatments,
  canRegisterAppointmentArrival,
  canRegisterPatientArrival,
  canUserEditAppointment,
  canUserEditPatientRecord,
  canViewTreatments,
  getDefaultAdminTabForRole,
  getDefaultDashboardForRole,
  getDefaultHospitalTabForRole,
  getDefaultPathForRole,
  resolveAuthorizedRoute,
  ROLE_LABELS,
} from './utils/rbac';
import {
  apiFetch,
  getSupabaseAnonKeyStorage,
  getSupabaseUrlStorage,
  setAuthToken,
  setSupabaseAnonKeyStorage,
  setSupabaseUrlStorage,
  setUnauthorizedHandler,
} from './utils/api';
import { resetSupabaseClient } from './utils/supabaseClient';
import { AcquireLogo } from './components/AcquireLogo';
import { Sidebar, type SidebarNavGroup } from './components/Sidebar';
import { ToastContainer } from './components/ToastContainer';
import { ConfirmDialog } from './components/ConfirmDialog';
import {
  BookingModal,
  type BookingRevisitContext,
} from './components/modals/BookingModal';
import { HospitalModal } from './components/modals/HospitalModal';
import { StatusModal } from './components/modals/StatusModal';
import { PatientHistoryModal } from './components/modals/PatientHistoryModal';
import { AppointmentDetailsModal } from './components/modals/AppointmentDetailsModal';
import { EditRecordModal } from './components/modals/EditRecordModal';
import { DoctorModal } from './components/modals/DoctorModal';
import { DoctorAvailabilityModal } from './components/modals/DoctorAvailabilityModal';
import { HospitalTreatmentsModal } from './components/modals/HospitalTreatmentsModal';
import { TodayConfirmationModal } from './components/modals/TodayConfirmationModal';
import { RescheduleModal } from './components/modals/RescheduleModal';
import { ActionNoteModal, type ActionNoteMode } from './components/modals/ActionNoteModal';
import { PatientRegistrationModal } from './components/modals/PatientRegistrationModal';
import { RevisitModal } from './components/modals/RevisitModal';
import { PatientRevisitSearchModal } from './components/modals/PatientRevisitSearchModal';
import {
  SalesFollowUpModal,
  type SalesFollowUpModalMode,
} from './components/modals/SalesFollowUpModal';
import { SalesStageNoteModal } from './components/modals/SalesStageNoteModal';
import { PendingTasksModal } from './components/modals/PendingTasksModal';
import { PatientNotesModal } from './components/modals/PatientNotesModal';
import { LoginPortal } from './views/LoginPortal';
import { AdminDashboard } from './views/AdminDashboard';
import { HospitalDashboard } from './views/HospitalDashboard';

const buildAdminGroups = (
  packageFollowupCount: number,
  surgeryRecommendedFollowupCount: number,
  followupCount: number
): SidebarNavGroup[] => [
  {
    heading: 'Operations',
    items: [
      { id: 'overview', label: 'Dashboard Overview', icon: Activity },
      { id: 'hospitals', label: 'Hospital & Staff Access', icon: Building2 },
      { id: 'departments', label: 'Manage Departments', icon: Layers },
      { id: 'appointments', label: 'Appointments', icon: Calendar },
      {
        id: 'surgery-recommended-followup',
        label: 'Surgery Recommended Follow-up',
        icon: Stethoscope,
        badge: surgeryRecommendedFollowupCount,
        badgeTone: 'red',
      },
      {
        id: 'package-followup',
        label: 'Package Proposal Follow-up',
        icon: ClipboardList,
        badge: packageFollowupCount,
        badgeTone: 'red',
      },
      {
        id: 'followup',
        label: 'Follow-up',
        icon: PhoneCall,
        badge: followupCount,
        badgeTone: 'red',
      },
      { id: 'arrived-patients', label: 'Arrived Patients', icon: UserCheck },
    ],
  },
  {
    heading: 'Directories',
    items: [
      { id: 'hospital-directory', label: 'Hospital Directory', icon: Building2 },
      { id: 'global-patient-registry', label: 'Global Patient Registry', icon: Database },
      { id: 'patients', label: 'Patient Records', icon: Users },
      { id: 'doctors', label: 'Doctor Directory', icon: Stethoscope },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { id: 'reports', label: 'Reports & Export', icon: FileText },
    ],
  },
];

const buildHospitalGroups = (pendingBadgeCount: number): SidebarNavGroup[] => [
  {
    heading: 'Front Office',
    items: [
      { id: 'overview', label: 'Dashboard Overview', icon: Activity },
      {
        id: 'pending-followup',
        label: 'Pending Follow-Up',
        icon: PhoneCall,
        badge: pendingBadgeCount,
        pulseAlert: pendingBadgeCount > 0,
      },
      { id: 'appointments', label: 'Appointments', icon: Calendar },
      { id: 'arrived-patients', label: 'Arrived Patients', icon: UserCheck },
      { id: 'global-patient-registry', label: 'Global Patient Registry', icon: Database },
      { id: 'opd-registry', label: 'OPD Registry', icon: ClipboardCheck },
      { id: 'registration', label: 'Patient Registration', icon: UserPlus },
      { id: 'global-search', label: 'Global Search & Audit', icon: FileSearch },
    ],
  },
  {
    heading: 'Directories & Administration',
    items: [
      { id: 'doctors', label: 'Doctors', icon: Stethoscope },
      { id: 'profile-settings', label: 'Hospital Profile & Settings', icon: Settings },
      { id: 'patients', label: 'Patient History', icon: Users },
      { id: 'reports', label: 'Hospital Reports', icon: FileText },
    ],
  },
];

const ADMIN_TITLES: Record<AdminTab, string> = {
  overview: 'Dashboard Overview',
  hospitals: 'Hospital & Staff Access Management',
  departments: 'Manage Departments',
  'hospital-directory': 'Hospital Directory',
  appointments: 'System Appointments & Bookings',
  'package-followup': 'Package Follow-up',
  'surgery-recommended-followup': 'Surgery Recommended Follow-up',
  followup: 'Follow-up',
  'arrived-patients': 'Arrived Patients',
  'global-patient-directory': 'Global Patient Directory',
  'global-patient-registry': 'Global Patient Registry',
  patients: 'Patient Records Directory',
  doctors: 'Doctor Directory',
  reports: 'Global Reports & Analytics',
};

const HOSPITAL_TITLES: Record<HospitalTab, string> = {
  overview: 'Hospital Overview',
  'pending-followup': 'Pending Follow-Up',
  appointments: 'Appointment Management',
  'arrived-patients': 'Arrived Patients',
  'global-patient-registry': 'Global Patient Registry',
  'opd-registry': 'OPD Registry',
  registration: 'Patient Registration',
  'global-search': 'Global Search & Audit',
  doctors: 'Hospital Doctors',
  patients: 'Patient History & Profiles',
  reports: 'Hospital Reports',
  'profile-settings': 'Hospital Profile & Settings',
};

export default function App() {
  // Authentication & Role State
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [selectedHospital, setSelectedHospital] = useState<Hospital | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [hospitalTab, setHospitalTab] = useState<HospitalTab>('overview');

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hms_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Database state
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpRecord[]>([]);
  const [followUpStaff, setFollowUpStaff] = useState<FollowUpStaffOption[]>([]);
  const [stats, setStats] = useState<Stats>({});
  const [loading, setLoading] = useState(false);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  // Modals
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingInitialMobile, setBookingInitialMobile] = useState('');
  const [bookingInitialPrefill, setBookingInitialPrefill] =
    useState<Partial<BookingFormValues> | null>(null);
  const [bookingRevisitContext, setBookingRevisitContext] =
    useState<BookingRevisitContext | null>(null);
  const [editingBookingAppointment, setEditingBookingAppointment] =
    useState<Appointment | null>(null);
  const [hospitalModalOpen, setHospitalModalOpen] = useState(false);
  const [editingHospital, setEditingHospital] = useState<Hospital | null>(null);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [statusModalTargetStatus, setStatusModalTargetStatus] = useState<string | null>(null);
  const [statusModalAllowedStatuses, setStatusModalAllowedStatuses] = useState<string[] | null>(
    null
  );
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [detailsTargetPatient, setDetailsTargetPatient] = useState<Patient | null>(null);
  const [detailsReadOnly, setDetailsReadOnly] = useState(false);
  const [detailsEditContext, setDetailsEditContext] = useState<'arrived-patient' | 'registry'>('registry');
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editMode, setEditMode] = useState<'appointment' | 'patient'>('appointment');
  const [editContext, setEditContext] = useState<'arrived-patient' | 'registry'>('registry');
  const [editTargetAppointment, setEditTargetAppointment] = useState<Appointment | null>(null);
  const [editTargetPatient, setEditTargetPatient] = useState<Patient | null>(null);
  const [registryRefreshKey, setRegistryRefreshKey] = useState(0);
  const [reportsTriggerKey, setReportsTriggerKey] = useState(0);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyReadOnly, setHistoryReadOnly] = useState(false);
  const [selectedPatientHistory, setSelectedPatientHistory] = useState<Patient | null>(null);
  const [historyOverrideAppointments, setHistoryOverrideAppointments] = useState<
    Appointment[] | null
  >(null);
  const [historyOverrideFollowUps, setHistoryOverrideFollowUps] = useState<
    FollowUpRecord[] | null
  >(null);
  const [historyOverridePatientNotes, setHistoryOverridePatientNotes] = useState<PatientNote[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [doctorModalOpen, setDoctorModalOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [availabilityModalOpen, setAvailabilityModalOpen] = useState(false);
  const [availabilityTargetDoctor, setAvailabilityTargetDoctor] = useState<Doctor | null>(null);
  const [treatmentsModalOpen, setTreatmentsModalOpen] = useState(false);
  const [treatmentsTargetHospital, setTreatmentsTargetHospital] = useState<Hospital | null>(null);
  const [todayConfirmationModalOpen, setTodayConfirmationModalOpen] = useState(false);
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [actionNoteModalOpen, setActionNoteModalOpen] = useState(false);
  const [actionNoteMode, setActionNoteMode] = useState<ActionNoteMode>('not-confirmed');
  const [actionNoteTarget, setActionNoteTarget] = useState<Appointment | null>(null);
  const [registrationModalOpen, setRegistrationModalOpen] = useState(false);
  const [registrationTargetAppointment, setRegistrationTargetAppointment] =
    useState<Appointment | null>(null);
  const [revisitModalOpen, setRevisitModalOpen] = useState(false);
  const [revisitTargetPatient, setRevisitTargetPatient] = useState<Patient | null>(null);
  const [revisitSourceAppointment, setRevisitSourceAppointment] =
    useState<Appointment | null>(null);
  const [revisitSearchModalOpen, setRevisitSearchModalOpen] = useState(false);
  const [salesFollowUpModalOpen, setSalesFollowUpModalOpen] = useState(false);
  const [salesFollowUpMode, setSalesFollowUpMode] = useState<SalesFollowUpModalMode>('add');
  const [salesFollowUpTarget, setSalesFollowUpTarget] = useState<Appointment | null>(null);
  const [stageNoteModalOpen, setStageNoteModalOpen] = useState(false);
  const [stageNoteTarget, setStageNoteTarget] = useState<Appointment | null>(null);
  const [stageNoteLinkedFollowUp, setStageNoteLinkedFollowUp] = useState<FollowUpRecord | null>(
    null
  );
  const [pendingTasksModalOpen, setPendingTasksModalOpen] = useState(false);
  const [patientNotesModalOpen, setPatientNotesModalOpen] = useState(false);
  const [patientNotesTarget, setPatientNotesTarget] = useState<PatientNoteTarget | null>(null);

  // Confirm Dialog & Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'danger' | 'primary';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const portalMode: RoleMode = useMemo(() => {
    if (!currentUser) return 'login';
    return getDefaultDashboardForRole(currentUser.role);
  }, [currentUser]);

  const clearSessionState = useCallback((showNotice = false) => {
    setAuthToken(null);
    setCurrentUser(null);
    setSelectedHospital(null);
    setHospitals([]);
    setDepartments([]);
    setDoctors([]);
    setPatients([]);
    setAppointments([]);
    setFollowUps([]);
    setFollowUpStaff([]);
    setStats({});
    setMobileMenuOpen(false);
    setTodayConfirmationModalOpen(false);
    setBookingModalOpen(false);
    setEditingBookingAppointment(null);
    setHospitalModalOpen(false);
    setStatusModalOpen(false);
    setStatusModalTargetStatus(null);
    setStatusModalAllowedStatuses(null);
    setDetailsModalOpen(false);
    setDetailsTargetPatient(null);
    setDetailsReadOnly(false);
    setEditModalOpen(false);
    setEditTargetAppointment(null);
    setEditTargetPatient(null);
    setHistoryModalOpen(false);
    setHistoryReadOnly(false);
    setHistoryOverrideAppointments(null);
    setHistoryOverrideFollowUps(null);
    setHistoryOverridePatientNotes([]);
    setDoctorModalOpen(false);
    setAvailabilityModalOpen(false);
    setTreatmentsModalOpen(false);
    setRescheduleModalOpen(false);
    setActionNoteModalOpen(false);
    setRegistrationModalOpen(false);
    setRevisitModalOpen(false);
    setRevisitSearchModalOpen(false);
    setSalesFollowUpModalOpen(false);
    setSalesFollowUpTarget(null);
    setStageNoteModalOpen(false);
    setStageNoteTarget(null);
    setStageNoteLinkedFollowUp(null);
    setPendingTasksModalOpen(false);
    setPatientNotesModalOpen(false);
    setPatientNotesTarget(null);
    if (window.location.pathname !== '/login' && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/login');
    }
    if (showNotice) {
      notify('info', 'Session Ended', 'Please sign in again to continue.');
    }
  }, [notify]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSessionState(true);
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSessionState]);

  // Check active session on initial load
  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      setCheckingSession(true);
      try {
        const res = await apiFetch('/api/auth/status', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error('Unable to verify session status');
        }
        const data = (await res.json()) as {
          authenticated: boolean;
          user: UserAccount | null;
          hospital: Hospital | null;
          publicSupabaseConfig?: {
            url?: string;
            anonKey?: string;
          };
        };
        if (!active) return;

        if (data.publicSupabaseConfig) {
          let updatedConfig = false;
          if (data.publicSupabaseConfig.url && !getSupabaseUrlStorage()) {
            setSupabaseUrlStorage(data.publicSupabaseConfig.url);
            updatedConfig = true;
          }
          if (data.publicSupabaseConfig.anonKey && !getSupabaseAnonKeyStorage()) {
            setSupabaseAnonKeyStorage(data.publicSupabaseConfig.anonKey);
            updatedConfig = true;
          }
          if (updatedConfig) {
            resetSupabaseClient();
          }
        }

        if (data.authenticated && data.user) {
          setCurrentUser(data.user);
          setSelectedHospital(data.hospital || null);
          const resolved = resolveAuthorizedRoute(data.user.role, window.location.pathname);
          setAdminTab(resolved.adminTab);
          setHospitalTab(resolved.hospitalTab);
          if (window.location.pathname !== resolved.path) {
            window.history.replaceState(null, '', resolved.path);
          }
          if (resolved.denied && resolved.reason) {
            notify('error', 'Access Restricted', resolved.reason);
          }
        } else {
          setCurrentUser(null);
          setSelectedHospital(null);
          if (window.location.pathname !== '/login' && window.location.pathname !== '/') {
            window.history.replaceState(null, '', '/login');
          }
        }
      } catch {
        if (!active) return;
        setCurrentUser(null);
      } finally {
        if (active) setCheckingSession(false);
      }
    };
    restoreSession();
    return () => {
      active = false;
    };
  }, [notify]);

  // Enforce direct URL & browser back/forward navigation against role permissions
  useEffect(() => {
    const handlePopState = () => {
      if (!currentUser) {
        if (window.location.pathname !== '/login' && window.location.pathname !== '/') {
          window.history.replaceState(null, '', '/login');
        }
        return;
      }

      const resolved = resolveAuthorizedRoute(currentUser.role, window.location.pathname);
      setAdminTab(resolved.adminTab);
      setHospitalTab(resolved.hospitalTab);
      if (window.location.pathname !== resolved.path) {
        window.history.replaceState(null, '', resolved.path);
      }
      if (resolved.denied && resolved.reason) {
        notify('error', 'Access Restricted', resolved.reason);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentUser, notify]);

  const selectedHospitalId = selectedHospital?.id || '';

  const fetchAllData = useCallback(
    async (silent = false) => {
      if (!currentUser) return;
      if (!silent) {
        setLoading(true);
      }
      try {
        const isHospitalDash = getDefaultDashboardForRole(currentUser.role) === 'hospital';
        const hospIdParam =
          isHospitalDash && selectedHospitalId
            ? `?hospitalId=${encodeURIComponent(selectedHospitalId)}`
            : '';

        const [hospRes, deptRes, docRes, patRes, aptRes, statsRes, followUpsRes, staffRes] =
          await Promise.all([
            apiFetch('/api/hospitals', { cache: 'no-store' }),
            apiFetch('/api/departments', { cache: 'no-store' }),
            apiFetch('/api/doctors', { cache: 'no-store' }),
            apiFetch('/api/patients', { cache: 'no-store' }),
            apiFetch(`/api/appointments${hospIdParam}`, { cache: 'no-store' }),
            apiFetch(`/api/stats${hospIdParam}`, { cache: 'no-store' }),
            apiFetch(`/api/follow-ups${hospIdParam}`, { cache: 'no-store' }),
            apiFetch('/api/follow-ups/staff', { cache: 'no-store' }),
          ]);

        if (
          hospRes.status === 401 ||
          deptRes.status === 401 ||
          docRes.status === 401 ||
          patRes.status === 401 ||
          aptRes.status === 401 ||
          statsRes.status === 401 ||
          followUpsRes.status === 401
        ) {
          return;
        }

        const [
          hospData,
          deptData,
          docData,
          patData,
          aptData,
          statsData,
          followUpsPayload,
          staffData,
        ] = await Promise.all([
          hospRes.ok ? hospRes.json() : [],
          deptRes.ok ? deptRes.json() : [],
          docRes.ok ? docRes.json() : [],
          patRes.ok ? patRes.json() : [],
          aptRes.ok ? aptRes.json() : [],
          statsRes.ok ? statsRes.json() : {},
          followUpsRes.ok ? followUpsRes.json() : { followUps: [] },
          staffRes.ok ? staffRes.json() : [],
        ]);

        const safeHospitals = Array.isArray(hospData) ? (hospData as Hospital[]) : [];
        const safeDepartments = Array.isArray(deptData) ? (deptData as Department[]) : [];
        const safePat = Array.isArray(patData) ? (patData as Patient[]) : [];
        const safeApts = Array.isArray(aptData) ? (aptData as Appointment[]) : [];
        const safeFollowUps = Array.isArray((followUpsPayload as { followUps?: unknown })?.followUps)
          ? ((followUpsPayload as { followUps: FollowUpRecord[] }).followUps)
          : [];
        const safeStaff = Array.isArray(staffData) ? (staffData as FollowUpStaffOption[]) : [];
        setHospitals(safeHospitals);
        setDepartments(safeDepartments);
        setSelectedHospital((prev) =>
          prev ? safeHospitals.find((h) => h.id === prev.id) || prev : null
        );
        setTreatmentsTargetHospital((prev) =>
          prev ? safeHospitals.find((h) => h.id === prev.id) || prev : null
        );
        setDoctors(Array.isArray(docData) ? docData : []);
        setPatients(safePat);
        setAppointments(safeApts);
        setFollowUps(safeFollowUps);
        setFollowUpStaff(safeStaff);
        setStats(statsData && typeof statsData === 'object' ? statsData : {});
        setSelectedAppointment((prev) =>
          prev ? safeApts.find((a) => a.id === prev.id) || prev : null
        );
        setDetailsTargetPatient((prev) =>
          prev
            ? safePat.find((p) => p.id === prev.id || p.patientId === prev.patientId) || prev
            : null
        );
        setEditTargetAppointment((prev) =>
          prev ? safeApts.find((a) => a.id === prev.id) || prev : null
        );
        setEditTargetPatient((prev) =>
          prev
            ? safePat.find((p) => p.id === prev.id || p.patientId === prev.patientId) || prev
            : null
        );
        setRescheduleTarget((prev) =>
          prev ? safeApts.find((a) => a.id === prev.id) || prev : null
        );
      } catch {
        if (!silent) {
          notify('error', 'Sync Error', 'Unable to load latest hospital records.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [currentUser, selectedHospitalId, notify]
  );

  useEffect(() => {
    if (currentUser) {
      fetchAllData();
    }
  }, [currentUser, fetchAllData]);

  useEffect(() => {
    if (currentUser?.role === 'front_desk' && currentUser.hospitalId && hospitals.length > 0) {
      const assigned = hospitals.find((h) => h.id === currentUser.hospitalId);
      if (assigned && (!selectedHospital || selectedHospital.id !== assigned.id)) {
        setSelectedHospital(assigned);
      }
    }
  }, [currentUser, hospitals, selectedHospital]);

  useEffect(() => {
    if (!currentUser) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        fetchAllData(true);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setNowTick(new Date());
        fetchAllData(true);
      }
    }, 10000);

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [currentUser, adminTab, hospitalTab, fetchAllData]);

  useEffect(() => {
    const tickId = window.setInterval(() => {
      setNowTick(new Date());
    }, 15000);
    return () => window.clearInterval(tickId);
  }, []);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('hms_sidebar_collapsed', String(next));
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  const handleSelectAdminTab = useCallback(
    (tab: AdminTab) => {
      if (!currentUser) return;
      if (!canAccessAdminTab(currentUser.role, tab)) {
        const fallback = getDefaultAdminTabForRole(currentUser.role);
        setAdminTab(fallback);
        window.history.replaceState(null, '', `/admin/${fallback}`);
        notify(
          'error',
          'Access Restricted',
          `${ROLE_LABELS[currentUser.role]} accounts cannot access this section.`
        );
        return;
      }
      setAdminTab(tab);
      if (tab === 'reports') {
        setReportsTriggerKey((k) => k + 1);
      }
      const nextPath = `/admin/${tab}`;
      if (window.location.pathname !== nextPath) {
        window.history.pushState(null, '', nextPath);
      }
    },
    [currentUser, notify]
  );

  const handleSelectHospitalTab = useCallback(
    (tab: HospitalTab) => {
      if (!currentUser) return;
      if (!canAccessHospitalTab(currentUser.role, tab)) {
        const fallback = getDefaultHospitalTabForRole(currentUser.role);
        setHospitalTab(fallback);
        window.history.replaceState(null, '', `/hospital/${fallback}`);
        notify(
          'error',
          'Access Restricted',
          `${ROLE_LABELS[currentUser.role]} accounts cannot access this section.`
        );
        return;
      }
      setHospitalTab(tab);
      const nextPath = `/hospital/${tab}`;
      if (window.location.pathname !== nextPath) {
        window.history.pushState(null, '', nextPath);
      }
    },
    [currentUser, notify]
  );

  const handleSignOut = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local state even if network fails
    }
    clearSessionState(false);
    window.history.pushState(null, '', '/login');
  };

  const handleQuickArrival = (apt: Appointment) => {
    const canSalesArrival =
      currentUser?.role === 'sales' && canUserEditAppointment(currentUser, apt);
    if (
      !currentUser ||
      (!canRegisterPatientArrival(currentUser.role) && !canSalesArrival)
    ) {
      notify('error', 'Access Restricted', 'Your role cannot register patient arrivals.');
      return;
    }
    if (apt.registrationCompleted && apt.status === 'Arrived') {
      notify(
        'info',
        'Already Registered',
        `${apt.patientName} is already registered and marked as Arrived.`
      );
      return;
    }
    setRegistrationTargetAppointment(apt);
    setRegistrationModalOpen(true);
  };

  const handleViewPatientHistory = useCallback(
    async (pat: Patient | null, options?: { readOnly?: boolean }) => {
      setSelectedPatientHistory(pat);
      setHistoryReadOnly(Boolean(options?.readOnly));
      setHistoryOverrideAppointments(null);
      setHistoryOverrideFollowUps(null);
      setHistoryOverridePatientNotes([]);
      setHistoryModalOpen(true);
      if (!pat) return;

      const lookupId = pat.patientId || pat.id;
      if (!lookupId) return;

      setHistoryLoading(true);
      try {
        const res = await apiFetch(`/api/patients/${encodeURIComponent(lookupId)}/details`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = (await res.json()) as {
            patient?: Patient;
            appointments?: Appointment[];
            followUps?: FollowUpRecord[];
            patientNotes?: PatientNote[];
          };
          if (data.patient) {
            setSelectedPatientHistory((prev) =>
              prev && (prev.patientId === data.patient!.patientId || prev.id === data.patient!.id)
                ? { ...prev, ...data.patient }
                : data.patient!
            );
          }
          if (Array.isArray(data.appointments)) {
            setHistoryOverrideAppointments(data.appointments);
          }
          if (Array.isArray(data.followUps)) {
            setHistoryOverrideFollowUps(data.followUps);
          }
          if (Array.isArray(data.patientNotes)) {
            setHistoryOverridePatientNotes(data.patientNotes);
          }
        }
      } catch {
        // Keep fallback local appointment matching
      } finally {
        setHistoryLoading(false);
      }
    },
    []
  );

  const handleCancelAppointment = (apt: Appointment) => {
    if (!currentUser) return;
    setConfirmState({
      open: true,
      title: 'Cancel Appointment',
      description: `Are you sure you want to cancel the appointment for ${apt.patientName} (${apt.appointmentDate} at ${apt.appointmentTime})?`,
      confirmLabel: 'Cancel Appointment',
      variant: 'danger',
      onConfirm: async () => {
        const res = await apiFetch(`/api/appointments/${apt.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'Cancelled',
            remarks: 'Appointment cancelled by staff.',
            updatedBy: currentUser.name,
            forceHistory: true,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Cancel failed');
        }
        notify('info', 'Appointment Cancelled', `${apt.patientName} appointment cancelled.`);
        await fetchAllData();
        setRegistryRefreshKey((k) => k + 1);
      },
    });
  };

  const handleChangeHospitalStatus = (hospital: Hospital, nextStatus: HospitalStatus) => {
    if (currentUser?.role !== 'admin') {
      notify('error', 'Access Restricted', 'Only Admin users can modify hospital access.');
      return;
    }
    setConfirmState({
      open: true,
      title: `${nextStatus === 'active' ? 'Activate' : nextStatus === 'suspended' ? 'Suspend' : 'Deactivate'} Hospital`,
      description: `Change portal access for ${hospital.name} (${hospital.code}) to "${nextStatus}"?`,
      confirmLabel: nextStatus === 'active' ? 'Activate Access' : 'Confirm Status Change',
      variant: nextStatus === 'active' ? 'primary' : 'danger',
      onConfirm: async () => {
        const res = await apiFetch(`/api/hospitals/${hospital.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Status change failed');
        }
        notify('success', 'Hospital Updated', `${hospital.name} is now ${nextStatus}.`);
        await fetchAllData();
      },
    });
  };

  const handleDeleteHospital = (hospital: Hospital) => {
    if (currentUser?.role !== 'admin') {
      notify('error', 'Access Restricted', 'Only Admin users can delete hospitals.');
      return;
    }
    setConfirmState({
      open: true,
      title: 'Delete Hospital',
      description: `Remove ${hospital.name} (${hospital.code}) from registered hospitals? Existing appointment logs remain archived.`,
      confirmLabel: 'Delete Hospital',
      variant: 'danger',
      onConfirm: async () => {
        const res = await apiFetch(`/api/hospitals/${hospital.id}`, { method: 'DELETE' });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Delete failed');
        }
        notify('info', 'Hospital Removed', `${hospital.name} has been deleted.`);
        await fetchAllData();
      },
    });
  };

  const handleExportCSV = (rowsToExport: Appointment[]) => {
    if (!currentUser || !canExportReports(currentUser.role)) {
      notify('error', 'Access Restricted', 'Your role does not have permission to export CSV reports.');
      return;
    }
    if (rowsToExport.length === 0) {
      notify('info', 'No Records to Export', 'Adjust your filters to include records.');
      return;
    }
    const csv = formatAppointmentsCSV(rowsToExport, hospitals);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Acquire_HMS_${currentUser.role}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify('success', 'CSV Exported', `Downloaded ${rowsToExport.length} appointment records.`);
  };

  const openBooking = (initialMobile = '') => {
    if (!currentUser || !canBookAppointment(currentUser.role)) {
      notify('error', 'Access Restricted', 'Your role does not have permission to book appointments.');
      return;
    }
    setEditingBookingAppointment(null);
    setBookingRevisitContext(null);
    setBookingInitialPrefill(null);
    setBookingInitialMobile(initialMobile);
    setBookingModalOpen(true);
  };

  const openBookingWithPrefill = (prefill: Partial<BookingFormValues>) => {
    if (!currentUser || !canBookAppointment(currentUser.role)) {
      notify('error', 'Access Restricted', 'Your role does not have permission to book appointments.');
      return;
    }
    setEditingBookingAppointment(null);
    setBookingRevisitContext(null);
    setBookingInitialMobile(prefill.patientMobile || '');
    setBookingInitialPrefill(prefill);
    setBookingModalOpen(true);
  };

  const openReschedule = (apt: Appointment) => {
    setRescheduleTarget(apt);
    setRescheduleModalOpen(true);
  };

  const openNotConfirmed = (apt: Appointment) => {
    setActionNoteTarget(apt);
    setActionNoteMode('not-confirmed');
    setActionNoteModalOpen(true);
  };

  const openNotArrived = (apt: Appointment) => {
    setActionNoteTarget(apt);
    setActionNoteMode('not-arrived');
    setActionNoteModalOpen(true);
  };

  const openRevisitForPatient = (
    patient: Patient | null,
    sourceApt: Appointment | null = null
  ) => {
    if (!currentUser || !canBookAppointment(currentUser.role)) {
      notify('error', 'Access Restricted', 'Your role does not have permission to schedule appointments.');
      return;
    }
    const resolved =
      patient ||
      (sourceApt
        ? patients.find(
            (p) => p.patientId === sourceApt.patientId || p.mobile === sourceApt.patientMobile
          ) || null
        : null);
    if (!resolved) {
      notify(
        'error',
        'Patient Profile Not Found',
        'Unable to locate the existing patient record for revisit scheduling.'
      );
      return;
    }
    setRevisitTargetPatient(resolved);
    setRevisitSourceAppointment(sourceApt);
    setRevisitModalOpen(true);
  };

  const openRevisitScheduleInBookingModal = (
    patient: Patient | null,
    sourceApt: Appointment | null = null
  ) => {
    if (!currentUser || !canBookAppointment(currentUser.role)) {
      notify('error', 'Access Restricted', 'Your role does not have permission to schedule appointments.');
      return;
    }
    const matchedPatient =
      patient ||
      (sourceApt
        ? patients.find(
            (p) => p.patientId === sourceApt.patientId || p.mobile === sourceApt.patientMobile
          ) || null
        : null);
    if (!matchedPatient) {
      notify(
        'error',
        'Patient Profile Not Found',
        'Unable to locate the existing patient record for revisit scheduling.'
      );
      return;
    }

    const normMobile = (matchedPatient.mobile || '').trim().toLowerCase();
    const fallbackApt =
      sourceApt ||
      appointments.find(
        (a) =>
          (matchedPatient.patientId && a.patientId === matchedPatient.patientId) ||
          (normMobile && (a.patientMobile || '').trim().toLowerCase() === normMobile)
      ) ||
      null;

    const resolvedHospitalId =
      fallbackApt?.hospitalId ||
      matchedPatient.hospitalId ||
      (portalMode === 'hospital' ? selectedHospital?.id : '') ||
      '';

    setEditingBookingAppointment(null);
    setBookingInitialMobile(matchedPatient.mobile || fallbackApt?.patientMobile || '');
    setBookingRevisitContext({
      patientId: matchedPatient.patientId,
      patientRecordId: matchedPatient.id,
      previousAppointmentId: fallbackApt?.id || '',
      patientName: matchedPatient.name,
    });
    setBookingInitialPrefill({
      hospitalId: resolvedHospitalId,
      patientName: matchedPatient.name,
      patientMobile: matchedPatient.mobile || fallbackApt?.patientMobile || '',
      chiefComplaint:
        fallbackApt?.chiefComplaint ||
        matchedPatient.condition ||
        matchedPatient.medicalHistory ||
        '',
      doctorName: fallbackApt?.doctorName || matchedPatient.assignedDoctor || '',
      department: fallbackApt?.department || '',
      bookingSource:
        fallbackApt?.bookingSource || matchedPatient.howDidYouHearAboutUs || 'Others',
      sourceDetails: fallbackApt?.sourceDetails || matchedPatient.sourceDetails || '',
      remarks: fallbackApt?.sourceDetails || matchedPatient.sourceDetails || '',
      appointmentDate: '',
      appointmentTime: '',
    });
    setBookingModalOpen(true);
  };

  const openRevisitArrivedForPatient = (row: MasterAdminPatientRow) => {
    if (
      !currentUser ||
      (!canRegisterPatientArrival(currentUser.role) && currentUser.role !== 'sales')
    ) {
      notify('error', 'Access Restricted', 'Your role cannot register patient arrivals.');
      return;
    }
    const normMobile = (row.patientMobile || '').trim().toLowerCase();
    const matchedPatient =
      patients.find(
        (p) =>
          (row.patientId && p.patientId === row.patientId) ||
          (normMobile && (p.mobile || '').trim().toLowerCase() === normMobile)
      ) ||
      row.patient ||
      null;

    const resolvedAge = matchedPatient?.age ?? row.appointment?.age ?? null;
    const resolvedGender = matchedPatient?.gender || row.appointment?.gender || '';
    const revisitId = `REV-${Math.floor(1000 + Math.random() * 9000)}`;
    const revisitApt: Appointment = {
      id: 'apt-rev-' + Date.now(),
      hospitalId: row.hospitalId || selectedHospital?.id || hospitals[0]?.id || '',
      patientId: matchedPatient?.patientId || row.patientId,
      patientName: matchedPatient?.name || row.patientName,
      patientMobile: matchedPatient?.mobile || row.patientMobile,
      age: resolvedAge,
      gender: resolvedGender,
      department: row.appointment?.department || '',
      doctorName: row.appointment?.doctorName || matchedPatient?.assignedDoctor || '',
      appointmentDate: getLocalIsoDate(),
      appointmentTime: new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
      bookingSource:
        row.appointment?.bookingSource ||
        matchedPatient?.howDidYouHearAboutUs ||
        row.source ||
        'Walk-in',
      sourceDetails:
        row.appointment?.sourceDetails ||
        matchedPatient?.sourceDetails ||
        '',
      occupation: matchedPatient?.occupation || row.appointment?.occupation || '',
      hasInsurance: matchedPatient?.hasInsurance || row.appointment?.hasInsurance || 'No',
      insuranceCompany:
        matchedPatient?.insuranceCompany || row.appointment?.insuranceCompany || '',
      status: 'Scheduled',
      isRevisit: true,
      visitType: 'Revisit',
      revisitReferenceId: revisitId,
      previousAppointmentId: row.appointment?.id || row.appointmentId || '',
      chiefComplaint:
        row.appointment?.chiefComplaint ||
        matchedPatient?.condition ||
        matchedPatient?.medicalHistory ||
        '',
      remarks: `Revisit registration (Ref ID: ${revisitId})`,
      followUpDate: '',
      surgeryDate: '',
      surgeryName: '',
      surgeonName: '',
      statusHistory: [],
      createdAt: new Date().toISOString(),
    };
    setRegistrationTargetAppointment(revisitApt);
    setRegistrationModalOpen(true);
  };

  const openRevisitForAppointment = (apt: Appointment) => {
    openRevisitForPatient(null, apt);
  };

  const openEditAppointment = (apt: Appointment) => {
    if (!currentUser || !canUserEditAppointment(currentUser, apt)) {
      notify(
        'error',
        'Permission Denied',
        'You do not have permission to edit this appointment record.'
      );
      return;
    }
    setBookingRevisitContext(null);
    setBookingInitialPrefill(null);
    setBookingInitialMobile('');
    setEditingBookingAppointment(apt);
    setBookingModalOpen(true);
  };

  const openRegistryDetails = (
    pat: Patient | null,
    apt: Appointment | null,
    context: 'arrived-patient' | 'registry' = 'registry'
  ) => {
    setDetailsReadOnly(false);
    setDetailsEditContext(context);
    setSelectedAppointment(apt);
    setDetailsTargetPatient(pat);
    setDetailsModalOpen(true);
  };

  const openGlobalDirectoryDetails = (pat: Patient, apt: Appointment | null) => {
    setDetailsReadOnly(true);
    setDetailsEditContext('registry');
    setSelectedAppointment(apt);
    setDetailsTargetPatient(pat);
    setDetailsModalOpen(true);
  };

  const openGlobalDirectoryHistory = (pat: Patient) => {
    void handleViewPatientHistory(pat, { readOnly: false });
  };

  const openEditRegistryRecord = (
    mode: 'appointment' | 'patient',
    pat: Patient | null,
    apt: Appointment | null,
    context: 'arrived-patient' | 'registry' = 'registry'
  ) => {
    if (!currentUser) return;
    if (mode === 'appointment' && apt) {
      if (!canUserEditAppointment(currentUser, apt)) {
        notify(
          'error',
          'Permission Denied',
          'You do not have permission to edit this appointment record.'
        );
        return;
      }
    } else if (pat) {
      const linked = appointments.filter(
        (a) =>
          (pat.patientId && a.patientId === pat.patientId) ||
          (pat.mobile && a.patientMobile === pat.mobile)
      );
      const effectiveLinked = linked.length > 0 ? linked : apt ? [apt] : [];
      if (!canUserEditPatientRecord(currentUser, pat, effectiveLinked)) {
        notify(
          'error',
          'Permission Denied',
          'You do not have permission to edit this patient record.'
        );
        return;
      }
    }
    setEditMode(mode);
    setEditContext(context);
    setEditTargetAppointment(apt);
    setEditTargetPatient(pat);
    setEditModalOpen(true);
  };

  const openPatientNotesModal = useCallback(
    (payload: {
      appointment?: Appointment | null;
      patient?: Patient | null;
      followUp?: FollowUpRecord | null;
    }) => {
      const target = resolvePatientNoteTarget({
        appointment: payload.appointment,
        patient: payload.patient,
        followUp: payload.followUp,
        appointments,
        patients,
      });
      setPatientNotesTarget(target);
      setPatientNotesModalOpen(true);
    },
    [appointments, patients]
  );

  const scopedHospitalAppointments = useMemo(() => {
    if (portalMode === 'hospital' && selectedHospital) {
      return appointments.filter((a) => a.hospitalId === selectedHospital.id);
    }
    return appointments;
  }, [portalMode, selectedHospital, appointments]);

  const scopedHospitalFollowUps = useMemo(() => {
    if (portalMode === 'hospital' && selectedHospital) {
      return followUps.filter((f) => f.hospitalId === selectedHospital.id);
    }
    return followUps;
  }, [portalMode, selectedHospital, followUps]);

  const todayIsoDate = getLocalIsoDate(nowTick);

  const pendingBadgeCount = useMemo(() => {
    const synced = resolveSynchronizedFollowUpRecords(
      scopedHospitalFollowUps,
      scopedHospitalAppointments,
      {
        scopedHospitalId: portalMode === 'hospital' ? selectedHospital?.id : undefined,
        todayDate: todayIsoDate,
      }
    );
    return organizeFollowUpsDashboard(synced, todayIsoDate).counts.actionableTotal;
  }, [
    scopedHospitalFollowUps,
    scopedHospitalAppointments,
    portalMode,
    selectedHospital?.id,
    todayIsoDate,
  ]);

  const salesStageFollowUpCounts = useMemo(() => {
    if (currentUser?.role !== 'sales' && currentUser?.role !== 'admin') {
      return {
        'package-followup': 0,
        'surgery-recommended-followup': 0,
        followup: 0,
        total: 0,
      };
    }
    return getSynchronizedStageFollowUpCounts(followUps, appointments, todayIsoDate);
  }, [currentUser?.role, followUps, appointments, todayIsoDate]);

  const totalPendingFollowUps = useMemo(() => {
    if (!currentUser) return 0;
    if (currentUser.role === 'sales' || currentUser.role === 'admin') return salesStageFollowUpCounts.total;
    if (currentUser.role === 'front_desk' || currentUser.role === 'hospital_admin') return pendingBadgeCount;
    return pendingBadgeCount;
  }, [currentUser, salesStageFollowUpCounts.total, pendingBadgeCount]);

  const pendingArrivalTasks = useMemo(() => {
    const todayIso = getLocalIsoDate(nowTick);
    const arrivedTasks = computePendingArrivalTasks(
      appointments,
      currentUser,
      hospitals,
      patients,
      todayIso,
      selectedHospital?.id
    );

    if (currentUser?.role === 'sales') {
      const salesTodayScheduled = getSalesTodayPendingTasks(appointments, currentUser, todayIso);
      const scheduledTaskItems = salesTodayScheduled.map((apt) => {
        const hospName = resolveHospitalName(apt.hospitalId, hospitals);
        const linkedPatient =
          patients.find(
            (p) =>
              (apt.patientId && (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
              (apt.patientMobile &&
                p.mobile.trim().toLowerCase() === apt.patientMobile.trim().toLowerCase())
          ) || null;
        const source = resolveRecordSource(apt, linkedPatient, appointments);
        const visitType = getAppointmentVisitType(apt, appointments, linkedPatient);
        const bookedBy = formatBookedByDisplay(
          apt,
          appointments,
          hospitals,
          linkedPatient,
          currentUser?.role
        );
        const treatment =
          String(apt.chiefComplaint || '').trim() ||
          String(apt.surgeryName || '').trim() ||
          String(apt.department || '').trim() ||
          '—';
        return {
          id: apt.id,
          appointment: apt,
          patientId: apt.patientId || linkedPatient?.caseNumber || linkedPatient?.patientId || apt.id,
          patientName: apt.patientName || 'Unnamed Patient',
          patientMobile: apt.patientMobile || '—',
          hospitalId: apt.hospitalId,
          hospitalName: hospName,
          treatment,
          appointmentDate: apt.appointmentDate || '—',
          appointmentTime: apt.appointmentTime || '—',
          source,
          visitType,
          bookedBy,
          currentStatus: getActualAppointmentStatus(apt),
        };
      });

      const seen = new Set<string>();
      const combined: typeof arrivedTasks = [];
      for (const t of [...scheduledTaskItems, ...arrivedTasks]) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          combined.push(t);
        }
      }
      return combined;
    }

    return arrivedTasks;
  }, [appointments, currentUser, hospitals, patients, nowTick, selectedHospital?.id]);

  const visibleSidebarGroups = useMemo(() => {
    if (!currentUser) return [];
    if (portalMode === 'admin') {
      if (currentUser.role === 'sales') {
        const salesGroups: SidebarNavGroup[] = [
          {
            heading: 'Sales Workspace',
            items: [
              { id: 'hospital-directory', label: 'Hospital Directory', icon: Building2 },
              { id: 'global-patient-directory', label: 'Global Patient Directory', icon: Users },
              { id: 'appointments', label: 'Appointments', icon: Calendar },
              { id: 'arrived-patients', label: 'Arrived Patients', icon: UserCheck },
              {
                id: 'package-followup',
                label: 'Package Follow-up',
                icon: ClipboardList,
                badge: salesStageFollowUpCounts['package-followup'],
                badgeTone: 'red',
              },
              {
                id: 'surgery-recommended-followup',
                label: 'Surgery Recommended Follow-up',
                icon: Stethoscope,
                badge: salesStageFollowUpCounts['surgery-recommended-followup'],
                badgeTone: 'red',
              },
              {
                id: 'followup',
                label: 'Follow-up',
                icon: PhoneCall,
                badge: salesStageFollowUpCounts.followup,
                badgeTone: 'red',
              },
            ],
          },
        ];
        return salesGroups;
      }
      return buildAdminGroups(
        salesStageFollowUpCounts['package-followup'],
        salesStageFollowUpCounts['surgery-recommended-followup'],
        salesStageFollowUpCounts.followup
      )
        .map((group) => ({
          ...group,
          items: group.items.filter((item) =>
            canAccessAdminTab(currentUser.role, item.id as AdminTab)
          ),
        }))
        .filter((group) => group.items.length > 0);
    }

    if (currentUser.role === 'front_desk') {
      const frontDeskGroups: SidebarNavGroup[] = [
        {
          heading: 'Front Office',
          items: [
            { id: 'appointments', label: 'Appointments', icon: Calendar },
            { id: 'arrived-patients', label: 'Arrived Patients', icon: UserCheck },
            { id: 'global-patient-registry', label: 'Global Patient Registry', icon: Database },
            {
              id: 'pending-followup',
              label: 'Pending Follow-Up',
              icon: PhoneCall,
              badge: pendingBadgeCount,
              pulseAlert: pendingBadgeCount > 0,
            },
          ],
        },
      ];
      return frontDeskGroups;
    }

    return buildHospitalGroups(pendingBadgeCount)
      .map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          canAccessHospitalTab(currentUser.role, item.id as HospitalTab)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [
    currentUser,
    portalMode,
    pendingBadgeCount,
    salesStageFollowUpCounts,
  ]);

  if (!currentUser || portalMode === 'login') {
    return (
      <>
        <LoginPortal
          checkingSession={checkingSession}
          onAuthenticated={({ user, hospital, token }) => {
            setAuthToken(token ?? null);
            setCurrentUser(user);
            const resolvedHosp = user?.role === 'front_desk' && user.hospitalId
              ? hospitals.find((h) => h.id === user.hospitalId) || hospital
              : hospital;
            setSelectedHospital(resolvedHosp || null);
            const nextAdminTab = getDefaultAdminTabForRole(user.role);
            const nextHospitalTab = getDefaultHospitalTabForRole(user.role);
            setAdminTab(nextAdminTab);
            setHospitalTab(nextHospitalTab);
            window.history.pushState(null, '', getDefaultPathForRole(user.role));
            if (user.role === 'hospital_admin') {
              setTodayConfirmationModalOpen(true);
            }
          }}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const resolvedActiveAdminTab = canAccessAdminTab(currentUser.role, adminTab)
    ? adminTab
    : getDefaultAdminTabForRole(currentUser.role);
  const resolvedActiveHospitalTab = canAccessHospitalTab(currentUser.role, hospitalTab)
    ? hospitalTab
    : getDefaultHospitalTabForRole(currentUser.role);
  const isPendingFollowUpActive =
    (portalMode === 'hospital' && resolvedActiveHospitalTab === 'pending-followup') ||
    (portalMode === 'admin' &&
      (resolvedActiveAdminTab === 'package-followup' ||
        resolvedActiveAdminTab === 'surgery-recommended-followup' ||
        resolvedActiveAdminTab === 'followup'));

  const currentPageTitle =
    portalMode === 'admin'
      ? currentUser.role === 'sales' && resolvedActiveAdminTab === 'appointments'
        ? 'Appointments'
        : ADMIN_TITLES[resolvedActiveAdminTab]
      : HOSPITAL_TITLES[resolvedActiveHospitalTab];

  const formattedToday = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const resolvedHistoryPatient = selectedPatientHistory
    ? patients.find(
        (p) =>
          p.id === selectedPatientHistory.id ||
          p.patientId === selectedPatientHistory.patientId
      ) || selectedPatientHistory
    : null;

  const canRevisitHistoryPatient =
    Boolean(resolvedHistoryPatient) &&
    canBookAppointment(currentUser.role) &&
    (currentUser.role !== 'sales' ||
      appointments.some(
        (a) =>
          a.patientId === resolvedHistoryPatient?.patientId ||
          a.patientMobile === resolvedHistoryPatient?.mobile
      ));

  const canEditDetailsTarget = (() => {
    if (selectedAppointment) {
      return canUserEditAppointment(currentUser, selectedAppointment);
    }
    if (detailsTargetPatient) {
      const linked = appointments.filter(
        (a) =>
          (detailsTargetPatient.patientId && a.patientId === detailsTargetPatient.patientId) ||
          (detailsTargetPatient.mobile && a.patientMobile === detailsTargetPatient.mobile)
      );
      return canUserEditPatientRecord(currentUser, detailsTargetPatient, linked);
    }
    return false;
  })();

  return (
    <div className="min-h-screen bg-[#f5f7fb] text-slate-900 flex overflow-x-clip">
      {/* Persistent Collapsible Sidebar */}
      <Sidebar
        brandTitle="Acquire HMS"
        portalSubtitle={
          portalMode === 'admin'
            ? currentUser.role === 'sales'
              ? 'Sales Workspace'
              : 'Master Admin'
            : selectedHospital?.name || 'Hospital Portal'
        }
        groups={visibleSidebarGroups}
        activeTab={portalMode === 'admin' ? resolvedActiveAdminTab : resolvedActiveHospitalTab}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        userSummary={{
          name: currentUser.name,
          roleLabel: ROLE_LABELS[currentUser.role],
        }}
        onSelectTab={(id) => {
          if (portalMode === 'admin') {
            handleSelectAdminTab(id as AdminTab);
          } else {
            handleSelectHospitalTab(id as HospitalTab);
          }
        }}
        onToggleCollapse={toggleSidebar}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSwitchPortal={handleSignOut}
      />

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Bar */}
        <header className="no-print sticky top-0 z-30 min-h-[64px] sm:min-h-[72px] bg-white/95 backdrop-blur-sm border-b border-slate-200/90 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 sm:gap-5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileMenuOpen(true);
                } else {
                  toggleSidebar();
                }
              }}
              aria-label={sidebarCollapsed ? "Expand navigation sidebar" : "Open navigation menu"}
              aria-current={isPendingFollowUpActive ? 'page' : undefined}
              data-followup-active={isPendingFollowUpActive ? 'true' : 'false'}
              title={
                isPendingFollowUpActive
                  ? sidebarCollapsed
                    ? `${currentUser.role === 'sales' ? currentPageTitle : 'Pending Follow-Up'} active · Click to expand sidebar`
                    : `${currentUser.role === 'sales' ? currentPageTitle : 'Pending Follow-Up'} active · Menu`
                  : sidebarCollapsed
                    ? 'Expand sidebar'
                    : 'Menu'
              }
              className={`p-2 -ml-1 rounded-lg transition-colors cursor-pointer shrink-0 relative ${
                isPendingFollowUpActive
                  ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-xs ring-2 ring-blue-200'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-blue-700'
              } ${sidebarCollapsed ? 'block' : 'lg:hidden'}`}
            >
              <Menu className="w-5 h-5" />
              {isPendingFollowUpActive && (
                <span
                  data-testid="hamburger-followup-active-indicator"
                  aria-label={`${currentUser.role === 'sales' ? currentPageTitle : 'Pending Follow-Up'} active page`}
                  className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-white"
                />
              )}
              {totalPendingFollowUps > 0 && (
                <span
                  data-testid="hamburger-followup-badge"
                  className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums flex items-center justify-center shadow-xs ring-2 ring-white"
                >
                  {totalPendingFollowUps}
                </span>
              )}
              {sidebarCollapsed && totalPendingFollowUps === 0 && pendingArrivalTasks.length > 0 && (
                <span
                  data-testid="collapsed-sidebar-pending-dot"
                  aria-label={`${pendingArrivalTasks.length} arrived patients pending status update`}
                  className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold tabular-nums flex items-center justify-center shadow-xs ring-2 ring-white"
                >
                  {pendingArrivalTasks.length}
                </span>
              )}
            </button>

            <AcquireLogo
              className={`${
                sidebarCollapsed ? 'block' : 'lg:hidden'
              } h-7 sm:h-8 w-auto max-w-[104px] shrink-0`}
            />

            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[17px] sm:text-[20px] font-bold text-slate-900 tracking-tight leading-tight truncate">
                {currentPageTitle}
              </h1>
              {portalMode === 'hospital' && resolvedActiveHospitalTab === 'overview' && (
                <p className="hidden sm:block text-xs text-slate-500 mt-0.5 truncate">
                  Monitor daily appointments, patient arrivals, and hospital activity.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 mr-1">
              <span
                data-testid="logged-in-role-badge"
                className="inline-flex items-center gap-1.5 font-medium text-slate-600 whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{ROLE_LABELS[currentUser.role]}</span>
              </span>

              {portalMode === 'hospital' && selectedHospital && (
                <>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span
                    data-testid="logged-in-hospital-badge"
                    title={selectedHospital.name}
                    className="inline-flex items-center gap-1.5 font-semibold text-slate-800 max-w-[200px] whitespace-nowrap"
                  >
                    <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="truncate">{selectedHospital.name}</span>
                  </span>
                </>
              )}

              <span aria-hidden="true" className="hidden xl:inline text-slate-300">·</span>
              <span className="hidden xl:inline-flex items-center gap-1.5 text-slate-500 tabular-nums whitespace-nowrap">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>{formattedToday}</span>
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingTasksModalOpen(true)}
                aria-label="Pending Tasks"
                aria-pressed={pendingTasksModalOpen}
                data-active={pendingTasksModalOpen ? 'true' : 'false'}
                title="Pending Tasks (Arrived Patients Awaiting Status Update)"
                data-testid="header-pending-tasks-button"
                className={`relative inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 sm:px-3.5 text-xs sm:text-sm font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  pendingTasksModalOpen
                    ? 'bg-blue-600 border border-blue-600 text-white shadow-sm ring-2 ring-blue-300'
                    : pendingArrivalTasks.length > 0
                    ? 'bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100 shadow-xs ring-2 ring-amber-400/30'
                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <ClipboardList
                  className={`w-4 h-4 shrink-0 ${
                    pendingTasksModalOpen
                      ? 'text-white'
                      : pendingArrivalTasks.length > 0
                      ? 'text-amber-600'
                      : 'text-slate-500'
                  }`}
                />
                <span>Pending Tasks</span>
                {pendingArrivalTasks.length > 0 && (
                  <span
                    data-testid="header-pending-tasks-badge"
                    className={`ml-1 px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums ${
                      pendingTasksModalOpen
                        ? 'bg-white text-blue-700'
                        : 'bg-amber-600 text-white animate-pulse'
                    }`}
                  >
                    {pendingArrivalTasks.length}
                  </span>
                )}
              </button>

              {canRegisterPatientArrival(currentUser.role) && (
                <button
                  type="button"
                  onClick={() => {
                    setRegistrationTargetAppointment(null);
                    setRegistrationModalOpen(true);
                  }}
                  aria-label="Register"
                  title="Patient Registration"
                  data-testid="header-register-button"
                  className="inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 sm:px-3.5 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 shrink-0 text-teal-600" />
                  <span>Register</span>
                </button>
              )}

              {canBookAppointment(currentUser.role) && (
                <button
                  type="button"
                  onClick={() => openBooking()}
                  aria-label="Book Appointment"
                  data-testid="header-book-appointment-button"
                  className="inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Book</span>
                  <span className="hidden sm:inline">Book Appointment</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Active Dashboard View */}
        <main className="flex-1 min-w-0 p-3.5 sm:p-6 max-w-[1440px] w-full mx-auto">
          {portalMode === 'admin' ? (
            <AdminDashboard
              currentUser={currentUser}
              activeTab={resolvedActiveAdminTab}
              onChangeTab={handleSelectAdminTab}
              hospitals={hospitals}
              departments={departments}
              doctors={doctors}
              patients={patients}
              appointments={appointments}
              followUps={followUps}
              followUpStaff={followUpStaff}
              stats={stats}
              loading={loading}
              onOpenBooking={openBooking}
              onOpenDirectoryBooking={openBookingWithPrefill}
              onOpenNewHospital={() => {
                if (currentUser.role !== 'admin') return;
                setEditingHospital(null);
                setHospitalModalOpen(true);
              }}
              onEditHospital={(hosp) => {
                if (currentUser.role !== 'admin') return;
                setEditingHospital(hosp);
                setHospitalModalOpen(true);
              }}
              onChangeHospitalStatus={handleChangeHospitalStatus}
              onDeleteHospital={handleDeleteHospital}
              onEnterHospitalPortal={() => {
                notify(
                  'info',
                  'Role-Separated Portals',
                  'Hospital Dashboards are accessed by signing in with a Hospital Admin or Front Desk account.'
                );
              }}
              onManageTreatments={(hosp) => {
                if (!canManageTreatments(currentUser.role)) return;
                setTreatmentsTargetHospital(hosp);
                setTreatmentsModalOpen(true);
              }}
              onOpenStatusModal={(apt, targetStatus) => {
                setSelectedAppointment(apt);
                setStatusModalTargetStatus(targetStatus ?? null);
                setStatusModalAllowedStatuses(null);
                setStatusModalOpen(true);
              }}
              onViewAppointmentDetails={(apt) => {
                setDetailsReadOnly(false);
                setDetailsTargetPatient(null);
                setSelectedAppointment(apt);
                setDetailsModalOpen(true);
              }}
              onEditAppointment={openEditAppointment}
              onViewPatientHistory={(pat) => handleViewPatientHistory(pat, { readOnly: false })}
              onViewRegistryDetails={openRegistryDetails}
              onViewGlobalDirectoryDetails={openGlobalDirectoryDetails}
              onViewGlobalDirectoryHistory={openGlobalDirectoryHistory}
              onEditRegistryRecord={openEditRegistryRecord}
              registryRefreshKey={registryRefreshKey}
              onQuickArrival={handleQuickArrival}
              onCancelAppointment={handleCancelAppointment}
              onRescheduleAppointment={openReschedule}
              onMarkNotArrived={openNotArrived}
              onScheduleRevisit={openRevisitForPatient}
              onOpenRevisitSearch={() => setRevisitSearchModalOpen(true)}
              onOpenAddDoctor={() => {
                if (canAddDoctor(currentUser.role)) {
                  setEditingDoctor(null);
                  setDoctorModalOpen(true);
                }
              }}
              onEditDoctor={(doc) => {
                if (canManageDoctors(currentUser.role)) {
                  setEditingDoctor(doc);
                  setDoctorModalOpen(true);
                }
              }}
              onAddFollowUp={(apt) => {
                setSalesFollowUpTarget(apt);
                setSalesFollowUpMode('add');
                setSalesFollowUpModalOpen(true);
              }}
              onEditFollowUp={(apt) => {
                setSalesFollowUpTarget(apt);
                setSalesFollowUpMode('edit');
                setSalesFollowUpModalOpen(true);
              }}
              onCompleteFollowUp={(apt) => {
                setSalesFollowUpTarget(apt);
                setSalesFollowUpMode('complete');
                setSalesFollowUpModalOpen(true);
              }}
              onAddStageFollowUpNote={(apt, linkedFollowUp) => {
                setStageNoteTarget(apt);
                setStageNoteLinkedFollowUp(linkedFollowUp);
                setStageNoteModalOpen(true);
              }}
              onOpenNextStageStatusModal={(apt) => {
                const currentStage = getActualAppointmentStatus(apt);
                setSelectedAppointment(apt);
                setStatusModalTargetStatus(null);
                setStatusModalAllowedStatuses(
                  getValidNextStageStatuses(currentStage, currentUser.role)
                );
                setStatusModalOpen(true);
              }}
              onExportCSV={handleExportCSV}
              onRefreshData={() => fetchAllData(false)}
              onHospitalProfileUpdated={async (updatedHospital) => {
                setHospitals((prev) =>
                  prev.map((h) => (h.id === updatedHospital.id ? updatedHospital : h))
                );
                setSelectedHospital((prev) =>
                  prev && prev.id === updatedHospital.id ? updatedHospital : prev
                );
                await fetchAllData(true);
              }}
              onNotify={notify}
              onRevisitArrived={openRevisitArrivedForPatient}
              onScheduleRevisitBooking={openRevisitScheduleInBookingModal}
              onAddPatientNote={openPatientNotesModal}
              reportsTriggerKey={reportsTriggerKey}
            />
          ) : (
            selectedHospital && (
              <HospitalDashboard
                currentUser={currentUser}
                activeTab={resolvedActiveHospitalTab}
                onChangeTab={handleSelectHospitalTab}
                hospital={selectedHospital}
                hospitals={hospitals}
                departments={departments}
                doctors={doctors}
                patients={patients}
                appointments={appointments}
                followUps={followUps}
                followUpStaff={followUpStaff}
                stats={stats}
                loading={loading}
                onOpenBooking={openBooking}
                onOpenStatusModal={(apt, targetStatus) => {
                  setSelectedAppointment(apt);
                  setStatusModalTargetStatus(targetStatus ?? null);
                  setStatusModalOpen(true);
                }}
                onViewAppointmentDetails={(apt) => {
                  setDetailsReadOnly(false);
                  setDetailsTargetPatient(null);
                  setSelectedAppointment(apt);
                  setDetailsModalOpen(true);
                }}
                onEditAppointment={openEditAppointment}
                onViewPatientHistory={(pat) => handleViewPatientHistory(pat, { readOnly: false })}
                onViewRegistryDetails={openRegistryDetails}
                onEditRegistryRecord={openEditRegistryRecord}
                registryRefreshKey={registryRefreshKey}
                onQuickArrival={handleQuickArrival}
                onCancelAppointment={handleCancelAppointment}
                onOpenTodayConfirmationPopup={() => {
                  if (currentUser.role === 'hospital_admin') {
                    setTodayConfirmationModalOpen(true);
                  }
                }}
                onRescheduleAppointment={openReschedule}
                onMarkNotConfirmed={openNotConfirmed}
                onMarkNotArrived={openNotArrived}
                onScheduleRevisit={openRevisitScheduleInBookingModal}
                onRefreshData={fetchAllData}
                onNotify={notify}
                onOpenAddDoctor={() => {
                  if (canAddDoctor(currentUser.role)) {
                    setEditingDoctor(null);
                    setDoctorModalOpen(true);
                  }
                }}
                onEditDoctor={(doc) => {
                  if (canManageDoctors(currentUser.role)) {
                    setEditingDoctor(doc);
                    setDoctorModalOpen(true);
                  }
                }}
                onManageTreatments={(hosp) => {
                  if (canViewTreatments(currentUser.role)) {
                    setTreatmentsTargetHospital(hosp);
                    setTreatmentsModalOpen(true);
                  }
                }}
                onOpenDoctorAvailability={(doc) => {
                  if (currentUser.role === 'hospital_admin') {
                    setAvailabilityTargetDoctor(doc);
                    setAvailabilityModalOpen(true);
                  }
                }}
                onExportCSV={handleExportCSV}
                onRevisitArrived={openRevisitArrivedForPatient}
                onHospitalProfileUpdated={async (updatedHospital) => {
                  setSelectedHospital(updatedHospital);
                  setHospitals((prev) =>
                    prev.map((h) => (h.id === updatedHospital.id ? updatedHospital : h))
                  );
                  await fetchAllData(true);
                }}
                onAddPatientNote={openPatientNotesModal}
              />
            )
          )}
        </main>
      </div>

      {/* Modals */}
      {(canBookAppointment(currentUser.role) || Boolean(editingBookingAppointment)) && (
        <BookingModal
          open={bookingModalOpen}
          role={portalMode}
          selectedHospital={selectedHospital}
          hospitals={hospitals}
          doctors={doctors}
          patients={patients}
          existingAppointments={appointments}
          initialMobile={bookingInitialMobile}
          initialPrefill={bookingInitialPrefill}
          revisitContext={bookingRevisitContext}
          editingAppointment={editingBookingAppointment}
          onClose={() => {
            setBookingModalOpen(false);
            setBookingInitialMobile('');
            setBookingInitialPrefill(null);
            setBookingRevisitContext(null);
            setEditingBookingAppointment(null);
          }}
          onSuccess={async () => {
            await fetchAllData();
            setRegistryRefreshKey((k) => k + 1);
          }}
          onNotify={notify}
        />
      )}

      {currentUser.role === 'admin' && (
        <HospitalModal
          open={hospitalModalOpen}
          editingHospital={editingHospital}
          onClose={() => {
            setHospitalModalOpen(false);
            setEditingHospital(null);
          }}
          onSuccess={fetchAllData}
          onNotify={notify}
        />
      )}

      <StatusModal
        open={statusModalOpen}
        appointment={selectedAppointment}
        targetStatus={statusModalTargetStatus}
        allowedStatuses={statusModalAllowedStatuses}
        role={portalMode}
        selectedHospital={selectedHospital}
        hideArrivedOption={false}
        onClose={() => {
          setStatusModalOpen(false);
          setStatusModalTargetStatus(null);
          setStatusModalAllowedStatuses(null);
        }}
        onRequireRegistration={
          canRegisterAppointmentArrival(currentUser.role)
            ? (apt) => {
                setStatusModalOpen(false);
                setRegistrationTargetAppointment(apt);
                setRegistrationModalOpen(true);
              }
            : undefined
        }
        onRequireRevisit={(apt) => {
          setStatusModalOpen(false);
          openRevisitForAppointment(apt);
        }}
        onSuccess={async () => {
          await fetchAllData();
          setRegistryRefreshKey((k) => k + 1);
        }}
        onNotify={notify}
      />

      {canBookAppointment(currentUser.role) && (
        <RevisitModal
          open={revisitModalOpen}
          patient={revisitTargetPatient}
          sourceAppointment={revisitSourceAppointment}
          role={portalMode}
          userName={currentUser.name}
          isSales={currentUser.role === 'sales'}
          selectedHospital={selectedHospital}
          hospitals={hospitals}
          doctors={doctors}
          existingAppointments={appointments}
          onClose={() => {
            setRevisitModalOpen(false);
            setRevisitTargetPatient(null);
            setRevisitSourceAppointment(null);
          }}
          onSuccess={async () => {
            await fetchAllData();
            setRegistryRefreshKey((k) => k + 1);
          }}
          onNotify={notify}
        />
      )}

      {currentUser.role === 'sales' && (
        <PatientRevisitSearchModal
          open={revisitSearchModalOpen}
          patients={patients}
          appointments={appointments}
          hospitals={hospitals}
          onClose={() => setRevisitSearchModalOpen(false)}
          onBookRevisit={(patient, sourceApt) => {
            setRevisitSearchModalOpen(false);
            openRevisitForPatient(patient, sourceApt);
          }}
          onViewFullHistory={(patient) => {
            handleViewPatientHistory(patient);
          }}
        />
      )}

      {(canRegisterPatientArrival(currentUser.role) ||
        (currentUser.role === 'sales' && Boolean(registrationTargetAppointment))) && (
        <PatientRegistrationModal
          open={registrationModalOpen}
          appointment={registrationTargetAppointment}
          appointments={appointments}
          patients={patients}
          doctors={doctors}
          hospitals={hospitals}
          role={portalMode}
          selectedHospital={selectedHospital}
          onClose={() => {
            setRegistrationModalOpen(false);
            setRegistrationTargetAppointment(null);
          }}
          onSuccess={async () => {
            await fetchAllData();
            setRegistryRefreshKey((k) => k + 1);
          }}
          onNotify={notify}
        />
      )}

      <AppointmentDetailsModal
        open={detailsModalOpen}
        appointment={selectedAppointment}
        patient={detailsTargetPatient}
        patients={patients}
        appointments={appointments}
        hospitals={hospitals}
        canEdit={!detailsReadOnly && canEditDetailsTarget}
        onClose={() => {
          setDetailsModalOpen(false);
          setDetailsTargetPatient(null);
          setDetailsReadOnly(false);
          setDetailsEditContext('registry');
        }}
        onUpdateStatus={
          detailsReadOnly
            ? undefined
            : (apt) => {
                setSelectedAppointment(apt);
                setStatusModalTargetStatus(null);
                setStatusModalAllowedStatuses(null);
                setStatusModalOpen(true);
              }
        }
        onEditRecord={
          detailsReadOnly
            ? undefined
            : ({ appointment: apt, patient: pat }) => {
                const openedFromAppointment = !detailsTargetPatient && Boolean(apt);
                const nextEditContext = detailsEditContext;
                setDetailsModalOpen(false);
                if (openedFromAppointment && apt) {
                  openEditAppointment(apt);
                } else {
                  openEditRegistryRecord(
                    apt ? 'appointment' : 'patient',
                    pat || detailsTargetPatient,
                    apt,
                    nextEditContext
                  );
                }
              }
        }
      />

      <EditRecordModal
        open={editModalOpen}
        mode={editMode}
        editContext={editContext}
        currentUserRole={currentUser?.role}
        appointment={editTargetAppointment}
        patient={editTargetPatient}
        hospitals={hospitals}
        doctors={doctors}
        existingAppointments={appointments}
        onClose={() => {
          setEditModalOpen(false);
          setEditContext('registry');
          setEditTargetAppointment(null);
          setEditTargetPatient(null);
        }}
        onSuccess={async () => {
          await fetchAllData();
          setRegistryRefreshKey((k) => k + 1);
        }}
        onNotify={notify}
      />

      <SalesFollowUpModal
        open={salesFollowUpModalOpen}
        mode={salesFollowUpMode}
        appointment={salesFollowUpTarget}
        hospitals={hospitals}
        onClose={() => {
          setSalesFollowUpModalOpen(false);
          setSalesFollowUpTarget(null);
        }}
        onSuccess={async () => {
          await fetchAllData();
          setRegistryRefreshKey((k) => k + 1);
        }}
        onNotify={notify}
      />

      <SalesStageNoteModal
        open={stageNoteModalOpen}
        appointment={stageNoteTarget}
        followUpRecord={stageNoteLinkedFollowUp}
        onClose={() => {
          setStageNoteModalOpen(false);
          setStageNoteTarget(null);
          setStageNoteLinkedFollowUp(null);
        }}
        onSuccess={async () => {
          await fetchAllData();
          setRegistryRefreshKey((k) => k + 1);
          if (historyModalOpen && selectedPatientHistory) {
            void handleViewPatientHistory(selectedPatientHistory, { readOnly: historyReadOnly });
          }
        }}
        onNotify={notify}
      />

      <PatientHistoryModal
        open={historyModalOpen}
        patient={resolvedHistoryPatient}
        appointments={appointments}
        overrideAppointments={historyOverrideAppointments}
        followUps={historyOverrideFollowUps ?? followUps}
        patientNotes={historyOverridePatientNotes}
        loading={historyLoading}
        hospitals={hospitals}
        onClose={() => {
          setHistoryModalOpen(false);
          setHistoryReadOnly(false);
          setHistoryOverrideAppointments(null);
          setHistoryOverrideFollowUps(null);
          setHistoryOverridePatientNotes([]);
        }}
        onScheduleRevisit={
          !historyReadOnly && canRevisitHistoryPatient
            ? (pat) => {
                setHistoryModalOpen(false);
                openRevisitForPatient(pat);
              }
            : undefined
        }
        onAddNote={
          !historyReadOnly && resolvedHistoryPatient
            ? (pat) => {
                const latestApt =
                  (historyOverrideAppointments && historyOverrideAppointments[0]) || null;
                openPatientNotesModal({ patient: pat, appointment: latestApt });
              }
            : undefined
        }
      />

      {(canAddDoctor(currentUser.role) ||
        (canManageDoctors(currentUser.role) && Boolean(editingDoctor))) && (
        <DoctorModal
          open={doctorModalOpen}
          role={portalMode}
          selectedHospital={selectedHospital}
          hospitals={hospitals}
          departments={departments}
          editingDoctor={editingDoctor}
          onClose={() => {
            setDoctorModalOpen(false);
            setEditingDoctor(null);
          }}
          onSuccess={fetchAllData}
          onNotify={notify}
        />
      )}

      {currentUser.role === 'hospital_admin' && (
        <DoctorAvailabilityModal
          open={availabilityModalOpen}
          doctor={availabilityTargetDoctor}
          role={portalMode}
          selectedHospital={selectedHospital}
          onClose={() => {
            setAvailabilityModalOpen(false);
            setAvailabilityTargetDoctor(null);
          }}
          onSuccess={fetchAllData}
          onNotify={notify}
        />
      )}

      {canViewTreatments(currentUser.role) && (
        <HospitalTreatmentsModal
          open={treatmentsModalOpen}
          readOnly={!canManageTreatments(currentUser.role)}
          departments={departments}
          hospital={
            treatmentsTargetHospital
              ? hospitals.find((h) => h.id === treatmentsTargetHospital.id) ||
                treatmentsTargetHospital
              : null
          }
          onClose={() => {
            setTreatmentsModalOpen(false);
            setTreatmentsTargetHospital(null);
          }}
          onSuccess={fetchAllData}
          onNotify={notify}
        />
      )}

      {currentUser.role === 'hospital_admin' && (
        <TodayConfirmationModal
          open={todayConfirmationModalOpen}
          appointments={scopedHospitalAppointments}
          hospital={selectedHospital}
          role={portalMode}
          onClose={() => setTodayConfirmationModalOpen(false)}
          onReschedule={openReschedule}
          onNotConfirmed={openNotConfirmed}
          onSuccess={fetchAllData}
          onNotify={notify}
        />
      )}

      <PendingTasksModal
        open={pendingTasksModalOpen}
        onClose={() => setPendingTasksModalOpen(false)}
        tasks={pendingArrivalTasks}
        disableEscape={statusModalOpen || detailsModalOpen || patientNotesModalOpen}
        onViewDetails={(apt) => {
          setDetailsReadOnly(false);
          setDetailsTargetPatient(null);
          setSelectedAppointment(apt);
          setDetailsModalOpen(true);
        }}
        onAddPatientNote={(apt) => openPatientNotesModal({ appointment: apt })}
        onOpenStatusModal={(apt, targetStatus) => {
          setSelectedAppointment(apt);
          setStatusModalTargetStatus(targetStatus);
          setStatusModalOpen(true);
        }}
        onDirectStatusUpdate={async (apt, newStatus) => {
          try {
            const res = await apiFetch(`/api/appointments/${apt.id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                status: newStatus,
                remarks: `Status updated to ${newStatus} from Pending Tasks`,
                updatedBy: currentUser.name,
                forceHistory: true,
              }),
            });
            if (!res.ok) {
              const errData = (await res.json().catch(() => ({}))) as { error?: string };
              if (res.status === 400) {
                setSelectedAppointment(apt);
                setStatusModalTargetStatus(newStatus);
                setStatusModalOpen(true);
                return;
              }
              throw new Error(errData.error || 'Could not update status.');
            }
            notify(
              'success',
              'Status Updated',
              `${apt.patientName} workflow status updated to ${newStatus}.`
            );
            await fetchAllData();
            setRegistryRefreshKey((k) => k + 1);
          } catch (err) {
            notify(
              'error',
              'Update Failed',
              err instanceof Error ? err.message : 'Could not update patient status.'
            );
          }
        }}
      />

      <RescheduleModal
        open={rescheduleModalOpen}
        appointment={rescheduleTarget}
        existingAppointments={appointments}
        role={portalMode}
        selectedHospital={selectedHospital}
        onClose={() => {
          setRescheduleModalOpen(false);
          setRescheduleTarget(null);
        }}
        onSuccess={async () => {
          await fetchAllData();
          setRegistryRefreshKey((k) => k + 1);
        }}
        onNotify={notify}
      />

      <ActionNoteModal
        open={actionNoteModalOpen}
        mode={actionNoteMode}
        appointment={actionNoteTarget}
        role={portalMode}
        selectedHospital={selectedHospital}
        onClose={() => {
          setActionNoteModalOpen(false);
          setActionNoteTarget(null);
        }}
        onSuccess={async () => {
          await fetchAllData();
          setRegistryRefreshKey((k) => k + 1);
        }}
        onNotify={notify}
      />

      <PatientNotesModal
        isOpen={patientNotesModalOpen}
        target={patientNotesTarget}
        currentUserRole={currentUser.role}
        onClose={() => {
          setPatientNotesModalOpen(false);
          setPatientNotesTarget(null);
        }}
        onNoteSaved={() => {
          void fetchAllData(true);
          setRegistryRefreshKey((k) => k + 1);
          if (historyModalOpen && selectedPatientHistory) {
            void handleViewPatientHistory(selectedPatientHistory, { readOnly: historyReadOnly });
          }
        }}
        onNotify={(type, msg) =>
          notify(
            type,
            type === 'error' ? 'Patient Note Error' : 'Patient Note',
            msg
          )
        }
      />

      {/* Confirmation Dialog */}
      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel={confirmState.confirmLabel}
          variant={confirmState.variant}
          busy={confirmBusy}
          onCancel={() => setConfirmState(null)}
          onConfirm={async () => {
            setConfirmBusy(true);
            try {
              await confirmState.onConfirm();
              setConfirmState(null);
            } catch (err) {
              notify(
                'error',
                'Action Failed',
                err instanceof Error ? err.message : 'Unable to complete the requested operation.'
              );
            } finally {
              setConfirmBusy(false);
            }
          }}
        />
      )}

      {/* Non-blocking Toasts */}
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
