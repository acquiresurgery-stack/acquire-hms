import {
  DEMO_PRIMARY_COMPLAINTS,
  DEPARTMENTS,
  DOCTOR_SHIFT_TIMES,
  SOURCE_LIST,
  STATUS_LIST,
  TIME_SLOTS,
  WEEK_DAYS,
  type Appointment,
  type ConfirmationStatus,
  type DateRangePreset,
  type Doctor,
  type DoctorAvailabilityStatus,
  type DoctorLongLeave,
  type DoctorScheduleSlot,
  type FollowUpDueState,
  type FollowUpRecord,
  type FollowUpScheduleBucket,
  type FollowUpType,
  type FollowUpWorkflowStatus,
  type Hospital,
  type HospitalTreatment,
  type LeadStatus,
  type Patient,
  type PatientNote,
  type PatientNoteTarget,
  type PatientNoteType,
  type PatientRegistrationFormValues,
  type RoleMode,
  type SalesFollowUpCategory,
  type SalesFollowUpDueTiming,
  type SalesStageFollowUpTab,
  type UnifiedPatientNoteEntry,
  type UnifiedStatusHistoryEntry,
  type UserAccount,
  type UserRole,
  type VisitType,
  type WeekDay,
} from '../types/hms';
import { isAppointmentOwnedBySalesUser } from './rbac';

export interface AppointmentFilters {
  searchTerm: string;
  statusFilter: string;
  statusFilters?: string[];
  sourceFilter?: string;
  dateFilter: string;
  dateStart?: string;
  dateEnd?: string;
  hospitalFilter: string;
  doctorFilter?: string;
  departmentFilter?: string;
  scopedHospitalId?: string;
  excludeOpdRegistered?: boolean;
  excludeArrivedOrPostArrival?: boolean;
  visitTypeFilter?: string;
  visitTypeFilters?: VisitType[];
  skipQueueDeduplication?: boolean;
  allAppointmentsForVisitType?: Appointment[];
  patientsForVisitType?: Patient[];
  recentUpdateFilter?: string;
}

export function isArrivedOrPostArrivalStatus(status: string): boolean {
  const norm = String(status || '').trim().toLowerCase();
  const arrivedOrPost = [
    'arrived',
    'medication done',
    'package proposal',
    'surgery recommended',
    'surgery scheduled',
    'follow-up surgery',
    'surgery completed',
    'follow up',
    'follow-up',
    'surgery lost',
    'surgery cancelled',
    'discharged',
  ];
  return arrivedOrPost.includes(norm);
}

const ALLOWED_CLINICAL_STATUS_SET = new Set<string>(STATUS_LIST);

export function getActualAppointmentStatus(apt: Appointment): string {
  const rawStatus = (apt.status || 'Scheduled').trim();
  if (ALLOWED_CLINICAL_STATUS_SET.has(rawStatus)) {
    return rawStatus;
  }
  const lower = rawStatus.toLowerCase();
  if (lower === 'no show' || lower === 'no-show') {
    return 'No Show';
  }
  if (lower === 'follow-up' || lower === 'follow up') {
    return 'Follow Up';
  }
  if (lower === 'package done') {
    return 'Package Proposal';
  }
  if (lower === 'surgery lost') {
    return 'Surgery Lost';
  }
  if (lower === 'cancelled' || lower === 'surgery cancelled') {
    return 'Surgery Cancelled';
  }
  if (apt.registrationCompleted) {
    return 'Arrived';
  }
  return 'Scheduled';
}

export function isOpdRegisteredAppointment(apt: Appointment): boolean {
  return Boolean(apt.registrationCompleted);
}

export function getRegisteredPatientId(
  apt?: Appointment | null,
  patient?: Patient | null,
  allAppointments: Appointment[] = []
): string {
  if (apt) {
    if (!isOpdRegisteredAppointment(apt)) {
      return '';
    }
    return (patient?.caseNumber || patient?.patientId || apt.patientId || '').trim();
  }

  const isPatRegistered =
    Boolean(patient?.registrationCompleted) ||
    (patient != null &&
      allAppointments.some(
        (candidate) =>
          isOpdRegisteredAppointment(candidate) &&
          matchesPatientRecord(candidate, patient.patientId, patient.mobile)
      ));

  if (!isPatRegistered) {
    return '';
  }

  const registeredApt =
    patient != null
      ? allAppointments.find(
          (candidate) =>
            isOpdRegisteredAppointment(candidate) &&
            matchesPatientRecord(candidate, patient.patientId, patient.mobile)
        )
      : undefined;

  return (patient?.caseNumber || patient?.patientId || registeredApt?.patientId || '').trim();
}

export function getOpdArrivalDate(apt: Appointment): string {
  if (apt.arrivalDate && /^\d{4}-\d{2}-\d{2}$/.test(apt.arrivalDate.trim())) {
    return apt.arrivalDate.trim();
  }
  const ts = apt.arrivedAt || apt.registeredAt;
  if (ts) {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) {
      return getLocalIsoDate(parsed);
    }
  }
  return apt.appointmentDate;
}

function normalizeMobileKey(mobile?: string): string {
  return String(mobile || '').trim().toLowerCase();
}

function matchesPatientRecord(apt: Appointment, patientId?: string, mobile?: string): boolean {
  if (patientId && apt.patientId && apt.patientId === patientId) return true;
  const normMob = normalizeMobileKey(mobile);
  if (normMob && normalizeMobileKey(apt.patientMobile) === normMob) return true;
  return false;
}

function compareAppointmentsChronological(a: Appointment, b: Appointment): number {
  const dateDiff = (a.appointmentDate || '').localeCompare(b.appointmentDate || '');
  if (dateDiff !== 0) return dateDiff;
  const timeDiff =
    getAppointmentTimeMinutes(a.appointmentTime || '') -
    getAppointmentTimeMinutes(b.appointmentTime || '');
  if (timeDiff !== 0) return timeDiff;
  const createdDiff = (a.createdAt || '').localeCompare(b.createdAt || '');
  if (createdDiff !== 0) return createdDiff;
  return (a.id || '').localeCompare(b.id || '');
}

export function getAppointmentVisitType(
  apt: Appointment,
  allAppointments: Appointment[],
  patient?: Patient | null
): VisitType {
  if (apt.isRevisit || apt.status === 'Revisit' || Boolean(apt.previousAppointmentId)) {
    return 'Revisit';
  }

  const samePatientApts = allAppointments
    .filter((candidate) => matchesPatientRecord(candidate, apt.patientId, apt.patientMobile))
    .sort(compareAppointmentsChronological);

  if (samePatientApts.length > 1) {
    const firstApt = samePatientApts[0];
    if (firstApt && firstApt.id !== apt.id) {
      return 'Revisit';
    }
  }

  if (patient) {
    const regIds = Array.isArray(patient.registeredAppointmentIds)
      ? patient.registeredAppointmentIds
      : patient.appointmentId
        ? [patient.appointmentId]
        : [];
    if (regIds.length > 0 && !regIds.includes(apt.id)) {
      if (patient.registeredAt && apt.createdAt && patient.registeredAt < apt.createdAt) {
        return 'Revisit';
      }
      if (regIds.length >= 1 && samePatientApts.length > 1) {
        return 'Revisit';
      }
    }
  }

  return 'New';
}

export function getPatientVisitType(patient: Patient, allAppointments: Appointment[]): VisitType {
  const patApts = getPatientAppointments(patient, allAppointments);
  if (patApts.length > 1) {
    return 'Revisit';
  }
  if (
    patApts.some((a) => a.isRevisit || a.status === 'Revisit' || Boolean(a.previousAppointmentId))
  ) {
    return 'Revisit';
  }
  if (Array.isArray(patient.registeredAppointmentIds) && patient.registeredAppointmentIds.length > 1) {
    return 'Revisit';
  }
  return 'New';
}

function getLatestRescheduleTimestamp(apt: Appointment): string {
  let latest = apt.rescheduledFrom?.rescheduledAt || '';
  if (Array.isArray(apt.rescheduleHistory)) {
    for (const item of apt.rescheduleHistory) {
      if (item?.rescheduledAt && item.rescheduledAt > latest) {
        latest = item.rescheduledAt;
      }
    }
  }
  if (Array.isArray(apt.statusHistory)) {
    for (const entry of apt.statusHistory) {
      if (
        (entry?.actionType === 'reschedule' || entry?.confirmationStatus === 'Rescheduled') &&
        entry.timestamp &&
        entry.timestamp > latest
      ) {
        latest = entry.timestamp;
      }
    }
  }
  return latest;
}

function getLatestActivityTimestamp(apt: Appointment): string {
  let latest =
    getLatestRescheduleTimestamp(apt) ||
    apt.registeredAt ||
    apt.arrivedAt ||
    apt.confirmationTimestamp ||
    apt.createdAt ||
    '';
  if (Array.isArray(apt.statusHistory)) {
    for (const entry of apt.statusHistory) {
      if (entry?.timestamp && entry.timestamp > latest) {
        latest = entry.timestamp;
      }
    }
  }
  return latest;
}

export function getAppointmentLatestUpdateDate(apt: Appointment): string {
  let latest = String(
    apt.updatedAt ||
      apt.latestNoteAt ||
      apt.packageUpdatedAt ||
      apt.followUpCompletedAt ||
      apt.arrivedAt ||
      apt.registeredAt ||
      apt.confirmationTimestamp ||
      apt.createdAt ||
      ''
  ).trim();

  if (Array.isArray(apt.statusHistory)) {
    for (const entry of apt.statusHistory) {
      if (entry?.timestamp && String(entry.timestamp).trim() > latest) {
        latest = String(entry.timestamp).trim();
      }
    }
  }

  if (Array.isArray(apt.followUpHistory)) {
    for (const entry of apt.followUpHistory) {
      const ts = String(entry?.updatedAt || entry?.createdAt || '').trim();
      if (ts && ts > latest) {
        latest = ts;
      }
    }
  }

  if (latest.length >= 10) {
    return latest.slice(0, 10);
  }
  return latest || apt.appointmentDate || '';
}

export function matchesRecentUpdateFilter(
  apt: Appointment,
  preset: string,
  todayIso: string = getLocalIsoDate()
): boolean {
  if (!preset || preset === 'All' || preset === 'all') return true;
  const updateDate = getAppointmentLatestUpdateDate(apt);
  if (!updateDate) return false;

  const norm = preset.toLowerCase();
  if (norm === 'today') {
    return updateDate === todayIso;
  }
  if (norm === 'yesterday') {
    return updateDate === shiftLocalIsoDate(todayIso, -1);
  }
  if (norm === 'last_7_days' || norm === 'last 7 days') {
    const start = shiftLocalIsoDate(todayIso, -6);
    return updateDate >= start && updateDate <= todayIso;
  }
  if (norm === 'last_30_days' || norm === 'last 30 days') {
    const start = shiftLocalIsoDate(todayIso, -29);
    return updateDate >= start && updateDate <= todayIso;
  }
  return true;
}


function isSupersededByAnotherAppointment(apt: Appointment, group: Appointment[]): boolean {
  for (const other of group) {
    if (other.id === apt.id) continue;
    if (other.status === 'Cancelled' || other.status === 'Not Arrived' || other.status === 'No Show') continue;
    if (other.previousAppointmentId && other.previousAppointmentId === apt.id) {
      return true;
    }
    if (
      other.rescheduledFrom?.date &&
      other.rescheduledFrom.date === apt.appointmentDate &&
      other.appointmentDate !== apt.appointmentDate
    ) {
      return true;
    }
    if (
      Array.isArray(other.rescheduleHistory) &&
      other.appointmentDate !== apt.appointmentDate &&
      other.rescheduleHistory.some((h) => h?.date === apt.appointmentDate)
    ) {
      return true;
    }
  }
  return false;
}

function pickPreferredQueueAppointment(
  a: Appointment,
  b: Appointment,
  group: Appointment[]
): Appointment {
  const aActive = a.status !== 'Cancelled' && a.status !== 'Not Arrived' && a.status !== 'No Show';
  const bActive = b.status !== 'Cancelled' && b.status !== 'Not Arrived' && b.status !== 'No Show';
  if (aActive !== bActive) {
    return aActive ? a : b;
  }

  const aSuperseded = isSupersededByAnotherAppointment(a, group);
  const bSuperseded = isSupersededByAnotherAppointment(b, group);
  if (aSuperseded !== bSuperseded) {
    return aSuperseded ? b : a;
  }

  const aReschedTs = getLatestRescheduleTimestamp(a);
  const bReschedTs = getLatestRescheduleTimestamp(b);
  if (aReschedTs && bReschedTs && aReschedTs !== bReschedTs) {
    return aReschedTs > bReschedTs ? a : b;
  }
  if (aReschedTs && !bReschedTs && aReschedTs >= (b.createdAt || '')) {
    return a;
  }
  if (bReschedTs && !aReschedTs && bReschedTs >= (a.createdAt || '')) {
    return b;
  }

  const dateDiff = (a.appointmentDate || '').localeCompare(b.appointmentDate || '');
  if (dateDiff !== 0) {
    return dateDiff > 0 ? a : b;
  }

  const timeDiff =
    getAppointmentTimeMinutes(a.appointmentTime || '') -
    getAppointmentTimeMinutes(b.appointmentTime || '');
  if (timeDiff !== 0) {
    return timeDiff > 0 ? a : b;
  }

  const actDiff = getLatestActivityTimestamp(a).localeCompare(getLatestActivityTimestamp(b));
  if (actDiff !== 0) {
    return actDiff > 0 ? a : b;
  }

  return a;
}

export function deduplicateActivePatientQueue(appointments: Appointment[]): Appointment[] {
  if (appointments.length <= 1) return appointments;

  const groups: Appointment[][] = [];
  for (const apt of appointments) {
    const existingGroup = groups.find((g) =>
      g.some(
        (member) =>
          (member.hospitalId || '') === (apt.hospitalId || '') &&
          (member.id === apt.id ||
            matchesPatientRecord(member, apt.patientId, apt.patientMobile))
      )
    );
    if (existingGroup) {
      existingGroup.push(apt);
    } else {
      groups.push([apt]);
    }
  }

  const selectedAppointments = new Set<Appointment>();
  for (const group of groups) {
    let best = group[0];
    for (let i = 1; i < group.length; i++) {
      best = pickPreferredQueueAppointment(best, group[i], group);
    }
    selectedAppointments.add(best);
  }

  return appointments.filter((apt) => selectedAppointments.has(apt));
}

export function filterAppointments(
  appointments: Appointment[],
  filters: AppointmentFilters
): Appointment[] {
  const q = filters.searchTerm.trim().toLowerCase();
  const visitTypeSource = filters.allAppointmentsForVisitType || appointments;
  const currentAppointments = filters.skipQueueDeduplication
    ? appointments
    : deduplicateActivePatientQueue(appointments);

  return currentAppointments.filter((apt) => {
    if (filters.scopedHospitalId && apt.hospitalId !== filters.scopedHospitalId) {
      return false;
    }

    if (filters.excludeOpdRegistered && isOpdRegisteredAppointment(apt)) {
      return false;
    }

    if (filters.excludeArrivedOrPostArrival) {
      const actualStatus = getActualAppointmentStatus(apt);
      if (isArrivedOrPostArrivalStatus(actualStatus) || isArrivedOrPostArrivalStatus(apt.status)) {
        return false;
      }
    }

    if (
      filters.hospitalFilter &&
      filters.hospitalFilter !== 'All' &&
      String(apt.hospitalId || '').trim() !== String(filters.hospitalFilter).trim()
    ) {
      return false;
    }

    if (filters.statusFilters && filters.statusFilters.length > 0) {
      const actualStatus = getActualAppointmentStatus(apt);
      const effectiveStatus = apt.status === 'Not Arrived' ? 'Not Arrived' : actualStatus;
      if (
        !filters.statusFilters.includes(apt.status) &&
        !filters.statusFilters.includes(effectiveStatus)
      ) {
        return false;
      }
    } else if (filters.statusFilter && filters.statusFilter !== 'All') {
      const actualStatus = getActualAppointmentStatus(apt);
      if (apt.status !== filters.statusFilter && actualStatus !== filters.statusFilter) {
        return false;
      }
    }

    if (
      filters.sourceFilter &&
      filters.sourceFilter !== 'All Sources' &&
      filters.sourceFilter !== 'All' &&
      apt.bookingSource !== filters.sourceFilter
    ) {
      return false;
    }

    if (
      filters.doctorFilter &&
      filters.doctorFilter !== 'All' &&
      apt.doctorName !== filters.doctorFilter
    ) {
      return false;
    }

    if (
      filters.departmentFilter &&
      filters.departmentFilter !== 'All' &&
      apt.department !== filters.departmentFilter
    ) {
      return false;
    }

    if (filters.dateStart || filters.dateEnd) {
      if (
        !matchesDateRange(apt.appointmentDate, {
          startDate: filters.dateStart || '',
          endDate: filters.dateEnd || '',
        })
      ) {
        return false;
      }
    } else if (filters.dateFilter && apt.appointmentDate !== filters.dateFilter) {
      return false;
    }

    if (filters.recentUpdateFilter && filters.recentUpdateFilter !== 'All') {
      if (!matchesRecentUpdateFilter(apt, filters.recentUpdateFilter)) {
        return false;
      }
    }

    if (filters.visitTypeFilters && filters.visitTypeFilters.length > 0) {
      const linkedPat =
        filters.patientsForVisitType?.find(
          (p) =>
            (apt.patientId && p.patientId === apt.patientId) ||
            normalizeMobileKey(p.mobile) === normalizeMobileKey(apt.patientMobile)
        ) || null;
      const vt = getAppointmentVisitType(apt, visitTypeSource, linkedPat);
      if (!filters.visitTypeFilters.includes(vt)) {
        return false;
      }
    } else if (filters.visitTypeFilter && filters.visitTypeFilter !== 'All') {
      const linkedPat =
        filters.patientsForVisitType?.find(
          (p) =>
            (apt.patientId && p.patientId === apt.patientId) ||
            normalizeMobileKey(p.mobile) === normalizeMobileKey(apt.patientMobile)
        ) || null;
      if (getAppointmentVisitType(apt, visitTypeSource, linkedPat) !== filters.visitTypeFilter) {
        return false;
      }
    }

    if (q) {
      const haystacks = [
        apt.patientName,
        apt.patientMobile,
        apt.patientId,
        apt.doctorName,
        apt.department,
        apt.chiefComplaint,
      ];
      return haystacks.some((val) => (val || '').toLowerCase().includes(q));
    }

    return true;
  });
}

export interface PaginationResult<T> {
  items: T[];
  totalItems: number;
  totalPages: number;
  currentPage: number;
  startIndex: number;
  endIndex: number;
}

export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize: number
): PaginationResult<T> {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const offset = (currentPage - 1) * safePageSize;
  const paged = items.slice(offset, offset + safePageSize);

  return {
    items: paged,
    totalItems,
    totalPages,
    currentPage,
    startIndex: totalItems === 0 ? 0 : offset + 1,
    endIndex: Math.min(offset + safePageSize, totalItems),
  };
}

export interface BookingFormValues {
  hospitalId: string;
  bookingSource?: string;
  sourceDetails?: string;
  patientMobile: string;
  patientName: string;
  age?: string;
  gender?: string;
  address?: string;
  department?: string;
  doctorName: string;
  appointmentDate: string;
  appointmentTime: string;
  chiefComplaint?: string;
  remarks?: string;
}

export function isSourceDetailsRequired(source?: string): boolean {
  return source === 'Doctor Recommended' || source === 'Others';
}

export interface TreatmentSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  surgeryCost?: number | null;
  treatmentId?: string;
}

export function getTreatmentSurgeryCost(
  treatment?: HospitalTreatment | null
): number | null {
  if (!treatment) return null;
  const candidates = [
    treatment.surgeryCost,
    treatment.price,
    treatment.minPrice,
    treatment.maxPrice,
  ];
  for (const candidate of candidates) {
    if (
      typeof candidate === 'number' &&
      Number.isFinite(candidate) &&
      candidate > 0
    ) {
      return Math.round(candidate * 100) / 100;
    }
  }
  return null;
}

export function validateTreatmentSurgeryCost(
  raw: unknown,
  fieldLabel = 'Surgery Cost (₹)'
): {
  valid: boolean;
  amount: number | null;
  error?: string;
} {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return {
      valid: false,
      amount: null,
      error: `${fieldLabel} is required.`,
    };
  }
  const normalized = String(raw).trim().replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return {
      valid: false,
      amount: null,
      error: `Enter a valid positive numeric ${fieldLabel} (e.g. 45000 or 45000.50).`,
    };
  }
  const num = Number(normalized);
  if (!Number.isFinite(num) || num <= 0) {
    return {
      valid: false,
      amount: null,
      error: `${fieldLabel} must be a positive amount greater than 0.`,
    };
  }
  if (num > 100_000_000) {
    return {
      valid: false,
      amount: null,
      error: `${fieldLabel} exceeds the maximum allowed amount.`,
    };
  }
  return {
    valid: true,
    amount: Math.round(num * 100) / 100,
  };
}

export function validateTreatmentPriceRange(
  minRaw: unknown,
  maxRaw: unknown
): {
  valid: boolean;
  minPrice: number | null;
  maxPrice: number | null;
  minError?: string;
  maxError?: string;
  error?: string;
} {
  const minCheck = validateTreatmentSurgeryCost(minRaw, 'Minimum Surgery Cost (₹)');
  const maxCheck = validateTreatmentSurgeryCost(maxRaw, 'Maximum Surgery Cost (₹)');

  if (!minCheck.valid || !maxCheck.valid) {
    return {
      valid: false,
      minPrice: minCheck.amount,
      maxPrice: maxCheck.amount,
      minError: minCheck.valid ? undefined : minCheck.error,
      maxError: maxCheck.valid ? undefined : maxCheck.error,
      error: minCheck.error || maxCheck.error,
    };
  }

  const minVal = minCheck.amount!;
  const maxVal = maxCheck.amount!;
  if (minVal > maxVal) {
    return {
      valid: false,
      minPrice: minVal,
      maxPrice: maxVal,
      minError: 'Minimum cost cannot be greater than maximum cost.',
      maxError: 'Maximum cost cannot be less than minimum cost.',
      error: 'Minimum surgery cost cannot be greater than maximum surgery cost.',
    };
  }

  return {
    valid: true,
    minPrice: minVal,
    maxPrice: maxVal,
  };
}

export function buildHospitalTreatmentOptionValue(
  treatment: HospitalTreatment,
  scopedTreatments: HospitalTreatment[]
): string {
  const cleanName = (treatment.name || '').trim();
  const cleanDept = (treatment.department || '').trim();
  const duplicateCount = scopedTreatments.filter(
    (t) => (t.name || '').trim().toLowerCase() === cleanName.toLowerCase()
  ).length;
  return duplicateCount > 1 && cleanDept ? `${cleanName} (${cleanDept})` : cleanName;
}

export function findHospitalTreatmentBySelection(
  treatments: HospitalTreatment[],
  hospitalId: string,
  selectedTreatmentValue: string
): HospitalTreatment | null {
  const cleanHospitalId = (hospitalId || '').trim();
  const cleanSelection = (selectedTreatmentValue || '').trim().toLowerCase();
  if (!cleanHospitalId || !cleanSelection) return null;

  const scoped = treatments.filter(
    (t) =>
      Boolean(t && String(t.name || '').trim()) &&
      (!t.hospitalId || t.hospitalId === cleanHospitalId)
  );
  if (scoped.length === 0) return null;

  // 1. Exact match against option value (handles disambiguated "Name (Department)")
  const exactOptionMatch = scoped.find(
    (t) =>
      buildHospitalTreatmentOptionValue(t, scoped).trim().toLowerCase() ===
      cleanSelection
  );
  if (exactOptionMatch) return exactOptionMatch;

  // 2. Fallback exact match on treatment name
  const exactNameMatch = scoped.find(
    (t) => (t.name || '').trim().toLowerCase() === cleanSelection
  );
  return exactNameMatch || null;
}

export function buildHospitalTreatmentOptions(
  treatments: HospitalTreatment[],
  hospitalId: string
): TreatmentSelectOption[] {
  if (!hospitalId) return [];
  const scoped = treatments.filter(
    (t) =>
      Boolean(t && String(t.name || '').trim()) &&
      (!t.hospitalId || t.hospitalId === hospitalId)
  );
  if (scoped.length === 0) return [];

  const nameCounts = new Map<string, number>();
  for (const t of scoped) {
    const key = t.name.trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
  }

  const seen = new Set<string>();
  const options: TreatmentSelectOption[] = [];
  for (const t of scoped) {
    const cleanName = t.name.trim();
    const cleanDept = (t.department || '').trim();
    const priceRange = getTreatmentPriceRange(t);
    const surgeryCost = priceRange?.min ?? getTreatmentSurgeryCost(t);
    const isDuplicateName = (nameCounts.get(cleanName.toLowerCase()) || 0) > 1;
    const value = isDuplicateName && cleanDept ? `${cleanName} (${cleanDept})` : cleanName;
    if (seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());

    const subParts: string[] = [];
    if (priceRange !== null) {
      subParts.push(`Surgery Cost: ${formatTreatmentPriceRange(priceRange)}`);
    } else if (surgeryCost !== null) {
      subParts.push(`Surgery Cost: ${formatCurrency(surgeryCost)}`);
    }
    if (cleanDept) subParts.push(cleanDept);

    options.push({
      value,
      label: value,
      sublabel: subParts.length > 0 ? subParts.join(' · ') : undefined,
      surgeryCost,
      treatmentId: t.id,
    });
  }
  return options;
}

export function buildPrimaryComplaintOptions(
  treatments: HospitalTreatment[] = [],
  hospitalId = ''
): TreatmentSelectOption[] {
  const hospitalOptions = hospitalId
    ? buildHospitalTreatmentOptions(treatments, hospitalId)
    : [];

  const merged: TreatmentSelectOption[] = [];
  const seen = new Set<string>();
  let otherOption: TreatmentSelectOption | null = null;

  for (const opt of hospitalOptions) {
    const key = opt.value.trim().toLowerCase();
    if (!key) continue;
    if (key === 'other') {
      otherOption = opt;
      continue;
    }
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(opt);
    }
  }

  for (const complaint of DEMO_PRIMARY_COMPLAINTS) {
    const key = complaint.trim().toLowerCase();
    if (key === 'other') {
      if (!otherOption) {
        otherOption = {
          value: 'Other',
          label: 'Other',
          sublabel: 'General Consultation',
        };
      }
      continue;
    }
    if (!seen.has(key)) {
      seen.add(key);
      merged.push({
        value: complaint,
        label: complaint,
        sublabel: 'Common Clinical Complaint',
      });
    }
  }

  if (otherOption) {
    merged.push(otherOption);
  }
  return merged;
}

export interface BookingFormValidationOptions {
  isEditMode?: boolean;
  originalAppointment?: Pick<
    Appointment,
    'hospitalId' | 'doctorName' | 'appointmentDate' | 'appointmentTime' | 'chiefComplaint'
  > | null;
}

export function validateBookingForm(
  form: BookingFormValues,
  role: RoleMode,
  existingAppointments: Appointment[] = [],
  scopedHospitalId?: string,
  doctors?: Doctor[],
  hospitalTreatments?: HospitalTreatment[],
  options?: BookingFormValidationOptions
): Record<string, string> {
  const errors: Record<string, string> = {};
  const targetHospitalId = role === 'hospital' ? scopedHospitalId || form.hospitalId || '' : form.hospitalId;
  const origApt = options?.isEditMode ? options.originalAppointment : null;

  if (!targetHospitalId) {
    errors.hospitalId = 'Please select a hospital.';
  }
  if (!form.patientMobile.trim()) {
    errors.patientMobile = 'Mobile number is required.';
  } else if (form.patientMobile.replace(/\D/g, '').length < 7) {
    errors.patientMobile = 'Enter a valid mobile number (at least 7 digits).';
  }
  if (!form.patientName.trim()) {
    errors.patientName = 'Patient full name is required.';
  }
  const cleanComplaint = (form.chiefComplaint || '').trim();
  const isDemoComplaint = (DEMO_PRIMARY_COMPLAINTS as readonly string[]).some(
    (c) => c.toLowerCase() === cleanComplaint.toLowerCase()
  );
  const matchesOriginalComplaint =
    Boolean(origApt) &&
    cleanComplaint.toLowerCase() === String(origApt?.chiefComplaint || '').trim().toLowerCase() &&
    targetHospitalId === String(origApt?.hospitalId || '').trim();
  if (!cleanComplaint) {
    errors.chiefComplaint = 'Please select a primary complaint.';
  } else if (
    hospitalTreatments !== undefined &&
    targetHospitalId &&
    !isDemoComplaint &&
    !matchesOriginalComplaint
  ) {
    const validOptions = buildHospitalTreatmentOptions(hospitalTreatments, targetHospitalId);
    if (validOptions.length === 0 || !validOptions.some((opt) => opt.value === cleanComplaint)) {
      errors.chiefComplaint =
        'Please select a valid primary complaint or hospital treatment.';
    }
  }
  if (form.age !== undefined && form.age !== '') {
    const ageNum = Number(form.age);
    if (Number.isNaN(ageNum) || ageNum < 0 || ageNum > 125) {
      errors.age = 'Enter a valid age (0–125).';
    }
  }
  if (form.department !== undefined && form.department !== '' && !form.department.trim()) {
    errors.department = 'Department is required.';
  }
  if (!form.doctorName) {
    errors.doctorName = 'Please select a doctor.';
  }
  if (!form.appointmentDate) {
    errors.appointmentDate = 'Appointment date is required.';
  }
  if (!form.appointmentTime) {
    errors.appointmentTime = 'Time slot is required.';
  }
  if (isSourceDetailsRequired(form.bookingSource)) {
    const detailsVal = (form.sourceDetails ?? form.remarks ?? '').trim();
    if (!detailsVal) {
      errors.sourceDetails = 'Source name or details are required.';
    }
  }

  // Validate selected doctor's availability, long leave, & timings if doctors list is provided.
  // When editing an existing appointment without changing doctor/date/time/hospital, preserve historical schedule cleanly.
  const scheduleChanged =
    !origApt ||
    targetHospitalId !== (origApt.hospitalId || '') ||
    (form.doctorName || '').trim() !== (origApt.doctorName || '').trim() ||
    (form.appointmentDate || '').trim() !== (origApt.appointmentDate || '').trim() ||
    (form.appointmentTime || '').trim() !== (origApt.appointmentTime || '').trim();

  if (scheduleChanged && doctors && doctors.length > 0 && form.doctorName) {
    const matchedDoctor = doctors.find(
      (d) =>
        d.name === form.doctorName &&
        (!targetHospitalId || d.hospitalId === targetHospitalId)
    );
    if (matchedDoctor) {
      if (getDoctorAvailabilityStatus(matchedDoctor) === 'On Leave') {
        errors.doctorName = `${matchedDoctor.name} is currently On Leave and unavailable for booking.`;
      } else if (form.appointmentDate) {
        const activeLongLeave = getActiveLongLeaveForDate(matchedDoctor, form.appointmentDate);
        if (activeLongLeave) {
          errors.appointmentDate = `${matchedDoctor.name} is on Long Leave (${activeLongLeave.startDate} to ${activeLongLeave.endDate})${
            activeLongLeave.reason ? `: ${activeLongLeave.reason}` : ''
          }.`;
        } else {
          const dayName = getWeekdayFromIsoDate(form.appointmentDate);
          const availableSlots = getAvailableTimeSlotsForDoctor(matchedDoctor, form.appointmentDate);
          if (availableSlots.length === 0) {
            errors.appointmentDate = `${matchedDoctor.name} has no available clinic timings on ${dayName || 'this date'}.`;
          } else if (
            form.appointmentTime &&
            !isTimeWithinDoctorAvailability(matchedDoctor, form.appointmentDate, form.appointmentTime)
          ) {
            errors.appointmentTime = `${matchedDoctor.name} is unavailable at ${form.appointmentTime} on ${dayName || 'this date'}.`;
          }
        }
      }
    }
  }

  return errors;
}

export interface HospitalFormValues {
  name: string;
  code: string;
  address: string;
  phone: string;
  contactPerson: string;
  status: string;
}

export function validateHospitalForm(form: HospitalFormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.name.trim()) errors.name = 'Hospital name is required.';
  if (!form.code.trim()) errors.code = 'Hospital code is required.';
  if (!form.phone.trim()) errors.phone = 'Contact phone is required.';
  if (!form.address.trim()) errors.address = 'Address is required.';
  if (!form.contactPerson.trim()) errors.contactPerson = 'Contact person name is required.';
  return errors;
}

