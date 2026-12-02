import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  Building2,
  Calendar,
  ClipboardCheck,
  Database,
  FileSearch,
  FileText,
  Menu,
  PhoneCall,
  Plus,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AdminTab,
  Appointment,
  DemoAccountSummary,
  Doctor,
  Hospital,
  HospitalStatus,
  HospitalTab,
  Patient,
  RoleMode,
  Stats,
  ToastMessage,
  UserAccount,
} from './types/hms';
import {
  formatAppointmentsCSV,
  getLocalIsoDate,
  getPendingConfirmationBadgeCount,
} from './utils/hmsLogic';
import {
  canAccessAdminTab,
  canAccessHospitalTab,
  canExportReports,
  canManageDoctors,
  canRegisterPatientArrival,
  canUserEditAppointment,
  canUserEditPatientRecord,
  getDefaultAdminTabForRole,
  getDefaultDashboardForRole,
  getDefaultHospitalTabForRole,
  getDefaultPathForRole,
  resolveAuthorizedRoute,
  ROLE_LABELS,
} from './utils/rbac';
import { apiFetch, setAuthToken, setUnauthorizedHandler } from './utils/api';
import { Sidebar, type SidebarNavGroup } from './components/Sidebar';
import { ToastContainer } from './components/ToastContainer';
import { ConfirmDialog } from './components/ConfirmDialog';
import { BookingModal } from './components/modals/BookingModal';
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
import { LoginPortal } from './views/LoginPortal';
import { AdminDashboard } from './views/AdminDashboard';
import { HospitalDashboard } from './views/HospitalDashboard';

const ADMIN_GROUPS: SidebarNavGroup[] = [
  {
    heading: 'Operations',
    items: [
      { id: 'overview', label: 'Dashboard Overview', icon: Activity },
      { id: 'hospitals', label: 'Hospital Access', icon: Building2 },
      { id: 'appointments', label: 'Appointments', icon: Calendar },
      { id: 'arrived-patients', label: 'Arrived Patients', icon: UserCheck },
    ],
  },
  {
    heading: 'Directories',
    items: [
      { id: 'global-patient-registry', label: 'Global Patient Registry', icon: Database },
      { id: 'patients', label: 'Patient Records', icon: Users },
      { id: 'doctors', label: 'Doctor Directory', icon: Stethoscope },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { id: 'reports', label: 'Reports & Export', icon: FileText },
      { id: 'users', label: 'Users & Permissions', icon: ShieldCheck },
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
      { id: 'patients', label: 'Patient History', icon: Users },
      { id: 'reports', label: 'Hospital Reports', icon: FileText },
      { id: 'users', label: 'Users & Permissions', icon: ShieldCheck },
    ],
  },
];

const ADMIN_TITLES: Record<AdminTab, string> = {
  overview: 'Dashboard Overview',
  hospitals: 'Hospital Access Management',
  appointments: 'System Appointments & Bookings',
  'arrived-patients': 'Arrived Patients',
  'global-patient-registry': 'Global Patient Registry',
  patients: 'Patient Records Directory',
  doctors: 'Doctor Directory',
  reports: 'Global Reports & Analytics',
  users: 'Users & Permissions',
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
  users: 'Users & Permissions',
};

