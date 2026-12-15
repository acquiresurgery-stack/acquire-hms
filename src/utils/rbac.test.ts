import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ADMIN_TABS,
  ALL_HOSPITAL_TABS,
  FRONT_DESK_ALLOWED_HOSPITAL_TABS,
  HOSPITAL_ADMIN_ALLOWED_HOSPITAL_TABS,
  ROLE_PERMISSION_MATRIX,
  SALES_ALLOWED_ADMIN_TABS,
  canAccessAdminDashboard,
  canAccessAdminTab,
  canAccessHospitalDashboard,
  canAccessHospitalTab,
  canAddDoctor,
  canBookAppointment,
  canEditHospitalProfile,
  canExportReports,
  canManageDoctors,
  canManageDepartments,
  canManageTreatments,
  canManageUsers,
  canRegisterAppointmentArrival,
  canRegisterPatientArrival,
  canUserEditAppointment,
  canUserEditPatientRecord,
  canViewTreatments,
  getAllowedAdminTabs,
  getAllowedHospitalTabs,
  getBookedByRoleLabelForUserRole,
  getDefaultAdminTabForRole,
  getDefaultDashboardForRole,
  getDefaultHospitalTabForRole,
  getDefaultPathForRole,
  isAppointmentOwnedBySalesUser,
  isValidPhoneNumber,
  isValidUserRole,
  normalizePhoneNumber,
  resolveAuthorizedRoute,
  splitPhoneWithCountryCode,
} from './rbac';

test('validates the 4 supported RBAC roles', () => {
  assert.equal(isValidUserRole('admin'), true);
  assert.equal(isValidUserRole('sales'), true);
  assert.equal(isValidUserRole('front_desk'), true);
  assert.equal(isValidUserRole('hospital_admin'), true);
  assert.equal(isValidUserRole('super_admin'), false);
  assert.equal(isValidUserRole(''), false);
});

test('maps login redirection paths and default dashboards per role', () => {
  assert.equal(getDefaultDashboardForRole('admin'), 'admin');
  assert.equal(getDefaultDashboardForRole('sales'), 'admin');
  assert.equal(getDefaultDashboardForRole('front_desk'), 'hospital');
  assert.equal(getDefaultDashboardForRole('hospital_admin'), 'hospital');

  assert.equal(getDefaultPathForRole('admin'), '/admin/overview');
  assert.equal(getDefaultPathForRole('sales'), '/admin/appointments');
  assert.equal(getDefaultPathForRole('front_desk'), '/hospital/appointments');
  assert.equal(getDefaultPathForRole('hospital_admin'), '/hospital/overview');

  assert.equal(getDefaultAdminTabForRole('admin'), 'overview');
  assert.equal(getDefaultAdminTabForRole('sales'), 'appointments');
  assert.equal(getDefaultHospitalTabForRole('front_desk'), 'appointments');
  assert.equal(getDefaultHospitalTabForRole('hospital_admin'), 'overview');
});