export function buildRegistrationFormFromAppointment(
  appointment: Appointment,
  patient?: Patient | null
): PatientRegistrationFormValues {
  const rawAge = patient?.age ?? appointment.age;
  const hasKnownAge =
    rawAge !== null &&
    rawAge !== undefined &&
    !Number.isNaN(Number(rawAge)) &&
    (Number(rawAge) > 0 || Boolean(patient?.registrationCompleted || appointment.registrationCompleted));

  const rawGender = (patient?.gender || appointment.gender || '').trim();
  const normalizedGender =
    rawGender === 'Male' || rawGender === 'Female' || rawGender === 'Other' ? rawGender : '';

  const leadSource =
    (appointment.bookingSource || patient?.howDidYouHearAboutUs || SOURCE_LIST[0]).trim();

  const rawSourceDetails =
    appointment.sourceDetails !== undefined && appointment.sourceDetails !== ''
      ? appointment.sourceDetails
      : isSourceDetailsRequired(appointment.bookingSource) && appointment.remarks
        ? appointment.remarks
        : patient?.sourceDetails || '';

  const rawInsurance = appointment.hasInsurance ?? patient?.hasInsurance;
  const hasInsurance: 'Yes' | 'No' =
    rawInsurance === 'Yes' || rawInsurance === true ? 'Yes' : 'No';

  const insuranceCompany =
    hasInsurance === 'Yes'
      ? (appointment.insuranceCompany || patient?.insuranceCompany || '').trim()
      : '';

  return {
    age: hasKnownAge ? String(rawAge) : '',
    gender: normalizedGender,
    mobile: (appointment.patientMobile || patient?.mobile || '').trim(),
    condition: (appointment.chiefComplaint || patient?.condition || '').trim(),
    occupation: (appointment.occupation || patient?.occupation || '').trim(),
    assignedDoctor: (appointment.doctorName || patient?.assignedDoctor || '').trim(),
    howDidYouHearAboutUs: leadSource,
    hasInsurance,
    insuranceCompany,
    sourceDetails: rawSourceDetails.trim(),
  };
}

export function validatePatientRegistrationForm(
  form: PatientRegistrationFormValues
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!form.age || !form.age.trim()) {
    errors.age = 'Age is required.';
  } else {
    const ageNum = Number(form.age);
    if (Number.isNaN(ageNum) || ageNum < 0 || ageNum > 125) {
      errors.age = 'Enter a valid age (0–125).';
    }
  }

  if (!form.gender || !form.gender.trim()) {
    errors.gender = 'Gender is required.';
  }

  if (!form.mobile || !form.mobile.trim()) {
    errors.mobile = 'Mobile number is required.';
  } else if (form.mobile.replace(/\D/g, '').length < 7) {
    errors.mobile = 'Enter a valid mobile number (at least 7 digits).';
  }

  if (!form.assignedDoctor || !form.assignedDoctor.trim()) {
    errors.assignedDoctor = 'Assigned doctor is required.';
  }

  if (form.hasInsurance === 'Yes' && (!form.insuranceCompany || !form.insuranceCompany.trim())) {
    errors.insuranceCompany = 'Insurance Company Name is required.';
  }

  return errors;
}

export function parseCurrencyInput(raw: string): {
  valid: boolean;
  isEmpty: boolean;
  amount: number | null;
  error?: string;
} {
  const trimmed = (raw || '').trim().replace(/,/g, '');
  if (!trimmed) {
    return { valid: true, isEmpty: true, amount: null };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return {
      valid: false,
      isEmpty: false,
      amount: null,
      error: 'Enter a valid non-negative currency amount (e.g. 2500 or 2500.50).',
    };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return {
      valid: false,
      isEmpty: false,
      amount: null,
      error: 'Enter a valid non-negative currency amount.',
    };
  }
  return { valid: true, isEmpty: false, amount: Math.round(num * 100) / 100 };
}

export function validateStatusUpdateForm(form: {
  status: string;
  remarks: string;
  followUpDate: string;
  followUpTime?: string;
  followUpNotes?: string;
  surgeryDate: string;
  surgeryName: string;
  surgeryBudget?: string;
  packageAmount?: string;
  cancellationReason?: string;
  otherCancellationReason?: string;
  finalSurgeryAmount?: string;
  surgeryCompletedDate?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const normalizedStatus =
    form.status === 'Follow-Up' ? 'Follow Up' : form.status;
  if (!normalizedStatus) {
    errors.status = 'Status is required.';
  }

  if (normalizedStatus === 'Surgery Cancelled') {
    const reason = (form.cancellationReason || '').trim();
    if (!reason) {
      errors.cancellationReason = 'Please select a surgery cancellation reason.';
    } else if ((reason === 'Other' || reason === 'Other Reason') && !(form.otherCancellationReason || '').trim()) {
      errors.otherCancellationReason = 'Please specify the cancellation reason.';
    }
  } else if (normalizedStatus === 'Package Proposal') {
    const rawPackage = form.packageAmount !== undefined ? form.packageAmount : (form.surgeryBudget ?? '');
    const parsedPkg = parseCurrencyInput(rawPackage);
    if (parsedPkg.isEmpty) {
      errors.packageAmount = 'Package Amount is required for Package Proposal.';
      errors.surgeryBudget = 'Package Amount is required for Package Proposal.';
    } else if (!parsedPkg.valid && parsedPkg.error) {
      errors.packageAmount = parsedPkg.error;
      errors.surgeryBudget = parsedPkg.error;
    }
    if (!(form.surgeryName || '').trim()) {
      errors.surgeryName = 'Surgery / Procedure Name is required for Package Proposal.';
    }
    if (!(form.remarks || '').trim()) {
      errors.remarks = 'Clinical Remarks & Consultation Notes are required.';
    }
  } else if (normalizedStatus === 'Surgery Recommended') {
    if (!(form.surgeryName || '').trim()) {
      errors.surgeryName = 'Surgery / Procedure Name is required for Surgery Recommended.';
    }
    if (!(form.remarks || '').trim()) {
      errors.remarks = 'Clinical Remarks & Consultation Notes are required.';
    }
  } else if (normalizedStatus === 'Surgery Scheduled') {
    const rawPackage = form.packageAmount !== undefined ? form.packageAmount : (form.surgeryBudget ?? '');
    const parsedPkg = parseCurrencyInput(rawPackage);
    if (parsedPkg.isEmpty) {
      errors.packageAmount = 'Package Amount is required for Surgery Scheduled.';
      errors.surgeryBudget = 'Package Amount is required for Surgery Scheduled.';
    } else if (!parsedPkg.valid && parsedPkg.error) {
      errors.packageAmount = parsedPkg.error;
      errors.surgeryBudget = parsedPkg.error;
    }
    if (!(form.surgeryName || '').trim()) {
      errors.surgeryName = 'Surgery / Procedure Name is required for Surgery Scheduled.';
    }
    if (!(form.surgeryDate || '').trim()) {
      errors.surgeryDate = 'Surgery Date is required for Surgery Scheduled.';
    }
    if (!(form.remarks || '').trim()) {
      errors.remarks = 'Clinical Remarks & Consultation Notes are required.';
    }
  } else if (normalizedStatus === 'Surgery Completed') {
    const parsedFinal = parseCurrencyInput(form.finalSurgeryAmount || '');
    if (parsedFinal.isEmpty) {
      errors.finalSurgeryAmount = 'Discharge Total Amount is required for Surgery Completed.';
    } else if (!parsedFinal.valid && parsedFinal.error) {
      errors.finalSurgeryAmount = parsedFinal.error;
    }
    if (!(form.surgeryCompletedDate || '').trim()) {
      errors.surgeryCompletedDate = 'Surgery Completed Date is required.';
    }
  } else if (normalizedStatus === 'Follow Up') {
    if (!(form.followUpDate || '').trim()) {
      errors.followUpDate = 'Follow-Up Date is required.';
    }
    if (!(form.followUpTime || '').trim()) {
      errors.followUpTime = 'Follow-Up Time is required.';
    }
    const notesText = (form.followUpNotes !== undefined ? form.followUpNotes : form.remarks) || '';
    if (!notesText.trim()) {
      errors.remarks = 'Follow-Up Notes are required.';
    }
  } else if (normalizedStatus !== 'Revisit' && normalizedStatus !== 'No Show' && !form.remarks.trim()) {
    errors.remarks = 'Please provide clinical remarks or update notes.';
  }
  return errors;
}

export function getLeadStatus(apt: Pick<Appointment, 'leadStatus' | 'status'>): LeadStatus {
  if (apt.leadStatus === 'Closed' || apt.status === 'Surgery Completed') {
    return 'Closed';
  }
  return 'Open';
}

export function resolvePatientTreatmentDisease(
  apt: Appointment,
  patient?: Patient | null
): string {
  const candidates = [
    apt.chiefComplaint,
    patient?.condition,
    apt.surgeryName,
    patient?.medicalHistory,
  ];
  for (const candidate of candidates) {
    const clean = String(candidate || '').trim();
    const lower = clean.toLowerCase();
    if (clean && lower !== 'other' && lower !== 'unspecified') {
      return clean;
    }
  }
  for (const candidate of candidates) {
    const clean = String(candidate || '').trim();
    if (clean) return clean;
  }
  return '';
}

const REPORT_EXPORT_HEADERS = [
  'Patient ID',
  'Patient Name',
  'Mobile',
  'Age',
  'Gender',
  'Hospital',
  'Department',
  'Treatment / Disease',
  'Doctor',
  'Date',
  'Time',
  'Booking Source',
  'Status',
  'Lead Status',
  'Visit Type',
  'Confirmation Status',
  'Confirmed By',
  'Follow-up Date',
  'Surgery Name',
  'Surgery Date',
  'Surgery Budget',
  'Final Surgery Amount',
  'Package Amount',
  'Package Remarks',
  'Cancellation Reason',
  'Not Arrived Reason',
  'Remarks',
] as const;

function buildAppointmentExportRowValues(
  a: Appointment,
  allAppointments: Appointment[],
  hospitals: Hospital[],
  patients: Patient[]
): string[] {
  const targetHospId = String(a.hospitalId || '').trim();
  const hospName =
    hospitals.find((h) => String(h.id || '').trim() === targetHospId)?.name || 'Unknown';
  const matchedPat = patients.length > 0 ? findPatientForAppointment(a, patients) : null;
  const treatmentDisease = resolvePatientTreatmentDisease(a, matchedPat);
  const effectivePkg = a.packageAmount ?? a.surgeryBudget;
  return [
    String(a.patientId ?? ''),
    String(a.patientName ?? ''),
    String(a.patientMobile ?? ''),
    String(a.age ?? ''),
    String(a.gender ?? ''),
    hospName,
    String(a.department ?? ''),
    treatmentDisease,
    String(a.doctorName ?? ''),
    String(a.appointmentDate ?? ''),
    String(a.appointmentTime ?? ''),
    String(a.bookingSource ?? ''),
    getActualAppointmentStatus(a),
    getLeadStatus(a),
    getAppointmentVisitType(a, allAppointments, matchedPat),
    getConfirmationStatus(a),
    String(a.confirmedBy || ''),
    String(a.followUpDate ?? ''),
    String(a.surgeryName ?? ''),
    String(a.surgeryDate ?? ''),
    a.surgeryBudget != null ? String(a.surgeryBudget) : '',
    a.finalSurgeryAmount != null ? String(a.finalSurgeryAmount) : '',
    effectivePkg != null ? String(effectivePkg) : '',
    String(a.packageRemarks || ''),
    String(a.cancellationReason || ''),
    String(a.notArrivedReason || ''),
    String(a.remarks ?? ''),
  ];
}

export function formatAppointmentsCSV(
  appointments: Appointment[],
  hospitals: Hospital[],
  patients: Patient[] = []
): string {
  const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = appointments.map((a) =>
    buildAppointmentExportRowValues(a, appointments, hospitals, patients).map(escape).join(',')
  );
  return [REPORT_EXPORT_HEADERS.join(','), ...rows].join('\n');
}

export function formatAppointmentsExcelHTML(
  appointments: Appointment[],
  hospitals: Hospital[],
  patients: Patient[] = [],
  reportTitle = 'HMS Report'
): string {
  const escapeHtml = (val: unknown) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const headerCells = REPORT_EXPORT_HEADERS.map(
    (h) =>
      `<th style="background:#f1f5f9;font-weight:700;border:1px solid #cbd5e1;padding:6px 8px;text-align:left;white-space:nowrap;">${escapeHtml(h)}</th>`
  ).join('');

  const bodyRows = appointments
    .map((a) => {
      const cells = buildAppointmentExportRowValues(a, appointments, hospitals, patients)
        .map(
          (val) =>
            `<td style="border:1px solid #cbd5e1;padding:5px 8px;vertical-align:top;">${escapeHtml(val)}</td>`
        )
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8" /><title>${escapeHtml(reportTitle)}</title></head><body><table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></body></html>`;
}

export function getPatientAppointments(
  patient: Patient | null,
  appointments: Appointment[]
): Appointment[] {
  if (!patient) return [];
  return appointments.filter(
    (a) => a.patientId === patient.patientId || a.patientMobile === patient.mobile
  );
}

export type HospitalQueueCardFilter =
  | 'all'
  | 'today'
  | 'Scheduled'
  | 'Arrived'
  | 'No Show'
  | 'Medication Done'
  | 'Follow Up'
  | 'Surgery Recommended'
  | 'Package Proposal'
  | 'Surgery Scheduled'
  | 'Surgery Completed'
  | 'Surgery Cancelled'
  | 'Surgery Lost'
  | 'Cancelled';

export const HOSPITAL_CARD_FILTER_LABELS: Record<HospitalQueueCardFilter, string> = {
  all: 'All Appointments',
  today: "Today's Total Bookings",
  Scheduled: 'Scheduled Appointments',
  Arrived: 'Arrived Patients',
  'No Show': 'No-Show Patients',
  'Medication Done': 'Total Medication',
  'Follow Up': 'Follow-up Cases',
  'Surgery Recommended': 'Total Surgery Recommended',
  'Package Proposal': 'Total Package Proposal',
  'Surgery Scheduled': 'Total Surgery Scheduled',
  'Surgery Completed': 'Total Surgery',
  'Surgery Cancelled': 'Surgery Cancelled',
  'Surgery Lost': 'Total Surgery Lost',
  Cancelled: 'Cancelled Appointments',
};

export interface HospitalCardCounts {
  today: number;
  Scheduled: number;
  Arrived: number;
  'No Show': number;
  'Medication Done': number;
  'Follow Up': number;
  'Surgery Recommended': number;
  'Package Proposal': number;
  'Surgery Scheduled': number;
  'Surgery Completed': number;
  'Surgery Cancelled': number;
  'Surgery Lost': number;
  Cancelled: number;
}

export function getHospitalCardCounts(
  hospitalAppointments: Appointment[],
  todayDate: string
): HospitalCardCounts {
  const currentQueue = deduplicateActivePatientQueue(hospitalAppointments);
  const validBookings = currentQueue.filter(
    (a) => a.status !== 'Cancelled' && a.status !== 'Surgery Cancelled' && a.status !== 'Surgery Lost'
  );
  return {
    today: currentQueue.filter((a) => normalizeIsoDateKey(a.appointmentDate) === todayDate).length,
    Scheduled: validBookings.length,
    Arrived: currentQueue.filter((a) => hasAppointmentReachedArrived(a)).length,
    'No Show': currentQueue.filter((a) => getActualAppointmentStatus(a) === 'No Show' || a.status === 'No Show').length,
    'Medication Done': currentQueue.filter((a) => hasAppointmentReachedStage(a, 'Medication Done')).length,
    'Follow Up': currentQueue.filter((a) => getActualAppointmentStatus(a) === 'Follow Up' || a.status === 'Follow Up').length,
    'Surgery Recommended': currentQueue.filter((a) => hasAppointmentReachedStage(a, 'Surgery Recommended')).length,
    'Package Proposal': currentQueue.filter((a) => hasAppointmentReachedStage(a, 'Package Proposal')).length,
    'Surgery Scheduled': currentQueue.filter((a) => hasAppointmentReachedStage(a, 'Surgery Scheduled')).length,
    'Surgery Completed': currentQueue.filter((a) => hasAppointmentReachedStage(a, 'Surgery Completed')).length,
    'Surgery Cancelled': currentQueue.filter((a) => matchesExactCurrentStatus(a, 'Surgery Cancelled')).length,
    'Surgery Lost': currentQueue.filter((a) => matchesExactCurrentStatus(a, 'Surgery Lost')).length,
    Cancelled: currentQueue.filter((a) => a.status === 'Cancelled' || a.status === 'Surgery Cancelled').length,
  };
}

export const EXACT_STATUS_METRIC_KEYS: ReadonlySet<HospitalQueueCardFilter> = new Set([
  'Medication Done',
  'Surgery Recommended',
  'Package Proposal',
  'Surgery Scheduled',
  'Surgery Completed',
  'Surgery Cancelled',
]);

export function isExactStatusMetricKey(cardFilter: HospitalQueueCardFilter): boolean {
  return EXACT_STATUS_METRIC_KEYS.has(cardFilter);
}

export function matchesExactCurrentStatus(
  apt: Appointment,
  targetFilter: HospitalQueueCardFilter
): boolean {
  if (!apt) return false;
  const rawLower = String(apt.status || '').trim().toLowerCase();
  const actualLower = String(getActualAppointmentStatus(apt) || '').trim().toLowerCase();

  switch (targetFilter) {
    case 'Medication Done':
      return rawLower === 'medication done' || actualLower === 'medication done';
    case 'Surgery Recommended':
      return rawLower === 'surgery recommended' || actualLower === 'surgery recommended';
    case 'Package Proposal':
      return (
        rawLower === 'package proposal' ||
        rawLower === 'package done' ||
        actualLower === 'package proposal' ||
        actualLower === 'package done'
      );
    case 'Surgery Scheduled':
      return rawLower === 'surgery scheduled' || actualLower === 'surgery scheduled';
    case 'Surgery Completed':
      return rawLower === 'surgery completed' || actualLower === 'surgery completed';
    case 'Surgery Cancelled':
      return rawLower === 'surgery cancelled';
    case 'Surgery Lost':
      return rawLower === 'surgery lost' || actualLower === 'surgery lost';
    default:
      return false;
  }
}

export function filterExactStatusQueue(
  hospitalAppointments: Appointment[],
  targetFilter: HospitalQueueCardFilter
): Appointment[] {
  const currentQueue = deduplicateActivePatientQueue(hospitalAppointments);
  return currentQueue.filter((apt) => matchesExactCurrentStatus(apt, targetFilter));
}

export function filterHospitalQueue(
  hospitalAppointments: Appointment[],
  cardFilter: HospitalQueueCardFilter,
  todayDate: string,
  options?: {
    searchTerm?: string;
    dateFilter?: string;
    departmentFilter?: string;
    sourceFilter?: string;
    stageFilter?: string;
    doctorFilter?: string;
    visitTypeFilter?: string;
    allAppointmentsForVisitType?: Appointment[];
    patientsForVisitType?: Patient[];
  }
): Appointment[] {
  const q = options?.searchTerm?.trim().toLowerCase() || '';
  const dateFilter = options?.dateFilter || '';
  const departmentFilter = options?.departmentFilter || '';
  const sourceFilter = options?.sourceFilter || '';
  const stageFilter = options?.stageFilter || '';
  const doctorFilter = options?.doctorFilter || '';
  const visitTypeFilter = options?.visitTypeFilter || '';
  const currentQueue = deduplicateActivePatientQueue(hospitalAppointments);

  return currentQueue.filter((apt) => {
    if (cardFilter === 'today') {
      if (normalizeIsoDateKey(apt.appointmentDate) !== todayDate) return false;
    } else if (cardFilter === 'Scheduled') {
      if (apt.status === 'Cancelled' || apt.status === 'Surgery Cancelled' || apt.status === 'Surgery Lost') return false;
    } else if (cardFilter === 'Arrived') {
      if (!hasAppointmentReachedArrived(apt)) return false;
    } else if (cardFilter === 'No Show') {
      if (getActualAppointmentStatus(apt) !== 'No Show' && apt.status !== 'No Show') return false;
    } else if (cardFilter === 'Medication Done') {
      if (!hasAppointmentReachedStage(apt, 'Medication Done')) return false;
    } else if (cardFilter === 'Follow Up') {
      if (getActualAppointmentStatus(apt) !== 'Follow Up' && apt.status !== 'Follow Up') return false;
    } else if (cardFilter === 'Surgery Recommended') {
      if (!hasAppointmentReachedStage(apt, 'Surgery Recommended')) return false;
    } else if (cardFilter === 'Package Proposal') {
      if (!hasAppointmentReachedStage(apt, 'Package Proposal')) return false;
    } else if (cardFilter === 'Surgery Scheduled') {
      if (!hasAppointmentReachedStage(apt, 'Surgery Scheduled')) return false;
    } else if (cardFilter === 'Surgery Completed') {
      if (!hasAppointmentReachedStage(apt, 'Surgery Completed')) return false;
    } else if (cardFilter === 'Surgery Cancelled') {
      if (!matchesExactCurrentStatus(apt, 'Surgery Cancelled')) return false;
    } else if (cardFilter === 'Surgery Lost') {
      if (!matchesExactCurrentStatus(apt, 'Surgery Lost')) return false;
    } else if (cardFilter === 'Cancelled') {
      if (apt.status !== 'Cancelled' && apt.status !== 'Surgery Cancelled') return false;
    } else if (cardFilter === 'all') {
      if (apt.status === 'Cancelled') return false;
    } else {
      if (apt.status !== cardFilter) return false;
    }

    if (stageFilter && stageFilter !== 'All' && apt.status !== stageFilter) {
      return false;
    }

    if (doctorFilter && doctorFilter !== 'All' && apt.doctorName !== doctorFilter) {
      return false;
    }

    if (visitTypeFilter && visitTypeFilter !== 'All') {
      const linkedPat = options?.patientsForVisitType?.find(
        (p) => p.patientId === apt.patientId || p.mobile === apt.patientMobile
      );
      const vType = getAppointmentVisitType(
        apt,
        options?.allAppointmentsForVisitType || hospitalAppointments,
        linkedPat
      );
      if (vType !== visitTypeFilter) {
        return false;
      }
    }

    if (
      sourceFilter &&
      sourceFilter !== 'All Sources' &&
      sourceFilter !== 'All' &&
      apt.bookingSource !== sourceFilter
    ) {
      return false;
    }

    if (departmentFilter && departmentFilter !== 'All' && apt.department !== departmentFilter) {
      return false;
    }

    if (dateFilter && apt.appointmentDate !== dateFilter) {
      return false;
    }

    if (q) {
      const haystacks = [
        apt.patientName,
        apt.patientMobile,
        apt.patientId,
        apt.doctorName,
        apt.department,
      ];
      if (!haystacks.some((val) => (val || '').toLowerCase().includes(q))) {
        return false;
      }
    }

    return true;
  });
}

export interface TrendPoint {
  date: string;
  dayShort: string;
  dateShort: string;
  count: number;
  isToday: boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function computeAppointmentTrend(
  hospitalAppointments: Appointment[],
  todayDate: string,
  days = 7
): TrendPoint[] {
  const safeDays = Math.max(2, days);
  const countsByDate = new Map<string, number>();
  for (const apt of hospitalAppointments) {
    countsByDate.set(apt.appointmentDate, (countsByDate.get(apt.appointmentDate) || 0) + 1);
  }

  const [y, m, d] = todayDate.split('-').map(Number);
  const anchorUtc = Date.UTC(y || 2026, (m || 1) - 1, d || 1);
  const points: TrendPoint[] = [];

  for (let offset = safeDays - 1; offset >= 0; offset--) {
    const dt = new Date(anchorUtc - offset * 86400000);
    const iso = dt.toISOString().split('T')[0];
    const dayShort = WEEKDAYS[dt.getUTCDay()];
    const dateShort = `${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]}`;
    points.push({
      date: iso,
      dayShort,
      dateShort,
      count: countsByDate.get(iso) || 0,
      isToday: iso === todayDate,
    });
  }

  return points;
}

export interface StatusBreakdownResult {
  total: number;
  arrivedCount: number;
  scheduledCount: number;
  othersCount: number;
  arrivedPct: number;
  scheduledPct: number;
  othersPct: number;
  primaryPct: number;
  primaryLabel: string;
}

export function computeStatusBreakdown(hospitalAppointments: Appointment[]): StatusBreakdownResult {
  const total = hospitalAppointments.length;
  if (total === 0) {
    return {
      total: 0,
      arrivedCount: 0,
      scheduledCount: 0,
      othersCount: 0,
      arrivedPct: 0,
      scheduledPct: 0,
      othersPct: 0,
      primaryPct: 0,
      primaryLabel: 'No Data',
    };
  }

  const arrivedCount = hospitalAppointments.filter((a) => a.status === 'Arrived').length;
  const scheduledCount = hospitalAppointments.filter((a) => a.status === 'Scheduled').length;
  const othersCount = Math.max(0, total - arrivedCount - scheduledCount);

  const arrivedPct = Math.round((arrivedCount / total) * 100);
  const scheduledPct = Math.round((scheduledCount / total) * 100);
  const othersPct = Math.max(0, 100 - arrivedPct - scheduledPct);

  const primaryPct = arrivedCount > 0 ? arrivedPct : scheduledCount > 0 ? scheduledPct : othersPct;
  const primaryLabel =
    arrivedCount > 0 ? 'Arrived' : scheduledCount > 0 ? 'Scheduled' : 'In Care / Done';

  return {
    total,
    arrivedCount,
    scheduledCount,
    othersCount,
    arrivedPct,
    scheduledPct,
    othersPct,
    primaryPct,
    primaryLabel,
  };
}

export function getPatientInitials(name: string): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'PT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const PASTEL_AVATAR_STYLES = [
  'bg-[#e8ddf8] text-[#593a88]',
  'bg-[#d3f3e9] text-[#146c54]',
  'bg-[#dbeafe] text-[#1e40af]',
  'bg-[#fce7f3] text-[#9d174d]',
  'bg-[#fef3c7] text-[#92400e]',
];

export function getPatientAvatarClasses(name: string): string {
  const clean = (name || '').trim();
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return PASTEL_AVATAR_STYLES[hash % PASTEL_AVATAR_STYLES.length];
}

export const STAGE_DEFAULT_REVENUE: Record<string, number> = {
  Arrived: 50,
  'Not Arrived': 0,
  'No Show': 0,
  'Medication Done': 220,
  'Package Proposal': 350,
  'Surgery Recommended': 0,
  'Surgery Scheduled': 1200,
  'Follow-Up Surgery': 250,
  'Surgery Lost': 0,
  'Surgery Cancelled': 0,
  'Surgery Completed': 3500,
  Scheduled: 0,
  'Follow Up': 100,
  Revisit: 120,
};

export function getAppointmentRevenue(apt: Appointment): number {
  if (
    apt.status === 'Cancelled' ||
    apt.status === 'Surgery Lost' ||
    apt.status === 'Surgery Cancelled' ||
    apt.status === 'Not Arrived' ||
    apt.status === 'No Show'
  ) {
    return 0;
  }
  if (
    apt.status === 'Surgery Completed' &&
    typeof apt.finalSurgeryAmount === 'number' &&
    !Number.isNaN(apt.finalSurgeryAmount) &&
    apt.finalSurgeryAmount >= 0
  ) {
    return apt.finalSurgeryAmount;
  }
  if (typeof apt.revenue === 'number' && !Number.isNaN(apt.revenue) && apt.revenue >= 0) {
    return apt.revenue;
  }
  return STAGE_DEFAULT_REVENUE[apt.status] ?? 0;
}

export interface SurgeryFinancialSummary {
  budgetedCount: number;
  totalSurgeryBudget: number;
  completedCount: number;
  totalFinalSurgeryAmount: number;
}

export interface LeadStatusSummary {
  totalLeads: number;
  closedLeads: number;
  openLeads: number;
  surgeryCancelledCount: number;
  packageProposalCount: number;
  totalPackageAmount: number;
}

export function computeLeadStatusSummary(appointments: Appointment[]): LeadStatusSummary {
  let closedLeads = 0;
  let openLeads = 0;
  let surgeryCancelledCount = 0;
  let packageProposalCount = 0;
  let totalPackageAmount = 0;

  for (const apt of appointments) {
    if (getLeadStatus(apt) === 'Closed') {
      closedLeads += 1;
    } else {
      openLeads += 1;
    }
    if (apt.status === 'Surgery Cancelled') {
      surgeryCancelledCount += 1;
    }
    const pkgAmt = apt.packageAmount ?? apt.surgeryBudget;
    if (typeof pkgAmt === 'number' && !Number.isNaN(pkgAmt) && pkgAmt >= 0) {
      packageProposalCount += 1;
      totalPackageAmount += pkgAmt;
    }
  }

  return {
    totalLeads: appointments.length,
    closedLeads,
    openLeads,
    surgeryCancelledCount,
    packageProposalCount,
    totalPackageAmount,
  };
}

export function computeSurgeryFinancialSummary(
  appointments: Appointment[]
): SurgeryFinancialSummary {
  let budgetedCount = 0;
  let totalSurgeryBudget = 0;
  let completedCount = 0;
  let totalFinalSurgeryAmount = 0;

  for (const apt of appointments) {
    const effectiveBudget = apt.packageAmount ?? apt.surgeryBudget;
    if (
      typeof effectiveBudget === 'number' &&
      !Number.isNaN(effectiveBudget) &&
      effectiveBudget >= 0
    ) {
      budgetedCount += 1;
      totalSurgeryBudget += effectiveBudget;
    }
    if (
      typeof apt.finalSurgeryAmount === 'number' &&
      !Number.isNaN(apt.finalSurgeryAmount) &&
      apt.finalSurgeryAmount >= 0
    ) {
      completedCount += 1;
      totalFinalSurgeryAmount += apt.finalSurgeryAmount;
    }
  }

  return {
    budgetedCount,
    totalSurgeryBudget,
    completedCount,
    totalFinalSurgeryAmount,
  };
}

export interface WorkflowStageMetric {
  status: string;
  count: number;
  pct: number;
  isRevenueStage: boolean;
  revenue: number;
}

export interface ClinicalWorkflowReport {
  stages: WorkflowStageMetric[];
  totalPatients: number;
  totalRevenue: number;
}

export function computeClinicalWorkflowReport(
  appointments: Appointment[]
): ClinicalWorkflowReport {
  const totalPatients = appointments.length;
  let totalRevenue = 0;

  const stages: WorkflowStageMetric[] = STATUS_LIST.map((status) => {
    const matching = appointments.filter((a) => a.status === status);
    const count = matching.length;
    const pct = totalPatients > 0 ? Math.round((count / totalPatients) * 100) : 0;
    const revenue = matching.reduce((sum, apt) => sum + getAppointmentRevenue(apt), 0);
    const isRevenueStage = (STAGE_DEFAULT_REVENUE[status] ?? 0) > 0 || revenue > 0;
    totalRevenue += revenue;

    return {
      status,
      count,
      pct,
      isRevenueStage,
      revenue,
    };
  });

  return {
    stages,
    totalPatients,
    totalRevenue,
  };
}

export interface DepartmentVolumeMetric {
  department: string;
  totalPatients: number;
  pct: number;
}

export function computeDepartmentVolumeReport(
  appointments: Appointment[]
): DepartmentVolumeMetric[] {
  const counts = new Map<string, number>();
  for (const apt of appointments) {
    const dept = (apt.department || 'General').trim() || 'General';
    counts.set(dept, (counts.get(dept) || 0) + 1);
  }

  const total = appointments.length;
  return Array.from(counts.entries())
    .map(([department, totalPatients]) => ({
      department,
      totalPatients,
      pct: total > 0 ? Math.round((totalPatients / total) * 100) : 0,
    }))
    .sort((a, b) => b.totalPatients - a.totalPatients || a.department.localeCompare(b.department));
}

export interface DoctorVolumeMetric {
  doctorName: string;
  department: string;
  totalPatients: number;
  pct: number;
}

export function computeDoctorVolumeReport(
  appointments: Appointment[],
  doctors: Doctor[] = [],
  scopedHospitalId?: string
): DoctorVolumeMetric[] {
  const doctorMap = new Map<string, { department: string; totalPatients: number }>();

  const scopedDoctors = scopedHospitalId
    ? doctors.filter((d) => d.hospitalId === scopedHospitalId)
    : doctors;

  for (const doc of scopedDoctors) {
    doctorMap.set(doc.name, { department: doc.department, totalPatients: 0 });
  }

  for (const apt of appointments) {
    const docName = (apt.doctorName || 'Unassigned').trim() || 'Unassigned';
    const existing = doctorMap.get(docName);
    if (existing) {
      existing.totalPatients += 1;
      if (!existing.department && apt.department) {
        existing.department = apt.department;
      }
    } else {
      doctorMap.set(docName, {
        department: apt.department || 'General',
        totalPatients: 1,
      });
    }
  }

  const total = appointments.length;
  return Array.from(doctorMap.entries())
    .map(([doctorName, info]) => ({
      doctorName,
      department: info.department,
      totalPatients: info.totalPatients,
      pct: total > 0 ? Math.round((info.totalPatients / total) * 100) : 0,
    }))
    .sort((a, b) => b.totalPatients - a.totalPatients || a.doctorName.localeCompare(b.doctorName));
}

export function formatCurrency(amount: number): string {
  const hasCents = Math.abs(amount % 1) > 0.001;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(amount);
}

export function getLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeIsoDateKey(val?: string | null): string {
  const raw = String(val || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return raw;
  }
  const isoTimestampMatch = /^(\d{4})-(\d{2})-(\d{2})[T\s]/.exec(raw);
  if (isoTimestampMatch) {
    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) {
        return getLocalIsoDate(parsed);
      }
    }
    return `${isoTimestampMatch[1]}-${isoTimestampMatch[2]}-${isoTimestampMatch[3]}`;
  }
  const ymdSlash = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(raw);
  if (ymdSlash) {
    return `${ymdSlash[1]}-${ymdSlash[2]}-${ymdSlash[3]}`;
  }
  const dmyMatch = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(raw);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    const year = dmyMatch[3];
    let day = first;
    let month = second;
    if (month > 12 && day <= 12) {
      day = second;
      month = first;
    }
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return getLocalIsoDate(parsed);
  }
  return '';
}

