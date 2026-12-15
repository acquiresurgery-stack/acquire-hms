import type {
  AdminTab,
  Appointment,
  HospitalTab,
  Patient,
  UserAccount,
  UserRole,
} from '../types/hms';

export const USER_ROLES: UserRole[] = [
  'admin',
  'sales',
  'front_desk',
  'hospital_admin',
];

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  sales: 'Sales',
  front_desk: 'Front Desk',
  hospital_admin: 'Hospital Admin',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: 'Full access to all Admin Dashboard modules, hospitals, users, and permissions.',
  sales:
    'Sales Workspace: Hospital Directory, Global Patient Directory (view-only across all hospitals), Appointments, and stage-wise Follow-Up sections (Package Follow-up, Surgery Recommended Follow-up, Follow-up) for own bookings and follow-up tracking.',
  front_desk:
    'Restricted Hospital Dashboard: Appointments, Arrived Patients, and Patient Registry for assigned hospital.',
  hospital_admin:
    'Hospital Dashboard access: Overview, Pending Follow-Up, Appointments, Arrived Patients, Global Patient Registry, Doctors, and Global Search for assigned hospital.',
};

export const ALL_ADMIN_TABS: AdminTab[] = [
  'overview',
  'hospitals',
  'departments',
  'hospital-directory',
  'global-patient-directory',
  'appointments',
  'package-followup',
  'surgery-recommended-followup',
  'followup',
  'arrived-patients',
  'global-patient-registry',
  'patients',
  'doctors',
  'reports',
];

export const ALL_HOSPITAL_TABS: HospitalTab[] = [
  'overview',
  'pending-followup',
  'appointments',
  'arrived-patients',
  'global-patient-registry',
  'opd-registry',
  'registration',
  'global-search',
  'doctors',
  'patients',
  'reports',
  'profile-settings',
];

export const HOSPITAL_ADMIN_ALLOWED_HOSPITAL_TABS: HospitalTab[] = [
  'overview',
  'pending-followup',
  'appointments',
  'arrived-patients',
  'global-patient-registry',
  'doctors',
  'profile-settings',
];

export const SALES_ALLOWED_ADMIN_TABS: AdminTab[] = [
  'hospital-directory',
  'global-patient-directory',
  'appointments',
  'arrived-patients',
  'package-followup',
  'surgery-recommended-followup',
  'followup',
];

export const FRONT_DESK_ALLOWED_HOSPITAL_TABS: HospitalTab[] = [
  'appointments',
  'pending-followup',
  'arrived-patients',
  'global-patient-registry',
];

export interface RolePermissionMatrixRow {
  section: string;
  admin: string;
  sales: string;
  front_desk: string;
  hospital_admin: string;
}

export const ROLE_PERMISSION_MATRIX: RolePermissionMatrixRow[] = [
  {
    section: 'Admin Dashboard',
    admin: 'Full',
    sales: 'Restricted',
    front_desk: 'No',
    hospital_admin: 'No',
  },
  {
    section: 'Hospital Dashboard',
    admin: 'No',
    sales: 'No',
    front_desk: 'Restricted',
    hospital_admin: 'Full',
  },
  {
    section: 'Appointments',
    admin: 'Full',
    sales: 'Own Leads & Full Workflow',
    front_desk: 'Own Hospital',
    hospital_admin: 'Own Hospital (Full)',
  },
  {
    section: 'Arrived Patients',
    admin: 'Full (All Hospitals)',
    sales: 'Own Leads',
    front_desk: 'Own Hospital',
    hospital_admin: 'Own Hospital',
  },
  {
    section: 'Global Patient Registry / Directory',
    admin: 'Full (All Hospitals)',
    sales: 'Global View-Only (All Hospitals)',
    front_desk: 'Own Hospital',
    hospital_admin: 'Own Hospital',
  },
  {
    section: 'Other Admin Modules',
    admin: 'Full',
    sales: 'No',
    front_desk: 'No',
    hospital_admin: 'No',
  },
  {
    section: 'Other Hospital Modules',
    admin: 'No',
    sales: 'No',
    front_desk: 'No',
    hospital_admin: 'Full',
  },
];

export function isValidUserRole(value: unknown): value is UserRole {
  return (
    value === 'admin' ||
    value === 'sales' ||
    value === 'front_desk' ||
    value === 'hospital_admin'
  );
}

