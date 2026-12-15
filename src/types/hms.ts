export type HospitalStatus = 'active' | 'inactive' | 'suspended';

export interface HospitalTreatment {
  id: string;
  hospitalId: string;
  name: string;
  department: string;
  description?: string;
  surgeryCost?: number;
  price?: number;
  minPrice?: number;
  maxPrice?: number;
}

export interface HospitalDaySchedule {
  isOpen: boolean;
  openTime: string;
  closeTime: string;
}

export interface HospitalOperatingHours {
  mode: '24_7' | 'custom';
  days: Record<WeekDay, HospitalDaySchedule>;
}

export interface Hospital {
  id: string;
  name: string;
  code: string;
  address: string;
  area?: string;
  city?: string;
  pinCode?: string;
  landmark?: string;
  googleMapsUrl?: string;
  phone: string;
  secondaryPhones?: string[];
  email?: string;
  contactPerson: string;
  status: HospitalStatus;
  timings?: string;
  operatingHours?: HospitalOperatingHours;
  logoUrl?: string;
  distanceKm?: number | null;
  treatments?: HospitalTreatment[];
  createdAt?: string;
}

export const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

export type DoctorAvailabilityStatus = 'Available' | 'On Leave';

export interface DoctorScheduleSlot {
  id: string;
  day: WeekDay;
  startTime: string;
  endTime: string;
  slotDuration?: number;
  consultationDuration?: number;
  intervalMinutes?: number;
  breakStart?: string;
  breakEnd?: string;
}

