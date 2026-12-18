import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildUnifiedPatientNotesHistory,
  buildUnifiedStatusHistory,
  computeAppointmentTrend,
  computeClinicalWorkflowReport,
  computeDepartmentVolumeReport,
  computeDoctorVolumeReport,
  computeLeadStatusSummary,
  computeStatusBreakdown,
  computeSurgeryFinancialSummary,
  encodeNoteWithType,
  formatIstDateAndTimeParts,
  parsePatientNoteTypeAndContent,
  filterAppointments,
  filterHospitalQueue,
  formatCurrency,
  getAppointmentRevenue,
  getHospitalCardCounts,
  getLeadStatus,
  getPatientInitials,
  paginateItems,
  parseCurrencyInput,
  isSourceDetailsRequired,
  validateBookingForm,
  validateHospitalForm,
  validateStatusUpdateForm,
  formatAppointmentsCSV,
  getPatientAppointments,
  getConfirmationStatus,
  parseAppointmentDateTimeMs,
  formatElapsedSince,
  computeTodayConfirmationSummary,
  getTodayConfirmationQueue,
  getTodayPendingConfirmations,
  getPendingFollowUpAppointments,
  getPendingConfirmationBadgeCount,
  getPendingArrivalAlerts,
  validateRescheduleForm,
  validateActionNote,
  getDoctorAvailabilityStatus,
  getDoctorAvailabilitySchedule,
  getWeekdayFromIsoDate,
  validateDoctorScheduleEntry,
  validateDoctorAvailabilityUpdate,
  getAvailableTimeSlotsForDoctor,
  isTimeWithinDoctorAvailability,
  formatDoctorAvailabilityLines,
  formatDoctorAvailabilitySummary,
  getDoctorLongLeaves,
  getActiveLongLeaveForDate,
  validateLongLeaveEntry,
  buildHospitalTreatmentOptions,
  getTreatmentSurgeryCost,
  validateTreatmentSurgeryCost,
  validateTreatmentPriceRange,
  findHospitalTreatmentBySelection,
  buildRegistrationFormFromAppointment,
  validatePatientRegistrationForm,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getPatientVisitType,
  filterOpdRegistryAppointments,
  buildGlobalPatientAuditRecords,
  searchGlobalPatients,
  getRegisteredPatientId,
  resolveAppointmentBookedBy,
  buildMasterAdminArrivedRows,
  buildGlobalPatientRegistryRows,
  filterAndSortMasterAdminRows,
  buildPrimaryComplaintOptions,
  validatePatientAppointmentEditForm,
  resolveDateRangeBounds,
  matchesDateRange,
  getEffectiveSalesFollowUpDate,
  isSalesLeadPendingFollowUp,
  getSalesFollowUpCategory,
  computeSalesFollowUpSummary,
  getSalesPendingFollowUpAppointments,
  filterSalesPendingFollowUps,
  formatBookedByDisplay,
  isArrivedOrPostArrivalStatus,
  getEffectiveSalesFollowUpTime,
  getEffectiveFollowUpNotes,
  getFollowUpDueState,
  isFollowUpDueOrOverdue,
  getActionablePendingFollowUps,
  getScheduledFutureFollowUps,
  getCompletedFollowUps,
  formatFollowUpTimeDisplay,
  hasAppointmentReachedArrived,
  hasAppointmentReachedStage,
  isStrictScheduledAppointment,
  matchesReportCardFilter,
  getCompletedSurgeryRevenueAmount,
  computeCompletedSurgeryRevenue,
  computeHospitalReportMetrics,
  applyReportPopupFilters,
  filterAppointmentsByDateRange,
  computePendingArrivalTasks,
  computeOverdueScheduledPendingTasks,
  isAppointmentOverdueScheduled,
  isAppointmentPendingArrivedUpdate,
  PENDING_ARRIVED_STATUS_OPTIONS,
  resolveRecordSource,
  computeDashboardSummaryCards,
  computeSourceReportSummary,
  resolveAppointmentTreatmentName,
  computeTreatmentReportSummary,
  applyTreatmentReportPopupFilters,
  getTreatmentPriceRange,
  formatTreatmentPriceRange,
  evaluateBudgetMatch,
  matchesTreatmentQuery,
  matchDirectoryHospitals,
  matchDirectoryDoctors,
  inferFollowUpTypeFromAppointment,
  getFollowUpScheduleBucket,
  isFollowUpActionableOnDate,
  organizeFollowUpsDashboard,
  filterFollowUpRecords,
  getPatientFollowUpHistory,
  resolveSynchronizedFollowUpRecords,
  getSynchronizedStageFollowUpCounts,
  getSalesStageFollowUpBucket,
  getSalesStageFollowUpAppointments,
  getSalesStageFollowUpCounts,
  getSalesStageFollowUpTiming,
  calculateDaysSinceFollowUp,
  formatDaysSinceFollowUpLabel,
  getLastFollowUpInfo,
  getSalesTodayPendingTasks,
  getValidNextStageStatuses,
  deduplicateAppointmentsById,
  filterSalesStageFollowUpAppointments,
  formatPatientNoteRoleLabel,
  formatPatientNoteDateTime,
  sortPatientNotesNewestFirst,
  matchesPatientNoteRecord,
  resolvePatientNoteTarget,
  normalizeDepartmentName,
  validateDepartmentName,
  resolveDepartmentOptions,
  FRONT_DESK_STAGE_STATUS_OPTIONS,
  isNonFollowUpStageStatus,
  validateSalesArrivedEditForm,
} from './hmsLogic';
import { canEditArrivedSalesFields } from './rbac';
import {
  DEMO_PRIMARY_COMPLAINTS,
  DEPARTMENTS,
  FOLLOW_UP_TYPES,
  FOLLOW_UP_WORKFLOW_STATUSES,
  SOURCE_LIST,
  STATUS_LIST,
  type Appointment,
  type Doctor,
  type FollowUpRecord,
  type Hospital,
  type HospitalTreatment,
  type Patient,
  type PatientNote,
} from '../types/hms';

const sampleHospitals: Hospital[] = [
  {
    id: 'hosp-1',
    name: 'City General Hospital',
    code: 'CGH',
    address: '123 Healthcare Ave',
    phone: '+1 555-0192',
    email: 'admin@cgh.hms',
    contactPerson: 'Dr. Chen',
    status: 'active',
  },
  {
    id: 'hosp-2',
    name: 'St. Jude Medical Center',
    code: 'SJM',
    address: '456 Wellness Blvd',
    phone: '+1 555-0489',
    email: 'info@sjm.hms',
    contactPerson: 'Sarah',
    status: 'active',
  },
];

const sampleAppointments: Appointment[] = [
  {
    id: 'apt-1',
    hospitalId: 'hosp-1',
    patientId: 'PID-1001',
    patientName: 'Alice Johnson',
    patientMobile: '+1 555-9011',
    age: 45,
    gender: 'Female',
    department: 'Cardiology',
    doctorName: 'Dr. Elizabeth Warren',
    appointmentDate: '2026-11-27',
    appointmentTime: '09:30 AM',
    bookingSource: 'Google / YouTube / Website',
    status: 'Scheduled',
    chiefComplaint: 'Chest pain',
    remarks: 'Initial ECG',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [],
    createdAt: '2026-11-27T08:00:00Z',
  },
  {
    id: 'apt-2',
    hospitalId: 'hosp-2',
    patientId: 'PID-1002',
    patientName: 'Michael Smith',
    patientMobile: '+1 555-9022',
    age: 58,
    gender: 'Male',
    department: 'Orthopedics',
    doctorName: 'Dr. James Wilson',
    appointmentDate: '2026-11-28',
    appointmentTime: '11:00 AM',
    bookingSource: 'FB / Insta / WhatsApp',
    status: 'Arrived',
    chiefComplaint: 'Knee pain',
    remarks: 'Checked in',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [],
    createdAt: '2026-11-27T09:00:00Z',
  },
];

test('SOURCE_LIST and STATUS_LIST match exact requested dropdown options without duplicates', () => {
  assert.deepEqual([...SOURCE_LIST], [
    'Google / YouTube / Website',
    'FB / Insta / WhatsApp',
    'Self / Old Patient / Relative',
    'Friend + Online',
    'Hospital Billboards',
    'Doctor Recommended',
    'Others',
  ]);
  assert.deepEqual([...STATUS_LIST], [
    'Arrived',
    'Medication Done',
    'Package Proposal',
    'Surgery Recommended',
    'Surgery Scheduled',
    'Follow-Up Surgery',
    'Surgery Cancelled',
    'Surgery Completed',
    'Scheduled',
    'Follow Up',
    'No Show',
  ]);
  assert.equal(new Set(SOURCE_LIST).size, SOURCE_LIST.length);
  assert.equal(new Set(STATUS_LIST).size, STATUS_LIST.length);
});

test('filterAppointments filters by hospital, status, source, date, and search term', () => {
  const bySearch = filterAppointments(sampleAppointments, {
    searchTerm: 'alice',
    statusFilter: 'All',
    sourceFilter: 'All Sources',
    dateFilter: '',
    hospitalFilter: 'All',
  });
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].id, 'apt-1');

  const bySource = filterAppointments(sampleAppointments, {
    searchTerm: '',
    statusFilter: 'All',
    sourceFilter: 'FB / Insta / WhatsApp',
    dateFilter: '',
    hospitalFilter: 'All',
  });
  assert.equal(bySource.length, 1);
  assert.equal(bySource[0].id, 'apt-2');

  const byHospitalAndStatus = filterAppointments(sampleAppointments, {
    searchTerm: '',
    statusFilter: 'Arrived',
    dateFilter: '',
    hospitalFilter: 'hosp-2',
  });
  assert.equal(byHospitalAndStatus.length, 1);
  assert.equal(byHospitalAndStatus[0].patientId, 'PID-1002');

  const byScopedHospital = filterAppointments(sampleAppointments, {
    searchTerm: '',
    statusFilter: 'All',
    dateFilter: '',
    hospitalFilter: 'All',
    scopedHospitalId: 'hosp-1',
  });
  assert.equal(byScopedHospital.length, 1);
  assert.equal(byScopedHospital[0].hospitalId, 'hosp-1');
});

test('paginateItems handles boundaries and empty lists safely', () => {
  const items = Array.from({ length: 23 }, (_, i) => i + 1);
  const p1 = paginateItems(items, 1, 10);
  assert.equal(p1.items.length, 10);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.startIndex, 1);
  assert.equal(p1.endIndex, 10);

  const p3 = paginateItems(items, 3, 10);
  assert.equal(p3.items.length, 3);
  assert.equal(p3.startIndex, 21);
  assert.equal(p3.endIndex, 23);

  const empty = paginateItems([], 2, 10);
  assert.equal(empty.items.length, 0);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.currentPage, 1);
  assert.equal(empty.startIndex, 0);
});

test('validateBookingForm catches missing fields and duplicate appointments', () => {
  const invalidErrors = validateBookingForm(
    {
      hospitalId: '',
      patientMobile: '123',
      patientName: '',
      age: '-5',
      gender: 'Male',
      address: '',
      department: 'Cardiology',
      doctorName: '',
      appointmentDate: '',
      appointmentTime: '',
      chiefComplaint: '',
      remarks: '',
    },
    'admin',
    sampleAppointments
  );
  assert.ok(invalidErrors.hospitalId);
  assert.ok(invalidErrors.patientMobile);
  assert.ok(invalidErrors.patientName);
  assert.ok(invalidErrors.chiefComplaint);
  assert.ok(invalidErrors.age);
  assert.ok(invalidErrors.doctorName);

  const duplicateForm = {
    hospitalId: 'hosp-1',
    patientMobile: '+1 555-9011',
    patientName: 'Alice Johnson',
    age: '45',
    gender: 'Female',
    address: '',
    department: 'Cardiology',
    doctorName: 'Dr. Elizabeth Warren',
    appointmentDate: '2026-11-27',
    appointmentTime: '09:30 AM',
    chiefComplaint: 'Follow up',
    remarks: '',
  };
  const duplicateErrors = validateBookingForm(duplicateForm, 'admin', sampleAppointments);
  assert.equal(duplicateErrors.appointmentTime, undefined);

  // Conditional visibility & required validation for Source Name / Details
  assert.equal(isSourceDetailsRequired('Doctor Recommended'), true);
  assert.equal(isSourceDetailsRequired('Others'), true);
  assert.equal(isSourceDetailsRequired('Google / YouTube / Website'), false);
  assert.equal(isSourceDetailsRequired('FB / Insta / WhatsApp'), false);

  // Missing sourceDetails when Lead Source is 'Doctor Recommended'
  const docRecErr = validateBookingForm(
    { ...duplicateForm, bookingSource: 'Doctor Recommended', sourceDetails: '', remarks: '' },
    'admin',
    []
  );
  assert.ok(docRecErr.sourceDetails);

  // Missing sourceDetails when Lead Source is 'Others'
  const othersErr = validateBookingForm(
    { ...duplicateForm, bookingSource: 'Others', sourceDetails: '', remarks: '' },
    'admin',
    []
  );
  assert.ok(othersErr.sourceDetails);

  // Valid sourceDetails provided for 'Doctor Recommended'
  const docRecValid = validateBookingForm(
    { ...duplicateForm, bookingSource: 'Doctor Recommended', sourceDetails: 'Dr. Smith Referral' },
    'admin',
    []
  );
  assert.equal(docRecValid.sourceDetails, undefined);

  // Hidden when Lead Source is another source; no validation required
  const standardSource = validateBookingForm(
    { ...duplicateForm, bookingSource: 'Google / YouTube / Website', sourceDetails: '' },
    'admin',
    []
  );
  assert.equal(standardSource.sourceDetails, undefined);
});

test('validateHospitalForm and validateStatusUpdateForm enforce required fields', () => {
  const hospErrs = validateHospitalForm({
    name: '',
    code: '',
    address: '',
    phone: '',
    contactPerson: '',
    status: 'active',
  });
  assert.ok(hospErrs.name);
  assert.ok(hospErrs.phone);

  const statusErrs = validateStatusUpdateForm({
    status: 'Surgery Scheduled',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
  });
  assert.ok(statusErrs.remarks);
  assert.ok(statusErrs.surgeryDate);
  assert.ok(statusErrs.surgeryName);
});

test('formatAppointmentsCSV escapes quotes and maps hospital names', () => {
  const csv = formatAppointmentsCSV(sampleAppointments, sampleHospitals);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].includes('"City General Hospital"'));
  assert.ok(lines[1].includes('"Alice Johnson"'));
});

test('getPatientAppointments matches by patientId or mobile', () => {
  const pat: Patient = {
    id: 'pat-1',
    patientId: 'PID-1001',
    name: 'Alice Johnson',
    mobile: '+1 555-9011',
    age: 45,
    gender: 'Female',
    address: '',
    email: '',
    bloodGroup: 'A+',
    medicalHistory: '',
  };
  const history = getPatientAppointments(pat, sampleAppointments);
  assert.equal(history.length, 1);
  assert.equal(history[0].id, 'apt-1');
});

test('getHospitalCardCounts and filterHospitalQueue match 100% across all 8 card filters', () => {
  const todayDate = '2026-11-27';
  const makeApt = (
    id: string,
    status: Appointment['status'],
    appointmentDate: string,
    followUpDate = '',
    bookingSource = 'Google / YouTube / Website'
  ): Appointment => ({
    id,
    hospitalId: 'hosp-1',
    patientId: `PID-${id}`,
    patientName: `Patient ${id}`,
    patientMobile: `+1 555-000${id}`,
    age: 35,
    gender: 'Female',
    department: 'Cardiology',
    doctorName: 'Dr. Test',
    appointmentDate,
    appointmentTime: '10:00 AM',
    bookingSource,
    status,
    chiefComplaint: 'Checkup',
    remarks: '',
    followUpDate,
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [],
    createdAt: '2026-11-27T08:00:00Z',
  });

  const queueAppointments: Appointment[] = [
    makeApt('1', 'Scheduled', todayDate, '', 'Google / YouTube / Website'),
    makeApt('2', 'Arrived', todayDate, '', 'Doctor Recommended'),
    makeApt('3', 'Medication Done', '2026-11-26', '2026-12-01', 'FB / Insta / WhatsApp'),
    makeApt('4', 'Follow Up', '2026-11-26', '2026-12-05', 'Self / Old Patient / Relative'),
    makeApt('5', 'Surgery Scheduled', '2026-11-28', '', 'Hospital Billboards'),
    makeApt('6', 'Surgery Completed', '2026-11-25', '', 'Friend + Online'),
    makeApt('7', 'Cancelled', '2026-11-25', '', 'Others'),
    makeApt('8', 'Package Proposal', '2026-11-24', '', 'Doctor Recommended'),
  ];

  const counts = getHospitalCardCounts(queueAppointments, todayDate);
  assert.deepEqual(counts, {
    today: 2,
    Scheduled: 1,
    Arrived: 1,
    'Medication Done': 1,
    'Follow Up': 1,
    'Surgery Scheduled': 1,
    'Surgery Completed': 1,
    Cancelled: 1,
  });

  // Verify every card filter matches its exact card count
  assert.equal(filterHospitalQueue(queueAppointments, 'today', todayDate).length, counts.today);
  assert.equal(filterHospitalQueue(queueAppointments, 'Scheduled', todayDate).length, counts.Scheduled);
  assert.equal(filterHospitalQueue(queueAppointments, 'Arrived', todayDate).length, counts.Arrived);
  assert.equal(
    filterHospitalQueue(queueAppointments, 'Medication Done', todayDate).length,
    counts['Medication Done']
  );
  assert.equal(
    filterHospitalQueue(queueAppointments, 'Follow Up', todayDate).length,
    counts['Follow Up']
  );
  assert.equal(
    filterHospitalQueue(queueAppointments, 'Surgery Scheduled', todayDate).length,
    counts['Surgery Scheduled']
  );
  assert.equal(
    filterHospitalQueue(queueAppointments, 'Surgery Completed', todayDate).length,
    counts['Surgery Completed']
  );
  assert.equal(
    filterHospitalQueue(queueAppointments, 'Cancelled', todayDate).length,
    counts.Cancelled
  );

  // 'all' restores active queue (excluding Cancelled)
  const allActive = filterHospitalQueue(queueAppointments, 'all', todayDate);
  assert.equal(allActive.length, 7);
  assert.ok(!allActive.some((a) => a.status === 'Cancelled'));

  // Search, department, source, stage, and date filters compose cleanly with active card filter
  const arrivedFilteredBySearch = filterHospitalQueue(queueAppointments, 'Arrived', todayDate, {
    searchTerm: 'Patient 2',
    dateFilter: todayDate,
    departmentFilter: 'Cardiology',
    sourceFilter: 'Doctor Recommended',
    stageFilter: 'Arrived',
  });
  assert.equal(arrivedFilteredBySearch.length, 1);
  assert.equal(arrivedFilteredBySearch[0].id, '2');

  const byStageAndSource = filterHospitalQueue(queueAppointments, 'all', todayDate, {
    sourceFilter: 'Doctor Recommended',
    stageFilter: 'Package Proposal',
  });
  assert.equal(byStageAndSource.length, 1);
  assert.equal(byStageAndSource[0].id, '8');

  const mismatchedDept = filterHospitalQueue(queueAppointments, 'Arrived', todayDate, {
    departmentFilter: 'Orthopedics',
  });
  assert.equal(mismatchedDept.length, 0);
});

test('computeAppointmentTrend, computeStatusBreakdown, and getPatientInitials compute accurately', () => {
  const todayDate = '2026-11-27';
  const trend = computeAppointmentTrend(sampleAppointments, todayDate, 7);
  assert.equal(trend.length, 7);
  assert.equal(trend[6].date, todayDate);
  assert.equal(trend[6].isToday, true);
  assert.equal(trend[6].count, 1); // apt-1 is 2026-11-27

  const breakdown = computeStatusBreakdown(sampleAppointments);
  assert.equal(breakdown.total, 2);
  assert.equal(breakdown.arrivedCount, 1);
  assert.equal(breakdown.scheduledCount, 1);
  assert.equal(breakdown.arrivedPct, 50);
  assert.equal(breakdown.scheduledPct, 50);
  assert.equal(breakdown.othersPct, 0);

  const emptyBreakdown = computeStatusBreakdown([]);
  assert.equal(emptyBreakdown.total, 0);
  assert.equal(emptyBreakdown.primaryPct, 0);

  assert.equal(getPatientInitials('Alice Johnson'), 'AJ');
  assert.equal(getPatientInitials('Ramesh'), 'RA');
  assert.equal(getPatientInitials(''), 'PT');
});

test('Hospital Reports compute Clinical Workflow Breakdown with revenue, Department-Wise Volume, and Doctor-Wise Volume', () => {
  const makeReportApt = (
    id: string,
    status: string,
    department: string,
    doctorName: string,
    revenue?: number
  ): Appointment => ({
    id,
    hospitalId: 'hosp-1',
    patientId: `PID-${id}`,
    patientName: `Patient ${id}`,
    patientMobile: `+1 555-100${id}`,
    age: 40,
    gender: 'Female',
    department,
    doctorName,
    appointmentDate: '2026-11-30',
    appointmentTime: '10:00 AM',
    bookingSource: 'Google / YouTube / Website',
    status,
    chiefComplaint: 'Checkup',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    revenue,
    statusHistory: [],
    createdAt: '2026-11-30T08:00:00Z',
  });

  const reportDoctors: Doctor[] = [
    {
      id: 'doc-1',
      hospitalId: 'hosp-1',
      name: 'Dr. Elizabeth Warren',
      department: 'Cardiology',
      specialization: 'Interventional Cardiology',
      phone: '+1 555-1111',
    },
    {
      id: 'doc-2',
      hospitalId: 'hosp-1',
      name: 'Dr. Marcus Vance',
      department: 'Orthopedics',
      specialization: 'Joint Replacement',
      phone: '+1 555-2222',
    },
    {
      id: 'doc-3',
      hospitalId: 'hosp-1',
      name: 'Dr. Sophia Martinez',
      department: 'Neurology',
      specialization: 'Stroke Specialist',
      phone: '+1 555-3333',
    },
    {
      id: 'doc-4',
      hospitalId: 'hosp-2',
      name: 'Dr. Other Hospital',
      department: 'Pediatrics',
      specialization: 'General',
      phone: '+1 555-4444',
    },
  ];

  const reportAppointments: Appointment[] = [
    makeReportApt('1', 'Scheduled', 'Cardiology', 'Dr. Elizabeth Warren'), // $0
    makeReportApt('2', 'Arrived', 'Cardiology', 'Dr. Elizabeth Warren'), // $50
    makeReportApt('3', 'Medication Done', 'Orthopedics', 'Dr. Marcus Vance'), // $220
    makeReportApt('4', 'Surgery Completed', 'Orthopedics', 'Dr. Marcus Vance', 4000), // custom ₹4,000
    makeReportApt('5', 'Surgery Cancelled', 'Cardiology', 'Dr. Elizabeth Warren', 999), // Surgery Cancelled always ₹0
    makeReportApt('6', 'Package Proposal', 'Cardiology', 'Dr. Elizabeth Warren'), // ₹350
    makeReportApt('7', 'Follow Up', 'Orthopedics', 'Dr. Marcus Vance'), // $100
  ];

  const workflow = computeClinicalWorkflowReport(reportAppointments);
  assert.equal(workflow.totalPatients, 7);
  assert.equal(workflow.totalRevenue, 4720); // 0 + 50 + 220 + 4000 + 0 + 350 + 100
  assert.equal(workflow.stages.length, STATUS_LIST.length);

  const scheduledStage = workflow.stages.find((s) => s.status === 'Scheduled');
  assert.equal(scheduledStage?.count, 1);
  assert.equal(scheduledStage?.isRevenueStage, false);
  assert.equal(scheduledStage?.revenue, 0);

  const arrivedStage = workflow.stages.find((s) => s.status === 'Arrived');
  assert.equal(arrivedStage?.count, 1);
  assert.equal(arrivedStage?.isRevenueStage, true);
  assert.equal(arrivedStage?.revenue, 50);

  const pkgProposalStage = workflow.stages.find((s) => s.status === 'Package Proposal');
  assert.equal(pkgProposalStage?.count, 1);
  assert.equal(pkgProposalStage?.isRevenueStage, true);
  assert.equal(pkgProposalStage?.revenue, 350);

  const surgCompletedStage = workflow.stages.find((s) => s.status === 'Surgery Completed');
  assert.equal(surgCompletedStage?.count, 1);
  assert.equal(surgCompletedStage?.revenue, 4000);

  const surgCancelledStage = workflow.stages.find((s) => s.status === 'Surgery Cancelled');
  assert.equal(surgCancelledStage?.count, 1);
  assert.equal(surgCancelledStage?.isRevenueStage, false);
  assert.equal(surgCancelledStage?.revenue, 0);

  assert.equal(formatCurrency(workflow.totalRevenue), '₹4,720');

  const deptVolume = computeDepartmentVolumeReport(reportAppointments);
  assert.deepEqual(deptVolume, [
    { department: 'Cardiology', totalPatients: 4, pct: 57 },
    { department: 'Orthopedics', totalPatients: 3, pct: 43 },
  ]);

  const docVolume = computeDoctorVolumeReport(reportAppointments, reportDoctors, 'hosp-1');
  assert.equal(docVolume.length, 3); // Excludes doc-4 from hosp-2, includes Dr. Sophia Martinez with 0
  assert.deepEqual(docVolume[0], {
    doctorName: 'Dr. Elizabeth Warren',
    department: 'Cardiology',
    totalPatients: 4,
    pct: 57,
  });
  assert.deepEqual(docVolume[1], {
    doctorName: 'Dr. Marcus Vance',
    department: 'Orthopedics',
    totalPatients: 3,
    pct: 43,
  });
  assert.deepEqual(docVolume[2], {
    doctorName: 'Dr. Sophia Martinez',
    department: 'Neurology',
    totalPatients: 0,
    pct: 0,
  });
});

test('Surgery Budget and Final Surgery Amount currency parsing, validation, independence, and reporting', () => {
  assert.deepEqual(parseCurrencyInput(''), { valid: true, isEmpty: true, amount: null });
  assert.deepEqual(parseCurrencyInput('2,500.50'), { valid: true, isEmpty: false, amount: 2500.5 });
  assert.equal(parseCurrencyInput('-100').valid, false);
  assert.equal(parseCurrencyInput('abc').valid, false);
  assert.equal(parseCurrencyInput('100.123').valid, false);

  const invalidBudgetErrs = validateStatusUpdateForm({
    status: 'Package Proposal',
    remarks: 'Shared surgical package quote',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeryBudget: '-50',
  });
  assert.ok(invalidBudgetErrs.surgeryBudget);

  const validBudgetErrs = validateStatusUpdateForm({
    status: 'Package Proposal',
    remarks: 'Agreed surgical package budget',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: 'Appendectomy',
    surgeryBudget: '2500',
  });
  assert.equal(Object.keys(validBudgetErrs).length, 0);

  const missingFinalErrs = validateStatusUpdateForm({
    status: 'Surgery Completed',
    remarks: 'Procedure completed successfully',
    followUpDate: '',
    surgeryDate: '2026-11-30',
    surgeryName: 'Appendectomy',
    surgeryBudget: '2500',
    finalSurgeryAmount: '',
  });
  assert.ok(missingFinalErrs.finalSurgeryAmount);

  const invalidFinalErrs = validateStatusUpdateForm({
    status: 'Surgery Completed',
    remarks: 'Procedure completed successfully',
    followUpDate: '',
    surgeryDate: '2026-11-30',
    surgeryName: 'Appendectomy',
    surgeryBudget: '2500',
    finalSurgeryAmount: 'invalid',
  });
  assert.ok(invalidFinalErrs.finalSurgeryAmount);

  const validCompletedErrs = validateStatusUpdateForm({
    status: 'Surgery Completed',
    remarks: 'Procedure completed successfully',
    followUpDate: '',
    surgeryDate: '2026-11-30',
    surgeryCompletedDate: '2026-12-01',
    surgeryName: 'Appendectomy',
    surgeryBudget: '2500',
    finalSurgeryAmount: '3200.75',
  });
  assert.equal(Object.keys(validCompletedErrs).length, 0);

  const completedApt: Appointment = {
    ...sampleAppointments[0],
    status: 'Surgery Completed',
    surgeryBudget: 2500,
    finalSurgeryAmount: 3200.75,
  };
  const proposalApt: Appointment = {
    ...sampleAppointments[1],
    status: 'Package Proposal',
    surgeryBudget: 1800,
    finalSurgeryAmount: null,
  };

  assert.equal(getAppointmentRevenue(completedApt), 3200.75);
  assert.equal(completedApt.surgeryBudget, 2500);
  assert.equal(formatCurrency(completedApt.surgeryBudget), '₹2,500');
  assert.equal(formatCurrency(completedApt.finalSurgeryAmount!), '₹3,200.75');

  const summary = computeSurgeryFinancialSummary([completedApt, proposalApt]);
  assert.deepEqual(summary, {
    budgetedCount: 2,
    totalSurgeryBudget: 4300,
    completedCount: 1,
    totalFinalSurgeryAmount: 3200.75,
  });

  const report = computeClinicalWorkflowReport([completedApt, proposalApt]);
  const completedStage = report.stages.find((s) => s.status === 'Surgery Completed');
  assert.equal(completedStage?.revenue, 3200.75);
  assert.equal(report.totalRevenue, 3200.75 + 350);

  const csv = formatAppointmentsCSV([completedApt], sampleHospitals);
  assert.ok(csv.includes('Surgery Budget,Final Surgery Amount'));
  assert.ok(csv.includes('"2500","3200.75"'));
});

test('Confirmation status, Today Confirmation summary/queue, Pending Follow-Up queue, and badge counts work independently of clinical status', () => {
  const todayDate = '2026-11-30';
  const makeFollowUpApt = (
    id: string,
    appointmentDate: string,
    appointmentTime: string,
    status: Appointment['status'],
    confirmationStatus?: Appointment['confirmationStatus'],
    rescheduledFrom?: Appointment['rescheduledFrom']
  ): Appointment => ({
    ...sampleAppointments[0],
    id,
    patientId: `PID-${id}`,
    patientName: `Patient ${id}`,
    patientMobile: `+1 555-700${id}`,
    appointmentDate,
    appointmentTime,
    status,
    confirmationStatus,
    rescheduledFrom: rescheduledFrom ?? null,
  });

  const apts: Appointment[] = [
    // Today pending confirmation
    makeFollowUpApt('1', todayDate, '11:30 AM', 'Scheduled', undefined),
    // Today confirmed, still Scheduled (must NOT auto-mark Arrived)
    makeFollowUpApt('2', todayDate, '09:30 AM', 'Scheduled', 'Confirmed'),
    // Today Not Confirmed
    makeFollowUpApt('3', todayDate, '10:00 AM', 'Scheduled', 'Not Confirmed'),
    // Today already Arrived & Confirmed (counted in Today summary, NOT in pending follow-up queue)
    makeFollowUpApt('4', todayDate, '09:00 AM', 'Arrived', 'Confirmed'),
    // Rescheduled away from today to tomorrow
    makeFollowUpApt('5', '2026-12-01', '02:15 PM', 'Scheduled', 'Rescheduled', {
      date: todayDate,
      time: '03:00 PM',
      rescheduledAt: '2026-11-30T08:15:00Z',
      rescheduledBy: 'CGH Staff',
    }),
    // Future pending confirmation
    makeFollowUpApt('6', '2026-12-02', '09:00 AM', 'Scheduled', 'Pending Confirmation'),
    // Today Not Arrived (excluded from active today confirmation summary and earns $0 revenue)
    makeFollowUpApt('7', todayDate, '08:30 AM', 'Not Arrived', 'Confirmed'),
  ];

  assert.equal(getConfirmationStatus(apts[0]), 'Pending Confirmation');
  assert.equal(getConfirmationStatus(apts[1]), 'Confirmed');
  assert.equal(getAppointmentRevenue(apts[6]), 0);

  const summary = computeTodayConfirmationSummary(apts, todayDate);
  assert.deepEqual(summary, {
    totalToday: 4, // ids 1, 2, 3, 4 (excludes 5 moved to Dec 1, 6 on Dec 2, 7 Not Arrived)
    confirmed: 2, // ids 2 and 4
    pending: 2, // ids 1 (Pending Confirmation) and 3 (Not Confirmed)
    notConfirmed: 1, // id 3
    rescheduled: 1, // id 5 (rescheduledFrom todayDate)
  });

  const todayQueue = getTodayConfirmationQueue(apts, todayDate);
  assert.deepEqual(
    todayQueue.map((a) => a.id),
    ['1', '3', '2'] // Pending Confirmation -> Not Confirmed -> Confirmed, excludes Arrived & Not Arrived
  );

  // Today's Appointment Confirmation popup queue: ONLY appointments requiring confirmation
  const todayPendingOnly = getTodayPendingConfirmations(apts, todayDate);
  assert.deepEqual(
    todayPendingOnly.map((a) => a.id),
    ['1', '3'] // Excludes Confirmed (2, 4), Rescheduled (5), Future (6), and Not Arrived (7)
  );

  const followUpQueue = getPendingFollowUpAppointments(apts, todayDate);
  assert.deepEqual(
    followUpQueue.map((a) => a.id),
    ['1', '3', '6'] // Strictly pending follow-up leads only (excludes Confirmed '2' and Rescheduled '5')
  );

  // Badge counts Pending Confirmation + Not Confirmed + RNR + Call scheduled today or upcoming: ids 1, 3, 6
  assert.equal(getPendingConfirmationBadgeCount(apts, todayDate), 3);
});