test('enforces Role & Permission Matrix across dashboards and tabs', () => {
  // Admin
  assert.equal(canAccessAdminDashboard('admin'), true);
  assert.equal(canAccessHospitalDashboard('admin'), false);
  assert.deepEqual(getAllowedAdminTabs('admin'), ALL_ADMIN_TABS);
  assert.deepEqual(getAllowedHospitalTabs('admin'), []);

  // Sales (Hospital Directory, Global Patient Directory, Appointments, Arrived Patients & 3 Stage-Wise Follow-Up sections)
  assert.equal(canAccessAdminDashboard('sales'), true);
  assert.equal(canAccessHospitalDashboard('sales'), false);
  assert.deepEqual(getAllowedAdminTabs('sales'), [
    'hospital-directory',
    'global-patient-directory',
    'appointments',
    'arrived-patients',
    'package-followup',
    'surgery-recommended-followup',
    'followup',
  ]);
  assert.deepEqual(getAllowedAdminTabs('sales'), SALES_ALLOWED_ADMIN_TABS);
  assert.equal(canAccessAdminTab('sales', 'hospital-directory'), true);
  assert.equal(canAccessAdminTab('sales', 'global-patient-directory'), true);
  assert.equal(canAccessAdminTab('sales', 'appointments'), true);
  assert.equal(canAccessAdminTab('sales', 'arrived-patients'), true);
  assert.equal(canAccessAdminTab('sales', 'package-followup'), true);
  assert.equal(canAccessAdminTab('sales', 'surgery-recommended-followup'), true);
  assert.equal(canAccessAdminTab('sales', 'followup'), true);
  assert.equal(canAccessAdminTab('sales', 'global-patient-registry'), false);
  assert.equal(canAccessAdminTab('sales', 'overview'), false);
  assert.equal(canAccessAdminTab('sales', 'hospitals'), false);
  assert.equal(canAccessAdminTab('sales', 'patients'), false);
  assert.equal(canAccessAdminTab('sales', 'doctors'), false);
  assert.equal(canAccessAdminTab('sales', 'reports'), false);

  // Front Desk
  assert.equal(canAccessAdminDashboard('front_desk'), false);
  assert.equal(canAccessHospitalDashboard('front_desk'), true);
  assert.deepEqual(getAllowedHospitalTabs('front_desk'), FRONT_DESK_ALLOWED_HOSPITAL_TABS);
  assert.equal(canAccessHospitalTab('front_desk', 'appointments'), true);
  assert.equal(canAccessHospitalTab('front_desk', 'arrived-patients'), true);
  assert.equal(canAccessHospitalTab('front_desk', 'global-patient-registry'), true);
  assert.equal(canAccessHospitalTab('front_desk', 'overview'), false);
  assert.equal(canAccessHospitalTab('front_desk', 'pending-followup'), true);
  assert.equal(canAccessHospitalTab('front_desk', 'opd-registry'), false);
  assert.equal(canAccessHospitalTab('front_desk', 'registration'), false);
  assert.equal(canAccessHospitalTab('front_desk', 'global-search'), false);
  assert.equal(canAccessHospitalTab('front_desk', 'doctors'), false);
  assert.equal(canAccessHospitalTab('front_desk', 'patients'), false);
  assert.equal(canAccessHospitalTab('front_desk', 'reports'), false);
  assert.equal(canAccessHospitalTab('front_desk', 'profile-settings'), false);

  // Hospital Admin
  assert.equal(canAccessAdminDashboard('hospital_admin'), false);
  assert.equal(canAccessHospitalDashboard('hospital_admin'), true);
  assert.deepEqual(
    getAllowedHospitalTabs('hospital_admin'),
    HOSPITAL_ADMIN_ALLOWED_HOSPITAL_TABS
  );
  assert.deepEqual(getAllowedAdminTabs('hospital_admin'), []);

  // Hospital Admin: OPD Registry, Patient History, Hospital Reports, Patient Registration, and Global Search & Audit are hidden
  assert.equal(canAccessHospitalTab('hospital_admin', 'opd-registry'), false);
  assert.equal(canAccessHospitalTab('hospital_admin', 'patients'), false);
  assert.equal(canAccessHospitalTab('hospital_admin', 'reports'), false);
  assert.equal(canAccessHospitalTab('hospital_admin', 'registration'), false);
  assert.equal(canAccessHospitalTab('hospital_admin', 'global-search'), false);

  // Hospital Admin: Permitted tabs
  assert.equal(canAccessHospitalTab('hospital_admin', 'overview'), true);
  assert.equal(canAccessHospitalTab('hospital_admin', 'pending-followup'), true);
  assert.equal(canAccessHospitalTab('hospital_admin', 'appointments'), true);
  assert.equal(canAccessHospitalTab('hospital_admin', 'arrived-patients'), true);
  assert.equal(canAccessHospitalTab('hospital_admin', 'global-patient-registry'), true);
  assert.equal(canAccessHospitalTab('hospital_admin', 'doctors'), true);
  assert.equal(canAccessHospitalTab('hospital_admin', 'profile-settings'), true);
});