export interface DoctorLongLeave {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface Doctor {
  id: string;
  hospitalId: string;
  name: string;
  department: string;
  specialization: string;
  phone: string;
  treatments?: string[];
  minSurgeryCost?: number;
  maxSurgeryCost?: number;
  photoUrl?: string;
  availabilityStatus?: DoctorAvailabilityStatus;
  availability?: DoctorScheduleSlot[];
  longLeaves?: DoctorLongLeave[];
  slotDuration?: number;
  consultationDuration?: number;
  intervalMinutes?: number;
  breakStart?: string;
  breakEnd?: string;
  availabilityUpdatedBy?: string;
  availabilityUpdatedAt?: string;
}

export interface Department {
  id: string;
  name: string;
  isActive?: boolean;
  displayOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type LeadStatus = 'Open' | 'Closed';

export type VisitType = 'New' | 'Revisit';

export type DateRangePreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'custom';

export interface Patient {
  id: string;
  patientId: string;
  caseNumber?: string;
  name: string;
  mobile: string;
  age: number | null;
  gender: string;
  address: string;
  email?: string;
  bloodGroup: string;
  medicalHistory: string;
  condition?: string;
  occupation?: string;
  assignedDoctor?: string;
  howDidYouHearAboutUs?: string;
  hasInsurance?: 'Yes' | 'No' | boolean | string;
  insuranceCompany?: string;
  sourceDetails?: string;
  registrationCompleted?: boolean;
  registeredAt?: string;
  registeredBy?: string;
  hospitalId?: string;
  appointmentId?: string;
  registeredAppointmentIds?: string[];
  leadStatus?: LeadStatus;
  leadClosedAt?: string;
  leadClosedBy?: string;
  packageAmount?: number | null;
  treatmentSurgeryCost?: number | null;
  packageRemarks?: string;
  packageUpdatedAt?: string;
  cancellationReason?: string;
  surgeryCancelledAt?: string;
  surgeryCancelledBy?: string;
  bookedBy?: string;
  bookedByUserId?: string;
  bookedByRole?: string;
  originalBookedBy?: string;
  originalBookedByUserId?: string;
  createdAt?: string;
}

export interface PatientRegistrationFormValues {
  age: string;
  gender: string;
  mobile: string;
  condition: string;
  occupation: string;
  assignedDoctor: string;
  howDidYouHearAboutUs: string;
  hasInsurance: 'Yes' | 'No';
  insuranceCompany: string;
  sourceDetails: string;
}

export const CONFIRMATION_STATUS_LIST = [
  'Pending Confirmation',
  'Confirmed',
  'Not Confirmed',
  'RNR',
  'Call',
  'Rescheduled',
] as const;

export type ConfirmationStatus = (typeof CONFIRMATION_STATUS_LIST)[number];

export interface StatusHistoryItem {
  previousStatus?: string;
  status: string;
  confirmationStatus?: string;
  leadStatus?: LeadStatus;
  cancellationReason?: string;
  packageAmount?: number | null;
  actionType?: string;
  timestamp: string;
  updatedBy: string;
  updatedByRole?: UserRole | string;
  updatedByUserId?: string;
  remarks: string;
}

export interface RescheduleOrigin {
  date: string;
  time: string;
  rescheduledAt: string;
  rescheduledBy: string;
  reason?: string;
}

export const FOLLOW_UP_TYPES = [
  'Package Follow-up',
  'Surgery Recommended Follow-up',
  'General Follow-up',
] as const;

export type FollowUpType = (typeof FOLLOW_UP_TYPES)[number];

export const FOLLOW_UP_WORKFLOW_STATUSES = [
  'Pending',
  'Follow-up Done',
  'Rescheduled',
] as const;

export type FollowUpWorkflowStatus = (typeof FOLLOW_UP_WORKFLOW_STATUSES)[number];

export type FollowUpScheduleBucket = 'overdue' | 'due_today' | 'upcoming' | 'completed';

export interface FollowUpNoteHistoryItem {
  id: string;
  note: string;
  status: FollowUpWorkflowStatus;
  scheduledDate: string;
  scheduledTime?: string;
  action: 'created' | 'note_updated' | 'status_updated' | 'rescheduled' | 'completed';
  createdAt: string;
  createdBy: string;
  createdByUserId?: string;
}

export interface FollowUpRecord {
  id: string;
  patientId: string;
  patientRecordId?: string;
  patientName: string;
  patientMobile: string;
  hospitalId: string;
  appointmentId?: string;
  followUpType: FollowUpType;
  scheduledDate: string;
  scheduledTime?: string;
  status: FollowUpWorkflowStatus;
  latestNote: string;
  notesHistory: FollowUpNoteHistoryItem[];
  assignedStaffId?: string;
  assignedStaffName: string;
  completedAt?: string;
  completedDate?: string;
  completedTime?: string;
  completedBy?: string;
  completedByUserId?: string;
  completedNotes?: string;
  createdAt: string;
  createdBy: string;
  createdByUserId?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FollowUpStaffOption {
  id: string;
  name: string;
  role: UserRole;
  hospitalId: string | null;
}

export type SalesFollowUpCategory = 'overdue' | 'today' | 'upcoming';

export type FollowUpDueState = 'overdue' | 'due' | 'scheduled' | 'completed' | 'none';

export interface SalesFollowUpEntry {
  id: string;
  appointmentId: string;
  followUpType?: FollowUpType;
  followUpDate: string;
  followUpTime: string;
  remarks: string;
  conversationNotes: string;
  nextFollowUpDate: string;
  nextFollowUpTime?: string;
  status: 'pending' | 'completed';
  completedAt?: string;
  completedBy?: string;
  createdAt: string;
  createdBy: string;
  createdByUserId?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface Appointment {
  id: string;
  hospitalId: string;
  patientId: string;
  patientName: string;
  patientMobile: string;
  age: number | null;
  gender: string;
  department: string;
  doctorName: string;
  appointmentDate: string;
  appointmentTime: string;
  bookingSource: string;
  sourceDetails?: string;
  status: string;
  confirmationStatus?: ConfirmationStatus;
  confirmationTimestamp?: string;
  confirmedBy?: string;
  confirmationNotes?: string;
  notArrivedReason?: string;
  notArrivedUpdatedBy?: string;
  notArrivedAt?: string;
  rescheduledFrom?: RescheduleOrigin | null;
  rescheduleHistory?: RescheduleOrigin[];
  chiefComplaint: string;
  remarks: string;
  followUpType?: FollowUpType;
  followUpDate: string;
  followUpTime?: string;
  surgeryDate: string;
  surgeryName: string;
  surgeonName: string;
  surgeryBudget?: number | null;
  treatmentSurgeryCost?: number | null;
  packageAmount?: number | null;
  packageRemarks?: string;
  packageUpdatedAt?: string;
  finalSurgeryAmount?: number | null;
  surgeryCompletedDate?: string;
  cancellationReason?: string;
  surgeryCancelledAt?: string;
  surgeryCancelledBy?: string;
  leadStatus?: LeadStatus;
  leadClosedAt?: string;
  leadClosedBy?: string;
  isRevisit?: boolean;
  visitType?: VisitType;
  revisitReferenceId?: string;
  previousAppointmentId?: string;
  revenue?: number;
  occupation?: string;
  hasInsurance?: 'Yes' | 'No' | boolean | string;
  insuranceCompany?: string;
  registrationCompleted?: boolean;
  registeredAt?: string;
  registeredBy?: string;
  arrivalDate?: string;
  arrivedAt?: string;
  bookedBy?: string;
  bookedByUserId?: string;
  bookedByRole?: string;
  originalBookedBy?: string;
  originalBookedByUserId?: string;
  bookingDate?: string;
  salespersonName?: string;
  salesPersonName?: string;
  acquireOpdMemberName?: string;
  staffName?: string;
  createdBy?: string;
  lastFollowUpDate?: string;
  lastFollowUpTime?: string;
  nextFollowUpDate?: string;
  nextFollowUpTime?: string;
  followUpRemarks?: string;
  followUpNotes?: string;
  followUpConversationNotes?: string;
  followUpStatus?: 'pending' | 'completed';
  followUpCompletedAt?: string;
  followUpCompletedBy?: string;
  followUpHistory?: SalesFollowUpEntry[];
  statusHistory: StatusHistoryItem[];
  createdAt: string;
  updatedAt?: string;
  latestNoteAt?: string;
}

export type UserRole = 'admin' | 'sales' | 'front_desk' | 'hospital_admin';

export type UserStatus = 'active' | 'inactive';

export interface UserAccount {
  id: string;
  name: string;
  phone: string;
  email?: string;
  role: UserRole;
  hospitalId: string | null;
  status: UserStatus;
  createdAt: string;
  createdBy?: string;
  updatedAt?: string;
}

export interface Stats {
  totalHospitals?: number;
  totalAppointments?: number;
  todaysAppointments?: number;
  scheduled?: number;
  arrived?: number;
  notArrived?: number;
  pendingConfirmation?: number;
  consultationInProgress?: number;
  medicationDone?: number;
  packageProposal?: number;
  followUp?: number;
  surgeryRecommended?: number;
  surgeryScheduled?: number;
  followUpSurgery?: number;
  surgeryLost?: number;
  surgeryCancelled?: number;
  surgeryCompleted?: number;
  revisit?: number;
  discharged?: number;
  cancelled?: number;
  closedLeads?: number;
  openLeads?: number;
}

export type RoleMode = 'login' | 'admin' | 'hospital';

export type SalesStageFollowUpTab =
  | 'package-followup'
  | 'surgery-recommended-followup'
  | 'followup';

export type SalesFollowUpDueTiming = 'overdue' | 'today' | 'upcoming' | 'unscheduled';

export type AdminTab =
  | 'overview'
  | 'hospitals'
  | 'departments'
  | 'hospital-directory'
  | 'global-patient-directory'
  | 'appointments'
  | 'package-followup'
  | 'surgery-recommended-followup'
  | 'followup'
  | 'arrived-patients'
  | 'global-patient-registry'
  | 'patients'
  | 'doctors'
  | 'reports';

export type HospitalTab =
  | 'overview'
  | 'pending-followup'
  | 'appointments'
  | 'arrived-patients'
  | 'global-patient-registry'
  | 'opd-registry'
  | 'global-search'
  | 'registration'
  | 'doctors'
  | 'patients'
  | 'reports'
  | 'profile-settings';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export const SOURCE_LIST = [
  'Google / YouTube / Website',
  'FB / Insta / WhatsApp',
  'Self / Old Patient / Relative',
  'Friend + Online',
  'Hospital Billboards',
  'Doctor Recommended',
  'Others',
] as const;

export const DEMO_PRIMARY_COMPLAINTS = [
  'Piles',
  'Fissure',
  'Fistula',
  'Hernia',
  'Gallstones',
  'Kidney Stones',
  'Appendix',
  'Uterine Fibroids',
  'Endometriosis',
  'Other',
] as const;

export const COUNTRY_CODES = [
  { code: '+91', label: 'India (+91)' },
  { code: '+1', label: 'USA / Canada (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+61', label: 'Australia (+61)' },
] as const;

export const STATUS_LIST = [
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
] as const;

export const SURGERY_CANCELLATION_REASONS = [
  'Patient Declined / Changed Mind',
  'Cost / Financial Constraint',
  'Insurance Not Approved',
  'Medical Unfitness / Comorbidities',
  'Sought Treatment Elsewhere',
  'Postponed Indefinitely by Patient',
  'Surgeon / OT Unavailability',
  'Other Reason',
] as const;

export const DEPARTMENTS = [
  'Gastroenterology',
  'General Surgery',
  'General Medicine',
  'Orthopaedics',
  'Gynaecology',
  'Urology',
  'Cardiology',
  'Neurology',
  'ENT',
  'Dermatology',
  'Paediatrics',
  'Oncology',
] as const;

export const TIME_SLOTS = [
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '12:30 PM',
  '01:00 PM',
  '01:30 PM',
  '02:00 PM',
  '02:30 PM',
  '03:00 PM',
  '03:30 PM',
  '04:00 PM',
  '04:30 PM',
  '05:00 PM',
] as const;

export const DOCTOR_SHIFT_TIMES = [
  '07:00 AM',
  '07:30 AM',
  '08:00 AM',
  '08:30 AM',
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '12:00 PM',
  '12:30 PM',
  '01:00 PM',
  '01:30 PM',
  '02:00 PM',
  '02:30 PM',
  '03:00 PM',
  '03:30 PM',
  '04:00 PM',
  '04:30 PM',
  '05:00 PM',
  '05:30 PM',
  '06:00 PM',
  '06:30 PM',
  '07:00 PM',
  '07:30 PM',
  '08:00 PM',
  '08:30 PM',
  '09:00 PM',
] as const;

export const PATIENT_NOTE_TYPES = [
  'Sales Note',
  'Front Desk Note',
  'Hospital Admin Note',
  'Admin Note',
  'Clinical Note',
  'Consultation Remark',
  'Follow-Up Note',
  'Surgery & Package Remark',
  'Staff Note',
] as const;

export type PatientNoteType = (typeof PATIENT_NOTE_TYPES)[number];

export interface PatientNote {
  id: string;
  patientId: string;
  caseNumber?: string;
  patientRecordId?: string;
  appointmentId?: string;
  patientName: string;
  patientMobile?: string;
  hospitalId?: string;
  note: string;
  noteType?: PatientNoteType | string;
  createdAt: string;
  createdByUserId: string;
  createdByName: string;
  createdByRole: UserRole | string;
}

export interface PatientNoteTarget {
  patientId: string;
  caseNumber?: string;
  patientRecordId?: string;
  appointmentId?: string;
  patientName: string;
  patientMobile?: string;
  hospitalId?: string;
}

export interface UnifiedStatusHistoryEntry {
  id: string;
  appointmentId: string;
  previousStatus: string;
  newStatus: string;
  updatedBy: string;
  updatedByRole: string;
  timestamp: string;
  remarks: string;
  hospitalId?: string;
  hospitalName?: string;
  treatment?: string;
  appointmentDate?: string;
  actionType?: string;
}

export interface UnifiedPatientNoteEntry {
  id: string;
  noteContent: string;
  noteType: PatientNoteType | string;
  addedBy: string;
  role: string;
  createdAt: string;
  hospitalId?: string;
  hospitalName?: string;
  appointmentId?: string;
  source: 'patient_notes' | 'follow_up' | 'clinical' | 'status_remark';
}