export function isAdminDashboardRole(role: UserRole): boolean {
  return role === 'admin' || role === 'sales';
}

export function isHospitalDashboardRole(role: UserRole): boolean {
  return role === 'front_desk' || role === 'hospital_admin';
}

export function getDefaultDashboardForRole(role: UserRole): 'admin' | 'hospital' {
  return isAdminDashboardRole(role) ? 'admin' : 'hospital';
}

export function getAllowedAdminTabs(role: UserRole): AdminTab[] {
  if (role === 'admin') return ALL_ADMIN_TABS;
  if (role === 'sales') return SALES_ALLOWED_ADMIN_TABS;
  return [];
}

export function getAllowedHospitalTabs(role: UserRole): HospitalTab[] {
  if (role === 'hospital_admin') return HOSPITAL_ADMIN_ALLOWED_HOSPITAL_TABS;
  if (role === 'front_desk') return FRONT_DESK_ALLOWED_HOSPITAL_TABS;
  return [];
}

export function canAccessAdminDashboard(role: UserRole): boolean {
  return isAdminDashboardRole(role);
}

export function canAccessHospitalDashboard(role: UserRole): boolean {
  return isHospitalDashboardRole(role);
}

export function canAccessAdminTab(role: UserRole, tab: AdminTab): boolean {
  return getAllowedAdminTabs(role).includes(tab);
}

export function canAccessHospitalTab(role: UserRole, tab: HospitalTab): boolean {
  return getAllowedHospitalTabs(role).includes(tab);
}

export function getDefaultAdminTabForRole(role: UserRole): AdminTab {
  if (role === 'sales') return 'appointments';
  return 'overview';
}

export function getDefaultHospitalTabForRole(role: UserRole): HospitalTab {
  if (role === 'front_desk') return 'appointments';
  return 'overview';
}

export function getDefaultPathForRole(role: UserRole): string {
  if (role === 'admin') return '/admin/overview';
  if (role === 'sales') return '/admin/appointments';
  if (role === 'front_desk') return '/hospital/appointments';
  return '/hospital/overview';
}

export function canManageUsers(role: UserRole): boolean {
  return role === 'admin' || role === 'hospital_admin';
}

export function canExportReports(role: UserRole): boolean {
  return role === 'admin' || role === 'hospital_admin';
}

export function canManageDoctors(role: UserRole): boolean {
  return role === 'admin' || role === 'hospital_admin';
}

export function canAddDoctor(role: UserRole): boolean {
  return role === 'hospital_admin';
}

export function canManageTreatments(role: UserRole): boolean {
  return role === 'admin';
}

export function canViewTreatments(role: UserRole): boolean {
  return role === 'admin' || role === 'hospital_admin';
}

export function canManageDepartments(role: UserRole): boolean {
  return role === 'admin';
}

export function canEditHospitalProfile(role: UserRole): boolean {
  return role === 'admin' || role === 'hospital_admin';
}

export function canBookAppointment(role: UserRole): boolean {
  return role === 'sales' || role === 'hospital_admin' || role === 'front_desk';
}

export function canRegisterPatientArrival(role: UserRole): boolean {
  return role === 'hospital_admin' || role === 'front_desk';
}

export function canRegisterAppointmentArrival(role: UserRole): boolean {
  return role === 'hospital_admin' || role === 'front_desk' || role === 'sales';
}

export function canEditArrivedSalesFields(role?: UserRole | string | null): boolean {
  return role === 'sales';
}

export function getBookedByRoleLabelForUserRole(role: UserRole): string {
  switch (role) {
    case 'sales':
      return 'Sales Team';
    case 'front_desk':
      return 'Front Office';
    case 'hospital_admin':
      return 'Hospital Admin';
    case 'admin':
    default:
      return 'Admin';
  }
}