test('Pending Arrival Alerts detect overdue appointments and compute elapsed time cleanly', () => {
  const todayDate = '2026-11-30';
  const now = new Date(2026, 10, 30, 11, 45, 0, 0); // Nov 30, 2026 11:45 AM local time

  const ms = parseAppointmentDateTimeMs(todayDate, '09:30 AM');
  assert.ok(ms !== null && ms < now.getTime());

  assert.deepEqual(formatElapsedSince(todayDate, '09:30 AM', now), {
    isPast: true,
    elapsedMinutes: 135,
    label: '2h 15m overdue',
  });
  assert.deepEqual(formatElapsedSince(todayDate, '11:00 AM', now), {
    isPast: true,
    elapsedMinutes: 45,
    label: '45 min overdue',
  });
  assert.deepEqual(formatElapsedSince(todayDate, '12:15 PM', now), {
    isPast: false,
    elapsedMinutes: 0,
    label: 'Upcoming',
  });

  const candidates: Appointment[] = [
    {
      ...sampleAppointments[0],
      id: 'overdue-1',
      appointmentDate: todayDate,
      appointmentTime: '09:30 AM',
      status: 'Scheduled',
      confirmationStatus: 'Confirmed',
    },
    {
      ...sampleAppointments[0],
      id: 'overdue-2',
      appointmentDate: todayDate,
      appointmentTime: '11:00 AM',
      status: 'Scheduled',
      confirmationStatus: 'Pending Confirmation',
    },
    {
      ...sampleAppointments[0],
      id: 'already-arrived',
      appointmentDate: todayDate,
      appointmentTime: '09:00 AM',
      status: 'Arrived',
      confirmationStatus: 'Confirmed',
    },
    {
      ...sampleAppointments[0],
      id: 'already-not-arrived',
      appointmentDate: todayDate,
      appointmentTime: '09:00 AM',
      status: 'Not Arrived',
      confirmationStatus: 'Pending Confirmation',
    },
    {
      ...sampleAppointments[0],
      id: 'future-today',
      appointmentDate: todayDate,
      appointmentTime: '03:00 PM',
      status: 'Scheduled',
    },
  ];

  const alerts = getPendingArrivalAlerts(candidates, todayDate, now);
  assert.deepEqual(
    alerts.map((a) => [a.appointment.id, a.confirmationStatus, a.elapsedLabel]),
    [
      ['overdue-1', 'Confirmed', '2h 15m overdue'],
      ['overdue-2', 'Pending Confirmation', '45 min overdue'],
    ]
  );
});

test('validateRescheduleForm and validateActionNote enforce duplicate protection and required notes', () => {
  const existing: Appointment[] = [
    {
      ...sampleAppointments[0],
      id: 'apt-a',
      hospitalId: 'hosp-1',
      patientMobile: '+1 555-9011',
      appointmentDate: '2026-11-30',
      appointmentTime: '09:30 AM',
      status: 'Scheduled',
    },
    {
      ...sampleAppointments[0],
      id: 'apt-b',
      hospitalId: 'hosp-1',
      patientMobile: '+1 555-9011',
      appointmentDate: '2026-12-01',
      appointmentTime: '10:30 AM',
      status: 'Scheduled',
    },
  ];

  // Same date and time rejected
  const sameSlotErrs = validateRescheduleForm(existing[0], '2026-11-30', '09:30 AM', existing);
  assert.ok(sameSlotErrs.appointmentTime);

  // Already-booked time slots are NOT locked; rescheduling to another active appointment's time is allowed
  const sameTimeOtherAptErrs = validateRescheduleForm(existing[0], '2026-12-01', '10:30 AM', existing);
  assert.equal(Object.keys(sameTimeOtherAptErrs).length, 0);

  // Valid new slot passes
  const validSlotErrs = validateRescheduleForm(existing[0], '2026-12-01', '11:30 AM', existing);
  assert.equal(Object.keys(validSlotErrs).length, 0);

  // Note validation
  assert.ok(validateActionNote('   ', 'Note is required.').length > 0);
  assert.equal(validateActionNote('Patient requested afternoon slot', 'Note is required.'), '');
});

test('Doctor availability defaults, duplicate/overlap prevention, and booking slot filtering work accurately', () => {
  const legacyDoc: Doctor = {
    id: 'doc-1',
    hospitalId: 'hosp-1',
    name: 'Dr. Elizabeth Warren',
    department: 'Cardiology',
    specialization: 'Interventional Cardiology',
    phone: '+1 555-1111',
  };

  assert.equal(getDoctorAvailabilityStatus(legacyDoc), 'Available');
  assert.equal(getDoctorAvailabilitySchedule(legacyDoc).length, 6);
  assert.deepEqual(formatDoctorAvailabilityLines(legacyDoc), ['Mon – Sat · 09:00 AM – 05:00 PM']);

  assert.equal(getWeekdayFromIsoDate('2026-11-30'), 'Mon');
  assert.equal(getWeekdayFromIsoDate('2026-12-01'), 'Tue');
  assert.equal(getWeekdayFromIsoDate('2026-12-06'), 'Sun');

  const customSchedule = [
    { id: 'slot-1', day: 'Mon' as const, startTime: '09:00 AM', endTime: '12:30 PM' },
    { id: 'slot-2', day: 'Wed' as const, startTime: '02:00 PM', endTime: '05:00 PM' },
  ];

  // Exact duplicate rejected
  assert.ok(
    validateDoctorScheduleEntry(
      { day: 'Mon', startTime: '09:00 AM', endTime: '12:30 PM' },
      customSchedule
    ).includes('Duplicate availability entry')
  );

  // Overlapping slot on same day rejected
  assert.ok(
    validateDoctorScheduleEntry(
      { day: 'Mon', startTime: '11:00 AM', endTime: '02:00 PM' },
      customSchedule
    ).includes('overlaps')
  );

  // Editing existing slot excludes itself from duplicate/overlap check
  assert.equal(
    validateDoctorScheduleEntry(
      { day: 'Mon', startTime: '09:30 AM', endTime: '01:00 PM' },
      customSchedule,
      'slot-1'
    ),
    ''
  );

  // Non-overlapping second shift on same day allowed
  assert.equal(
    validateDoctorScheduleEntry(
      { day: 'Mon', startTime: '02:00 PM', endTime: '05:00 PM' },
      customSchedule
    ),
    ''
  );

  // Overall update validation rejects empty schedules when Available, allows when On Leave
  assert.ok(validateDoctorAvailabilityUpdate('Available', []).length > 0);
  assert.equal(validateDoctorAvailabilityUpdate('On Leave', []), '');
  assert.equal(validateDoctorAvailabilityUpdate('Available', customSchedule), '');

  const updatedDoc: Doctor = {
    ...legacyDoc,
    availabilityStatus: 'Available',
    availability: customSchedule,
  };

  // On Monday 2026-11-30 (09:00 AM - 12:30 PM), dynamic 30-min clinic slots should be returned (no forced 45-min gap)
  const monSlots = getAvailableTimeSlotsForDoctor(updatedDoc, '2026-11-30');
  assert.deepEqual(monSlots, [
    '09:00 AM',
    '09:30 AM',
    '10:00 AM',
    '10:30 AM',
    '11:00 AM',
    '11:30 AM',
    '12:00 PM',
    '12:30 PM',
  ]);

  // On Tuesday 2026-12-01, doctor has no schedule -> 0 slots
  assert.deepEqual(getAvailableTimeSlotsForDoctor(updatedDoc, '2026-12-01'), []);

  // Booking validation rejects out-of-window time slot and unavailable weekday
  const invalidTimeBooking = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientMobile: '+1 555-9099',
      patientName: 'Test Patient',
      age: '40',
      gender: 'Female',
      department: 'Cardiology',
      doctorName: 'Dr. Elizabeth Warren',
      appointmentDate: '2026-11-30',
      appointmentTime: '03:00 PM',
      address: '',
      chiefComplaint: '',
      remarks: '',
    },
    'hospital',
    [],
    'hosp-1',
    [updatedDoc]
  );
  assert.ok(invalidTimeBooking.appointmentTime);

  const onLeaveDoc: Doctor = {
    ...updatedDoc,
    availabilityStatus: 'On Leave',
  };
  assert.equal(formatDoctorAvailabilitySummary(onLeaveDoc), 'On Leave');
  assert.deepEqual(getAvailableTimeSlotsForDoctor(onLeaveDoc, '2026-11-30'), []);

  const onLeaveBooking = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientMobile: '+1 555-9099',
      patientName: 'Test Patient',
      age: '40',
      gender: 'Female',
      department: 'Cardiology',
      doctorName: 'Dr. Elizabeth Warren',
      appointmentDate: '2026-11-30',
      appointmentTime: '10:00 AM',
      address: '',
      chiefComplaint: '',
      remarks: '',
    },
    'hospital',
    [],
    'hosp-1',
    [onLeaveDoc]
  );
  assert.ok(onLeaveBooking.doctorName);
});

test('Multiple time slots per weekday and Long Leave dates are respected in booking and validation', () => {
  const docWithMultiAndLeave: Doctor = {
    id: 'doc-multi',
    hospitalId: 'hosp-1',
    name: 'Dr. Elizabeth Warren',
    department: 'Cardiology',
    specialization: 'Interventional Cardiology',
    phone: '+1 555-1111',
    availabilityStatus: 'Available',
    availability: [
      { id: 's1', day: 'Mon', startTime: '09:00 AM', endTime: '12:00 PM' },
      { id: 's2', day: 'Mon', startTime: '05:30 PM', endTime: '07:00 PM' },
    ],
    longLeaves: [
      {
        id: 'lv-1',
        startDate: '2026-12-07',
        endDate: '2026-12-10',
        reason: 'International Medical Conference',
      },
    ],
  };

  assert.equal(getDoctorLongLeaves(docWithMultiAndLeave).length, 1);

  // Monday Nov 30 (not on long leave) returns both morning and evening schedule slots dynamically without 45-min gaps
  const monMultiSlots = getAvailableTimeSlotsForDoctor(docWithMultiAndLeave, '2026-11-30');
  assert.deepEqual(monMultiSlots, [
    '09:00 AM',
    '09:30 AM',
    '10:00 AM',
    '10:30 AM',
    '11:00 AM',
    '11:30 AM',
    '12:00 PM',
    '05:30 PM',
    '06:00 PM',
    '06:30 PM',
    '07:00 PM',
  ]);

  // Monday Dec 7 falls inside longLeaves (2026-12-07 to 2026-12-10) -> 0 available slots!
  const activeLeave = getActiveLongLeaveForDate(docWithMultiAndLeave, '2026-12-07');
  assert.equal(activeLeave?.reason, 'International Medical Conference');
  assert.deepEqual(getAvailableTimeSlotsForDoctor(docWithMultiAndLeave, '2026-12-07'), []);

  // Booking on Dec 7 fails with long-leave date & reason message
  const leaveErrs = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientMobile: '+1 555-9099',
      patientName: 'Test Patient',
      age: '40',
      gender: 'Female',
      department: 'Cardiology',
      doctorName: 'Dr. Elizabeth Warren',
      appointmentDate: '2026-12-07',
      appointmentTime: '10:00 AM',
      address: '',
      chiefComplaint: '',
      remarks: '',
    },
    'hospital',
    [],
    'hosp-1',
    [docWithMultiAndLeave]
  );
  assert.ok(leaveErrs.appointmentDate?.includes('Long Leave'));
  assert.ok(leaveErrs.appointmentDate?.includes('International Medical Conference'));

  // Long leave entry validation catches inverted dates, missing reason, and overlaps
  assert.ok(
    validateLongLeaveEntry({
      startDate: '2026-12-10',
      endDate: '2026-12-08',
      reason: 'Vacation',
    }).includes('earlier than start date')
  );
  assert.ok(
    validateLongLeaveEntry({
      startDate: '2026-12-12',
      endDate: '2026-12-15',
      reason: '   ',
    }).includes('reason')
  );
  assert.ok(
    validateLongLeaveEntry(
      { startDate: '2026-12-09', endDate: '2026-12-12', reason: 'Overlap' },
      docWithMultiAndLeave.longLeaves
    ).includes('Overlaps')
  );
  assert.equal(
    validateLongLeaveEntry(
      { startDate: '2026-12-11', endDate: '2026-12-13', reason: 'Personal Leave' },
      docWithMultiAndLeave.longLeaves
    ),
    ''
  );
});

test('buildRegistrationFormFromAppointment auto-fills booking info and handles new vs returning patients', () => {
  const newBookingApt: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-new',
    patientId: 'PID-2001',
    patientName: 'Priya Nair',
    patientMobile: '+1 555-8821',
    age: null,
    gender: '',
    doctorName: 'Dr. Elizabeth Warren',
    chiefComplaint: 'Persistent migraine',
    bookingSource: 'Doctor Recommended',
    sourceDetails: 'Dr. Arjun Rao',
    remarks: '',
  };

  const prefillNew = buildRegistrationFormFromAppointment(newBookingApt, null);
  assert.deepEqual(prefillNew, {
    age: '',
    gender: '',
    mobile: '+1 555-8821',
    condition: 'Persistent migraine',
    occupation: '',
    assignedDoctor: 'Dr. Elizabeth Warren',
    howDidYouHearAboutUs: 'Doctor Recommended',
    hasInsurance: 'No',
    insuranceCompany: '',
    sourceDetails: 'Dr. Arjun Rao',
  });

  // Legacy fallback: remarks populates sourceDetails when bookingSource is Doctor Recommended / Others
  const legacyApt: Appointment = {
    ...newBookingApt,
    sourceDetails: '',
    remarks: 'Referred by Dr. Kapoor Clinic',
  };
  assert.equal(
    buildRegistrationFormFromAppointment(legacyApt, null).sourceDetails,
    'Referred by Dr. Kapoor Clinic'
  );

  // Returning patient pre-fills existing profile age, gender, occupation, and insurance
  const returningPatient: Patient = {
    id: 'pat-ret',
    patientId: 'PID-2001',
    name: 'Priya Nair',
    mobile: '+1 555-8821',
    age: 34,
    gender: 'Female',
    address: '',
    email: '',
    bloodGroup: 'O+',
    medicalHistory: 'Migraine',
    occupation: 'Architect',
    hasInsurance: 'Yes',
    insuranceCompany: 'BlueCross',
  };
  const prefillReturning = buildRegistrationFormFromAppointment(newBookingApt, returningPatient);
  assert.equal(prefillReturning.age, '34');
  assert.equal(prefillReturning.gender, 'Female');
  assert.equal(prefillReturning.occupation, 'Architect');
  assert.equal(prefillReturning.hasInsurance, 'Yes');
  assert.equal(prefillReturning.insuranceCompany, 'BlueCross');
});

test('validatePatientRegistrationForm enforces required fields and conditional Insurance Company Name', () => {
  const missingErrs = validatePatientRegistrationForm({
    age: '',
    gender: '',
    mobile: '123',
    condition: '',
    occupation: '',
    assignedDoctor: '',
    howDidYouHearAboutUs: 'Google / YouTube / Website',
    hasInsurance: 'Yes',
    insuranceCompany: '   ',
    sourceDetails: '',
  });
  assert.ok(missingErrs.age);
  assert.ok(missingErrs.gender);
  assert.ok(missingErrs.mobile);
  assert.ok(missingErrs.assignedDoctor);
  assert.ok(missingErrs.insuranceCompany);

  // When Insurance is No, empty insuranceCompany must NOT fail validation
  const validNoInsurance = validatePatientRegistrationForm({
    age: '0',
    gender: 'Female',
    mobile: '+1 555-9011',
    condition: 'Routine pediatric check',
    occupation: '',
    assignedDoctor: 'Dr. Elizabeth Warren',
    howDidYouHearAboutUs: 'Google / YouTube / Website',
    hasInsurance: 'No',
    insuranceCompany: '',
    sourceDetails: '',
  });
  assert.equal(Object.keys(validNoInsurance).length, 0);

  // When Insurance is Yes with a company name, passes validation
  const validWithInsurance = validatePatientRegistrationForm({
    age: '42',
    gender: 'Male',
    mobile: '+1 555-9011',
    condition: 'Knee pain',
    occupation: 'Teacher',
    assignedDoctor: 'Dr. James Wilson',
    howDidYouHearAboutUs: 'Doctor Recommended',
    hasInsurance: 'Yes',
    insuranceCompany: 'Aetna Health',
    sourceDetails: 'Dr. Patel',
  });
  assert.equal(Object.keys(validWithInsurance).length, 0);
});

test('buildHospitalTreatmentOptions and validateBookingForm enforce hospital-scoped required Primary Complaint', () => {
  const treatments: HospitalTreatment[] = [
    {
      id: 't1',
      hospitalId: 'hosp-1',
      name: 'Coronary Angioplasty',
      department: 'Cardiology',
      description: 'Heart artery procedure',
      price: 2500,
    },
    {
      id: 't2',
      hospitalId: 'hosp-1',
      name: 'Total Knee Replacement',
      department: 'Orthopedics',
      price: 4200,
    },
    {
      id: 't3',
      hospitalId: 'hosp-2',
      name: 'Laparoscopic Appendectomy',
      department: 'General Surgery',
      price: 3100,
    },
  ];

  // Strictly returns only hosp-1 treatments (no hosp-2 treatments, no hardcoded defaults)
  const hosp1Opts = buildHospitalTreatmentOptions(treatments, 'hosp-1');
  assert.deepEqual(
    hosp1Opts.map((o) => o.value),
    ['Coronary Angioplasty', 'Total Knee Replacement']
  );

  // Empty when no hospital selected or hospital has no treatments
  assert.deepEqual(buildHospitalTreatmentOptions(treatments, ''), []);
  assert.deepEqual(buildHospitalTreatmentOptions(treatments, 'hosp-3'), []);

  const baseForm = {
    hospitalId: 'hosp-1',
    patientMobile: '+1 555-9099',
    patientName: 'Test Patient',
    doctorName: 'Dr. Elizabeth Warren',
    appointmentDate: '2026-12-01',
    appointmentTime: '10:00 AM',
    bookingSource: 'Google / YouTube / Website',
  };

  // Missing primary complaint fails validation
  const missingErr = validateBookingForm(
    { ...baseForm, chiefComplaint: '' },
    'admin',
    [],
    undefined,
    undefined,
    treatments
  );
  assert.ok(missingErr.chiefComplaint);

  // Selecting another hospital's treatment fails validation
  const otherHospErr = validateBookingForm(
    { ...baseForm, chiefComplaint: 'Laparoscopic Appendectomy' },
    'admin',
    [],
    undefined,
    undefined,
    treatments
  );
  assert.ok(otherHospErr.chiefComplaint);

  // Selecting a valid treatment for hosp-1 passes validation
  const validRes = validateBookingForm(
    { ...baseForm, chiefComplaint: 'Coronary Angioplasty' },
    'admin',
    [],
    undefined,
    undefined,
    treatments
  );
  assert.equal(validRes.chiefComplaint, undefined);
});

test('Status-based workflow actions: Surgery Completed closes lead, Package Proposal requires amount & remarks, Surgery Cancelled requires reason & earns $0', () => {
  // 1. Surgery Completed automatically marks lead as Closed
  const completedApt: Appointment = {
    ...sampleAppointments[0],
    id: 'wf-1',
    status: 'Surgery Completed',
    finalSurgeryAmount: 4200,
  };
  const openApt: Appointment = {
    ...sampleAppointments[1],
    id: 'wf-2',
    status: 'Package Proposal',
    packageAmount: 3100,
    packageRemarks: 'Includes 3-day ward stay & post-op physiotherapy',
  };
  const cancelledSurgeryApt: Appointment = {
    ...sampleAppointments[2],
    id: 'wf-3',
    status: 'Surgery Cancelled',
    cancellationReason: 'Patient Requested Postponement',
  };

  assert.equal(getLeadStatus(completedApt), 'Closed');
  assert.equal(getLeadStatus(openApt), 'Open');
  assert.equal(getLeadStatus(cancelledSurgeryApt), 'Open');
  assert.equal(getAppointmentRevenue(cancelledSurgeryApt), 0);

  const leadSummary = computeLeadStatusSummary([completedApt, openApt, cancelledSurgeryApt]);
  assert.deepEqual(leadSummary, {
    totalLeads: 3,
    closedLeads: 1,
    openLeads: 2,
    surgeryCancelledCount: 1,
    packageProposalCount: 1,
    totalPackageAmount: 3100,
  });

  // 2. Package Proposal requires both Package Amount and Remarks
  const pkgMissingBoth = validateStatusUpdateForm({
    status: 'Package Proposal',
    remarks: '   ',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    packageAmount: '',
  });
  assert.ok(pkgMissingBoth.packageAmount);
  assert.ok(pkgMissingBoth.remarks);

  const pkgValid = validateStatusUpdateForm({
    status: 'Package Proposal',
    remarks: 'All-inclusive cardiac stent package quoted to family.',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: 'Cardiac Stent',
    packageAmount: '3100',
  });
  assert.equal(Object.keys(pkgValid).length, 0);

  // 3. Surgery Cancelled requires mandatory Cancellation Reason
  const cancelMissingReason = validateStatusUpdateForm({
    status: 'Surgery Cancelled',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    cancellationReason: '',
  });
  assert.ok(cancelMissingReason.cancellationReason);

  const cancelValid = validateStatusUpdateForm({
    status: 'Surgery Cancelled',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    cancellationReason: 'Medical Unfitness / Comorbidity',
  });
  assert.equal(Object.keys(cancelValid).length, 0);

  // 4. CSV export includes Lead Status, Package Amount, Package Remarks, and Cancellation Reason
  const csv = formatAppointmentsCSV([completedApt, openApt, cancelledSurgeryApt], sampleHospitals);
  assert.ok(csv.includes('Lead Status'));
  assert.ok(csv.includes('Package Amount,Package Remarks,Cancellation Reason'));
  assert.ok(csv.includes('"Closed"'));
  assert.ok(csv.includes('"3100","Includes 3-day ward stay & post-op physiotherapy"'));
  assert.ok(csv.includes('"Patient Requested Postponement"'));
});

test('Appointment Management actual status, visit types, OPD registry, and global search audit requirements', () => {
  const aptScheduled: Appointment = {
    ...sampleAppointments[0],
    id: 'a-1',
    status: 'Scheduled',
    confirmationStatus: 'Confirmed',
    appointmentDate: '2026-11-30',
  };
  const aptArrivedRegistered: Appointment = {
    ...sampleAppointments[1],
    id: 'a-2',
    hospitalId: 'hosp-1',
    status: 'Arrived',
    registrationCompleted: true,
    arrivalDate: '2026-11-30',
    appointmentDate: '2026-11-30',
  };
  const aptRescheduled: Appointment = {
    ...sampleAppointments[0],
    id: 'a-3',
    status: 'Scheduled',
    confirmationStatus: 'Rescheduled',
    appointmentDate: '2026-12-01',
    rescheduledFrom: { date: '2026-11-30', time: '09:00 AM', rescheduledAt: '', rescheduledBy: 'Staff' },
  };

  // 1. Actual clinical status is strictly separated from confirmation status and visit type
  assert.equal(getActualAppointmentStatus(aptScheduled), 'Scheduled');
  assert.equal(getActualAppointmentStatus(aptArrivedRegistered), 'Arrived');
  assert.equal(getActualAppointmentStatus(aptRescheduled), 'Scheduled');
  assert.equal(
    getActualAppointmentStatus({ ...aptScheduled, status: 'Revisit', isRevisit: true }),
    'Scheduled'
  );

  // 2. Visit types deterministically computed from history
  const allApts = [aptScheduled, aptArrivedRegistered, aptRescheduled];
  assert.equal(getAppointmentVisitType(aptScheduled, allApts), 'New');
  // Second appointment for same patient is Revisit
  const aptRevisit: Appointment = {
    ...aptScheduled,
    id: 'a-4',
    patientId: 'PID-1001',
    patientMobile: '+1 555-9011',
    appointmentDate: '2026-12-05',
  };
  assert.equal(getAppointmentVisitType(aptRevisit, [...allApts, aptRevisit]), 'Revisit');

  // 3. OPD Registry filters arrived + registrationCompleted appointments
  const opdFiltered = filterOpdRegistryAppointments([aptScheduled, aptArrivedRegistered], {
    hospitalId: 'hosp-1',
    dateFilter: '2026-11-30',
    searchTerm: '',
    statusFilter: 'All',
    doctorFilter: 'All',
    visitTypeFilter: 'All',
  });
  assert.equal(opdFiltered.length, 1);
  assert.equal(opdFiltered[0].id, 'a-2');

  // 4. Global search & audit records
  const samplePatient: Patient = {
    id: 'p-1',
    hospitalId: 'hosp-1',
    patientId: 'PID-1001',
    name: 'Alice Johnson',
    mobile: '+1 555-9011',
    age: 45,
    gender: 'Female',
    address: '',
    email: '',
    bloodGroup: 'A+',
    medicalHistory: '',
  };
  const auditRecords = buildGlobalPatientAuditRecords([samplePatient], [aptScheduled, aptRevisit], 'hosp-1');
  assert.equal(auditRecords.length, 1);
  assert.equal(auditRecords[0].totalVisits, 2);

  const searchResults = searchGlobalPatients(auditRecords, {
    searchTerm: 'Alice',
    visitTypeFilter: 'All',
    registrationFilter: 'All',
  });
  assert.equal(searchResults.length, 1);

  // 5. getRegisteredPatientId returns assigned Patient ID only after arrival and registration completion
  assert.equal(getRegisteredPatientId(aptScheduled, samplePatient, allApts), '');
  assert.equal(getRegisteredPatientId(null, samplePatient, [aptScheduled]), '');
  const registeredPatient: Patient = {
    ...samplePatient,
    patientId: 'CASE-2026-009',
    caseNumber: 'CASE-2026-009',
    registrationCompleted: true,
  };
  assert.equal(
    getRegisteredPatientId(aptArrivedRegistered, registeredPatient, allApts),
    'CASE-2026-009'
  );
  assert.equal(getRegisteredPatientId(null, registeredPatient, allApts), 'CASE-2026-009');
});

test('Active Patient Queue displays only the current updated appointment after single or multiple reschedules without old duplicate entries', () => {
  const todayDate = '2026-12-01';
  const oldRecord: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-old-1',
    hospitalId: 'hosp-1',
    patientId: 'PID-1001',
    patientName: 'Alice Johnson',
    patientMobile: '+1 555-9011',
    appointmentDate: '2026-11-30',
    appointmentTime: '10:00 AM',
    status: 'Scheduled',
    createdAt: '2026-11-30T08:00:00.000Z',
  };

  // First reschedule: moved from 2026-11-30 10:00 AM to 2026-12-01 11:30 AM
  const firstReschedule: Appointment = {
    ...oldRecord,
    id: 'apt-resched-1',
    appointmentDate: '2026-12-01',
    appointmentTime: '11:30 AM',
    confirmationStatus: 'Rescheduled',
    rescheduledFrom: {
      date: '2026-11-30',
      time: '10:00 AM',
      rescheduledAt: '2026-11-30T09:00:00.000Z',
      rescheduledBy: 'Staff',
    },
    rescheduleHistory: [
      {
        date: '2026-11-30',
        time: '10:00 AM',
        rescheduledAt: '2026-11-30T09:00:00.000Z',
        rescheduledBy: 'Staff',
      },
    ],
  };

  const queueAfterFirst = filterHospitalQueue([oldRecord, firstReschedule], 'all', todayDate);
  assert.equal(queueAfterFirst.length, 1);
  assert.equal(queueAfterFirst[0].id, 'apt-resched-1');
  assert.equal(queueAfterFirst[0].appointmentDate, '2026-12-01');
  assert.equal(queueAfterFirst[0].appointmentTime, '11:30 AM');

  // Second and third reschedules on the same appointment (multiple reschedules)
  const multipleRescheduled: Appointment = {
    ...firstReschedule,
    appointmentDate: '2026-12-04',
    appointmentTime: '03:15 PM',
    rescheduledFrom: {
      date: '2026-12-02',
      time: '01:00 PM',
      rescheduledAt: '2026-12-01T11:00:00.000Z',
      rescheduledBy: 'Staff',
    },
    rescheduleHistory: [
      ...(firstReschedule.rescheduleHistory || []),
      {
        date: '2026-12-01',
        time: '11:30 AM',
        rescheduledAt: '2026-12-01T10:00:00.000Z',
        rescheduledBy: 'Staff',
      },
      {
        date: '2026-12-02',
        time: '01:00 PM',
        rescheduledAt: '2026-12-01T11:00:00.000Z',
        rescheduledBy: 'Staff',
      },
    ],
  };

  const queueAfterMultiple = filterHospitalQueue(
    [oldRecord, firstReschedule, multipleRescheduled],
    'all',
    todayDate
  );
  assert.equal(queueAfterMultiple.length, 1);
  assert.equal(queueAfterMultiple[0].appointmentDate, '2026-12-04');
  assert.equal(queueAfterMultiple[0].appointmentTime, '03:15 PM');
});