export default function App() {
  // Authentication & Role State
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [selectedHospital, setSelectedHospital] = useState<Hospital | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [hasEnvAdminPasscode, setHasEnvAdminPasscode] = useState(false);
  const [demoAccountsReady, setDemoAccountsReady] = useState(false);
  const [demoManagedByEnv, setDemoManagedByEnv] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountSummary[]>([]);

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
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [stats, setStats] = useState<Stats>({});
  const [loading, setLoading] = useState(false);

  // Modals
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingInitialMobile, setBookingInitialMobile] = useState('');
  const [hospitalModalOpen, setHospitalModalOpen] = useState(false);
  const [editingHospital, setEditingHospital] = useState<Hospital | null>(null);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [detailsTargetPatient, setDetailsTargetPatient] = useState<Patient | null>(null);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editMode, setEditMode] = useState<'appointment' | 'patient'>('appointment');
  const [editTargetAppointment, setEditTargetAppointment] = useState<Appointment | null>(null);
  const [editTargetPatient, setEditTargetPatient] = useState<Patient | null>(null);
  const [registryRefreshKey, setRegistryRefreshKey] = useState(0);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [selectedPatientHistory, setSelectedPatientHistory] = useState<Patient | null>(null);
  const [historyOverrideAppointments, setHistoryOverrideAppointments] = useState<
    Appointment[] | null
  >(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [doctorModalOpen, setDoctorModalOpen] = useState(false);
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
    setDoctors([]);
    setPatients([]);
    setAppointments([]);
    setStats({});
    setMobileMenuOpen(false);
    setTodayConfirmationModalOpen(false);
    setBookingModalOpen(false);
    setHospitalModalOpen(false);
    setStatusModalOpen(false);
    setDetailsModalOpen(false);
    setDetailsTargetPatient(null);
    setEditModalOpen(false);
    setEditTargetAppointment(null);
    setEditTargetPatient(null);
    setHistoryModalOpen(false);
    setDoctorModalOpen(false);
    setAvailabilityModalOpen(false);
    setTreatmentsModalOpen(false);
    setRescheduleModalOpen(false);
    setActionNoteModalOpen(false);
    setRegistrationModalOpen(false);
    setRevisitModalOpen(false);
    setRevisitSearchModalOpen(false);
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

  // Check active session / bootstrap state on initial load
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
          needsBootstrap: boolean;
          hasEnvAdminPasscode?: boolean;
          demoAccountsReady?: boolean;
          demoManagedByEnv?: boolean;
          demoAccounts?: DemoAccountSummary[];
          user: UserAccount | null;
          hospital: Hospital | null;
        };
        if (!active) return;

        setNeedsBootstrap(Boolean(data.needsBootstrap));
        setHasEnvAdminPasscode(Boolean(data.hasEnvAdminPasscode));
        setDemoAccountsReady(Boolean(data.demoAccountsReady));
        setDemoManagedByEnv(Boolean(data.demoManagedByEnv));
        setDemoAccounts(Array.isArray(data.demoAccounts) ? data.demoAccounts : []);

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

  const fetchAllData = useCallback(
    async (silent = false) => {
      if (!currentUser) return;
      if (!silent) {
        setLoading(true);
      }
      try {
        const isHospitalDash = getDefaultDashboardForRole(currentUser.role) === 'hospital';
        const hospIdParam =
          isHospitalDash && selectedHospital
            ? `?hospitalId=${encodeURIComponent(selectedHospital.id)}`
            : '';

        const [hospRes, docRes, patRes, aptRes, statsRes] = await Promise.all([
          apiFetch('/api/hospitals', { cache: 'no-store' }),
          apiFetch('/api/doctors', { cache: 'no-store' }),
          apiFetch('/api/patients', { cache: 'no-store' }),
          apiFetch(`/api/appointments${hospIdParam}`, { cache: 'no-store' }),
          apiFetch(`/api/stats${hospIdParam}`, { cache: 'no-store' }),
        ]);

        if (
          hospRes.status === 401 ||
          docRes.status === 401 ||
          patRes.status === 401 ||
          aptRes.status === 401 ||
          statsRes.status === 401
        ) {
          return;
        }

        const [hospData, docData, patData, aptData, statsData] = await Promise.all([
          hospRes.ok ? hospRes.json() : [],
          docRes.ok ? docRes.json() : [],
          patRes.ok ? patRes.json() : [],
          aptRes.ok ? aptRes.json() : [],
          statsRes.ok ? statsRes.json() : {},
        ]);

        const safePat = Array.isArray(patData) ? (patData as Patient[]) : [];
        const safeApts = Array.isArray(aptData) ? (aptData as Appointment[]) : [];
        setHospitals(Array.isArray(hospData) ? hospData : []);
        setDoctors(Array.isArray(docData) ? docData : []);
        setPatients(safePat);
        setAppointments(safeApts);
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
    [currentUser, selectedHospital, notify]
  );

  useEffect(() => {
    if (currentUser) {
      fetchAllData();
    }
  }, [currentUser, fetchAllData]);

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
        fetchAllData(true);
      }
    }, 10000);

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
    };
  }, [currentUser, adminTab, hospitalTab, fetchAllData]);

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
    try {
      const statusRes = await apiFetch('/api/auth/status', { cache: 'no-store' });
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        setNeedsBootstrap(Boolean(statusData.needsBootstrap));
        setHasEnvAdminPasscode(Boolean(statusData.hasEnvAdminPasscode));
        setDemoAccountsReady(Boolean(statusData.demoAccountsReady));
        setDemoManagedByEnv(Boolean(statusData.demoManagedByEnv));
        setDemoAccounts(Array.isArray(statusData.demoAccounts) ? statusData.demoAccounts : []);
      }
    } catch {
      // ignore
    }
  };

  const handleQuickArrival = (apt: Appointment) => {
    if (!currentUser || !canRegisterPatientArrival(currentUser.role)) {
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
    async (pat: Patient | null) => {
      setSelectedPatientHistory(pat);
      setHistoryOverrideAppointments(null);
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
    link.download = `MedFlow_HMS_${currentUser.role}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify('success', 'CSV Exported', `Downloaded ${rowsToExport.length} appointment records.`);
  };

  const openBooking = (initialMobile = '') => {
    setBookingInitialMobile(initialMobile);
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
    const matchedPat =
      patients.find((p) => p.patientId === apt.patientId || p.mobile === apt.patientMobile) || null;
    setEditMode('appointment');
    setEditTargetAppointment(apt);
    setEditTargetPatient(matchedPat);
    setEditModalOpen(true);
  };

  const openRegistryDetails = (pat: Patient | null, apt: Appointment | null) => {
    setSelectedAppointment(apt);
    setDetailsTargetPatient(pat);
    setDetailsModalOpen(true);
  };

  const openEditRegistryRecord = (
    mode: 'appointment' | 'patient',
    pat: Patient | null,
    apt: Appointment | null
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
    setEditTargetAppointment(apt);
    setEditTargetPatient(pat);
    setEditModalOpen(true);
  };

  const todayDate = getLocalIsoDate();
  const scopedHospitalAppointments = useMemo(() => {
    if (portalMode === 'hospital' && selectedHospital) {
      return appointments.filter((a) => a.hospitalId === selectedHospital.id);
    }
    return appointments;
  }, [portalMode, selectedHospital, appointments]);

  const pendingBadgeCount = getPendingConfirmationBadgeCount(
    scopedHospitalAppointments,
    todayDate
  );

  const visibleSidebarGroups = useMemo(() => {
    if (!currentUser) return [];
    if (portalMode === 'admin') {
      return ADMIN_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          canAccessAdminTab(currentUser.role, item.id as AdminTab)
        ),
      })).filter((group) => group.items.length > 0);
    }

    return buildHospitalGroups(pendingBadgeCount)
      .map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          canAccessHospitalTab(currentUser.role, item.id as HospitalTab)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [currentUser, portalMode, pendingBadgeCount]);

  if (!currentUser || portalMode === 'login') {
    return (
      <>
        <LoginPortal
          needsBootstrap={needsBootstrap}
          hasEnvAdminPasscode={hasEnvAdminPasscode}
          demoAccountsReady={demoAccountsReady}
          demoManagedByEnv={demoManagedByEnv}
          demoAccounts={demoAccounts}
          checkingSession={checkingSession}
          onDemoConfigured={(status) => {
            setDemoAccountsReady(Boolean(status.demoAccountsReady));
            setDemoManagedByEnv(Boolean(status.demoManagedByEnv));
            setDemoAccounts(Array.isArray(status.demoAccounts) ? status.demoAccounts : []);
            setNeedsBootstrap(false);
          }}
          onAuthenticated={({ user, hospital, token }) => {
            setAuthToken(token ?? null);
            setCurrentUser(user);
            setSelectedHospital(hospital);
            setNeedsBootstrap(false);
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
    <div className="min-h-screen bg-[#f4f7fc] text-slate-900 flex overflow-x-clip">
      {/* Persistent Collapsible Sidebar */}
      <Sidebar
        brandTitle="MedFlow HMS"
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
        <header className="no-print sticky top-0 z-30 min-h-[64px] sm:min-h-[72px] bg-white/95 backdrop-blur-sm border-b border-slate-200/80 px-3.5 sm:px-6 py-2.5 flex items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[17px] sm:text-[22px] font-bold text-slate-900 tracking-tight leading-tight break-words sm:truncate">
                {currentPageTitle}
              </h1>
              {portalMode === 'hospital' && resolvedActiveHospitalTab === 'overview' && (
                <p className="hidden sm:block text-xs text-slate-500 mt-0.5 truncate">
                  Monitor daily appointments, patient arrivals and hospital activity.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div
              data-testid="logged-in-role-badge"
              className="hidden sm:inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-slate-100 border border-slate-200/90 text-xs font-semibold text-slate-700 whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
              <span>{ROLE_LABELS[currentUser.role]}</span>
            </div>

            {portalMode === 'hospital' && selectedHospital && (
              <div
                data-testid="logged-in-hospital-badge"
                title={selectedHospital.name}
                className="hidden md:inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-blue-50/85 border border-blue-200/80 text-xs font-semibold text-blue-900 max-w-[240px] whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span className="truncate">{selectedHospital.name}</span>
              </div>
            )}

            <div className="hidden lg:inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-slate-50 border border-slate-200/90 text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
              <Calendar className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>{formattedToday}</span>
            </div>

            {portalMode === 'hospital' && canAccessHospitalTab(currentUser.role, 'registration') && (
              <button
                type="button"
                onClick={() => {
                  setRegistrationTargetAppointment(null);
                  setRegistrationModalOpen(true);
                }}
                aria-label="Register Patient"
                className="inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm font-semibold text-teal-700 bg-teal-50 border border-teal-300 hover:bg-teal-100 rounded-xl transition-all whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4 shrink-0 text-teal-600" />
                <span className="sm:hidden">Register</span>
                <span className="hidden sm:inline">Register Patient</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openBooking()}
              aria-label="Book Appointment"
              className="inline-flex items-center gap-1.5 h-9 sm:h-10 px-3 sm:px-4 text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 rounded-xl shadow-sm shadow-blue-600/20 transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="sm:hidden">Book</span>
              <span className="hidden sm:inline">Book Appointment</span>
            </button>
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
              doctors={doctors}
              patients={patients}
              appointments={appointments}
              stats={stats}
              loading={loading}
              onOpenBooking={openBooking}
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
                if (currentUser.role !== 'admin') return;
                setTreatmentsTargetHospital(hosp);
                setTreatmentsModalOpen(true);
              }}
              onOpenStatusModal={(apt) => {
                setSelectedAppointment(apt);
                setStatusModalOpen(true);
              }}
              onViewAppointmentDetails={(apt) => {
                setDetailsTargetPatient(null);
                setSelectedAppointment(apt);
                setDetailsModalOpen(true);
              }}
              onEditAppointment={openEditAppointment}
              onViewPatientHistory={handleViewPatientHistory}
              onViewRegistryDetails={openRegistryDetails}
              onEditRegistryRecord={openEditRegistryRecord}
              registryRefreshKey={registryRefreshKey}
              onQuickArrival={handleQuickArrival}
              onCancelAppointment={handleCancelAppointment}
              onRescheduleAppointment={openReschedule}
              onMarkNotArrived={openNotArrived}
              onScheduleRevisit={openRevisitForPatient}
              onOpenRevisitSearch={() => setRevisitSearchModalOpen(true)}
              onOpenAddDoctor={() => {
                if (canManageDoctors(currentUser.role)) {
                  setDoctorModalOpen(true);
                }
              }}
              onExportCSV={handleExportCSV}
              onRefreshData={() => fetchAllData(false)}
              onNotify={notify}
            />
          ) : (
            selectedHospital && (
              <HospitalDashboard
                currentUser={currentUser}
                activeTab={resolvedActiveHospitalTab}
                onChangeTab={handleSelectHospitalTab}
                hospital={selectedHospital}
                hospitals={hospitals}
                doctors={doctors}
                patients={patients}
                appointments={appointments}
                stats={stats}
                loading={loading}
                onOpenBooking={openBooking}
                onOpenStatusModal={(apt) => {
                  setSelectedAppointment(apt);
                  setStatusModalOpen(true);
                }}
                onViewAppointmentDetails={(apt) => {
                  setDetailsTargetPatient(null);
                  setSelectedAppointment(apt);
                  setDetailsModalOpen(true);
                }}
                onEditAppointment={openEditAppointment}
                onViewPatientHistory={handleViewPatientHistory}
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
                onScheduleRevisit={openRevisitForPatient}
                onRefreshData={fetchAllData}
                onNotify={notify}
                onOpenAddDoctor={() => {
                  if (canManageDoctors(currentUser.role)) {
                    setDoctorModalOpen(true);
                  }
                }}
                onOpenDoctorAvailability={(doc) => {
                  if (currentUser.role === 'hospital_admin') {
                    setAvailabilityTargetDoctor(doc);
                    setAvailabilityModalOpen(true);
                  }
                }}
                onExportCSV={handleExportCSV}
              />
            )
          )}
        </main>
      </div>

      {/* Modals */}
      <BookingModal
        open={bookingModalOpen}
        role={portalMode}
        selectedHospital={selectedHospital}
        hospitals={hospitals}
        doctors={doctors}
        patients={patients}
        existingAppointments={appointments}
        initialMobile={bookingInitialMobile}
        onClose={() => setBookingModalOpen(false)}
        onSuccess={fetchAllData}
        onNotify={notify}
      />

      {currentUser.role === 'admin' && (
        <HospitalModal
          open={hospitalModalOpen}
          editingHospital={editingHospital}
          onClose={() => setHospitalModalOpen(false)}
          onSuccess={fetchAllData}
          onNotify={notify}
        />
      )}

      <StatusModal
        open={statusModalOpen}
        appointment={selectedAppointment}
        role={portalMode}
        selectedHospital={selectedHospital}
        hideArrivedOption={currentUser.role === 'sales'}
        onClose={() => setStatusModalOpen(false)}
        onRequireRegistration={
          canRegisterPatientArrival(currentUser.role)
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

      {canRegisterPatientArrival(currentUser.role) && (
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
        canEdit={canEditDetailsTarget}
        onClose={() => {
          setDetailsModalOpen(false);
          setDetailsTargetPatient(null);
        }}
        onUpdateStatus={(apt) => {
          setSelectedAppointment(apt);
          setStatusModalOpen(true);
        }}
        onEditRecord={({ appointment: apt, patient: pat }) => {
          setDetailsModalOpen(false);
          openEditRegistryRecord(apt ? 'appointment' : 'patient', pat || detailsTargetPatient, apt);
        }}
      />

      <EditRecordModal
        open={editModalOpen}
        mode={editMode}
        appointment={editTargetAppointment}
        patient={editTargetPatient}
        hospitals={hospitals}
        doctors={doctors}
        existingAppointments={appointments}
        onClose={() => {
          setEditModalOpen(false);
          setEditTargetAppointment(null);
          setEditTargetPatient(null);
        }}
        onSuccess={async () => {
          await fetchAllData();
          setRegistryRefreshKey((k) => k + 1);
        }}
        onNotify={notify}
      />

      <PatientHistoryModal
        open={historyModalOpen}
        patient={resolvedHistoryPatient}
        appointments={appointments}
        overrideAppointments={historyOverrideAppointments}
        loading={historyLoading}
        hospitals={hospitals}
        onClose={() => {
          setHistoryModalOpen(false);
          setHistoryOverrideAppointments(null);
        }}
        onScheduleRevisit={
          canRevisitHistoryPatient
            ? (pat) => {
                setHistoryModalOpen(false);
                openRevisitForPatient(pat);
              }
            : undefined
        }
      />

      {canManageDoctors(currentUser.role) && (
        <DoctorModal
          open={doctorModalOpen}
          role={portalMode}
          selectedHospital={selectedHospital}
          hospitals={hospitals}
          onClose={() => setDoctorModalOpen(false)}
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
          onClose={() => setAvailabilityModalOpen(false)}
          onSuccess={fetchAllData}
          onNotify={notify}
        />
      )}

      {currentUser.role === 'admin' && (
        <HospitalTreatmentsModal
          open={treatmentsModalOpen}
          hospital={treatmentsTargetHospital}
          onClose={() => setTreatmentsModalOpen(false)}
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

      <RescheduleModal
        open={rescheduleModalOpen}
        appointment={rescheduleTarget}
        existingAppointments={appointments}
        role={portalMode}
        selectedHospital={selectedHospital}
        onClose={() => setRescheduleModalOpen(false)}
        onSuccess={fetchAllData}
        onNotify={notify}
      />

      <ActionNoteModal
        open={actionNoteModalOpen}
        mode={actionNoteMode}
        appointment={actionNoteTarget}
        role={portalMode}
        selectedHospital={selectedHospital}
        onClose={() => setActionNoteModalOpen(false)}
        onSuccess={fetchAllData}
        onNotify={notify}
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