test('checks feature capability helpers and matrix definition', () => {
  assert.equal(canManageUsers('admin'), true);
  assert.equal(canManageUsers('hospital_admin'), true);
  assert.equal(canManageUsers('sales'), false);
  assert.equal(canManageUsers('front_desk'), false);

  assert.equal(canExportReports('admin'), true);
  assert.equal(canExportReports('hospital_admin'), true);
  assert.equal(canExportReports('sales'), false);
  assert.equal(canExportReports('front_desk'), false);

  assert.equal(canManageDoctors('admin'), true);
  assert.equal(canManageDoctors('hospital_admin'), true);
  assert.equal(canManageDoctors('sales'), false);
  assert.equal(canManageDoctors('front_desk'), false);

  assert.equal(canAddDoctor('admin'), false);
  assert.equal(canAddDoctor('hospital_admin'), true);
  assert.equal(canAddDoctor('sales'), false);
  assert.equal(canAddDoctor('front_desk'), false);

  assert.equal(canManageTreatments('admin'), true);
  assert.equal(canManageTreatments('hospital_admin'), false);
  assert.equal(canManageTreatments('sales'), false);
  assert.equal(canManageTreatments('front_desk'), false);

  assert.equal(canViewTreatments('admin'), true);
  assert.equal(canViewTreatments('hospital_admin'), true);
  assert.equal(canViewTreatments('sales'), false);
  assert.equal(canViewTreatments('front_desk'), false);

  assert.equal(canEditHospitalProfile('admin'), true);
  assert.equal(canEditHospitalProfile('hospital_admin'), true);
  assert.equal(canEditHospitalProfile('sales'), false);
  assert.equal(canEditHospitalProfile('front_desk'), false);

  assert.equal(canBookAppointment('admin'), false);
  assert.equal(canBookAppointment('hospital_admin'), true);
  assert.equal(canBookAppointment('front_desk'), true);
  assert.equal(canBookAppointment('sales'), true);

  assert.equal(canRegisterPatientArrival('admin'), false);
  assert.equal(canRegisterPatientArrival('hospital_admin'), true);
  assert.equal(canRegisterPatientArrival('front_desk'), true);
  assert.equal(canRegisterPatientArrival('sales'), false);

  assert.equal(canRegisterAppointmentArrival('admin'), false);
  assert.equal(canRegisterAppointmentArrival('hospital_admin'), true);
  assert.equal(canRegisterAppointmentArrival('front_desk'), true);
  assert.equal(canRegisterAppointmentArrival('sales'), true);

  assert.equal(getBookedByRoleLabelForUserRole('sales'), 'Sales Team');
  assert.equal(getBookedByRoleLabelForUserRole('front_desk'), 'Front Office');
  assert.equal(getBookedByRoleLabelForUserRole('hospital_admin'), 'Hospital Admin');
  assert.equal(getBookedByRoleLabelForUserRole('admin'), 'Admin');

  assert.equal(ROLE_PERMISSION_MATRIX.length, 7);
});