test('Master Admin Arrived Patients & Global Patient Registry: creator attribution, deduplication, reschedule/revisit preservation, filtering, and sorting', () => {
  const multiHospitals: Hospital[] = [
    ...sampleHospitals,
    {
      id: 'hosp-3',
      name: 'Metro Care Hub',
      code: 'MCH',
      address: '789 Recovery Road',
      phone: '+1 555-0923',
      email: 'info@metrocare.hms',
      contactPerson: 'Mark Vance',
      status: 'active',
    },
  ];

  const multiPatients: Patient[] = [
    {
      id: 'p-101',
      patientId: 'PID-2001',
      caseNumber: 'PID-2001',
      name: 'Aarav Mehta',
      mobile: '+1 555-7001',
      age: 36,
      gender: 'Male',
      address: '',
      email: '',
      bloodGroup: 'O+',
      medicalHistory: '',
      hospitalId: 'hosp-1',
      registrationCompleted: true,
      registeredAt: '2026-11-28T09:15:00.000Z',
      createdAt: '2026-11-28T09:00:00.000Z',
    },
    // Duplicate patient record with same patientId/mobile (should be deduplicated in Global Registry)
    {
      id: 'p-101-dup',
      patientId: 'PID-2001',
      name: 'Aarav Mehta',
      mobile: '+1 555-7001',
      age: 36,
      gender: 'Male',
      address: '',
      email: '',
      bloodGroup: 'O+',
      medicalHistory: '',
      hospitalId: 'hosp-1',
      registrationCompleted: false,
      createdAt: '2026-11-27T09:00:00.000Z',
    },
    {
      id: 'p-102',
      patientId: 'PID-2002',
      name: 'Neha Kapoor',
      mobile: '+1 555-7002',
      age: 42,
      gender: 'Female',
      address: '',
      email: '',
      bloodGroup: 'A+',
      medicalHistory: '',
      hospitalId: 'hosp-2',
      registrationCompleted: true,
      createdAt: '2026-11-29T10:00:00.000Z',
    },
    {
      id: 'p-103',
      patientId: 'PID-2003',
      name: 'Vikram Singh',
      mobile: '+1 555-7003',
      age: 50,
      gender: 'Male',
      address: '',
      email: '',
      bloodGroup: 'B+',
      medicalHistory: '',
      hospitalId: 'hosp-3',
      registrationCompleted: false,
      createdAt: '2026-11-30T08:00:00.000Z',
    },
  ];

  const aptFrontOfficeArrived: Appointment = {
    id: 'apt-ma-1',
    hospitalId: 'hosp-1',
    patientId: 'PID-2001',
    patientName: 'Aarav Mehta',
    patientMobile: '+1 555-7001',
    age: 36,
    gender: 'Male',
    department: 'Cardiology',
    doctorName: 'Dr. Elizabeth Warren',
    appointmentDate: '2026-12-01',
    appointmentTime: '09:30 AM',
    bookingSource: 'Hospital Billboards',
    status: 'Arrived',
    bookedBy: 'Priya Nair',
    bookedByRole: 'Front Office',
    originalBookedBy: 'Priya Nair',
    bookingDate: '2026-11-28',
    chiefComplaint: 'Coronary Angioplasty',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    rescheduledFrom: {
      date: '2026-11-29',
      time: '09:00 AM',
      rescheduledAt: '2026-11-29T08:00:00.000Z',
      rescheduledBy: 'City General Hospital Staff',
    },
    statusHistory: [
      {
        status: 'Scheduled',
        actionType: 'booking',
        timestamp: '2026-11-28T09:00:00.000Z',
        updatedBy: 'Hospital Staff',
        remarks: 'Initial booking',
      },
      {
        status: 'Arrived',
        actionType: 'arrival',
        timestamp: '2026-12-01T09:15:00.000Z',
        updatedBy: 'Hospital Staff',
        remarks: 'Checked in',
      },
    ],
    createdAt: '2026-11-28T09:00:00.000Z',
  };

  // Sales Team booking with generic statusHistory label but actual salesperson name
  const aptSalesOrigin: Appointment = {
    id: 'apt-ma-2-orig',
    hospitalId: 'hosp-2',
    patientId: 'PID-2002',
    patientName: 'Neha Kapoor',
    patientMobile: '+1 555-7002',
    age: 42,
    gender: 'Female',
    department: 'General Surgery',
    doctorName: 'Dr. James Wilson',
    appointmentDate: '2026-11-29',
    appointmentTime: '11:00 AM',
    bookingSource: 'FB / Insta / WhatsApp',
    status: 'Medication Done',
    bookedBy: 'Sales Team',
    salespersonName: 'Rahul Verma',
    bookedByRole: 'Sales Team',
    bookingDate: '2026-11-27',
    chiefComplaint: 'Laparoscopic Appendectomy',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [
      {
        status: 'Scheduled',
        actionType: 'booking',
        timestamp: '2026-11-27T10:00:00.000Z',
        updatedBy: 'Sales Team',
        remarks: 'Booked by sales',
      },
    ],
    createdAt: '2026-11-27T10:00:00.000Z',
  };

  // Revisit linked to Sales Team original appointment -> must preserve Rahul Verma as Booked By
  const aptSalesRevisitArrived: Appointment = {
    id: 'apt-ma-2-revisit',
    hospitalId: 'hosp-2',
    patientId: 'PID-2002',
    patientName: 'Neha Kapoor',
    patientMobile: '+1 555-7002',
    age: 42,
    gender: 'Female',
    department: 'General Surgery',
    doctorName: 'Dr. James Wilson',
    appointmentDate: '2026-12-02',
    appointmentTime: '02:15 PM',
    bookingSource: 'Self / Old Patient / Relative',
    status: 'Arrived',
    isRevisit: true,
    previousAppointmentId: 'apt-ma-2-orig',
    bookedBy: 'Front Desk Staff',
    bookingDate: '2026-12-01',
    chiefComplaint: 'Laparoscopic Appendectomy',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [
      {
        status: 'Scheduled',
        actionType: 'revisit',
        timestamp: '2026-12-01T10:00:00.000Z',
        updatedBy: 'Front Desk Staff',
        remarks: 'Revisit booked',
      },
      {
        status: 'Arrived',
        actionType: 'arrival',
        timestamp: '2026-12-02T14:00:00.000Z',
        updatedBy: 'Front Desk',
        remarks: 'Arrived',
      },
    ],
    createdAt: '2026-12-01T10:00:00.000Z',
  };

  // Acquire OPD Team booking (Scheduled, NOT Arrived -> must appear in Global Registry only, NOT Arrived Patients)
  const aptAcquireOpdScheduled: Appointment = {
    id: 'apt-ma-3',
    hospitalId: 'hosp-3',
    patientId: 'PID-2003',
    patientName: 'Vikram Singh',
    patientMobile: '+1 555-7003',
    age: 50,
    gender: 'Male',
    department: 'Ophthalmology',
    doctorName: 'Dr. David Kim',
    appointmentDate: '2026-12-03',
    appointmentTime: '10:00 AM',
    bookingSource: 'Google / YouTube / Website',
    status: 'Scheduled',
    bookedBy: 'Acquire OPD Team',
    acquireOpdMemberName: 'Karthik Rao',
    bookedByRole: 'Acquire OPD Team',
    bookingDate: '2026-11-30',
    chiefComplaint: 'Laser Cataract Surgery',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [
      {
        status: 'Scheduled',
        actionType: 'booking',
        timestamp: '2026-11-30T08:00:00.000Z',
        updatedBy: 'Acquire OPD Team',
        remarks: 'Booked by Acquire OPD',
      },
    ],
    createdAt: '2026-11-30T08:00:00.000Z',
  };

  const allApts = [
    aptFrontOfficeArrived,
    aptSalesOrigin,
    aptSalesRevisitArrived,
    aptAcquireOpdScheduled,
  ];

  // 1. Arrived Patients filters arrived and post-arrival statuses across all hospitals
  const arrivedRows = buildMasterAdminArrivedRows(allApts, multiPatients, multiHospitals);
  assert.equal(arrivedRows.length, 3);
  assert.ok(
    arrivedRows.every((r) =>
      ['arrived', 'medication done'].includes(r.currentStatus.toLowerCase())
    )
  );

  const aaravArrived = arrivedRows.find((r) => r.patientId === 'PID-2001');
  assert.ok(aaravArrived);
  assert.equal(aaravArrived.hospitalName, 'City General Hospital');
  assert.equal(aaravArrived.bookedBy, 'Priya Nair'); // skips generic Hospital Staff
  assert.equal(aaravArrived.visitType, 'New');
  assert.equal(aaravArrived.bookingDate, '2026-11-28');
  assert.equal(aaravArrived.appointmentDate, '2026-12-01');

  const nehaArrived = arrivedRows.find((r) => r.patientId === 'PID-2002' && r.visitType === 'Revisit');
  assert.ok(nehaArrived);
  assert.equal(nehaArrived.hospitalName, 'St. Jude Medical Center');
  assert.equal(nehaArrived.bookedBy, 'Rahul Verma'); // preserved original Salesperson across revisit
  assert.equal(nehaArrived.visitType, 'Revisit');

  // 2. Global Patient Registry deduplicates patients and includes all statuses across all hospitals
  const globalRows = buildGlobalPatientRegistryRows(multiPatients, allApts, multiHospitals);
  assert.equal(globalRows.length, 3); // 4 input patient entries deduplicated to 3 unique patients
  const vikramGlobal = globalRows.find((r) => r.patientId === 'PID-2003');
  assert.ok(vikramGlobal);
  assert.equal(vikramGlobal.hospitalName, 'Metro Care Hub');
  assert.equal(vikramGlobal.bookedBy, 'Karthik Rao'); // skips generic 'Acquire OPD Team'
  assert.equal(vikramGlobal.currentStatus, 'Scheduled');
  assert.equal(vikramGlobal.visitType, 'New');

  const creatorResolved = resolveAppointmentBookedBy(
    aptSalesRevisitArrived,
    allApts,
    multiHospitals
  );
  assert.equal(creatorResolved.name, 'Rahul Verma');
  assert.equal(creatorResolved.role, 'Sales Team');

  // 3. Search, Hospital filter, Date filter, and Sorting
  const hospFiltered = filterAndSortMasterAdminRows(globalRows, {
    hospitalFilter: 'hosp-3',
  });
  assert.equal(hospFiltered.length, 1);
  assert.equal(hospFiltered[0].patientId, 'PID-2003');

  const searchFiltered = filterAndSortMasterAdminRows(globalRows, {
    searchTerm: 'Rahul Verma',
  });
  assert.equal(searchFiltered.length, 1);
  assert.equal(searchFiltered[0].patientName, 'Neha Kapoor');

  const dateFiltered = filterAndSortMasterAdminRows(arrivedRows, {
    bookingDateFilter: '2026-11-28',
  });
  assert.equal(dateFiltered.length, 1);
  assert.equal(dateFiltered[0].patientId, 'PID-2001');

  const sortedAsc = filterAndSortMasterAdminRows(globalRows, {
    sortBy: 'patientName',
    sortDir: 'asc',
  });
  assert.deepEqual(
    sortedAsc.map((r) => r.patientName),
    ['Aarav Mehta', 'Neha Kapoor', 'Vikram Singh']
  );

  const sortedByApptDesc = filterAndSortMasterAdminRows(globalRows, {
    sortBy: 'appointmentDate',
    sortDir: 'desc',
  });
  assert.deepEqual(
    sortedByApptDesc.map((r) => r.appointmentDate),
    ['2026-12-03', '2026-12-02', '2026-12-01']
  );
});

test('DEMO_PRIMARY_COMPLAINTS and buildPrimaryComplaintOptions keep Other strictly last and validate demo complaints cleanly', () => {
  assert.equal(DEMO_PRIMARY_COMPLAINTS[DEMO_PRIMARY_COMPLAINTS.length - 1], 'Other');
  assert.ok(DEMO_PRIMARY_COMPLAINTS.includes('Piles'));
  assert.ok(DEMO_PRIMARY_COMPLAINTS.includes('Hernia'));
  assert.ok(DEMO_PRIMARY_COMPLAINTS.includes('Endometriosis'));

  const treatments: HospitalTreatment[] = [
    {
      id: 'trt-1',
      hospitalId: 'hosp-1',
      name: 'Coronary Angioplasty',
      department: 'Cardiology',
    },
    {
      id: 'trt-dup-demo',
      hospitalId: 'hosp-1',
      name: 'Hernia',
      department: 'General Surgery',
    },
  ];

  // Even when hospital has 0 treatments (hosp-3), returns all demo complaints with 'Other' last
  const emptyHospOptions = buildPrimaryComplaintOptions(treatments, 'hosp-3');
  assert.equal(emptyHospOptions.length, DEMO_PRIMARY_COMPLAINTS.length);
  assert.equal(emptyHospOptions[emptyHospOptions.length - 1].value, 'Other');

  // Merges hospital treatments + demo options without duplicating 'Hernia' and keeps 'Other' strictly last
  const merged = buildPrimaryComplaintOptions(treatments, 'hosp-1');
  const values = merged.map((o) => o.value);
  assert.equal(values[values.length - 1], 'Other');
  assert.equal(values.filter((v) => v.toLowerCase() === 'hernia').length, 1);
  assert.ok(values.includes('Coronary Angioplasty'));
  assert.ok(values.includes('Gallstones'));

  // Accepts demo primary complaints even when hospitalTreatments array is empty
  const validDemoErrs = validateBookingForm(
    {
      hospitalId: 'hosp-3',
      patientMobile: '+91 9876543210',
      patientName: 'Rohan Kulkarni',
      doctorName: 'Dr. Test',
      appointmentDate: '2026-12-05',
      appointmentTime: '10:00 AM',
      bookingSource: 'Google / YouTube / Website',
      chiefComplaint: 'Kidney Stones',
    },
    'admin',
    [],
    undefined,
    undefined,
    []
  );
  assert.equal(validDemoErrs.chiefComplaint, undefined);

  const validOtherErrs = validateBookingForm(
    {
      hospitalId: 'hosp-3',
      patientMobile: '+91 9876543210',
      patientName: 'Rohan Kulkarni',
      doctorName: 'Dr. Test',
      appointmentDate: '2026-12-05',
      appointmentTime: '10:00 AM',
      bookingSource: 'Google / YouTube / Website',
      chiefComplaint: 'Other',
    },
    'admin',
    [],
    undefined,
    undefined,
    []
  );
  assert.equal(validOtherErrs.chiefComplaint, undefined);
});

test('validatePatientAppointmentEditForm enforces required fields, duplicate slot check, and preserves historical values', () => {
  const baseEditForm = {
    patientName: 'Alice Johnson',
    patientMobile: '+1 555-9011',
    age: '45',
    gender: 'Female',
    address: '123 Main St',
    bloodGroup: 'A+',
    occupation: 'Engineer',
    medicalHistory: 'Mild hypertension',
    hasInsurance: 'Yes' as const,
    insuranceCompany: 'Star Health',
    chiefComplaint: 'Hernia',
    doctorName: 'Dr. Elizabeth Warren',
    department: 'Cardiology',
    appointmentDate: '2026-11-27',
    appointmentTime: '09:30 AM',
    bookingSource: 'Google / YouTube / Website',
    sourceDetails: '',
    followUpDate: '',
    remarks: 'Initial ECG',
  };

  // Valid edit of own appointment excludes self (apt-1) from duplicate collision check
  const selfEditErrs = validatePatientAppointmentEditForm(baseEditForm, {
    hasAppointment: true,
    editingAppointmentId: 'apt-1',
    hospitalId: 'hosp-1',
    existingAppointments: sampleAppointments,
    hospitalTreatments: [],
    initialComplaint: 'Chest pain',
    scheduleChanged: false,
  });
  assert.equal(Object.keys(selfEditErrs).length, 0);

  // Invalid age, missing insurance company when Yes, and missing sourceDetails when Doctor Recommended
  const invalidErrs = validatePatientAppointmentEditForm(
    {
      ...baseEditForm,
      patientName: '  ',
      patientMobile: '123',
      age: '150',
      hasInsurance: 'Yes',
      insuranceCompany: '',
      bookingSource: 'Doctor Recommended',
      sourceDetails: '',
    },
    {
      hasAppointment: true,
      editingAppointmentId: 'apt-1',
      hospitalId: 'hosp-1',
    }
  );
  assert.ok(invalidErrs.patientName);
  assert.ok(invalidErrs.patientMobile);
  assert.ok(invalidErrs.age);
  assert.ok(invalidErrs.insuranceCompany);
  assert.ok(invalidErrs.sourceDetails);

  // Same-time slot booking across appointments is allowed (no automatic time-slot locking)
  const collidingApts: Appointment[] = [
    ...sampleAppointments,
    {
      ...sampleAppointments[0],
      id: 'apt-other-slot',
      appointmentDate: '2026-11-29',
      appointmentTime: '11:30 AM',
      status: 'Scheduled',
    },
  ];
  const collisionErrs = validatePatientAppointmentEditForm(
    {
      ...baseEditForm,
      appointmentDate: '2026-11-29',
      appointmentTime: '11:30 AM',
    },
    {
      hasAppointment: true,
      editingAppointmentId: 'apt-1',
      hospitalId: 'hosp-1',
      existingAppointments: collidingApts,
      scheduleChanged: false,
    }
  );
  assert.equal(collisionErrs.appointmentTime, undefined);

  // Schedule change checks doctor Long Leave when scheduleChanged = true
  const doctorWithLeave: Doctor = {
    id: 'doc-1',
    hospitalId: 'hosp-1',
    name: 'Dr. Elizabeth Warren',
    department: 'Cardiology',
    specialization: 'Cardiology',
    phone: '+1 555-1111',
    availabilityStatus: 'Available',
    longLeaves: [
      {
        id: 'lv-1',
        startDate: '2026-12-07',
        endDate: '2026-12-10',
        reason: 'Medical Conference',
      },
    ],
  };
  const leaveErrs = validatePatientAppointmentEditForm(
    {
      ...baseEditForm,
      appointmentDate: '2026-12-08',
      appointmentTime: '10:00 AM',
    },
    {
      hasAppointment: true,
      editingAppointmentId: 'apt-1',
      hospitalId: 'hosp-1',
      doctors: [doctorWithLeave],
      scheduleChanged: true,
    }
  );
  assert.ok(leaveErrs.appointmentDate?.includes('Long Leave'));

  // Patient-only edit (no linked appointment) passes without requiring appointment slot fields
  const patientOnlyErrs = validatePatientAppointmentEditForm(
    {
      ...baseEditForm,
      chiefComplaint: '',
      doctorName: '',
      appointmentDate: '',
      appointmentTime: '',
      hasInsurance: 'No',
      insuranceCompany: '',
    },
    {
      hasAppointment: false,
    }
  );
  assert.equal(Object.keys(patientOnlyErrs).length, 0);
});

test('resolveDateRangeBounds and matchesDateRange support all Front Desk presets and custom ranges', () => {
  const today = '2026-12-15';

  assert.equal(resolveDateRangeBounds('all', today), null);
  assert.deepEqual(resolveDateRangeBounds('today', today), {
    startDate: '2026-12-15',
    endDate: '2026-12-15',
  });
  assert.deepEqual(resolveDateRangeBounds('yesterday', today), {
    startDate: '2026-12-14',
    endDate: '2026-12-14',
  });
  assert.deepEqual(resolveDateRangeBounds('last_7_days', today), {
    startDate: '2026-12-09',
    endDate: '2026-12-15',
  });
  assert.deepEqual(resolveDateRangeBounds('last_30_days', today), {
    startDate: '2026-11-16',
    endDate: '2026-12-15',
  });
  assert.deepEqual(resolveDateRangeBounds('this_month', today), {
    startDate: '2026-12-01',
    endDate: '2026-12-31',
  });
  // Reversed custom dates are normalized cleanly
  assert.deepEqual(resolveDateRangeBounds('custom', today, '2026-12-20', '2026-12-10'), {
    startDate: '2026-12-10',
    endDate: '2026-12-20',
  });

  assert.equal(
    matchesDateRange('2026-12-15', resolveDateRangeBounds('today', today)),
    true
  );
  assert.equal(
    matchesDateRange('2026-12-14', resolveDateRangeBounds('today', today)),
    false
  );
  assert.equal(
    matchesDateRange('', resolveDateRangeBounds('today', today)),
    false
  );
  assert.equal(matchesDateRange('', null), true);
});

test('Front Desk multi-select filters and single-appointment arrival movement preserve revisits and active stages', () => {
  const multiVisitPatient: Patient = {
    id: 'pat-mv',
    patientId: 'PID-7001',
    name: 'Meera Nair',
    mobile: '+91 9000011111',
    age: 34,
    gender: 'Female',
    address: '',
    email: '',
    bloodGroup: '',
    medicalHistory: 'Gallstones',
    hospitalId: 'hosp-1',
    createdAt: '2026-12-10T09:00:00.000Z',
  };

  const firstRegisteredVisit: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-mv-1',
    patientId: 'PID-7001',
    patientName: 'Meera Nair',
    patientMobile: '+91 9000011111',
    hospitalId: 'hosp-1',
    appointmentDate: '2026-12-15',
    appointmentTime: '09:30 AM',
    status: 'Arrived',
    registrationCompleted: true,
    salespersonName: 'Riya Sales',
  };

  const secondScheduledRevisit: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-mv-2',
    patientId: 'PID-7001',
    patientName: 'Meera Nair',
    patientMobile: '+91 9000011111',
    hospitalId: 'hosp-1',
    appointmentDate: '2026-12-15',
    appointmentTime: '04:00 PM',
    status: 'Scheduled',
    registrationCompleted: false,
    isRevisit: true,
    previousAppointmentId: 'apt-mv-1',
  };

  const notArrivedApt: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-na-1',
    patientId: 'PID-7002',
    patientName: 'Kiran Rao',
    patientMobile: '+91 9000022222',
    hospitalId: 'hosp-1',
    appointmentDate: '2026-12-14',
    appointmentTime: '11:00 AM',
    status: 'Not Arrived',
    registrationCompleted: false,
  };

  const dataset = [firstRegisteredVisit, secondScheduledRevisit, notArrivedApt];

  // Active Front Desk Appointments excludes apt-mv-1 (Arrived & registered) while keeping apt-mv-2 (Scheduled revisit)
  const todayAppointments = filterAppointments(dataset, {
    searchTerm: '',
    statusFilter: 'All',
    dateFilter: '',
    hospitalFilter: 'All',
    scopedHospitalId: 'hosp-1',
    dateStart: '2026-12-15',
    dateEnd: '2026-12-15',
    excludeOpdRegistered: true,
    excludeArrivedOrPostArrival: true,
    skipQueueDeduplication: true,
    allAppointmentsForVisitType: dataset,
    patientsForVisitType: [multiVisitPatient],
  });
  assert.deepEqual(
    todayAppointments.map((a) => a.id),
    ['apt-mv-2']
  );

  // Multi-select Status + Visit Type + Last 7 Days range works together (including Not Arrived)
  const rangeFiltered = filterAppointments(dataset, {
    searchTerm: '',
    statusFilter: 'All',
    dateFilter: '',
    hospitalFilter: 'All',
    scopedHospitalId: 'hosp-1',
    dateStart: '2026-12-09',
    dateEnd: '2026-12-15',
    visitTypeFilters: ['New', 'Revisit'],
    statusFilters: ['Scheduled', 'Not Arrived'],
    excludeOpdRegistered: true,
    excludeArrivedOrPostArrival: true,
    skipQueueDeduplication: true,
    allAppointmentsForVisitType: dataset,
    patientsForVisitType: [multiVisitPatient],
  });
  assert.deepEqual(
    rangeFiltered.map((a) => a.id).sort(),
    ['apt-mv-2', 'apt-na-1']
  );

  // Arrived Patients keeps the registered visit even as stage changes through downstream clinical stages
  const downstreamStages = [
    'Arrived',
    'Medication Done',
    'Package Proposal',
    'Surgery Scheduled',
    'Follow Up',
    'Surgery Completed',
  ];
  for (const stage of downstreamStages) {
    const progressed: Appointment = { ...firstRegisteredVisit, status: stage };
    const arrivedRows = buildMasterAdminArrivedRows(
      [progressed, secondScheduledRevisit],
      [multiVisitPatient],
      sampleHospitals
    );
    assert.deepEqual(
      arrivedRows.map((r) => r.appointmentId),
      ['apt-mv-1'],
      `Expected apt-mv-1 to remain in Arrived Patients when status is ${stage}`
    );

    const matchingStage = filterAndSortMasterAdminRows(arrivedRows, {
      statusFilters: [stage],
      visitTypeFilters: ['New'],
      dateStart: '2026-12-15',
      dateEnd: '2026-12-15',
    });
    assert.equal(matchingStage.length, 1);
  }

  // When the second revisit appointment also arrives, both appear in Arrived Patients and Revisit filter matches apt-mv-2
  const bothArrivedRows = buildMasterAdminArrivedRows(
    [
      firstRegisteredVisit,
      { ...secondScheduledRevisit, status: 'Arrived', registrationCompleted: true },
    ],
    [multiVisitPatient],
    sampleHospitals
  );
  const revisitArrived = filterAndSortMasterAdminRows(bothArrivedRows, {
    visitTypeFilters: ['Revisit'],
    statusFilters: ['Arrived'],
    dateStart: '2026-12-15',
    dateEnd: '2026-12-15',
  });
  assert.deepEqual(
    revisitArrived.map((r) => r.appointmentId),
    ['apt-mv-2']
  );

  // Patient Registry Today filter falls back to bookingDate when appointmentDate is blank
  const directRegRow = filterAndSortMasterAdminRows(
    [
      {
        id: 'pat-direct',
        patientId: 'PID-7099',
        patientName: 'Direct Walkin',
        patientMobile: '+91 9000099999',
        hospitalId: 'hosp-1',
        hospitalName: 'Sunrise',
        bookedBy: 'Front Desk',
        bookedByRole: 'Front Desk',
        bookingDate: '2026-12-15',
        appointmentDate: '',
        appointmentTime: '',
        visitType: 'New',
        currentStatus: 'Arrived',
        patient: null,
        appointment: null,
        totalVisits: 1,
      },
    ],
    {
      dateStart: '2026-12-15',
      dateEnd: '2026-12-15',
      dateMatchFallbackToBooking: true,
      visitTypeFilters: ['New'],
      statusFilters: ['Arrived'],
    }
  );
  assert.equal(directRegRow.length, 1);
});

test('Sales single Appointments view retains all workflow stages, supports combined filters, and preserves patient IDs across revisits', () => {
  const salesPatient: Patient = {
    id: 'pat-sales-1',
    patientId: 'PID-8101',
    name: 'Arjun Kapoor',
    mobile: '+91 9811122233',
    age: 39,
    gender: 'Male',
    address: '',
    email: '',
    bloodGroup: '',
    medicalHistory: 'Hernia',
    hospitalId: 'hosp-1',
    bookedByUserId: 'usr-sales-1',
    originalBookedByUserId: 'usr-sales-1',
  };

  const stages = [
    'Scheduled',
    'Arrived',
    'Medication Done',
    'Package Proposal',
    'Surgery Scheduled',
    'Follow Up',
    'Surgery Completed',
  ];

  const salesApts: Appointment[] = stages.map((stage, idx) => ({
    ...sampleAppointments[0],
    id: `sales-apt-${idx + 1}`,
    hospitalId: idx % 2 === 0 ? 'hosp-1' : 'hosp-2',
    patientId: 'PID-8101',
    patientName: 'Arjun Kapoor',
    patientMobile: '+91 9811122233',
    appointmentDate: idx === 0 ? '2026-12-15' : '2026-12-14',
    appointmentTime: `${9 + idx}:00 AM`,
    status: stage,
    registrationCompleted: stage !== 'Scheduled',
    isRevisit: idx > 0,
    previousAppointmentId: idx > 0 ? 'sales-apt-1' : undefined,
    bookedByUserId: 'usr-sales-1',
    originalBookedByUserId: 'usr-sales-1',
  }));

  // All stages remain visible in Sales Appointments without excluding Arrived or Surgery Completed
  const allVisible = filterAppointments(salesApts, {
    searchTerm: '',
    statusFilter: 'All',
    dateFilter: '',
    hospitalFilter: 'All',
    skipQueueDeduplication: true,
    excludeArrivedOrPostArrival: false,
    excludeOpdRegistered: false,
    allAppointmentsForVisitType: salesApts,
    patientsForVisitType: [salesPatient],
  });
  assert.equal(allVisible.length, stages.length);

  // Combined Hospital + Date Range + Visit Type + multi-select Stage filter
  const combined = filterAppointments(salesApts, {
    searchTerm: '',
    statusFilter: 'All',
    statusFilters: ['Arrived', 'Surgery Completed'],
    visitTypeFilters: ['Revisit'],
    dateFilter: '',
    dateStart: '2026-12-14',
    dateEnd: '2026-12-15',
    hospitalFilter: 'hosp-1',
    skipQueueDeduplication: true,
    excludeArrivedOrPostArrival: false,
    excludeOpdRegistered: false,
    allAppointmentsForVisitType: salesApts,
    patientsForVisitType: [salesPatient],
  });
  assert.deepEqual(
    combined.map((a) => a.status),
    ['Surgery Completed']
  );
  assert.equal(getAppointmentVisitType(combined[0], salesApts, salesPatient), 'Revisit');
  assert.equal(combined[0].patientId, 'PID-8101');
});

test('Sales Pending Follow-Up logic categorizes Overdue, Today, and Upcoming leads and handles completion/re-scheduling without mutating clinical stage', () => {
  const today = '2026-12-15';
  const overdueApt: Appointment = {
    ...sampleAppointments[0],
    id: 'sfu-1',
    hospitalId: 'hosp-1',
    patientId: 'PID-9101',
    patientName: 'Ramesh Overdue',
    patientMobile: '+91 9811100001',
    chiefComplaint: 'Gallstones',
    appointmentDate: '2026-12-10',
    status: 'Package Proposal',
    lastFollowUpDate: '2026-12-11',
    nextFollowUpDate: '2026-12-13',
    followUpDate: '2026-12-13',
    followUpRemarks: 'Waiting for family decision',
    followUpStatus: 'pending',
    salespersonName: 'Riya Verma',
  };

  const todayApt: Appointment = {
    ...sampleAppointments[0],
    id: 'sfu-2',
    hospitalId: 'hosp-2',
    patientId: 'PID-9102',
    patientName: 'Sneha Today',
    patientMobile: '+91 9811100002',
    chiefComplaint: 'Hernia',
    appointmentDate: '2026-12-12',
    status: 'Follow Up',
    followUpDate: '2026-12-15',
    followUpRemarks: 'Confirm surgery slot',
    salespersonName: 'Riya Verma',
  };

  const upcomingApt: Appointment = {
    ...sampleAppointments[0],
    id: 'sfu-3',
    hospitalId: 'hosp-1',
    patientId: 'PID-9103',
    patientName: 'Vikram Upcoming',
    patientMobile: '+91 9811100003',
    chiefComplaint: 'Piles',
    appointmentDate: '2026-12-14',
    status: 'Medication Done',
    nextFollowUpDate: '2026-12-20',
    followUpDate: '2026-12-20',
    followUpRemarks: 'Check medication response',
    followUpStatus: 'pending',
    isRevisit: true,
    previousAppointmentId: 'sfu-1',
    salespersonName: 'Riya Verma',
  };

  const completedApt: Appointment = {
    ...sampleAppointments[0],
    id: 'sfu-4',
    patientId: 'PID-9104',
    patientName: 'Completed Lead',
    status: 'Surgery Scheduled',
    followUpDate: '2026-12-14',
    nextFollowUpDate: '',
    followUpStatus: 'completed',
    salespersonName: 'Riya Verma',
  };

  assert.equal(getEffectiveSalesFollowUpDate(overdueApt), '2026-12-13');
  assert.equal(getEffectiveSalesFollowUpDate(completedApt), '');
  assert.equal(isSalesLeadPendingFollowUp(overdueApt), true);
  assert.equal(isSalesLeadPendingFollowUp(todayApt), true);
  assert.equal(isSalesLeadPendingFollowUp(upcomingApt), true);
  assert.equal(isSalesLeadPendingFollowUp(completedApt), false);

  assert.equal(getSalesFollowUpCategory('2026-12-13', today), 'overdue');
  assert.equal(getSalesFollowUpCategory('2026-12-15', today), 'today');
  assert.equal(getSalesFollowUpCategory('2026-12-20', today), 'upcoming');

  const all = [upcomingApt, completedApt, todayApt, overdueApt];
  assert.deepEqual(computeSalesFollowUpSummary(all, today), {
    totalPending: 3,
    overdue: 1,
    today: 1,
    upcoming: 1,
  });

  // Sorted Overdue -> Today -> Upcoming
  const ordered = getSalesPendingFollowUpAppointments(all, today);
  assert.deepEqual(
    ordered.map((a) => a.id),
    ['sfu-1', 'sfu-2', 'sfu-3']
  );

  // If completed lead gets a new nextFollowUpDate & status returns to pending, it re-enters queue without losing clinical stage
  const rescheduledAfterComplete: Appointment = {
    ...completedApt,
    nextFollowUpDate: '2026-12-18',
    followUpDate: '2026-12-18',
    followUpStatus: 'pending',
  };
  assert.equal(isSalesLeadPendingFollowUp(rescheduledAfterComplete), true);
  assert.equal(rescheduledAfterComplete.status, 'Surgery Scheduled');

  // Filtering by Category + Hospital + Stage + VisitType + Date Range + Search
  const filteredOverdue = filterSalesPendingFollowUps(all, {
    todayDate: today,
    categories: ['overdue'],
    hospitalFilter: 'hosp-1',
    stages: ['Package Proposal'],
    hospitals: sampleHospitals,
  });
  assert.deepEqual(
    filteredOverdue.map((a) => a.id),
    ['sfu-1']
  );

  const filteredUpcomingRevisit = filterSalesPendingFollowUps(all, {
    todayDate: today,
    visitTypes: ['Revisit'],
    followUpDateStart: '2026-12-16',
    followUpDateEnd: '2026-12-25',
    searchTerm: 'medication response',
    hospitals: sampleHospitals,
  });
  assert.deepEqual(
    filteredUpcomingRevisit.map((a) => a.id),
    ['sfu-3']
  );
});

