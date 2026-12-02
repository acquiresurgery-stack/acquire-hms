import {
  DEMO_PRIMARY_COMPLAINTS,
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
  type Hospital,
  type HospitalTreatment,
  type LeadStatus,
  type Patient,
  type PatientRegistrationFormValues,
  type RoleMode,
  type VisitType,
  type WeekDay,
} from '../types/hms';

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
}

export function isArrivedOrPostArrivalStatus(status: string): boolean {
  const norm = String(status || '').trim().toLowerCase();
  const arrivedOrPost = [
    'arrived',
    'medication done',
    'package proposal',
    'surgery scheduled',
    'follow-up surgery',
    'surgery completed',
    'follow up',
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
  if (rawStatus === 'Cancelled') {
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

function isSupersededByAnotherAppointment(apt: Appointment, group: Appointment[]): boolean {
  for (const other of group) {
    if (other.id === apt.id) continue;
    if (other.status === 'Cancelled' || other.status === 'Not Arrived') continue;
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
  const aActive = a.status !== 'Cancelled' && a.status !== 'Not Arrived';
  const bActive = b.status !== 'Cancelled' && b.status !== 'Not Arrived';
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
      apt.hospitalId !== filters.hospitalFilter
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
    const cleanDesc = (t.description || '').trim();
    const isDuplicateName = (nameCounts.get(cleanName.toLowerCase()) || 0) > 1;
    const value = isDuplicateName && cleanDept ? `${cleanName} (${cleanDept})` : cleanName;
    if (seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());

    const subParts: string[] = [];
    if (cleanDept) subParts.push(cleanDept);
    if (cleanDesc) subParts.push(cleanDesc);

    options.push({
      value,
      label: value,
      sublabel: subParts.length > 0 ? subParts.join(' · ') : undefined,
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

export function validateBookingForm(
  form: BookingFormValues,
  role: RoleMode,
  existingAppointments: Appointment[] = [],
  scopedHospitalId?: string,
  doctors?: Doctor[],
  hospitalTreatments?: HospitalTreatment[]
): Record<string, string> {
  const errors: Record<string, string> = {};
  const targetHospitalId = role === 'hospital' ? scopedHospitalId || form.hospitalId || '' : form.hospitalId;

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
  if (!cleanComplaint) {
    errors.chiefComplaint = 'Please select a primary complaint.';
  } else if (hospitalTreatments !== undefined && targetHospitalId && !isDemoComplaint) {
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

  // Validate selected doctor's availability, long leave, & timings if doctors list is provided
  if (doctors && doctors.length > 0 && form.doctorName) {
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
          } else if (form.appointmentTime && !availableSlots.includes(form.appointmentTime)) {
            errors.appointmentTime = `${matchedDoctor.name} is unavailable at ${form.appointmentTime} on ${dayName || 'this date'}.`;
          }
        }
      }
    }
  }

  // Prevent duplicate active appointment for same patient, hospital, date & time
  if (targetHospitalId && form.patientMobile.trim() && form.appointmentDate && form.appointmentTime) {
    const normalizedMobile = form.patientMobile.trim().toLowerCase();
    const duplicate = existingAppointments.find(
      (a) =>
        a.hospitalId === targetHospitalId &&
        a.patientMobile.trim().toLowerCase() === normalizedMobile &&
        a.appointmentDate === form.appointmentDate &&
        a.appointmentTime === form.appointmentTime &&
        a.status !== 'Cancelled' &&
        a.status !== 'Not Arrived'
    );
    if (duplicate) {
      errors.appointmentTime = 'This patient already has an active appointment at this date and time.';
    }
  }

  return errors;
}

export interface HospitalFormValues {
  name: string;
  code: string;
  address: string;
  phone: string;
  email: string;
  contactPerson: string;
  status: string;
}

export function validateHospitalForm(form: HospitalFormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.name.trim()) errors.name = 'Hospital name is required.';
  if (!form.code.trim()) errors.code = 'Hospital code is required.';
  if (!form.phone.trim()) errors.phone = 'Contact phone is required.';
  if (!form.address.trim()) errors.address = 'Address is required.';
  if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = 'Valid email address is required.';
  }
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
  surgeryDate: string;
  surgeryName: string;
  surgeryBudget?: string;
  packageAmount?: string;
  cancellationReason?: string;
  finalSurgeryAmount?: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.status) {
    errors.status = 'Status is required.';
  }
  if (form.status === 'Surgery Cancelled') {
    if (!(form.cancellationReason || '').trim()) {
      errors.cancellationReason = 'Please select a surgery cancellation reason.';
    }
  } else if (form.status !== 'Revisit' && !form.remarks.trim()) {
    errors.remarks =
      form.status === 'Package Proposal'
        ? 'Please enter package proposal remarks.'
        : 'Please provide clinical remarks or update notes.';
  }
  if (form.status === 'Follow Up' && !form.followUpDate) {
    errors.followUpDate = 'Please select a follow-up date.';
  }
  if (form.status === 'Surgery Scheduled' && !form.surgeryDate) {
    errors.surgeryDate = 'Please select the scheduled surgery date.';
  }
  if (form.status === 'Surgery Scheduled' && !form.surgeryName.trim()) {
    errors.surgeryName = 'Please enter the scheduled procedure name.';
  }
  if (form.status === 'Package Proposal') {
    const rawPackage =
      form.packageAmount !== undefined ? form.packageAmount : (form.surgeryBudget ?? '');
    const parsedPkg = parseCurrencyInput(rawPackage);
    if (parsedPkg.isEmpty) {
      errors.packageAmount = 'Package Amount is required for Package Proposal.';
      errors.surgeryBudget = 'Package Amount is required for Package Proposal.';
    } else if (!parsedPkg.valid && parsedPkg.error) {
      errors.packageAmount = parsedPkg.error;
      errors.surgeryBudget = parsedPkg.error;
    }
  } else if (form.surgeryBudget !== undefined) {
    const parsedBudget = parseCurrencyInput(form.surgeryBudget);
    if (!parsedBudget.valid && parsedBudget.error) {
      errors.surgeryBudget = parsedBudget.error;
    }
  }
  if (form.status === 'Surgery Completed') {
    const parsedFinal = parseCurrencyInput(form.finalSurgeryAmount || '');
    if (parsedFinal.isEmpty) {
      errors.finalSurgeryAmount = 'Final Surgery Amount is required after surgery completion.';
    } else if (!parsedFinal.valid && parsedFinal.error) {
      errors.finalSurgeryAmount = parsedFinal.error;
    }
  } else if (form.finalSurgeryAmount !== undefined && form.finalSurgeryAmount.trim() !== '') {
    const parsedFinal = parseCurrencyInput(form.finalSurgeryAmount);
    if (!parsedFinal.valid && parsedFinal.error) {
      errors.finalSurgeryAmount = parsedFinal.error;
    }
  }
  return errors;
}

export function getLeadStatus(apt: Pick<Appointment, 'leadStatus' | 'status'>): LeadStatus {
  if (apt.leadStatus === 'Closed' || apt.status === 'Surgery Completed') {
    return 'Closed';
  }
  return 'Open';
}

export function formatAppointmentsCSV(
  appointments: Appointment[],
  hospitals: Hospital[]
): string {
  const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Patient ID',
    'Patient Name',
    'Mobile',
    'Age',
    'Gender',
    'Hospital',
    'Department',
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
  ];

  const rows = appointments.map((a) => {
    const hospName = hospitals.find((h) => h.id === a.hospitalId)?.name || 'Unknown';
    const effectivePkg = a.packageAmount ?? a.surgeryBudget;
    return [
      escape(a.patientId),
      escape(a.patientName),
      escape(a.patientMobile),
      escape(a.age),
      escape(a.gender),
      escape(hospName),
      escape(a.department),
      escape(a.doctorName),
      escape(a.appointmentDate),
      escape(a.appointmentTime),
      escape(a.bookingSource),
      escape(getActualAppointmentStatus(a)),
      escape(getLeadStatus(a)),
      escape(getAppointmentVisitType(a, appointments)),
      escape(getConfirmationStatus(a)),
      escape(a.confirmedBy || ''),
      escape(a.followUpDate),
      escape(a.surgeryName),
      escape(a.surgeryDate),
      escape(a.surgeryBudget != null ? a.surgeryBudget : ''),
      escape(a.finalSurgeryAmount != null ? a.finalSurgeryAmount : ''),
      escape(effectivePkg != null ? effectivePkg : ''),
      escape(a.packageRemarks || ''),
      escape(a.cancellationReason || ''),
      escape(a.notArrivedReason || ''),
      escape(a.remarks),
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\n');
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
  | 'Medication Done'
  | 'Follow Up'
  | 'Surgery Scheduled'
  | 'Surgery Completed'
  | 'Cancelled';

export const HOSPITAL_CARD_FILTER_LABELS: Record<HospitalQueueCardFilter, string> = {
  all: 'All Appointments',
  today: "Today's Total Bookings",
  Scheduled: 'Scheduled Appointments',
  Arrived: 'Arrived Patients',
  'Medication Done': 'Medication Done',
  'Follow Up': 'Follow-up Cases',
  'Surgery Scheduled': 'Surgery Scheduled',
  'Surgery Completed': 'Surgery Completed',
  Cancelled: 'Cancelled Appointments',
};

export interface HospitalCardCounts {
  today: number;
  Scheduled: number;
  Arrived: number;
  'Medication Done': number;
  'Follow Up': number;
  'Surgery Scheduled': number;
  'Surgery Completed': number;
  Cancelled: number;
}

export function getHospitalCardCounts(
  hospitalAppointments: Appointment[],
  todayDate: string
): HospitalCardCounts {
  const currentQueue = deduplicateActivePatientQueue(hospitalAppointments);
  return {
    today: currentQueue.filter((a) => a.appointmentDate === todayDate).length,
    Scheduled: currentQueue.filter((a) => a.status === 'Scheduled').length,
    Arrived: currentQueue.filter((a) => a.status === 'Arrived').length,
    'Medication Done': currentQueue.filter((a) => a.status === 'Medication Done').length,
    'Follow Up': currentQueue.filter((a) => a.status === 'Follow Up').length,
    'Surgery Scheduled': currentQueue.filter((a) => a.status === 'Surgery Scheduled').length,
    'Surgery Completed': currentQueue.filter((a) => a.status === 'Surgery Completed').length,
    Cancelled: currentQueue.filter((a) => a.status === 'Cancelled').length,
  };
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
      if (apt.appointmentDate !== todayDate) return false;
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
  'Medication Done': 220,
  'Package Proposal': 350,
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
    apt.status === 'Not Arrived'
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
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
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

export const FRONT_DESK_STAGE_STATUS_OPTIONS = [
  'Scheduled',
  'Arrived',
  'Medication Done',
  'Package Proposal',
  'Surgery Scheduled',
  'Follow Up',
  'Follow-Up Surgery',
  'Surgery Completed',
  'Surgery Lost',
  'Surgery Cancelled',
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
  const start = String(customStart || '').trim().slice(0, 10);
  const end = String(customEnd || '').trim().slice(0, 10);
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
  if (!bounds.startDate && !bounds.endDate) return true;
  const clean = String(targetDate || '').trim().slice(0, 10);
  if (!clean) return false;
  if (bounds.startDate && clean < bounds.startDate) return false;
  if (bounds.endDate && clean > bounds.endDate) return false;
  return true;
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

export function getAppointmentTimeMinutes(appointmentTime: string): number {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec((appointmentTime || '').trim());
  if (!match) return 0;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  return hour * 60 + minute;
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
  existingAppointments: Appointment[] = []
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
  if (nextDate && nextTime) {
    const normalizedMobile = appointment.patientMobile.trim().toLowerCase();
    const duplicate = existingAppointments.find(
      (a) =>
        a.id !== appointment.id &&
        a.hospitalId === appointment.hospitalId &&
        a.patientMobile.trim().toLowerCase() === normalizedMobile &&
        a.appointmentDate === nextDate &&
        a.appointmentTime === nextTime &&
        a.status !== 'Cancelled' &&
        a.status !== 'Not Arrived'
    );
    if (duplicate) {
      errors.appointmentTime =
        'This patient already has another active appointment at the selected date and time.';
    }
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
  if (!candidate.startTime || !candidate.endTime || startMins >= endMins) {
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
  allTimeSlots: readonly string[] = TIME_SLOTS
): string[] {
  if (!doctor) return [...allTimeSlots];
  if (getDoctorAvailabilityStatus(doctor) === 'On Leave') return [];
  if (appointmentDate && getActiveLongLeaveForDate(doctor, appointmentDate)) {
    return [];
  }

  const weekday = getWeekdayFromIsoDate(appointmentDate);
  if (!weekday) return [...allTimeSlots];

  const daySchedules = getDoctorAvailabilitySchedule(doctor).filter(
    (s) => s.day === weekday
  );
  if (daySchedules.length === 0) return [];

  const matchedSet = new Set<string>();
  for (const s of daySchedules) {
    const sStart = getAppointmentTimeMinutes(s.startTime);
    const sEnd = getAppointmentTimeMinutes(s.endTime);

    const standardMatches = allTimeSlots.filter((slot) => {
      const m = getAppointmentTimeMinutes(slot);
      return m >= sStart && m <= sEnd;
    });

    if (standardMatches.length > 0) {
      for (const slot of standardMatches) matchedSet.add(slot);
    } else {
      // If a doctor has a custom shift (e.g. evening/early clinic outside default TIME_SLOTS),
      // expose the 30-min shift slots within that schedule window.
      for (const shiftSlot of DOCTOR_SHIFT_TIMES) {
        const m = getAppointmentTimeMinutes(shiftSlot);
        if (m >= sStart && m <= sEnd) {
          matchedSet.add(shiftSlot);
        }
      }
    }
  }

  return Array.from(matchedSet).sort(
    (a, b) => getAppointmentTimeMinutes(a) - getAppointmentTimeMinutes(b)
  );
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
    const key = `${slot.startTime} – ${slot.endTime}`;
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
  visitType: VisitType;
  currentStatus: string;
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

function findPatientForAppointment(
  apt: Appointment,
  patients: Patient[]
): Patient | null {
  const normMob = normalizeMobileKey(apt.patientMobile);
  return (
    patients.find(
      (p) =>
        (apt.patientId &&
          (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
        (normMob && normalizeMobileKey(p.mobile) === normMob)
    ) || null
  );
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
        visitType: getAppointmentVisitType(apt, appointments, pat),
        currentStatus: getActualAppointmentStatus(apt),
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
  const deduplicated: Patient[] = [];
  const seenIds = new Set<string>();
  const seenMobiles = new Set<string>();

  // Sort so richer / registered records win if duplicate entries ever exist
  const orderedPatients = [...patients].sort((a, b) => {
    const regDiff = Number(Boolean(b.registrationCompleted)) - Number(Boolean(a.registrationCompleted));
    if (regDiff !== 0) return regDiff;
    return String(b.registeredAt || b.createdAt || '').localeCompare(
      String(a.registeredAt || a.createdAt || '')
    );
  });

  for (const pat of orderedPatients) {
    const idKey = String(pat.caseNumber || pat.patientId || '')
      .trim()
      .toLowerCase();
    const mobKey = String(pat.mobile || '')
      .replace(/\s+/g, '')
      .toLowerCase();

    if ((idKey && seenIds.has(idKey)) || (mobKey && seenMobiles.has(mobKey))) {
      continue;
    }
    if (idKey) seenIds.add(idKey);
    if (mobKey) seenMobiles.add(mobKey);
    deduplicated.push(pat);
  }

  // Include any appointment-linked patient that wasn't already in patients[]
  for (const apt of appointments) {
    const idKey = String(apt.patientId || '').trim().toLowerCase();
    const mobKey = String(apt.patientMobile || '')
      .replace(/\s+/g, '')
      .toLowerCase();
    if ((idKey && seenIds.has(idKey)) || (mobKey && seenMobiles.has(mobKey))) {
      continue;
    }
    if (idKey) seenIds.add(idKey);
    if (mobKey) seenMobiles.add(mobKey);
    deduplicated.push({
      id: `apt-pat-${apt.id}`,
      patientId: apt.patientId || apt.id,
      name: apt.patientName,
      mobile: apt.patientMobile,
      age: apt.age ?? null,
      gender: apt.gender || '',
      address: '',
      email: '',
      bloodGroup: '',
      medicalHistory: apt.chiefComplaint || '',
      hospitalId: apt.hospitalId,
      bookedBy: apt.bookedBy,
      bookedByRole: apt.bookedByRole,
      originalBookedBy: apt.originalBookedBy,
      createdAt: apt.createdAt,
    });
  }

  return deduplicated.map((pat) => {
    const patApts = appointments
      .filter((a) => matchesPatientRecord(a, pat.patientId, pat.mobile))
      .sort((a, b) => {
        const chrono = compareAppointmentsChronological(b, a);
        if (chrono !== 0) return chrono;
        return getLatestActivityTimestamp(b).localeCompare(getLatestActivityTimestamp(a));
      });

    const latestApt = patApts[0] || null;
    const effectiveHospitalId = latestApt?.hospitalId || pat.hospitalId || '';
    const creator = resolveAppointmentBookedBy(latestApt, appointments, hospitals, pat);
    const displayPatientId = (pat.caseNumber || pat.patientId || '').trim();

    return {
      id: pat.id || pat.patientId,
      appointmentId: latestApt?.id || pat.appointmentId || '',
      patientRecordId: pat.id || '',
      bookedByUserId: latestApt?.bookedByUserId || '',
      patientId: displayPatientId || '—',
      patientName: (pat.name || latestApt?.patientName || '').trim(),
      patientMobile: (pat.mobile || latestApt?.patientMobile || '').trim(),
      hospitalId: effectiveHospitalId,
      hospitalName: resolveHospitalName(effectiveHospitalId, hospitals),
      bookedBy: creator.name,
      bookedByRole: creator.role,
      bookingDate: resolveBookingDate(latestApt, pat),
      appointmentDate: latestApt?.appointmentDate || '',
      appointmentTime: latestApt?.appointmentTime || '',
      visitType: getPatientVisitType(pat, patApts),
      currentStatus: resolveCurrentRegistryStatus(latestApt, pat),
      patient: pat,
      appointment: latestApt,
      totalVisits: patApts.length,
    };
  });
}

export function filterAndSortMasterAdminRows(
  rows: MasterAdminPatientRow[],
  options: MasterAdminRegistryFilters
): MasterAdminPatientRow[] {
  const q = (options.searchTerm || '').trim().toLowerCase();
  const sortBy = options.sortBy || 'appointmentDate';
  const sortDir = options.sortDir || 'desc';
  const dirFactor = sortDir === 'asc' ? 1 : -1;

  const filtered = rows.filter((row) => {
    if (options.hospitalFilter && options.hospitalFilter !== 'All') {
      if (row.hospitalId !== options.hospitalFilter) return false;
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
    } else if (options.appointmentDateFilter) {
      if (row.appointmentDate !== options.appointmentDateFilter) return false;
    }

    if (options.bookingDateFilter) {
      if (row.bookingDate !== options.bookingDateFilter) return false;
    }

    if (options.visitTypeFilters && options.visitTypeFilters.length > 0) {
      if (!options.visitTypeFilters.includes(row.visitType)) return false;
    } else if (options.visitTypeFilter && options.visitTypeFilter !== 'All') {
      if (row.visitType !== options.visitTypeFilter) return false;
    }

    if (options.statusFilters && options.statusFilters.length > 0) {
      const normalizedStatus =
        row.currentStatus === 'Cancelled' ? 'Surgery Cancelled' : row.currentStatus;
      if (
        !options.statusFilters.includes(row.currentStatus) &&
        !options.statusFilters.includes(normalizedStatus)
      ) {
        return false;
      }
    } else if (options.statusFilter && options.statusFilter !== 'All') {
      if (row.currentStatus !== options.statusFilter) return false;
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
        row.visitType,
        row.currentStatus,
        row.appointment?.doctorName,
        row.appointment?.department,
        row.appointment?.chiefComplaint,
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
  email: string;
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

  if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = 'Enter a valid email address.';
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

    if (
      options.hospitalId &&
      form.patientMobile.trim() &&
      form.appointmentDate &&
      form.appointmentTime &&
      options.existingAppointments
    ) {
      const normalizedMobile = form.patientMobile.trim().toLowerCase();
      const duplicate = options.existingAppointments.find(
        (a) =>
          a.id !== options.editingAppointmentId &&
          a.hospitalId === options.hospitalId &&
          String(a.patientMobile || '').trim().toLowerCase() === normalizedMobile &&
          a.appointmentDate === form.appointmentDate &&
          a.appointmentTime === form.appointmentTime &&
          a.status !== 'Cancelled' &&
          a.status !== 'Not Arrived'
      );
      if (duplicate) {
        errors.appointmentTime =
          'This patient already has another active appointment at this date and time.';
      }
    }
  } else if (isSourceDetailsRequired(form.bookingSource) && !form.sourceDetails.trim()) {
    errors.sourceDetails = 'Source name or details are required.';
  }

  return errors;
}