test('blocks unauthorized direct URL navigation and resolves permitted redirects', () => {
  // Sales attempting restricted admin routes or hospital dashboard
  const salesOverview = resolveAuthorizedRoute('sales', '/admin/overview');
  assert.equal(salesOverview.denied, true);
  assert.equal(salesOverview.path, '/admin/appointments');
  assert.equal(salesOverview.adminTab, 'appointments');

  const salesReports = resolveAuthorizedRoute('sales', '/admin/reports');
  assert.equal(salesReports.denied, true);
  assert.equal(salesReports.path, '/admin/appointments');

  const salesToHospital = resolveAuthorizedRoute('sales', '/hospital/appointments');
  assert.equal(salesToHospital.denied, true);
  assert.equal(salesToHospital.dashboard, 'admin');
  assert.equal(salesToHospital.path, '/admin/appointments');

  const salesArrivedAllowed = resolveAuthorizedRoute('sales', '/admin/arrived-patients');
  assert.equal(salesArrivedAllowed.denied, false);
  assert.equal(salesArrivedAllowed.adminTab, 'arrived-patients');
  assert.equal(salesArrivedAllowed.path, '/admin/arrived-patients');

  const salesRegistryDenied = resolveAuthorizedRoute('sales', '/admin/global-patient-registry');
  assert.equal(salesRegistryDenied.denied, true);
  assert.equal(salesRegistryDenied.path, '/admin/appointments');

  const salesAllowed = resolveAuthorizedRoute('sales', '/admin/appointments');
  assert.equal(salesAllowed.denied, false);
  assert.equal(salesAllowed.adminTab, 'appointments');

  const salesGlobalDirectoryAllowed = resolveAuthorizedRoute('sales', '/admin/global-patient-directory');
  assert.equal(salesGlobalDirectoryAllowed.denied, false);
  assert.equal(salesGlobalDirectoryAllowed.adminTab, 'global-patient-directory');
  assert.equal(salesGlobalDirectoryAllowed.path, '/admin/global-patient-directory');

  const salesPackageFollowUpsAllowed = resolveAuthorizedRoute('sales', '/admin/package-followup');
  assert.equal(salesPackageFollowUpsAllowed.denied, false);
  assert.equal(salesPackageFollowUpsAllowed.adminTab, 'package-followup');
  assert.equal(salesPackageFollowUpsAllowed.path, '/admin/package-followup');

  const salesRecFollowUpsAllowed = resolveAuthorizedRoute('sales', '/admin/surgery-recommended-followup');
  assert.equal(salesRecFollowUpsAllowed.denied, false);
  assert.equal(salesRecFollowUpsAllowed.adminTab, 'surgery-recommended-followup');

  const salesFollowUpAllowed = resolveAuthorizedRoute('sales', '/admin/followup');
  assert.equal(salesFollowUpAllowed.denied, false);
  assert.equal(salesFollowUpAllowed.adminTab, 'followup');

  const adminFollowUpsDeniedOrHospital = resolveAuthorizedRoute('front_desk', '/admin/pending-followups');
  assert.equal(adminFollowUpsDeniedOrHospital.denied, true);

  // Front Desk attempting restricted hospital routes or admin dashboard
  const fdOverview = resolveAuthorizedRoute('front_desk', '/hospital/overview');
  assert.equal(fdOverview.denied, true);
  assert.equal(fdOverview.path, '/hospital/appointments');

  const fdReports = resolveAuthorizedRoute('front_desk', '/hospital/reports');
  assert.equal(fdReports.denied, true);
  assert.equal(fdReports.path, '/hospital/appointments');

  const fdToAdmin = resolveAuthorizedRoute('front_desk', '/admin/hospitals');
  assert.equal(fdToAdmin.denied, true);
  assert.equal(fdToAdmin.dashboard, 'hospital');
  assert.equal(fdToAdmin.path, '/hospital/appointments');

  const fdAllowed = resolveAuthorizedRoute('front_desk', '/hospital/arrived-patients');
  assert.equal(fdAllowed.denied, false);
  assert.equal(fdAllowed.hospitalTab, 'arrived-patients');

  // Master Admin blocked from Hospital Dashboard, allowed all Admin routes
  const adminToHospital = resolveAuthorizedRoute('admin', '/hospital/overview');
  assert.equal(adminToHospital.denied, true);
  assert.equal(adminToHospital.path, '/admin/overview');
});

test('verifies Sales appointment ownership matching by userId and creator fields', () => {
  const salesUser = {
    id: 'usr-sales-1',
    name: 'Riya Verma',
    role: 'sales' as const,
  };

  assert.equal(
    isAppointmentOwnedBySalesUser(
      { bookedByUserId: 'usr-sales-1', bookedBy: 'Riya Verma' },
      salesUser
    ),
    true
  );

  assert.equal(
    isAppointmentOwnedBySalesUser(
      { originalBookedBy: 'Riya Verma', bookedBy: 'Front Office' },
      salesUser
    ),
    true
  );

  assert.equal(
    isAppointmentOwnedBySalesUser(
      { bookedByUserId: 'usr-sales-2', bookedBy: 'Another Rep', salespersonName: 'Another Rep' },
      salesUser
    ),
    false
  );

  // Strict user.id enforcement: even if display name matches, a different bookedByUserId is rejected
  assert.equal(
    isAppointmentOwnedBySalesUser(
      {
        bookedByUserId: 'usr-sales-2',
        originalBookedByUserId: 'usr-sales-2',
        bookedBy: 'Riya Verma',
        salespersonName: 'Riya Verma',
      },
      salesUser
    ),
    false
  );

  // Original creator userId preserves ownership across Front Desk registration/revisit updates
  assert.equal(
    isAppointmentOwnedBySalesUser(
      {
        bookedByUserId: 'usr-fd-1',
        originalBookedByUserId: 'usr-sales-1',
        bookedBy: 'Front Desk Staff',
      },
      salesUser
    ),
    true
  );
});

test('normalizes, validates, and splits phone numbers with +91 default country code', () => {
  assert.equal(normalizePhoneNumber('98765 43210', '+91'), '+919876543210');
  assert.equal(normalizePhoneNumber('09876543210', '+91'), '+919876543210');
  assert.equal(normalizePhoneNumber('+1 (555) 234-5678', '+91'), '+15552345678');

  assert.equal(isValidPhoneNumber('9000000001', '+91'), true);
  assert.equal(isValidPhoneNumber('12345', '+91'), false);
  assert.equal(isValidPhoneNumber('5552345678', '+1'), true);
  assert.equal(isValidPhoneNumber('', '+91'), false);

  assert.deepEqual(splitPhoneWithCountryCode('+919000000001'), {
    countryCode: '+91',
    localPhone: '9000000001',
  });
  assert.deepEqual(splitPhoneWithCountryCode('+971501234567'), {
    countryCode: '+971',
    localPhone: '501234567',
  });
});