test('formatBookedByDisplay implements role-based display rules for Booked By column across dashboards', () => {
  const salesApt: Appointment = {
    ...sampleAppointments[0],
    bookedBy: 'Rahul Verma',
    salespersonName: 'Rahul Verma',
    bookedByRole: 'Sales Team',
  };

  const frontDeskApt: Appointment = {
    ...sampleAppointments[0],
    bookedBy: 'Priya Nair',
    bookedByRole: 'Front Office',
  };

  const hospitalAdminApt: Appointment = {
    ...sampleAppointments[0],
    bookedBy: 'Dr. Rao Admin',
    bookedByRole: 'Hospital Admin',
  };

  const masterAdminApt: Appointment = {
    ...sampleAppointments[0],
    bookedBy: 'Master Admin',
    bookedByRole: 'Admin',
  };

  const acquireOpdApt: Appointment = {
    ...sampleAppointments[0],
    bookedBy: 'Acquire OPD Team',
    bookedByRole: 'Acquire OPD Team',
    acquireOpdMemberName: 'Karthik Rao',
  };

  // 1. Salesperson booking scenario:
  // Sales & Master Admin see salesperson's name
  assert.equal(formatBookedByDisplay(salesApt, [], [], null, 'sales'), 'Rahul Verma');
  assert.equal(formatBookedByDisplay(salesApt, [], [], null, 'admin'), 'Rahul Verma');
  // Front Desk & Hospital Admin see 'Acquire OPD'
  assert.equal(formatBookedByDisplay(salesApt, [], [], null, 'front_desk'), 'Acquire OPD');
  assert.equal(formatBookedByDisplay(salesApt, [], [], null, 'hospital_admin'), 'Acquire OPD');

  // 2. Front Desk booking scenario: all see 'Front Desk'
  assert.equal(formatBookedByDisplay(frontDeskApt, [], [], null, 'sales'), 'Front Desk');
  assert.equal(formatBookedByDisplay(frontDeskApt, [], [], null, 'admin'), 'Front Desk');
  assert.equal(formatBookedByDisplay(frontDeskApt, [], [], null, 'front_desk'), 'Front Desk');
  assert.equal(formatBookedByDisplay(frontDeskApt, [], [], null, 'hospital_admin'), 'Front Desk');

  // 3. Hospital Admin booking scenario: all see 'Hospital Admin'
  assert.equal(formatBookedByDisplay(hospitalAdminApt, [], [], null, 'sales'), 'Hospital Admin');
  assert.equal(formatBookedByDisplay(hospitalAdminApt, [], [], null, 'admin'), 'Hospital Admin');
  assert.equal(formatBookedByDisplay(hospitalAdminApt, [], [], null, 'front_desk'), 'Hospital Admin');

  // 4. Master Admin booking scenario: all see 'Master Admin'
  assert.equal(formatBookedByDisplay(masterAdminApt, [], [], null, 'sales'), 'Master Admin');
  assert.equal(formatBookedByDisplay(masterAdminApt, [], [], null, 'admin'), 'Master Admin');
  assert.equal(formatBookedByDisplay(masterAdminApt, [], [], null, 'front_desk'), 'Master Admin');

  // 5. Acquire OPD booking scenario: all see 'Acquire OPD'
  assert.equal(formatBookedByDisplay(acquireOpdApt, [], [], null, 'sales'), 'Acquire OPD');
  assert.equal(formatBookedByDisplay(acquireOpdApt, [], [], null, 'admin'), 'Acquire OPD');
  assert.equal(formatBookedByDisplay(acquireOpdApt, [], [], null, 'front_desk'), 'Acquire OPD');
});

test('validateStatusUpdateForm enforces exact per-popup rules for Package Proposal, Surgery Recommended, Surgery Scheduled, Surgery Cancelled, and Surgery Completed', () => {
  // 1. Package Proposal: requires packageAmount, surgeryName, remarks; followUpDate optional
  const pkgMissing = validateStatusUpdateForm({
    status: 'Package Proposal',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    packageAmount: '',
  });
  assert.ok(pkgMissing.packageAmount);
  assert.ok(pkgMissing.surgeryName);
  assert.ok(pkgMissing.remarks);

  const pkgValid = validateStatusUpdateForm({
    status: 'Package Proposal',
    remarks: 'Quoted laparoscopic hernia repair',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: 'Laparoscopic Hernia Repair',
    packageAmount: '3200',
  });
  assert.equal(Object.keys(pkgValid).length, 0);

  // 2. Surgery Recommended: requires surgeryName and remarks; followUpDate optional
  const recMissing = validateStatusUpdateForm({
    status: 'Surgery Recommended',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
  });
  assert.ok(recMissing.surgeryName);
  assert.ok(recMissing.remarks);

  const recValid = validateStatusUpdateForm({
    status: 'Surgery Recommended',
    remarks: 'Recommended PPH procedure after clinical review',
    followUpDate: '2026-12-15',
    surgeryDate: '',
    surgeryName: 'Laser Piles Surgery',
  });
  assert.equal(Object.keys(recValid).length, 0);

  // 3. Surgery Scheduled: requires packageAmount, surgeryName, surgeryDate, remarks
  const schedMissing = validateStatusUpdateForm({
    status: 'Surgery Scheduled',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    packageAmount: '',
  });
  assert.ok(schedMissing.packageAmount);
  assert.ok(schedMissing.surgeryName);
  assert.ok(schedMissing.surgeryDate);
  assert.ok(schedMissing.remarks);

  const schedValid = validateStatusUpdateForm({
    status: 'Surgery Scheduled',
    remarks: 'OT confirmed for morning slot',
    followUpDate: '',
    surgeryDate: '2026-12-20',
    surgeryName: 'Laparoscopic Hernia Repair',
    packageAmount: '3200',
  });
  assert.equal(Object.keys(schedValid).length, 0);

  // 4. Surgery Cancelled: requires cancellationReason (+ custom text if Other), does NOT require remarks
  const cancelMissing = validateStatusUpdateForm({
    status: 'Surgery Cancelled',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    cancellationReason: 'Other Reason',
    otherCancellationReason: '',
  });
  assert.ok(cancelMissing.otherCancellationReason);
  assert.equal(cancelMissing.remarks, undefined);

  const cancelValid = validateStatusUpdateForm({
    status: 'Surgery Cancelled',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    cancellationReason: 'Cost / Financial Constraint',
  });
  assert.equal(Object.keys(cancelValid).length, 0);

  // 5. Surgery Completed: requires ONLY Discharge Total Amount (finalSurgeryAmount), does NOT require remarks
  const completedMissing = validateStatusUpdateForm({
    status: 'Surgery Completed',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryCompletedDate: '',
    surgeryName: '',
    finalSurgeryAmount: '',
  });
  assert.ok(completedMissing.finalSurgeryAmount);
  assert.ok(completedMissing.surgeryCompletedDate);
  assert.equal(completedMissing.remarks, undefined);

  const completedValid = validateStatusUpdateForm({
    status: 'Surgery Completed',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryCompletedDate: '2026-12-10',
    surgeryName: '',
    finalSurgeryAmount: '4500',
  });
  assert.equal(Object.keys(completedValid).length, 0);

  // Surgery Recommended stays visible in Arrived Patients workflow
  assert.equal(isArrivedOrPostArrivalStatus('Surgery Recommended'), true);
});

test('validateStatusUpdateForm enforces Follow-Up Date, Follow-Up Time, and Follow-Up Notes for Follow Up / Follow-Up', () => {
  const missingFollowUp = validateStatusUpdateForm({
    status: 'Follow Up',
    remarks: '',
    followUpDate: '',
    followUpTime: '',
    followUpNotes: '',
    surgeryDate: '',
    surgeryName: '',
  });
  assert.ok(missingFollowUp.followUpDate);
  assert.ok(missingFollowUp.followUpTime);
  assert.ok(missingFollowUp.remarks);

  const missingFollowUpHyphen = validateStatusUpdateForm({
    status: 'Follow-Up',
    remarks: '',
    followUpDate: '2026-12-16',
    followUpTime: '',
    followUpNotes: '   ',
    surgeryDate: '',
    surgeryName: '',
  });
  assert.equal(missingFollowUpHyphen.followUpDate, undefined);
  assert.ok(missingFollowUpHyphen.followUpTime);
  assert.ok(missingFollowUpHyphen.remarks);

  const validFollowUp = validateStatusUpdateForm({
    status: 'Follow-Up',
    remarks: '',
    followUpDate: '2026-12-16',
    followUpTime: '14:30',
    followUpNotes: 'Call patient to confirm pre-op reports',
    surgeryDate: '',
    surgeryName: '',
  });
  assert.equal(Object.keys(validFollowUp).length, 0);
});

test('local-timezone Pending Follow-Up automation distinguishes overdue, due now, scheduled future, and completed without treating future items as overdue', () => {
  // Local reference clock: 2026-12-15 11:00:00
  const now = new Date(2026, 11, 15, 11, 0, 0, 0);

  const overduePastDay: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-overdue-day',
    patientName: 'Asha PastDay',
    followUpDate: '2026-12-14',
    followUpTime: '16:00',
    followUpNotes: 'Missed yesterday evening call',
    followUpStatus: 'pending',
  };

  const dueTodayPastTime: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-due-today',
    patientName: 'Bala DueNow',
    followUpDate: '2026-12-15',
    followUpTime: '09:30',
    followUpNotes: 'Morning report check',
    followUpStatus: 'pending',
  };

  const dueTodayExactTime: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-due-exact',
    patientName: 'Charu ExactTime',
    followUpDate: '2026-12-15',
    followUpTime: '11:00',
    followUpNotes: 'Exact scheduled minute',
    followUpStatus: 'pending',
  };

  const scheduledTodayLaterTime: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-scheduled-later-today',
    patientName: 'Deepak LaterToday',
    followUpDate: '2026-12-15',
    followUpTime: '17:30',
    followUpNotes: 'Call after 5:30 PM',
    followUpStatus: 'pending',
  };

  const scheduledFutureDay: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-scheduled-future',
    patientName: 'Esha FutureDay',
    followUpDate: '2026-12-18',
    followUpTime: '10:00',
    followUpNotes: 'Post-scan check',
    followUpStatus: 'pending',
  };

  const completedFollowUp: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-completed',
    patientName: 'Farhan Completed',
    followUpDate: '2026-12-14',
    followUpTime: '10:00',
    followUpNotes: 'Patient confirmed admission',
    followUpStatus: 'completed',
    followUpCompletedAt: '2026-12-15T04:00:00.000Z',
  };

  assert.equal(getFollowUpDueState(overduePastDay, now), 'overdue');
  assert.equal(getFollowUpDueState(dueTodayPastTime, now), 'due');
  assert.equal(getFollowUpDueState(dueTodayExactTime, now), 'due');
  assert.equal(getFollowUpDueState(scheduledTodayLaterTime, now), 'scheduled');
  assert.equal(getFollowUpDueState(scheduledFutureDay, now), 'scheduled');
  assert.equal(getFollowUpDueState(completedFollowUp, now), 'completed');

  assert.equal(isFollowUpDueOrOverdue(overduePastDay, now), true);
  assert.equal(isFollowUpDueOrOverdue(dueTodayPastTime, now), true);
  assert.equal(isFollowUpDueOrOverdue(scheduledTodayLaterTime, now), false);
  assert.equal(isFollowUpDueOrOverdue(scheduledFutureDay, now), false);
  assert.equal(isFollowUpDueOrOverdue(completedFollowUp, now), false);

  const all = [
    scheduledFutureDay,
    completedFollowUp,
    scheduledTodayLaterTime,
    dueTodayExactTime,
    overduePastDay,
    dueTodayPastTime,
  ];

  assert.deepEqual(
    getActionablePendingFollowUps(all, now).map((a) => a.id),
    ['fu-overdue-day', 'fu-due-today', 'fu-due-exact']
  );
  assert.deepEqual(
    getScheduledFutureFollowUps(all, now).map((a) => a.id),
    ['fu-scheduled-later-today', 'fu-scheduled-future']
  );
  assert.deepEqual(
    getCompletedFollowUps(all).map((a) => a.id),
    ['fu-completed']
  );

  // Advance clock past 17:30 on 2026-12-15 -> scheduledTodayLaterTime automatically becomes due
  const eveningNow = new Date(2026, 11, 15, 17, 35, 0, 0);
  assert.equal(getFollowUpDueState(scheduledTodayLaterTime, eveningNow), 'due');
  assert.deepEqual(
    getActionablePendingFollowUps(all, eveningNow).map((a) => a.id),
    ['fu-overdue-day', 'fu-due-today', 'fu-due-exact', 'fu-scheduled-later-today']
  );

  // Formatting & effective note/time helpers
  assert.equal(getEffectiveSalesFollowUpTime(dueTodayPastTime), '09:30');
  assert.equal(formatFollowUpTimeDisplay('17:30'), '05:30 PM');
  assert.equal(getEffectiveFollowUpNotes(dueTodayPastTime), 'Morning report check');

  // Time-aware Sales summary keeps future time on same day in 'upcoming' until time arrives
  assert.equal(getSalesFollowUpCategory('2026-12-15', '2026-12-15', '17:30', now), 'upcoming');
  assert.equal(getSalesFollowUpCategory('2026-12-15', '2026-12-15', '09:30', now), 'today');
  assert.deepEqual(computeSalesFollowUpSummary(all, '2026-12-15', now), {
    totalPending: 5,
    overdue: 1,
    today: 2,
    upcoming: 2,
  });
});

test('RNR follow-ups remain visible, Follow Up status falls back to appointmentDate, and cancelled/not-arrived are excluded', () => {
  const now = new Date(2026, 11, 15, 14, 0, 0, 0);

  const rnrStillPending: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-rnr-pending',
    status: 'Package Proposal',
    confirmationStatus: 'RNR',
    followUpDate: '2026-12-15',
    followUpTime: '11:00',
    followUpNotes: 'Patient did not pick up first call',
    followUpStatus: 'pending',
  };

  const followUpStatusWithoutExplicitDate: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-status-fallback',
    status: 'Follow Up',
    appointmentDate: '2026-12-14',
    followUpDate: '',
    nextFollowUpDate: '',
    followUpStatus: undefined,
  };

  const cancelledFollowUp: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-cancelled',
    status: 'Cancelled',
    followUpDate: '2026-12-14',
    followUpStatus: 'pending',
  };

  const surgeryCancelledFollowUp: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-surgery-cancelled',
    status: 'Surgery Cancelled',
    followUpDate: '2026-12-14',
    followUpStatus: 'pending',
  };

  const notArrivedFollowUp: Appointment = {
    ...sampleAppointments[0],
    id: 'fu-not-arrived',
    status: 'Not Arrived',
    followUpDate: '2026-12-14',
    followUpStatus: 'pending',
  };

  assert.equal(getFollowUpDueState(rnrStillPending, now), 'due');
  assert.equal(getFollowUpDueState(followUpStatusWithoutExplicitDate, now), 'overdue');
  assert.equal(getFollowUpDueState(cancelledFollowUp, now), 'none');
  assert.equal(getFollowUpDueState(surgeryCancelledFollowUp, now), 'none');
  assert.equal(getFollowUpDueState(notArrivedFollowUp, now), 'none');

  const actionableIds = getActionablePendingFollowUps(
    [
      rnrStillPending,
      followUpStatusWithoutExplicitDate,
      cancelledFollowUp,
      surgeryCancelledFollowUp,
      notArrivedFollowUp,
    ],
    now
  ).map((a) => a.id);

  assert.deepEqual(actionableIds, ['fu-status-fallback', 'fu-rnr-pending']);
});

test('Hospital Reports exact card counts, stage progression retention, strict completed revenue, and popup filter locking', () => {
  const baseDate = '2026-12-01';
  const makeApt = (id: string, overrides: Partial<Appointment>): Appointment => ({
    ...sampleAppointments[0],
    id,
    hospitalId: 'hosp-1',
    patientId: `PID-${id}`,
    patientName: `Patient ${id}`,
    patientMobile: `+91 90000000${id.slice(-2).padStart(2, '0')}`,
    appointmentDate: baseDate,
    appointmentTime: '10:00 AM',
    bookingSource: 'Google / YouTube / Website',
    status: 'Scheduled',
    registrationCompleted: false,
    arrivedAt: '',
    arrivalDate: '',
    registeredAt: '',
    leadClosedAt: '',
    packageAmount: null,
    surgeryBudget: null,
    finalSurgeryAmount: null,
    statusHistory: [],
    ...overrides,
  });

  // 1. Pure Scheduled (never arrived)
  const pureScheduled = makeApt('r-sched', {
    status: 'Scheduled',
    bookedByRole: 'Sales Team',
    salespersonName: 'Riya Verma',
    bookedBy: 'Riya Verma',
    statusHistory: [
      {
        status: 'Scheduled',
        actionType: 'booking',
        timestamp: '2026-12-01T08:00:00Z',
        updatedBy: 'Riya Verma',
        remarks: 'Booked',
      },
    ],
  });

  // 2. Not Arrived (excluded from both Total Scheduled and Total Arrived)
  const notArrived = makeApt('r-na', {
    status: 'Not Arrived',
    statusHistory: [
      {
        status: 'Scheduled',
        actionType: 'booking',
        timestamp: '2026-12-01T08:00:00Z',
        updatedBy: 'Front Desk',
        remarks: 'Booked',
      },
      {
        status: 'Not Arrived',
        actionType: 'arrival',
        timestamp: '2026-12-01T11:00:00Z',
        updatedBy: 'Front Desk',
        remarks: 'No show',
      },
    ],
  });

  // 3. Arrived only
  const arrivedOnly = makeApt('r-arr', {
    status: 'Arrived',
    registrationCompleted: true,
    arrivedAt: '2026-12-01T09:50:00Z',
    statusHistory: [
      {
        status: 'Scheduled',
        actionType: 'booking',
        timestamp: '2026-12-01T08:00:00Z',
        updatedBy: 'Front Desk',
        remarks: 'Booked',
      },
      {
        status: 'Arrived',
        actionType: 'registration_arrival',
        timestamp: '2026-12-01T09:50:00Z',
        updatedBy: 'Front Desk',
        remarks: 'Arrived',
      },
    ],
  });

  // 4. Medication Done (must still count in Total Arrived, excluded from Scheduled)
  const medicationDone = makeApt('r-med', {
    status: 'Medication Done',
    registrationCompleted: true,
    arrivedAt: '2026-12-01T09:40:00Z',
    statusHistory: [
      { status: 'Arrived', timestamp: '2026-12-01T09:40:00Z', updatedBy: 'FD', remarks: 'Arrived' },
      {
        status: 'Medication Done',
        timestamp: '2026-12-01T10:15:00Z',
        updatedBy: 'Dr. Warren',
        remarks: 'Meds prescribed',
      },
    ],
  });

  // 5. Package Proposal -> Surgery Recommended -> Surgery Scheduled (package budget 45000 MUST NOT count in Total Revenue)
  const surgeryScheduled = makeApt('r-ssched', {
    status: 'Surgery Scheduled',
    registrationCompleted: true,
    arrivedAt: '2026-12-01T09:30:00Z',
    packageAmount: 45000,
    surgeryBudget: 45000,
    surgeryName: 'Laparoscopic Cholecystectomy',
    bookingSource: 'FB / Insta / WhatsApp',
    statusHistory: [
      { status: 'Arrived', timestamp: '2026-12-01T09:30:00Z', updatedBy: 'FD', remarks: 'Arrived' },
      {
        status: 'Package Proposal',
        timestamp: '2026-12-01T10:00:00Z',
        updatedBy: 'FD',
        remarks: 'Quoted',
      },
      {
        status: 'Surgery Recommended',
        timestamp: '2026-12-01T10:10:00Z',
        updatedBy: 'Dr. Vance',
        remarks: 'Recommended',
      },
      {
        status: 'Surgery Scheduled',
        timestamp: '2026-12-01T10:20:00Z',
        updatedBy: 'FD',
        remarks: 'Scheduled',
      },
    ],
  });

  // 6. Surgery Completed (progressed from Package Proposal -> Surgery Scheduled -> Surgery Completed, finalSurgeryAmount 68500)
  const surgeryCompleted = makeApt('r-scomp', {
    patientId: 'PID-r-sched', // Revisit for same patient as pureScheduled! Must count as separate visit.
    patientName: 'Patient r-sched',
    patientMobile: pureScheduled.patientMobile,
    isRevisit: true,
    previousAppointmentId: 'r-sched',
    status: 'Surgery Completed',
    registrationCompleted: true,
    arrivedAt: '2026-12-02T09:00:00Z',
    appointmentDate: '2026-12-02',
    packageAmount: 60000,
    surgeryBudget: 60000,
    finalSurgeryAmount: 68500,
    surgeryName: 'Hernia Mesh Repair',
    leadClosedAt: '2026-12-02T17:00:00Z',
    statusHistory: [
      { status: 'Arrived', timestamp: '2026-12-02T09:00:00Z', updatedBy: 'FD', remarks: 'Arrived' },
      {
        status: 'Package Proposal',
        timestamp: '2026-12-02T10:00:00Z',
        updatedBy: 'FD',
        remarks: 'Package shared',
      },
      {
        status: 'Surgery Scheduled',
        timestamp: '2026-12-02T11:00:00Z',
        updatedBy: 'FD',
        remarks: 'Scheduled',
      },
      {
        status: 'Surgery Completed',
        timestamp: '2026-12-02T17:00:00Z',
        updatedBy: 'FD',
        remarks: 'Completed',
      },
    ],
  });

  // 7. Surgery Cancelled (after Surgery Recommended & Package Proposal - revenue MUST be 0 / excluded)
  const surgeryCancelled = makeApt('r-scanc', {
    status: 'Surgery Cancelled',
    registrationCompleted: true,
    arrivedAt: '2026-12-01T09:10:00Z',
    packageAmount: 50000,
    finalSurgeryAmount: 50000, // Even if stale field exists, cancelled MUST NOT count in revenue
    statusHistory: [
      { status: 'Arrived', timestamp: '2026-12-01T09:10:00Z', updatedBy: 'FD', remarks: 'Arrived' },
      {
        status: 'Package Proposal',
        timestamp: '2026-12-01T09:30:00Z',
        updatedBy: 'FD',
        remarks: 'Proposal',
      },
      {
        status: 'Surgery Recommended',
        timestamp: '2026-12-01T09:40:00Z',
        updatedBy: 'Dr. Vance',
        remarks: 'Recommended',
      },
      {
        status: 'Surgery Cancelled',
        timestamp: '2026-12-01T12:00:00Z',
        updatedBy: 'FD',
        remarks: 'Cancelled',
      },
    ],
  });

  // 8. Surgery Lost (after Arrival -> must still count in Total Arrived, revenue MUST be 0)
  const surgeryLost = makeApt('r-slost', {
    status: 'Surgery Lost',
    registrationCompleted: true,
    arrivedAt: '2026-12-01T09:05:00Z',
    statusHistory: [
      { status: 'Arrived', timestamp: '2026-12-01T09:05:00Z', updatedBy: 'FD', remarks: 'Arrived' },
      { status: 'Surgery Lost', timestamp: '2026-12-01T12:00:00Z', updatedBy: 'FD', remarks: 'Lost' },
    ],
  });

  // Include duplicate ID record for surgeryCompleted to confirm deduplication by apt.id
  const duplicateCompleted = { ...surgeryCompleted };

  const dataset = [
    pureScheduled,
    notArrived,
    arrivedOnly,
    medicationDone,
    surgeryScheduled,
    surgeryCompleted,
    duplicateCompleted,
    surgeryCancelled,
    surgeryLost,
  ];

  // Assert stage checks
  assert.equal(isStrictScheduledAppointment(pureScheduled), true);
  assert.equal(isStrictScheduledAppointment(notArrived), false);
  assert.equal(isStrictScheduledAppointment(arrivedOnly), false);
  assert.equal(hasAppointmentReachedArrived(notArrived), false);
  assert.equal(hasAppointmentReachedArrived(arrivedOnly), true);
  assert.equal(hasAppointmentReachedArrived(medicationDone), true);
  assert.equal(hasAppointmentReachedArrived(surgeryCompleted), true);
  assert.equal(hasAppointmentReachedArrived(surgeryCancelled), true);
  assert.equal(hasAppointmentReachedArrived(surgeryLost), true);
  assert.equal(hasAppointmentReachedStage(surgeryScheduled, 'Package Proposal'), true);
  assert.equal(hasAppointmentReachedStage(surgeryScheduled, 'Surgery Recommended'), true);
  assert.equal(hasAppointmentReachedStage(surgeryScheduled, 'Surgery Scheduled'), true);

  // Assert exact counts
  const metrics = computeHospitalReportMetrics(dataset);
  assert.deepEqual(metrics.counts, {
    scheduled: 1, // pureScheduled only
    arrived: 6, // arrivedOnly, medicationDone, surgeryScheduled, surgeryCompleted (deduped), surgeryCancelled, surgeryLost
    surgery_scheduled: 2, // surgeryScheduled, surgeryCompleted
    surgery_completed: 1, // surgeryCompleted (deduped)
    surgery_recommended: 2, // surgeryScheduled, surgeryCancelled
    package_proposal: 3, // surgeryScheduled, surgeryCompleted, surgeryCancelled
  });

  // Assert Total Revenue strictly sums only completed surgeries' finalSurgeryAmount (deduplicated)
  assert.equal(metrics.totalRevenue, 68500);
  assert.equal(metrics.completedRevenueCount, 1);
  assert.equal(formatCurrency(metrics.totalRevenue), '₹68,500');
  assert.equal(getCompletedSurgeryRevenueAmount(surgeryCompleted), 68500);
  assert.equal(getCompletedSurgeryRevenueAmount(surgeryScheduled), null);
  assert.equal(getCompletedSurgeryRevenueAmount(surgeryCancelled), null);
  assert.equal(getCompletedSurgeryRevenueAmount(surgeryLost), null);
  assert.equal(getCompletedSurgeryRevenueAmount(arrivedOnly), null);

  // Assert popup filtering applies card filter + additional filters cleanly and never loses card filter on reset
  const arrivedFilteredBySource = applyReportPopupFilters(dataset, 'arrived', {
    sourceFilter: 'FB / Insta / WhatsApp',
    allAppointments: dataset,
  });
  assert.deepEqual(
    arrivedFilteredBySource.map((a) => a.id),
    ['r-ssched']
  );

  // Clearing additional filters keeps 'arrived' card filter locked (does NOT include pureScheduled or notArrived)
  const arrivedAfterClearAdditional = applyReportPopupFilters(dataset, 'arrived', {
    allAppointments: dataset,
  });
  assert.equal(arrivedAfterClearAdditional.length, 6);
  assert.equal(matchesReportCardFilter(pureScheduled, 'arrived'), false);
  assert.equal(matchesReportCardFilter(notArrived, 'arrived'), false);

  // Visit type Revisit filtering in popup works across revisits
  const completedRevisits = applyReportPopupFilters(dataset, 'surgery_completed', {
    visitTypeFilter: 'Revisit',
    allAppointments: dataset,
  });
  assert.deepEqual(
    completedRevisits.map((a) => a.id),
    ['r-scomp']
  );

  // Booked By visibility rules (Hospital Admin sees Acquire OPD for Sales; Master Admin sees Riya Verma)
  assert.equal(
    formatBookedByDisplay(pureScheduled, dataset, sampleHospitals, null, 'hospital_admin'),
    'Acquire OPD'
  );
  assert.equal(
    formatBookedByDisplay(pureScheduled, dataset, sampleHospitals, null, 'admin'),
    'Riya Verma'
  );
});

test('filterAppointmentsByDateRange preserves defaults, handles bounds, and keeps card counts matched 1:1 with popup records', () => {
  const todayDate = '2026-12-03';
  const makeOverviewApt = (
    id: string,
    appointmentDate: string,
    status: Appointment['status'],
    createdAt = '2026-12-01T09:00:00Z'
  ): Appointment => ({
    ...sampleAppointments[0],
    id,
    hospitalId: 'hosp-1',
    patientId: `PID-${id}`,
    patientName: `Patient ${id}`,
    patientMobile: `+91 98000000${id}`,
    appointmentDate,
    status,
    createdAt,
  });

  const apts: Appointment[] = [
    makeOverviewApt('01', '2026-11-28', 'Scheduled'),
    makeOverviewApt('02', '2026-12-01', 'Arrived'),
    makeOverviewApt('03', todayDate, 'Scheduled'),
    makeOverviewApt('04', todayDate, 'Surgery Scheduled'),
    makeOverviewApt('05', '2026-12-05', 'Surgery Completed'),
    makeOverviewApt('06', '', 'Follow Up', '2026-12-02T10:00:00Z'), // falls back to createdAt bookingDate (2026-12-02)
  ];

  // 1. Empty bounds preserve all appointments (default Overview behavior)
  assert.equal(filterAppointmentsByDateRange(apts, '', '').length, 6);

  // 2. Inclusive start & end range filters accurately using appointmentDate & bookingDate fallback
  const decRange = filterAppointmentsByDateRange(apts, '2026-12-01', '2026-12-03');
  assert.deepEqual(
    decRange.map((a) => a.id),
    ['02', '03', '04', '06']
  );

  // 3. Reversed bounds (start > end) are automatically normalized cleanly
  const reversedRange = filterAppointmentsByDateRange(apts, '2026-12-03', '2026-12-01');
  assert.deepEqual(
    reversedRange.map((a) => a.id),
    ['02', '03', '04', '06']
  );

  // 4. Open-ended bounds (start only / end only)
  assert.deepEqual(
    filterAppointmentsByDateRange(apts, '2026-12-03', '').map((a) => a.id),
    ['03', '04', '05']
  );
  assert.deepEqual(
    filterAppointmentsByDateRange(apts, '', '2026-12-01').map((a) => a.id),
    ['01', '02']
  );

  // 5. Hospital card counts and popup records stay matched 1:1 after applying date range filter
  const filteredCounts = getHospitalCardCounts(decRange, todayDate);
  assert.deepEqual(filteredCounts, {
    today: 2,
    Scheduled: 1,
    Arrived: 1,
    'Medication Done': 0,
    'Follow Up': 1,
    'Surgery Scheduled': 1,
    'Surgery Completed': 0,
    Cancelled: 0,
  });

  assert.equal(filterHospitalQueue(decRange, 'today', todayDate).length, filteredCounts.today);
  assert.equal(filterHospitalQueue(decRange, 'Scheduled', todayDate).length, filteredCounts.Scheduled);
  assert.equal(filterHospitalQueue(decRange, 'Arrived', todayDate).length, filteredCounts.Arrived);
  assert.equal(filterHospitalQueue(decRange, 'Follow Up', todayDate).length, filteredCounts['Follow Up']);
  assert.equal(
    filterHospitalQueue(decRange, 'Surgery Scheduled', todayDate).length,
    filteredCounts['Surgery Scheduled']
  );
  assert.equal(
    filterHospitalQueue(decRange, 'Surgery Completed', todayDate).length,
    filteredCounts['Surgery Completed']
  );
});