export function normalizePhoneNumber(
  rawPhone: string,
  defaultCountryCode = '+91'
): string {
  const trimmed = String(rawPhone || '').trim();
  if (!trimmed) return '';

  const defaultDigits = String(defaultCountryCode || '+91').replace(/\D/g, '') || '91';
  const cleaned = trimmed.replace(/[\s\-().]/g, '');

  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1).replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }

  if (cleaned.startsWith('00')) {
    const digits = cleaned.slice(2).replace(/\D/g, '');
    return digits ? `+${digits}` : '';
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (!digitsOnly) return '';

  // Strip a single leading local trunk zero when combining with a country code
  const localDigits =
    digitsOnly.length === 11 && digitsOnly.startsWith('0')
      ? digitsOnly.slice(1)
      : digitsOnly;

  // If caller already included the 2-digit Indian country code without '+' (e.g. 919876543210)
  if (defaultDigits === '91' && localDigits.length === 12 && localDigits.startsWith('91')) {
    return `+${localDigits}`;
  }

  return `+${defaultDigits}${localDigits}`;
}

export function isValidPhoneNumber(
  rawPhone: string,
  defaultCountryCode = '+91'
): boolean {
  const normalized = normalizePhoneNumber(rawPhone, defaultCountryCode);
  if (!normalized.startsWith('+')) return false;
  const digits = normalized.slice(1);
  if (digits.length < 7 || digits.length > 15) return false;
  if (normalized.startsWith('+91') && digits.length !== 12) return false;
  return true;
}

export function splitPhoneWithCountryCode(
  fullPhone: string,
  knownCodes: string[] = ['+971', '+91', '+65', '+61', '+44', '+1']
): { countryCode: string; localPhone: string } {
  const clean = String(fullPhone || '').trim();
  const sortedCodes = [...knownCodes].sort((a, b) => b.length - a.length);
  for (const code of sortedCodes) {
    if (clean.startsWith(code)) {
      return {
        countryCode: code,
        localPhone: clean.slice(code.length).trim(),
      };
    }
  }
  return {
    countryCode: '+91',
    localPhone: clean.replace(/^\+/, '').trim(),
  };
}

export function isAppointmentOwnedBySalesUser(
  apt: Pick<
    Appointment,
    | 'bookedByUserId'
    | 'originalBookedByUserId'
    | 'bookedBy'
    | 'originalBookedBy'
    | 'salespersonName'
    | 'salesPersonName'
    | 'createdBy'
  >,
  user: Pick<UserAccount, 'id' | 'name' | 'role'>
): boolean {
  if (user.role !== 'sales') return true;
  const ownerUserId = String(apt.bookedByUserId || '').trim();
  const originalOwnerUserId = String(apt.originalBookedByUserId || '').trim();
  if (
    user.id &&
    (ownerUserId === user.id || originalOwnerUserId === user.id)
  ) {
    return true;
  }
  if (ownerUserId || originalOwnerUserId) {
    return false;
  }
  const userNameNorm = String(user.name || '').trim().toLowerCase();
  const candidates = [
    apt.salespersonName,
    apt.salesPersonName,
    apt.originalBookedBy,
    apt.bookedBy,
    apt.createdBy,
  ]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);

  return candidates.some((c) => Boolean(userNameNorm && c === userNameNorm));
}

export function canUserEditAppointment(
  user: Pick<UserAccount, 'id' | 'name' | 'role' | 'hospitalId'> | null | undefined,
  apt:
    | Pick<
        Appointment,
        | 'hospitalId'
        | 'bookedByUserId'
        | 'originalBookedByUserId'
        | 'bookedBy'
        | 'originalBookedBy'
        | 'salespersonName'
        | 'salesPersonName'
        | 'createdBy'
      >
    | null
    | undefined
): boolean {
  if (!user || !apt) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'sales') return isAppointmentOwnedBySalesUser(apt, user);
  if (user.role === 'front_desk' || user.role === 'hospital_admin') {
    return Boolean(user.hospitalId && apt.hospitalId === user.hospitalId);
  }
  return false;
}