test('enforces role-based edit permissions across admin, sales, front_desk, and hospital_admin', () => {
  const masterAdmin = {
    id: 'usr-admin',
    name: 'Master Admin',
    role: 'admin' as const,
    hospitalId: '',
  };
  const salesOne = {
    id: 'usr-sales-1',
    name: 'Riya Verma',
    role: 'sales' as const,
    hospitalId: '',
  };
  const salesTwo = {
    id: 'usr-sales-2',
    name: 'Karan Mehta',
    role: 'sales' as const,
    hospitalId: '',
  };
  const frontDeskHosp1 = {
    id: 'usr-fd-1',
    name: 'Neha Front Desk',
    role: 'front_desk' as const,
    hospitalId: 'hosp-1',
  };
  const hospAdminHosp2 = {
    id: 'usr-ha-2',
    name: 'Dr. Rao Admin',
    role: 'hospital_admin' as const,
    hospitalId: 'hosp-2',
  };

  const salesOneApt = {
    id: 'apt-s1',
    hospitalId: 'hosp-1',
    bookedByUserId: 'usr-sales-1',
    bookedBy: 'Riya Verma',
    bookedByRole: 'Sales Team',
  };
  const frontDeskApt = {
    id: 'apt-fd1',
    hospitalId: 'hosp-1',
    bookedByUserId: 'usr-fd-1',
    bookedBy: 'Neha Front Desk',
    bookedByRole: 'Front Office',
  };
  const hosp2Apt = {
    id: 'apt-h2',
    hospitalId: 'hosp-2',
    bookedByUserId: 'usr-ha-2',
    bookedBy: 'Dr. Rao Admin',
    bookedByRole: 'Hospital Admin',
  };

  // Admin edits everything
  assert.equal(canUserEditAppointment(masterAdmin, salesOneApt), true);
  assert.equal(canUserEditAppointment(masterAdmin, hosp2Apt), true);

  // Sales edits only their own booked records
  assert.equal(canUserEditAppointment(salesOne, salesOneApt), true);
  assert.equal(canUserEditAppointment(salesOne, frontDeskApt), false);
  assert.equal(canUserEditAppointment(salesTwo, salesOneApt), false);

  // Front Desk edits all appointments in their assigned hospital, blocked for other hospitals
  assert.equal(canUserEditAppointment(frontDeskHosp1, salesOneApt), true);
  assert.equal(canUserEditAppointment(frontDeskHosp1, frontDeskApt), true);
  assert.equal(canUserEditAppointment(frontDeskHosp1, hosp2Apt), false);

  // Hospital Admin edits all appointments in their assigned hospital, blocked for other hospitals
  assert.equal(canUserEditAppointment(hospAdminHosp2, hosp2Apt), true);
  assert.equal(canUserEditAppointment(hospAdminHosp2, salesOneApt), false);

  // Patient record edit checks across linked appointments and direct creator metadata
  const patientHosp1 = {
    id: 'pat-1',
    hospitalId: 'hosp-1',
    bookedByUserId: 'usr-fd-1',
    bookedBy: 'Neha Front Desk',
  };
  const patientHosp2 = {
    id: 'pat-2',
    hospitalId: 'hosp-2',
    bookedByUserId: 'usr-sales-1',
    bookedBy: 'Riya Verma',
  };

  assert.equal(canUserEditPatientRecord(masterAdmin, patientHosp1, [frontDeskApt]), true);
  assert.equal(canUserEditPatientRecord(salesOne, patientHosp1, [frontDeskApt]), false);
  assert.equal(canUserEditPatientRecord(salesOne, patientHosp1, [frontDeskApt, salesOneApt]), true);
  assert.equal(canUserEditPatientRecord(salesOne, patientHosp2, []), true);
  assert.equal(canUserEditPatientRecord(salesTwo, patientHosp2, []), false);
  assert.equal(canUserEditPatientRecord(frontDeskHosp1, patientHosp1, [frontDeskApt]), true);
  assert.equal(canUserEditPatientRecord(frontDeskHosp1, patientHosp2, [hosp2Apt]), false);
  assert.equal(canUserEditPatientRecord(hospAdminHosp2, patientHosp2, [hosp2Apt]), true);
  assert.equal(canUserEditPatientRecord(hospAdminHosp2, patientHosp1, [frontDeskApt]), false);
});