test('computePendingArrivalTasks includes ONLY Arrived appointments with role scoping, metadata, and auto-removal', () => {
  const todayDate = '2026-12-03';
  const makePendingApt = (
    id: string,
    appointmentDate: string,
    status: Appointment['status'],
    overrides: Partial<Appointment> = {}
  ): Appointment => ({
    ...sampleAppointments[0],
    id,
    hospitalId: 'hosp-1',
    patientId: `PID-${id}`,
    patientName: `Patient ${id}`,
    patientMobile: `+91 98111111${id}`,
    appointmentDate,
    appointmentTime: '10:30 AM',
    bookingSource: 'Google',
    chiefComplaint: 'Hernia Consultation',
    status,
    registrationCompleted: true,
    bookedByUserId: 'sales-1',
    salespersonName: 'Riya Verma',
    ...overrides,
  });

  const dataset: Appointment[] = [
    // Arrived (hosp-1, sales-1) -> INCLUDED
    makePendingApt('01', '2026-12-02', 'Arrived'),
    // Arrived (hosp-2, sales-2) -> INCLUDED for admin & hosp-2
    makePendingApt('02', '2026-12-03', 'Arrived', {
      hospitalId: 'hosp-2',
      bookedByUserId: 'sales-2',
      salespersonName: 'Vikram',
      chiefComplaint: 'Cataract Evaluation',
      bookingSource: 'YouTube',
    }),
    // Arrived revisit (hosp-1, sales-1) -> INCLUDED
    makePendingApt('03', '2026-12-04', 'Arrived', {
      patientId: 'PID-01',
      patientMobile: '+91 9811111101',
      isRevisit: true,
    }),
    // Scheduled (today/tomorrow/overdue) -> MUST BE EXCLUDED
    makePendingApt('04', '2026-12-03', 'Scheduled', { registrationCompleted: false }),
    makePendingApt('05', '2026-12-04', 'Scheduled', { registrationCompleted: false }),
    // Moved to other workflow statuses -> MUST BE EXCLUDED
    makePendingApt('06', '2026-12-03', 'Medication Done'),
    makePendingApt('07', '2026-12-03', 'Package Proposal'),
    makePendingApt('08', '2026-12-03', 'Surgery Recommended'),
    makePendingApt('09', '2026-12-03', 'Surgery Scheduled'),
    makePendingApt('10', '2026-12-03', 'Follow Up'),
    makePendingApt('11', '2026-12-03', 'Surgery Completed'),
    makePendingApt('12', '2026-12-03', 'Surgery Cancelled'),
    makePendingApt('13', '2026-12-03', 'Surgery Lost'),
    makePendingApt('14', '2026-12-03', 'Not Arrived', { registrationCompleted: false }),
  ];

  // 1. Master Admin sees ONLY the 3 Arrived appointments across all hospitals
  const adminTasks = computePendingArrivalTasks(
    dataset,
    { id: 'admin-1', name: 'Master Admin', role: 'admin', hospitalId: '' },
    sampleHospitals,
    [],
    todayDate
  );
  assert.deepEqual(
    adminTasks.map((t) => t.id),
    ['03', '02', '01']
  );
  assert.ok(adminTasks.every((t) => t.currentStatus === 'Arrived'));
  assert.equal(adminTasks.find((t) => t.id === '02')?.treatment, 'Cataract Evaluation');
  assert.equal(adminTasks.find((t) => t.id === '02')?.source, 'YouTube');
  assert.equal(adminTasks.find((t) => t.id === '03')?.visitType, 'Revisit');
  assert.equal(adminTasks.find((t) => t.id === '01')?.visitType, 'New');
  assert.equal(adminTasks.find((t) => t.id === '01')?.bookedBy, 'Riya Verma');

  // 2. Sales user only sees own booked Arrived appointments (03, 01)
  const salesTasks = computePendingArrivalTasks(
    dataset,
    { id: 'sales-1', name: 'Riya Verma', role: 'sales', hospitalId: '' },
    sampleHospitals,
    [],
    todayDate
  );
  assert.deepEqual(
    salesTasks.map((t) => t.id),
    ['03', '01']
  );

  // 3. Front Desk & Hospital Admin only see their scoped hospital Arrived appointments
  const frontDeskTasks = computePendingArrivalTasks(
    dataset,
    { id: 'fd-1', name: 'FD', role: 'front_desk', hospitalId: 'hosp-1' },
    sampleHospitals,
    [],
    todayDate
  );
  assert.deepEqual(
    frontDeskTasks.map((t) => t.id),
    ['03', '01']
  );

  const hospAdminTasks = computePendingArrivalTasks(
    dataset,
    { id: 'ha-2', name: 'HA', role: 'hospital_admin', hospitalId: 'hosp-2' },
    sampleHospitals,
    [],
    todayDate
  );
  assert.deepEqual(
    hospAdminTasks.map((t) => t.id),
    ['02']
  );
  assert.equal(hospAdminTasks[0].bookedBy, 'Acquire OPD');

  // 4. Updating status away from Arrived automatically removes the task
  assert.equal(isAppointmentPendingArrivedUpdate(dataset[0]), true);
  assert.equal(
    isAppointmentPendingArrivedUpdate({ ...dataset[0], status: 'Medication Done' }),
    false
  );
  assert.equal(
    isAppointmentPendingArrivedUpdate({ ...dataset[0], status: 'Surgery Completed' }),
    false
  );

  // 5. Verify workflow status options in dropdown config (including Arrived and No Show, without Surgery Lost)
  assert.deepEqual(
    PENDING_ARRIVED_STATUS_OPTIONS.map((o) => o.label),
    [
      'Arrived',
      'Medication Done',
      'Package Proposal',
      'Surgery Recommended',
      'Surgery Scheduled',
      'Follow-Up',
      'Surgery Completed',
      'Surgery Cancelled',
      'No Show',
    ]
  );
});

test('resolveRecordSource preserves original source across revisits and falls back cleanly', () => {
  const originalApt: Appointment = {
    ...sampleAppointments[0],
    id: 'orig-1',
    patientId: 'PID-100',
    patientMobile: '+91 9000011111',
    bookingSource: 'YouTube',
  };
  const revisitAptNoSource: Appointment = {
    ...sampleAppointments[0],
    id: 'rev-1',
    patientId: 'PID-100',
    patientMobile: '+91 9000011111',
    bookingSource: '',
  };
  const patientWithSource: Patient = {
    id: 'pat-1',
    patientId: 'PID-100',
    name: 'Test Patient',
    mobile: '+91 9000011111',
    age: 34,
    gender: 'Male',
    address: '',
    email: '',
    bloodGroup: 'O+',
    medicalHistory: '',
    howDidYouHearAboutUs: 'Google',
  };

  // Uses appointment source when present
  assert.equal(resolveRecordSource(originalApt, patientWithSource, [originalApt]), 'YouTube');
  // Falls back to patient source when revisit appointment source is empty
  assert.equal(resolveRecordSource(revisitAptNoSource, patientWithSource, [originalApt, revisitAptNoSource]), 'Google');
  // Falls back to matching historical appointment source when patient record has no source
  assert.equal(resolveRecordSource(revisitAptNoSource, null, [originalApt, revisitAptNoSource]), 'YouTube');
  // Returns em-dash when genuinely unavailable
  assert.equal(resolveRecordSource(revisitAptNoSource, null, [revisitAptNoSource]), '—');
});

test('Master Admin hospital-wise reports strictly isolate counts, revenue, sources, and popups by hospitalId', () => {
  const today = '2026-12-03';
  const hospAApt1: Appointment = {
    ...sampleAppointments[0],
    id: 'ha-1',
    hospitalId: 'hosp-alpha',
    patientId: 'PID-A1',
    patientName: 'Alpha Patient One',
    patientMobile: '+91 9111111111',
    appointmentDate: today,
    bookingSource: 'Google / YouTube / Website',
    status: 'Surgery Completed',
    finalSurgeryAmount: 85000,
    packageAmount: 80000,
  };
  const hospAApt2: Appointment = {
    ...sampleAppointments[0],
    id: 'ha-2',
    hospitalId: 'hosp-alpha',
    patientId: 'PID-A2',
    patientName: 'Alpha Patient Two',
    patientMobile: '+91 9222222222',
    appointmentDate: today,
    bookingSource: 'Hospital Billboards',
    status: 'Package Proposal',
    packageAmount: 45000,
  };
  const hospBApt1: Appointment = {
    ...sampleAppointments[0],
    id: 'hb-1',
    hospitalId: 'hosp-beta',
    patientId: 'PID-B1',
    patientName: 'Beta Patient One',
    patientMobile: '+91 9333333333',
    appointmentDate: today,
    bookingSource: 'FB / Insta / WhatsApp',
    status: 'Surgery Completed',
    finalSurgeryAmount: 120000,
  };

  const allApts = [hospAApt1, hospAApt2, hospBApt1];
  const alphaOnly = allApts.filter((a) => a.hospitalId === 'hosp-alpha');
  const betaOnly = allApts.filter((a) => a.hospitalId === 'hosp-beta');

  // Alpha counts & revenue exclude Beta completely
  const alphaCounts = getHospitalCardCounts(alphaOnly, today);
  assert.equal(alphaCounts.today, 2);
  assert.equal(alphaCounts['Surgery Completed'], 1);

  const alphaSummary = computeDashboardSummaryCards(alphaOnly);
  assert.equal(alphaSummary.surgeriesCompleted.totalAmount, 85000);
  assert.equal(alphaSummary.surgeriesCompleted.onlineAmount, 85000);
  assert.equal(alphaSummary.surgeriesCompleted.offlineAmount, 0);
  assert.equal(alphaSummary.packageProposals.totalAmount, 125000);

  const alphaSources = computeSourceReportSummary(alphaOnly);
  assert.equal(alphaSources.totalOnline, 1);
  assert.equal(alphaSources.totalOffline, 1);

  const alphaMetrics = computeHospitalReportMetrics(alphaOnly);
  assert.equal(alphaMetrics.totalRevenue, 85000);
  assert.equal(alphaMetrics.completedRevenueCount, 1);

  // Popup filter with scopedHospitalId prevents Beta records from appearing even if allApts is passed
  const alphaPopup = applyReportPopupFilters(allApts, 'surgery_completed', {
    scopedHospitalId: 'hosp-alpha',
    allAppointments: allApts,
    patients: [],
    hospitals: sampleHospitals,
  });
  assert.deepEqual(
    alphaPopup.map((a) => a.id),
    ['ha-1']
  );

  // Beta report metrics are strictly Beta only
  const betaMetrics = computeHospitalReportMetrics(betaOnly);
  assert.equal(betaMetrics.totalRevenue, 120000);
  assert.equal(betaMetrics.completedRevenueCount, 1);
});

test('Treatment-Wise Report groups by hospital treatments & primary complaint, enforces stage history and completed-only revenue, and matches popup records 1:1', () => {
  const configuredTreatments = [
    { id: 'trt-1', hospitalId: 'hosp-1', name: 'Laser Piles', department: 'Proctology' },
    { id: 'trt-2', hospitalId: 'hosp-1', name: 'Laparoscopic Hernia', department: 'General Surgery' },
    { id: 'trt-3', hospitalId: 'hosp-1', name: 'Gallbladder Stone', department: 'General Surgery' }, // newly added 0-count treatment
    { id: 'trt-dup', hospitalId: 'hosp-1', name: 'Laser Piles', department: 'Proctology' }, // duplicate configured name should not duplicate card
    { id: 'trt-other-hosp', hospitalId: 'hosp-2', name: 'Orthopedic Replacement', department: 'Orthopedics' }, // other hospital excluded
  ];

  // Apt 1: Strictly Scheduled (never arrived)
  const aptScheduled: Appointment = {
    ...sampleAppointments[0],
    id: 'trt-apt-1',
    hospitalId: 'hosp-1',
    patientId: 'PID-T1',
    patientName: 'Suresh Nair',
    patientMobile: '+91 9000100001',
    appointmentDate: '2026-12-01',
    chiefComplaint: 'Laser Piles',
    status: 'Scheduled',
    confirmationStatus: 'Confirmed',
    statusHistory: [{ status: 'Scheduled', timestamp: '2026-12-01T09:00:00Z', updatedBy: 'Sales', remarks: '' }],
  };

  // Apt 2: Progressed through full pipeline to Surgery Completed (must count in Arrived, Rec, Pkg, SurgSched, SurgComp, NOT Scheduled)
  const aptCompleted: Appointment = {
    ...sampleAppointments[0],
    id: 'trt-apt-2',
    hospitalId: 'hosp-1',
    patientId: 'PID-T2',
    patientName: 'Meera Iyer',
    patientMobile: '+91 9000100002',
    appointmentDate: '2026-12-02',
    chiefComplaint: 'Laser Piles',
    status: 'Surgery Completed',
    packageAmount: 55000,
    finalSurgeryAmount: 62000,
    statusHistory: [
      { status: 'Scheduled', timestamp: '2026-12-02T08:00:00Z', updatedBy: 'Sales', remarks: '' },
      { status: 'Arrived', timestamp: '2026-12-02T09:30:00Z', updatedBy: 'Front Desk', remarks: '' },
      { status: 'Surgery Recommended', timestamp: '2026-12-02T10:15:00Z', updatedBy: 'Doctor', remarks: '' },
      { status: 'Package Proposal', packageAmount: 55000, timestamp: '2026-12-02T10:45:00Z', updatedBy: 'Hospital Admin', remarks: '' },
      { status: 'Surgery Scheduled', timestamp: '2026-12-02T11:00:00Z', updatedBy: 'Hospital Admin', remarks: '' },
      { status: 'Surgery Completed', timestamp: '2026-12-02T15:00:00Z', updatedBy: 'Hospital Admin', remarks: '' },
    ],
  };

  // Apt 3: Revisit for same patient (PID-T2) at Package Proposal — revisit counts as separate visit; packageAmount excluded from Total Revenue
  const aptRevisitPackage: Appointment = {
    ...sampleAppointments[0],
    id: 'trt-apt-3',
    hospitalId: 'hosp-1',
    patientId: 'PID-T2',
    patientName: 'Meera Iyer',
    patientMobile: '+91 9000100002',
    appointmentDate: '2026-12-03',
    chiefComplaint: 'Laser Piles',
    visitType: 'Revisit',
    status: 'Package Proposal',
    packageAmount: 48000,
    finalSurgeryAmount: 48000, // Even if finalSurgeryAmount was prefilled, Package Proposal status must NOT add to completed revenue
    statusHistory: [
      { status: 'Arrived', timestamp: '2026-12-03T09:00:00Z', updatedBy: 'Front Desk', remarks: '' },
      { status: 'Surgery Recommended', timestamp: '2026-12-03T09:30:00Z', updatedBy: 'Doctor', remarks: '' },
      { status: 'Package Proposal', timestamp: '2026-12-03T10:00:00Z', updatedBy: 'Hospital Admin', remarks: '' },
    ],
  };

  // Apt 4: Surgery Cancelled after Surgery Scheduled — must NOT count in completed revenue, retains Arrived/Rec/Sched history
  const aptCancelled: Appointment = {
    ...sampleAppointments[0],
    id: 'trt-apt-4',
    hospitalId: 'hosp-1',
    patientId: 'PID-T3',
    patientName: 'Ramesh Rao',
    patientMobile: '+91 9000100003',
    appointmentDate: '2026-12-03',
    chiefComplaint: 'Laparoscopic Hernia',
    status: 'Surgery Cancelled',
    packageAmount: 75000,
    finalSurgeryAmount: 75000,
    statusHistory: [
      { status: 'Arrived', timestamp: '2026-12-03T08:30:00Z', updatedBy: 'Front Desk', remarks: '' },
      { status: 'Surgery Recommended', timestamp: '2026-12-03T09:00:00Z', updatedBy: 'Doctor', remarks: '' },
      { status: 'Surgery Scheduled', timestamp: '2026-12-03T09:30:00Z', updatedBy: 'Hospital Admin', remarks: '' },
      { status: 'Surgery Cancelled', timestamp: '2026-12-03T11:00:00Z', updatedBy: 'Hospital Admin', remarks: '' },
    ],
  };

  // Apt 5: Unconfigured treatment fallback via chiefComplaint -> extra bucket
  const aptUnconfigured: Appointment = {
    ...sampleAppointments[0],
    id: 'trt-apt-5',
    hospitalId: 'hosp-1',
    patientId: 'PID-T4',
    patientName: 'Ananya Verma',
    patientMobile: '+91 9000100004',
    appointmentDate: '2026-12-03',
    chiefComplaint: 'Other',
    surgeryName: 'Varicose Veins Laser',
    status: 'Surgery Completed',
    finalSurgeryAmount: 38000,
    statusHistory: [
      { status: 'Arrived', timestamp: '2026-12-03T09:00:00Z', updatedBy: 'Front Desk', remarks: '' },
      { status: 'Surgery Completed', timestamp: '2026-12-03T14:00:00Z', updatedBy: 'Hospital Admin', remarks: '' },
    ],
  };

  // Apt 6: Belongs to another hospital -> completely excluded
  const aptOtherHospital: Appointment = {
    ...sampleAppointments[0],
    id: 'trt-apt-6',
    hospitalId: 'hosp-2',
    patientId: 'PID-T5',
    patientName: 'Other Hospital Patient',
    patientMobile: '+91 9000100005',
    appointmentDate: '2026-12-03',
    chiefComplaint: 'Laser Piles',
    status: 'Surgery Completed',
    finalSurgeryAmount: 99000,
  };

  const linkedPatients: Patient[] = [
    {
      id: 'pat-t4',
      patientId: 'PID-T4',
      name: 'Ananya Verma',
      mobile: '+91 9000100004',
      age: 42,
      gender: 'Female',
      address: '',
      email: '',
      bloodGroup: 'A+',
      medicalHistory: '',
      condition: '',
    },
  ];

  // Fallback resolution check
  assert.equal(resolveAppointmentTreatmentName(aptUnconfigured, linkedPatients[0]), 'Varicose Veins Laser');

  const allDataset = [
    aptScheduled,
    aptCompleted,
    aptRevisitPackage,
    aptCancelled,
    aptUnconfigured,
    aptOtherHospital,
  ];

  const summary = computeTreatmentReportSummary(allDataset, configuredTreatments, 'hosp-1', linkedPatients);

  // Should contain 3 unique configured treatments + 1 unconfigured recorded treatment = 4 (no duplicate Laser Piles, no hosp-2 treatment)
  assert.equal(summary.treatments.length, 4);
  assert.equal(summary.totalAppointments, 5);
  assert.equal(summary.totalRevenue, 100000); // 62000 + 38000 (excludes 48000 pkg, 75000 cancelled, 99000 hosp-2)

  const pilesCard = summary.treatments.find((t) => t.treatmentName === 'Laser Piles');
  assert.ok(pilesCard);
  assert.equal(pilesCard.totalVisits, 3); // Scheduled + Completed + Revisit
  assert.equal(pilesCard.scheduledCount, 1);
  assert.equal(pilesCard.arrivedCount, 2); // Completed + Revisit
  assert.equal(pilesCard.surgeryRecommendedCount, 2);
  assert.equal(pilesCard.packageProposalCount, 2);
  assert.equal(pilesCard.surgeryScheduledCount, 1);
  assert.equal(pilesCard.surgeryCompletedCount, 1);
  assert.equal(pilesCard.totalRevenue, 62000);

  const herniaCard = summary.treatments.find((t) => t.treatmentName === 'Laparoscopic Hernia');
  assert.ok(herniaCard);
  assert.equal(herniaCard.arrivedCount, 1);
  assert.equal(herniaCard.surgeryScheduledCount, 1);
  assert.equal(herniaCard.surgeryCompletedCount, 0);
  assert.equal(herniaCard.totalRevenue, 0);

  const zeroCard = summary.treatments.find((t) => t.treatmentName === 'Gallbladder Stone');
  assert.ok(zeroCard);
  assert.equal(zeroCard.totalVisits, 0);
  assert.equal(zeroCard.totalRevenue, 0);

  // Date range integration updates counts and revenue
  const rangedApts = filterAppointmentsByDateRange(allDataset, '2026-12-03', '2026-12-03');
  const rangedSummary = computeTreatmentReportSummary(rangedApts, configuredTreatments, 'hosp-1', linkedPatients);
  const rangedPiles = rangedSummary.treatments.find((t) => t.treatmentName === 'Laser Piles');
  assert.ok(rangedPiles);
  assert.equal(rangedPiles.totalVisits, 1); // Only aptRevisitPackage on Dec 3
  assert.equal(rangedPiles.totalRevenue, 0);

  // Popup filter parity check: card stage count matches popup records 1:1
  const popupArrivedPiles = applyTreatmentReportPopupFilters(pilesCard.appointments, {
    metricFilter: 'arrived',
    scopedHospitalId: 'hosp-1',
    allAppointments: allDataset,
    patients: linkedPatients,
    hospitals: sampleHospitals,
  });
  assert.equal(popupArrivedPiles.length, pilesCard.arrivedCount);
  assert.deepEqual(
    popupArrivedPiles.map((a) => a.id),
    ['trt-apt-2', 'trt-apt-3']
  );

  // Popup additional date filter + clearing additional filter still preserves treatment scope (only Laser Piles records)
  const popupDateFiltered = applyTreatmentReportPopupFilters(pilesCard.appointments, {
    metricFilter: 'all',
    startDate: '2026-12-02',
    endDate: '2026-12-02',
    scopedHospitalId: 'hosp-1',
  });
  assert.deepEqual(
    popupDateFiltered.map((a) => a.id),
    ['trt-apt-2']
  );
});

test('Book Appointment Treatment / Condition list returns strictly hospital-configured treatments with empty state for unconfigured hospitals', () => {
  const allTreatments: HospitalTreatment[] = [
    {
      id: 'trt-a1',
      hospitalId: 'hosp-a',
      name: 'Angioplasty',
      department: 'Cardiology',
      price: 150000,
    },
    {
      id: 'trt-a2',
      hospitalId: 'hosp-a',
      name: 'Pacemaker Implant',
      department: 'Cardiology',
      price: 210000,
    },
    {
      id: 'trt-b1',
      hospitalId: 'hosp-b',
      name: 'Laser Lithotripsy',
      department: 'General Surgery',
      price: 55000,
    },
  ];

  // No hospital selected -> strictly empty, no demo/random complaints
  assert.deepEqual(buildHospitalTreatmentOptions(allTreatments, ''), []);

  // Hospital A -> strictly Hospital A treatments, never Hospital B or demo defaults
  const hospAOptions = buildHospitalTreatmentOptions(allTreatments, 'hosp-a').map((o) => o.value);
  assert.deepEqual(hospAOptions, ['Angioplasty', 'Pacemaker Implant']);
  assert.equal(hospAOptions.includes('Laser Lithotripsy'), false);
  assert.equal(hospAOptions.includes('Piles'), false);
  assert.equal(hospAOptions.includes('Hernia'), false);
  assert.equal(hospAOptions.includes('Other'), false);

  // Switching to Hospital B -> strictly Hospital B treatments
  const hospBOptions = buildHospitalTreatmentOptions(allTreatments, 'hosp-b').map((o) => o.value);
  assert.deepEqual(hospBOptions, ['Laser Lithotripsy']);

  // Switching to Hospital C (no configured treatments) -> strictly empty for empty-state UI
  assert.deepEqual(buildHospitalTreatmentOptions(allTreatments, 'hosp-c'), []);
});

test('Dynamic doctor timing generation respects configured duration, breaks, 24h DB formats, and allows multiple concurrent bookings per slot', () => {
  // 1. No doctor selected -> strictly empty slots (no hardcoded timings)
  assert.deepEqual(getAvailableTimeSlotsForDoctor(undefined, '2026-11-30'), []);

  // 2. Doctor with 15-min slot duration, 24h DB schedule string, and break time
  const fifteenMinDoc: Doctor = {
    id: 'doc-15',
    hospitalId: 'hosp-1',
    name: 'Dr. Custom Fifteen',
    department: 'Cardiology',
    specialization: 'Cardiology',
    phone: '9999900001',
    slotDuration: 15,
    breakStart: '11:00:00',
    breakEnd: '11:30:00',
    availabilityStatus: 'Available',
    availability: [
      {
        id: 's15',
        day: 'Mon',
        startTime: '10:00:00',
        endTime: '12:00:00',
      },
    ],
  };

  assert.deepEqual(getAvailableTimeSlotsForDoctor(fifteenMinDoc, '2026-11-30'), [
    '10:00 AM',
    '10:15 AM',
    '10:30 AM',
    '10:45 AM',
    '11:30 AM',
    '11:45 AM',
    '12:00 PM',
  ]);

  // 3. Doctor with 20-min slot duration and explicit slot-level break
  const twentyMinDoc: Doctor = {
    id: 'doc-20',
    hospitalId: 'hosp-1',
    name: 'Dr. Custom Twenty',
    department: 'Orthopedics',
    specialization: 'Orthopedics',
    phone: '9999900002',
    availabilityStatus: 'Available',
    availability: [
      {
        id: 's20',
        day: 'Tue',
        startTime: '09:00 AM',
        endTime: '11:00 AM',
        slotDuration: 20,
        breakStart: '09:40 AM',
        breakEnd: '10:20 AM',
      },
    ],
  };

  assert.deepEqual(getAvailableTimeSlotsForDoctor(twentyMinDoc, '2026-12-01'), [
    '09:00 AM',
    '09:20 AM',
    '10:20 AM',
    '10:40 AM',
    '11:00 AM',
  ]);

  // 4. Explicit 45-min duration works ONLY when explicitly configured
  const explicit45Doc: Doctor = {
    id: 'doc-45',
    hospitalId: 'hosp-1',
    name: 'Dr. Custom FortyFive',
    department: 'Neurology',
    specialization: 'Neurology',
    phone: '9999900003',
    consultationDuration: 45,
    availabilityStatus: 'Available',
    availability: [
      { id: 's45', day: 'Wed', startTime: '10:00 AM', endTime: '12:15 PM' },
    ],
  };
  assert.deepEqual(getAvailableTimeSlotsForDoctor(explicit45Doc, '2026-12-02'), [
    '10:00 AM',
    '10:45 AM',
    '11:30 AM',
    '12:15 PM',
  ]);

  // 5. Existing booked appointments at the same date & time never lock or remove slots
  const existingAtTenAm: Appointment[] = [
    {
      ...sampleAppointments[0],
      id: 'apt-lock-1',
      hospitalId: 'hosp-1',
      doctorName: 'Dr. Custom Fifteen',
      appointmentDate: '2026-11-30',
      appointmentTime: '10:00 AM',
      patientMobile: '9876543210',
      status: 'Scheduled',
    },
  ];

  // Slots returned by getAvailableTimeSlotsForDoctor still include 10:00 AM
  assert.equal(
    getAvailableTimeSlotsForDoctor(fifteenMinDoc, '2026-11-30').includes('10:00 AM'),
    true
  );

  // Different patient AND same patient booking at 10:00 AM both pass validation without locking
  const secondPatientBooking = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientMobile: '9876500000',
      patientName: 'Second Patient',
      department: 'Cardiology',
      doctorName: 'Dr. Custom Fifteen',
      appointmentDate: '2026-11-30',
      appointmentTime: '10:00 AM',
      chiefComplaint: '',
      remarks: '',
    },
    'admin',
    existingAtTenAm,
    'hosp-1',
    [fifteenMinDoc]
  );
  assert.equal(secondPatientBooking.appointmentTime, undefined);

  const samePatientConcurrentBooking = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientMobile: '9876543210',
      patientName: 'First Patient Again',
      department: 'Cardiology',
      doctorName: 'Dr. Custom Fifteen',
      appointmentDate: '2026-11-30',
      appointmentTime: '10:00 AM',
      chiefComplaint: '',
      remarks: '',
    },
    'admin',
    existingAtTenAm,
    'hosp-1',
    [fifteenMinDoc]
  );
  assert.equal(samePatientConcurrentBooking.appointmentTime, undefined);

  // Break window slot (11:00 AM) IS rejected against doctor's configured break
  const breakSlotErrs = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientMobile: '9876500000',
      patientName: 'Break Patient',
      department: 'Cardiology',
      doctorName: 'Dr. Custom Fifteen',
      appointmentDate: '2026-11-30',
      appointmentTime: '11:00 AM',
      chiefComplaint: '',
      remarks: '',
    },
    'admin',
    existingAtTenAm,
    'hosp-1',
    [fifteenMinDoc]
  );
  assert.ok(breakSlotErrs.appointmentTime);
});

test('Three-column appointment time picker supports 01-12 hours, 00-59 minutes, AM/PM, and 1-minute doctor availability validation', async () => {
  const {
    parseTimePickerParts,
    formatTimePickerParts,
  } = await import('../components/AppointmentTimePicker');

  // Reference example: 05 | 19 | PM = 05:19 PM
  assert.equal(
    formatTimePickerParts({ hour12: '05', minute: '19', period: 'PM' }),
    '05:19 PM'
  );
  assert.deepEqual(parseTimePickerParts('05:19 PM'), {
    hour12: '05',
    minute: '19',
    period: 'PM',
  });
  assert.deepEqual(parseTimePickerParts('17:19:00'), {
    hour12: '05',
    minute: '19',
    period: 'PM',
  });
  assert.deepEqual(parseTimePickerParts('12:00 AM'), {
    hour12: '12',
    minute: '00',
    period: 'AM',
  });

  const eveningDoc: Doctor = {
    id: 'doc-evening',
    hospitalId: 'hosp-1',
    name: 'Dr. Evening Clinic',
    department: 'Cardiology',
    specialization: 'Cardiology',
    phone: '9999900010',
    breakStart: '06:00 PM',
    breakEnd: '06:15 PM',
    availabilityStatus: 'Available',
    availability: [
      { id: 's-ev', day: 'Mon', startTime: '05:00 PM', endTime: '08:00 PM' },
    ],
  };

  // Arbitrary minute (05:19 PM) within doctor window passes validation
  assert.equal(
    isTimeWithinDoctorAvailability(eveningDoc, '2026-11-30', '05:19 PM'),
    true
  );
  const validBookingErrs = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientMobile: '9876543210',
      patientName: 'Minute Precision Patient',
      department: 'Cardiology',
      doctorName: 'Dr. Evening Clinic',
      appointmentDate: '2026-11-30',
      appointmentTime: '05:19 PM',
      chiefComplaint: '',
      remarks: '',
    },
    'admin',
    [],
    'hosp-1',
    [eveningDoc]
  );
  assert.equal(validBookingErrs.appointmentTime, undefined);

  // Minute inside break (06:07 PM) or outside clinic hours (08:05 PM) is rejected
  assert.equal(
    isTimeWithinDoctorAvailability(eveningDoc, '2026-11-30', '06:07 PM'),
    false
  );
  assert.equal(
    isTimeWithinDoctorAvailability(eveningDoc, '2026-11-30', '08:05 PM'),
    false
  );
});