export const FRONT_DESK_STAGE_STATUS_OPTIONS = [
  'Scheduled',
  'Arrived',
  'Medication Done',
  'Package Proposal',
  'Surgery Recommended',
  'Surgery Scheduled',
  'Follow Up',
  'Follow-Up Surgery',
  'Surgery Completed',
  'Surgery Cancelled',
  'No Show',
  'Not Arrived',
] as const;

export function shiftLocalIsoDate(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!match) {
    const base = new Date();
    base.setDate(base.getDate() + deltaDays);
    return getLocalIsoDate(base);
  }
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]) + deltaDays;
  return getLocalIsoDate(new Date(y, m, d));
}

export interface DateRangeBounds {
  startDate: string;
  endDate: string;
}

export function resolveDateRangeBounds(
  preset: DateRangePreset,
  todayIso: string = getLocalIsoDate(),
  customStart = '',
  customEnd = ''
): DateRangeBounds | null {
  if (preset === 'all') return null;
  if (preset === 'today') {
    return { startDate: todayIso, endDate: todayIso };
  }
  if (preset === 'yesterday') {
    const yesterday = shiftLocalIsoDate(todayIso, -1);
    return { startDate: yesterday, endDate: yesterday };
  }
  if (preset === 'last_7_days') {
    return { startDate: shiftLocalIsoDate(todayIso, -6), endDate: todayIso };
  }
  if (preset === 'last_30_days') {
    return { startDate: shiftLocalIsoDate(todayIso, -29), endDate: todayIso };
  }
  if (preset === 'this_month') {
    const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(todayIso || '').trim());
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const monthEnd = getLocalIsoDate(new Date(y, m, 0));
      return { startDate: `${match[1]}-${match[2]}-01`, endDate: monthEnd };
    }
    return { startDate: `${todayIso.slice(0, 7)}-01`, endDate: todayIso };
  }
  const start = normalizeIsoDateKey(customStart);
  const end = normalizeIsoDateKey(customEnd);
  if (!start && !end) return null;
  if (start && end && start > end) {
    return { startDate: end, endDate: start };
  }
  return { startDate: start, endDate: end };
}

export function matchesDateRange(
  targetDate: string | undefined,
  bounds: DateRangeBounds | null
): boolean {
  if (!bounds) return true;
  const start = normalizeIsoDateKey(bounds.startDate);
  const end = normalizeIsoDateKey(bounds.endDate);
  if (!start && !end) return true;
  const clean = normalizeIsoDateKey(targetDate);
  if (!clean) return false;
  const [effectiveStart, effectiveEnd] =
    start && end && start > end ? [end, start] : [start, end];
  if (effectiveStart && clean < effectiveStart) return false;
  if (effectiveEnd && clean > effectiveEnd) return false;
  return true;
}

export function filterAppointmentsByDateRange(
  appointments: Appointment[],
  startDate?: string,
  endDate?: string
): Appointment[] {
  const cleanStart = normalizeIsoDateKey(startDate);
  const cleanEnd = normalizeIsoDateKey(endDate);
  if (!cleanStart && !cleanEnd) {
    return appointments;
  }

  const [effectiveStart, effectiveEnd] =
    cleanStart && cleanEnd && cleanStart > cleanEnd
      ? [cleanEnd, cleanStart]
      : [cleanStart, cleanEnd];

  return appointments.filter((apt) => {
    const targetDate = normalizeIsoDateKey(apt.appointmentDate || resolveBookingDate(apt));
    if (!targetDate) return false;
    if (effectiveStart && targetDate < effectiveStart) return false;
    if (effectiveEnd && targetDate > effectiveEnd) return false;
    return true;
  });
}

export function getConfirmationStatus(apt: Appointment): ConfirmationStatus {
  const val = apt.confirmationStatus;
  if (
    val === 'Pending Confirmation' ||
    val === 'Confirmed' ||
    val === 'Not Confirmed' ||
    val === 'Rescheduled' ||
    val === 'RNR'
  ) {
    return val;
  }
  return 'Pending Confirmation';
}

export function parseAppointmentDateTimeMs(
  appointmentDate: string,
  appointmentTime: string
): number | null {
  if (!appointmentDate || !appointmentTime) return null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(appointmentDate.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(appointmentTime.trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]) - 1;
  const day = Number(dateMatch[3]);
  let hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const period = timeMatch[3].toUpperCase();

  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;

  return new Date(year, month, day, hour, minute, 0, 0).getTime();
}