test('allows Master Admin access to follow-up tabs and Front Desk / Hospital Admin access to pending-followup', () => {
  assert.equal(canAccessAdminTab('admin', 'package-followup'), true);
  assert.equal(canAccessAdminTab('admin', 'surgery-recommended-followup'), true);
  assert.equal(canAccessAdminTab('admin', 'followup'), true);

  const adminFollowUps = resolveAuthorizedRoute('admin', '/admin/package-followup');
  assert.equal(adminFollowUps.denied, false);
  assert.equal(adminFollowUps.adminTab, 'package-followup');
  assert.equal(adminFollowUps.path, '/admin/package-followup');

  assert.equal(canAccessHospitalTab('front_desk', 'pending-followup'), true);
  assert.equal(canAccessHospitalTab('hospital_admin', 'pending-followup'), true);

  const fdFollowUps = resolveAuthorizedRoute('front_desk', '/hospital/pending-followup');
  assert.equal(fdFollowUps.denied, false);
  assert.equal(fdFollowUps.hospitalTab, 'pending-followup');

  const haFollowUps = resolveAuthorizedRoute('hospital_admin', '/hospital/pending-followup');
  assert.equal(haFollowUps.denied, false);
  assert.equal(haFollowUps.hospitalTab, 'pending-followup');

  // Blocked routes for Hospital Admin (opd-registry, patients, reports, registration, global-search)
  const haOpd = resolveAuthorizedRoute('hospital_admin', '/hospital/opd-registry');
  assert.equal(haOpd.denied, true);
  assert.equal(haOpd.path, '/hospital/overview');

  const haPatients = resolveAuthorizedRoute('hospital_admin', '/hospital/patients');
  assert.equal(haPatients.denied, true);
  assert.equal(haPatients.path, '/hospital/overview');

  const haReports = resolveAuthorizedRoute('hospital_admin', '/hospital/reports');
  assert.equal(haReports.denied, true);
  assert.equal(haReports.path, '/hospital/overview');

  const haRegistration = resolveAuthorizedRoute('hospital_admin', '/hospital/registration');
  assert.equal(haRegistration.denied, true);
  assert.equal(haRegistration.path, '/hospital/overview');

  const haGlobalSearch = resolveAuthorizedRoute('hospital_admin', '/hospital/global-search');
  assert.equal(haGlobalSearch.denied, true);
  assert.equal(haGlobalSearch.path, '/hospital/overview');
});

test('restricts Master Admin Manage Departments tab and capability strictly to admin role', () => {
  assert.equal(ALL_ADMIN_TABS.includes('departments'), true);
  assert.equal(SALES_ALLOWED_ADMIN_TABS.includes('departments'), false);

  assert.equal(canManageDepartments('admin'), true);
  assert.equal(canManageDepartments('sales'), false);
  assert.equal(canManageDepartments('front_desk'), false);
  assert.equal(canManageDepartments('hospital_admin'), false);

  assert.equal(canAccessAdminTab('admin', 'departments'), true);
  assert.equal(canAccessAdminTab('sales', 'departments'), false);

  const adminRoute = resolveAuthorizedRoute('admin', '/admin/departments');
  assert.equal(adminRoute.denied, false);
  assert.equal(adminRoute.adminTab, 'departments');
  assert.equal(adminRoute.path, '/admin/departments');

  const salesDenied = resolveAuthorizedRoute('sales', '/admin/departments');
  assert.equal(salesDenied.denied, true);
  assert.equal(salesDenied.path, '/admin/appointments');

  const frontDeskDenied = resolveAuthorizedRoute('front_desk', '/admin/departments');
  assert.equal(frontDeskDenied.denied, true);
  assert.equal(frontDeskDenied.path, '/hospital/appointments');

  const hospitalAdminDenied = resolveAuthorizedRoute('hospital_admin', '/admin/departments');
  assert.equal(hospitalAdminDenied.denied, true);
  assert.equal(hospitalAdminDenied.path, '/hospital/overview');
});