test('Regression: Modal session initialization key guards protect in-progress form fields during background polling and date/time picker focus events', () => {
  // Simulates the initializedKeyRef lifecycle across BookingModal, StatusModal, EditRecordModal,
  // PatientRegistrationModal, RescheduleModal, ActionNoteModal, SalesFollowUpModal, RevisitModal,
  // DoctorAvailabilityModal, HospitalModal, DoctorModal, and HospitalTreatmentsModal.
  let initializedKey: string | null = null;
  let formState = {
    status: 'Scheduled',
    followUpDate: '',
    followUpTime: '',
    surgeryScheduledDate: '',
    remarks: '',
  };

  const syncModalSession = (
    open: boolean,
    appointment: { id: string; status: string; remarks: string } | null,
    targetStatus?: string
  ) => {
    if (!open || !appointment) {
      initializedKey = null;
      formState = {
        status: 'Scheduled',
        followUpDate: '',
        followUpTime: '',
        surgeryScheduledDate: '',
        remarks: '',
      };
      return;
    }
    const sessionKey = `${appointment.id}::${targetStatus || ''}`;
    if (initializedKey === sessionKey) {
      // Background 10s poll or native <input type="date"> focus event passed a fresh object reference
      // for the same appointment — must NOT overwrite user's in-progress edits.
      return;
    }
    initializedKey = sessionKey;
    formState = {
      status: targetStatus || appointment.status,
      followUpDate: '',
      followUpTime: '',
      surgeryScheduledDate: '',
      remarks: appointment.remarks || '',
    };
  };

  // 1. Open modal for appointment-1
  syncModalSession(true, { id: 'apt-1', status: 'Pending', remarks: 'Initial note' }, 'Pending');
  assert.equal(formState.remarks, 'Initial note');

  // 2. User enters follow-up date, time, and updated remarks
  formState = {
    ...formState,
    followUpDate: '2026-12-15',
    followUpTime: '11:30 AM',
    remarks: 'Patient requested call back after 11 AM',
  };

  // 3. Closing native date picker fires window focus -> fetchAllData(true) -> new appointment object reference
  syncModalSession(true, { id: 'apt-1', status: 'Pending', remarks: 'Initial note' }, 'Pending');
  assert.equal(formState.followUpDate, '2026-12-15');
  assert.equal(formState.followUpTime, '11:30 AM');
  assert.equal(formState.remarks, 'Patient requested call back after 11 AM');

  // 4. Close/cancel modal -> resets cleanly
  syncModalSession(false, { id: 'apt-1', status: 'Pending', remarks: 'Initial note' }, 'Pending');
  assert.equal(initializedKey, null);
  assert.equal(formState.followUpDate, '');
  assert.equal(formState.remarks, '');

  // 5. Reopen for a different record (apt-2) -> loads apt-2 cleanly with zero leftover state from apt-1
  syncModalSession(true, { id: 'apt-2', status: 'Scheduled', remarks: '' }, 'Surgery Scheduled');
  assert.equal(formState.status, 'Surgery Scheduled');
  assert.equal(formState.followUpDate, '');
  assert.equal(formState.followUpTime, '');
  assert.equal(formState.remarks, '');
});

test('Regression: EditRecordModal async hydration preserves user-touched fields when delayed API responses resolve', () => {
  type EditForm = {
    patientName: string;
    appointmentDate: string;
    appointmentTime: string;
    remarks: string;
    consultationFee: string;
  };

  const touchedFields = new Set<keyof EditForm>();
  let currentForm: EditForm = {
    patientName: 'Aarav Sharma',
    appointmentDate: '2026-12-10',
    appointmentTime: '10:00 AM',
    remarks: '',
    consultationFee: '500',
  };

  const updateField = <K extends keyof EditForm>(key: K, value: EditForm[K]) => {
    touchedFields.add(key);
    currentForm = { ...currentForm, [key]: value };
  };

  const mergeHydratedWithTouched = (prev: EditForm, hydrated: EditForm): EditForm => {
    if (touchedFields.size === 0) return hydrated;
    const merged = { ...hydrated };
    touchedFields.forEach((key) => {
      merged[key] = prev[key];
    });
    return merged;
  };

  // User immediately edits appointmentDate and remarks before slow network hydration completes
  updateField('appointmentDate', '2026-12-18');
  updateField('remarks', 'Updated while network request in flight');

  // Delayed API response arrives with older server values for appointmentDate/remarks, plus hydrated consultationFee
  const delayedServerHydration: EditForm = {
    patientName: 'Aarav Sharma',
    appointmentDate: '2026-12-10',
    appointmentTime: '10:00 AM',
    remarks: 'Old server remark',
    consultationFee: '750',
  };

  currentForm = mergeHydratedWithTouched(currentForm, delayedServerHydration);

  // User-touched fields are preserved, untouched fields receive hydrated data
  assert.equal(currentForm.appointmentDate, '2026-12-18');
  assert.equal(currentForm.remarks, 'Updated while network request in flight');
  assert.equal(currentForm.consultationFee, '750');
});

test('Regression: New booking and walk-in registration forms start with clean defaults and never auto-fill from previous records on mobile entry', () => {
  // Verify BookingForm validation and state preservation when changing fields independently
  const cleanNewBooking = {
    hospitalId: 'hosp-1',
    patientMobile: '',
    patientName: '',
    department: '',
    doctorName: '',
    appointmentDate: '2026-12-10',
    appointmentTime: '10:00 AM',
    chiefComplaint: '',
    source: '',
    FollowUpDate: '',
    remarks: '',
  };

  // Entering a mobile number that exists in previous appointments must only update patientMobile,
  // never auto-populating patientName from previous records.
  const afterMobileEntry = {
    ...cleanNewBooking,
    patientMobile: '9876543210',
  };
  assert.equal(afterMobileEntry.patientName, '');
  assert.equal(afterMobileEntry.doctorName, '');
  assert.equal(afterMobileEntry.chiefComplaint, '');

  // Entering patientName, chiefComplaint, remarks, and time, then changing date must preserve all other fields
  const afterUserFillsFields = {
    ...afterMobileEntry,
    patientName: 'New Family Member',
    chiefComplaint: 'Cataract Consultation',
    appointmentTime: '11:15 AM',
    remarks: 'Needs wheelchair assistance',
  };
  const afterDateChange = {
    ...afterUserFillsFields,
    appointmentDate: '2026-12-12',
  };
  assert.equal(afterDateChange.patientName, 'New Family Member');
  assert.equal(afterDateChange.chiefComplaint, 'Cataract Consultation');
  assert.equal(afterDateChange.appointmentTime, '11:15 AM');
  assert.equal(afterDateChange.remarks, 'Needs wheelchair assistance');

  // Walk-in registration form starts with empty assignedDoctor (not pre-filled with first doctor)
  const cleanWalkInRegistration = {
    age: '',
    gender: '',
    mobile: '',
    condition: '',
    occupation: '',
    assignedDoctor: '',
    howDidYouHearAboutUs: 'Google / Website',
    hasInsurance: 'No' as const,
    insuranceCompany: '',
    sourceDetails: '',
  };
  assert.equal(cleanWalkInRegistration.assignedDoctor, '');
  const walkInErrors = validatePatientRegistrationForm(cleanWalkInRegistration);
  assert.ok(walkInErrors.assignedDoctor, 'Walk-in registration requires explicit doctor selection');
});

test('Sales Hospital Directory: Smart budget matching, treatment-specific filtering, and multi-hospital doctor grouping', () => {
  // 1. Price range extraction and formatting
  const herniaRange = getTreatmentPriceRange({
    id: 'tr-hernia-a',
    hospitalId: 'hosp-a',
    name: 'Hernia',
    department: 'General Surgery',
    price: 30000,
    minPrice: 30000,
    maxPrice: 50000,
  });
  assert.deepEqual(herniaRange, { min: 30000, max: 50000 });
  assert.equal(formatTreatmentPriceRange(herniaRange), '₹30,000 – ₹50,000');

  // 2. Smart budget evaluation against ₹40,000 patient budget or ₹30,000–₹50,000 range
  const evalHospitalA = evaluateBudgetMatch({ min: 30000, max: 50000 }, null, 40000);
  const evalHospitalB = evaluateBudgetMatch({ min: 40000, max: 70000 }, null, 40000);
  const evalHospitalC = evaluateBudgetMatch({ min: 80000, max: 100000 }, null, 40000);

  assert.equal(evalHospitalA.status, 'within_budget');
  assert.equal(evalHospitalA.label, 'Within Budget');
  assert.equal(evalHospitalB.status, 'partial_match');
  assert.equal(evalHospitalB.label, 'Partially Within Budget');
  assert.equal(evalHospitalC.status, 'above_budget');
  assert.equal(evalHospitalC.label, 'Above Budget');
  assert.ok(evalHospitalA.score > evalHospitalB.score);
  assert.ok(evalHospitalB.score > evalHospitalC.score);

  // 3. Treatment-based smart filtering & prioritization
  const dirHospitals: Hospital[] = [
    {
      id: 'hosp-c',
      name: 'Hospital C',
      code: 'HSC',
      address: 'Indiranagar, Bangalore - 560038',
      city: 'Bangalore',
      phone: '+91 8011122233',
      email: 'c@hms.com',
      contactPerson: 'Admin C',
      status: 'active',
      treatments: [
        {
          id: 't-c1',
          hospitalId: 'hosp-c',
          name: 'Hernia',
          department: 'General Surgery',
          price: 80000,
          minPrice: 80000,
          maxPrice: 100000,
        },
      ],
    },
    {
      id: 'hosp-a',
      name: 'Punya Hospitals',
      code: 'PUN',
      address: '#123, Outer Ring Road, Bangalore - 560076',
      city: 'Bangalore',
      phone: '+91 9844955100',
      email: 'punya@hms.com',
      contactPerson: 'Admin A',
      status: 'active',
      treatments: [
        {
          id: 't-a1',
          hospitalId: 'hosp-a',
          name: 'Hernia',
          department: 'General Surgery',
          price: 30000,
          minPrice: 30000,
          maxPrice: 50000,
        },
        {
          id: 't-a2',
          hospitalId: 'hosp-a',
          name: 'Gallstone',
          department: 'General Surgery',
          price: 35000,
          minPrice: 35000,
          maxPrice: 55000,
        },
      ],
    },
    {
      id: 'hosp-b',
      name: 'Apollo Hospitals Bangalore',
      code: 'APL',
      address: '154, Bannerghatta Road, Bangalore - 560076',
      city: 'Bangalore',
      phone: '+91 8024567890',
      email: 'apollo@hms.com',
      contactPerson: 'Admin B',
      status: 'active',
      treatments: [
        {
          id: 't-b1',
          hospitalId: 'hosp-b',
          name: 'Hernia',
          department: 'General Surgery',
          price: 40000,
          minPrice: 40000,
          maxPrice: 70000,
        },
      ],
    },
    {
      id: 'hosp-d',
      name: 'Ortho Care Center',
      code: 'OCC',
      address: 'MG Road, Mumbai - 400001',
      city: 'Mumbai',
      phone: '+91 2244556677',
      email: 'occ@hms.com',
      contactPerson: 'Admin D',
      status: 'active',
      treatments: [
        {
          id: 't-d1',
          hospitalId: 'hosp-d',
          name: 'Knee Replacement',
          department: 'Orthopedics',
          price: 150000,
          minPrice: 150000,
          maxPrice: 220000,
        },
      ],
    },
  ];

  const dirDoctors: Doctor[] = [
    {
      id: 'doc-rajesh-a',
      hospitalId: 'hosp-a',
      name: 'Dr. Rajesh Kumar',
      department: 'General Surgery',
      specialization: 'General & Laparoscopic Surgeon',
      phone: '+91 9900112233',
      treatments: ['Hernia', 'Gallstone', 'Piles'],
    },
    // Same doctor working at a second hospital (multi-hospital association)
    {
      id: 'doc-rajesh-b',
      hospitalId: 'hosp-b',
      name: 'Dr. Rajesh Kumar',
      department: 'General Surgery',
      specialization: 'General & Laparoscopic Surgeon',
      phone: '+91 9900112233',
      treatments: ['Hernia', 'Gallstone'],
    },
    {
      id: 'doc-ortho-d',
      hospitalId: 'hosp-d',
      name: 'Dr. Vikram Seth',
      department: 'Orthopedics',
      specialization: 'Joint Replacement Surgeon',
      phone: '+91 9988776655',
      treatments: ['Knee Replacement'],
    },
  ];

  // Search for Hernia in Bangalore with budget ₹40,000
  const herniaMatches = matchDirectoryHospitals(dirHospitals, dirDoctors, {
    treatment: 'Hernia',
    maxBudget: 40000,
    location: 'Bangalore',
  });

  // Ortho Care Center (Mumbai, Knee Replacement only) is excluded
  assert.equal(herniaMatches.length, 3);
  // Prioritized by budget match: Punya (Within Budget) -> Apollo (Partial Match) -> Hospital C (Above Budget)
  assert.equal(herniaMatches[0].hospital.id, 'hosp-a');
  assert.equal(herniaMatches[0].budgetEvaluation.status, 'within_budget');
  assert.equal(herniaMatches[1].hospital.id, 'hosp-b');
  assert.equal(herniaMatches[1].budgetEvaluation.status, 'partial_match');
  assert.equal(herniaMatches[2].hospital.id, 'hosp-c');
  assert.equal(herniaMatches[2].budgetEvaluation.status, 'above_budget');

  // Search for Gallstone: only Punya Hospitals offers Gallstone
  const gallstoneMatches = matchDirectoryHospitals(dirHospitals, dirDoctors, {
    treatment: 'Gallstone',
  });
  assert.equal(gallstoneMatches.length, 1);
  assert.equal(gallstoneMatches[0].hospital.id, 'hosp-a');
  assert.equal(gallstoneMatches[0].matchedTreatment?.formattedPriceRange, '₹35,000 – ₹55,000');

  // Search Doctors for Hernia: Dr. Rajesh Kumar matches and shows both associated hospitals (Punya & Apollo), while Dr. Vikram Seth (Orthopedics) is hidden
  const doctorMatches = matchDirectoryDoctors(dirDoctors, dirHospitals, {
    treatment: 'Hernia',
    maxBudget: 40000,
  });
  assert.equal(doctorMatches.length, 1);
  assert.equal(doctorMatches[0].primaryDoctor.name, 'Dr. Rajesh Kumar');
  assert.equal(doctorMatches[0].associatedHospitals.length, 2);
  assert.equal(doctorMatches[0].associatedHospitals[0].hospitalName, 'Punya Hospitals');
  assert.equal(doctorMatches[0].associatedHospitals[1].hospitalName, 'Apollo Hospitals Bangalore');
  assert.equal(matchesTreatmentQuery('Hernia Surgery', 'Hernia'), true);
});

test('Rebuilt Pending Follow-up lifecycle: categories, date-driven visibility (due today/overdue/upcoming), status transitions, filtering, and patient history', () => {
  assert.deepEqual(FOLLOW_UP_TYPES, [
    'Package Follow-up',
    'Surgery Recommended Follow-up',
    'General Follow-up',
  ]);
  assert.deepEqual(FOLLOW_UP_WORKFLOW_STATUSES, [
    'Pending',
    'Follow-up Done',
    'Rescheduled',
  ]);

  assert.equal(
    inferFollowUpTypeFromAppointment({ status: 'Package Proposal' }),
    'Package Follow-up'
  );
  assert.equal(
    inferFollowUpTypeFromAppointment({ status: 'Surgery Recommended' }),
    'Surgery Recommended Follow-up'
  );
  assert.equal(
    inferFollowUpTypeFromAppointment({ status: 'Scheduled' }),
    'General Follow-up'
  );
  assert.equal(
    inferFollowUpTypeFromAppointment({
      status: 'Scheduled',
      followUpType: 'Package Follow-up',
    }),
    'Package Follow-up'
  );

  const today = '2026-12-10';
  const records: FollowUpRecord[] = [
    {
      id: 'fu-overdue',
      patientId: 'PID-101',
      patientName: 'Aarav Mehta',
      patientMobile: '+91 9876543210',
      hospitalId: 'hosp-1',
      followUpType: 'Package Follow-up',
      scheduledDate: '2026-12-08',
      status: 'Pending',
      latestNote: 'Patient interested in the surgery package.',
      notesHistory: [
        {
          id: 'n1',
          note: 'Initial quote shared',
          status: 'Pending',
          scheduledDate: '2026-12-08',
          action: 'created',
          createdAt: '2026-12-07T10:00:00Z',
          createdBy: 'Sales Rep',
        },
        {
          id: 'n2',
          note: 'Patient interested in the surgery package.',
          status: 'Pending',
          scheduledDate: '2026-12-08',
          action: 'note_updated',
          createdAt: '2026-12-08T11:00:00Z',
          createdBy: 'Sales Rep',
        },
      ],
      assignedStaffName: 'Sales Rep',
      createdAt: '2026-12-07T10:00:00Z',
      createdBy: 'Sales Rep',
      updatedAt: '2026-12-08T11:00:00Z',
      updatedBy: 'Sales Rep',
    },
    {
      id: 'fu-today',
      patientId: 'PID-102',
      patientName: 'Neha Verma',
      patientMobile: '+91 9123456789',
      hospitalId: 'hosp-1',
      followUpType: 'Surgery Recommended Follow-up',
      scheduledDate: '2026-12-10',
      status: 'Rescheduled',
      latestNote: 'Patient will visit tomorrow.',
      notesHistory: [],
      assignedStaffName: 'Coordinator',
      createdAt: '2026-12-05T10:00:00Z',
      createdBy: 'Coordinator',
      updatedAt: '2026-12-09T14:00:00Z',
      updatedBy: 'Coordinator',
    },
    {
      id: 'fu-future',
      patientId: 'PID-103',
      patientName: 'Vikram Rao',
      patientMobile: '+91 9000011111',
      hospitalId: 'hosp-2',
      followUpType: 'General Follow-up',
      scheduledDate: '2026-12-15',
      status: 'Pending',
      latestNote: 'Patient requested a callback.',
      notesHistory: [],
      assignedStaffName: 'Front Desk',
      createdAt: '2026-12-09T09:00:00Z',
      createdBy: 'Front Desk',
      updatedAt: '2026-12-09T09:00:00Z',
      updatedBy: 'Front Desk',
    },
    {
      id: 'fu-done',
      patientId: 'PID-101',
      patientName: 'Aarav Mehta',
      patientMobile: '+91 9876543210',
      hospitalId: 'hosp-1',
      followUpType: 'General Follow-up',
      scheduledDate: '2026-12-09',
      status: 'Follow-up Done',
      latestNote: 'Confirmed appointment for Friday',
      notesHistory: [],
      assignedStaffName: 'Sales Rep',
      completedDate: '2026-12-09',
      completedTime: '15:30',
      completedBy: 'Sales Rep',
      completedNotes: 'Confirmed appointment for Friday',
      createdAt: '2026-12-04T09:00:00Z',
      createdBy: 'Sales Rep',
      updatedAt: '2026-12-09T15:30:00Z',
      updatedBy: 'Sales Rep',
    },
  ];

  // Bucket classification
  assert.equal(getFollowUpScheduleBucket(records[0], today), 'overdue');
  assert.equal(getFollowUpScheduleBucket(records[1], today), 'due_today');
  assert.equal(getFollowUpScheduleBucket(records[2], today), 'upcoming');
  assert.equal(getFollowUpScheduleBucket(records[3], today), 'completed');

  // Actionability: future & Follow-up Done are NOT actionable today; future becomes actionable on its scheduled date
  assert.equal(isFollowUpActionableOnDate(records[0], today), true);
  assert.equal(isFollowUpActionableOnDate(records[1], today), true);
  assert.equal(isFollowUpActionableOnDate(records[2], today), false);
  assert.equal(isFollowUpActionableOnDate(records[2], '2026-12-15'), true);
  assert.equal(isFollowUpActionableOnDate(records[3], today), false);

  // Dashboard organization counts
  const organized = organizeFollowUpsDashboard(records, today);
  assert.deepEqual(organized.counts, {
    dueToday: 1,
    overdue: 1,
    upcoming: 1,
    completed: 1,
    actionableTotal: 2,
  });
  assert.equal(organized.activeDueAndOverdue[0].id, 'fu-overdue');
  assert.equal(organized.activeDueAndOverdue[1].id, 'fu-today');

  // Filtering by type, status, search
  assert.equal(
    filterFollowUpRecords(records, { followUpType: 'Package Follow-up' }).length,
    1
  );
  assert.equal(
    filterFollowUpRecords(records, { statusFilter: 'Rescheduled' }).length,
    1
  );
  assert.equal(
    filterFollowUpRecords(records, { searchTerm: 'surgery package' }).length,
    1
  );

  // Patient history links all follow-up records (pending + completed) to matching patient
  const patHistory = getPatientFollowUpHistory(
    { id: 'pat-101', patientId: 'PID-101', mobile: '+91 9876543210' },
    records
  );
  assert.equal(patHistory.length, 2);
  assert.equal(patHistory[0].id, 'fu-done');
  assert.equal(patHistory[1].notesHistory.length, 2);
});

test('Stage-wise Sales follow-up filtering deduplicates patients, tracks actual stage, counts accurately, and validates next stages', () => {
  const today = '2026-12-10';
  const makeApt = (overrides: Partial<Appointment>): Appointment => ({
    id: overrides.id || 'apt-1',
    hospitalId: overrides.hospitalId || 'hosp-1',
    patientId: overrides.patientId || 'PID-1',
    patientName: overrides.patientName || 'Patient One',
    patientMobile: overrides.patientMobile || '+919000000001',
    age: 35,
    gender: 'Male',
    department: 'General Surgery',
    doctorName: 'Dr. Mehta',
    appointmentDate: '2026-12-10',
    appointmentTime: '10:00 AM',
    bookingSource: 'Google / YouTube / Website',
    status: 'Package Proposal',
    chiefComplaint: 'Hernia',
    remarks: 'Initial remark',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: 'Laparoscopic Hernia Repair',
    surgeonName: '',
    statusHistory: [],
    createdAt: '2026-12-01T10:00:00Z',
    ...overrides,
  });

  const appointments: Appointment[] = [
    // Patient 1: older stale Package Proposal + newer Surgery Recommended -> ONLY appears in Surgery Recommended Follow-up!
    makeApt({
      id: 'apt-p1-old',
      patientId: 'PID-1',
      patientName: 'Aarav Sharma',
      patientMobile: '+919000000001',
      appointmentDate: '2026-12-01',
      status: 'Package Proposal',
      nextFollowUpDate: '2026-12-08',
    }),
    makeApt({
      id: 'apt-p1-new',
      patientId: 'PID-1',
      patientName: 'Aarav Sharma',
      patientMobile: '+919000000001',
      appointmentDate: '2026-12-09',
      status: 'Surgery Recommended',
      nextFollowUpDate: '2026-12-10',
      lastFollowUpDate: '2026-12-07',
      followUpNotes: 'Confirmed doctor consultation',
    }),
    // Patient 2: active Package Proposal (overdue)
    makeApt({
      id: 'apt-p2',
      patientId: 'PID-2',
      patientName: 'Priya Nair',
      patientMobile: '+919000000002',
      status: 'Package Proposal',
      nextFollowUpDate: '2026-12-08',
      lastFollowUpDate: '2026-12-05',
      followUpNotes: 'Sent package quote',
    }),
    // Patient 3: active Package Proposal without date set yet (still pending in stage)
    makeApt({
      id: 'apt-p3',
      patientId: 'PID-3',
      patientName: 'Vikram Joshi',
      patientMobile: '+919000000003',
      status: 'Package Proposal',
    }),
    // Patient 4: active Follow Up (upcoming)
    makeApt({
      id: 'apt-p4',
      patientId: 'PID-4',
      patientName: 'Neha Patel',
      patientMobile: '+919000000004',
      status: 'Follow Up',
      nextFollowUpDate: '2026-12-14',
      lastFollowUpDate: '2026-12-10',
      followUpNotes: 'Will decide next week',
    }),
    // Patient 5: completed follow-up -> must NOT appear
    makeApt({
      id: 'apt-p5',
      patientId: 'PID-5',
      patientName: 'Completed Lead',
      patientMobile: '+919000000005',
      status: 'Package Proposal',
      followUpStatus: 'completed',
    }),
    // Patient 6: moved to Surgery Scheduled -> must NOT appear in any follow-up stage
    makeApt({
      id: 'apt-p6',
      patientId: 'PID-6',
      patientName: 'Scheduled Lead',
      patientMobile: '+919000000006',
      status: 'Surgery Scheduled',
    }),
  ];

  const counts = getSalesStageFollowUpCounts(appointments, []);
  assert.deepEqual(counts, {
    'package-followup': 2,
    'surgery-recommended-followup': 1,
    followup: 1,
    total: 4,
  });

  const pkgList = getSalesStageFollowUpAppointments(appointments, [], 'package-followup', today);
  assert.deepEqual(
    pkgList.map((a) => a.patientName),
    ['Priya Nair', 'Vikram Joshi']
  );

  const recList = getSalesStageFollowUpAppointments(
    appointments,
    [],
    'surgery-recommended-followup',
    today
  );
  assert.deepEqual(
    recList.map((a) => a.id),
    ['apt-p1-new']
  );

  const fuList = getSalesStageFollowUpAppointments(appointments, [], 'followup', today);
  assert.deepEqual(
    fuList.map((a) => a.patientName),
    ['Neha Patel']
  );

  // Timing indicators
  assert.equal(getSalesStageFollowUpTiming(pkgList[0], today), 'overdue');
  assert.equal(getSalesStageFollowUpTiming(pkgList[1], today), 'unscheduled');
  assert.equal(getSalesStageFollowUpTiming(recList[0], today), 'today');
  assert.equal(getSalesStageFollowUpTiming(fuList[0], today), 'upcoming');

  // Auto-calculated days since last follow-up
  assert.equal(calculateDaysSinceFollowUp('2026-12-07', today), 3);
  assert.equal(calculateDaysSinceFollowUp('2026-12-10', today), 0);
  assert.equal(calculateDaysSinceFollowUp('', today), null);
  assert.equal(formatDaysSinceFollowUpLabel(3), '3 days ago');
  assert.equal(formatDaysSinceFollowUpLabel(1), '1 day ago');
  assert.equal(formatDaysSinceFollowUpLabel(0), '0 days (Today)');
  assert.equal(formatDaysSinceFollowUpLabel(null), 'No follow-up recorded');

  const lastInfo = getLastFollowUpInfo(recList[0], null, today);
  assert.equal(lastInfo.date, '2026-12-07');
  assert.equal(lastInfo.note, 'Confirmed doctor consultation');
  assert.equal(lastInfo.daysSince, 3);

  // Unified search & timing filtering
  assert.equal(
    filterSalesStageFollowUpAppointments(pkgList, {
      todayDate: today,
      timingFilter: 'overdue',
    }).length,
    1
  );
  assert.equal(
    filterSalesStageFollowUpAppointments(pkgList, {
      todayDate: today,
      searchTerm: 'package quote',
    }).length,
    1
  );

  // Linked FollowUpRecord marked Follow-up Done removes appointment from pending bucket
  assert.equal(
    getSalesStageFollowUpBucket(
      appointments[2],
      new Map([
        [
          'apt-p2',
          {
            id: 'fu-2',
            patientId: 'PID-2',
            patientName: 'Priya Nair',
            patientMobile: '+919000000002',
            hospitalId: 'hosp-1',
            appointmentId: 'apt-p2',
            followUpType: 'Package Follow-up',
            scheduledDate: '2026-12-08',
            status: 'Follow-up Done',
            latestNote: 'Done',
            notesHistory: [],
            assignedStaffName: 'Sales Rep',
            createdAt: '',
            createdBy: '',
            updatedAt: '',
            updatedBy: '',
          },
        ],
      ])
    ),
    null
  );

  // Valid next-stage status options exclude current stage and Arrived
  const nextFromPkg = getValidNextStageStatuses('Package Proposal', 'sales');
  assert.equal(nextFromPkg.includes('Package Proposal'), false);
  assert.equal(nextFromPkg.includes('Arrived'), false);
  assert.equal(nextFromPkg.includes('Surgery Recommended'), true);
  assert.equal(nextFromPkg.includes('Surgery Scheduled'), true);
  assert.equal(nextFromPkg.includes('Surgery Completed'), true);
});

test('Centralized patient notes helpers support cross-dashboard target resolution, matching, role labels, and newest-first history', () => {
  assert.equal(formatPatientNoteRoleLabel('admin'), 'Master Admin');
  assert.equal(formatPatientNoteRoleLabel('sales'), 'Sales');
  assert.equal(formatPatientNoteRoleLabel('front_desk'), 'Front Desk');
  assert.equal(formatPatientNoteRoleLabel('hospital_admin'), 'Hospital Admin');

  const samplePat: Patient = {
    id: 'pat-rec-901',
    patientId: 'PID-109',
    caseNumber: 'CASE-2026-109',
    name: 'Kiran Verma',
    mobile: '+91 98765 43210',
    age: 34,
    gender: 'Male',
    address: 'Indiranagar',
    bloodGroup: 'O+',
    medicalHistory: 'Knee pain',
    hospitalId: 'hosp-1',
    createdAt: '2026-12-01T09:00:00.000Z',
  };

  const sampleApt: Appointment = {
    id: 'apt-901',
    patientId: 'PID-109',
    patientName: 'Kiran Verma',
    patientMobile: '9876543210',
    age: 34,
    gender: 'Male',
    hospitalId: 'hosp-1',
    department: 'Orthopedics',
    doctorName: 'Dr. Mehta',
    appointmentDate: '2026-12-10',
    appointmentTime: '10:30 AM',
    bookingSource: 'Website',
    chiefComplaint: 'Knee pain',
    remarks: '',
    followUpDate: '2026-12-12',
    surgeryDate: '',
    surgeryName: 'ACL Reconstruction',
    surgeonName: '',
    status: 'Package Proposal',
    statusHistory: [],
    createdAt: '2026-12-05T10:00:00.000Z',
  };

  const targetFromApt = resolvePatientNoteTarget({
    appointment: sampleApt,
    patients: [samplePat],
    appointments: [sampleApt],
  });
  assert.equal(targetFromApt.patientId, 'CASE-2026-109');
  assert.equal(targetFromApt.caseNumber, 'CASE-2026-109');
  assert.equal(targetFromApt.patientRecordId, 'pat-rec-901');
  assert.equal(targetFromApt.patientName, 'Kiran Verma');
  assert.equal(targetFromApt.hospitalId, 'hosp-1');

  const notes: PatientNote[] = [
    {
      id: 'n-old',
      patientId: 'PID-109',
      caseNumber: '',
      patientRecordId: '',
      patientName: 'Kiran Verma',
      patientMobile: '9876543210',
      hospitalId: 'hosp-1',
      note: 'Initial screening scheduled.',
      createdAt: '2026-12-05T09:00:00.000Z',
      createdByUserId: 'u-sales',
      createdByName: 'Rahul (Sales)',
      createdByRole: 'sales',
    },
    {
      id: 'n-new',
      patientId: 'CASE-2026-109',
      caseNumber: 'CASE-2026-109',
      patientRecordId: 'pat-rec-901',
      patientName: 'Kiran Verma',
      patientMobile: '+919876543210',
      hospitalId: 'hosp-1',
      note: 'Follow-up call completed. Patient requested another consultation.',
      createdAt: '2026-12-10T15:15:00.000Z',
      createdByUserId: 'u-fd',
      createdByName: 'Priya (Front Desk)',
      createdByRole: 'front_desk',
    },
    {
      id: 'n-other',
      patientId: 'PID-999',
      caseNumber: 'CASE-999',
      patientRecordId: 'pat-other',
      patientName: 'Unrelated Patient',
      patientMobile: '+919999999999',
      hospitalId: 'hosp-2',
      note: 'Should never mix with Kiran Verma.',
      createdAt: '2026-12-10T16:00:00.000Z',
      createdByUserId: 'u-admin',
      createdByName: 'Admin',
      createdByRole: 'admin',
    },
  ];

  const matching = sortPatientNotesNewestFirst(
    notes.filter((n) => matchesPatientNoteRecord(n, targetFromApt))
  );
  assert.equal(matching.length, 2);
  assert.equal(matching[0].id, 'n-new');
  assert.equal(matching[1].id, 'n-old');
  assert.ok(formatPatientNoteDateTime('2026-12-10T15:15:00.000Z').includes('Dec 2026'));
});