export function canUserEditPatientRecord(
  user: Pick<UserAccount, 'id' | 'name' | 'role' | 'hospitalId'> | null | undefined,
  pat:
    | Pick<
        Patient,
        'hospitalId' | 'bookedByUserId' | 'originalBookedByUserId' | 'bookedBy' | 'originalBookedBy'
      >
    | null
    | undefined,
  linkedApts: Array<
    Pick<
      Appointment,
      | 'hospitalId'
      | 'bookedByUserId'
      | 'originalBookedByUserId'
      | 'bookedBy'
      | 'originalBookedBy'
      | 'salespersonName'
      | 'salesPersonName'
      | 'createdBy'
    >
  > = []
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'front_desk' || user.role === 'hospital_admin') {
    return Boolean(
      user.hospitalId &&
        (pat?.hospitalId === user.hospitalId ||
          linkedApts.some((a) => a.hospitalId === user.hospitalId))
    );
  }
  if (user.role === 'sales') {
    if (linkedApts.length > 0) {
      return linkedApts.some((a) => isAppointmentOwnedBySalesUser(a, user));
    }
    if (pat) {
      return isAppointmentOwnedBySalesUser(
        {
          bookedByUserId: pat.bookedByUserId,
          originalBookedByUserId: pat.originalBookedByUserId,
          bookedBy: pat.bookedBy,
          originalBookedBy: pat.originalBookedBy,
        },
        user
      );
    }
    return false;
  }
  return false;
}

export interface AuthorizedRouteResolution {
  dashboard: 'admin' | 'hospital';
  adminTab: AdminTab;
  hospitalTab: HospitalTab;
  path: string;
  denied: boolean;
  reason?: string;
}

export function resolveAuthorizedRoute(
  role: UserRole,
  pathname: string
): AuthorizedRouteResolution {
  const cleanPath = String(pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const defaultDash = getDefaultDashboardForRole(role);
  const defaultAdminTab = getDefaultAdminTabForRole(role);
  const defaultHospitalTab = getDefaultHospitalTabForRole(role);
  const defaultPath = getDefaultPathForRole(role);

  if (cleanPath === '/' || cleanPath === '/login') {
    return {
      dashboard: defaultDash,
      adminTab: defaultAdminTab,
      hospitalTab: defaultHospitalTab,
      path: defaultPath,
      denied: false,
    };
  }

  const segments = cleanPath.slice(1).split('/');
  const area = segments[0];
  const requestedTab = segments[1] || '';

  if (area === 'admin') {
    if (!canAccessAdminDashboard(role)) {
      return {
        dashboard: defaultDash,
        adminTab: defaultAdminTab,
        hospitalTab: defaultHospitalTab,
        path: defaultPath,
        denied: true,
        reason: `${ROLE_LABELS[role]} accounts cannot access the Admin Dashboard.`,
      };
    }

    const candidateTab = (requestedTab || defaultAdminTab) as AdminTab;
    if (canAccessAdminTab(role, candidateTab)) {
      return {
        dashboard: 'admin',
        adminTab: candidateTab,
        hospitalTab: defaultHospitalTab,
        path: `/admin/${candidateTab}`,
        denied: false,
      };
    }

    return {
      dashboard: 'admin',
      adminTab: defaultAdminTab,
      hospitalTab: defaultHospitalTab,
      path: `/admin/${defaultAdminTab}`,
      denied: true,
      reason: `${ROLE_LABELS[role]} accounts do not have permission to access "${requestedTab || 'that section'}".`,
    };
  }

  if (area === 'hospital') {
    if (!canAccessHospitalDashboard(role)) {
      return {
        dashboard: defaultDash,
        adminTab: defaultAdminTab,
        hospitalTab: defaultHospitalTab,
        path: defaultPath,
        denied: true,
        reason: `${ROLE_LABELS[role]} accounts cannot access the Hospital Dashboard.`,
      };
    }

    const candidateTab = (requestedTab || defaultHospitalTab) as HospitalTab;
    if (canAccessHospitalTab(role, candidateTab)) {
      return {
        dashboard: 'hospital',
        adminTab: defaultAdminTab,
        hospitalTab: candidateTab,
        path: `/hospital/${candidateTab}`,
        denied: false,
      };
    }

    return {
      dashboard: 'hospital',
      adminTab: defaultAdminTab,
      hospitalTab: defaultHospitalTab,
      path: `/hospital/${defaultHospitalTab}`,
      denied: true,
      reason: `${ROLE_LABELS[role]} accounts do not have permission to access "${requestedTab || 'that section'}".`,
    };
  }

  return {
    dashboard: defaultDash,
    adminTab: defaultAdminTab,
    hospitalTab: defaultHospitalTab,
    path: defaultPath,
    denied: true,
    reason: 'Unknown route. Redirected to your permitted workspace.',
  };
}