export function formatMinutesTo12Hour(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(normalized / 60);
  const minute = normalized % 60;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${period}`;
}

export function getAppointmentTimeMinutes(appointmentTime: string): number {
  const raw = (appointmentTime || '').trim();
  if (!raw) return -1;

  const ampmMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i.exec(raw);
  if (ampmMatch) {
    let hour = Number(ampmMatch[1]);
    const minute = Number(ampmMatch[2]);
    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return -1;
    const period = ampmMatch[4].toUpperCase();
    if (period === 'PM' && hour !== 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    return hour * 60 + minute;
  }

  const h24Match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
  if (h24Match) {
    const hour = Number(h24Match[1]);
    const minute = Number(h24Match[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return -1;
    return hour * 60 + minute;
  }

  return -1;
}

export function formatElapsedSince(
  appointmentDate: string,
  appointmentTime: string,
  now: Date = new Date()
): { isPast: boolean; elapsedMinutes: number; label: string } {
  const scheduledMs = parseAppointmentDateTimeMs(appointmentDate, appointmentTime);
  if (scheduledMs === null) {
    return { isPast: false, elapsedMinutes: 0, label: 'Scheduled' };
  }
  const diffMs = now.getTime() - scheduledMs;
  const elapsedMinutes = Math.floor(diffMs / 60000);
  if (elapsedMinutes < 1) {
    return { isPast: false, elapsedMinutes: 0, label: 'Upcoming' };
  }
  const hours = Math.floor(elapsedMinutes / 60);
  const mins = elapsedMinutes % 60;
  const label =
    hours > 0
      ? mins > 0
        ? `${hours}h ${mins}m overdue`
        : `${hours}h overdue`
      : `${mins} min overdue`;
  return { isPast: true, elapsedMinutes, label };
}

export interface TodayConfirmationSummary {
  totalToday: number;
  confirmed: number;
  pending: number;
  notConfirmed: number;
  rescheduled: number;
}

export function computeTodayConfirmationSummary(
  appointments: Appointment[],
  todayDate: string
): TodayConfirmationSummary {
  const todaysActive = appointments.filter(
    (a) =>
      a.appointmentDate === todayDate &&
      a.status !== 'Cancelled' &&
      a.status !== 'Not Arrived'
  );

  const confirmed = todaysActive.filter(
    (a) => getConfirmationStatus(a) === 'Confirmed'
  ).length;
  const notConfirmed = todaysActive.filter(
    (a) => a.status === 'Scheduled' && getConfirmationStatus(a) === 'Not Confirmed'
  ).length;
  const pending = todaysActive.filter(
    (a) =>
      a.status === 'Scheduled' &&
      (getConfirmationStatus(a) === 'Pending Confirmation' ||
        getConfirmationStatus(a) === 'Not Confirmed' ||
        getConfirmationStatus(a) === 'RNR')
  ).length;
  const rescheduled = appointments.filter(
    (a) =>
      a.status !== 'Cancelled' &&
      a.status !== 'Not Arrived' &&
      getConfirmationStatus(a) === 'Rescheduled' &&
      (a.appointmentDate === todayDate || a.rescheduledFrom?.date === todayDate)
  ).length;

  return {
    totalToday: todaysActive.length,
    confirmed,
    pending,
    notConfirmed,
    rescheduled,
  };
}

export function getTodayConfirmationQueue(
  appointments: Appointment[],
  todayDate: string
): Appointment[] {
  const priority: Record<ConfirmationStatus, number> = {
    'Pending Confirmation': 0,
    Call: 1,
    RNR: 1,
    'Not Confirmed': 2,
    Rescheduled: 3,
    Confirmed: 4,
  };

  return appointments
    .filter(
      (a) =>
        a.appointmentDate === todayDate &&
        a.status === 'Scheduled'
    )
    .sort((a, b) => {
      const pDiff = priority[getConfirmationStatus(a)] - priority[getConfirmationStatus(b)];
      if (pDiff !== 0) return pDiff;
      return getAppointmentTimeMinutes(a.appointmentTime) - getAppointmentTimeMinutes(b.appointmentTime);
    });
}

export function getTodayPendingConfirmations(
  appointments: Appointment[],
  todayDate: string
): Appointment[] {
  const priority: Record<ConfirmationStatus, number> = {
    'Pending Confirmation': 0,
    Call: 1,
    RNR: 1,
    'Not Confirmed': 2,
    Rescheduled: 3,
    Confirmed: 4,
  };

  return appointments
    .filter((a) => {
      if (a.appointmentDate !== todayDate) return false;
      if (a.status !== 'Scheduled') return false;
      const conf = getConfirmationStatus(a);
      return (
        conf === 'Pending Confirmation' ||
        conf === 'Not Confirmed' ||
        conf === 'RNR' ||
        conf === 'Call'
      );
    })
    .sort((a, b) => {
      const pDiff = priority[getConfirmationStatus(a)] - priority[getConfirmationStatus(b)];
      if (pDiff !== 0) return pDiff;
      return getAppointmentTimeMinutes(a.appointmentTime) - getAppointmentTimeMinutes(b.appointmentTime);
    });
}

export function isPendingFollowUpLead(apt: Appointment, todayDate: string): boolean {
  if (apt.status !== 'Scheduled') return false;
  if (isOpdRegisteredAppointment(apt)) return false;
  if (apt.appointmentDate < todayDate) return false;
  const conf = getConfirmationStatus(apt);
  return (
    conf === 'Pending Confirmation' ||
    conf === 'Not Confirmed' ||
    conf === 'RNR' ||
    conf === 'Call'
  );
}

export function getPendingFollowUpAppointments(
  appointments: Appointment[],
  todayDate: string
): Appointment[] {
  const priority: Record<ConfirmationStatus, number> = {
    'Pending Confirmation': 0,
    Call: 1,
    RNR: 1,
    'Not Confirmed': 2,
    Rescheduled: 3,
    Confirmed: 4,
  };

  return deduplicateActivePatientQueue(appointments)
    .filter((a) => isPendingFollowUpLead(a, todayDate))
    .sort((a, b) => {
      const aToday = a.appointmentDate === todayDate ? 0 : 1;
      const bToday = b.appointmentDate === todayDate ? 0 : 1;
      if (aToday !== bToday) return aToday - bToday;
      const pDiff = priority[getConfirmationStatus(a)] - priority[getConfirmationStatus(b)];
      if (pDiff !== 0) return pDiff;
      if (a.appointmentDate !== b.appointmentDate) {
        return a.appointmentDate.localeCompare(b.appointmentDate);
      }
      return getAppointmentTimeMinutes(a.appointmentTime) - getAppointmentTimeMinutes(b.appointmentTime);
    });
}

export function getPendingConfirmationBadgeCount(
  appointments: Appointment[],
  todayDate: string
): number {
  return deduplicateActivePatientQueue(appointments).filter((a) =>
    isPendingFollowUpLead(a, todayDate)
  ).length;
}

export interface PendingArrivalAlertItem {
  appointment: Appointment;
  confirmationStatus: ConfirmationStatus;
  elapsedMinutes: number;
  elapsedLabel: string;
}

export function getPendingArrivalAlerts(
  appointments: Appointment[],
  todayDate: string,
  now: Date = new Date()
): PendingArrivalAlertItem[] {
  const alerts: PendingArrivalAlertItem[] = [];

  for (const apt of appointments) {
    if (apt.appointmentDate !== todayDate) continue;
    if (apt.status !== 'Scheduled') continue;
    const elapsed = formatElapsedSince(apt.appointmentDate, apt.appointmentTime, now);
    if (!elapsed.isPast) continue;

    alerts.push({
      appointment: apt,
      confirmationStatus: getConfirmationStatus(apt),
      elapsedMinutes: elapsed.elapsedMinutes,
      elapsedLabel: elapsed.label,
    });
  }

  return alerts.sort((a, b) => b.elapsedMinutes - a.elapsedMinutes);
}

export function validateRescheduleForm(
  appointment: Appointment,
  nextDate: string,
  nextTime: string,
  _existingAppointments: Appointment[] = []
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!nextDate) {
    errors.appointmentDate = 'Please select a new appointment date.';
  }
  if (!nextTime) {
    errors.appointmentTime = 'Please select an available time slot.';
  }
  if (
    nextDate &&
    nextTime &&
    nextDate === appointment.appointmentDate &&
    nextTime === appointment.appointmentTime
  ) {
    errors.appointmentTime = 'Select a different date or time slot to reschedule.';
  }
  return errors;
}

export function validateActionNote(note: string, emptyMessage: string): string {
  if (!note || !note.trim()) {
    return emptyMessage;
  }
  return '';
}

const DEFAULT_DOCTOR_DAYS: WeekDay[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ISO_WEEKDAYS: WeekDay[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function getDoctorAvailabilityStatus(doctor: Doctor): DoctorAvailabilityStatus {
  return doctor.availabilityStatus === 'On Leave' ? 'On Leave' : 'Available';
}

export function sortDoctorScheduleSlots(slots: DoctorScheduleSlot[]): DoctorScheduleSlot[] {
  const dayOrder = new Map<WeekDay, number>(WEEK_DAYS.map((d, i) => [d, i]));
  return [...slots].sort((a, b) => {
    const dDiff = (dayOrder.get(a.day) ?? 99) - (dayOrder.get(b.day) ?? 99);
    if (dDiff !== 0) return dDiff;
    return getAppointmentTimeMinutes(a.startTime) - getAppointmentTimeMinutes(b.startTime);
  });
}

export function getDoctorAvailabilitySchedule(doctor: Doctor): DoctorScheduleSlot[] {
  if (Array.isArray(doctor.availability)) {
    return sortDoctorScheduleSlots(doctor.availability);
  }
  return DEFAULT_DOCTOR_DAYS.map((day) => ({
    id: `default-${doctor.id}-${day.toLowerCase()}`,
    day,
    startTime: '09:00 AM',
    endTime: '05:00 PM',
  }));
}

export function getWeekdayFromIsoDate(isoDate: string): WeekDay | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return ISO_WEEKDAYS[dt.getUTCDay()] ?? null;
}

export function validateDoctorScheduleEntry(
  candidate: { day: WeekDay; startTime: string; endTime: string },
  existingSlots: DoctorScheduleSlot[],
  editingSlotId?: string
): string {
  if (!WEEK_DAYS.includes(candidate.day)) {
    return 'Select a valid day of the week.';
  }
  const startMins = getAppointmentTimeMinutes(candidate.startTime);
  const endMins = getAppointmentTimeMinutes(candidate.endTime);
  if (
    !candidate.startTime ||
    !candidate.endTime ||
    startMins < 0 ||
    endMins < 0 ||
    startMins >= endMins
  ) {
    return 'End time must be later than start time.';
  }

  for (const existing of existingSlots) {
    if (editingSlotId && existing.id === editingSlotId) continue;
    if (existing.day !== candidate.day) continue;

    if (
      existing.startTime === candidate.startTime &&
      existing.endTime === candidate.endTime
    ) {
      return `Duplicate availability entry: ${candidate.day} (${candidate.startTime} – ${candidate.endTime}) already exists.`;
    }

    const existingStart = getAppointmentTimeMinutes(existing.startTime);
    const existingEnd = getAppointmentTimeMinutes(existing.endTime);
    if (startMins < existingEnd && endMins > existingStart) {
      return `Time range overlaps with existing ${existing.day} schedule (${existing.startTime} – ${existing.endTime}).`;
    }
  }

  return '';
}

export const WEEKDAY_FULL_NAMES: Record<WeekDay, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
};

export function getDoctorLongLeaves(doctor: Doctor): DoctorLongLeave[] {
  if (!Array.isArray(doctor.longLeaves)) return [];
  return [...doctor.longLeaves].sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function getActiveLongLeaveForDate(
  doctor: Doctor | undefined,
  isoDate: string
): DoctorLongLeave | null {
  if (!doctor || !isoDate) return null;
  const leaves = getDoctorLongLeaves(doctor);
  return (
    leaves.find(
      (leave) =>
        leave.startDate &&
        leave.endDate &&
        isoDate >= leave.startDate &&
        isoDate <= leave.endDate
    ) || null
  );
}

export function validateLongLeaveEntry(
  candidate: { startDate: string; endDate: string; reason: string },
  existingLeaves: DoctorLongLeave[] = [],
  editingLeaveId?: string
): string {
  const start = (candidate.startDate || '').trim();
  const end = (candidate.endDate || '').trim();
  const reason = (candidate.reason || '').trim();

  if (!start) return 'Leave start date is required.';
  if (!end) return 'Leave end date is required.';
  if (end < start) return 'Leave end date cannot be earlier than start date.';
  if (!reason) return 'Please provide a reason for the long leave.';

  for (const existing of existingLeaves) {
    if (editingLeaveId && existing.id === editingLeaveId) continue;
    if (start <= existing.endDate && end >= existing.startDate) {
      return `Overlaps with existing long leave (${existing.startDate} to ${existing.endDate}).`;
    }
  }

  return '';
}

export function validateDoctorAvailabilityUpdate(
  status: DoctorAvailabilityStatus,
  schedules: DoctorScheduleSlot[],
  longLeaves: DoctorLongLeave[] = []
): string {
  if (status === 'Available' && schedules.length === 0) {
    return 'Add at least one availability schedule or set status to On Leave.';
  }

  for (let i = 0; i < schedules.length; i++) {
    const current = schedules[i];
    const prior = schedules.slice(0, i);
    const err = validateDoctorScheduleEntry(
      { day: current.day, startTime: current.startTime, endTime: current.endTime },
      prior
    );
    if (err) return err;
  }

  for (let i = 0; i < longLeaves.length; i++) {
    const current = longLeaves[i];
    const prior = longLeaves.slice(0, i);
    const err = validateLongLeaveEntry(current, prior);
    if (err) return err;
  }

  return '';
}

export function getAvailableTimeSlotsForDoctor(
  doctor: Doctor | undefined,
  appointmentDate: string,
  _allTimeSlots?: readonly string[]
): string[] {
  if (!doctor) return [];
  if (getDoctorAvailabilityStatus(doctor) === 'On Leave') return [];
  if (appointmentDate && getActiveLongLeaveForDate(doctor, appointmentDate)) {
    return [];
  }

  const weekday = getWeekdayFromIsoDate(appointmentDate);
  if (!weekday) return [];

  const daySchedules = getDoctorAvailabilitySchedule(doctor).filter(
    (s) => s.day === weekday
  );
  if (daySchedules.length === 0) return [];

  const matchedSet = new Set<string>();
  const docBreakStart = doctor.breakStart ? getAppointmentTimeMinutes(doctor.breakStart) : -1;
  const docBreakEnd = doctor.breakEnd ? getAppointmentTimeMinutes(doctor.breakEnd) : -1;

  for (const s of daySchedules) {
    const sStart = getAppointmentTimeMinutes(s.startTime);
    const sEnd = getAppointmentTimeMinutes(s.endTime);
    if (sStart < 0 || sEnd < 0 || sStart > sEnd) continue;

    const rawDuration = Number(
      s.slotDuration ??
        s.consultationDuration ??
        s.intervalMinutes ??
        doctor.slotDuration ??
        doctor.consultationDuration ??
        doctor.intervalMinutes
    );
    const stepMinutes =
      Number.isFinite(rawDuration) && rawDuration >= 5 && rawDuration <= 240
        ? Math.round(rawDuration)
        : 30;

    const slotBreakStart = s.breakStart ? getAppointmentTimeMinutes(s.breakStart) : docBreakStart;
    const slotBreakEnd = s.breakEnd ? getAppointmentTimeMinutes(s.breakEnd) : docBreakEnd;
    const hasBreak = slotBreakStart >= 0 && slotBreakEnd > slotBreakStart;

    for (let mins = sStart; mins <= sEnd; mins += stepMinutes) {
      if (hasBreak && mins >= slotBreakStart && mins < slotBreakEnd) {
        continue;
      }
      matchedSet.add(formatMinutesTo12Hour(mins));
    }
  }

  return Array.from(matchedSet).sort(
    (a, b) => getAppointmentTimeMinutes(a) - getAppointmentTimeMinutes(b)
  );
}

export function isTimeWithinDoctorAvailability(
  doctor: Doctor | undefined,
  appointmentDate: string,
  appointmentTime: string
): boolean {
  if (!doctor) return true;
  if (getDoctorAvailabilityStatus(doctor) === 'On Leave') return false;
  if (appointmentDate && getActiveLongLeaveForDate(doctor, appointmentDate)) {
    return false;
  }

  const weekday = getWeekdayFromIsoDate(appointmentDate);
  if (!weekday) return false;

  const daySchedules = getDoctorAvailabilitySchedule(doctor).filter(
    (s) => s.day === weekday
  );
  if (daySchedules.length === 0) return false;

  const targetMins = getAppointmentTimeMinutes(appointmentTime);
  if (targetMins < 0) return false;

  const docBreakStart = doctor.breakStart ? getAppointmentTimeMinutes(doctor.breakStart) : -1;
  const docBreakEnd = doctor.breakEnd ? getAppointmentTimeMinutes(doctor.breakEnd) : -1;

  return daySchedules.some((s) => {
    const sStart = getAppointmentTimeMinutes(s.startTime);
    const sEnd = getAppointmentTimeMinutes(s.endTime);
    if (sStart < 0 || sEnd < 0 || targetMins < sStart || targetMins > sEnd) {
      return false;
    }
    const slotBreakStart = s.breakStart ? getAppointmentTimeMinutes(s.breakStart) : docBreakStart;
    const slotBreakEnd = s.breakEnd ? getAppointmentTimeMinutes(s.breakEnd) : docBreakEnd;
    if (
      slotBreakStart >= 0 &&
      slotBreakEnd > slotBreakStart &&
      targetMins >= slotBreakStart &&
      targetMins < slotBreakEnd
    ) {
      return false;
    }
    return true;
  });
}

function formatDayGroupLabel(days: WeekDay[]): string {
  if (days.length === 0) return '';
  if (days.length === 1) return days[0];
  const indices = days.map((d) => WEEK_DAYS.indexOf(d));
  const isContiguous = indices.every((idx, i) => i === 0 || idx === indices[i - 1] + 1);
  if (isContiguous && days.length >= 3) {
    return `${days[0]} – ${days[days.length - 1]}`;
  }
  return days.join(', ');
}

export function formatDoctorAvailabilityLines(doctor: Doctor): string[] {
  const status = getDoctorAvailabilityStatus(doctor);
  const schedule = getDoctorAvailabilitySchedule(doctor);
  const leaves = getDoctorLongLeaves(doctor);

  if (status === 'On Leave') {
    if (leaves.length > 0) {
      return [
        'Currently On Leave',
        ...leaves.map((l) => `Leave: ${l.startDate} to ${l.endDate}`),
      ];
    }
    return ['Currently On Leave'];
  }
  if (schedule.length === 0) {
    return ['No active timings'];
  }

  const byTimeRange = new Map<string, WeekDay[]>();
  for (const slot of schedule) {
    const sStart = getAppointmentTimeMinutes(slot.startTime);
    const sEnd = getAppointmentTimeMinutes(slot.endTime);
    const startLabel = sStart >= 0 ? formatMinutesTo12Hour(sStart) : slot.startTime;
    const endLabel = sEnd >= 0 ? formatMinutesTo12Hour(sEnd) : slot.endTime;
    const bStartRaw = slot.breakStart || doctor.breakStart;
    const bEndRaw = slot.breakEnd || doctor.breakEnd;
    const bStart = bStartRaw ? getAppointmentTimeMinutes(bStartRaw) : -1;
    const bEnd = bEndRaw ? getAppointmentTimeMinutes(bEndRaw) : -1;
    const breakSuffix =
      bStart >= 0 && bEnd > bStart
        ? ` (Break ${formatMinutesTo12Hour(bStart)} – ${formatMinutesTo12Hour(bEnd)})`
        : '';
    const key = `${startLabel} – ${endLabel}${breakSuffix}`;
    const list = byTimeRange.get(key) || [];
    if (!list.includes(slot.day)) list.push(slot.day);
    byTimeRange.set(key, list);
  }

  const lines = Array.from(byTimeRange.entries()).map(
    ([timeRange, days]) => `${formatDayGroupLabel(days)} · ${timeRange}`
  );
  for (const leave of leaves) {
    lines.push(`Long Leave: ${leave.startDate} to ${leave.endDate}`);
  }
  return lines;
}

export function formatDoctorAvailabilitySummary(doctor: Doctor): string {
  if (getDoctorAvailabilityStatus(doctor) === 'On Leave') {
    return 'On Leave';
  }
  return formatDoctorAvailabilityLines(doctor).join(' | ');
}

export interface OpdRegistryFilters {
  hospitalId?: string;
  dateFilter?: string;
  searchTerm?: string;
  statusFilter?: string;
  doctorFilter?: string;
  visitTypeFilter?: string;
}

export function filterOpdRegistryAppointments(
  appointments: Appointment[],
  filters: OpdRegistryFilters,
  allAppointmentsForVisitType: Appointment[] = appointments,
  patients: Patient[] = []
): Appointment[] {
  const q = (filters.searchTerm || '').trim().toLowerCase();

  return appointments
    .filter((apt) => {
      if (filters.hospitalId && apt.hospitalId !== filters.hospitalId) return false;
      if (!isOpdRegisteredAppointment(apt)) return false;

      if (filters.dateFilter && getOpdArrivalDate(apt) !== filters.dateFilter) {
        return false;
      }

      if (filters.statusFilter && filters.statusFilter !== 'All') {
        const actual = getActualAppointmentStatus(apt);
        if (apt.status !== filters.statusFilter && actual !== filters.statusFilter) {
          return false;
        }
      }

      if (filters.doctorFilter && filters.doctorFilter !== 'All' && apt.doctorName !== filters.doctorFilter) {
        return false;
      }

      if (filters.visitTypeFilter && filters.visitTypeFilter !== 'All') {
        const linkedPat =
          patients.find(
            (p) =>
              (apt.patientId && p.patientId === apt.patientId) ||
              normalizeMobileKey(p.mobile) === normalizeMobileKey(apt.patientMobile)
          ) || null;
        if (
          getAppointmentVisitType(apt, allAppointmentsForVisitType, linkedPat) !==
          filters.visitTypeFilter
        ) {
          return false;
        }
      }

      if (q) {
        const linkedPat =
          patients.find(
            (p) =>
              (apt.patientId && p.patientId === apt.patientId) ||
              normalizeMobileKey(p.mobile) === normalizeMobileKey(apt.patientMobile)
          ) || null;
        const assignedPatientId = getRegisteredPatientId(apt, linkedPat, allAppointmentsForVisitType);
        const fields = [
          apt.patientName,
          apt.patientMobile,
          assignedPatientId,
          apt.patientId,
          linkedPat?.caseNumber,
          linkedPat?.patientId,
          apt.chiefComplaint,
          apt.doctorName,
          apt.department,
          apt.occupation,
          apt.insuranceCompany,
          apt.bookingSource,
          apt.sourceDetails,
        ];
        if (!fields.some((f) => String(f || '').toLowerCase().includes(q))) {
          return false;
        }
      }

      return true;
    })
    .sort((a, b) => {
      const timeA = a.arrivedAt || a.registeredAt || a.createdAt || '';
      const timeB = b.arrivedAt || b.registeredAt || b.createdAt || '';
      return timeB.localeCompare(timeA);
    });
}

export interface GlobalPatientAuditRecord {
  patient: Patient;
  appointments: Appointment[];
  visitType: VisitType;
  totalVisits: number;
  latestAppointment: Appointment | null;
  pendingRegistrationAppointment: Appointment | null;
}

export function buildGlobalPatientAuditRecords(
  patients: Patient[],
  hospitalAppointments: Appointment[],
  hospitalId?: string
): GlobalPatientAuditRecord[] {
  const seenKeys = new Set<string>();
  const scopedPatients = patients.filter((p) => {
    const key = p.patientId || p.id || normalizeMobileKey(p.mobile);
    if (seenKeys.has(key)) return false;
    const hasHospitalApt = hospitalAppointments.some((a) =>
      matchesPatientRecord(a, p.patientId, p.mobile)
    );
    const belongsToHospital = !hospitalId || p.hospitalId === hospitalId || hasHospitalApt;
    if (!belongsToHospital) return false;
    seenKeys.add(key);
    return true;
  });

  return scopedPatients
    .map((patient) => {
      const patApts = hospitalAppointments
        .filter((a) => matchesPatientRecord(a, patient.patientId, patient.mobile))
        .sort((a, b) => compareAppointmentsChronological(b, a));

      const visitType = getPatientVisitType(patient, patApts);
      const latestAppointment = patApts[0] || null;

      // Prioritize an Arrived appointment without completed registration, then Scheduled/Revisit without registration
      const pendingRegistrationAppointment =
        patApts.find((a) => a.status === 'Arrived' && !a.registrationCompleted) ||
        patApts.find(
          (a) =>
            (a.status === 'Scheduled' || a.status === 'Revisit') && !a.registrationCompleted
        ) ||
        null;

      return {
        patient,
        appointments: patApts,
        visitType,
        totalVisits: patApts.length,
        latestAppointment,
        pendingRegistrationAppointment,
      };
    })
    .sort((a, b) => {
      const dateA = a.latestAppointment?.appointmentDate || a.patient.createdAt || '';
      const dateB = b.latestAppointment?.appointmentDate || b.patient.createdAt || '';
      return dateB.localeCompare(dateA) || a.patient.name.localeCompare(b.patient.name);
    });
}

export function searchGlobalPatients(
  records: GlobalPatientAuditRecord[],
  options: {
    searchTerm?: string;
    visitTypeFilter?: string;
    registrationFilter?: string;
  }
): GlobalPatientAuditRecord[] {
  const q = (options.searchTerm || '').trim().toLowerCase();

  return records.filter((rec) => {
    if (options.visitTypeFilter && options.visitTypeFilter !== 'All') {
      if (rec.visitType !== options.visitTypeFilter) return false;
    }

    if (options.registrationFilter && options.registrationFilter !== 'All') {
      const isRegistered =
        Boolean(rec.patient.registrationCompleted) ||
        rec.appointments.some((a) => isOpdRegisteredAppointment(a));
      if (options.registrationFilter === 'Registered' && !isRegistered) return false;
      if (options.registrationFilter === 'Pending Registration' && isRegistered) return false;
    }

    if (!q) return true;

    const patientHaystacks = [
      rec.patient.name,
      rec.patient.mobile,
      rec.patient.patientId,
      rec.patient.condition,
      rec.patient.assignedDoctor,
      rec.patient.occupation,
      rec.patient.insuranceCompany,
      rec.patient.howDidYouHearAboutUs,
      rec.patient.sourceDetails,
      rec.patient.medicalHistory,
    ];

    if (patientHaystacks.some((val) => String(val || '').toLowerCase().includes(q))) {
      return true;
    }

    // Search across ALL previous appointments & treatment history
    return rec.appointments.some((apt) => {
      const aptHaystacks = [
        apt.appointmentDate,
        apt.appointmentTime,
        apt.chiefComplaint,
        apt.department,
        apt.doctorName,
        apt.status,
        getActualAppointmentStatus(apt),
        apt.surgeryName,
        apt.surgeonName,
        apt.remarks,
        apt.packageRemarks,
        apt.cancellationReason,
        apt.bookingSource,
        apt.sourceDetails,
      ];
      return aptHaystacks.some((val) => String(val || '').toLowerCase().includes(q));
    });
  });
}

const GENERIC_CREATOR_LABELS = new Set([
  'hospital staff',
  'staff',
  'front desk',
  'frontdesk',
  'front desk staff',
  'front desk reception',
  'hospital frontdesk',
  'hospital front desk',
  'front office',
  'front office staff',
  'reception',
  'receptionist',
  'sales team',
  'sales',
  'acquire opd',
  'acquire opd team',
  'opd team',
  'admin',
  'admin user',
  'system admin',
  'system',
  'unknown',
  'n/a',
  '-',
  '—',
]);

export function isGenericCreatorLabel(
  value: unknown,
  hospitals: Hospital[] = []
): boolean {
  const clean = String(value || '').trim().toLowerCase();
  if (!clean) return true;
  if (GENERIC_CREATOR_LABELS.has(clean)) return true;

  for (const h of hospitals) {
    const hName = String(h?.name || '').trim().toLowerCase();
    const hCode = String(h?.code || '').trim().toLowerCase();
    if (
      hName &&
      (clean === `${hName} staff` ||
        clean === `${hName} front desk` ||
        clean === `${hName} front office`)
    ) {
      return true;
    }
    if (
      hCode &&
      (clean === `${hCode} staff` ||
        clean === `${hCode} front desk` ||
        clean === `${hCode} front office`)
    ) {
      return true;
    }
  }
  return false;
}

export function resolveHospitalName(
  hospitalId: string | undefined,
  hospitals: Hospital[]
): string {
  const id = String(hospitalId || '').trim();
  if (!id) return 'Unassigned';
  const match = hospitals.find((h) => h.id === id);
  return match?.name || 'Unknown Hospital';
}

export function resolveBookingDate(
  apt?: Appointment | null,
  patient?: Patient | null
): string {
  const raw = String(
    apt?.bookingDate ||
      apt?.createdAt ||
      patient?.registeredAt ||
      patient?.createdAt ||
      apt?.appointmentDate ||
      ''
  ).trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';
  return getLocalIsoDate(parsed);
}

function getBookingHistoryCreator(apt: Appointment): string {
  const history = Array.isArray(apt.statusHistory) ? apt.statusHistory : [];
  const bookingEntry =
    history.find((h) => h?.actionType === 'booking') ||
    history.find((h) => h?.status === 'Scheduled') ||
    history[0];
  return String(bookingEntry?.updatedBy || '').trim();
}

export function resolveAppointmentBookedBy(
  apt?: Appointment | null,
  allAppointments: Appointment[] = [],
  hospitals: Hospital[] = [],
  patient?: Patient | null,
  visited: Set<string> = new Set()
): { name: string; role: string } {
  if (!apt) {
    const patCandidates = [
      patient?.originalBookedBy,
      patient?.bookedBy,
      patient?.registeredBy,
    ];
    const nonGeneric = patCandidates.find(
      (c) => String(c || '').trim() && !isGenericCreatorLabel(c, hospitals)
    );
    const fallback = patCandidates.find((c) => String(c || '').trim());
    return {
      name: String(nonGeneric || fallback || 'Front Office').trim(),
      role: String(patient?.bookedByRole || '').trim(),
    };
  }

  if (apt.id && visited.has(apt.id)) {
    return { name: '', role: '' };
  }
  if (apt.id) visited.add(apt.id);

  // Preserve original booking creator across revisits
  if (apt.isRevisit || apt.status === 'Revisit' || apt.previousAppointmentId) {
    let originApt = apt.previousAppointmentId
      ? allAppointments.find((a) => a.id === apt.previousAppointmentId)
      : undefined;

    if (!originApt) {
      const samePat = allAppointments
        .filter(
          (a) =>
            a.id !== apt.id &&
            matchesPatientRecord(a, apt.patientId, apt.patientMobile)
        )
        .sort(compareAppointmentsChronological);
      originApt = samePat[0];
    }

    if (originApt && !visited.has(originApt.id)) {
      const originResolved = resolveAppointmentBookedBy(
        originApt,
        allAppointments,
        hospitals,
        patient,
        visited
      );
      if (
        originResolved.name &&
        !isGenericCreatorLabel(originResolved.name, hospitals)
      ) {
        return {
          name: originResolved.name,
          role: originResolved.role || String(apt.bookedByRole || '').trim(),
        };
      }
    }
  }

  const bookingHistoryCreator = getBookingHistoryCreator(apt);
  const candidates: Array<{ value?: string; inferredRole?: string }> = [
    { value: apt.originalBookedBy, inferredRole: apt.bookedByRole },
    { value: apt.salespersonName, inferredRole: 'Sales Team' },
    { value: apt.salesPersonName, inferredRole: 'Sales Team' },
    { value: apt.acquireOpdMemberName, inferredRole: 'Acquire OPD Team' },
    { value: apt.bookedBy, inferredRole: apt.bookedByRole },
    { value: apt.staffName, inferredRole: apt.bookedByRole || 'Front Office' },
    { value: apt.createdBy, inferredRole: apt.bookedByRole },
    { value: bookingHistoryCreator, inferredRole: apt.bookedByRole || 'Front Office' },
    { value: patient?.originalBookedBy, inferredRole: patient?.bookedByRole },
    { value: patient?.bookedBy, inferredRole: patient?.bookedByRole },
    { value: apt.registeredBy, inferredRole: 'Front Office' },
    { value: apt.confirmedBy, inferredRole: 'Front Office' },
  ];

  for (const cand of candidates) {
    const clean = String(cand.value || '').trim();
    if (clean && !isGenericCreatorLabel(clean, hospitals)) {
      return {
        name: clean,
        role: String(apt.bookedByRole || cand.inferredRole || '').trim(),
      };
    }
  }

  for (const cand of candidates) {
    const clean = String(cand.value || '').trim();
    if (clean) {
      return {
        name: clean,
        role: String(apt.bookedByRole || cand.inferredRole || '').trim(),
      };
    }
  }

  return {
    name: 'Front Office',
    role: String(apt.bookedByRole || '').trim(),
  };
}

export interface MasterAdminPatientRow {
  id: string;
  appointmentId?: string;
  patientRecordId?: string;
  bookedByUserId?: string;
  canEdit?: boolean;
  patientId: string;
  patientName: string;
  patientMobile: string;
  hospitalId: string;
  hospitalName: string;
  bookedBy: string;
  bookedByRole: string;
  bookingDate: string;
  appointmentDate: string;
  appointmentTime: string;
  source?: string;
  visitType: VisitType;
  currentStatus: string;
  surgeryName?: string;
  packageAmount?: number | null;
  followUpDate?: string;
  clinicalRemarks?: string;
  patient: Patient | null;
  appointment: Appointment | null;
  totalVisits: number;
}

export type MasterAdminSortField =
  | 'patientId'
  | 'patientName'
  | 'patientMobile'
  | 'hospitalName'
  | 'bookedBy'
  | 'bookingDate'
  | 'appointmentDate'
  | 'surgeryName'
  | 'packageAmount'
  | 'followUpDate'
  | 'source'
  | 'visitType'
  | 'currentStatus';

export type MasterAdminSortDirection = 'asc' | 'desc';

export interface MasterAdminRegistryFilters {
  searchTerm?: string;
  hospitalFilter?: string;
  appointmentDateFilter?: string;
  bookingDateFilter?: string;
  dateStart?: string;
  dateEnd?: string;
  dateMatchFallbackToBooking?: boolean;
  visitTypeFilter?: string;
  visitTypeFilters?: VisitType[];
  statusFilter?: string;
  statusFilters?: string[];
  sortBy?: MasterAdminSortField;
  sortDir?: MasterAdminSortDirection;
}

export function findPatientForAppointment(
  apt: Appointment,
  patients: Patient[]
): Patient | null {
  const cleanPid = String(apt.patientId || '').trim();
  if (cleanPid) {
    const byId = patients.find(
      (p) => p.patientId === cleanPid || p.caseNumber === cleanPid
    );
    if (byId) return byId;
  }
  const normMob = normalizeMobileKey(apt.patientMobile);
  if (normMob) {
    return (
      patients.find((p) => normalizeMobileKey(p.mobile) === normMob) || null
    );
  }
  return null;
}

function resolveCurrentRegistryStatus(
  apt: Appointment | null,
  patient: Patient | null
): string {
  if (!apt) {
    return patient?.registrationCompleted ? 'Arrived' : 'Scheduled';
  }
  const raw = String(apt.status || '').trim();
  if (raw === 'Not Arrived') return 'Not Arrived';
  if (raw === 'No Show') return 'No Show';
  if (raw === 'Cancelled') return 'Surgery Cancelled';
  return getActualAppointmentStatus(apt);
}

export function buildMasterAdminArrivedRows(
  appointments: Appointment[],
  patients: Patient[],
  hospitals: Hospital[]
): MasterAdminPatientRow[] {
  return appointments
    .filter((apt) => {
      const st = String(apt.status || '').trim();
      const actual = getActualAppointmentStatus(apt);
      return isArrivedOrPostArrivalStatus(st) || isArrivedOrPostArrivalStatus(actual);
    })
    .map((apt) => {
      const pat = findPatientForAppointment(apt, patients);
      const patientApts = appointments.filter((c) =>
        matchesPatientRecord(c, pat?.patientId || apt.patientId, pat?.mobile || apt.patientMobile)
      );
      const creator = resolveAppointmentBookedBy(apt, appointments, hospitals, pat);
      const displayPatientId = (
        pat?.caseNumber ||
        pat?.patientId ||
        apt.patientId ||
        ''
      ).trim();

      return {
        id: apt.id,
        appointmentId: apt.id,
        patientRecordId: pat?.id || '',
        bookedByUserId: apt.bookedByUserId || '',
        patientId: displayPatientId || '—',
        patientName: (pat?.name || apt.patientName || '').trim(),
        patientMobile: (pat?.mobile || apt.patientMobile || '').trim(),
        hospitalId: apt.hospitalId || '',
        hospitalName: resolveHospitalName(apt.hospitalId, hospitals),
        bookedBy: creator.name,
        bookedByRole: creator.role,
        bookingDate: resolveBookingDate(apt, pat),
        appointmentDate: apt.appointmentDate || '',
        appointmentTime: apt.appointmentTime || '',
        source: resolveRecordSource(apt, pat, appointments),
        visitType: getAppointmentVisitType(apt, appointments, pat),
        currentStatus: getActualAppointmentStatus(apt),
        surgeryName: String(apt.surgeryName || '').trim(),
        packageAmount: apt.packageAmount ?? apt.surgeryBudget ?? null,
        followUpDate: String(apt.nextFollowUpDate || apt.followUpDate || '').trim(),
        clinicalRemarks: String(
          apt.packageRemarks || apt.remarks || apt.followUpNotes || ''
        ).trim(),
        patient: pat,
        appointment: apt,
        totalVisits: Math.max(1, patientApts.length),
      };
    });
}

export function buildGlobalPatientRegistryRows(
  patients: Patient[],
  appointments: Appointment[],
  hospitals: Hospital[]
): MasterAdminPatientRow[] {
  const processedPatientKeys = new Set<string>();
  const rows: MasterAdminPatientRow[] = [];

  // Group appointments by patient key
  const appointmentsByPatientKey = new Map<string, Appointment[]>();
  for (const apt of appointments) {
    const pat = findPatientForAppointment(apt, patients);
    const key = (pat?.patientId || apt.patientId || pat?.mobile || apt.patientMobile || apt.id).trim().toLowerCase();
    if (!appointmentsByPatientKey.has(key)) {
      appointmentsByPatientKey.set(key, []);
    }
    appointmentsByPatientKey.get(key)!.push(apt);
  }

  // Also register patients who may not have appointments
  for (const pat of patients) {
    const key = (pat.patientId || pat.mobile || pat.id).trim().toLowerCase();
    if (!appointmentsByPatientKey.has(key)) {
      appointmentsByPatientKey.set(key, []);
    }
  }

  for (const [key, aptList] of appointmentsByPatientKey) {
    if (processedPatientKeys.has(key)) continue;
    processedPatientKeys.add(key);

    // Sort patient's appointments descending by date to pick the latest
    const sortedApts = [...aptList].sort((a, b) => {
      const dateA = a.appointmentDate || '';
      const dateB = b.appointmentDate || '';
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    const latestApt = sortedApts[0] || null;
    const pat = latestApt
      ? findPatientForAppointment(latestApt, patients)
      : patients.find(p => (p.patientId || p.mobile || p.id).trim().toLowerCase() === key) || null;
    const effectiveHospitalId = latestApt?.hospitalId || pat?.hospitalId || '';
    const creator = latestApt
      ? resolveAppointmentBookedBy(latestApt, appointments, hospitals, pat)
      : { name: pat?.bookedBy || 'System', role: pat?.bookedByRole || 'front_desk' };

    const displayPatientId = (
      pat?.caseNumber ||
      pat?.patientId ||
      latestApt?.patientId ||
      ''
    ).trim();

    rows.push({
      id: latestApt?.id || pat?.id || key,
      appointmentId: latestApt?.id || '',
      patientRecordId: pat?.id || '',
      bookedByUserId: latestApt?.bookedByUserId || pat?.bookedByUserId || '',
      patientId: displayPatientId || '—',
      patientName: (pat?.name || latestApt?.patientName || '').trim(),
      patientMobile: (pat?.mobile || latestApt?.patientMobile || '').trim(),
      hospitalId: effectiveHospitalId,
      hospitalName: resolveHospitalName(effectiveHospitalId, hospitals),
      bookedBy: creator.name,
      bookedByRole: creator.role,
      bookingDate: latestApt ? resolveBookingDate(latestApt, pat) : (pat?.createdAt || ''),
      appointmentDate: latestApt?.appointmentDate || '',
      appointmentTime: latestApt?.appointmentTime || '',
      source: resolveRecordSource(latestApt, pat, appointments),
      visitType: latestApt ? getAppointmentVisitType(latestApt, appointments, pat) : 'New',
      currentStatus: latestApt ? resolveCurrentRegistryStatus(latestApt, pat) : 'Scheduled',
      patient: pat,
      appointment: latestApt,
      totalVisits: Math.max(aptList.length, 1),
    });
  }

  return rows;
}

export function filterAndSortMasterAdminRows(
  rows: MasterAdminPatientRow[],
  options: MasterAdminRegistryFilters
): MasterAdminPatientRow[] {
  const q = (options.searchTerm || '').trim().toLowerCase();
  const sortBy = options.sortBy || 'appointmentDate';
  const sortDir = options.sortDir || 'desc';
  const dirFactor = sortDir === 'asc' ? 1 : -1;

  const normalizeRegistryStatusForFilter = (status?: string | null): string => {
    const clean = String(status || '').trim();
    const lower = clean.toLowerCase();
    if (lower === 'cancelled' || lower === 'surgery cancelled') return 'Surgery Cancelled';
    if (lower === 'follow-up' || lower === 'follow up') return 'Follow Up';
    if (lower === 'no-show' || lower === 'no show') return 'No Show';
    if (lower === 'package done' || lower === 'package proposal') return 'Package Proposal';
    if (lower === 'surgery lost') return 'Surgery Lost';
    return clean;
  };

  const targetHospitalId = String(options.hospitalFilter || '').trim();
  const targetAptDate = normalizeIsoDateKey(options.appointmentDateFilter);
  const targetBookingDate = normalizeIsoDateKey(options.bookingDateFilter);
  const targetStatusFilter = options.statusFilter ? normalizeRegistryStatusForFilter(options.statusFilter) : '';
  const targetStatusFilters = options.statusFilters?.map((s) => normalizeRegistryStatusForFilter(s)) || [];

  const filtered = rows.filter((row) => {
    if (targetHospitalId && targetHospitalId !== 'All') {
      if (String(row.hospitalId || '').trim() !== targetHospitalId) return false;
    }

    if (options.dateStart || options.dateEnd) {
      const targetDate = options.dateMatchFallbackToBooking
        ? row.appointmentDate || row.bookingDate
        : row.appointmentDate;
      if (
        !matchesDateRange(targetDate, {
          startDate: options.dateStart || '',
          endDate: options.dateEnd || '',
        })
      ) {
        return false;
      }
    } else if (targetAptDate) {
      if (normalizeIsoDateKey(row.appointmentDate) !== targetAptDate) return false;
    }

    if (targetBookingDate) {
      if (normalizeIsoDateKey(row.bookingDate) !== targetBookingDate) return false;
    }

    if (options.visitTypeFilters && options.visitTypeFilters.length > 0) {
      if (!options.visitTypeFilters.includes(row.visitType)) return false;
    } else if (options.visitTypeFilter && options.visitTypeFilter !== 'All') {
      if (row.visitType !== options.visitTypeFilter) return false;
    }

    if (targetStatusFilters.length > 0) {
      const normalizedStatus = normalizeRegistryStatusForFilter(row.currentStatus);
      if (
        !options.statusFilters!.includes(row.currentStatus) &&
        !targetStatusFilters.includes(normalizedStatus)
      ) {
        return false;
      }
    } else if (targetStatusFilter && targetStatusFilter !== 'All') {
      const normalizedStatus = normalizeRegistryStatusForFilter(row.currentStatus);
      if (row.currentStatus !== options.statusFilter && normalizedStatus !== targetStatusFilter) {
        return false;
      }
    }

    if (q) {
      const fields = [
        row.patientId,
        row.patientName,
        row.patientMobile,
        row.hospitalName,
        row.bookedBy,
        row.bookedByRole,
        row.bookingDate,
        row.appointmentDate,
        row.source,
        row.visitType,
        row.currentStatus,
        row.surgeryName,
        row.followUpDate,
        row.clinicalRemarks,
        row.appointment?.doctorName,
        row.appointment?.department,
        row.appointment?.chiefComplaint,
        row.appointment?.surgeryName,
        row.appointment?.packageRemarks,
        row.appointment?.remarks,
      ];
      if (!fields.some((f) => String(f || '').toLowerCase().includes(q))) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    let cmp = 0;

    if (sortBy === 'appointmentDate') {
      const dA = a.appointmentDate || '';
      const dB = b.appointmentDate || '';
      if (!dA && dB) return 1;
      if (dA && !dB) return -1;
      cmp = dA.localeCompare(dB);
      if (cmp === 0) {
        cmp =
          getAppointmentTimeMinutes(a.appointmentTime || '') -
          getAppointmentTimeMinutes(b.appointmentTime || '');
      }
    } else if (sortBy === 'bookingDate') {
      const bA = a.bookingDate || '';
      const bB = b.bookingDate || '';
      if (!bA && bB) return 1;
      if (bA && !bB) return -1;
      cmp = bA.localeCompare(bB);
    } else if (sortBy === 'followUpDate') {
      const fA = a.followUpDate || '';
      const fB = b.followUpDate || '';
      if (!fA && fB) return 1;
      if (fA && !fB) return -1;
      cmp = fA.localeCompare(fB);
    } else if (sortBy === 'packageAmount') {
      const pA = a.packageAmount ?? a.appointment?.packageAmount ?? a.appointment?.surgeryBudget ?? null;
      const pB = b.packageAmount ?? b.appointment?.packageAmount ?? b.appointment?.surgeryBudget ?? null;
      if (pA === null && pB !== null) return 1;
      if (pA !== null && pB === null) return -1;
      cmp = (pA ?? 0) - (pB ?? 0);
    } else {
      const valA = String(a[sortBy] || '').trim();
      const valB = String(b[sortBy] || '').trim();
      cmp = valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' });
    }

    if (cmp !== 0) return cmp * dirFactor;
    return a.patientName.localeCompare(b.patientName, undefined, { sensitivity: 'base' });
  });
}

export interface PatientAppointmentEditFormValues {
  patientName: string;
  patientMobile: string;
  age: string;
  gender: string;
  address: string;
  bloodGroup: string;
  occupation: string;
  medicalHistory: string;
  hasInsurance: 'Yes' | 'No';
  insuranceCompany: string;
  chiefComplaint: string;
  doctorName: string;
  department: string;
  appointmentDate: string;
  appointmentTime: string;
  bookingSource: string;
  sourceDetails: string;
  followUpDate: string;
  remarks: string;
}

export interface ValidateEditFormOptions {
  hasAppointment: boolean;
  editingAppointmentId?: string;
  hospitalId?: string;
  existingAppointments?: Appointment[];
  doctors?: Doctor[];
  hospitalTreatments?: HospitalTreatment[];
  initialComplaint?: string;
  scheduleChanged?: boolean;
}

export function validatePatientAppointmentEditForm(
  form: PatientAppointmentEditFormValues,
  options: ValidateEditFormOptions
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!form.patientName.trim()) {
    errors.patientName = 'Patient full name is required.';
  }

  if (!form.patientMobile.trim()) {
    errors.patientMobile = 'Mobile number is required.';
  } else if (form.patientMobile.replace(/\D/g, '').length < 7) {
    errors.patientMobile = 'Enter a valid mobile number (at least 7 digits).';
  }

  if (form.age.trim() !== '') {
    const ageNum = Number(form.age);
    if (Number.isNaN(ageNum) || ageNum < 0 || ageNum > 125) {
      errors.age = 'Enter a valid age (0–125).';
    }
  }

  if (form.hasInsurance === 'Yes' && !form.insuranceCompany.trim()) {
    errors.insuranceCompany = 'Insurance Company Name is required when Insurance is Yes.';
  }

  if (options.hasAppointment) {
    const cleanComplaint = form.chiefComplaint.trim();
    const isDemoComplaint = (DEMO_PRIMARY_COMPLAINTS as readonly string[]).some(
      (c) => c.toLowerCase() === cleanComplaint.toLowerCase()
    );
    const matchesInitial =
      Boolean(options.initialComplaint) &&
      cleanComplaint.toLowerCase() === String(options.initialComplaint).trim().toLowerCase();

    if (!cleanComplaint) {
      errors.chiefComplaint = 'Primary Complaint / Condition is required.';
    } else if (
      options.hospitalTreatments !== undefined &&
      options.hospitalId &&
      !isDemoComplaint &&
      !matchesInitial
    ) {
      const validOptions = buildHospitalTreatmentOptions(
        options.hospitalTreatments,
        options.hospitalId
      );
      if (validOptions.length === 0 || !validOptions.some((opt) => opt.value === cleanComplaint)) {
        errors.chiefComplaint =
          'Please select a valid primary complaint or hospital treatment.';
      }
    }

    if (!form.doctorName.trim()) {
      errors.doctorName = 'Assigned / Preferred Doctor is required.';
    }
    if (!form.appointmentDate.trim()) {
      errors.appointmentDate = 'Appointment date is required.';
    }
    if (!form.appointmentTime.trim()) {
      errors.appointmentTime = 'Appointment time slot is required.';
    }

    if (isSourceDetailsRequired(form.bookingSource) && !form.sourceDetails.trim()) {
      errors.sourceDetails = 'Source name or details are required.';
    }

    if (
      options.scheduleChanged &&
      options.doctors &&
      options.doctors.length > 0 &&
      form.doctorName.trim()
    ) {
      const matchedDoctor = options.doctors.find(
        (d) =>
          d.name === form.doctorName &&
          (!options.hospitalId || d.hospitalId === options.hospitalId)
      );
      if (matchedDoctor) {
        if (getDoctorAvailabilityStatus(matchedDoctor) === 'On Leave') {
          errors.doctorName = `${matchedDoctor.name} is currently On Leave and unavailable.`;
        } else if (form.appointmentDate) {
          const activeLongLeave = getActiveLongLeaveForDate(matchedDoctor, form.appointmentDate);
          if (activeLongLeave) {
            errors.appointmentDate = `${matchedDoctor.name} is on Long Leave (${activeLongLeave.startDate} to ${activeLongLeave.endDate})${
              activeLongLeave.reason ? `: ${activeLongLeave.reason}` : ''
            }.`;
          } else {
            const dayName = getWeekdayFromIsoDate(form.appointmentDate);
            const availableSlots = getAvailableTimeSlotsForDoctor(matchedDoctor, form.appointmentDate);
            if (availableSlots.length === 0) {
              errors.appointmentDate = `${matchedDoctor.name} has no available clinic timings on ${dayName || 'this date'}.`;
            } else if (form.appointmentTime && !availableSlots.includes(form.appointmentTime)) {
              errors.appointmentTime = `${matchedDoctor.name} is unavailable at ${form.appointmentTime} on ${dayName || 'this date'}.`;
            }
          }
        }
      }
    }
  } else if (isSourceDetailsRequired(form.bookingSource) && !form.sourceDetails.trim()) {
    errors.sourceDetails = 'Source name or details are required.';
  }

  return errors;
}

export interface SalesArrivedEditFormValues {
  packageAmount: string;
  surgeryName: string;
  followUpDate: string;
  remarks: string;
}

export function validateSalesArrivedEditForm(
  form: SalesArrivedEditFormValues
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (form.packageAmount.trim() !== '') {
    const parsedPkg = parseCurrencyInput(form.packageAmount);
    if (!parsedPkg.valid) {
      errors.packageAmount =
        parsedPkg.error || 'Enter a valid non-negative numeric package amount.';
    }
  }

  if (!form.surgeryName.trim()) {
    errors.surgeryName = 'Surgery / Procedure Name is required.';
  }

  const rawFollowUpDate = form.followUpDate.trim();
  if (rawFollowUpDate) {
    const isoMatch = rawFollowUpDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    let validDate = false;
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      const dt = new Date(Date.UTC(y, m - 1, d));
      validDate =
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === d;
    }
    if (!validDate) {
      errors.followUpDate = 'Enter a valid Follow-up Date (YYYY-MM-DD).';
    }
  }

  if (!form.remarks.trim()) {
    errors.remarks = 'Clinical Remarks & Consultation Notes are required.';
  }

  return errors;
}

export function parseFollowUpTimeParts(
  rawTime: string
): { hours: number; minutes: number } | null {
  const clean = String(rawTime || '').trim();
  if (!clean) return null;

  const ampmMatch = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    let hours = Number(ampmMatch[1]);
    const minutes = Number(ampmMatch[2]);
    const period = ampmMatch[3].toUpperCase();
    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null;
    if (period === 'AM' && hours === 12) hours = 0;
    if (period === 'PM' && hours !== 12) hours += 12;
    return { hours, minutes };
  }

  const h24Match = clean.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (h24Match) {
    const hours = Number(h24Match[1]);
    const minutes = Number(h24Match[2]);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return { hours, minutes };
  }

  return null;
}

export function normalizeFollowUpTime24(rawTime: string): string {
  const parts = parseFollowUpTimeParts(rawTime);
  if (!parts) return '';
  return `${String(parts.hours).padStart(2, '0')}:${String(parts.minutes).padStart(2, '0')}`;
}

export function formatFollowUpTimeDisplay(rawTime: string): string {
  const clean = String(rawTime || '').trim();
  if (!clean) return '';
  const parts = parseFollowUpTimeParts(clean);
  if (!parts) return clean;
  const period = parts.hours >= 12 ? 'PM' : 'AM';
  const h12 = parts.hours % 12 === 0 ? 12 : parts.hours % 12;
  return `${String(h12).padStart(2, '0')}:${String(parts.minutes).padStart(2, '0')} ${period}`;
}

export function parseLocalFollowUpDateTimeMs(
  dateStr: string,
  timeStr?: string
): number | null {
  const cleanDate = String(dateStr || '').trim().slice(0, 10);
  const dateMatch = cleanDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const timeParts = timeStr ? parseFollowUpTimeParts(timeStr) : null;
  const hours = timeParts ? timeParts.hours : 0;
  const minutes = timeParts ? timeParts.minutes : 0;

  const dt = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt.getTime();
}

export function getEffectiveSalesFollowUpDate(
  apt: Pick<Appointment, 'nextFollowUpDate' | 'followUpDate' | 'followUpStatus'> &
    Partial<Pick<Appointment, 'status' | 'appointmentDate'>>
): string {
  if (apt.followUpStatus === 'completed') {
    return '';
  }
  const statusClean = String(apt.status || '').trim();
  if (
    statusClean === 'Cancelled' ||
    statusClean === 'Surgery Cancelled' ||
    statusClean === 'Not Arrived' ||
    statusClean === 'No Show'
  ) {
    return '';
  }
  const raw = String(apt.nextFollowUpDate || apt.followUpDate || '').trim();
  if (raw) {
    return raw.length >= 10 ? raw.slice(0, 10) : raw;
  }
  if (statusClean === 'Follow Up' || statusClean === 'Follow-Up') {
    const fallback = String(apt.appointmentDate || '').trim();
    return fallback.length >= 10 ? fallback.slice(0, 10) : fallback;
  }
  return '';
}

export function getEffectiveSalesFollowUpTime(
  apt: Pick<Appointment, 'nextFollowUpTime' | 'followUpTime' | 'followUpStatus'>
): string {
  if (apt.followUpStatus === 'completed') {
    return '';
  }
  return String(apt.nextFollowUpTime || apt.followUpTime || '').trim();
}

export function getEffectiveFollowUpNotes(
  apt: Pick<
    Appointment,
    'followUpNotes' | 'followUpRemarks' | 'followUpConversationNotes' | 'followUpHistory' | 'remarks'
  >
): string {
  const latestHistoryRemark =
    Array.isArray(apt.followUpHistory) && apt.followUpHistory.length > 0
      ? apt.followUpHistory[apt.followUpHistory.length - 1]?.remarks
      : '';
  return String(
    apt.followUpNotes ||
      apt.followUpRemarks ||
      latestHistoryRemark ||
      apt.followUpConversationNotes ||
      apt.remarks ||
      ''
  ).trim();
}

export function getFollowUpDueState(
  apt: Pick<
    Appointment,
    'nextFollowUpDate' | 'followUpDate' | 'nextFollowUpTime' | 'followUpTime' | 'followUpStatus'
  > &
    Partial<Pick<Appointment, 'status' | 'appointmentDate'>>,
  now: Date = new Date()
): FollowUpDueState {
  if (apt.followUpStatus === 'completed') return 'completed';
  const statusClean = String(apt.status || '').trim();
  if (
    statusClean === 'Cancelled' ||
    statusClean === 'Surgery Cancelled' ||
    statusClean === 'Not Arrived' ||
    statusClean === 'No Show'
  ) {
    return 'none';
  }
  const dateStr = getEffectiveSalesFollowUpDate(apt);
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return 'none';

  const todayDate = getLocalIsoDate(now);
  if (dateStr < todayDate) return 'overdue';
  if (dateStr > todayDate) return 'scheduled';

  // Same calendar date as today in local timezone
  const timeStr = getEffectiveSalesFollowUpTime(apt);
  if (!timeStr) return 'due';

  const scheduledMs = parseLocalFollowUpDateTimeMs(dateStr, timeStr);
  if (scheduledMs === null) return 'due';
  return scheduledMs > now.getTime() ? 'scheduled' : 'due';
}

export function isFollowUpDueOrOverdue(
  apt: Pick<
    Appointment,
    'nextFollowUpDate' | 'followUpDate' | 'nextFollowUpTime' | 'followUpTime' | 'followUpStatus'
  > &
    Partial<Pick<Appointment, 'status' | 'appointmentDate'>>,
  now: Date = new Date()
): boolean {
  const state = getFollowUpDueState(apt, now);
  return state === 'due' || state === 'overdue';
}

export function isSalesLeadPendingFollowUp(
  apt: Pick<Appointment, 'nextFollowUpDate' | 'followUpDate' | 'followUpStatus'> &
    Partial<Pick<Appointment, 'status' | 'appointmentDate'>>
): boolean {
  if (apt.followUpStatus === 'completed') return false;
  return Boolean(getEffectiveSalesFollowUpDate(apt));
}

export function getSalesFollowUpCategory(
  nextFollowUpDate: string,
  todayDate: string = getLocalIsoDate(),
  nextFollowUpTime?: string,
  now?: Date
): SalesFollowUpCategory | null {
  const raw = String(nextFollowUpDate || '').trim();
  if (!raw) return null;
  const normalized = raw.length >= 10 ? raw.slice(0, 10) : raw;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;
  if (normalized < todayDate) return 'overdue';
  if (normalized > todayDate) return 'upcoming';

  if (nextFollowUpTime && now) {
    const scheduledMs = parseLocalFollowUpDateTimeMs(normalized, nextFollowUpTime);
    if (scheduledMs !== null && scheduledMs > now.getTime()) {
      return 'upcoming';
    }
  }
  return 'today';
}

export interface SalesFollowUpSummary {
  totalPending: number;
  overdue: number;
  today: number;
  upcoming: number;
}

export function computeSalesFollowUpSummary(
  appointments: Appointment[],
  todayDate: string = getLocalIsoDate(),
  now?: Date
): SalesFollowUpSummary {
  const summary: SalesFollowUpSummary = {
    totalPending: 0,
    overdue: 0,
    today: 0,
    upcoming: 0,
  };

  for (const apt of appointments) {
    if (!isSalesLeadPendingFollowUp(apt)) continue;
    const nextDate = getEffectiveSalesFollowUpDate(apt);
    const nextTime = getEffectiveSalesFollowUpTime(apt);
    const category = getSalesFollowUpCategory(nextDate, todayDate, nextTime, now);
    if (!category) continue;
    summary.totalPending += 1;
    summary[category] += 1;
  }

  return summary;
}

function compareFollowUpsChronologically(a: Appointment, b: Appointment): number {
  const dateA = getEffectiveSalesFollowUpDate(a);
  const dateB = getEffectiveSalesFollowUpDate(b);
  if (dateA !== dateB) {
    return dateA.localeCompare(dateB);
  }
  const timeA = normalizeFollowUpTime24(getEffectiveSalesFollowUpTime(a)) || '23:59';
  const timeB = normalizeFollowUpTime24(getEffectiveSalesFollowUpTime(b)) || '23:59';
  if (timeA !== timeB) {
    return timeA.localeCompare(timeB);
  }
  return (a.patientName || '').localeCompare(b.patientName || '', undefined, {
    sensitivity: 'base',
  });
}

export function getActionablePendingFollowUps(
  appointments: Appointment[],
  now: Date = new Date()
): Appointment[] {
  return appointments
    .filter((apt) => isFollowUpDueOrOverdue(apt, now))
    .sort((a, b) => {
      const stateA = getFollowUpDueState(a, now);
      const stateB = getFollowUpDueState(b, now);
      if (stateA !== stateB) {
        return stateA === 'overdue' ? -1 : 1;
      }
      return compareFollowUpsChronologically(a, b);
    });
}

export function getScheduledFutureFollowUps(
  appointments: Appointment[],
  now: Date = new Date()
): Appointment[] {
  return appointments
    .filter((apt) => getFollowUpDueState(apt, now) === 'scheduled')
    .sort(compareFollowUpsChronologically);
}

export function getCompletedFollowUps(appointments: Appointment[]): Appointment[] {
  return appointments
    .filter(
      (apt) =>
        apt.followUpStatus === 'completed' &&
        Boolean(
          apt.followUpCompletedAt ||
            apt.lastFollowUpDate ||
            (Array.isArray(apt.followUpHistory) && apt.followUpHistory.length > 0)
        )
    )
    .sort((a, b) => {
      const timeA = a.followUpCompletedAt || a.lastFollowUpDate || '';
      const timeB = b.followUpCompletedAt || b.lastFollowUpDate || '';
      return timeB.localeCompare(timeA);
    });
}

export function getSalesPendingFollowUpAppointments(
  appointments: Appointment[],
  todayDate: string = getLocalIsoDate(),
  now?: Date
): Appointment[] {
  const categoryOrder: Record<SalesFollowUpCategory, number> = {
    overdue: 0,
    today: 1,
    upcoming: 2,
  };

  return appointments
    .filter((apt) => {
      if (!isSalesLeadPendingFollowUp(apt)) return false;
      return (
        getSalesFollowUpCategory(
          getEffectiveSalesFollowUpDate(apt),
          todayDate,
          getEffectiveSalesFollowUpTime(apt),
          now
        ) !== null
      );
    })
    .sort((a, b) => {
      const dateA = getEffectiveSalesFollowUpDate(a);
      const dateB = getEffectiveSalesFollowUpDate(b);
      const catA =
        getSalesFollowUpCategory(dateA, todayDate, getEffectiveSalesFollowUpTime(a), now) ||
        'upcoming';
      const catB =
        getSalesFollowUpCategory(dateB, todayDate, getEffectiveSalesFollowUpTime(b), now) ||
        'upcoming';
      if (categoryOrder[catA] !== categoryOrder[catB]) {
        return categoryOrder[catA] - categoryOrder[catB];
      }
      return compareFollowUpsChronologically(a, b);
    });
}

export function resolveSalespersonDisplayName(
  apt: Pick<
    Appointment,
    | 'salespersonName'
    | 'salesPersonName'
    | 'originalBookedBy'
    | 'bookedBy'
    | 'createdBy'
  >
): string {
  return (
    String(
      apt.salespersonName ||
        apt.salesPersonName ||
        apt.originalBookedBy ||
        apt.bookedBy ||
        apt.createdBy ||
        ''
    ).trim() || '—'
  );
}

export interface SalesPendingFollowUpFilterOptions {
  todayDate?: string;
  now?: Date;
  searchTerm?: string;
  hospitalFilter?: string;
  followUpDateStart?: string;
  followUpDateEnd?: string;
  categories?: SalesFollowUpCategory[];
  stages?: string[];
  visitTypes?: VisitType[];
  hospitals?: Hospital[];
  allAppointmentsForVisitType?: Appointment[];
  patientsForVisitType?: Patient[];
}

export function filterSalesPendingFollowUps(
  appointments: Appointment[],
  options: SalesPendingFollowUpFilterOptions = {}
): Appointment[] {
  const todayDate = options.todayDate || getLocalIsoDate();
  const ordered = getSalesPendingFollowUpAppointments(appointments, todayDate, options.now);
  const q = String(options.searchTerm || '').trim().toLowerCase();
  const hospitalMap = new Map((options.hospitals || []).map((h) => [h.id, h.name]));
  const patientMap = new Map<string, Patient>();
  for (const p of options.patientsForVisitType || []) {
    if (p.patientId) patientMap.set(String(p.patientId).trim().toLowerCase(), p);
  }
  const allAptsForVisit = options.allAppointmentsForVisitType || appointments;

  return ordered.filter((apt) => {
    const nextDate = getEffectiveSalesFollowUpDate(apt);
    const nextTime = getEffectiveSalesFollowUpTime(apt);
    const category = getSalesFollowUpCategory(nextDate, todayDate, nextTime, options.now);
    if (!category) return false;

    if (options.categories && options.categories.length > 0) {
      if (!options.categories.includes(category)) return false;
    }

    if (options.hospitalFilter && options.hospitalFilter !== 'All') {
      if (apt.hospitalId !== options.hospitalFilter) return false;
    }

    if (options.followUpDateStart && nextDate < options.followUpDateStart) {
      return false;
    }
    if (options.followUpDateEnd && nextDate > options.followUpDateEnd) {
      return false;
    }

    if (options.stages && options.stages.length > 0) {
      const actualStatus = getActualAppointmentStatus(apt);
      const normalizedStatus =
        actualStatus === 'Cancelled' ? 'Surgery Cancelled' : actualStatus;
      if (
        !options.stages.includes(actualStatus) &&
        !options.stages.includes(normalizedStatus)
      ) {
        return false;
      }
    }

    if (options.visitTypes && options.visitTypes.length > 0) {
      const linkedPatient = patientMap.get(
        String(apt.patientId || '').trim().toLowerCase()
      );
      const visitType = getAppointmentVisitType(apt, allAptsForVisit, linkedPatient);
      if (!options.visitTypes.includes(visitType)) return false;
    }

    if (q) {
      const hospitalName = hospitalMap.get(apt.hospitalId) || '';
      const salespersonName = resolveSalespersonDisplayName(apt);
      const followUpRemarks = getEffectiveFollowUpNotes(apt);
      const fields = [
        apt.patientId,
        apt.patientName,
        apt.patientMobile,
        hospitalName,
        apt.chiefComplaint,
        apt.appointmentDate,
        getActualAppointmentStatus(apt),
        apt.lastFollowUpDate,
        nextDate,
        nextTime,
        followUpRemarks,
        apt.followUpConversationNotes,
        salespersonName,
      ];
      if (!fields.some((f) => String(f || '').toLowerCase().includes(q))) {
        return false;
      }
    }

    return true;
  });
}

export function inferFollowUpTypeFromAppointment(
  apt?: Partial<Pick<Appointment, 'followUpType' | 'status'>> | null
): FollowUpType {
  if (
    apt?.followUpType === 'Package Follow-up' ||
    apt?.followUpType === 'Surgery Recommended Follow-up' ||
    apt?.followUpType === 'General Follow-up'
  ) {
    return apt.followUpType;
  }
  const statusClean = String(apt?.status || '').trim();
  if (statusClean === 'Package Proposal') {
    return 'Package Follow-up';
  }
  if (statusClean === 'Surgery Recommended' || statusClean === 'Follow-Up Surgery') {
    return 'Surgery Recommended Follow-up';
  }
  return 'General Follow-up';
}

export function getFollowUpScheduleBucket(
  record: Pick<FollowUpRecord, 'scheduledDate' | 'status'>,
  todayDate: string = getLocalIsoDate()
): FollowUpScheduleBucket {
  if (record.status === 'Follow-up Done') {
    return 'completed';
  }
  const scheduled = String(record.scheduledDate || '').trim().slice(0, 10);
  if (!scheduled || !/^\d{4}-\d{2}-\d{2}$/.test(scheduled)) {
    return 'due_today';
  }
  if (scheduled < todayDate) return 'overdue';
  if (scheduled > todayDate) return 'upcoming';
  return 'due_today';
}

export function isFollowUpActionableOnDate(
  record: Pick<FollowUpRecord, 'scheduledDate' | 'status'>,
  todayDate: string = getLocalIsoDate()
): boolean {
  const bucket = getFollowUpScheduleBucket(record, todayDate);
  return bucket === 'overdue' || bucket === 'due_today';
}

export interface FollowUpDashboardBuckets {
  dueToday: FollowUpRecord[];
  overdue: FollowUpRecord[];
  upcoming: FollowUpRecord[];
  completed: FollowUpRecord[];
  activeDueAndOverdue: FollowUpRecord[];
  counts: {
    dueToday: number;
    overdue: number;
    upcoming: number;
    completed: number;
    actionableTotal: number;
  };
}

function compareFollowUpRecordsBySchedule(a: FollowUpRecord, b: FollowUpRecord): number {
  const dateA = String(a.scheduledDate || '').slice(0, 10);
  const dateB = String(b.scheduledDate || '').slice(0, 10);
  if (dateA !== dateB) return dateA.localeCompare(dateB);
  const timeA = normalizeFollowUpTime24(a.scheduledTime || '') || '23:59';
  const timeB = normalizeFollowUpTime24(b.scheduledTime || '') || '23:59';
  if (timeA !== timeB) return timeA.localeCompare(timeB);
  return (a.patientName || '').localeCompare(b.patientName || '', undefined, {
    sensitivity: 'base',
  });
}

export function organizeFollowUpsDashboard(
  records: FollowUpRecord[],
  todayDate: string = getLocalIsoDate()
): FollowUpDashboardBuckets {
  const overdue: FollowUpRecord[] = [];
  const dueToday: FollowUpRecord[] = [];
  const upcoming: FollowUpRecord[] = [];
  const completed: FollowUpRecord[] = [];

  for (const rec of records) {
    const bucket = getFollowUpScheduleBucket(rec, todayDate);
    if (bucket === 'overdue') overdue.push(rec);
    else if (bucket === 'due_today') dueToday.push(rec);
    else if (bucket === 'upcoming') upcoming.push(rec);
    else completed.push(rec);
  }

  overdue.sort(compareFollowUpRecordsBySchedule);
  dueToday.sort(compareFollowUpRecordsBySchedule);
  upcoming.sort(compareFollowUpRecordsBySchedule);
  completed.sort((a, b) =>
    String(b.completedAt || b.updatedAt || b.createdAt || '').localeCompare(
      String(a.completedAt || a.updatedAt || a.createdAt || '')
    )
  );

  const activeDueAndOverdue = [...overdue, ...dueToday];

  return {
    dueToday,
    overdue,
    upcoming,
    completed,
    activeDueAndOverdue,
    counts: {
      dueToday: dueToday.length,
      overdue: overdue.length,
      upcoming: upcoming.length,
      completed: completed.length,
      actionableTotal: activeDueAndOverdue.length,
    },
  };
}

export interface FollowUpRecordFilterOptions {
  searchTerm?: string;
  followUpType?: FollowUpType | 'All';
  statusFilter?: FollowUpWorkflowStatus | 'All';
  hospitalId?: string;
  dateStart?: string;
  dateEnd?: string;
  hospitals?: Hospital[];
}

export function filterFollowUpRecords(
  records: FollowUpRecord[],
  options: FollowUpRecordFilterOptions = {}
): FollowUpRecord[] {
  const q = String(options.searchTerm || '').trim().toLowerCase();
  const hospMap = new Map((options.hospitals || []).map((h) => [h.id, h.name]));

  return records.filter((rec) => {
    if (options.followUpType && options.followUpType !== 'All') {
      if (rec.followUpType !== options.followUpType) return false;
    }
    if (options.statusFilter && options.statusFilter !== 'All') {
      if (rec.status !== options.statusFilter) return false;
    }
    if (options.hospitalId && options.hospitalId !== 'All') {
      if (rec.hospitalId !== options.hospitalId) return false;
    }
    if (options.dateStart && rec.scheduledDate && rec.scheduledDate < options.dateStart) {
      return false;
    }
    if (options.dateEnd && rec.scheduledDate && rec.scheduledDate > options.dateEnd) {
      return false;
    }
    if (q) {
      const hospName = hospMap.get(rec.hospitalId) || '';
      const fields = [
        rec.patientName,
        rec.patientId,
        rec.patientMobile,
        rec.followUpType,
        rec.scheduledDate,
        rec.latestNote,
        rec.status,
        rec.assignedStaffName,
        hospName,
      ];
      if (!fields.some((f) => String(f || '').toLowerCase().includes(q))) {
        return false;
      }
    }
    return true;
  });
}

export function getPatientFollowUpHistory(
  patient: Pick<Patient, 'id' | 'patientId' | 'mobile'> | null | undefined,
  followUps: FollowUpRecord[] = []
): FollowUpRecord[] {
  if (!patient) return [];
  const pid = String(patient.patientId || '').trim().toLowerCase();
  const rid = String(patient.id || '').trim().toLowerCase();
  const mobileDigits = String(patient.mobile || '').replace(/\D/g, '').slice(-10);

  return followUps
    .filter((fu) => {
      const fuPid = String(fu.patientId || '').trim().toLowerCase();
      const fuRid = String(fu.patientRecordId || '').trim().toLowerCase();
      const fuDigits = String(fu.patientMobile || '').replace(/\D/g, '').slice(-10);
      if (pid && fuPid && pid === fuPid) return true;
      if (rid && (fuRid === rid || fuPid === rid)) return true;
      if (mobileDigits && fuDigits && mobileDigits === fuDigits) return true;
      return false;
    })
    .sort((a, b) =>
      String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
    );
}

export const STAGE_TAB_TO_FOLLOW_UP_TYPE: Record<SalesStageFollowUpTab, FollowUpType> = {
  'package-followup': 'Package Follow-up',
  'surgery-recommended-followup': 'Surgery Recommended Follow-up',
  followup: 'General Follow-up',
};

export function getFollowUpTypeForTreatmentStage(status: string): FollowUpType | null {
  const clean = String(status || '').trim().toLowerCase();
  if (clean === 'package proposal') return 'Package Follow-up';
  if (clean === 'surgery recommended' || clean === 'follow-up surgery') {
    return 'Surgery Recommended Follow-up';
  }
  if (clean === 'follow up' || clean === 'follow-up') return 'General Follow-up';
  return null;
}

export function isNonFollowUpStageStatus(status: string): boolean {
  const clean = String(status || '').trim().toLowerCase();
  return (
    clean === 'surgery scheduled' ||
    clean === 'surgery completed' ||
    clean === 'surgery cancelled' ||
    clean === 'medication done' ||
    clean === 'cancelled' ||
    clean === 'not arrived' ||
    clean === 'no show' ||
    clean === 'no-show'
  );
}

export interface SynchronizedFollowUpOptions {
  stageTab?: SalesStageFollowUpTab;
  scopedHospitalId?: string;
  todayDate?: string;
}

export function resolveSynchronizedFollowUpRecords(
  followUps: FollowUpRecord[],
  appointments: Appointment[],
  options: SynchronizedFollowUpOptions = {}
): FollowUpRecord[] {
  const todayDate = options.todayDate || getLocalIsoDate();
  const scopedHospitalId = options.scopedHospitalId;
  const stageTab = options.stageTab;
  const targetType = stageTab ? STAGE_TAB_TO_FOLLOW_UP_TYPE[stageTab] : null;

  const aptById = new Map<string, Appointment>();
  for (const apt of appointments) {
    if (apt?.id) aptById.set(apt.id, apt);
  }
  const latestActiveAptIds = new Set(
    getLatestActivePatientAppointments(appointments).map((a) => a.id)
  );

  const reconciled: FollowUpRecord[] = [];
  const seenAptIds = new Set<string>();

  // Deduplicate input follow-up records sharing the same appointmentId (keep newest / completed record)
  const dedupedByApt = new Map<string, FollowUpRecord>();
  const standaloneFollowUps: FollowUpRecord[] = [];
  for (const rec of followUps) {
    if (!rec) continue;
    const aptId = String(rec.appointmentId || '').trim();
    if (!aptId) {
      standaloneFollowUps.push(rec);
      continue;
    }
    const existing = dedupedByApt.get(aptId);
    if (!existing) {
      dedupedByApt.set(aptId, rec);
    } else {
      const existingTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime() || 0;
      const recTs = new Date(rec.updatedAt || rec.createdAt || 0).getTime() || 0;
      if (recTs > existingTs || (recTs === existingTs && rec.status === 'Follow-up Done' && existing.status !== 'Follow-up Done')) {
        dedupedByApt.set(aptId, rec);
      }
    }
  }

  const orderedInputFollowUps = [...dedupedByApt.values(), ...standaloneFollowUps];

  for (const rec of orderedInputFollowUps) {
    if (!rec) continue;
    if (scopedHospitalId && rec.hospitalId && rec.hospitalId !== scopedHospitalId) continue;

    const aptId = String(rec.appointmentId || '').trim();
    const linkedApt = aptId ? aptById.get(aptId) || null : null;
    if (aptId) seenAptIds.add(aptId);

    let effectiveRecord: FollowUpRecord = rec;

    if (linkedApt) {
      const actualStage = getActualAppointmentStatus(linkedApt);
      const stageType = getFollowUpTypeForTreatmentStage(actualStage);
      const isClosed = getLeadStatus(linkedApt) === 'Closed';
      const isAptCompleted = linkedApt.followUpStatus === 'completed';

      if ((isNonFollowUpStageStatus(actualStage) || isClosed || isAptCompleted) && rec.status !== 'Follow-up Done') {
        effectiveRecord = {
          ...rec,
          ...(stageType ? { followUpType: stageType } : {}),
          status: 'Follow-up Done',
          completedAt: rec.completedAt || linkedApt.followUpCompletedAt || linkedApt.leadClosedAt || rec.updatedAt,
          completedDate:
            rec.completedDate ||
            String(linkedApt.followUpCompletedAt || linkedApt.leadClosedAt || rec.updatedAt || todayDate).slice(0, 10),
          completedBy: rec.completedBy || linkedApt.followUpCompletedBy || linkedApt.leadClosedBy || rec.updatedBy,
        };
      } else if (stageType && !isClosed) {
        effectiveRecord = {
          ...rec,
          followUpType: stageType,
          status: isAptCompleted ? 'Follow-up Done' : rec.status,
        };
      }
    }

    if (targetType) {
      if (effectiveRecord.followUpType !== targetType) continue;
      if (effectiveRecord.status !== 'Follow-up Done' && linkedApt) {
        const actualStage = getActualAppointmentStatus(linkedApt);
        const stageType = getFollowUpTypeForTreatmentStage(actualStage);
        if (stageType !== targetType || getLeadStatus(linkedApt) === 'Closed') {
          continue;
        }
        if (latestActiveAptIds.size > 0 && !latestActiveAptIds.has(linkedApt.id)) {
          continue;
        }
      }
    }

    reconciled.push(effectiveRecord);
  }

  // Synthesize stage-backed follow-up records for any active stage appointment not yet in followUps
  for (const apt of getLatestActivePatientAppointments(appointments)) {
    if (!apt?.id || seenAptIds.has(apt.id)) continue;
    if (scopedHospitalId && apt.hospitalId !== scopedHospitalId) continue;
    if (getLeadStatus(apt) === 'Closed') continue;
    if (apt.followUpStatus === 'completed') continue;

    const actualStage = getActualAppointmentStatus(apt);
    const stageType = getFollowUpTypeForTreatmentStage(actualStage);
    if (!stageType) continue;
    if (targetType && stageType !== targetType) continue;

    const derivedDate =
      getEffectiveStageNextFollowUpDate(apt) ||
      (apt.packageUpdatedAt ? String(apt.packageUpdatedAt).slice(0, 10) : '') ||
      (apt.appointmentDate ? String(apt.appointmentDate).slice(0, 10) : '') ||
      todayDate;
    const derivedTime = String(apt.nextFollowUpTime || apt.followUpTime || '').trim();
    const latestNote = String(
      apt.followUpNotes || apt.followUpRemarks || apt.packageRemarks || apt.remarks || ''
    ).trim();

    reconciled.push({
      id: apt.id,
      patientId: String(apt.patientId || apt.id),
      patientName: String(apt.patientName || ''),
      patientMobile: String(apt.patientMobile || ''),
      hospitalId: String(apt.hospitalId || ''),
      appointmentId: apt.id,
      followUpType: stageType,
      scheduledDate: derivedDate,
      scheduledTime: derivedTime,
      status: 'Pending',
      latestNote,
      notesHistory: latestNote
        ? [
            {
              id: `derived-${apt.id}`,
              note: latestNote,
              status: 'Pending',
              scheduledDate: derivedDate,
              scheduledTime: derivedTime,
              action: 'created',
              createdAt: String(apt.createdAt || new Date().toISOString()),
              createdBy: String(apt.bookedBy || apt.originalBookedBy || 'Staff'),
            },
          ]
        : [],
      assignedStaffId: String(apt.bookedByUserId || apt.originalBookedByUserId || ''),
      assignedStaffName: String(
        apt.salespersonName || apt.salesPersonName || apt.bookedBy || apt.originalBookedBy || 'Staff'
      ),
      createdAt: String(apt.createdAt || new Date().toISOString()),
      createdBy: String(apt.bookedBy || apt.originalBookedBy || 'Staff'),
      createdByUserId: String(apt.bookedByUserId || ''),
      updatedAt: String(apt.packageUpdatedAt || apt.createdAt || new Date().toISOString()),
      updatedBy: String(apt.bookedBy || 'Staff'),
    });
  }

  return reconciled;
}

export function getSynchronizedStageFollowUpCounts(
  followUps: FollowUpRecord[],
  appointments: Appointment[],
  todayDate: string = getLocalIsoDate()
): SalesStageFollowUpCounts {
  const pkgRecords = resolveSynchronizedFollowUpRecords(followUps, appointments, {
    stageTab: 'package-followup',
    todayDate,
  });
  const surgRecords = resolveSynchronizedFollowUpRecords(followUps, appointments, {
    stageTab: 'surgery-recommended-followup',
    todayDate,
  });
  const genRecords = resolveSynchronizedFollowUpRecords(followUps, appointments, {
    stageTab: 'followup',
    todayDate,
  });

  const pkgCount = organizeFollowUpsDashboard(pkgRecords, todayDate).counts.actionableTotal;
  const surgCount = organizeFollowUpsDashboard(surgRecords, todayDate).counts.actionableTotal;
  const genCount = organizeFollowUpsDashboard(genRecords, todayDate).counts.actionableTotal;

  return {
    'package-followup': pkgCount,
    'surgery-recommended-followup': surgCount,
    followup: genCount,
    total: pkgCount + surgCount + genCount,
  };
}


export function formatBookedByDisplay(
  apt?: Appointment | null,
  allAppointments: Appointment[] = [],
  hospitals: Hospital[] = [],
  patient?: Patient | null,
  viewerRole?: string
): string {
  const resolved = resolveAppointmentBookedBy(apt, allAppointments, hospitals, patient);
  const roleLower = String(resolved.role || apt?.bookedByRole || '').toLowerCase();
  const nameLower = String(resolved.name || '').toLowerCase();
  const rawName = String(resolved.name || '').trim();

  const isSales =
    roleLower.includes('sales') ||
    Boolean(apt?.salespersonName || apt?.salesPersonName) ||
    nameLower.includes('sales') ||
    (apt?.bookedByUserId &&
      !roleLower.includes('front') &&
      !roleLower.includes('hospital') &&
      !roleLower.includes('admin') &&
      !roleLower.includes('acquire opd') &&
      !roleLower.includes('master'));

  const isFrontDesk =
    roleLower.includes('front') ||
    nameLower.includes('front desk') ||
    nameLower.includes('front office');

  const isHospitalAdmin =
    roleLower.includes('hospital admin') ||
    nameLower.includes('hospital admin') ||
    nameLower.includes('hosp admin');

  const isMasterAdmin =
    (roleLower.includes('admin') && !roleLower.includes('hospital')) ||
    nameLower.includes('master admin') ||
    nameLower === 'admin';

  const isAcquireOpd =
    roleLower.includes('acquire opd') ||
    nameLower.includes('acquire opd');

  const viewer = String(viewerRole || '').toLowerCase();
  const isRestrictedViewer = viewer === 'front_desk' || viewer === 'hospital_admin';

  if (isSales) {
    if (isRestrictedViewer) {
      return 'Acquire OPD';
    }
    return rawName || apt?.salespersonName || 'Sales Team';
  }

  if (isFrontDesk) return 'Front Desk';
  if (isHospitalAdmin) return 'Hospital Admin';
  if (isMasterAdmin) return 'Master Admin';
  if (isAcquireOpd) return 'Acquire OPD';

  if (nameLower === 'front office' || nameLower === 'front desk') {
    return 'Front Desk';
  }
  if (nameLower === 'master admin' || nameLower === 'admin') {
    return 'Master Admin';
  }
  if (nameLower === 'hospital admin') {
    return 'Hospital Admin';
  }
  if (nameLower.includes('acquire opd')) {
    return 'Acquire OPD';
  }

  if (isRestrictedViewer && (apt?.bookedByRole === 'Sales Team' || apt?.salespersonName)) {
    return 'Acquire OPD';
  }

  return rawName || 'Front Desk';
}

export type ReportCardKey =
  | 'scheduled'
  | 'arrived'
  | 'surgery_scheduled'
  | 'surgery_completed'
  | 'surgery_recommended'
  | 'package_proposal';

export interface HospitalReportCardDefinition {
  key: ReportCardKey;
  title: string;
  description: string;
}

export const HOSPITAL_REPORT_CARDS: HospitalReportCardDefinition[] = [
  {
    key: 'scheduled',
    title: 'Total Scheduled',
    description: 'Appointments in Scheduled status that have never reached Arrived',
  },
  {
    key: 'arrived',
    title: 'Total Arrived',
    description: 'Patients who have reached Arrived, including all downstream care stages',
  },
  {
    key: 'surgery_scheduled',
    title: 'Total Surgery Scheduled',
    description: 'Appointments that have reached the Surgery Scheduled stage',
  },
  {
    key: 'surgery_completed',
    title: 'Total Surgery Completed',
    description: 'Appointments that have reached Surgery Completed',
  },
  {
    key: 'surgery_recommended',
    title: 'Total Surgery Recommended',
    description: 'Appointments where surgery was recommended during evaluation',
  },
  {
    key: 'package_proposal',
    title: 'Total Package Proposal',
    description: 'Appointments that have reached Package Proposal stage',
  },
];

function normalizeReportStageLabel(status: unknown): string {
  const raw = String(status || '').trim();
  const lower = raw.toLowerCase();
  if (lower === 'follow-up' || lower === 'follow up') return 'Follow Up';
  if (lower === 'cancelled' || lower === 'surgery cancelled') return 'Surgery Cancelled';
  if (lower === 'surgery completed') return 'Surgery Completed';
  if (lower === 'surgery scheduled') return 'Surgery Scheduled';
  if (lower === 'surgery recommended') return 'Surgery Recommended';
  if (lower === 'package proposal') return 'Package Proposal';
  if (lower === 'medication done') return 'Medication Done';
  if (lower === 'follow-up surgery') return 'Follow-Up Surgery';
  if (lower === 'surgery lost') return 'Surgery Lost';
  if (lower === 'not arrived') return 'Not Arrived';
  if (lower === 'no show' || lower === 'no-show') return 'No Show';
  if (lower === 'discharged') return 'Discharged';
  if (lower === 'arrived') return 'Arrived';
  if (lower === 'scheduled') return 'Scheduled';
  return raw;
}

export function deduplicateAppointmentsById(appointments: Appointment[]): Appointment[] {
  const seen = new Set<string>();
  const result: Appointment[] = [];
  for (const apt of appointments) {
    if (!apt) continue;
    const id = String(apt.id || '').trim();
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    result.push(apt);
  }
  return result;
}

export function hasAppointmentReachedArrived(apt: Appointment): boolean {
  if (!apt) return false;
  if (Boolean(apt.registrationCompleted)) return true;
  if (
    Boolean(String(apt.arrivedAt || '').trim()) ||
    Boolean(String(apt.arrivalDate || '').trim()) ||
    Boolean(String(apt.registeredAt || '').trim())
  ) {
    return true;
  }

  const rawStatus = String(apt.status || '').trim();
  const actualStatus = getActualAppointmentStatus(apt);
  if (
    rawStatus !== 'Not Arrived' &&
    rawStatus !== 'No Show' &&
    (isArrivedOrPostArrivalStatus(rawStatus) || isArrivedOrPostArrivalStatus(actualStatus))
  ) {
    return true;
  }

  if (Array.isArray(apt.statusHistory)) {
    for (const entry of apt.statusHistory) {
      if (!entry) continue;
      if (entry.actionType === 'registration_arrival') {
        return true;
      }
      if (entry.status && isArrivedOrPostArrivalStatus(entry.status)) {
        return true;
      }
    }
  }

  return false;
}

export function hasAppointmentReachedStage(apt: Appointment, targetStage: string): boolean {
  if (!apt) return false;
  const targetNorm = normalizeReportStageLabel(targetStage).toLowerCase();
  const rawNorm = normalizeReportStageLabel(apt.status).toLowerCase();
  if (rawNorm === targetNorm) return true;

  const rawStatusTrimmed = String(apt.status || '').trim();
  if (rawStatusTrimmed !== 'Not Arrived' && rawStatusTrimmed !== 'No Show') {
    const actualNorm = normalizeReportStageLabel(getActualAppointmentStatus(apt)).toLowerCase();
    if (actualNorm === targetNorm) return true;
  }

  if (Array.isArray(apt.statusHistory)) {
    for (const entry of apt.statusHistory) {
      if (!entry?.status) continue;
      if (normalizeReportStageLabel(entry.status).toLowerCase() === targetNorm) {
        return true;
      }
    }
  }

  if (
    targetNorm === 'surgery completed' &&
    Boolean(String(apt.leadClosedAt || '').trim()) &&
    rawNorm !== 'surgery cancelled' &&
    rawNorm !== 'surgery lost'
  ) {
    return true;
  }

  return false;
}

export function isStrictScheduledAppointment(apt: Appointment): boolean {
  if (!apt) return false;
  const rawStatus = String(apt.status || 'Scheduled').trim();
  if (
    rawStatus === 'Not Arrived' ||
    rawStatus === 'No Show' ||
    rawStatus === 'Cancelled' ||
    rawStatus === 'Surgery Cancelled' ||
    rawStatus === 'Surgery Lost'
  ) {
    return false;
  }
  const actualStatus = getActualAppointmentStatus(apt);
  if (actualStatus !== 'Scheduled') {
    return false;
  }
  return !hasAppointmentReachedArrived(apt);
}

export function matchesReportCardFilter(apt: Appointment, cardKey: ReportCardKey): boolean {
  switch (cardKey) {
    case 'scheduled':
      return isStrictScheduledAppointment(apt);
    case 'arrived':
      return hasAppointmentReachedArrived(apt);
    case 'surgery_scheduled':
      return hasAppointmentReachedStage(apt, 'Surgery Scheduled');
    case 'surgery_completed':
      return hasAppointmentReachedStage(apt, 'Surgery Completed');
    case 'surgery_recommended':
      return hasAppointmentReachedStage(apt, 'Surgery Recommended');
    case 'package_proposal':
      return hasAppointmentReachedStage(apt, 'Package Proposal');
    default:
      return false;
  }
}

export function getCompletedSurgeryRevenueAmount(apt: Appointment): number | null {
  if (!apt) return null;
  const rawNorm = normalizeReportStageLabel(apt.status).toLowerCase();
  if (
    rawNorm === 'surgery cancelled' ||
    rawNorm === 'surgery lost' ||
    rawNorm === 'not arrived' ||
    rawNorm === 'no show'
  ) {
    return null;
  }
  if (!hasAppointmentReachedStage(apt, 'Surgery Completed')) {
    return null;
  }
  if (
    typeof apt.finalSurgeryAmount === 'number' &&
    Number.isFinite(apt.finalSurgeryAmount) &&
    apt.finalSurgeryAmount >= 0
  ) {
    return apt.finalSurgeryAmount;
  }
  return null;
}

export function computeCompletedSurgeryRevenue(appointments: Appointment[]): {
  totalRevenue: number;
  completedRevenueCount: number;
} {
  const uniqueAppointments = deduplicateAppointmentsById(appointments);
  let totalRevenue = 0;
  let completedRevenueCount = 0;

  for (const apt of uniqueAppointments) {
    const amount = getCompletedSurgeryRevenueAmount(apt);
    if (amount !== null) {
      totalRevenue += amount;
      completedRevenueCount += 1;
    }
  }

  return {
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    completedRevenueCount,
  };
}

export interface HospitalReportMetrics {
  counts: Record<ReportCardKey, number>;
  totalRevenue: number;
  completedRevenueCount: number;
}

export function computeHospitalReportMetrics(appointments: Appointment[]): HospitalReportMetrics {
  const uniqueAppointments = deduplicateAppointmentsById(appointments);
  const counts: Record<ReportCardKey, number> = {
    scheduled: 0,
    arrived: 0,
    surgery_scheduled: 0,
    surgery_completed: 0,
    surgery_recommended: 0,
    package_proposal: 0,
  };

  for (const apt of uniqueAppointments) {
    if (matchesReportCardFilter(apt, 'scheduled')) counts.scheduled += 1;
    if (matchesReportCardFilter(apt, 'arrived')) counts.arrived += 1;
    if (matchesReportCardFilter(apt, 'surgery_scheduled')) counts.surgery_scheduled += 1;
    if (matchesReportCardFilter(apt, 'surgery_completed')) counts.surgery_completed += 1;
    if (matchesReportCardFilter(apt, 'surgery_recommended')) counts.surgery_recommended += 1;
    if (matchesReportCardFilter(apt, 'package_proposal')) counts.package_proposal += 1;
  }

  const { totalRevenue, completedRevenueCount } = computeCompletedSurgeryRevenue(uniqueAppointments);
  return {
    counts,
    totalRevenue,
    completedRevenueCount,
  };
}

export interface ReportPopupFilterOptions {
  searchTerm?: string;
  hospitalFilter?: string;
  sourceFilter?: string;
  visitTypeFilter?: string;
  departmentFilter?: string;
  stageFilter?: string;
  startDate?: string;
  endDate?: string;
  scopedHospitalId?: string;
  viewerRole?: string;
  allAppointments?: Appointment[];
  patients?: Patient[];
  hospitals?: Hospital[];
}

export function applyReportPopupFilters(
  appointments: Appointment[],
  cardKey: ReportCardKey,
  options: ReportPopupFilterOptions = {}
): Appointment[] {
  const uniqueAppointments = deduplicateAppointmentsById(appointments);
  const allAptsForContext = options.allAppointments || uniqueAppointments;
  const patients = options.patients || [];
  const hospitals = options.hospitals || [];
  const q = String(options.searchTerm || '').trim().toLowerCase();

  return uniqueAppointments.filter((apt) => {
    if (options.scopedHospitalId && apt.hospitalId !== options.scopedHospitalId) {
      return false;
    }

    // Always enforce the selected report card's default filter (cannot be cleared)
    if (!matchesReportCardFilter(apt, cardKey)) {
      return false;
    }

    if (
      options.hospitalFilter &&
      options.hospitalFilter !== 'All' &&
      apt.hospitalId !== options.hospitalFilter
    ) {
      return false;
    }

    if (
      options.sourceFilter &&
      options.sourceFilter !== 'All Sources' &&
      options.sourceFilter !== 'All' &&
      apt.bookingSource !== options.sourceFilter
    ) {
      return false;
    }

    if (
      options.departmentFilter &&
      options.departmentFilter !== 'All' &&
      apt.department !== options.departmentFilter
    ) {
      return false;
    }

    if (options.stageFilter && options.stageFilter !== 'All') {
      const effectiveStage =
        String(apt.status || '').trim() === 'Not Arrived'
          ? 'Not Arrived'
          : getActualAppointmentStatus(apt);
      if (apt.status !== options.stageFilter && effectiveStage !== options.stageFilter) {
        return false;
      }
    }

    if (options.startDate && apt.appointmentDate < options.startDate) {
      return false;
    }

    if (options.endDate && apt.appointmentDate > options.endDate) {
      return false;
    }

    const linkedPat = findPatientForAppointment(apt, patients);
    if (options.visitTypeFilter && options.visitTypeFilter !== 'All') {
      const visitType = getAppointmentVisitType(apt, allAptsForContext, linkedPat);
      if (visitType !== options.visitTypeFilter) {
        return false;
      }
    }

    if (q) {
      const bookedBy = formatBookedByDisplay(
        apt,
        allAptsForContext,
        hospitals,
        linkedPat,
        options.viewerRole
      );
      const treatment = apt.surgeryName || apt.chiefComplaint || apt.department || '';
      const haystacks = [
        apt.patientName,
        apt.patientMobile,
        apt.patientId,
        bookedBy,
        treatment,
        apt.bookingSource,
        apt.doctorName,
        apt.department,
      ];
      if (!haystacks.some((val) => String(val || '').toLowerCase().includes(q))) {
        return false;
      }
    }

    return true;
  });
}

export interface SourceReportSummary {
  offlineSources: { label: string; count: number; appointments: Appointment[] }[];
  onlineSources: { label: string; count: number; appointments: Appointment[] }[];
  totalOffline: number;
  totalOnline: number;
  totalSources: number;
  offlineRevenue: number;
  onlineRevenue: number;
  totalRevenue: number;
  completedSurgeriesOffline: Appointment[];
  completedSurgeriesOnline: Appointment[];
}

export function classifyAppointmentSource(apt: Appointment): { category: 'offline' | 'online'; label: string } {
  const rawSource = String(apt.bookingSource || '').trim();

  if (rawSource === 'Friend + Online' || rawSource.toLowerCase().includes('friend')) {
    return { category: 'online', label: 'Friend + Online' };
  }
  if (
    rawSource === 'Google / YouTube / Website' ||
    rawSource.toLowerCase().includes('google') ||
    rawSource.toLowerCase().includes('youtube') ||
    rawSource.toLowerCase().includes('website')
  ) {
    return { category: 'online', label: 'Google / YouTube / Website' };
  }
  if (
    rawSource === 'FB / Insta / WhatsApp' ||
    rawSource.toLowerCase().includes('facebook') ||
    rawSource.toLowerCase().includes('insta') ||
    rawSource.toLowerCase().includes('whatsapp') ||
    rawSource.toLowerCase().includes('fb')
  ) {
    return { category: 'online', label: 'FB / Insta / WhatsApp' };
  }

  if (rawSource === 'Hospital Billboards' || rawSource.toLowerCase().includes('billboard')) {
    return { category: 'offline', label: 'Hospital Billboards' };
  }
  if (rawSource === 'Doctor Recommended' || rawSource.toLowerCase().includes('doctor')) {
    return { category: 'offline', label: 'Doctor Recommended' };
  }
  if (
    rawSource === 'Self / Old Patient / Relative' ||
    rawSource.toLowerCase().includes('self') ||
    rawSource.toLowerCase().includes('old patient') ||
    rawSource.toLowerCase().includes('relative') ||
    rawSource.toLowerCase().includes('phd')
  ) {
    return { category: 'offline', label: 'Self / Old Patient / Relative' };
  }

  return { category: 'offline', label: 'Others' };
}

export function computeSourceReportSummary(appointments: Appointment[]): SourceReportSummary {
  const offlineLabels = [
    'Self / Old Patient / Relative',
    'Hospital Billboards',
    'Doctor Recommended',
    'Others',
  ];
  const onlineLabels = [
    'Friend + Online',
    'Google / YouTube / Website',
    'FB / Insta / WhatsApp',
  ];

  const offlineMap = new Map<string, Appointment[]>();
  offlineLabels.forEach((l) => offlineMap.set(l, []));

  const onlineMap = new Map<string, Appointment[]>();
  onlineLabels.forEach((l) => onlineMap.set(l, []));

  let offlineRevenue = 0;
  let onlineRevenue = 0;
  const completedSurgeriesOffline: Appointment[] = [];
  const completedSurgeriesOnline: Appointment[] = [];

  for (const apt of appointments) {
    const cls = classifyAppointmentSource(apt);
    if (cls.category === 'online') {
      const list = onlineMap.get(cls.label) || onlineMap.get('Google / YouTube / Website')!;
      list.push(apt);
    } else {
      const list = offlineMap.get(cls.label) || offlineMap.get('Others')!;
      list.push(apt);
    }

    if (apt.status === 'Surgery Completed') {
      const rev =
        typeof apt.finalSurgeryAmount === 'number' && !Number.isNaN(apt.finalSurgeryAmount) && apt.finalSurgeryAmount >= 0
          ? apt.finalSurgeryAmount
          : 0;
      if (rev > 0) {
        if (cls.category === 'online') {
          onlineRevenue += rev;
          completedSurgeriesOnline.push(apt);
        } else {
          offlineRevenue += rev;
          completedSurgeriesOffline.push(apt);
        }
      }
    }
  }

  const offlineSources = offlineLabels.map((label) => ({
    label,
    count: (offlineMap.get(label) || []).length,
    appointments: offlineMap.get(label) || [],
  }));

  const onlineSources = onlineLabels.map((label) => ({
    label,
    count: (onlineMap.get(label) || []).length,
    appointments: onlineMap.get(label) || [],
  }));

  const totalOffline = offlineSources.reduce((sum, s) => sum + s.count, 0);
  const totalOnline = onlineSources.reduce((sum, s) => sum + s.count, 0);
  const totalSources = totalOffline + totalOnline;
  const totalRevenue = offlineRevenue + onlineRevenue;

  return {
    offlineSources,
    onlineSources,
    totalOffline,
    totalOnline,
    totalSources,
    offlineRevenue,
    onlineRevenue,
    totalRevenue,
    completedSurgeriesOffline,
    completedSurgeriesOnline,
  };
}

export interface SourceWiseReportRow {
  sourceName: string;
  category: 'offline' | 'online';
  totalPatients: number;
  arrivedCount: number;
  surgeryRecommendedCount: number;
  surgeryCompletedCount: number;
  appointments: Appointment[];
}

export function computeSourceWiseReportRows(appointments: Appointment[]): SourceWiseReportRow[] {
  const sourceMap = new Map<string, { category: 'offline' | 'online'; apts: Appointment[] }>();
  const defaultSources = [
    'Self / Old Patient / Relative',
    'Hospital Billboards',
    'Doctor Recommended',
    'Others',
    'Friend + Online',
    'Google / YouTube / Website',
    'FB / Insta / WhatsApp',
  ];

  for (const s of defaultSources) {
    const cls = classifyAppointmentSource({ bookingSource: s } as Appointment);
    sourceMap.set(s, { category: cls.category, apts: [] });
  }

  for (const apt of appointments) {
    const src = resolveRecordSource(apt, null, appointments);
    const cls = classifyAppointmentSource(apt);
    let entry = sourceMap.get(src);
    if (!entry) {
      entry = { category: cls.category, apts: [] };
      sourceMap.set(src, entry);
    }
    entry.apts.push(apt);
  }

  const rows: SourceWiseReportRow[] = [];
  for (const [sourceName, entry] of sourceMap.entries()) {
    const groupApts = deduplicateAppointmentsById(entry.apts);
    let arrivedCount = 0;
    let surgeryRecommendedCount = 0;
    let surgeryCompletedCount = 0;

    for (const apt of groupApts) {
      if (hasAppointmentReachedArrived(apt)) arrivedCount += 1;
      if (hasAppointmentReachedStage(apt, 'Surgery Recommended')) surgeryRecommendedCount += 1;
      if (hasAppointmentReachedStage(apt, 'Surgery Completed')) surgeryCompletedCount += 1;
    }

    if (groupApts.length > 0 || defaultSources.includes(sourceName)) {
      rows.push({
        sourceName,
        category: entry.category,
        totalPatients: groupApts.length,
        arrivedCount,
        surgeryRecommendedCount,
        surgeryCompletedCount,
        appointments: groupApts,
      });
    }
  }

  return rows.sort((a, b) => b.totalPatients - a.totalPatients || a.sourceName.localeCompare(b.sourceName));
}

export interface DashboardSummaryCardsData {
  revenue: {
    total: number;
    online: number;
    offline: number;
    completedApts: Appointment[];
    onlineApts: Appointment[];
    offlineApts: Appointment[];
  };
  packageProposals: {
    totalCount: number;
    totalAmount: number;
    onlineCount: number;
    onlineAmount: number;
    offlineCount: number;
    offlineAmount: number;
    apts: Appointment[];
    onlineApts: Appointment[];
    offlineApts: Appointment[];
  };
  surgeriesCompleted: {
    totalCount: number;
    totalAmount: number;
    onlineCount: number;
    onlineAmount: number;
    offlineCount: number;
    offlineAmount: number;
    apts: Appointment[];
    onlineApts: Appointment[];
    offlineApts: Appointment[];
  };
  surgeriesCancelled: {
    totalCount: number;
    totalAmount: number;
    onlineCount: number;
    onlineAmount: number;
    offlineCount: number;
    offlineAmount: number;
    apts: Appointment[];
    onlineApts: Appointment[];
    offlineApts: Appointment[];
  };
}

export function computeDashboardSummaryCards(appointments: Appointment[]): DashboardSummaryCardsData {
  const completedApts = appointments.filter((a) => a.status === 'Surgery Completed');
  const packageApts = appointments.filter(
    (a) => a.status === 'Package Proposal' || (a.packageAmount != null && a.status !== 'Cancelled')
  );
  const cancelledApts = appointments.filter(
    (a) => a.status === 'Surgery Cancelled' || a.status === 'Surgery Lost' || a.status === 'Cancelled'
  );

  let totalRev = 0;
  let onlineRev = 0;
  let offlineRev = 0;
  const completedOnline: Appointment[] = [];
  const completedOffline: Appointment[] = [];

  for (const apt of completedApts) {
    const rev =
      typeof apt.finalSurgeryAmount === 'number' && !Number.isNaN(apt.finalSurgeryAmount) && apt.finalSurgeryAmount >= 0
        ? apt.finalSurgeryAmount
        : 0;
    const cls = classifyAppointmentSource(apt);
    totalRev += rev;
    if (cls.category === 'online') {
      onlineRev += rev;
      completedOnline.push(apt);
    } else {
      offlineRev += rev;
      completedOffline.push(apt);
    }
  }

  let pkgTotalAmt = 0;
  let pkgOnlineAmt = 0;
  let pkgOfflineAmt = 0;
  const pkgOnline: Appointment[] = [];
  const pkgOffline: Appointment[] = [];
  for (const apt of packageApts) {
    const amt = apt.packageAmount ?? apt.surgeryBudget ?? 0;
    const cls = classifyAppointmentSource(apt);
    pkgTotalAmt += amt;
    if (cls.category === 'online') {
      pkgOnlineAmt += amt;
      pkgOnline.push(apt);
    } else {
      pkgOfflineAmt += amt;
      pkgOffline.push(apt);
    }
  }

  let cancelledTotalAmt = 0;
  let cancelledOnlineAmt = 0;
  let cancelledOfflineAmt = 0;
  const cancelledOnline: Appointment[] = [];
  const cancelledOffline: Appointment[] = [];
  for (const apt of cancelledApts) {
    const amt = apt.packageAmount ?? apt.surgeryBudget ?? apt.finalSurgeryAmount ?? 0;
    const cls = classifyAppointmentSource(apt);
    cancelledTotalAmt += amt;
    if (cls.category === 'online') {
      cancelledOnlineAmt += amt;
      cancelledOnline.push(apt);
    } else {
      cancelledOfflineAmt += amt;
      cancelledOffline.push(apt);
    }
  }

  return {
    revenue: {
      total: totalRev,
      online: onlineRev,
      offline: offlineRev,
      completedApts,
      onlineApts: completedOnline,
      offlineApts: completedOffline,
    },
    packageProposals: {
      totalCount: packageApts.length,
      totalAmount: pkgTotalAmt,
      onlineCount: pkgOnline.length,
      onlineAmount: pkgOnlineAmt,
      offlineCount: pkgOffline.length,
      offlineAmount: pkgOfflineAmt,
      apts: packageApts,
      onlineApts: pkgOnline,
      offlineApts: pkgOffline,
    },
    surgeriesCompleted: {
      totalCount: completedApts.length,
      totalAmount: totalRev,
      onlineCount: completedOnline.length,
      onlineAmount: onlineRev,
      offlineCount: completedOffline.length,
      offlineAmount: offlineRev,
      apts: completedApts,
      onlineApts: completedOnline,
      offlineApts: completedOffline,
    },
    surgeriesCancelled: {
      totalCount: cancelledApts.length,
      totalAmount: cancelledTotalAmt,
      onlineCount: cancelledOnline.length,
      onlineAmount: cancelledOnlineAmt,
      offlineCount: cancelledOffline.length,
      offlineAmount: cancelledOfflineAmt,
      apts: cancelledApts,
      onlineApts: cancelledOnline,
      offlineApts: cancelledOffline,
    },
  };
}

export function resolveRecordSource(
  apt?: Partial<Appointment> | null,
  patient?: Partial<Patient> | null,
  allAppointments: Appointment[] = []
): string {
  const aptSource = String(apt?.bookingSource || '').trim();
  if (aptSource) return aptSource;

  const patSource = String(patient?.howDidYouHearAboutUs || '').trim();
  if (patSource) return patSource;

  if (apt && (apt.patientId || apt.patientMobile)) {
    const targetMobile = normalizeMobileKey(apt.patientMobile);
    const matched = allAppointments.find(
      (a) =>
        a.id !== apt.id &&
        ((apt.patientId && a.patientId === apt.patientId) ||
          (targetMobile && normalizeMobileKey(a.patientMobile) === targetMobile)) &&
        String(a.bookingSource || '').trim()
    );
    if (matched && String(matched.bookingSource || '').trim()) {
      return matched.bookingSource.trim();
    }
  }

  return '—';
}

export const PENDING_ARRIVED_STATUS_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
  requiresPopup: boolean;
}> = [
  { value: 'Arrived', label: 'Arrived', requiresPopup: false },
  { value: 'Medication Done', label: 'Medication Done', requiresPopup: false },
  { value: 'Package Proposal', label: 'Package Proposal', requiresPopup: true },
  { value: 'Surgery Recommended', label: 'Surgery Recommended', requiresPopup: true },
  { value: 'Surgery Scheduled', label: 'Surgery Scheduled', requiresPopup: true },
  { value: 'Follow Up', label: 'Follow-Up', requiresPopup: true },
  { value: 'Surgery Completed', label: 'Surgery Completed', requiresPopup: true },
  { value: 'Surgery Cancelled', label: 'Surgery Cancelled', requiresPopup: true },
  { value: 'No Show', label: 'No Show', requiresPopup: false },
];

export interface PendingTaskItem {
  id: string;
  appointment: Appointment;
  patientId: string;
  patientName: string;
  patientMobile: string;
  hospitalId: string;
  hospitalName: string;
  treatment: string;
  appointmentDate: string;
  appointmentTime: string;
  source: string;
  visitType: 'New' | 'Revisit';
  bookedBy: string;
  currentStatus: string;
  clinicalRemarks?: string;
}

export function isAppointmentPendingArrivedUpdate(apt: Appointment): boolean {
  if (!apt) return false;
  const rawStatus = String(apt.status || '').trim();
  if (rawStatus !== 'Arrived') return false;
  return getActualAppointmentStatus(apt) === 'Arrived';
}

export function filterAppointmentsForPendingTasks(
  appointments: Appointment[],
  currentUser:
    | Pick<UserAccount, 'id' | 'name' | 'role' | 'hospitalId'>
    | null
    | undefined,
  scopedHospitalId?: string
): Appointment[] {
  if (!currentUser) return [];

  if (currentUser.role === 'admin') {
    return appointments;
  }

  if (currentUser.role === 'sales') {
    return appointments.filter((apt) => isAppointmentOwnedBySalesUser(apt, currentUser));
  }

  if (currentUser.role === 'front_desk' || currentUser.role === 'hospital_admin') {
    const hospId = currentUser.hospitalId || scopedHospitalId;
    if (!hospId) return appointments;
    return appointments.filter((apt) => apt.hospitalId === hospId);
  }

  return appointments;
}

export function computePendingArrivalTasks(
  appointments: Appointment[],
  currentUser:
    | Pick<UserAccount, 'id' | 'name' | 'role' | 'hospitalId'>
    | null
    | undefined,
  hospitals: Hospital[] = [],
  patients: Patient[] = [],
  todayDate: string = getLocalIsoDate(),
  scopedHospitalId?: string
): PendingTaskItem[] {
  const uniqueAppointments = deduplicateAppointmentsById(appointments);
  const scoped = filterAppointmentsForPendingTasks(
    uniqueAppointments,
    currentUser,
    scopedHospitalId
  );

  const tasks: PendingTaskItem[] = [];
  const addedIds = new Set<string>();

  for (const apt of scoped) {
    if (!isAppointmentPendingArrivedUpdate(apt)) continue;

    const hospName = resolveHospitalName(apt.hospitalId, hospitals);
    const linkedPatient =
      patients.find(
        (p) =>
          (apt.patientId && (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
          (apt.patientMobile &&
            normalizeMobileKey(p.mobile) === normalizeMobileKey(apt.patientMobile))
      ) || null;

    const source = resolveRecordSource(apt, linkedPatient, uniqueAppointments);
    const visitType = getAppointmentVisitType(apt, uniqueAppointments, linkedPatient);
    const bookedBy = formatBookedByDisplay(
      apt,
      uniqueAppointments,
      hospitals,
      linkedPatient,
      currentUser?.role
    );
    const treatment =
      String(apt.chiefComplaint || '').trim() ||
      String(apt.surgeryName || '').trim() ||
      String(apt.department || '').trim() ||
      '—';

    tasks.push({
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
    });
  }

  tasks.sort((a, b) => {
    const dateDiff = String(b.appointmentDate || '').localeCompare(String(a.appointmentDate || ''));
    if (dateDiff !== 0) return dateDiff;
    const timeA = getAppointmentTimeMinutes(a.appointmentTime);
    const timeB = getAppointmentTimeMinutes(b.appointmentTime);
    return timeA - timeB;
  });

  return tasks;
}

export function isAppointmentOverdueScheduled(
  apt: Appointment,
  now: Date = new Date()
): boolean {
  if (!apt) return false;

  // 1. Must not have reached arrived or completed registration
  if (hasAppointmentReachedArrived(apt) || isOpdRegisteredAppointment(apt)) {
    return false;
  }

  // 2. Exclude statuses that transitioned away from Scheduled
  const rawStatus = String(apt.status || '').trim();
  const actualStatus = getActualAppointmentStatus(apt);

  const nonScheduledStatuses = [
    'arrived',
    'no show',
    'no-show',
    'cancelled',
    'not arrived',
    'surgery cancelled',
    'surgery lost',
    'surgery completed',
    'medication done',
    'package proposal',
    'surgery recommended',
    'surgery scheduled',
    'follow up',
    'follow-up',
    'follow-up surgery',
    'discharged',
    'revisit',
  ];

  if (
    nonScheduledStatuses.includes(rawStatus.toLowerCase()) ||
    nonScheduledStatuses.includes(actualStatus.toLowerCase())
  ) {
    return false;
  }

  if (rawStatus !== 'Scheduled' && actualStatus !== 'Scheduled') {
    return false;
  }

  // 3. Appointment Date checking
  const dateStr = String(apt.appointmentDate || '').trim().slice(0, 10);
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;

  const todayIso = getLocalIsoDate(now);

  // If appointment date is strictly in the past (before today)
  if (dateStr < todayIso) {
    return true;
  }

  // If appointment date is strictly in the future (after today)
  if (dateStr > todayIso) {
    return false;
  }

  // 4. Appointment date is TODAY. Check appointment time.
  const timeStr = String(apt.appointmentTime || '').trim();
  if (!timeStr) {
    return false;
  }

  const timeMinutes = getAppointmentTimeMinutes(timeStr);
  if (timeMinutes !== -1) {
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    return timeMinutes < currentMinutes;
  }

  const scheduledMs = parseAppointmentDateTimeMs(dateStr, timeStr);
  if (scheduledMs !== null) {
    return scheduledMs < now.getTime();
  }

  return false;
}

export function computeOverdueScheduledPendingTasks(
  appointments: Appointment[],
  currentUser:
    | Pick<UserAccount, 'id' | 'name' | 'role' | 'hospitalId'>
    | null
    | undefined,
  hospitals: Hospital[] = [],
  patients: Patient[] = [],
  now: Date = new Date(),
  scopedHospitalId?: string
): PendingTaskItem[] {
  const uniqueAppointments = deduplicateAppointmentsById(appointments);
  const scoped = filterAppointmentsForPendingTasks(
    uniqueAppointments,
    currentUser,
    scopedHospitalId
  );

  const tasks: PendingTaskItem[] = [];

  for (const apt of scoped) {
    if (!isAppointmentOverdueScheduled(apt, now)) continue;

    const hospName = resolveHospitalName(apt.hospitalId, hospitals);
    const linkedPatient =
      patients.find(
        (p) =>
          (apt.patientId && (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
          (apt.patientMobile &&
            normalizeMobileKey(p.mobile) === normalizeMobileKey(apt.patientMobile))
      ) || null;

    const source = resolveRecordSource(apt, linkedPatient, uniqueAppointments);
    const visitType = getAppointmentVisitType(apt, uniqueAppointments, linkedPatient);
    const bookedBy = formatBookedByDisplay(
      apt,
      uniqueAppointments,
      hospitals,
      linkedPatient,
      currentUser?.role
    );
    const treatment =
      String(apt.chiefComplaint || '').trim() ||
      String(apt.surgeryName || '').trim() ||
      String(apt.department || '').trim() ||
      '—';

    const rawNotes = (apt as any).patientNotes || (apt as any).notes;
    const latestPatientNote =
      Array.isArray(rawNotes) && rawNotes.length > 0
        ? (rawNotes[0]?.noteText || rawNotes[0]?.text)
        : undefined;

    const clinicalRemarks =
      String(apt.remarks || '').trim() ||
      (latestPatientNote ? String(latestPatientNote).trim() : '') ||
      String(apt.chiefComplaint || '').trim() ||
      '—';

    tasks.push({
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
      clinicalRemarks,
    });
  }

  // Sort chronologically: oldest overdue appointment first
  tasks.sort((a, b) => {
    const dateDiff = String(a.appointmentDate || '').localeCompare(String(b.appointmentDate || ''));
    if (dateDiff !== 0) return dateDiff;
    const timeA = getAppointmentTimeMinutes(a.appointmentTime);
    const timeB = getAppointmentTimeMinutes(b.appointmentTime);
    return timeA - timeB;
  });

  return tasks;
}

export type TreatmentMetricFilter =
  | 'all'
  | 'scheduled'
  | 'arrived'
  | 'surgery_recommended'
  | 'package_proposal'
  | 'surgery_scheduled'
  | 'surgery_completed';

export interface TreatmentReportItem {
  key: string;
  treatmentName: string;
  department?: string;
  isConfigured: boolean;
  totalVisits: number;
  scheduledCount: number;
  arrivedCount: number;
  surgeryRecommendedCount: number;
  packageProposalCount: number;
  surgeryScheduledCount: number;
  surgeryCompletedCount: number;
  totalRevenue: number;
  appointments: Appointment[];
}

export interface TreatmentReportSummary {
  treatments: TreatmentReportItem[];
  totalRevenue: number;
  totalAppointments: number;
}

export function resolveAppointmentTreatmentName(
  apt: Appointment,
  patient?: Patient | null
): string {
  const chief = String(apt.chiefComplaint || '').trim();
  if (chief && chief.toLowerCase() !== 'other') {
    return chief;
  }
  const patCond = String(patient?.condition || '').trim();
  if (patCond && patCond.toLowerCase() !== 'other') {
    return patCond;
  }
  const surg = String(apt.surgeryName || '').trim();
  if (surg && surg.toLowerCase() !== 'other') {
    return surg;
  }
  if (chief) {
    return chief;
  }
  return 'Unspecified';
}

export function matchesTreatmentMetricFilter(
  apt: Appointment,
  metricFilter: TreatmentMetricFilter
): boolean {
  switch (metricFilter) {
    case 'all':
      return true;
    case 'scheduled':
      return isStrictScheduledAppointment(apt);
    case 'arrived':
      return hasAppointmentReachedArrived(apt);
    case 'surgery_recommended':
      return hasAppointmentReachedStage(apt, 'Surgery Recommended');
    case 'package_proposal':
      return hasAppointmentReachedStage(apt, 'Package Proposal');
    case 'surgery_scheduled':
      return hasAppointmentReachedStage(apt, 'Surgery Scheduled');
    case 'surgery_completed':
      return hasAppointmentReachedStage(apt, 'Surgery Completed');
    default:
      return true;
  }
}

export function computeTreatmentReportSummary(
  appointments: Appointment[],
  configuredTreatments: HospitalTreatment[] = [],
  hospitalId = '',
  patients: Patient[] = []
): TreatmentReportSummary {
  const uniqueAppointments = deduplicateAppointmentsById(appointments).filter((apt) =>
    hospitalId ? apt.hospitalId === hospitalId : true
  );

  const rawConfigured = configuredTreatments.filter(
    (t) =>
      Boolean(t && String(t.name || '').trim()) &&
      (!hospitalId || !t.hospitalId || t.hospitalId === hospitalId)
  );

  // Deduplicate exact (name, department) entries first so identical entries don't trigger department suffixing
  const seenConfiguredPairs = new Set<string>();
  const scopedConfigured: HospitalTreatment[] = [];
  for (const t of rawConfigured) {
    const cleanName = t.name.trim().toLowerCase();
    const cleanDept = String(t.department || '').trim().toLowerCase();
    const pairKey = `${cleanName}::${cleanDept}`;
    if (seenConfiguredPairs.has(pairKey)) continue;
    seenConfiguredPairs.add(pairKey);
    scopedConfigured.push(t);
  }

  const nameCounts = new Map<string, number>();
  for (const t of scopedConfigured) {
    const k = t.name.trim().toLowerCase();
    nameCounts.set(k, (nameCounts.get(k) || 0) + 1);
  }

  interface Bucket {
    key: string;
    treatmentName: string;
    baseNameLower: string;
    department?: string;
    isConfigured: boolean;
    appointments: Appointment[];
  }

  const buckets: Bucket[] = [];
  const bucketByKey = new Map<string, Bucket>();
  const bucketsByBaseName = new Map<string, Bucket[]>();

  for (const t of scopedConfigured) {
    const cleanName = t.name.trim();
    const cleanDept = String(t.department || '').trim();
    const isDuplicateName = (nameCounts.get(cleanName.toLowerCase()) || 0) > 1;
    const displayName = isDuplicateName && cleanDept ? `${cleanName} (${cleanDept})` : cleanName;
    const key = displayName.toLowerCase();
    if (bucketByKey.has(key)) continue;

    const bucket: Bucket = {
      key,
      treatmentName: displayName,
      baseNameLower: cleanName.toLowerCase(),
      department: cleanDept || undefined,
      isConfigured: true,
      appointments: [],
    };
    buckets.push(bucket);
    bucketByKey.set(key, bucket);
    const list = bucketsByBaseName.get(bucket.baseNameLower) || [];
    list.push(bucket);
    bucketsByBaseName.set(bucket.baseNameLower, list);
  }

  for (const apt of uniqueAppointments) {
    const linkedPat = findPatientForAppointment(apt, patients);
    const resolvedName = resolveAppointmentTreatmentName(apt, linkedPat);
    const resolvedLower = resolvedName.toLowerCase();

    let targetBucket = bucketByKey.get(resolvedLower);
    if (!targetBucket) {
      const baseCandidates = bucketsByBaseName.get(resolvedLower);
      if (baseCandidates && baseCandidates.length === 1) {
        targetBucket = baseCandidates[0];
      } else if (baseCandidates && baseCandidates.length > 1) {
        const aptDept = String(apt.department || '').trim().toLowerCase();
        targetBucket =
          baseCandidates.find(
            (b) => b.department && b.department.toLowerCase() === aptDept
          ) || baseCandidates[0];
      }
    }

    if (!targetBucket) {
      targetBucket = {
        key: resolvedLower,
        treatmentName: resolvedName,
        baseNameLower: resolvedLower,
        isConfigured: false,
        appointments: [],
      };
      buckets.push(targetBucket);
      bucketByKey.set(resolvedLower, targetBucket);
      const list = bucketsByBaseName.get(resolvedLower) || [];
      list.push(targetBucket);
      bucketsByBaseName.set(resolvedLower, list);
    }

    targetBucket.appointments.push(apt);
  }

  const items: TreatmentReportItem[] = buckets.map((bucket) => {
    const groupApts = deduplicateAppointmentsById(bucket.appointments);
    let scheduledCount = 0;
    let arrivedCount = 0;
    let surgeryRecommendedCount = 0;
    let packageProposalCount = 0;
    let surgeryScheduledCount = 0;
    let surgeryCompletedCount = 0;

    for (const apt of groupApts) {
      if (matchesTreatmentMetricFilter(apt, 'scheduled')) scheduledCount += 1;
      if (matchesTreatmentMetricFilter(apt, 'arrived')) arrivedCount += 1;
      if (matchesTreatmentMetricFilter(apt, 'surgery_recommended')) surgeryRecommendedCount += 1;
      if (matchesTreatmentMetricFilter(apt, 'package_proposal')) packageProposalCount += 1;
      if (matchesTreatmentMetricFilter(apt, 'surgery_scheduled')) surgeryScheduledCount += 1;
      if (matchesTreatmentMetricFilter(apt, 'surgery_completed')) surgeryCompletedCount += 1;
    }

    const { totalRevenue } = computeCompletedSurgeryRevenue(groupApts);

    return {
      key: bucket.key,
      treatmentName: bucket.treatmentName,
      department: bucket.department,
      isConfigured: bucket.isConfigured,
      totalVisits: groupApts.length,
      scheduledCount,
      arrivedCount,
      surgeryRecommendedCount,
      packageProposalCount,
      surgeryScheduledCount,
      surgeryCompletedCount,
      totalRevenue,
      appointments: groupApts,
    };
  });

  items.sort((a, b) => {
    if (a.isConfigured !== b.isConfigured) return a.isConfigured ? -1 : 1;
    if (b.totalVisits !== a.totalVisits) return b.totalVisits - a.totalVisits;
    return a.treatmentName.localeCompare(b.treatmentName);
  });

  const { totalRevenue } = computeCompletedSurgeryRevenue(uniqueAppointments);
  return {
    treatments: items,
    totalRevenue,
    totalAppointments: uniqueAppointments.length,
  };
}

export interface TreatmentReportPopupFilterOptions {
  metricFilter?: TreatmentMetricFilter;
  searchTerm?: string;
  startDate?: string;
  endDate?: string;
  scopedHospitalId?: string;
  viewerRole?: string;
  allAppointments?: Appointment[];
  patients?: Patient[];
  hospitals?: Hospital[];
}

export function applyTreatmentReportPopupFilters(
  treatmentAppointments: Appointment[],
  options: TreatmentReportPopupFilterOptions = {}
): Appointment[] {
  const uniqueAppointments = deduplicateAppointmentsById(treatmentAppointments);
  const allAptsForContext = options.allAppointments || uniqueAppointments;
  const patients = options.patients || [];
  const hospitals = options.hospitals || [];
  const metricFilter = options.metricFilter || 'all';
  const q = String(options.searchTerm || '').trim().toLowerCase();

  return uniqueAppointments.filter((apt) => {
    if (options.scopedHospitalId && apt.hospitalId !== options.scopedHospitalId) {
      return false;
    }

    if (!matchesTreatmentMetricFilter(apt, metricFilter)) {
      return false;
    }

    if (options.startDate && apt.appointmentDate < options.startDate) {
      return false;
    }

    if (options.endDate && apt.appointmentDate > options.endDate) {
      return false;
    }

    if (q) {
      const linkedPat = findPatientForAppointment(apt, patients);
      const bookedBy = formatBookedByDisplay(
        apt,
        allAptsForContext,
        hospitals,
        linkedPat,
        options.viewerRole
      );
      const resolvedTreatment = resolveAppointmentTreatmentName(apt, linkedPat);
      const haystacks = [
        apt.patientName,
        apt.patientMobile,
        bookedBy,
        resolvedTreatment,
        apt.chiefComplaint,
        apt.surgeryName,
        apt.bookingSource,
        apt.status,
        apt.doctorName,
      ];
      if (!haystacks.some((val) => String(val || '').toLowerCase().includes(q))) {
        return false;
      }
    }

    return true;
  });
}

export type BudgetMatchStatus =
  | 'within_budget'
  | 'partial_match'
  | 'above_budget'
  | 'no_price'
  | 'no_filter';

export interface PriceRange {
  min: number;
  max: number;
}

export interface BudgetMatchEvaluation {
  status: BudgetMatchStatus;
  label: string;
  score: number;
}

export interface HospitalDirectoryFilters {
  treatment?: string;
  minBudget?: number | null;
  maxBudget?: number | null;
  location?: string;
  hospitalName?: string;
  doctorName?: string;
  availabilityDay?: string;
  availabilityTime?: string;
  sortBy?: 'best_match' | 'price_low' | 'price_high' | 'name';
}

export interface DirectoryHospitalTreatmentMatch {
  treatment: HospitalTreatment;
  priceRange: PriceRange | null;
  formattedPriceRange: string;
  budgetEvaluation: BudgetMatchEvaluation;
}

export interface DirectoryHospitalMatch {
  hospital: Hospital;
  matchedTreatment: DirectoryHospitalTreatmentMatch | null;
  allTreatments: DirectoryHospitalTreatmentMatch[];
  overallPriceRange: PriceRange | null;
  formattedOverallPriceRange: string;
  budgetEvaluation: BudgetMatchEvaluation;
  associatedDoctors: Doctor[];
  matchingDoctors: Doctor[];
  hospitalTimings: string;
  areaDisplay: string;
}

export interface DirectoryDoctorHospitalAssociation {
  doctorId: string;
  hospitalId: string;
  hospitalName: string;
  hospitalAddress: string;
  hospitalArea: string;
  hospitalPhone: string;
  consultationDays: string;
  consultationTimings: string;
  availableDaysList: WeekDay[];
  priceRange: PriceRange | null;
  formattedPriceRange: string;
  budgetEvaluation: BudgetMatchEvaluation;
}

export interface DirectoryDoctorMatch {
  primaryDoctor: Doctor;
  associatedHospitals: DirectoryDoctorHospitalAssociation[];
  treatmentsPerformed: string[];
  matchedTreatmentName: string;
  bestPriceRange: PriceRange | null;
  formattedPriceRange: string;
  budgetEvaluation: BudgetMatchEvaluation;
}

export function getTreatmentPriceRange(treatment?: HospitalTreatment | null): PriceRange | null {
  if (!treatment) return null;
  const directCost =
    typeof treatment.surgeryCost === 'number' && !Number.isNaN(treatment.surgeryCost) && treatment.surgeryCost > 0
      ? treatment.surgeryCost
      : null;
  const minVal =
    typeof treatment.minPrice === 'number' && !Number.isNaN(treatment.minPrice) && treatment.minPrice > 0
      ? treatment.minPrice
      : directCost ??
        (typeof treatment.price === 'number' && !Number.isNaN(treatment.price) && treatment.price > 0
          ? treatment.price
          : 0);
  const maxVal =
    typeof treatment.maxPrice === 'number' && !Number.isNaN(treatment.maxPrice) && treatment.maxPrice > 0
      ? treatment.maxPrice
      : minVal;
  if (minVal <= 0 && maxVal <= 0) return null;
  return {
    min: Math.min(minVal, maxVal),
    max: Math.max(minVal, maxVal),
  };
}

export function formatTreatmentPriceRange(range: PriceRange | null): string {
  if (!range || (range.min <= 0 && range.max <= 0)) {
    return 'Price not configured';
  }
  return `${formatCurrency(range.min)} – ${formatCurrency(range.max)}`;
}

export function evaluateBudgetMatch(
  range: PriceRange | null,
  minBudget?: number | null,
  maxBudget?: number | null
): BudgetMatchEvaluation {
  const hasMin = typeof minBudget === 'number' && !Number.isNaN(minBudget) && minBudget > 0;
  const hasMax = typeof maxBudget === 'number' && !Number.isNaN(maxBudget) && maxBudget > 0;

  if (!hasMin && !hasMax) {
    return {
      status: 'no_filter',
      label: 'Available',
      score: 50,
    };
  }

  if (!range || (range.min <= 0 && range.max <= 0)) {
    return {
      status: 'no_price',
      label: 'Cost On Request',
      score: 10,
    };
  }

  const isSingleTargetBudget =
    (!hasMin && hasMax) || (hasMin && !hasMax) || (hasMin && hasMax && minBudget === maxBudget);
  const bMin = hasMin && hasMax ? Math.min(minBudget!, maxBudget!) : 0;
  const bMax = hasMin && hasMax ? Math.max(minBudget!, maxBudget!) : hasMax ? maxBudget! : minBudget!;

  if (range.min > bMax) {
    const overagePenalty = Math.min(18, Math.round((range.min - bMax) / 5000));
    return {
      status: 'above_budget',
      label: 'Above Budget',
      score: Math.max(1, 25 - overagePenalty),
    };
  }

  if (isSingleTargetBudget) {
    const midpoint = (range.min + range.max) / 2;
    if (range.max <= bMax || (range.min < bMax && midpoint <= bMax)) {
      return {
        status: 'within_budget',
        label: 'Within Budget',
        score: range.max <= bMax ? 100 : 95,
      };
    }
    return {
      status: 'partial_match',
      label: 'Partially Within Budget',
      score: 75,
    };
  }

  if (range.max <= bMax && range.max >= bMin) {
    return {
      status: 'within_budget',
      label: 'Within Budget',
      score: 100,
    };
  }

  if (range.max < bMin) {
    return {
      status: 'within_budget',
      label: 'Within Budget',
      score: 90,
    };
  }

  return {
    status: 'partial_match',
    label: 'Partially Within Budget',
    score: 75,
  };
}

function normalizeTreatmentToken(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\b(surgery|procedure|treatment|operation|repair|removal|laser)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/s\b/g, '');
}

export function matchesTreatmentQuery(candidateName: string, queryTreatment: string): boolean {
  const cleanCandidate = String(candidateName || '').trim().toLowerCase();
  const cleanQuery = String(queryTreatment || '').trim().toLowerCase();
  if (!cleanQuery || cleanQuery === 'all') return true;
  if (!cleanCandidate) return false;
  if (cleanCandidate === cleanQuery) return true;
  if (cleanCandidate.includes(cleanQuery) || cleanQuery.includes(cleanCandidate)) return true;

  const normCandidate = normalizeTreatmentToken(cleanCandidate);
  const normQuery = normalizeTreatmentToken(cleanQuery);
  if (normCandidate && normQuery) {
    if (normCandidate === normQuery) return true;
    if (normCandidate.includes(normQuery) || normQuery.includes(normCandidate)) return true;
  }
  return false;
}

export function formatDoctorScheduleSummary(doctor: Doctor): {
  daysText: string;
  timingsText: string;
  activeDays: WeekDay[];
} {
  const schedule: DoctorScheduleSlot[] = Array.isArray(doctor.availability)
    ? doctor.availability.filter((s): s is DoctorScheduleSlot => Boolean(s && s.day))
    : [];

  if (schedule.length === 0) {
    return {
      daysText: 'Mon – Sat',
      timingsText: '09:00 AM – 05:00 PM',
      activeDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    };
  }

  const orderedDays = WEEK_DAYS.filter((day) => schedule.some((s) => s.day === day));
  let daysText = orderedDays.join(', ');
  if (
    orderedDays.length === 6 &&
    orderedDays[0] === 'Mon' &&
    orderedDays[5] === 'Sat'
  ) {
    daysText = 'Mon – Sat';
  } else if (orderedDays.length === 7) {
    daysText = 'Mon – Sun';
  } else if (
    orderedDays.length === 5 &&
    orderedDays[0] === 'Mon' &&
    orderedDays[4] === 'Fri'
  ) {
    daysText = 'Mon – Fri';
  }

  const slotTimes = new Set<string>();
  for (const s of schedule) {
    if (s.startTime && s.endTime) {
      slotTimes.add(`${s.startTime} – ${s.endTime}`);
    }
  }

  const timingsText =
    slotTimes.size > 0 ? Array.from(slotTimes).slice(0, 2).join(' | ') : '09:00 AM – 05:00 PM';

  return {
    daysText: daysText || 'Mon – Sat',
    timingsText,
    activeDays: orderedDays.length > 0 ? orderedDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  };
}

export function doesDoctorMatchAvailabilityFilter(
  doctor: Doctor,
  availabilityDay?: string,
  availabilityTime?: string
): boolean {
  const dayFilter = String(availabilityDay || '').trim();
  const timeFilter = String(availabilityTime || '').trim().toLowerCase();

  if (
    (!dayFilter || dayFilter === 'All' || dayFilter === 'Any Day') &&
    (!timeFilter || timeFilter === 'all' || timeFilter === 'any time')
  ) {
    return true;
  }

  const schedule: DoctorScheduleSlot[] = Array.isArray(doctor.availability)
    ? doctor.availability.filter((s): s is DoctorScheduleSlot => Boolean(s && s.day))
    : [];

  if (dayFilter && dayFilter !== 'All' && dayFilter !== 'Any Day') {
    if (schedule.length > 0) {
      const hasDay = schedule.some((s) => s.day.toLowerCase() === dayFilter.toLowerCase());
      if (!hasDay) return false;
    } else if (dayFilter.toLowerCase() === 'sun') {
      return false;
    }
  }

  if (timeFilter && timeFilter !== 'all' && timeFilter !== 'any time') {
    if (schedule.length > 0) {
      const relevantSlots =
        dayFilter && dayFilter !== 'All' && dayFilter !== 'Any Day'
          ? schedule.filter((s) => s.day.toLowerCase() === dayFilter.toLowerCase())
          : schedule;
      const matchesShift = relevantSlots.some((s) => {
        const startMin = getAppointmentTimeMinutes(s.startTime || '09:00 AM');
        const endMin = getAppointmentTimeMinutes(s.endTime || '05:00 PM');
        if (timeFilter === 'morning') {
          return startMin < 12 * 60;
        }
        if (timeFilter === 'afternoon' || timeFilter === 'evening') {
          return endMin >= 14 * 60;
        }
        if (timeFilter === 'full day') {
          return startMin < 12 * 60 && endMin >= 16 * 60;
        }
        const combinedTime = `${s.startTime || ''} ${s.endTime || ''}`.toLowerCase();
        return combinedTime.includes(timeFilter);
      });
      if (!matchesShift) return false;
    }
  }

  return true;
}

export function getDoctorTreatmentsPerformed(
  doctor: Doctor,
  hospital?: Hospital | null
): string[] {
  const explicit = Array.isArray(doctor.treatments)
    ? doctor.treatments.map((t) => String(t || '').trim()).filter(Boolean)
    : [];

  if (explicit.length > 0) {
    return Array.from(new Set(explicit));
  }

  const derived: string[] = [];
  const docDept = String(doctor.department || '').trim().toLowerCase();
  const docSpec = String(doctor.specialization || '').trim().toLowerCase();

  if (hospital && Array.isArray(hospital.treatments)) {
    for (const t of hospital.treatments) {
      const tDept = String(t.department || '').trim().toLowerCase();
      if ((docDept && tDept === docDept) || (docSpec && matchesTreatmentQuery(docSpec, t.name))) {
        derived.push(t.name);
      }
    }
  }

  return Array.from(new Set(derived));
}

export function extractHospitalAreaDisplay(hospital: Hospital): string {
  if (hospital.area && hospital.city) {
    return `${hospital.area}, ${hospital.city}`;
  }
  if (hospital.area) return hospital.area;
  if (hospital.city) return hospital.city;
  const addr = String(hospital.address || '').trim();
  if (!addr) return 'Location not specified';
  const parts = addr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return parts.slice(-2).join(', ');
  }
  return parts[0] || addr;
}

export function matchDirectoryHospitals(
  hospitals: Hospital[],
  doctors: Doctor[],
  filters: HospitalDirectoryFilters = {}
): DirectoryHospitalMatch[] {
  const treatmentFilter = String(filters.treatment || '').trim();
  const hasTreatmentFilter = Boolean(treatmentFilter && treatmentFilter !== 'All');
  const locationFilter = String(filters.location || '').trim().toLowerCase();
  const hospitalNameFilter = String(filters.hospitalName || '').trim().toLowerCase();
  const doctorNameFilter = String(filters.doctorName || '').trim().toLowerCase();
  const availabilityDay = filters.availabilityDay;
  const availabilityTime = filters.availabilityTime;
  const minBudget = filters.minBudget;
  const maxBudget = filters.maxBudget;

  const activeHospitals = hospitals.filter((h) => h.status !== 'inactive');
  const results: DirectoryHospitalMatch[] = [];

  for (const hospital of activeHospitals) {
    if (
      hospitalNameFilter &&
      hospitalNameFilter !== 'all' &&
      !hospital.name.toLowerCase().includes(hospitalNameFilter) &&
      !String(hospital.code || '').toLowerCase().includes(hospitalNameFilter)
    ) {
      continue;
    }

    if (locationFilter && locationFilter !== 'all') {
      const locHaystack = [
        hospital.address,
        hospital.area,
        hospital.city,
        hospital.pinCode,
      ]
        .map((v) => String(v || '').toLowerCase())
        .join(' ');
      if (!locHaystack.includes(locationFilter)) {
        continue;
      }
    }

    const hospitalTreatments = Array.isArray(hospital.treatments) ? hospital.treatments : [];
    const allTreatments: DirectoryHospitalTreatmentMatch[] = hospitalTreatments.map((t) => {
      const priceRange = getTreatmentPriceRange(t);
      return {
        treatment: t,
        priceRange,
        formattedPriceRange: formatTreatmentPriceRange(priceRange),
        budgetEvaluation: evaluateBudgetMatch(priceRange, minBudget, maxBudget),
      };
    });

    let matchedTreatment: DirectoryHospitalTreatmentMatch | null = null;
    if (hasTreatmentFilter) {
      const matchingTreatments = allTreatments.filter((item) =>
        matchesTreatmentQuery(item.treatment.name, treatmentFilter)
      );
      if (matchingTreatments.length === 0) {
        continue;
      }
      matchingTreatments.sort((a, b) => b.budgetEvaluation.score - a.budgetEvaluation.score);
      matchedTreatment = matchingTreatments[0];
    }

    const associatedDoctors = doctors.filter((d) => d.hospitalId === hospital.id);
    let matchingDoctors = associatedDoctors;

    if (hasTreatmentFilter) {
      matchingDoctors = matchingDoctors.filter((doc) => {
        const docTreatments = getDoctorTreatmentsPerformed(doc, hospital);
        return (
          docTreatments.some((dt) => matchesTreatmentQuery(dt, treatmentFilter)) ||
          matchesTreatmentQuery(doc.specialization || '', treatmentFilter)
        );
      });
    }

    if (doctorNameFilter && doctorNameFilter !== 'all') {
      matchingDoctors = matchingDoctors.filter((doc) =>
        doc.name.toLowerCase().includes(doctorNameFilter)
      );
      if (matchingDoctors.length === 0) {
        continue;
      }
    }

    if (
      (availabilityDay && availabilityDay !== 'All' && availabilityDay !== 'Any Day') ||
      (availabilityTime && availabilityTime !== 'All' && availabilityTime !== 'Any Time')
    ) {
      matchingDoctors = matchingDoctors.filter((doc) =>
        doesDoctorMatchAvailabilityFilter(doc, availabilityDay, availabilityTime)
      );
      if (matchingDoctors.length === 0) {
        continue;
      }
    }

    let overallPriceRange: PriceRange | null = null;
    if (matchedTreatment) {
      overallPriceRange = matchedTreatment.priceRange;
    } else {
      const validRanges = allTreatments
        .map((t) => t.priceRange)
        .filter((r): r is PriceRange => r !== null);
      if (validRanges.length > 0) {
        overallPriceRange = {
          min: Math.min(...validRanges.map((r) => r.min)),
          max: Math.max(...validRanges.map((r) => r.max)),
        };
      }
    }

    const budgetEvaluation = matchedTreatment
      ? matchedTreatment.budgetEvaluation
      : evaluateBudgetMatch(overallPriceRange, minBudget, maxBudget);

    const hospitalTimings =
      hospital.timings ||
      (associatedDoctors.length > 0
        ? `${formatDoctorScheduleSummary(associatedDoctors[0]).daysText} · ${formatDoctorScheduleSummary(associatedDoctors[0]).timingsText}`
        : 'Mon – Sat · 08:00 AM – 08:00 PM');

    results.push({
      hospital,
      matchedTreatment,
      allTreatments,
      overallPriceRange,
      formattedOverallPriceRange: formatTreatmentPriceRange(overallPriceRange),
      budgetEvaluation,
      associatedDoctors,
      matchingDoctors,
      hospitalTimings,
      areaDisplay: extractHospitalAreaDisplay(hospital),
    });
  }

  const sortBy = filters.sortBy || 'best_match';
  results.sort((a, b) => {
    if (sortBy === 'price_low') {
      const aMin = a.overallPriceRange?.min ?? Number.MAX_SAFE_INTEGER;
      const bMin = b.overallPriceRange?.min ?? Number.MAX_SAFE_INTEGER;
      if (aMin !== bMin) return aMin - bMin;
    } else if (sortBy === 'price_high') {
      const aMax = a.overallPriceRange?.max ?? -1;
      const bMax = b.overallPriceRange?.max ?? -1;
      if (aMax !== bMax) return bMax - aMax;
    } else if (sortBy === 'name') {
      return a.hospital.name.localeCompare(b.hospital.name);
    }

    if (b.budgetEvaluation.score !== a.budgetEvaluation.score) {
      return b.budgetEvaluation.score - a.budgetEvaluation.score;
    }
    const aMin = a.overallPriceRange?.min ?? Number.MAX_SAFE_INTEGER;
    const bMin = b.overallPriceRange?.min ?? Number.MAX_SAFE_INTEGER;
    if (aMin !== bMin) return aMin - bMin;
    return a.hospital.name.localeCompare(b.hospital.name);
  });

  return results;
}

export function matchDirectoryDoctors(
  doctors: Doctor[],
  hospitals: Hospital[],
  filters: HospitalDirectoryFilters = {}
): DirectoryDoctorMatch[] {
  const treatmentFilter = String(filters.treatment || '').trim();
  const hasTreatmentFilter = Boolean(treatmentFilter && treatmentFilter !== 'All');
  const locationFilter = String(filters.location || '').trim().toLowerCase();
  const hospitalNameFilter = String(filters.hospitalName || '').trim().toLowerCase();
  const doctorNameFilter = String(filters.doctorName || '').trim().toLowerCase();
  const availabilityDay = filters.availabilityDay;
  const availabilityTime = filters.availabilityTime;
  const minBudget = filters.minBudget;
  const maxBudget = filters.maxBudget;

  const hospitalById = new Map<string, Hospital>();
  for (const h of hospitals) {
    if (h.status !== 'inactive') {
      hospitalById.set(h.id, h);
    }
  }

  const groupedByDoctorKey = new Map<
    string,
    {
      doctors: Doctor[];
      associations: DirectoryDoctorHospitalAssociation[];
      treatmentsSet: Set<string>;
      matchedTreatmentName: string;
    }
  >();

  for (const doc of doctors) {
    const hospital = hospitalById.get(doc.hospitalId);
    if (!hospital) continue;

    if (
      doctorNameFilter &&
      doctorNameFilter !== 'all' &&
      !doc.name.toLowerCase().includes(doctorNameFilter)
    ) {
      continue;
    }

    if (
      hospitalNameFilter &&
      hospitalNameFilter !== 'all' &&
      !hospital.name.toLowerCase().includes(hospitalNameFilter) &&
      !String(hospital.code || '').toLowerCase().includes(hospitalNameFilter)
    ) {
      continue;
    }

    if (locationFilter && locationFilter !== 'all') {
      const locHaystack = [
        hospital.address,
        hospital.area,
        hospital.city,
        hospital.pinCode,
      ]
        .map((v) => String(v || '').toLowerCase())
        .join(' ');
      if (!locHaystack.includes(locationFilter)) {
        continue;
      }
    }

    if (!doesDoctorMatchAvailabilityFilter(doc, availabilityDay, availabilityTime)) {
      continue;
    }

    const docTreatments = getDoctorTreatmentsPerformed(doc, hospital);
    let matchedTreatmentObj: HospitalTreatment | undefined;

    if (hasTreatmentFilter) {
      const performsTreatment =
        docTreatments.some((dt) => matchesTreatmentQuery(dt, treatmentFilter)) ||
        matchesTreatmentQuery(doc.specialization || '', treatmentFilter);
      if (!performsTreatment) {
        continue;
      }
      matchedTreatmentObj = (hospital.treatments || []).find((t) =>
        matchesTreatmentQuery(t.name, treatmentFilter)
      );
      if (!matchedTreatmentObj && (!Array.isArray(doc.treatments) || doc.treatments.length === 0)) {
        continue;
      }
    } else if (Array.isArray(hospital.treatments) && hospital.treatments.length > 0) {
      matchedTreatmentObj = hospital.treatments.find((t) =>
        docTreatments.some((dt) => matchesTreatmentQuery(dt, t.name))
      );
    }

    let priceRange: PriceRange | null = null;
    if (
      typeof doc.minSurgeryCost === 'number' &&
      doc.minSurgeryCost > 0
    ) {
      const maxVal =
        typeof doc.maxSurgeryCost === 'number' && doc.maxSurgeryCost > 0
          ? doc.maxSurgeryCost
          : doc.minSurgeryCost;
      priceRange = {
        min: Math.min(doc.minSurgeryCost, maxVal),
        max: Math.max(doc.minSurgeryCost, maxVal),
      };
    } else if (matchedTreatmentObj) {
      priceRange = getTreatmentPriceRange(matchedTreatmentObj);
    } else if (Array.isArray(hospital.treatments)) {
      const deptRanges = hospital.treatments
        .filter((t) => docTreatments.some((dt) => matchesTreatmentQuery(dt, t.name)))
        .map((t) => getTreatmentPriceRange(t))
        .filter((r): r is PriceRange => r !== null);
      if (deptRanges.length > 0) {
        priceRange = {
          min: Math.min(...deptRanges.map((r) => r.min)),
          max: Math.max(...deptRanges.map((r) => r.max)),
        };
      }
    }

    const scheduleSummary = formatDoctorScheduleSummary(doc);
    const budgetEvaluation = evaluateBudgetMatch(priceRange, minBudget, maxBudget);

    const association: DirectoryDoctorHospitalAssociation = {
      doctorId: doc.id,
      hospitalId: hospital.id,
      hospitalName: hospital.name,
      hospitalAddress: hospital.address || 'Address not specified',
      hospitalArea: extractHospitalAreaDisplay(hospital),
      hospitalPhone: hospital.phone || doc.phone || '',
      consultationDays: scheduleSummary.daysText,
      consultationTimings: scheduleSummary.timingsText,
      availableDaysList: scheduleSummary.activeDays,
      priceRange,
      formattedPriceRange: formatTreatmentPriceRange(priceRange),
      budgetEvaluation,
    };

    const groupKey = `${doc.name.trim().toLowerCase()}::${doc.department.trim().toLowerCase()}`;
    let group = groupedByDoctorKey.get(groupKey);
    if (!group) {
      group = {
        doctors: [],
        associations: [],
        treatmentsSet: new Set<string>(),
        matchedTreatmentName: hasTreatmentFilter
          ? matchedTreatmentObj?.name || treatmentFilter
          : matchedTreatmentObj?.name || docTreatments[0] || '',
      };
      groupedByDoctorKey.set(groupKey, group);
    }
    group.doctors.push(doc);
    group.associations.push(association);
    for (const tName of docTreatments) {
      group.treatmentsSet.add(tName);
    }
  }

  const results: DirectoryDoctorMatch[] = [];
  for (const group of groupedByDoctorKey.values()) {
    group.associations.sort((a, b) => b.budgetEvaluation.score - a.budgetEvaluation.score);
    const bestAssociation = group.associations[0];
    results.push({
      primaryDoctor: group.doctors[0],
      associatedHospitals: group.associations,
      treatmentsPerformed: Array.from(group.treatmentsSet),
      matchedTreatmentName: group.matchedTreatmentName,
      bestPriceRange: bestAssociation?.priceRange || null,
      formattedPriceRange: bestAssociation?.formattedPriceRange || 'Price not configured',
      budgetEvaluation:
        bestAssociation?.budgetEvaluation || evaluateBudgetMatch(null, minBudget, maxBudget),
    });
  }

  const sortBy = filters.sortBy || 'best_match';
  results.sort((a, b) => {
    if (sortBy === 'price_low') {
      const aMin = a.bestPriceRange?.min ?? Number.MAX_SAFE_INTEGER;
      const bMin = b.bestPriceRange?.min ?? Number.MAX_SAFE_INTEGER;
      if (aMin !== bMin) return aMin - bMin;
    } else if (sortBy === 'price_high') {
      const aMax = a.bestPriceRange?.max ?? -1;
      const bMax = b.bestPriceRange?.max ?? -1;
      if (aMax !== bMax) return bMax - aMax;
    } else if (sortBy === 'name') {
      return a.primaryDoctor.name.localeCompare(b.primaryDoctor.name);
    }

    if (b.budgetEvaluation.score !== a.budgetEvaluation.score) {
      return b.budgetEvaluation.score - a.budgetEvaluation.score;
    }
    const aMin = a.bestPriceRange?.min ?? Number.MAX_SAFE_INTEGER;
    const bMin = b.bestPriceRange?.min ?? Number.MAX_SAFE_INTEGER;
    if (aMin !== bMin) return aMin - bMin;
    return a.primaryDoctor.name.localeCompare(b.primaryDoctor.name);
  });

  return results;
}

const SALES_STAGE_TAB_TO_STATUS: Record<SalesStageFollowUpTab, string> = {
  'package-followup': 'Package Proposal',
  'surgery-recommended-followup': 'Surgery Recommended',
  followup: 'Follow Up',
};

export function getSalesStageFollowUpBucket(
  apt: Appointment,
  followUpsMap?: Map<string, FollowUpRecord>
): SalesStageFollowUpTab | null {
  if (!apt) return null;
  if (getLeadStatus(apt) === 'Closed') return null;
  if (apt.followUpStatus === 'completed') return null;

  const linkedFollowUp = followUpsMap?.get(apt.id);
  if (linkedFollowUp && linkedFollowUp.status === 'Follow-up Done') {
    return null;
  }

  const rawStage = getActualAppointmentStatus(apt);
  const normalizedStage =
    rawStage === 'Follow-Up' || rawStage.toLowerCase() === 'follow-up' ? 'Follow Up' : rawStage;

  if (normalizedStage === 'Package Proposal') return 'package-followup';
  if (normalizedStage === 'Surgery Recommended') return 'surgery-recommended-followup';
  if (normalizedStage === 'Follow Up') return 'followup';
  return null;
}

export function getLatestActivePatientAppointments(
  appointments: Appointment[]
): Appointment[] {
  const unique = deduplicateAppointmentsById(appointments);
  if (unique.length <= 1) return unique;

  const groups: Appointment[][] = [];
  for (const apt of unique) {
    const existingGroup = groups.find((g) =>
      g.some(
        (member) =>
          member.id === apt.id ||
          matchesPatientRecord(member, apt.patientId, apt.patientMobile)
      )
    );
    if (existingGroup) {
      existingGroup.push(apt);
    } else {
      groups.push([apt]);
    }
  }

  const selected = new Set<Appointment>();
  for (const group of groups) {
    let best = group[0];
    for (let i = 1; i < group.length; i++) {
      best = pickPreferredQueueAppointment(best, group[i], group);
    }
    selected.add(best);
  }

  return unique.filter((apt) => selected.has(apt));
}

export function getEffectiveStageNextFollowUpDate(apt: Appointment): string {
  if (apt.followUpStatus === 'completed') return '';
  const raw = String(apt.nextFollowUpDate || apt.followUpDate || '').trim();
  if (raw) {
    const clean = raw.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : '';
  }
  const stage = getActualAppointmentStatus(apt);
  if (stage === 'Follow Up' || stage === 'Follow-Up') {
    const fallback = String(apt.appointmentDate || '').trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(fallback) ? fallback : '';
  }
  return '';
}

export function getSalesStageFollowUpTiming(
  apt: Appointment,
  todayDate: string = getLocalIsoDate()
): SalesFollowUpDueTiming {
  const nextDate = getEffectiveStageNextFollowUpDate(apt);
  if (!nextDate) return 'unscheduled';
  if (nextDate < todayDate) return 'overdue';
  if (nextDate === todayDate) return 'today';
  return 'upcoming';
}

export function getSalesStageFollowUpAppointments(
  appointments: Appointment[],
  followUps: FollowUpRecord[] = [],
  stageTab: SalesStageFollowUpTab,
  todayDate: string = getLocalIsoDate()
): Appointment[] {
  const followUpsMap = new Map<string, FollowUpRecord>();
  for (const fu of followUps) {
    if (fu.appointmentId) {
      followUpsMap.set(fu.appointmentId, fu);
    }
  }

  const timingOrder: Record<SalesFollowUpDueTiming, number> = {
    overdue: 0,
    today: 1,
    upcoming: 2,
    unscheduled: 3,
  };

  return getLatestActivePatientAppointments(appointments)
    .filter((apt) => getSalesStageFollowUpBucket(apt, followUpsMap) === stageTab)
    .sort((a, b) => {
      const timingA = getSalesStageFollowUpTiming(a, todayDate);
      const timingB = getSalesStageFollowUpTiming(b, todayDate);
      if (timingOrder[timingA] !== timingOrder[timingB]) {
        return timingOrder[timingA] - timingOrder[timingB];
      }
      const dateA = getEffectiveStageNextFollowUpDate(a);
      const dateB = getEffectiveStageNextFollowUpDate(b);
      if (dateA && dateB && dateA !== dateB) {
        return dateA.localeCompare(dateB);
      }
      const actDiff = getLatestActivityTimestamp(b).localeCompare(getLatestActivityTimestamp(a));
      if (actDiff !== 0) return actDiff;
      return (a.patientName || '').localeCompare(b.patientName || '', undefined, {
        sensitivity: 'base',
      });
    });
}

export interface SalesStageFollowUpCounts {
  'package-followup': number;
  'surgery-recommended-followup': number;
  followup: number;
  total: number;
}

export function getSalesStageFollowUpCounts(
  appointments: Appointment[],
  followUps: FollowUpRecord[] = []
): SalesStageFollowUpCounts {
  const followUpsMap = new Map<string, FollowUpRecord>();
  for (const fu of followUps) {
    if (fu.appointmentId) {
      followUpsMap.set(fu.appointmentId, fu);
    }
  }

  const counts: SalesStageFollowUpCounts = {
    'package-followup': 0,
    'surgery-recommended-followup': 0,
    followup: 0,
    total: 0,
  };

  for (const apt of getLatestActivePatientAppointments(appointments)) {
    const bucket = getSalesStageFollowUpBucket(apt, followUpsMap);
    if (!bucket) continue;
    counts[bucket] += 1;
    counts.total += 1;
  }

  return counts;
}

export function calculateDaysSinceFollowUp(
  lastFollowUpDate?: string | null,
  todayDate: string = getLocalIsoDate()
): number | null {
  const cleanLast = String(lastFollowUpDate || '').trim().slice(0, 10);
  const cleanToday = String(todayDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanLast) || !/^\d{4}-\d{2}-\d{2}$/.test(cleanToday)) {
    return null;
  }
  const [ly, lm, ld] = cleanLast.split('-').map(Number);
  const [ty, tm, td] = cleanToday.split('-').map(Number);
  const lastMs = Date.UTC(ly, lm - 1, ld);
  const todayMs = Date.UTC(ty, tm - 1, td);
  const diffDays = Math.floor((todayMs - lastMs) / 86_400_000);
  return diffDays >= 0 ? diffDays : 0;
}

export function formatDaysSinceFollowUpLabel(days: number | null): string {
  if (days === null) return 'No follow-up recorded';
  if (days === 0) return '0 days (Today)';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}

export interface LastFollowUpInfo {
  date: string;
  time: string;
  note: string;
  daysSince: number | null;
  daysSinceLabel: string;
  history: Array<{
    id: string;
    date: string;
    time: string;
    note: string;
    createdBy: string;
  }>;
}

export function getLastFollowUpInfo(
  apt: Appointment,
  followUpRecord?: FollowUpRecord | null,
  todayDate: string = getLocalIsoDate()
): LastFollowUpInfo {
  const aptHistory = Array.isArray(apt.followUpHistory) ? apt.followUpHistory : [];
  const recHistory = Array.isArray(followUpRecord?.notesHistory)
    ? followUpRecord!.notesHistory
    : [];

  const combinedHistory: LastFollowUpInfo['history'] = [];
  if (aptHistory.length > 0) {
    for (const item of aptHistory) {
      const noteText = [item.remarks, item.conversationNotes]
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .join(' — ');
      if (!noteText && !item.followUpDate) continue;
      combinedHistory.push({
        id: item.id,
        date: String(item.followUpDate || '').slice(0, 10),
        time: String(item.followUpTime || '').trim(),
        note: noteText,
        createdBy: String(item.createdBy || 'Staff').trim(),
      });
    }
  } else if (recHistory.length > 0) {
    for (const item of recHistory) {
      const noteText = String(item.note || '').trim();
      if (!noteText) continue;
      combinedHistory.push({
        id: item.id,
        date: String(item.createdAt || item.scheduledDate || '').slice(0, 10),
        time: '',
        note: noteText,
        createdBy: String(item.createdBy || 'Staff').trim(),
      });
    }
  }

  const latestHist =
    combinedHistory.length > 0 ? combinedHistory[combinedHistory.length - 1] : null;
  const date = String(apt.lastFollowUpDate || latestHist?.date || '').trim().slice(0, 10);
  const time = String(apt.lastFollowUpTime || latestHist?.time || '').trim();
  const note = String(
    apt.followUpNotes ||
      apt.followUpRemarks ||
      latestHist?.note ||
      followUpRecord?.latestNote ||
      ''
  ).trim();
  const daysSince = calculateDaysSinceFollowUp(date, todayDate);

  return {
    date,
    time,
    note,
    daysSince,
    daysSinceLabel: formatDaysSinceFollowUpLabel(daysSince),
    history: [...combinedHistory].reverse(),
  };
}

export function getSalesTodayPendingTasks(
  appointments: Appointment[],
  currentUser: Pick<UserAccount, 'id' | 'name' | 'role'> | null | undefined,
  todayDate: string = getLocalIsoDate()
): Appointment[] {
  if (!currentUser || currentUser.role !== 'sales') return [];
  const unique = deduplicateAppointmentsById(appointments);
  return unique
    .filter((apt) => {
      if (!isAppointmentOwnedBySalesUser(apt, currentUser)) return false;
      if (String(apt.appointmentDate || '').trim() !== todayDate) return false;
      if (isOpdRegisteredAppointment(apt)) return false;
      return isStrictScheduledAppointment(apt);
    })
    .sort((a, b) => compareAppointmentsChronological(a, b));
}

export function getValidNextStageStatuses(
  currentStage: string,
  _role: UserRole = 'sales'
): string[] {
  const cleanStage =
    currentStage === 'Follow-Up' || currentStage.toLowerCase() === 'follow-up'
      ? 'Follow Up'
      : String(currentStage || '').trim();

  if (cleanStage === 'Package Proposal') {
    return [
      'Surgery Recommended',
      'Surgery Scheduled',
      'Follow Up',
      'Follow-Up Surgery',
      'Medication Done',
      'Surgery Completed',
      'Surgery Cancelled',
      'No Show',
    ];
  }

  if (cleanStage === 'Surgery Recommended') {
    return [
      'Package Proposal',
      'Surgery Scheduled',
      'Follow Up',
      'Follow-Up Surgery',
      'Medication Done',
      'Surgery Completed',
      'Surgery Cancelled',
      'No Show',
    ];
  }

  if (cleanStage === 'Follow Up') {
    return [
      'Package Proposal',
      'Surgery Recommended',
      'Surgery Scheduled',
      'Follow-Up Surgery',
      'Medication Done',
      'Surgery Completed',
      'Surgery Cancelled',
      'No Show',
    ];
  }

  return STATUS_LIST.filter((st) => st !== cleanStage);
}

export interface SalesStageFollowUpFilterOptions {
  todayDate?: string;
  searchTerm?: string;
  hospitalFilter?: string;
  timingFilter?: 'all' | SalesFollowUpDueTiming;
  hospitals?: Hospital[];
  followUps?: FollowUpRecord[];
}

export function filterSalesStageFollowUpAppointments(
  stageAppointments: Appointment[],
  options: SalesStageFollowUpFilterOptions = {}
): Appointment[] {
  const todayDate = options.todayDate || getLocalIsoDate();
  const q = String(options.searchTerm || '').trim().toLowerCase();
  const hospitalMap = new Map((options.hospitals || []).map((h) => [h.id, h.name]));
  const followUpsMap = new Map<string, FollowUpRecord>();
  for (const fu of options.followUps || []) {
    if (fu.appointmentId) followUpsMap.set(fu.appointmentId, fu);
  }

  return stageAppointments.filter((apt) => {
    if (options.hospitalFilter && options.hospitalFilter !== 'All') {
      if (apt.hospitalId !== options.hospitalFilter) return false;
    }

    if (options.timingFilter && options.timingFilter !== 'all') {
      const timing = getSalesStageFollowUpTiming(apt, todayDate);
      if (timing !== options.timingFilter) return false;
    }

    if (q) {
      const hospName = hospitalMap.get(apt.hospitalId) || '';
      const lastInfo = getLastFollowUpInfo(apt, followUpsMap.get(apt.id) || null, todayDate);
      const nextDate = getEffectiveStageNextFollowUpDate(apt);
      const fields = [
        apt.patientName,
        apt.patientMobile,
        apt.patientId,
        hospName,
        apt.surgeryName,
        apt.chiefComplaint,
        apt.department,
        getActualAppointmentStatus(apt),
        lastInfo.note,
        lastInfo.date,
        nextDate,
      ];
      if (!fields.some((f) => String(f || '').toLowerCase().includes(q))) {
        return false;
      }
    }

    return true;
  });
}

export function getSalesStageLabel(tab: SalesStageFollowUpTab): string {
  return SALES_STAGE_TAB_TO_STATUS[tab];
}

function normalizeNoteKey(value: unknown): string {
  return String(value || '').trim().toLowerCase();
}

function normalizeNoteMobileKey(value: unknown): string {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function formatPatientNoteRoleLabel(role: string | undefined | null): string {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'admin' || clean === 'master_admin' || clean === 'super_admin') {
    return 'Master Admin';
  }
  if (clean === 'hospital_admin') {
    return 'Hospital Admin';
  }
  if (clean === 'front_desk' || clean === 'frontdesk') {
    return 'Front Desk';
  }
  if (clean === 'sales') {
    return 'Sales';
  }
  if (!clean) return 'Staff';
  return clean
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function formatPatientNoteDateTime(isoTimestamp: string | undefined | null): string {
  const raw = String(isoTimestamp || '').trim();
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;

  const dateParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).formatToParts(parsed);
  const day = dateParts.find((p) => p.type === 'day')?.value || '';
  const month = dateParts.find((p) => p.type === 'month')?.value || '';
  const year = dateParts.find((p) => p.type === 'year')?.value || '';
  const datePart = `${day} ${month} ${year}`.trim();

  const timeParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(parsed);
  const hour = timeParts.find((p) => p.type === 'hour')?.value || '';
  const minute = timeParts.find((p) => p.type === 'minute')?.value || '';
  const dayPeriod = (timeParts.find((p) => p.type === 'dayPeriod')?.value || '').toUpperCase();
  const timePart = `${hour}:${minute} ${dayPeriod}`.trim();

  return `${datePart} · ${timePart} IST`;
}

export function sortPatientNotesNewestFirst<T extends { createdAt?: string }>(notes: T[]): T[] {
  return [...(notes || [])].sort((a, b) => {
    const tA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (Number.isNaN(tB) && Number.isNaN(tA)) return 0;
    if (Number.isNaN(tB)) return -1;
    if (Number.isNaN(tA)) return 1;
    return tB - tA;
  });
}

export function matchesPatientNoteRecord(
  note: Pick<PatientNote, 'patientId' | 'caseNumber' | 'patientRecordId' | 'patientMobile'>,
  target: Pick<PatientNoteTarget, 'patientId' | 'caseNumber' | 'patientRecordId' | 'patientMobile'>
): boolean {
  const targetIds = new Set(
    [normalizeNoteKey(target.patientId), normalizeNoteKey(target.caseNumber)].filter(Boolean)
  );
  const noteIds = [normalizeNoteKey(note.patientId), normalizeNoteKey(note.caseNumber)].filter(Boolean);
  if (noteIds.some((id) => targetIds.has(id))) {
    return true;
  }

  const targetRec = normalizeNoteKey(target.patientRecordId);
  const noteRec = normalizeNoteKey(note.patientRecordId);
  if (targetRec && noteRec && targetRec === noteRec) {
    return true;
  }

  const targetMob = normalizeNoteMobileKey(target.patientMobile);
  const noteMob = normalizeNoteMobileKey(note.patientMobile);
  if (targetMob && noteMob && targetMob.length >= 10 && noteMob === targetMob) {
    return true;
  }

  return false;
}

export interface ResolvePatientNoteTargetInput {
  appointment?: Partial<Appointment> | null;
  patient?: Partial<Patient> | null;
  followUp?: Partial<FollowUpRecord> | null;
  appointments?: Appointment[];
  patients?: Patient[];
}

export function resolvePatientNoteTarget(input: ResolvePatientNoteTargetInput): PatientNoteTarget {
  const apt = input.appointment || null;
  const fu = input.followUp || null;
  const allPatients = input.patients || [];
  const allAppointments = input.appointments || [];

  let pat = input.patient || null;
  if (!pat && (apt || fu)) {
    const refPatientId = String(apt?.patientId || fu?.patientId || '').trim();
    const refRecordId = String(fu?.patientRecordId || '').trim();
    const refMob = normalizeNoteMobileKey(apt?.patientMobile || fu?.patientMobile);
    pat =
      allPatients.find(
        (p) =>
          (refRecordId && p.id === refRecordId) ||
          (refPatientId &&
            (p.patientId === refPatientId || p.caseNumber === refPatientId || p.id === refPatientId)) ||
          (refMob && normalizeNoteMobileKey(p.mobile) === refMob)
      ) || null;
  }

  const resolvedPatientId = String(
    (apt
      ? getRegisteredPatientId(apt as Appointment, pat as Patient | null, allAppointments)
      : '') ||
      pat?.caseNumber ||
      pat?.patientId ||
      apt?.patientId ||
      fu?.patientId ||
      pat?.id ||
      ''
  ).trim();

  const resolvedCaseNumber = String(pat?.caseNumber || '').trim();
  const resolvedRecordId = String(pat?.id || fu?.patientRecordId || '').trim();
  const resolvedAppointmentId = String(apt?.id || fu?.appointmentId || '').trim();
  const resolvedName = String(pat?.name || apt?.patientName || fu?.patientName || 'Patient').trim();
  const resolvedMobile = String(pat?.mobile || apt?.patientMobile || fu?.patientMobile || '').trim();
  const resolvedHospitalId = String(
    apt?.hospitalId || fu?.hospitalId || pat?.hospitalId || ''
  ).trim();

  return {
    patientId: resolvedPatientId || resolvedCaseNumber || resolvedRecordId,
    ...(resolvedCaseNumber ? { caseNumber: resolvedCaseNumber } : {}),
    ...(resolvedRecordId ? { patientRecordId: resolvedRecordId } : {}),
    ...(resolvedAppointmentId ? { appointmentId: resolvedAppointmentId } : {}),
    patientName: resolvedName,
    ...(resolvedMobile ? { patientMobile: resolvedMobile } : {}),
    ...(resolvedHospitalId ? { hospitalId: resolvedHospitalId } : {}),
  };
}

export function normalizeDepartmentName(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateDepartmentName(
  raw: unknown,
  existingDepartments: Array<{ id?: string; name: string }> = [],
  ignoreId?: string
): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeDepartmentName(raw);
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Department name is required.' };
  }
  if (normalized.length < 2) {
    return {
      valid: false,
      normalized,
      error: 'Department name must be at least 2 characters.',
    };
  }
  if (normalized.length > 80) {
    return {
      valid: false,
      normalized,
      error: 'Department name must be 80 characters or fewer.',
    };
  }
  const lower = normalized.toLowerCase();
  const duplicate = existingDepartments.find(
    (d) =>
      (!ignoreId || d.id !== ignoreId) &&
      normalizeDepartmentName(d.name).toLowerCase() === lower
  );
  if (duplicate) {
    return {
      valid: false,
      normalized,
      error: `Department "${duplicate.name}" already exists.`,
    };
  }
  return { valid: true, normalized };
}

export function resolveDepartmentOptions(
  departments?: Array<{ name?: string } | string> | null,
  fallbackDefaults: readonly string[] = DEPARTMENTS
): string[] {
  const source: Array<{ name?: string } | string> =
    Array.isArray(departments) ? departments : [...fallbackDefaults];

  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of source) {
    const rawName = typeof item === 'string' ? item : item?.name;
    const clean = normalizeDepartmentName(rawName);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export function formatIstDateAndTimeParts(
  isoTimestamp: string | undefined | null
): { date: string; time: string } {
  const raw = String(isoTimestamp || '').trim();
  if (!raw) return { date: '—', time: '—' };
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return { date: raw, time: '—' };
  }

  const dateParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).formatToParts(parsed);
  const day = dateParts.find((p) => p.type === 'day')?.value || '';
  const month = dateParts.find((p) => p.type === 'month')?.value || '';
  const year = dateParts.find((p) => p.type === 'year')?.value || '';
  const date = `${day} ${month} ${year}`.trim() || '—';

  const timeParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(parsed);
  const hour = timeParts.find((p) => p.type === 'hour')?.value || '';
  const minute = timeParts.find((p) => p.type === 'minute')?.value || '';
  const dayPeriod = (timeParts.find((p) => p.type === 'dayPeriod')?.value || '').toUpperCase();
  const time = `${hour}:${minute} ${dayPeriod} IST`.trim();

  return { date, time };
}

export function getDefaultNoteTypeForRole(role: string | undefined | null): PatientNoteType {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'sales' || clean.includes('sales')) return 'Sales Note';
  if (clean === 'front_desk' || clean === 'frontdesk' || clean.includes('front')) {
    return 'Front Desk Note';
  }
  if (clean === 'hospital_admin' || clean === 'hospital admin') {
    return 'Hospital Admin Note';
  }
  if (clean === 'admin' || clean === 'super admin' || clean === 'master admin') {
    return 'Admin Note';
  }
  return 'Staff Note';
}

const KNOWN_NOTE_TYPE_PREFIX_MAP: Record<string, PatientNoteType> = {
  'sales note': 'Sales Note',
  'front desk note': 'Front Desk Note',
  'hospital admin note': 'Hospital Admin Note',
  'admin note': 'Admin Note',
  'clinical note': 'Clinical Note',
  'consultation remark': 'Consultation Remark',
  'follow-up note': 'Follow-Up Note',
  'followup note': 'Follow-Up Note',
  'surgery & package remark': 'Surgery & Package Remark',
  'surgery and package remark': 'Surgery & Package Remark',
  'package remark': 'Surgery & Package Remark',
  'surgery remark': 'Surgery & Package Remark',
  'staff note': 'Staff Note',
};

export function parsePatientNoteTypeAndContent(
  rawNote: string | undefined | null,
  role?: string | null,
  explicitType?: string | null
): { noteType: PatientNoteType; content: string } {
  const raw = String(rawNote || '').trim();
  const match = raw.match(/^\[([^\]]{2,40})\]\s*([\s\S]*)$/);
  if (match) {
    const tagKey = match[1].trim().toLowerCase();
    const mapped = KNOWN_NOTE_TYPE_PREFIX_MAP[tagKey];
    if (mapped) {
      return {
        noteType: mapped,
        content: match[2].trim() || raw,
      };
    }
  }
  const explicitKey = String(explicitType || '').trim().toLowerCase();
  const resolvedExplicit = explicitKey ? KNOWN_NOTE_TYPE_PREFIX_MAP[explicitKey] : undefined;
  return {
    noteType: resolvedExplicit || getDefaultNoteTypeForRole(role),
    content: raw,
  };
}

export function encodeNoteWithType(
  noteText: string,
  noteType?: string | null,
  role?: string | null
): string {
  const parsed = parsePatientNoteTypeAndContent(noteText, role, noteType);
  const cleanBody = parsed.content.trim();
  if (!cleanBody) return '';
  const explicitKey = String(noteType || '').trim().toLowerCase();
  const chosenType = (explicitKey && KNOWN_NOTE_TYPE_PREFIX_MAP[explicitKey]) || parsed.noteType;
  const defaultType = getDefaultNoteTypeForRole(role);
  if (chosenType && chosenType !== defaultType) {
    return `[${chosenType}] ${cleanBody}`;
  }
  return cleanBody;
}

function inferStatusHistoryActorRole(
  entry: { updatedByRole?: string; actionType?: string },
  apt: Appointment
): string {
  if (entry.updatedByRole && String(entry.updatedByRole).trim()) {
    return formatPatientNoteRoleLabel(entry.updatedByRole);
  }
  const act = String(entry.actionType || '').toLowerCase();
  if (act === 'registration_arrival' || act === 'arrival') {
    return 'Front Desk';
  }
  if (act === 'booking' || act === 'revisit') {
    if (apt.bookedByRole) {
      return formatPatientNoteRoleLabel(apt.bookedByRole);
    }
  }
  return 'Staff';
}

export function buildUnifiedStatusHistory(
  appointments: Appointment[],
  hospitals: Hospital[] = []
): UnifiedStatusHistoryEntry[] {
  const hospNameById = new Map(hospitals.map((h) => [h.id, h.name]));
  const entries: UnifiedStatusHistoryEntry[] = [];

  for (const apt of appointments || []) {
    if (!apt) continue;
    const hospitalName = hospNameById.get(apt.hospitalId) || '';
    const treatment = String(apt.chiefComplaint || apt.surgeryName || apt.department || '').trim();
    const history = Array.isArray(apt.statusHistory) ? apt.statusHistory : [];

    if (history.length === 0) {
      entries.push({
        id: `sh-init-${apt.id}`,
        appointmentId: apt.id,
        previousStatus: apt.isRevisit ? 'New Revisit' : 'New Booking',
        newStatus: apt.status || 'Scheduled',
        updatedBy: apt.bookedBy || 'Hospital Staff',
        updatedByRole: formatPatientNoteRoleLabel(apt.bookedByRole || ''),
        timestamp: apt.createdAt || apt.appointmentDate || '',
        remarks: apt.remarks || '',
        hospitalId: apt.hospitalId,
        hospitalName,
        treatment,
        appointmentDate: apt.appointmentDate,
        actionType: apt.isRevisit ? 'revisit' : 'booking',
      });
      continue;
    }

    let runningPrevStatus = apt.isRevisit ? 'New Revisit' : 'New Booking';
    history.forEach((item, idx) => {
      if (!item) return;
      const newStatus = String(item.status || apt.status || 'Scheduled').trim();
      const prevStatus =
        item.previousStatus && String(item.previousStatus).trim()
          ? String(item.previousStatus).trim()
          : idx === 0
            ? item.actionType === 'revisit'
              ? 'New Revisit'
              : 'New Booking'
            : runningPrevStatus;

      entries.push({
        id: `sh-${apt.id}-${idx}-${item.timestamp || idx}`,
        appointmentId: apt.id,
        previousStatus: prevStatus,
        newStatus,
        updatedBy: String(item.updatedBy || apt.bookedBy || 'Hospital Staff').trim(),
        updatedByRole: inferStatusHistoryActorRole(item, apt),
        timestamp: String(item.timestamp || apt.createdAt || '').trim(),
        remarks: String(item.remarks || '').trim(),
        hospitalId: apt.hospitalId,
        hospitalName,
        treatment,
        appointmentDate: apt.appointmentDate,
        actionType: item.actionType,
      });

      runningPrevStatus = newStatus;
    });
  }

  return entries.sort((a, b) => {
    const tA = a.timestamp ? new Date(a.timestamp).getTime() : 0;
    const tB = b.timestamp ? new Date(b.timestamp).getTime() : 0;
    const safeA = Number.isNaN(tA) ? 0 : tA;
    const safeB = Number.isNaN(tB) ? 0 : tB;
    if (safeB !== safeA) return safeB - safeA;
    return b.id.localeCompare(a.id);
  });
}

const GENERIC_REMARK_PHRASES = new Set([
  'appointment booked successfully.',
  'patient arrived at hospital reception and checked in.',
  'patient registered at reception and marked as arrived.',
  'old patient revisit appointment scheduled.',
  'old patient revisit scheduled and linked to existing patient record.',
  'scheduled as returning patient revisit.',
  'appointment marked as no show',
]);

function classifyStatusRemarkNoteType(status: string, actionType?: string): PatientNoteType {
  const st = String(status || '').trim().toLowerCase();
  const act = String(actionType || '').trim().toLowerCase();
  if (
    st === 'package proposal' ||
    st === 'surgery recommended' ||
    st === 'surgery scheduled' ||
    st === 'surgery completed' ||
    st === 'surgery cancelled' ||
    st === 'follow-up surgery'
  ) {
    return 'Surgery & Package Remark';
  }
  if (st === 'follow up' || st === 'follow-up' || act.startsWith('followup')) {
    return 'Follow-Up Note';
  }
  if (st === 'medication done' || st === 'arrived' || st === 'discharged') {
    return 'Clinical Note';
  }
  return 'Consultation Remark';
}

export function buildUnifiedPatientNotesHistory(
  patientNotes: PatientNote[],
  appointments: Appointment[],
  followUps: FollowUpRecord[],
  hospitals: Hospital[] = []
): UnifiedPatientNoteEntry[] {
  const hospNameById = new Map(hospitals.map((h) => [h.id, h.name]));
  const items: UnifiedPatientNoteEntry[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (entry: UnifiedPatientNoteEntry) => {
    const cleanText = String(entry.noteContent || '').trim();
    if (!cleanText) return;
    const normText = cleanText.replace(/\s+/g, ' ').toLowerCase();
    const tsMin = entry.createdAt ? String(entry.createdAt).slice(0, 16) : '';
    const key = `${normText}::${tsMin}`;
    const looseKey = `${normText}::${entry.source === 'patient_notes' ? '' : tsMin}`;
    if (seenKeys.has(key) || (tsMin === '' && seenKeys.has(looseKey))) return;
    seenKeys.add(key);
    if (entry.source === 'patient_notes') {
      seenKeys.add(`${normText}::`);
    }
    items.push({
      ...entry,
      noteContent: cleanText,
      role: formatPatientNoteRoleLabel(entry.role),
    });
  };

  // 1. Primary centralized notes from hms_patient_notes (Sales, Front Desk, Hospital Admin, Clinical, etc.)
  for (const n of patientNotes || []) {
    if (!n || !String(n.note || '').trim()) continue;
    const parsed = parsePatientNoteTypeAndContent(n.note, n.createdByRole, n.noteType);
    pushUnique({
      id: `pn-${n.id}`,
      noteContent: parsed.content,
      noteType: parsed.noteType,
      addedBy: String(n.createdByName || 'Staff').trim(),
      role: String(n.createdByRole || '').trim(),
      createdAt: String(n.createdAt || '').trim(),
      hospitalId: n.hospitalId,
      hospitalName: n.hospitalId ? hospNameById.get(n.hospitalId) || '' : '',
      appointmentId: n.appointmentId,
      source: 'patient_notes',
    });
  }

  // 2. Follow-Up records (notesHistory + completedNotes + latestNote)
  for (const fu of followUps || []) {
    if (!fu) continue;
    const hospName = fu.hospitalId ? hospNameById.get(fu.hospitalId) || '' : '';
    const hist = Array.isArray(fu.notesHistory) ? fu.notesHistory : [];
    for (const h of hist) {
      const text = String(h?.note || '').trim();
      if (!text) continue;
      pushUnique({
        id: `fu-hist-${fu.id}-${h.id || h.createdAt}`,
        noteContent: text,
        noteType: 'Follow-Up Note',
        addedBy: String(h.createdBy || fu.updatedBy || fu.createdBy || 'Staff').trim(),
        role: 'Staff',
        createdAt: String(h.createdAt || fu.updatedAt || fu.createdAt || '').trim(),
        hospitalId: fu.hospitalId,
        hospitalName: hospName,
        appointmentId: fu.appointmentId,
        source: 'follow_up',
      });
    }
    if (fu.completedNotes && String(fu.completedNotes).trim()) {
      pushUnique({
        id: `fu-done-${fu.id}`,
        noteContent: String(fu.completedNotes).trim(),
        noteType: 'Follow-Up Note',
        addedBy: String(fu.completedBy || fu.updatedBy || 'Staff').trim(),
        role: 'Staff',
        createdAt: String(fu.completedAt || fu.updatedAt || '').trim(),
        hospitalId: fu.hospitalId,
        hospitalName: hospName,
        appointmentId: fu.appointmentId,
        source: 'follow_up',
      });
    }
  }

  // 3. Appointment clinical remarks, consultation remarks, surgery/package remarks, follow-up history & status remarks
  for (const apt of appointments || []) {
    if (!apt) continue;
    const hospName = apt.hospitalId ? hospNameById.get(apt.hospitalId) || '' : '';
    const defaultRole = apt.bookedByRole || 'Staff';

    const statusHist = Array.isArray(apt.statusHistory) ? apt.statusHistory : [];
    for (let i = 0; i < statusHist.length; i++) {
      const sh = statusHist[i];
      const remark = String(sh?.remarks || '').trim();
      if (!remark) continue;
      if (GENERIC_REMARK_PHRASES.has(remark.toLowerCase())) continue;
      pushUnique({
        id: `apt-sh-${apt.id}-${i}`,
        noteContent: remark,
        noteType: classifyStatusRemarkNoteType(sh.status, sh.actionType),
        addedBy: String(sh.updatedBy || apt.bookedBy || 'Staff').trim(),
        role: inferStatusHistoryActorRole(sh, apt),
        createdAt: String(sh.timestamp || apt.createdAt || '').trim(),
        hospitalId: apt.hospitalId,
        hospitalName: hospName,
        appointmentId: apt.id,
        source: 'status_remark',
      });
    }

    const pkgRemark = String(apt.packageRemarks || '').trim();
    if (pkgRemark && !GENERIC_REMARK_PHRASES.has(pkgRemark.toLowerCase())) {
      const pkgText = apt.packageAmount != null
        ? `${pkgRemark} (Package: $${apt.packageAmount})`
        : pkgRemark;
      pushUnique({
        id: `apt-pkg-${apt.id}`,
        noteContent: pkgText,
        noteType: 'Surgery & Package Remark',
        addedBy: String(apt.bookedBy || 'Hospital Staff').trim(),
        role: defaultRole,
        createdAt: String(apt.packageUpdatedAt || apt.createdAt || '').trim(),
        hospitalId: apt.hospitalId,
        hospitalName: hospName,
        appointmentId: apt.id,
        source: 'clinical',
      });
    }

    const cancelReason = String(apt.cancellationReason || '').trim();
    if (cancelReason) {
      pushUnique({
        id: `apt-cancel-${apt.id}`,
        noteContent: `Surgery Cancelled — ${cancelReason}`,
        noteType: 'Surgery & Package Remark',
        addedBy: String(apt.surgeryCancelledBy || apt.bookedBy || 'Hospital Staff').trim(),
        role: defaultRole,
        createdAt: String(apt.surgeryCancelledAt || apt.createdAt || '').trim(),
        hospitalId: apt.hospitalId,
        hospitalName: hospName,
        appointmentId: apt.id,
        source: 'clinical',
      });
    }

    const clinicalRemark = String(apt.remarks || '').trim();
    if (clinicalRemark && !GENERIC_REMARK_PHRASES.has(clinicalRemark.toLowerCase())) {
      const isAlreadyCovered = items.some(
        (existing) =>
          existing.appointmentId === apt.id &&
          existing.noteContent.toLowerCase().includes(clinicalRemark.toLowerCase())
      );
      if (!isAlreadyCovered) {
        pushUnique({
          id: `apt-rem-${apt.id}`,
          noteContent: clinicalRemark,
          noteType: isArrivedOrPostArrivalStatus(apt.status) ? 'Clinical Note' : 'Consultation Remark',
          addedBy: String(apt.bookedBy || 'Hospital Staff').trim(),
          role: defaultRole,
          createdAt: String(apt.createdAt || '').trim(),
          hospitalId: apt.hospitalId,
          hospitalName: hospName,
          appointmentId: apt.id,
          source: 'clinical',
        });
      }
    }

    const confNotes = String(apt.confirmationNotes || '').trim();
    if (confNotes && !GENERIC_REMARK_PHRASES.has(confNotes.toLowerCase())) {
      const isAlreadyCovered = items.some(
        (existing) =>
          existing.appointmentId === apt.id &&
          existing.noteContent.toLowerCase().includes(confNotes.toLowerCase())
      );
      if (!isAlreadyCovered) {
        pushUnique({
          id: `apt-conf-${apt.id}`,
          noteContent: confNotes,
          noteType: 'Consultation Remark',
          addedBy: String(apt.confirmedBy || apt.bookedBy || 'Staff').trim(),
          role: defaultRole,
          createdAt: String(apt.confirmationTimestamp || apt.createdAt || '').trim(),
          hospitalId: apt.hospitalId,
          hospitalName: hospName,
          appointmentId: apt.id,
          source: 'clinical',
        });
      }
    }

    const fuHist = Array.isArray(apt.followUpHistory) ? apt.followUpHistory : [];
    for (const fh of fuHist) {
      const text = [fh?.remarks, fh?.conversationNotes]
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .join(' — ');
      if (!text) continue;
      pushUnique({
        id: `apt-fuh-${apt.id}-${fh.id || fh.createdAt}`,
        noteContent: text,
        noteType: 'Follow-Up Note',
        addedBy: String(fh.createdBy || apt.bookedBy || 'Staff').trim(),
        role: defaultRole,
        createdAt: String(fh.createdAt || apt.createdAt || '').trim(),
        hospitalId: apt.hospitalId,
        hospitalName: hospName,
        appointmentId: apt.id,
        source: 'follow_up',
      });
    }
  }

  return items.sort((a, b) => {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    const safeA = Number.isNaN(tA) ? 0 : tA;
    const safeB = Number.isNaN(tB) ? 0 : tB;
    if (safeB !== safeA) return safeB - safeA;
    return b.id.localeCompare(a.id);
  });
}
