test('Hospital-wise treatment surgery cost validation enforces positive numeric amounts and resolves hospital-specific costs', () => {
  // 1. Validation: rejects empty, zero, negative, non-numeric, and excessive amounts
  assert.equal(validateTreatmentSurgeryCost('').valid, false);
  assert.equal(validateTreatmentSurgeryCost('   ').valid, false);
  assert.equal(validateTreatmentSurgeryCost(null).valid, false);
  assert.equal(validateTreatmentSurgeryCost('0').valid, false);
  assert.equal(validateTreatmentSurgeryCost(0).valid, false);
  assert.equal(validateTreatmentSurgeryCost('-25000').valid, false);
  assert.equal(validateTreatmentSurgeryCost('abc').valid, false);
  assert.equal(validateTreatmentSurgeryCost('45000.123').valid, false);

  // Accepts valid positive numeric amounts (integer, decimals, formatted)
  const validInt = validateTreatmentSurgeryCost('45000');
  assert.equal(validInt.valid, true);
  assert.equal(validInt.amount, 45000);

  const validDecimal = validateTreatmentSurgeryCost('52500.75');
  assert.equal(validDecimal.valid, true);
  assert.equal(validDecimal.amount, 52500.75);

  const validFormatted = validateTreatmentSurgeryCost('₹ 1,25,000');
  assert.equal(validFormatted.valid, true);
  assert.equal(validFormatted.amount, 125000);

  // 2. Different hospitals can set different surgery costs for the exact same treatment
  const allTreatments: HospitalTreatment[] = [
    {
      id: 'trt-a1',
      hospitalId: 'hosp-a',
      name: 'Laparoscopic Hernia',
      department: 'General Surgery',
      surgeryCost: 45000,
      price: 45000,
    },
    {
      id: 'trt-b1',
      hospitalId: 'hosp-b',
      name: 'Laparoscopic Hernia',
      department: 'General Surgery',
      surgeryCost: 62000,
      price: 62000,
    },
    {
      id: 'trt-a2',
      hospitalId: 'hosp-a',
      name: 'Laser Piles',
      department: 'General Surgery',
      price: 38000, // legacy record without explicit surgeryCost
    },
  ];

  const matchA = findHospitalTreatmentBySelection(allTreatments, 'hosp-a', 'Laparoscopic Hernia');
  const matchB = findHospitalTreatmentBySelection(allTreatments, 'hosp-b', 'Laparoscopic Hernia');
  assert.ok(matchA && matchB);
  assert.equal(getTreatmentSurgeryCost(matchA), 45000);
  assert.equal(getTreatmentSurgeryCost(matchB), 62000);

  // Legacy price fallback still resolves cleanly
  const legacyMatch = findHospitalTreatmentBySelection(allTreatments, 'hosp-a', 'Laser Piles');
  assert.equal(getTreatmentSurgeryCost(legacyMatch), 38000);

  // Hospital B cannot retrieve Hospital A's exclusive treatment
  assert.equal(findHospitalTreatmentBySelection(allTreatments, 'hosp-b', 'Laser Piles'), null);

  // Dropdown options include hospital-specific surgery cost
  const optionsA = buildHospitalTreatmentOptions(allTreatments, 'hosp-a');
  const herniaOptA = optionsA.find((o) => o.value === 'Laparoscopic Hernia');
  assert.equal(herniaOptA?.surgeryCost, 45000);
  assert.ok(herniaOptA?.sublabel?.includes('₹45,000'));

  const optionsB = buildHospitalTreatmentOptions(allTreatments, 'hosp-b');
  const herniaOptB = optionsB.find((o) => o.value === 'Laparoscopic Hernia');
  assert.equal(herniaOptB?.surgeryCost, 62000);
  assert.ok(herniaOptB?.sublabel?.includes('₹62,000'));
});

test('Synchronized Sales & Front Desk follow-up resolution routes by live stage, moves on stage change, closes on terminal stages, and preserves hospital scope', () => {
  const today = '2026-07-15';

  const makeApt = (overrides: Partial<Appointment>): Appointment => ({
    id: overrides.id || 'apt-1',
    patientId: overrides.patientId || 'PAT-101',
    patientName: overrides.patientName || 'Patient One',
    patientMobile: overrides.patientMobile || '9999900001',
    age: 42,
    gender: 'Male',
    hospitalId: overrides.hospitalId || 'hosp-1',
    doctorName: 'Dr. Rao',
    department: 'Orthopedics',
    chiefComplaint: 'Knee Pain',
    appointmentDate: overrides.appointmentDate || '2026-07-14',
    appointmentTime: '10:00',
    status: overrides.status || 'Package Proposal',
    bookingSource: 'Direct',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [],
    createdAt: '2026-07-14T08:00:00.000Z',
    ...overrides,
  });

  const makeFu = (overrides: Partial<FollowUpRecord>): FollowUpRecord => ({
    id: overrides.id || 'fup-1',
    appointmentId: overrides.appointmentId,
    patientId: overrides.patientId || 'PAT-101',
    patientName: overrides.patientName || 'Patient One',
    patientMobile: overrides.patientMobile || '9999900001',
    hospitalId: overrides.hospitalId || 'hosp-1',
    followUpType: overrides.followUpType || 'Package Follow-up',
    scheduledDate: overrides.scheduledDate || today,
    status: overrides.status || 'Pending',
    latestNote: overrides.latestNote || 'Initial follow-up note',
    notesHistory: overrides.notesHistory || [],
    assignedStaffName: overrides.assignedStaffName || 'Staff',
    createdAt: '2026-07-14T09:00:00.000Z',
    createdBy: overrides.createdBy || 'Staff',
    updatedAt: '2026-07-14T09:00:00.000Z',
    updatedBy: overrides.updatedBy || 'Staff',
    ...overrides,
  });

  // 1. Initial stage distribution:
  // - apt-pkg: Package Proposal (no explicit follow-up record yet -> synthesized automatically)
  // - apt-surg: Surgery Recommended (has stale 'Package Follow-up' record -> auto-reconciled to 'Surgery Recommended Follow-up')
  // - apt-fu: Follow Up (has 'General Follow-up' record scheduled today in hosp-2)
  // - apt-done: Surgery Scheduled (still has stale Pending follow-up record -> auto-closed to 'Follow-up Done')
  const appointments: Appointment[] = [
    makeApt({
      id: 'apt-pkg',
      patientId: 'PAT-201',
      patientName: 'Aarav Package',
      patientMobile: '9999900201',
      hospitalId: 'hosp-1',
      status: 'Package Proposal',
      appointmentDate: '2026-07-15',
    }),
    makeApt({
      id: 'apt-surg',
      patientId: 'PAT-202',
      patientName: 'Meera Surgery',
      patientMobile: '9999900202',
      hospitalId: 'hosp-1',
      status: 'Surgery Recommended',
      appointmentDate: '2026-07-12',
    }),
    makeApt({
      id: 'apt-fu',
      patientId: 'PAT-203',
      patientName: 'Kabir Followup',
      patientMobile: '9999900203',
      hospitalId: 'hosp-2',
      status: 'Follow Up',
      appointmentDate: '2026-07-15',
    }),
    makeApt({
      id: 'apt-done',
      patientId: 'PAT-204',
      patientName: 'Sanya Scheduled',
      patientMobile: '9999900204',
      hospitalId: 'hosp-1',
      status: 'Surgery Scheduled',
      appointmentDate: '2026-07-16',
    }),
  ];

  const followUps: FollowUpRecord[] = [
    makeFu({
      id: 'fup-surg-stale',
      appointmentId: 'apt-surg',
      patientId: 'PAT-202',
      patientName: 'Meera Surgery',
      patientMobile: '9999900202',
      hospitalId: 'hosp-1',
      followUpType: 'Package Follow-up', // outdated type from previous stage
      scheduledDate: '2026-07-14', // overdue
      status: 'Pending',
    }),
    makeFu({
      id: 'fup-general',
      appointmentId: 'apt-fu',
      patientId: 'PAT-203',
      patientName: 'Kabir Followup',
      patientMobile: '9999900203',
      hospitalId: 'hosp-2',
      followUpType: 'General Follow-up',
      scheduledDate: today,
      status: 'Pending',
    }),
    makeFu({
      id: 'fup-stale-closed',
      appointmentId: 'apt-done',
      patientId: 'PAT-204',
      patientName: 'Sanya Scheduled',
      patientMobile: '9999900204',
      hospitalId: 'hosp-1',
      followUpType: 'Surgery Recommended Follow-up',
      scheduledDate: today,
      status: 'Pending',
    }),
  ];

  // Package Follow-up tab contains ONLY Aarav Package (NOT Meera Surgery whose stage moved, NOT Sanya)
  const pkgRecords = resolveSynchronizedFollowUpRecords(followUps, appointments, {
    stageTab: 'package-followup',
    todayDate: today,
  });
  assert.deepEqual(
    pkgRecords.map((r) => r.patientName),
    ['Aarav Package']
  );
  assert.equal(pkgRecords[0].followUpType, 'Package Follow-up');

  // Surgery Recommended Follow-up tab contains Meera Surgery (auto-reconciled) and archived Sanya (status='Follow-up Done')
  const surgRecords = resolveSynchronizedFollowUpRecords(followUps, appointments, {
    stageTab: 'surgery-recommended-followup',
    todayDate: today,
  });
  const activeSurg = surgRecords.filter((r) => r.status !== 'Follow-up Done');
  assert.deepEqual(
    activeSurg.map((r) => r.patientName),
    ['Meera Surgery']
  );
  assert.equal(activeSurg[0].followUpType, 'Surgery Recommended Follow-up');
  const closedDone = surgRecords.find((r) => r.appointmentId === 'apt-done');
  assert.equal(closedDone?.status, 'Follow-up Done');

  // Follow-up tab contains ONLY Kabir Followup
  const fuRecords = resolveSynchronizedFollowUpRecords(followUps, appointments, {
    stageTab: 'followup',
    todayDate: today,
  });
  assert.deepEqual(
    fuRecords.map((r) => r.patientName),
    ['Kabir Followup']
  );

  // Sidebar actionable counts match exactly: 1 package, 1 surgery recommended, 1 follow-up = 3 total
  const counts = getSynchronizedStageFollowUpCounts(followUps, appointments, today);
  assert.deepEqual(counts, {
    'package-followup': 1,
    'surgery-recommended-followup': 1,
    followup: 1,
    total: 3,
  });

  // 2. Stage transition: Aarav moves from Package Proposal -> Follow Up
  const transitionedAppointments = appointments.map((a) =>
    a.id === 'apt-pkg' ? { ...a, status: 'Follow Up' as const } : a
  );
  const countsAfterMove = getSynchronizedStageFollowUpCounts(
    followUps,
    transitionedAppointments,
    today
  );
  assert.deepEqual(countsAfterMove, {
    'package-followup': 0,
    'surgery-recommended-followup': 1,
    followup: 2,
    total: 3,
  });

  // 3. Hospital-scoped Front Desk view (hosp-1 only) sees Aarav + Meera active, excludes hosp-2 Kabir
  const hosp1All = resolveSynchronizedFollowUpRecords(followUps, appointments, {
    scopedHospitalId: 'hosp-1',
    todayDate: today,
  });
  const hosp1ActiveNames = hosp1All
    .filter((r) => r.status !== 'Follow-up Done')
    .map((r) => r.patientName)
    .sort();
  assert.deepEqual(hosp1ActiveNames, ['Aarav Package', 'Meera Surgery']);
});

test('formatPatientNoteDateTime formats database UTC timestamps strictly in IST (Asia/Kolkata) as DD MMM YYYY · HH:MM AM/PM IST', () => {
  // 15:15 UTC = 20:45 IST (08:45 PM) same day
  assert.equal(
    formatPatientNoteDateTime('2026-12-10T15:15:00.000Z'),
    '10 Dec 2026 · 08:45 PM IST'
  );
  // 19:00 UTC = 00:30 IST next day (rollover across midnight in Asia/Kolkata)
  assert.equal(
    formatPatientNoteDateTime('2026-12-10T19:00:00.000Z'),
    '11 Dec 2026 · 12:30 AM IST'
  );
  // 04:05 UTC = 09:35 AM IST
  assert.equal(
    formatPatientNoteDateTime('2026-07-05T04:05:00.000Z'),
    '05 Jul 2026 · 09:35 AM IST'
  );
  assert.equal(formatPatientNoteDateTime(''), '—');
  assert.equal(formatPatientNoteDateTime(undefined), '—');
});

test('Follow-up status updates immediately remove patients from previous section, deduplicate duplicate appointment rows, and honor completed/cancelled states', () => {
  const today = '2026-08-10';
  const baseApt: Appointment = {
    id: 'apt-move-1',
    patientId: 'PAT-900',
    patientName: 'Rohan Kulkarni',
    patientMobile: '9876500900',
    age: 38,
    gender: 'Male',
    hospitalId: 'hosp-1',
    doctorName: 'Dr. Mehta',
    department: 'General Surgery',
    chiefComplaint: 'Hernia',
    appointmentDate: today,
    appointmentTime: '11:00',
    status: 'Package Proposal',
    bookingSource: 'Sales',
    remarks: '',
    followUpDate: today,
    surgeryDate: '',
    surgeryName: 'Laparoscopic Hernia',
    surgeonName: '',
    statusHistory: [],
    createdAt: '2026-08-10T05:00:00.000Z',
  };

  // Duplicate stale + newer follow-up rows pointing to the exact same appointmentId
  const duplicateFollowUps: FollowUpRecord[] = [
    {
      id: 'fup-old-stale',
      appointmentId: 'apt-move-1',
      patientId: 'PAT-900',
      patientName: 'Rohan Kulkarni',
      patientMobile: '9876500900',
      hospitalId: 'hosp-1',
      followUpType: 'Package Follow-up',
      scheduledDate: today,
      status: 'Pending',
      latestNote: 'Old stale row',
      notesHistory: [],
      assignedStaffName: 'Sales Rep',
      createdAt: '2026-08-10T05:00:00.000Z',
      createdBy: 'Sales Rep',
      updatedAt: '2026-08-10T05:30:00.000Z',
      updatedBy: 'Sales Rep',
    },
    {
      id: 'fup-new-active',
      appointmentId: 'apt-move-1',
      patientId: 'PAT-900',
      patientName: 'Rohan Kulkarni',
      patientMobile: '9876500900',
      hospitalId: 'hosp-1',
      followUpType: 'Surgery Recommended Follow-up',
      scheduledDate: today,
      status: 'Pending',
      latestNote: 'Moved to Surgery Recommended',
      notesHistory: [],
      assignedStaffName: 'Front Desk',
      createdAt: '2026-08-10T06:00:00.000Z',
      createdBy: 'Front Desk',
      updatedAt: '2026-08-10T06:15:00.000Z',
      updatedBy: 'Front Desk',
    },
  ];

  // Scenario 1: Patient moves Package Follow-up -> Surgery Recommended Follow-up
  const movedToSurgeryRec: Appointment[] = [{ ...baseApt, status: 'Surgery Recommended' }];
  const pkgAfterMove = resolveSynchronizedFollowUpRecords(duplicateFollowUps, movedToSurgeryRec, {
    stageTab: 'package-followup',
    todayDate: today,
  });
  const surgRecAfterMove = resolveSynchronizedFollowUpRecords(duplicateFollowUps, movedToSurgeryRec, {
    stageTab: 'surgery-recommended-followup',
    todayDate: today,
  });
  // Disappeared completely from Package Follow-up, appears ONCE (deduplicated) in Surgery Recommended Follow-up
  assert.equal(pkgAfterMove.filter((r) => r.status !== 'Follow-up Done').length, 0);
  assert.equal(surgRecAfterMove.filter((r) => r.status !== 'Follow-up Done').length, 1);
  assert.equal(surgRecAfterMove[0].id, 'fup-new-active');

  // Scenario 2: Patient moves Surgery Recommended Follow-up -> Surgery Cancelled (or Follow-up Done)
  const cancelledApt: Appointment[] = [{ ...baseApt, status: 'Surgery Cancelled' }];
  const surgRecAfterCancel = resolveSynchronizedFollowUpRecords(duplicateFollowUps, cancelledApt, {
    stageTab: 'surgery-recommended-followup',
    todayDate: today,
  });
  assert.equal(surgRecAfterCancel.filter((r) => r.status !== 'Follow-up Done').length, 0);

  // Scenario 3: Appointment marked followUpStatus = 'completed' immediately removes from active lists
  const completedFollowUpApt: Appointment[] = [
    { ...baseApt, status: 'Surgery Recommended', followUpStatus: 'completed' },
  ];
  const surgRecAfterComplete = resolveSynchronizedFollowUpRecords(
    duplicateFollowUps,
    completedFollowUpApt,
    { stageTab: 'surgery-recommended-followup', todayDate: today }
  );
  assert.equal(surgRecAfterComplete.filter((r) => r.status !== 'Follow-up Done').length, 0);
});

test('Multi-note Sales & Front Desk history preserves appointmentId, keeps every note append-only, and orders newest-first with role labels', () => {
  const apt: Appointment = {
    id: 'apt-shared-55',
    patientId: 'PAT-550',
    patientName: 'Priya Nair',
    patientMobile: '9820011223',
    age: 34,
    gender: 'Female',
    hospitalId: 'hosp-1',
    doctorName: 'Dr. Shah',
    department: 'Gynecology',
    chiefComplaint: 'Consult',
    appointmentDate: '2026-08-10',
    appointmentTime: '12:00',
    status: 'Package Proposal',
    bookingSource: 'Sales',
    remarks: '',
    followUpDate: '2026-08-10',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [],
    createdAt: '2026-08-10T04:00:00.000Z',
  };

  const target = resolvePatientNoteTarget({ appointment: apt });
  assert.ok(target);
  assert.equal(target.appointmentId, 'apt-shared-55');
  assert.equal(target.patientId, 'PAT-550');

  const sharedNotes: PatientNote[] = [
    {
      id: 'note-sales-1',
      patientId: 'PAT-550',
      appointmentId: 'apt-shared-55',
      patientName: 'Priya Nair',
      patientMobile: '9820011223',
      hospitalId: 'hosp-1',
      note: 'Sales call #1: shared package details.',
      createdAt: '2026-08-10T05:00:00.000Z',
      createdByUserId: 'u-sales',
      createdByName: 'Rahul Sales',
      createdByRole: 'sales',
    },
    {
      id: 'note-fd-1',
      patientId: 'PAT-550',
      appointmentId: 'apt-shared-55',
      patientName: 'Priya Nair',
      patientMobile: '9820011223',
      hospitalId: 'hosp-1',
      note: 'Front Desk #1: patient confirmed callback at 5 PM.',
      createdAt: '2026-08-10T07:30:00.000Z',
      createdByUserId: 'u-fd',
      createdByName: 'Ananya Desk',
      createdByRole: 'front_desk',
    },
    {
      id: 'note-sales-2',
      patientId: 'PAT-550',
      appointmentId: 'apt-shared-55',
      patientName: 'Priya Nair',
      patientMobile: '9820011223',
      hospitalId: 'hosp-1',
      note: 'Sales call #2: patient agreed to proceed with surgery.',
      createdAt: '2026-08-10T09:15:00.000Z',
      createdByUserId: 'u-sales',
      createdByName: 'Rahul Sales',
      createdByRole: 'sales',
    },
  ];

  const ordered = sortPatientNotesNewestFirst(
    sharedNotes.filter((n) => matchesPatientNoteRecord(n, target))
  );
  assert.deepEqual(
    ordered.map((n) => n.id),
    ['note-sales-2', 'note-fd-1', 'note-sales-1']
  );
  assert.equal(formatPatientNoteRoleLabel(ordered[0].createdByRole), 'Sales');
  assert.equal(formatPatientNoteRoleLabel(ordered[1].createdByRole), 'Front Desk');
  assert.equal(formatPatientNoteDateTime(ordered[0].createdAt), '10 Aug 2026 · 02:45 PM IST');
});

test('validates treatment minimum and maximum surgery cost ranges and builds options without descriptions', () => {
  const invalidMissing = validateTreatmentPriceRange('', '45000');
  assert.equal(invalidMissing.valid, false);
  assert.match(invalidMissing.error || '', /Minimum Surgery Cost/i);

  const invalidZero = validateTreatmentPriceRange('0', '45000');
  assert.equal(invalidZero.valid, false);
  assert.match(invalidZero.error || '', /Minimum Surgery Cost/i);

  const invalidInverted = validateTreatmentPriceRange('55000', '45000');
  assert.equal(invalidInverted.valid, false);
  assert.match(invalidInverted.error || '', /cannot be greater than maximum/i);

  const equalRange = validateTreatmentPriceRange('₹30,000', '30000');
  assert.deepEqual(equalRange, { valid: true, minPrice: 30000, maxPrice: 30000 });

  const validRange = validateTreatmentPriceRange('₹25,000', '₹45,000');
  assert.deepEqual(validRange, { valid: true, minPrice: 25000, maxPrice: 45000 });

  const treatments: HospitalTreatment[] = [
    {
      id: 'trt-hernia',
      hospitalId: 'hosp-1',
      name: 'Hernia Surgery',
      department: 'General Surgery',
      minPrice: 25000,
      maxPrice: 45000,
      surgeryCost: 25000,
      price: 25000,
      description: 'Legacy description should stay hidden',
    },
    {
      id: 'trt-gallstone',
      hospitalId: 'hosp-1',
      name: 'Gallstone Surgery',
      department: 'General Surgery',
      minPrice: 30000,
      maxPrice: 30000,
      surgeryCost: 30000,
      price: 30000,
    },
  ];

  const options = buildHospitalTreatmentOptions(treatments, 'hosp-1');
  assert.equal(options.length, 2);
  assert.equal(options[0].sublabel, 'Surgery Cost: ₹25,000 – ₹45,000 · General Surgery');
  assert.doesNotMatch(options[0].sublabel || '', /Legacy description/i);
  assert.equal(options[1].sublabel, 'Surgery Cost: ₹30,000 – ₹30,000 · General Surgery');
  assert.equal(formatTreatmentPriceRange(getTreatmentPriceRange(treatments[0])), '₹25,000 – ₹45,000');
});

test('normalizes, validates, and dynamically resolves managed departments', () => {
  assert.equal(normalizeDepartmentName('   General   Surgery  '), 'General Surgery');

  const existing = [
    { id: 'dep-1', name: 'Gastroenterology' },
    { id: 'dep-2', name: 'General Surgery' },
  ];

  // Rejects empty, too-short, too-long, and case-insensitive duplicates
  assert.equal(validateDepartmentName('   ', existing).valid, false);
  assert.equal(validateDepartmentName('A', existing).valid, false);
  assert.equal(validateDepartmentName('X'.repeat(81), existing).valid, false);

  const dupErr = validateDepartmentName('  general   surgery ', existing);
  assert.equal(dupErr.valid, false);
  assert.match(dupErr.error || '', /already exists/i);

  // Allows keeping or updating casing on the same department id during edit
  const selfEdit = validateDepartmentName('General Surgery', existing, 'dep-2');
  assert.deepEqual(selfEdit, { valid: true, normalized: 'General Surgery' });

  // Accepts a new unique department
  const newDept = validateDepartmentName('  Vascular   Surgery ', existing);
  assert.deepEqual(newDept, { valid: true, normalized: 'Vascular Surgery' });

  // Default fallback provides all 12 core clinical departments
  const defaultOpts = resolveDepartmentOptions(undefined);
  assert.equal(defaultOpts.length, 12);
  assert.deepEqual(defaultOpts, [...DEPARTMENTS]);

  // Dynamic add / rename / delete propagation with deduplication
  const added = resolveDepartmentOptions([
    ...existing,
    { id: 'dep-3', name: '  Vascular   Surgery ' },
    { id: 'dep-4', name: 'vascular surgery' },
  ]);
  assert.deepEqual(added, ['Gastroenterology', 'General Surgery', 'Vascular Surgery']);

  // Deleting all departments returns [] cleanly instead of resurrecting static defaults
  assert.deepEqual(resolveDepartmentOptions([]), []);

  // Hospital validation requires zero email field
  assert.deepEqual(
    validateHospitalForm({
      name: 'Apollo Care',
      code: 'APC',
      address: 'MG Road',
      phone: '+91 9876543210',
      contactPerson: 'Dr. Mehta',
      status: 'active',
    }),
    {}
  );
});

test('validateBookingForm edit mode preserves untouched historical schedules/complaints while enforcing validation on changed fields', () => {
  const historicalDoctor: Doctor = {
    id: 'doc-edit-1',
    hospitalId: 'hosp-1',
    name: 'Dr. Historical Schedule',
    department: 'General Surgery',
    specialization: 'General Surgery',
    phone: '9999900011',
    availabilityStatus: 'Available',
    availability: [
      { id: 'slot-mon', day: 'Mon', startTime: '09:00 AM', endTime: '12:00 PM' },
    ],
  };

  const treatments: HospitalTreatment[] = [
    {
      id: 'trt-h1',
      hospitalId: 'hosp-1',
      name: 'Hernia Surgery',
      department: 'General Surgery',
      price: 35000,
    },
    {
      id: 'trt-h2',
      hospitalId: 'hosp-2',
      name: 'Gallstone Surgery',
      department: 'General Surgery',
      price: 45000,
    },
  ];

  // Existing appointment was booked on a Sunday at 04:00 PM with a legacy complaint label
  const existingApt: Appointment = {
    id: 'apt-edit-1',
    hospitalId: 'hosp-1',
    patientId: 'PID-7001',
    patientName: 'Old Patient Name',
    patientMobile: '+91 9876543210',
    age: 42,
    gender: 'Male',
    department: 'General Surgery',
    doctorName: 'Dr. Historical Schedule',
    appointmentDate: '2026-12-06', // Sunday (outside Mon-only current schedule)
    appointmentTime: '04:00 PM',
    bookingSource: 'Walk-in',
    sourceDetails: '',
    status: 'Scheduled',
    chiefComplaint: 'Legacy Hernia Review',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [],
    createdAt: '2026-12-01T09:00:00Z',
  };

  // Editing only name/mobile/lead source preserves historical schedule & complaint without false rejection
  const nonScheduleEditErrors = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientName: 'Updated Patient Name',
      patientMobile: '+91 9876543299',
      chiefComplaint: 'Legacy Hernia Review',
      appointmentDate: '2026-12-06',
      doctorName: 'Dr. Historical Schedule',
      appointmentTime: '04:00 PM',
      bookingSource: 'Google Ads',
      sourceDetails: '',
    },
    'admin',
    [existingApt],
    undefined,
    [historicalDoctor],
    treatments,
    { isEditMode: true, originalAppointment: existingApt }
  );
  assert.deepEqual(nonScheduleEditErrors, {});

  // Changing Lead Source to Others requires Source Name / Details
  const missingSourceDetailsErrors = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientName: 'Updated Patient Name',
      patientMobile: '+91 9876543299',
      chiefComplaint: 'Legacy Hernia Review',
      appointmentDate: '2026-12-06',
      doctorName: 'Dr. Historical Schedule',
      appointmentTime: '04:00 PM',
      bookingSource: 'Others',
      sourceDetails: '',
    },
    'admin',
    [existingApt],
    undefined,
    [historicalDoctor],
    treatments,
    { isEditMode: true, originalAppointment: existingApt }
  );
  assert.ok(missingSourceDetailsErrors.sourceDetails);

  // Changing date/time validates doctor's live schedule
  const changedScheduleErrors = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientName: 'Updated Patient Name',
      patientMobile: '+91 9876543299',
      chiefComplaint: 'Hernia Surgery',
      appointmentDate: '2026-12-07', // Monday
      doctorName: 'Dr. Historical Schedule',
      appointmentTime: '04:00 PM', // Outside 09:00 AM - 12:00 PM
      bookingSource: 'Walk-in',
      sourceDetails: '',
    },
    'admin',
    [existingApt],
    undefined,
    [historicalDoctor],
    treatments,
    { isEditMode: true, originalAppointment: existingApt }
  );
  assert.ok(changedScheduleErrors.appointmentTime);
});

test('No Show status integrates cleanly across status lists, filters, revenue, follow-up exclusion, and reports', () => {
  assert.ok(STATUS_LIST.includes('No Show'));
  assert.ok(FRONT_DESK_STAGE_STATUS_OPTIONS.includes('No Show'));
  assert.equal(isArrivedOrPostArrivalStatus('No Show'), false);

  const noShowApt: Appointment = {
    id: 'apt-noshow-1',
    hospitalId: 'hosp-1',
    patientId: 'PID-8001',
    patientName: 'Missed Patient',
    patientMobile: '9988776655',
    age: 34,
    gender: 'Female',
    department: 'General Surgery',
    doctorName: 'Dr. One',
    appointmentDate: '2026-12-10',
    appointmentTime: '11:00 AM',
    bookingSource: 'Google',
    status: 'No Show',
    chiefComplaint: 'Hernia Surgery',
    remarks: 'Patient did not turn up',
    followUpDate: '2026-12-10',
    nextFollowUpDate: '2026-12-10',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    statusHistory: [],
    createdAt: '2026-12-09T10:00:00Z',
  };

  assert.equal(getActualAppointmentStatus(noShowApt), 'No Show');
  assert.equal(getAppointmentRevenue(noShowApt), 0);
  assert.equal(isStrictScheduledAppointment(noShowApt), false);
  assert.equal(hasAppointmentReachedArrived(noShowApt), false);
  assert.equal(isNonFollowUpStageStatus('No Show'), true);
  assert.equal(getEffectiveSalesFollowUpDate(noShowApt), '');
  assert.equal(getFollowUpDueState(noShowApt), 'none');

  // Remarks are optional when updating to No Show
  assert.deepEqual(
    validateStatusUpdateForm({
      status: 'No Show',
      remarks: '',
      followUpDate: '',
      surgeryDate: '',
      surgeryName: '',
    }),
    {}
  );

  // Next stage dropdowns include No Show for active follow-up stages & Scheduled
  assert.ok(getValidNextStageStatuses('Scheduled', 'hospital_admin').includes('No Show'));
  assert.ok(getValidNextStageStatuses('Package Proposal', 'sales').includes('No Show'));
  assert.ok(getValidNextStageStatuses('Follow Up', 'sales').includes('No Show'));

  // Filtering by No Show returns No Show without mixing Cancelled or Arrived
  const cancelledApt: Appointment = { ...noShowApt, id: 'apt-cancel-1', patientId: 'PID-8002', patientMobile: '9988776656', status: 'Surgery Cancelled' };
  const arrivedApt: Appointment = { ...noShowApt, id: 'apt-arr-1', patientId: 'PID-8003', patientMobile: '9988776657', status: 'Arrived', registrationCompleted: true };

  const filteredSingle = filterAppointments([noShowApt, cancelledApt, arrivedApt], {
    searchTerm: '',
    statusFilter: 'No Show',
    dateFilter: '',
    hospitalFilter: 'All',
  });
  assert.deepEqual(filteredSingle.map((a) => a.id), ['apt-noshow-1']);

  const filteredMulti = filterAppointments([noShowApt, cancelledApt, arrivedApt], {
    searchTerm: '',
    statusFilter: 'All',
    statusFilters: ['No Show'],
    dateFilter: '',
    hospitalFilter: 'All',
  });
  assert.deepEqual(filteredMulti.map((a) => a.id), ['apt-noshow-1']);

  const workflow = computeClinicalWorkflowReport([noShowApt, cancelledApt, arrivedApt]);
  const noShowStage = workflow.stages.find((s) => s.status === 'No Show');
  assert.ok(noShowStage);
  assert.equal(noShowStage.count, 1);
  assert.equal(noShowStage.revenue, 0);
});

test('Global Patient Directory History: IST date/time formatting, note type encoding/parsing, Status History timeline, and Complete Notes History', () => {
  // 1. IST Date & Time formatting (2026-12-10T06:30:00.000Z === 10 Dec 2026, 12:00 PM IST)
  const ist = formatIstDateAndTimeParts('2026-12-10T06:30:00.000Z');
  assert.equal(ist.date, '10 Dec 2026');
  assert.equal(ist.time, '12:00 PM IST');

  // 2. Note type encoding & parsing preserves role defaults & explicit clinical/surgery types
  assert.equal(encodeNoteWithType('Called patient', 'Sales Note', 'sales'), 'Called patient');
  const encodedClinical = encodeNoteWithType('BP normal, fit for surgery', 'Clinical Note', 'sales');
  assert.equal(encodedClinical, '[Clinical Note] BP normal, fit for surgery');
  const parsedClinical = parsePatientNoteTypeAndContent(encodedClinical, 'sales');
  assert.equal(parsedClinical.noteType, 'Clinical Note');
  assert.equal(parsedClinical.content, 'BP normal, fit for surgery');

  // 3. Unified Status History across initial visit + revisit, newest first, with Previous Status & Role
  const visit1: Appointment = {
    id: 'apt-hist-1',
    hospitalId: 'hosp-1',
    patientId: 'PID-7777',
    patientName: 'Rohan Sharma',
    patientMobile: '+91 9876543210',
    age: 38,
    gender: 'Male',
    department: 'General Surgery',
    doctorName: 'Dr. Mehta',
    appointmentDate: '2026-12-08',
    appointmentTime: '10:00 AM',
    bookingSource: 'Facebook',
    status: 'Package Proposal',
    chiefComplaint: 'Hernia',
    remarks: 'Ultrasound confirmed inguinal hernia.',
    packageAmount: 45000,
    packageRemarks: 'Shared laparoscopic package quote',
    packageUpdatedAt: '2026-12-08T11:30:00.000Z',
    followUpDate: '2026-12-10',
    surgeryDate: '',
    surgeryName: 'Laparoscopic Hernia Repair',
    surgeonName: 'Dr. Mehta',
    bookedBy: 'Asha Sales',
    bookedByRole: 'sales',
    statusHistory: [
      {
        status: 'Scheduled',
        actionType: 'booking',
        timestamp: '2026-12-07T09:00:00.000Z',
        updatedBy: 'Asha Sales',
        remarks: 'Appointment booked successfully.',
      },
      {
        status: 'Arrived',
        actionType: 'registration_arrival',
        timestamp: '2026-12-08T09:45:00.000Z',
        updatedBy: 'Priya Front Desk',
        remarks: 'Patient registered at reception and marked as Arrived.',
      },
      {
        previousStatus: 'Arrived',
        status: 'Package Proposal',
        actionType: 'status_update',
        timestamp: '2026-12-08T11:30:00.000Z',
        updatedBy: 'Dr. Admin',
        updatedByRole: 'hospital_admin',
        remarks: 'Package Proposal ($45000): Shared laparoscopic package quote',
      },
    ],
    createdAt: '2026-12-07T09:00:00.000Z',
  };

  const revisit2: Appointment = {
    ...visit1,
    id: 'apt-hist-2',
    hospitalId: 'hosp-2',
    appointmentDate: '2026-12-11',
    appointmentTime: '11:00 AM',
    status: 'Scheduled',
    isRevisit: true,
    previousAppointmentId: 'apt-hist-1',
    remarks: 'Returning for pre-op clearance',
    packageAmount: null,
    packageRemarks: '',
    statusHistory: [
      {
        previousStatus: 'New Revisit',
        status: 'Scheduled',
        actionType: 'revisit',
        timestamp: '2026-12-10T08:00:00.000Z',
        updatedBy: 'Asha Sales',
        updatedByRole: 'sales',
        remarks: 'Returning for pre-op clearance',
      },
    ],
    createdAt: '2026-12-10T08:00:00.000Z',
  };

  const statusTimeline = buildUnifiedStatusHistory([visit1, revisit2], sampleHospitals);
  assert.equal(statusTimeline.length, 4);
  // Newest first
  assert.equal(statusTimeline[0].newStatus, 'Scheduled');
  assert.equal(statusTimeline[0].previousStatus, 'New Revisit');
  assert.equal(statusTimeline[0].updatedByRole, 'Sales');
  assert.equal(statusTimeline[1].newStatus, 'Package Proposal');
  assert.equal(statusTimeline[1].previousStatus, 'Arrived');
  assert.equal(statusTimeline[1].updatedByRole, 'Hospital Admin');
  // Legacy entries infer previousStatus & role properly
  assert.equal(statusTimeline[2].newStatus, 'Arrived');
  assert.equal(statusTimeline[2].previousStatus, 'Scheduled');
  assert.equal(statusTimeline[2].updatedByRole, 'Front Desk');
  assert.equal(statusTimeline[3].newStatus, 'Scheduled');
  assert.equal(statusTimeline[3].previousStatus, 'New Booking');

  // 4. Complete Notes & Clinical Notes History aggregates all note sources newest first without losing clinical notes
  const unifiedNotes = buildUnifiedPatientNotesHistory(
    [
      {
        id: 'n-1',
        patientId: 'PID-7777',
        patientName: 'Rohan Sharma',
        hospitalId: 'hosp-1',
        note: 'Patient asked about EMI options',
        noteType: 'Sales Note',
        createdAt: '2026-12-10T10:00:00.000Z',
        createdByUserId: 'u-sales',
        createdByName: 'Asha Sales',
        createdByRole: 'sales',
      },
      {
        id: 'n-2',
        patientId: 'PID-7777',
        patientName: 'Rohan Sharma',
        hospitalId: 'hosp-1',
        note: '[Clinical Note] Fasting labs advised before OT',
        createdAt: '2026-12-09T09:00:00.000Z',
        createdByUserId: 'u-fd',
        createdByName: 'Priya Front Desk',
        createdByRole: 'front_desk',
      },
    ],
    [visit1, revisit2],
    [
      {
        id: 'fu-1',
        patientId: 'PID-7777',
        patientName: 'Rohan Sharma',
        patientMobile: '+91 9876543210',
        hospitalId: 'hosp-1',
        appointmentId: 'apt-hist-1',
        followUpType: 'Package Follow-up',
        scheduledDate: '2026-12-10',
        status: 'Pending',
        latestNote: 'Follow-up call scheduled for evening',
        notesHistory: [
          {
            id: 'fnh-1',
            note: 'Follow-up call scheduled for evening',
            status: 'Pending',
            scheduledDate: '2026-12-10',
            action: 'created',
            createdAt: '2026-12-09T14:00:00.000Z',
            createdBy: 'Asha Sales',
          },
        ],
        assignedStaffName: 'Asha Sales',
        createdAt: '2026-12-09T14:00:00.000Z',
        createdBy: 'Asha Sales',
        updatedAt: '2026-12-09T14:00:00.000Z',
        updatedBy: 'Asha Sales',
      },
    ],
    sampleHospitals
  );

  // Newest first ordering
  assert.equal(unifiedNotes[0].noteContent, 'Patient asked about EMI options');
  assert.equal(unifiedNotes[0].noteType, 'Sales Note');
  assert.equal(unifiedNotes[0].role, 'Sales');

  // Includes Clinical Note, Follow-Up Note, Consultation Remark, and Surgery & Package Remark
  assert.ok(unifiedNotes.some((n) => n.noteType === 'Clinical Note' && n.noteContent === 'Fasting labs advised before OT'));
  assert.ok(unifiedNotes.some((n) => n.noteType === 'Follow-Up Note' && n.noteContent === 'Follow-up call scheduled for evening'));
  assert.ok(unifiedNotes.some((n) => n.noteType === 'Surgery & Package Remark'));
  assert.ok(unifiedNotes.some((n) => n.noteContent.includes('Ultrasound confirmed inguinal hernia.')));
});

test('Sales Global Patient Directory Revisit reuses exact Front Desk Arrived & Schedule workflow without duplicating logic or patients', () => {
  // 1. Schedule Revisit: prefilled patient with empty Appointment Date & Time Slot must require user to choose new date & slot
  const emptyScheduleErrors = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientName: 'Rohan Sharma',
      patientMobile: '+91 9876543210',
      chiefComplaint: 'General Consultation',
      doctorName: 'Dr. Anita Rao',
      department: 'General Medicine',
      bookingSource: 'Walk-in',
      sourceDetails: '',
      appointmentDate: '',
      appointmentTime: '',
      remarks: '',
    },
    'admin',
    []
  );
  assert.equal(emptyScheduleErrors.appointmentDate, 'Appointment date is required.');
  assert.equal(emptyScheduleErrors.appointmentTime, 'Time slot is required.');

  const filledScheduleErrors = validateBookingForm(
    {
      hospitalId: 'hosp-1',
      patientName: 'Rohan Sharma',
      patientMobile: '+91 9876543210',
      chiefComplaint: 'General Consultation',
      doctorName: 'Dr. Anita Rao',
      department: 'General Medicine',
      bookingSource: 'Walk-in',
      sourceDetails: '',
      appointmentDate: '2026-12-22',
      appointmentTime: '11:30 AM',
      remarks: '',
    },
    'admin',
    []
  );
  assert.deepEqual(filledScheduleErrors, {});

  // 2. Arrived Revisit: Patient Registration prefill preserves existing patient details and Revisit Arrival history preserves original Patient ID
  const existingPatient: Patient = {
    id: 'pat-rev-orig-1',
    patientId: 'PID-4321',
    caseNumber: 'PID-4321',
    name: 'Meera Nair',
    mobile: '+91 9811122334',
    age: 38,
    gender: 'Female',
    occupation: 'Architect',
    hasInsurance: 'Yes',
    insuranceCompany: 'Star Health',
    howDidYouHearAboutUs: 'Doctor Recommended',
    sourceDetails: 'Dr. Verma Clinic',
    condition: 'Gallbladder Stone',
    assignedDoctor: 'Dr. Anita Rao',
    address: '',
    bloodGroup: '',
    medicalHistory: 'Gallbladder Stone',
    hospitalId: 'hosp-1',
  };

  const syntheticArrivedRevisit: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-rev-1700000001',
    hospitalId: 'hosp-1',
    patientId: 'PID-4321',
    patientName: 'Meera Nair',
    patientMobile: '+91 9811122334',
    age: 38,
    gender: 'Female',
    doctorName: 'Dr. Anita Rao',
    chiefComplaint: 'Gallbladder Stone',
    bookingSource: 'Doctor Recommended',
    sourceDetails: 'Dr. Verma Clinic',
    isRevisit: true,
    visitType: 'Revisit',
    revisitReferenceId: 'REV-5821',
    previousAppointmentId: 'apt-orig-1',
    status: 'Arrived',
    registrationCompleted: true,
    statusHistory: [
      {
        previousStatus: 'New Revisit',
        status: 'Arrived',
        actionType: 'revisit_arrival',
        timestamp: '2026-12-11T09:15:00.000Z',
        updatedBy: 'Asha Sales',
        updatedByRole: 'sales',
        remarks: 'Revisit (REV-5821) registered and marked as Arrived. Insurance: Star Health.',
      },
    ],
  };

  const prefilledReg = buildRegistrationFormFromAppointment(syntheticArrivedRevisit, existingPatient);
  assert.equal(prefilledReg.age, '38');
  assert.equal(prefilledReg.gender, 'Female');
  assert.equal(prefilledReg.mobile, '+91 9811122334');
  assert.equal(prefilledReg.occupation, 'Architect');
  assert.equal(prefilledReg.hasInsurance, 'Yes');
  assert.equal(prefilledReg.insuranceCompany, 'Star Health');
  assert.equal(prefilledReg.assignedDoctor, 'Dr. Anita Rao');

  const statusTimeline = buildUnifiedStatusHistory([syntheticArrivedRevisit], sampleHospitals);
  assert.equal(statusTimeline.length, 1);
  assert.equal(statusTimeline[0].previousStatus, 'New Revisit');
  assert.equal(statusTimeline[0].newStatus, 'Arrived');
  assert.equal(statusTimeline[0].updatedByRole, 'Sales');
  assert.ok(statusTimeline[0].remarks.includes('REV-5821'));

  // 3. Structural reuse & RBAC guard checks across shared components and server routes
  const masterTableSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/MasterAdminRegistryTable.tsx'),
    'utf8'
  );
  const salesDirSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/SalesGlobalPatientDirectoryView.tsx'),
    'utf8'
  );
  const bookingModalSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/modals/BookingModal.tsx'),
    'utf8'
  );
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');

  assert.ok(masterTableSrc.includes('<RevisitChoiceModal'), 'Front Desk table must use shared RevisitChoiceModal');
  assert.ok(salesDirSrc.includes('<RevisitChoiceModal'), 'Sales Global Directory must reuse exact same RevisitChoiceModal');
  assert.ok(
    bookingModalSrc.includes("visitType: 'Revisit'") &&
      bookingModalSrc.includes('initialPrefill?.appointmentDate !== undefined'),
    'BookingModal must support Visit Type: Revisit and keep empty Appointment Date when prefilled as blank'
  );
  assert.ok(
    serverSrc.includes("if (!isNewRevisitArrival && user.role === 'sales' && !canUserAccessAppointment(user, current))") &&
      serverSrc.includes("String(id || '').startsWith('apt-rev-')"),
    'Server register-arrival route must enforce Sales appointment ownership on scheduled arrivals and persist synthetic apt-rev-* revisit records'
  );
});

test('Sales Dashboard workflow mirrors Front Desk: Today Scheduled Pending Tasks, Scheduled -> Arrived transitions, and Arrived Patients move-out', () => {
  const today = '2026-12-15';
  const tomorrow = '2026-12-16';
  const yesterday = '2026-12-14';
  const salesUser = {
    id: 'u-sales-1',
    name: 'Asha Sales',
    role: 'sales' as const,
  };

  const makeSalesApt = (overrides: Partial<Appointment>): Appointment => ({
    ...sampleAppointments[0],
    id: overrides.id || 'apt-s-1',
    hospitalId: 'hosp-1',
    patientId: overrides.patientId || 'PID-9101',
    patientName: overrides.patientName || 'Ravi Kumar',
    patientMobile: overrides.patientMobile || '+91 9810011223',
    appointmentDate: overrides.appointmentDate || today,
    appointmentTime: overrides.appointmentTime || '10:00 AM',
    status: overrides.status || 'Scheduled',
    bookedByUserId: overrides.bookedByUserId ?? 'u-sales-1',
    bookedBy: overrides.bookedBy ?? 'Asha Sales',
    bookedByRole: 'Sales Team',
    salespersonName: 'Asha Sales',
    registrationCompleted: overrides.registrationCompleted ?? false,
    ...overrides,
  });

  const todayMorning = makeSalesApt({
    id: 'apt-today-morning',
    patientName: 'Today Morning',
    appointmentDate: today,
    appointmentTime: '09:30 AM',
    status: 'Scheduled',
  });
  const todayAfternoon = makeSalesApt({
    id: 'apt-today-afternoon',
    patientName: 'Today Afternoon',
    appointmentDate: today,
    appointmentTime: '02:00 PM',
    status: 'Scheduled',
  });
  const futureScheduled = makeSalesApt({
    id: 'apt-future',
    patientName: 'Future Scheduled',
    appointmentDate: tomorrow,
    appointmentTime: '11:00 AM',
    status: 'Scheduled',
  });
  const pastScheduled = makeSalesApt({
    id: 'apt-past',
    patientName: 'Past Scheduled',
    appointmentDate: yesterday,
    appointmentTime: '11:00 AM',
    status: 'Scheduled',
  });
  const todayArrived = makeSalesApt({
    id: 'apt-today-arrived',
    patientName: 'Today Arrived',
    appointmentDate: today,
    appointmentTime: '08:30 AM',
    status: 'Arrived',
    registrationCompleted: true,
  });
  const todayNoShow = makeSalesApt({
    id: 'apt-today-noshow',
    patientName: 'Today No Show',
    appointmentDate: today,
    appointmentTime: '08:00 AM',
    status: 'No Show',
  });
  const todayNotArrived = makeSalesApt({
    id: 'apt-today-notarrived',
    patientName: 'Today Not Arrived',
    appointmentDate: today,
    appointmentTime: '08:15 AM',
    status: 'Not Arrived',
  });
  const otherSalesToday = makeSalesApt({
    id: 'apt-other-sales',
    patientName: 'Other Rep Lead',
    appointmentDate: today,
    appointmentTime: '10:30 AM',
    status: 'Scheduled',
    bookedByUserId: 'u-sales-2',
    bookedBy: 'Other Rep',
    salespersonName: 'Other Rep',
  });

  const allApts = [
    todayAfternoon,
    futureScheduled,
    pastScheduled,
    todayArrived,
    todayNoShow,
    todayNotArrived,
    otherSalesToday,
    todayMorning,
    todayMorning, // duplicate ID must be deduplicated
  ];

  // 1. Today's Pending Tasks includes ONLY owned today's Scheduled appointments (sorted by time), never future/past/updated
  const pendingToday = getSalesTodayPendingTasks(allApts, salesUser, today);
  assert.deepEqual(
    pendingToday.map((a) => a.id),
    ['apt-today-morning', 'apt-today-afternoon']
  );

  // 2. Updating Scheduled -> Arrived immediately removes from Pending Tasks & Scheduled Appointments and moves into Arrived Patients
  const afterArrival = deduplicateAppointmentsById(allApts).map((a) =>
    a.id === 'apt-today-morning'
      ? { ...a, status: 'Arrived', registrationCompleted: true }
      : a
  );
  assert.deepEqual(
    getSalesTodayPendingTasks(afterArrival, salesUser, today).map((a) => a.id),
    ['apt-today-afternoon']
  );

  const visibleInSalesAppointments = filterAppointments(afterArrival, {
    searchTerm: '',
    statusFilter: 'All',
    dateFilter: '',
    hospitalFilter: 'All',
    skipQueueDeduplication: true,
    excludeArrivedOrPostArrival: true,
    excludeOpdRegistered: true,
  }).filter((a) => a.bookedByUserId === 'u-sales-1');

  assert.equal(
    visibleInSalesAppointments.some((a) => a.id === 'apt-today-morning'),
    false
  );
  assert.equal(
    visibleInSalesAppointments.some((a) => a.id === 'apt-today-arrived'),
    false
  );
  assert.ok(visibleInSalesAppointments.some((a) => a.id === 'apt-today-afternoon'));
  assert.ok(visibleInSalesAppointments.some((a) => a.id === 'apt-future'));

  const arrivedRows = buildMasterAdminArrivedRows(
    afterArrival.filter((a) => a.bookedByUserId === 'u-sales-1'),
    [],
    sampleHospitals
  );
  assert.deepEqual(
    arrivedRows.map((r) => r.appointmentId).sort(),
    ['apt-today-arrived', 'apt-today-morning']
  );

  // 3. Updating Scheduled -> Package Proposal or No Show removes from Pending Tasks immediately
  const afterStatusUpdates = afterArrival.map((a) =>
    a.id === 'apt-today-afternoon' ? { ...a, status: 'Package Proposal' } : a
  );
  assert.deepEqual(getSalesTodayPendingTasks(afterStatusUpdates, salesUser, today), []);

  // 4. Scheduled next-stage transitions for Sales match Front Desk (include Arrived & all applicable stages)
  assert.deepEqual(
    getValidNextStageStatuses('Scheduled', 'sales'),
    getValidNextStageStatuses('Scheduled', 'hospital_admin')
  );
  assert.ok(getValidNextStageStatuses('Scheduled', 'sales').includes('Arrived'));
  assert.ok(getValidNextStageStatuses('Scheduled', 'sales').includes('No Show'));
  assert.ok(getValidNextStageStatuses('Scheduled', 'sales').includes('Package Proposal'));
});

test('Arrived Patient Sales-only Edit enforces RBAC, validates required/numeric fields, and propagates updated fields without duplicating records', () => {
  // 1. Only Sales role can edit Arrived Patient package, surgery, follow-up, and clinical remark fields
  assert.equal(canEditArrivedSalesFields('sales'), true);
  assert.equal(canEditArrivedSalesFields('admin'), false);
  assert.equal(canEditArrivedSalesFields('hospital_admin'), false);
  assert.equal(canEditArrivedSalesFields('front_desk'), false);
  assert.equal(canEditArrivedSalesFields(null), false);

  // 2. Form validation requires Surgery / Procedure Name* and Clinical Remarks & Consultation Notes*
  const missingReq = validateSalesArrivedEditForm({
    packageAmount: '',
    surgeryName: '   ',
    followUpDate: '',
    remarks: '   ',
  });
  assert.ok(missingReq.surgeryName);
  assert.ok(missingReq.remarks);
  assert.equal(missingReq.packageAmount, undefined);
  assert.equal(missingReq.followUpDate, undefined);

  // 3. Invalid Package Amount & invalid Follow-up Date are caught
  const invalidVals = validateSalesArrivedEditForm({
    packageAmount: '-500',
    surgeryName: 'Laparoscopic Cholecystectomy',
    followUpDate: '2026-02-30',
    remarks: 'Patient evaluated for gallbladder removal.',
  });
  assert.ok(invalidVals.packageAmount);
  assert.ok(invalidVals.followUpDate);
  assert.equal(invalidVals.surgeryName, undefined);
  assert.equal(invalidVals.remarks, undefined);

  // 4. Valid submission with commas/decimals & valid ISO date succeeds
  const validErrs = validateSalesArrivedEditForm({
    packageAmount: '45,000.50',
    surgeryName: 'Laparoscopic Cholecystectomy',
    followUpDate: '2026-12-22',
    remarks: 'Quoted all-inclusive 2-day ward package.',
  });
  assert.deepEqual(validErrs, {});

  // 5. Arrived Patient rows expose updated fields cleanly without duplicating patient records
  const arrivedApt: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-sales-arrived-edit',
    patientId: 'PID-SALE-100',
    patientName: 'Rohan Sharma',
    patientMobile: '+91 9876543210',
    status: 'Arrived',
    registrationCompleted: true,
    packageAmount: 48500,
    surgeryBudget: 48500,
    surgeryName: 'Laser Piles Surgery',
    followUpDate: '2026-12-24',
    nextFollowUpDate: '2026-12-24',
    remarks: 'Quoted laser procedure with same-day discharge.',
    packageRemarks: 'Quoted laser procedure with same-day discharge.',
  };
  const arrivedRows = buildMasterAdminArrivedRows([arrivedApt], [], sampleHospitals);
  assert.equal(arrivedRows.length, 1);
  assert.equal(arrivedRows[0].surgeryName, 'Laser Piles Surgery');
  assert.equal(arrivedRows[0].packageAmount, 48500);
  assert.equal(arrivedRows[0].followUpDate, '2026-12-24');
  assert.equal(arrivedRows[0].clinicalRemarks, 'Quoted laser procedure with same-day discharge.');

  const searchedBySurgery = filterAndSortMasterAdminRows(arrivedRows, {
    searchTerm: 'laser piles',
  });
  assert.equal(searchedBySurgery.length, 1);

  // 6. Server-side RBAC safeguards are enforced in server.ts
  const serverSource = fs.readFileSync(path.join(process.cwd(), 'server.ts'), 'utf8');
  assert.ok(
    serverSource.includes("'/api/appointments/:id/sales-arrived-edit'") &&
      serverSource.includes("requireRoles(['sales'])"),
    'Expected dedicated Sales-only endpoint protected by requireRoles([\'sales\'])'
  );
  assert.ok(
    serverSource.includes("user.role !== 'sales'") &&
      serverSource.includes("req.body?.editContext === 'arrived-patient'"),
    'Expected /api/appointments/:id/edit to block non-Sales edits to Arrived Patient Sales fields'
  );
});

test('computeOverdueScheduledPendingTasks shows all overdue Scheduled appointments across past days and today past time, excludes future and arrived/no-show', () => {
  // Current time: 2026-12-15 at 15:30 (3:30 PM)
  const now = new Date(2026, 11, 15, 15, 30, 0); // 15 Dec 2026, 15:30

  const salesUser = {
    id: 'u-sales-1',
    name: 'Asha Sales',
    role: 'sales' as const,
    hospitalId: '',
  };

  const makeTestApt = (
    id: string,
    appointmentDate: string,
    appointmentTime: string,
    status: string,
    overrides: Partial<Appointment> = {}
  ): Appointment => ({
    ...sampleAppointments[0],
    id,
    hospitalId: 'hosp-1',
    patientId: `PID-${id}`,
    patientName: `Patient ${id}`,
    patientMobile: `+91 98111111${id}`,
    appointmentDate,
    appointmentTime,
    status,
    bookedByUserId: 'u-sales-1',
    salespersonName: 'Asha Sales',
    chiefComplaint: 'Knee Pain',
    remarks: `Remarks for ${id}`,
    ...overrides,
  });

  const aptA = makeTestApt('A', '2026-12-15', '10:00 AM', 'Scheduled'); // Today past -> YES
  const aptB = makeTestApt('B', '2026-12-14', '05:00 PM', 'Scheduled'); // Yesterday -> YES
  const aptC = makeTestApt('C', '2026-12-10', '02:00 PM', 'Scheduled'); // 10 Dec -> YES
  const aptD = makeTestApt('D', '2026-12-15', '06:00 PM', 'Scheduled'); // Today future -> NO
  const aptE = makeTestApt('E', '2026-12-15', '10:00 AM', 'Arrived', { registrationCompleted: true }); // Arrived -> NO
  const aptF = makeTestApt('F', '2026-12-14', '04:00 PM', 'No Show'); // No Show -> NO
  const aptOtherSales = makeTestApt('Other', '2026-12-10', '10:00 AM', 'Scheduled', {
    bookedByUserId: 'u-sales-2',
    salespersonName: 'Other Rep',
  }); // Different sales rep -> NO for u-sales-1

  const allApts = [aptA, aptB, aptC, aptD, aptE, aptF, aptOtherSales];

  // 1. Verify individual overdue classification
  assert.equal(isAppointmentOverdueScheduled(aptA, now), true);
  assert.equal(isAppointmentOverdueScheduled(aptB, now), true);
  assert.equal(isAppointmentOverdueScheduled(aptC, now), true);
  assert.equal(isAppointmentOverdueScheduled(aptD, now), false);
  assert.equal(isAppointmentOverdueScheduled(aptE, now), false);
  assert.equal(isAppointmentOverdueScheduled(aptF, now), false);

  // 2. Sales staff sees ONLY their own overdue scheduled appointments (C, B, A in chronological order)
  const salesTasks = computeOverdueScheduledPendingTasks(
    allApts,
    salesUser,
    sampleHospitals,
    [],
    now
  );
  assert.deepEqual(
    salesTasks.map((t) => t.id),
    ['C', 'B', 'A']
  );
  assert.equal(salesTasks[0].clinicalRemarks, 'Remarks for C');

  // 3. Status change to Arrived or No Show or Medication Done removes from list immediately
  const updatedApts = allApts.map((a) => {
    if (a.id === 'B') return { ...a, status: 'No Show' };
    if (a.id === 'C') return { ...a, status: 'Arrived', registrationCompleted: true };
    return a;
  });
  const remainingSalesTasks = computeOverdueScheduledPendingTasks(
    updatedApts,
    salesUser,
    sampleHospitals,
    [],
    now
  );
  assert.deepEqual(
    remainingSalesTasks.map((t) => t.id),
    ['A']
  );
});

test('Package Follow-up Section date-driven visibility and workflow update rule', () => {
  const today = '2026-12-18';
  const tomorrow = '2026-12-19';
  const yesterday = '2026-12-17';

  // Patient 1: Overdue follow-up (scheduled yesterday)
  const aptOverdue: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-pkg-1',
    patientId: 'PAT-PKG-1',
    patientName: 'Aman Verma',
    patientMobile: '9876543211',
    hospitalId: 'hosp-1',
    department: 'General Surgery',
    appointmentDate: yesterday,
    status: 'Package Proposal',
    nextFollowUpDate: yesterday,
    packageAmount: 45000,
    surgeryName: 'Laparoscopic Cholecystectomy',
    followUpNotes: 'Initial package proposal shared with patient',
  };

  // Patient 2: Due today
  const aptDueToday: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-pkg-2',
    patientId: 'PAT-PKG-2',
    patientName: 'Pooja Nair',
    patientMobile: '9876543212',
    hospitalId: 'hosp-1',
    department: 'Gynaecology',
    appointmentDate: today,
    status: 'Package Proposal',
    nextFollowUpDate: today,
    packageAmount: 60000,
    surgeryName: 'Hysterectomy Package',
    followUpNotes: 'Follow-up call due today to confirm financing',
  };

  // Patient 3: Future follow-up scheduled for tomorrow
  const aptFuture: Appointment = {
    ...sampleAppointments[0],
    id: 'apt-pkg-3',
    patientId: 'PAT-PKG-3',
    patientName: 'Kunal Sen',
    patientMobile: '9876543213',
    hospitalId: 'hosp-1',
    department: 'Orthopaedics',
    appointmentDate: today,
    status: 'Package Proposal',
    nextFollowUpDate: tomorrow,
    packageAmount: 120000,
    surgeryName: 'Knee Replacement Package',
    followUpNotes: 'Patient asked for 1 day to discuss package',
  };

  const appointments = [aptOverdue, aptDueToday, aptFuture];

  // 1. Resolve synchronized Package Follow-up records
  const pkgRecords = resolveSynchronizedFollowUpRecords([], appointments, {
    stageTab: 'package-followup',
    todayDate: today,
  });

  const dashboard = organizeFollowUpsDashboard(pkgRecords, today);

  // Important Workflow Rule: Active Package Follow-up contains ONLY due today & overdue (<= todayDate)
  assert.equal(dashboard.activeDueAndOverdue.length, 2);
  const activeIds = dashboard.activeDueAndOverdue.map((r) => r.id);
  assert.ok(activeIds.includes('apt-pkg-1'), 'Overdue patient must be in active Package Follow-up');
  assert.ok(activeIds.includes('apt-pkg-2'), 'Due Today patient must be in active Package Follow-up');
  assert.ok(!activeIds.includes('apt-pkg-3'), 'Future follow-up patient must remain hidden from active list');

  // Future patient is kept in upcoming until scheduled date arrives
  assert.equal(dashboard.upcoming.length, 1);
  assert.equal(dashboard.upcoming[0].id, 'apt-pkg-3');

  // 2. Simulating submission: Update Pooja Nair (apt-pkg-2) with next follow-up date = tomorrow
  const updatedAptDueToday: Appointment = {
    ...aptDueToday,
    nextFollowUpDate: tomorrow,
    followUpDate: tomorrow,
    followUpNotes: 'Patient requested callback tomorrow morning after salary credit',
    packageRemarks: 'Patient requested callback tomorrow morning after salary credit',
  };

  const afterUpdateRecords = resolveSynchronizedFollowUpRecords(
    [],
    [aptOverdue, updatedAptDueToday, aptFuture],
    {
      stageTab: 'package-followup',
      todayDate: today,
    }
  );
  const afterUpdateDashboard = organizeFollowUpsDashboard(afterUpdateRecords, today);

  // Immediately removed from active Package Follow-up list!
  assert.equal(afterUpdateDashboard.activeDueAndOverdue.length, 1);
  assert.equal(afterUpdateDashboard.activeDueAndOverdue[0].id, 'apt-pkg-1');
  assert.ok(
    !afterUpdateDashboard.activeDueAndOverdue.some((r) => r.id === 'apt-pkg-2'),
    'Pooja Nair must be immediately removed from active Package Follow-up after rescheduling to future date'
  );

  // 3. When tomorrow arrives: Automatically display the patient in the Package Follow-up section!
  const tomorrowRecords = resolveSynchronizedFollowUpRecords(
    [],
    [aptOverdue, updatedAptDueToday, aptFuture],
    {
      stageTab: 'package-followup',
      todayDate: tomorrow,
    }
  );
  const tomorrowDashboard = organizeFollowUpsDashboard(tomorrowRecords, tomorrow);

  const tomorrowActiveIds = tomorrowDashboard.activeDueAndOverdue.map((r) => r.id);
  assert.ok(
    tomorrowActiveIds.includes('apt-pkg-2'),
    'Pooja Nair automatically displays in Package Follow-up section when scheduled date arrives'
  );
  assert.ok(
    tomorrowActiveIds.includes('apt-pkg-3'),
    'Kunal Sen automatically displays when scheduled date arrives'
  );

  // Shows latest saved note and status
  const poojaTomorrow = tomorrowDashboard.activeDueAndOverdue.find((r) => r.id === 'apt-pkg-2');
  assert.equal(
    poojaTomorrow?.latestNote,
    'Patient requested callback tomorrow morning after salary credit'
  );
});


