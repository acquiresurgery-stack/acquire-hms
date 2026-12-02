import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  getBookedByRoleLabelForUserRole,
  isAppointmentOwnedBySalesUser,
  isValidPhoneNumber,
  isValidUserRole,
  normalizePhoneNumber,
  ROLE_PERMISSION_MATRIX,
  splitPhoneWithCountryCode,
} from './src/utils/rbac.ts';
import { DEMO_PRIMARY_COMPLAINTS } from './src/types/hms.ts';

type UserRole = 'admin' | 'sales' | 'front_desk' | 'hospital_admin';
type UserStatus = 'active' | 'inactive';

interface StoredUser {
  id: string;
  name: string;
  phone: string;
  email?: string;
  role: UserRole;
  hospitalId: string | null;
  status: UserStatus;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  createdBy?: string;
  updatedAt?: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.use(express.json());

const PORT = 3000;
const DATA_FILE = path.resolve(__dirname, 'hms_data.json');
const SESSION_COOKIE_NAME = 'hms_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ENV_ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || '').trim();
const ENV_ADMIN_PHONE = normalizePhoneNumber(process.env.ADMIN_PHONE || '', '+91');
const ENV_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@medflow.hms').trim().toLowerCase();
const ENV_DEMO_PASSCODE = (process.env.DEMO_PASSCODE || '').trim();

// Initial seed data
const initialData = {
  hospitals: [
    {
      id: 'hosp-1',
      name: 'City General Hospital',
      code: 'CGH',
      address: '123 Healthcare Ave, Downtown',
      phone: '+1 (555) 019-2834',
      email: 'admin@citygeneral.hms',
      contactPerson: 'Dr. Robert Chen',
      status: 'active',
      treatments: [
        { id: 'trt-1', hospitalId: 'hosp-1', name: 'Coronary Angioplasty', department: 'Cardiology', description: 'Minimally invasive treatment for blocked heart arteries.', price: 2500 },
        { id: 'trt-2', hospitalId: 'hosp-1', name: 'Total Knee Replacement', department: 'Orthopedics', description: 'Surgical replacement of knee joint surfaces.', price: 4200 },
        { id: 'trt-3', hospitalId: 'hosp-1', name: 'Stroke Rehabilitation', department: 'Neurology', description: 'Comprehensive neural recovery and physical therapy.', price: 1500 }
      ],
      createdAt: new Date().toISOString()
    },
    {
      id: 'hosp-2',
      name: 'St. Jude Medical Center',
      code: 'SJM',
      address: '456 Wellness Blvd, Northside',
      phone: '+1 (555) 048-9123',
      email: 'contact@stjude.hms',
      contactPerson: 'Sarah Jenkins',
      status: 'active',
      treatments: [
        { id: 'trt-4', hospitalId: 'hosp-2', name: 'Laparoscopic Appendectomy', department: 'General Surgery', description: 'Minimally invasive appendix removal.', price: 3100 },
        { id: 'trt-5', hospitalId: 'hosp-2', name: 'Neonatal Intensive Care', department: 'Pediatrics', description: 'Specialized newborn care unit support.', price: 1800 }
      ],
      createdAt: new Date().toISOString()
    },
    {
      id: 'hosp-3',
      name: 'Metro Care & Surgery Hub',
      code: 'MCS',
      address: '789 Recovery Road, West End',
      phone: '+1 (555) 092-3411',
      email: 'info@metrocare.hms',
      contactPerson: 'Mark Vance',
      status: 'active',
      treatments: [
        { id: 'trt-6', hospitalId: 'hosp-3', name: 'Laser Cataract Surgery', department: 'Ophthalmology', description: 'Advanced precision lens replacement.', price: 1950 }
      ],
      createdAt: new Date().toISOString()
    }
  ],
  doctors: [
    { id: 'doc-1', hospitalId: 'hosp-1', name: 'Dr. Elizabeth Warren', department: 'Cardiology', specialization: 'Interventional Cardiology', phone: '+1 555-1111' },
    { id: 'doc-2', hospitalId: 'hosp-1', name: 'Dr. Marcus Vance', department: 'Orthopedics', specialization: 'Joint Replacement', phone: '+1 555-2222' },
    { id: 'doc-3', hospitalId: 'hosp-1', name: 'Dr. Sophia Martinez', department: 'Neurology', specialization: 'Stroke Specialist', phone: '+1 555-3333' },
    { id: 'doc-4', hospitalId: 'hosp-2', name: 'Dr. James Wilson', department: 'General Surgery', specialization: 'Laparoscopic Surgery', phone: '+1 555-4444' },
    { id: 'doc-5', hospitalId: 'hosp-2', name: 'Dr. Emily Blunt', department: 'Pediatrics', specialization: 'Neonatology', phone: '+1 555-5555' },
    { id: 'doc-6', hospitalId: 'hosp-3', name: 'Dr. David Kim', department: 'Ophthalmology', specialization: 'Retina Specialist', phone: '+1 555-6666' }
  ] as Array<{
    id: string;
    hospitalId: string;
    name: string;
    department: string;
    specialization: string;
    phone: string;
    availabilityStatus?: 'Available' | 'On Leave';
    availability?: Array<{ id: string; day: string; startTime: string; endTime: string }>;
    longLeaves?: Array<{ id: string; startDate: string; endDate: string; reason: string }>;
    availabilityUpdatedBy?: string;
    availabilityUpdatedAt?: string;
  }>,
  departments: [
    { id: 'dept-1', name: 'Cardiology' },
    { id: 'dept-2', name: 'Orthopedics' },
    { id: 'dept-3', name: 'Neurology' },
    { id: 'dept-4', name: 'General Surgery' },
    { id: 'dept-5', name: 'Pediatrics' },
    { id: 'dept-6', name: 'Ophthalmology' },
    { id: 'dept-7', name: 'Dermatology' },
    { id: 'dept-8', name: 'Oncology' }
  ],
  patients: [
    {
      id: 'pat-1',
      patientId: 'PID-1001',
      name: 'Alice Johnson',
      mobile: '+1 555-9011',
      age: 45,
      gender: 'Female',
      address: '742 Evergreen Terrace',
      email: 'alice.j@example.com',
      bloodGroup: 'A+',
      medicalHistory: 'Mild hypertension, allergic to penicillin.',
      createdAt: new Date().toISOString()
    },
    {
      id: 'pat-2',
      patientId: 'PID-1002',
      name: 'Michael Smith',
      mobile: '+1 555-9022',
      age: 58,
      gender: 'Male',
      address: '1042 Maple Street',
      email: 'msmith@example.com',
      bloodGroup: 'O+',
      medicalHistory: 'Type 2 Diabetes, previous knee surgery.',
      createdAt: new Date().toISOString()
    },
    {
      id: 'pat-3',
      patientId: 'PID-1003',
      name: 'Emily Davis',
      mobile: '+1 555-9033',
      age: 32,
      gender: 'Female',
      address: '331 Oak Lane',
      email: 'emily.d@example.com',
      bloodGroup: 'B-',
      medicalHistory: 'None reported.',
      createdAt: new Date().toISOString()
    }
  ],
  appointments: [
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
      appointmentDate: new Date().toISOString().split('T')[0],
      appointmentTime: '09:30 AM',
      bookingSource: 'Google / YouTube / Website',
      status: 'Scheduled',
      confirmationStatus: 'Pending Confirmation' as string,
      confirmationTimestamp: '',
      confirmedBy: '',
      confirmationNotes: '',
      notArrivedReason: '',
      notArrivedUpdatedBy: '',
      notArrivedAt: '',
      rescheduledFrom: null as {
        date: string;
        time: string;
        rescheduledAt: string;
        rescheduledBy: string;
        reason?: string;
      } | null,
      chiefComplaint: 'Chest discomfort and shortness of breath upon exertion.',
      remarks: 'Initial evaluation required ECG and lipid profile.',
      followUpDate: '',
      surgeryDate: '',
      surgeryName: '',
      surgeonName: '',
      surgeryBudget: null as number | null,
      finalSurgeryAmount: null as number | null,
      statusHistory: [
        { status: 'Scheduled', timestamp: new Date().toISOString(), updatedBy: 'Front Desk Staff', remarks: 'Booked via Google / YouTube / Website inquiry.' }
      ] as Array<{ status: string; timestamp: string; updatedBy: string; remarks: string; confirmationStatus?: string; actionType?: string }>,
      createdAt: new Date().toISOString()
    },
    {
      id: 'apt-2',
      hospitalId: 'hosp-1',
      patientId: 'PID-1002',
      patientName: 'Michael Smith',
      patientMobile: '+1 555-9022',
      age: 58,
      gender: 'Male',
      department: 'Orthopedics',
      doctorName: 'Dr. Marcus Vance',
      appointmentDate: new Date().toISOString().split('T')[0],
      appointmentTime: '10:45 AM',
      bookingSource: 'FB / Insta / WhatsApp',
      status: 'Arrived',
      confirmationStatus: 'Confirmed' as string,
      confirmationTimestamp: new Date(Date.now() - 1800000).toISOString(),
      confirmedBy: 'Front Desk Reception',
      confirmationNotes: 'Confirmed via phone call.',
      notArrivedReason: '',
      notArrivedUpdatedBy: '',
      notArrivedAt: '',
      rescheduledFrom: null as {
        date: string;
        time: string;
        rescheduledAt: string;
        rescheduledBy: string;
        reason?: string;
      } | null,
      chiefComplaint: 'Severe right knee pain after fall.',
      remarks: 'Patient checked in at reception.',
      followUpDate: '',
      surgeryDate: '',
      surgeryName: '',
      surgeonName: '',
      surgeryBudget: null as number | null,
      finalSurgeryAmount: null as number | null,
      statusHistory: [
        { status: 'Scheduled', timestamp: new Date(Date.now() - 3600000).toISOString(), updatedBy: 'Hospital Frontdesk', remarks: 'Booked via social campaign.' },
        { status: 'Arrived', timestamp: new Date().toISOString(), updatedBy: 'Front Desk Reception', remarks: 'Patient arrived and verified.' }
      ] as Array<{ status: string; timestamp: string; updatedBy: string; remarks: string; confirmationStatus?: string; actionType?: string }>,
      createdAt: new Date().toISOString()
    },
    {
      id: 'apt-3',
      hospitalId: 'hosp-2',
      patientId: 'PID-1003',
      patientName: 'Emily Davis',
      patientMobile: '+1 555-9033',
      age: 32,
      gender: 'Female',
      department: 'General Surgery',
      doctorName: 'Dr. James Wilson',
      appointmentDate: new Date().toISOString().split('T')[0],
      appointmentTime: '02:15 PM',
      bookingSource: 'Doctor Recommended',
      status: 'Package Proposal',
      confirmationStatus: 'Confirmed' as string,
      confirmationTimestamp: new Date(Date.now() - 3600000).toISOString(),
      confirmedBy: 'Front Desk',
      confirmationNotes: 'Confirmed attendance.',
      notArrivedReason: '',
      notArrivedUpdatedBy: '',
      notArrivedAt: '',
      rescheduledFrom: null as {
        date: string;
        time: string;
        rescheduledAt: string;
        rescheduledBy: string;
        reason?: string;
      } | null,
      chiefComplaint: 'Lower right abdominal pain.',
      remarks: 'Surgery package estimate shared after evaluation.',
      followUpDate: '',
      surgeryDate: '',
      surgeryName: '',
      surgeonName: '',
      surgeryBudget: null as number | null,
      finalSurgeryAmount: null as number | null,
      statusHistory: [
        { status: 'Scheduled', timestamp: new Date(Date.now() - 7200000).toISOString(), updatedBy: 'Front Desk', remarks: 'Referral consultation booked.' },
        { status: 'Arrived', timestamp: new Date(Date.now() - 3600000).toISOString(), updatedBy: 'Staff', remarks: 'Arrived on time.' },
        { status: 'Package Proposal', timestamp: new Date().toISOString(), updatedBy: 'Dr. James Wilson', remarks: 'Recommended laparoscopic package proposal.' }
      ] as Array<{ status: string; timestamp: string; updatedBy: string; remarks: string; confirmationStatus?: string; actionType?: string }>,
      createdAt: new Date().toISOString()
    }
  ],
  users: [] as StoredUser[],
};

function parseCurrencyField(raw: unknown): { valid: boolean; value: number | null | undefined } {
  if (raw === undefined) {
    return { valid: true, value: undefined };
  }
  if (raw === null || raw === '') {
    return { valid: true, value: null };
  }
  const normalized = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, '').trim());
  if (!Number.isFinite(normalized) || normalized < 0) {
    return { valid: false, value: null };
  }
  return { valid: true, value: Math.round(normalized * 100) / 100 };
}

// Load or initialize DB
let db = initialData;
if (fs.existsSync(DATA_FILE)) {
  try {
    const fileContent = fs.readFileSync(DATA_FILE, 'utf-8');
    db = JSON.parse(fileContent);
  } catch (e) {
    console.error('Error reading data file, using default seed:', e);
  }
} else {
  fs.writeFileSync(DATA_FILE, JSON.stringify(initialData, null, 2));
}

if (!Array.isArray((db as any).users)) {
  (db as any).users = [];
}

function saveDb() {
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
}

const ALLOWED_CLINICAL_STATUSES = new Set([
  'Arrived',
  'Medication Done',
  'Package Proposal',
  'Surgery Scheduled',
  'Follow-Up Surgery',
  'Surgery Lost',
  'Surgery Cancelled',
  'Surgery Completed',
  'Scheduled',
  'Follow Up',
]);

function normalizeDbClinicalStatuses() {
  let changed = false;
  if (Array.isArray(db.appointments)) {
    for (const apt of db.appointments as any[]) {
      if (apt.status === 'Revisit') {
        apt.isRevisit = true;
        apt.status = apt.registrationCompleted ? 'Arrived' : 'Scheduled';
        changed = true;
      } else if (apt.status === 'Cancelled') {
        apt.status = 'Surgery Cancelled';
        changed = true;
      } else if (!ALLOWED_CLINICAL_STATUSES.has(apt.status)) {
        apt.status = apt.registrationCompleted ? 'Arrived' : 'Scheduled';
        changed = true;
      }
    }
  }
  if (changed) {
    saveDb();
  }
}

normalizeDbClinicalStatuses();

function isGenericCreatorLabelServer(value: unknown, hospitals: any[] = []): boolean {
  const clean = String(value || '').trim().toLowerCase();
  if (!clean) return true;
  const genericSet = new Set([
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
  if (genericSet.has(clean)) return true;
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

function getServerBookingHistoryCreator(apt: any): string {
  const history = Array.isArray(apt?.statusHistory) ? apt.statusHistory : [];
  const bookingEntry =
    history.find((h: any) => h?.actionType === 'booking') ||
    history.find((h: any) => h?.status === 'Scheduled') ||
    history[0];
  return String(bookingEntry?.updatedBy || '').trim();
}

function resolveServerAppointmentBookedBy(
  apt: any,
  allAppointments: any[],
  hospitals: any[] = [],
  patient?: any,
  visited: Set<string> = new Set()
): string {
  if (!apt) {
    const patCandidates = [patient?.originalBookedBy, patient?.bookedBy, patient?.registeredBy];
    const nonGenPat = patCandidates.find(
      (c) => String(c || '').trim() && !isGenericCreatorLabelServer(c, hospitals)
    );
    return String(nonGenPat || patCandidates.find((c) => String(c || '').trim()) || 'Front Office').trim();
  }

  if (apt.id && visited.has(apt.id)) return '';
  if (apt.id) visited.add(apt.id);

  // If revisit, inspect the original prior appointment first to preserve original booking creator
  if (apt.isRevisit || apt.status === 'Revisit' || apt.previousAppointmentId) {
    let originApt = apt.previousAppointmentId
      ? allAppointments.find((a) => a.id === apt.previousAppointmentId)
      : undefined;
    if (!originApt) {
      const normMob = String(apt.patientMobile || '').trim().toLowerCase();
      const samePat = allAppointments
        .filter(
          (a) =>
            a.id !== apt.id &&
            ((apt.patientId && a.patientId === apt.patientId) ||
              (normMob && String(a.patientMobile || '').trim().toLowerCase() === normMob))
        )
        .sort((a, b) =>
          String(a.createdAt || a.appointmentDate || '').localeCompare(
            String(b.createdAt || b.appointmentDate || '')
          )
        );
      originApt = samePat[0];
    }
    if (originApt && !visited.has(originApt.id)) {
      const originCreator = resolveServerAppointmentBookedBy(
        originApt,
        allAppointments,
        hospitals,
        patient,
        visited
      );
      if (originCreator && !isGenericCreatorLabelServer(originCreator, hospitals)) {
        return originCreator;
      }
    }
  }

  const bookingHistoryCreator = getServerBookingHistoryCreator(apt);
  const directCandidates = [
    apt.originalBookedBy,
    apt.salespersonName,
    apt.salesPersonName,
    apt.acquireOpdMemberName,
    apt.bookedBy,
    apt.staffName,
    apt.createdBy,
    bookingHistoryCreator,
    patient?.originalBookedBy,
    patient?.bookedBy,
    apt.registeredBy,
    apt.confirmedBy,
  ];

  for (const cand of directCandidates) {
    const clean = String(cand || '').trim();
    if (clean && !isGenericCreatorLabelServer(clean, hospitals)) {
      return clean;
    }
  }

  for (const cand of directCandidates) {
    const clean = String(cand || '').trim();
    if (clean) return clean;
  }

  return 'Front Office';
}

function resolveServerBookingDate(apt: any, patient?: any): string {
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
  return parsed.toISOString().slice(0, 10);
}

function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password: string, hash: string, salt: string): boolean {
  if (!password || !hash || !salt) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyConstantString(a: string, b: string): boolean {
  const da = crypto.createHash('sha256').update(a).digest();
  const dbHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(da, dbHash);
}

function sanitizeUser(user: StoredUser) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone || '',
    email: user.email || '',
    role: user.role,
    hospitalId: user.hospitalId ?? null,
    status: user.status,
    createdAt: user.createdAt,
    createdBy: user.createdBy,
    updatedAt: user.updatedAt,
  };
}

interface DemoAccountBlueprint {
  id: string;
  name: string;
  label: string;
  role: UserRole;
  phone: string;
  countryCode: string;
  localPhone: string;
  hospitalId: string | null;
  scope: string;
}

const DEMO_ACCOUNT_BLUEPRINTS: DemoAccountBlueprint[] = [
  {
    id: 'demo-admin',
    name: 'Admin Demo',
    label: 'Admin Demo',
    role: 'admin',
    phone: '+919000000001',
    countryCode: '+91',
    localPhone: '9000000001',
    hospitalId: null,
    scope: 'Full Admin Dashboard access',
  },
  {
    id: 'demo-sales',
    name: 'Sales Demo',
    label: 'Sales Demo',
    role: 'sales',
    phone: '+919000000002',
    countryCode: '+91',
    localPhone: '9000000002',
    hospitalId: null,
    scope: 'Restricted Admin Dashboard access',
  },
  {
    id: 'demo-front-desk',
    name: 'Front Desk Demo',
    label: 'Front Desk Demo',
    role: 'front_desk',
    phone: '+919000000003',
    countryCode: '+91',
    localPhone: '9000000003',
    hospitalId: 'hosp-1',
    scope: 'Restricted Hospital Dashboard access',
  },
  {
    id: 'demo-hospital-admin',
    name: 'Hospital Admin Demo',
    label: 'Hospital Admin Demo',
    role: 'hospital_admin',
    phone: '+919000000004',
    countryCode: '+91',
    localPhone: '9000000004',
    hospitalId: 'hosp-1',
    scope: 'Full Hospital Dashboard access',
  },
];

function findUserByNormalizedPhone(users: StoredUser[], rawPhone: string, defaultCountryCode = '+91'): StoredUser | undefined {
  const targetNormalized = normalizePhoneNumber(rawPhone, defaultCountryCode);
  if (!targetNormalized) return undefined;
  const targetDigits = targetNormalized.replace(/\D/g, '');
  const targetLocalTen = targetDigits.length >= 10 ? targetDigits.slice(-10) : targetDigits;

  const exactMatch = users.find(
    (u) => normalizePhoneNumber(u.phone || '', '+91') === targetNormalized
  );
  if (exactMatch) return exactMatch;

  // Safe fallback for legacy numbers saved without country prefix when unambiguous
  const localMatches = users.filter((u) => {
    const uDigits = String(u.phone || '').replace(/\D/g, '');
    return uDigits.length >= 7 && uDigits === targetLocalTen;
  });
  return localMatches.length === 1 ? localMatches[0] : undefined;
}

function getDemoStatusPayload() {
  const users = (db.users || []) as StoredUser[];
  const hospitals = (db.hospitals || []) as any[];
  const demoAccountsReady = DEMO_ACCOUNT_BLUEPRINTS.every((bp) => {
    const existing = users.find(
      (u) => u.id === bp.id || normalizePhoneNumber(u.phone || '', '+91') === bp.phone
    );
    return Boolean(existing && existing.status === 'active');
  });

  const demoAccounts = DEMO_ACCOUNT_BLUEPRINTS.map((bp) => {
    const assignedHosp = bp.hospitalId
      ? hospitals.find((h) => h.id === bp.hospitalId)
      : null;
    const { countryCode, localPhone } = splitPhoneWithCountryCode(bp.phone);
    return {
      role: bp.role,
      label: bp.label,
      phone: `${countryCode} ${localPhone}`,
      countryCode,
      localPhone,
      scope: bp.scope,
      hospitalName: assignedHosp?.name || undefined,
    };
  });

  return {
    demoAccountsReady,
    demoManagedByEnv: Boolean(ENV_DEMO_PASSCODE),
    demoAccounts,
  };
}

function provisionDemoAccountsWithPassword(plainPassword: string, createdBy: string) {
  const users = (db.users || []) as StoredUser[];
  const hospitals = (db.hospitals || []) as any[];
  const fallbackHospitalId = hospitals[0]?.id || 'hosp-1';
  const now = new Date().toISOString();

  for (const bp of DEMO_ACCOUNT_BLUEPRINTS) {
    const effectiveHospId = bp.hospitalId
      ? hospitals.some((h) => h.id === bp.hospitalId)
        ? bp.hospitalId
        : fallbackHospitalId
      : null;
    const { hash, salt } = hashPassword(plainPassword);
    const existingIdx = users.findIndex(
      (u) => u.id === bp.id || normalizePhoneNumber(u.phone || '', '+91') === bp.phone
    );

    if (existingIdx !== -1) {
      users[existingIdx] = {
        ...users[existingIdx],
        name: bp.name,
        phone: bp.phone,
        role: bp.role,
        hospitalId: effectiveHospId,
        status: 'active',
        passwordHash: hash,
        passwordSalt: salt,
        updatedAt: now,
      };
    } else {
      users.push({
        id: bp.id,
        name: bp.name,
        phone: bp.phone,
        email: '',
        role: bp.role,
        hospitalId: effectiveHospId,
        status: 'active',
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: now,
        createdBy,
        updatedAt: now,
      });
    }
  }

  db.users = users as any;
  saveDb();
}

if (ENV_DEMO_PASSCODE) {
  provisionDemoAccountsWithPassword(ENV_DEMO_PASSCODE, 'Environment Demo Passcode');
}

interface SessionPayload {
  uid: string;
  role: UserRole;
  hospitalId: string | null;
  iat: number;
  exp: number;
}

function signSessionToken(user: StoredUser): string {
  const now = Date.now();
  const payload: SessionPayload = {
    uid: user.id,
    role: user.role,
    hospitalId: user.hospitalId ?? null,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || !parsed.uid || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isHttpsRequest(req: express.Request): boolean {
  const xfProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  return req.secure || xfProto === 'https';
}

function setSessionCookie(req: express.Request, res: express.Response, token: string) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function needsAdminBootstrap(): boolean {
  if (ENV_ADMIN_PASSCODE) return false;
  const users = (db.users || []) as StoredUser[];
  return !users.some((u) => u.role === 'admin' && u.status === 'active');
}

function isCsrfValidForCookieMutation(req: express.Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  if (String(req.headers.authorization || '').startsWith('Bearer ')) return true;
  if (req.get('x-requested-with') === 'MedFlowHMS') return true;
  const origin = req.get('origin') || req.get('referer');
  const expectedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === expectedHost) return true;
    } catch {
      return false;
    }
  }
  return false;
}

interface AuthenticatedRequest extends express.Request {
  authUser?: StoredUser;
  authHospital?: any | null;
}

function resolveAuthSession(req: express.Request): {
  user?: StoredUser;
  hospital?: any | null;
  errorStatus?: number;
  errorMessage?: string;
} {
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME] || '';
  const token = bearerToken || cookieToken;
  if (!token) {
    return { errorStatus: 401, errorMessage: 'Authentication required. Please sign in.' };
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    return { errorStatus: 401, errorMessage: 'Session expired or invalid. Please sign in again.' };
  }

  const users = (db.users || []) as StoredUser[];
  const user = users.find((u) => u.id === payload.uid);
  if (!user || user.status !== 'active') {
    return { errorStatus: 401, errorMessage: 'Account is inactive or no longer exists.' };
  }

  let hospital: any | null = null;
  if (user.role === 'front_desk' || user.role === 'hospital_admin') {
    hospital = (db.hospitals as any[]).find((h) => h.id === user.hospitalId) || null;
    if (!hospital) {
      return { errorStatus: 403, errorMessage: 'Assigned hospital no longer exists.' };
    }
    if (hospital.status !== 'active') {
      return { errorStatus: 403, errorMessage: `Hospital "${hospital.name}" portal access is currently ${hospital.status}.` };
    }
  }

  return { user, hospital };
}

function requireAuth(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) {
  const resolved = resolveAuthSession(req);
  if (!resolved.user) {
    return res.status(resolved.errorStatus || 401).json({ error: resolved.errorMessage || 'Unauthorized' });
  }
  if (!isCsrfValidForCookieMutation(req)) {
    return res.status(403).json({ error: 'Cross-site mutation rejected.' });
  }
  req.authUser = resolved.user;
  req.authHospital = resolved.hospital ?? null;
  next();
}

function requireRoles(roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!roles.includes(req.authUser.role)) {
      return res.status(403).json({ error: 'Access denied for your assigned role.' });
    }
    next();
  };
}

function isHospitalScopedRole(role: UserRole): boolean {
  return role === 'front_desk' || role === 'hospital_admin';
}

function canUserAccessAppointment(user: StoredUser, apt: any): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'sales') return isAppointmentOwnedBySalesUser(apt, user);
  if (isHospitalScopedRole(user.role)) return Boolean(user.hospitalId && apt.hospitalId === user.hospitalId);
  return false;
}

function canUserAccessPatientRecord(user: StoredUser, pat: any): boolean {
  if (user.role === 'admin') return true;
  const allApts = db.appointments as any[];
  const normMob = String(pat?.mobile || '').trim().toLowerCase();
  const linkedApts = allApts.filter(
    (a) =>
      (pat?.patientId && a.patientId === pat.patientId) ||
      (normMob && String(a.patientMobile || '').trim().toLowerCase() === normMob)
  );
  if (isHospitalScopedRole(user.role)) {
    return Boolean(
      user.hospitalId &&
        (pat?.hospitalId === user.hospitalId ||
          linkedApts.some((a) => a.hospitalId === user.hospitalId))
    );
  }
  if (user.role === 'sales') {
    if (linkedApts.some((a) => isAppointmentOwnedBySalesUser(a, user))) {
      return true;
    }
    return isAppointmentOwnedBySalesUser(
      {
        bookedByUserId: pat?.bookedByUserId,
        originalBookedByUserId: pat?.originalBookedByUserId,
        bookedBy: pat?.bookedBy,
        originalBookedBy: pat?.originalBookedBy,
      },
      user
    );
  }
  return false;
}

function canUserEditAppointment(user: StoredUser, apt: any): boolean {
  if (!user || !apt) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'sales') return isAppointmentOwnedBySalesUser(apt, user);
  if (isHospitalScopedRole(user.role)) {
    return Boolean(user.hospitalId && apt.hospitalId === user.hospitalId);
  }
  return false;
}

function canUserEditPatientRecord(user: StoredUser, pat: any, linkedApts: any[] = []): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (isHospitalScopedRole(user.role)) {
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

// API Routes

// Authentication & Session Endpoints
app.get('/api/auth/status', (req, res) => {
  const needsBootstrap = needsAdminBootstrap();
  const demoStatus = getDemoStatusPayload();
  const resolved = resolveAuthSession(req);
  if (resolved.user) {
    return res.json({
      needsBootstrap,
      hasEnvAdminPasscode: Boolean(ENV_ADMIN_PASSCODE && ENV_ADMIN_PHONE),
      ...demoStatus,
      authenticated: true,
      user: sanitizeUser(resolved.user),
      hospital: resolved.hospital ?? null,
    });
  }
  return res.json({
    needsBootstrap,
    hasEnvAdminPasscode: Boolean(ENV_ADMIN_PASSCODE && ENV_ADMIN_PHONE),
    ...demoStatus,
    authenticated: false,
    user: null,
    hospital: null,
  });
});

app.post('/api/auth/bootstrap', (req, res) => {
  if (!needsAdminBootstrap()) {
    return res.status(409).json({ error: 'System Admin account is already configured.' });
  }
  const name = String(req.body?.name || '').trim();
  const countryCode = String(req.body?.countryCode || '+91').trim() || '+91';
  const rawPhone = String(req.body?.phone || '').trim();
  const cleanPhone = normalizePhoneNumber(rawPhone, countryCode);
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!name) {
    return res.status(400).json({ error: 'Full name is required.' });
  }
  if (!rawPhone || !isValidPhoneNumber(rawPhone, countryCode)) {
    return res.status(400).json({ error: 'Please enter a valid phone number.' });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const users = (db.users || []) as StoredUser[];
  if (findUserByNormalizedPhone(users, cleanPhone)) {
    return res.status(409).json({ error: 'An account with this phone number already exists.' });
  }

  const { hash, salt } = hashPassword(password);
  const now = new Date().toISOString();
  const adminUser: StoredUser = {
    id: `usr-${Date.now()}`,
    name,
    phone: cleanPhone,
    email: email || '',
    role: 'admin',
    hospitalId: null,
    status: 'active',
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
    createdBy: 'First-Run Setup',
    updatedAt: now,
  };

  users.push(adminUser);
  db.users = users as any;
  saveDb();

  const token = signSessionToken(adminUser);
  setSessionCookie(req, res, token);
  return res.json({
    token,
    user: sanitizeUser(adminUser),
    hospital: null,
  });
});

app.post('/api/auth/demo-setup', (req, res) => {
  if (ENV_DEMO_PASSCODE) {
    return res.status(409).json({ error: 'Demo accounts are already managed by environment configuration.' });
  }

  const firstRunOpen = needsAdminBootstrap();
  const demoStatus = getDemoStatusPayload();
  if (!firstRunOpen) {
    const resolved = resolveAuthSession(req);
    if (!resolved.user || resolved.user.role !== 'admin') {
      return res.status(403).json({
        error: 'Only a signed-in Master Admin can configure demo accounts after initial setup.',
      });
    }
    if (!isCsrfValidForCookieMutation(req)) {
      return res.status(403).json({ error: 'Cross-site mutation rejected.' });
    }
  } else if (demoStatus.demoAccountsReady) {
    return res.status(409).json({ error: 'Demo accounts are already initialized.' });
  }

  const password = String(req.body?.password || '');
  if (password.length < 6) {
    return res.status(400).json({ error: 'Demo passcode must be at least 6 characters.' });
  }

  provisionDemoAccountsWithPassword(
    password,
    firstRunOpen ? 'Controlled First-Run Demo Setup' : 'Master Admin Demo Setup'
  );

  return res.json({
    success: true,
    ...getDemoStatusPayload(),
  });
});

app.post('/api/auth/login', (req, res) => {
  const countryCode = String(req.body?.countryCode || '+91').trim() || '+91';
  const rawPhone = String(req.body?.phone || '').trim();
  const password = String(req.body?.password || '');

  if (!rawPhone || !password) {
    return res.status(400).json({ error: 'Phone number and password are required.' });
  }
  if (!isValidPhoneNumber(rawPhone, countryCode)) {
    return res.status(400).json({ error: 'Please enter a valid phone number.' });
  }

  const cleanPhone = normalizePhoneNumber(rawPhone, countryCode);
  const users = (db.users || []) as StoredUser[];

  // Optional env passcode bootstrap login for Master Admin by phone
  if (
    ENV_ADMIN_PASSCODE &&
    ENV_ADMIN_PHONE &&
    cleanPhone === ENV_ADMIN_PHONE &&
    verifyConstantString(password, ENV_ADMIN_PASSCODE)
  ) {
    let adminUser = users.find(
      (u) => normalizePhoneNumber(u.phone || '', '+91') === cleanPhone && u.role === 'admin'
    );
    if (!adminUser) {
      const { hash, salt } = hashPassword(password);
      const now = new Date().toISOString();
      adminUser = {
        id: `usr-admin-env-${Date.now()}`,
        name: 'Master Admin',
        phone: cleanPhone,
        email: ENV_ADMIN_EMAIL,
        role: 'admin',
        hospitalId: null,
        status: 'active',
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: now,
        createdBy: 'Environment Passcode',
        updatedAt: now,
      };
      users.push(adminUser);
      db.users = users as any;
      saveDb();
    }
    if (adminUser.status !== 'active') {
      return res.status(403).json({ error: 'This admin account has been deactivated.' });
    }
    const token = signSessionToken(adminUser);
    setSessionCookie(req, res, token);
    return res.json({ token, user: sanitizeUser(adminUser), hospital: null });
  }

  const user = findUserByNormalizedPhone(users, cleanPhone, countryCode);
  if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
    return res.status(401).json({ error: 'Invalid phone number or password.' });
  }

  if (user.status !== 'active') {
    return res.status(403).json({ error: 'Your user account is inactive. Contact your administrator.' });
  }

  let hospital: any | null = null;
  if (isHospitalScopedRole(user.role)) {
    hospital = (db.hospitals as any[]).find((h) => h.id === user.hospitalId) || null;
    if (!hospital) {
      return res.status(403).json({ error: 'No valid hospital is assigned to this account.' });
    }
    if (hospital.status !== 'active') {
      return res.status(403).json({ error: `${hospital.name} access is currently ${hospital.status}.` });
    }
  }

  const token = signSessionToken(user);
  setSessionCookie(req, res, token);
  return res.json({
    token,
    user: sanitizeUser(user),
    hospital,
  });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ success: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    user: sanitizeUser(req.authUser!),
    hospital: req.authHospital ?? null,
  });
});

app.get('/api/roles/permissions', requireAuth, (_req, res) => {
  res.json(ROLE_PERMISSION_MATRIX);
});

// User & Role Management
app.get('/api/users', requireAuth, requireRoles(['admin', 'hospital_admin']), (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const users = (db.users || []) as StoredUser[];
  const visible =
    actor.role === 'admin'
      ? users
      : users.filter(
          (u) =>
            u.hospitalId === actor.hospitalId &&
            (u.role === 'front_desk' || u.role === 'hospital_admin')
        );
  res.json(visible.map(sanitizeUser));
});

app.post('/api/users', requireAuth, requireRoles(['admin', 'hospital_admin']), (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const name = String(req.body?.name || '').trim();
  const countryCode = String(req.body?.countryCode || '+91').trim() || '+91';
  const rawPhone = String(req.body?.phone || '').trim();
  const cleanPhone = normalizePhoneNumber(rawPhone, countryCode);
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const roleInput = req.body?.role;
  const statusInput: UserStatus = req.body?.status === 'inactive' ? 'inactive' : 'active';
  const reqHospitalId = req.body?.hospitalId ? String(req.body.hospitalId).trim() : null;

  if (!name) return res.status(400).json({ error: 'Full name is required.' });
  if (!rawPhone || !isValidPhoneNumber(rawPhone, countryCode)) {
    return res.status(400).json({ error: 'Valid phone number is required.' });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  if (!isValidUserRole(roleInput)) {
    return res.status(400).json({ error: 'Please select a valid role.' });
  }

  if (actor.role === 'hospital_admin') {
    if (roleInput !== 'front_desk' && roleInput !== 'hospital_admin') {
      return res.status(403).json({ error: 'Hospital Admin can only create Front Desk or Hospital Admin users.' });
    }
    if (reqHospitalId && reqHospitalId !== actor.hospitalId) {
      return res.status(403).json({ error: 'Cannot create users for another hospital.' });
    }
  }

  let effectiveHospitalId: string | null = null;
  if (roleInput === 'front_desk' || roleInput === 'hospital_admin') {
    effectiveHospitalId = actor.role === 'hospital_admin' ? actor.hospitalId : reqHospitalId;
    if (!effectiveHospitalId) {
      return res.status(400).json({ error: 'Assigned hospital is required for hospital roles.' });
    }
    const targetHosp = (db.hospitals as any[]).find((h) => h.id === effectiveHospitalId);
    if (!targetHosp) {
      return res.status(400).json({ error: 'Selected hospital does not exist.' });
    }
  }

  const users = (db.users || []) as StoredUser[];
  if (findUserByNormalizedPhone(users, cleanPhone)) {
    return res.status(409).json({ error: 'A user with this phone number already exists.' });
  }

  const { hash, salt } = hashPassword(password);
  const now = new Date().toISOString();
  const newUser: StoredUser = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    phone: cleanPhone,
    email: email || '',
    role: roleInput,
    hospitalId: effectiveHospitalId,
    status: statusInput,
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
    createdBy: actor.name,
    updatedAt: now,
  };

  users.push(newUser);
  db.users = users as any;
  saveDb();
  res.json(sanitizeUser(newUser));
});

app.put('/api/users/:id', requireAuth, requireRoles(['admin', 'hospital_admin']), (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const { id } = req.params;
  const users = (db.users || []) as StoredUser[];
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return res.status(404).json({ error: 'User not found.' });

  const target = users[idx];
  if (actor.role === 'hospital_admin') {
    if (
      target.hospitalId !== actor.hospitalId ||
      (target.role !== 'front_desk' && target.role !== 'hospital_admin')
    ) {
      return res.status(403).json({ error: 'Cannot manage users outside your assigned hospital.' });
    }
  }

  const nextName = req.body?.name !== undefined ? String(req.body.name).trim() : target.name;
  const countryCode = String(req.body?.countryCode || '+91').trim() || '+91';
  const rawNextPhone = req.body?.phone !== undefined ? String(req.body.phone).trim() : target.phone;
  const nextPhone = normalizePhoneNumber(rawNextPhone, countryCode);
  const nextEmail =
    req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : target.email || '';
  const nextRole = req.body?.role !== undefined ? req.body.role : target.role;
  const nextStatus: UserStatus =
    req.body?.status !== undefined
      ? req.body.status === 'inactive'
        ? 'inactive'
        : 'active'
      : target.status;

  if (!nextName) return res.status(400).json({ error: 'Full name is required.' });
  if (!rawNextPhone || !isValidPhoneNumber(rawNextPhone, countryCode)) {
    return res.status(400).json({ error: 'Valid phone number is required.' });
  }
  if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }
  if (!isValidUserRole(nextRole)) {
    return res.status(400).json({ error: 'Invalid role selected.' });
  }
  if (users.some((u) => u.id !== id && normalizePhoneNumber(u.phone || '', '+91') === nextPhone)) {
    return res.status(409).json({ error: 'Another user already uses this phone number.' });
  }

  if (actor.role === 'hospital_admin') {
    if (nextRole !== 'front_desk' && nextRole !== 'hospital_admin') {
      return res.status(403).json({ error: 'Hospital Admin cannot assign Admin or Sales roles.' });
    }
    if (req.body?.hospitalId && String(req.body.hospitalId) !== actor.hospitalId) {
      return res.status(403).json({ error: 'Cannot reassign user to another hospital.' });
    }
  }

  if (target.id === actor.id && (nextStatus !== 'active' || nextRole !== actor.role)) {
    return res.status(400).json({ error: 'You cannot deactivate or change your own role while signed in.' });
  }

  if (target.role === 'admin' && (nextRole !== 'admin' || nextStatus !== 'active')) {
    const otherActiveAdmins = users.filter(
      (u) => u.id !== target.id && u.role === 'admin' && u.status === 'active'
    );
    if (otherActiveAdmins.length === 0) {
      return res.status(400).json({ error: 'At least one active Admin user must remain in the system.' });
    }
  }

  let nextHospitalId: string | null = null;
  if (nextRole === 'front_desk' || nextRole === 'hospital_admin') {
    nextHospitalId =
      actor.role === 'hospital_admin'
        ? actor.hospitalId
        : req.body?.hospitalId !== undefined
          ? String(req.body.hospitalId || '').trim()
          : target.hospitalId;
    if (!nextHospitalId || !(db.hospitals as any[]).some((h) => h.id === nextHospitalId)) {
      return res.status(400).json({ error: 'Valid assigned hospital is required.' });
    }
  }

  let passwordHash = target.passwordHash;
  let passwordSalt = target.passwordSalt;
  if (req.body?.password !== undefined && String(req.body.password) !== '') {
    const newPass = String(req.body.password);
    if (newPass.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const hashed = hashPassword(newPass);
    passwordHash = hashed.hash;
    passwordSalt = hashed.salt;
  }

  users[idx] = {
    ...target,
    name: nextName,
    phone: nextPhone,
    email: nextEmail,
    role: nextRole,
    hospitalId: nextHospitalId,
    status: nextStatus,
    passwordHash,
    passwordSalt,
    updatedAt: new Date().toISOString(),
  };

  db.users = users as any;
  saveDb();
  res.json(sanitizeUser(users[idx]));
});

app.delete('/api/users/:id', requireAuth, requireRoles(['admin', 'hospital_admin']), (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const { id } = req.params;
  const users = (db.users || []) as StoredUser[];
  const target = users.find((u) => u.id === id);
  if (!target) return res.status(404).json({ error: 'User not found.' });

  if (target.id === actor.id) {
    return res.status(400).json({ error: 'You cannot delete your own active account.' });
  }
  if (actor.role === 'hospital_admin') {
    if (
      target.hospitalId !== actor.hospitalId ||
      (target.role !== 'front_desk' && target.role !== 'hospital_admin')
    ) {
      return res.status(403).json({ error: 'Cannot delete users outside your assigned hospital.' });
    }
  }
  if (target.role === 'admin' && target.status === 'active') {
    const otherActiveAdmins = users.filter(
      (u) => u.id !== target.id && u.role === 'admin' && u.status === 'active'
    );
    if (otherActiveAdmins.length === 0) {
      return res.status(400).json({ error: 'Cannot delete the last active Admin account.' });
    }
  }

  db.users = users.filter((u) => u.id !== id) as any;
  saveDb();
  res.json({ success: true });
});

// Hospitals
app.get('/api/hospitals', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (isHospitalScopedRole(user.role)) {
    return res.json((db.hospitals as any[]).filter((h) => h.id === user.hospitalId));
  }
  res.json(db.hospitals);
});

app.post('/api/hospitals', requireAuth, requireRoles(['admin']), (req: AuthenticatedRequest, res) => {
  const newHosp = {
    id: 'hosp-' + Date.now(),
    name: req.body.name,
    code: req.body.code || 'HOSP-' + Math.floor(100 + Math.random() * 900),
    address: req.body.address || '',
    phone: req.body.phone || '',
    email: req.body.email || '',
    contactPerson: req.body.contactPerson || '',
    status: req.body.status || 'active',
    treatments: [],
    createdAt: new Date().toISOString()
  };
  db.hospitals.push(newHosp);
  saveDb();
  res.json(newHosp);
});

app.put('/api/hospitals/:id', requireAuth, requireRoles(['admin']), (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const index = db.hospitals.findIndex(h => h.id === id);
  if (index === -1) return res.status(404).json({ error: 'Hospital not found' });
  
  db.hospitals[index] = {
    ...db.hospitals[index],
    ...req.body,
    id,
  };
  saveDb();
  res.json(db.hospitals[index]);
});

app.delete('/api/hospitals/:id', requireAuth, requireRoles(['admin']), (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  db.hospitals = db.hospitals.filter(h => h.id !== id);
  saveDb();
  res.json({ success: true });
});

// Hospital Treatments Management
app.get('/api/hospitals/:id/treatments', requireAuth, (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const user = req.authUser!;
  if (isHospitalScopedRole(user.role) && user.hospitalId !== id) {
    return res.status(403).json({ error: 'Cannot view treatments for another hospital.' });
  }
  const hospital = db.hospitals.find(h => h.id === id);
  if (!hospital) return res.status(404).json({ error: 'Hospital not found' });
  const treatments = Array.isArray(hospital.treatments)
    ? hospital.treatments.filter(t => !t.hospitalId || t.hospitalId === id)
    : [];
  res.json(treatments);
});

app.post('/api/hospitals/:id/treatments', requireAuth, requireRoles(['admin', 'hospital_admin']), (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const user = req.authUser!;
  if (user.role === 'hospital_admin' && user.hospitalId !== id) {
    return res.status(403).json({ error: 'Cannot modify treatments for another hospital.' });
  }
  const hospIndex = db.hospitals.findIndex(h => h.id === id);
  if (hospIndex === -1) return res.status(404).json({ error: 'Hospital not found' });

  const name = String(req.body.name || '').trim();
  const department = String(req.body.department || '').trim();
  const description = String(req.body.description || '').trim();
  const priceRaw = req.body.price;

  if (!name) return res.status(400).json({ error: 'Treatment name is required.' });
  if (!department) return res.status(400).json({ error: 'Department is required.' });

  const treatments = Array.isArray(db.hospitals[hospIndex].treatments)
    ? db.hospitals[hospIndex].treatments!
    : [];

  const duplicate = treatments.some(
    t => t.name.toLowerCase() === name.toLowerCase() && t.department.toLowerCase() === department.toLowerCase()
  );
  if (duplicate) {
    return res.status(409).json({ error: `Treatment "${name}" under department "${department}" already exists for this hospital.` });
  }

  const parsedPrice = parseCurrencyField(priceRaw);
  if (!parsedPrice.valid) {
    return res.status(400).json({ error: 'Treatment price must be a valid non-negative number.' });
  }

  const newTreatment = {
    id: 'trt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    hospitalId: id,
    name,
    department,
    description,
    price: parsedPrice.value ?? 0,
  };

  treatments.push(newTreatment);
  db.hospitals[hospIndex].treatments = treatments;
  saveDb();
  res.json(newTreatment);
});

app.put('/api/hospitals/:hospitalId/treatments/:treatmentId', requireAuth, requireRoles(['admin', 'hospital_admin']), (req: AuthenticatedRequest, res) => {
  const { hospitalId, treatmentId } = req.params;
  const user = req.authUser!;
  if (user.role === 'hospital_admin' && user.hospitalId !== hospitalId) {
    return res.status(403).json({ error: 'Cannot modify treatments for another hospital.' });
  }
  const hospIndex = db.hospitals.findIndex(h => h.id === hospitalId);
  if (hospIndex === -1) return res.status(404).json({ error: 'Hospital not found' });

  const treatments = Array.isArray(db.hospitals[hospIndex].treatments)
    ? db.hospitals[hospIndex].treatments!
    : [];
  const trtIndex = treatments.findIndex(t => t.id === treatmentId);
  if (trtIndex === -1) return res.status(404).json({ error: 'Treatment not found' });

  const name = req.body.name !== undefined ? String(req.body.name).trim() : treatments[trtIndex].name;
  const department = req.body.department !== undefined ? String(req.body.department).trim() : treatments[trtIndex].department;
  const description = req.body.description !== undefined ? String(req.body.description).trim() : treatments[trtIndex].description;
  const priceRaw = req.body.price !== undefined ? req.body.price : treatments[trtIndex].price;

  if (!name) return res.status(400).json({ error: 'Treatment name is required.' });
  if (!department) return res.status(400).json({ error: 'Department is required.' });

  const duplicate = treatments.some(
    t => t.id !== treatmentId && t.name.toLowerCase() === name.toLowerCase() && t.department.toLowerCase() === department.toLowerCase()
  );
  if (duplicate) {
    return res.status(409).json({ error: `Treatment "${name}" under department "${department}" already exists for this hospital.` });
  }

  const parsedPrice = parseCurrencyField(priceRaw);
  if (!parsedPrice.valid) {
    return res.status(400).json({ error: 'Treatment price must be a valid non-negative number.' });
  }

  const updatedTreatment = {
    ...treatments[trtIndex],
    name,
    department,
    description,
    price: parsedPrice.value ?? 0,
  };

  treatments[trtIndex] = updatedTreatment;
  db.hospitals[hospIndex].treatments = treatments;
  saveDb();
  res.json(updatedTreatment);
});

app.delete('/api/hospitals/:hospitalId/treatments/:treatmentId', requireAuth, requireRoles(['admin', 'hospital_admin']), (req: AuthenticatedRequest, res) => {
  const { hospitalId, treatmentId } = req.params;
  const user = req.authUser!;
  if (user.role === 'hospital_admin' && user.hospitalId !== hospitalId) {
    return res.status(403).json({ error: 'Cannot modify treatments for another hospital.' });
  }
  const hospIndex = db.hospitals.findIndex(h => h.id === hospitalId);
  if (hospIndex === -1) return res.status(404).json({ error: 'Hospital not found' });

  const treatments = Array.isArray(db.hospitals[hospIndex].treatments)
    ? db.hospitals[hospIndex].treatments!
    : [];
  db.hospitals[hospIndex].treatments = treatments.filter(t => t.id !== treatmentId);
  saveDb();
  res.json({ success: true });
});

// Doctors
app.get('/api/doctors', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { hospitalId } = req.query;
  if (isHospitalScopedRole(user.role)) {
    if (hospitalId && String(hospitalId) !== user.hospitalId) {
      return res.status(403).json({ error: 'Cannot query doctors for another hospital.' });
    }
    return res.json(db.doctors.filter(d => d.hospitalId === user.hospitalId));
  }
  if (hospitalId) {
    return res.json(db.doctors.filter(d => d.hospitalId === hospitalId));
  }
  res.json(db.doctors);
});

app.post('/api/doctors', requireAuth, requireRoles(['admin', 'hospital_admin']), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const reqHospitalId = String(req.body?.hospitalId || '').trim();
  const targetHospitalId = user.role === 'hospital_admin' ? String(user.hospitalId || '') : reqHospitalId;
  if (user.role === 'hospital_admin' && reqHospitalId && reqHospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot add doctors to another hospital.' });
  }
  const newDoc = {
    id: 'doc-' + Date.now(),
    hospitalId: targetHospitalId,
    name: req.body.name,
    department: req.body.department,
    specialization: req.body.specialization || '',
    phone: req.body.phone || ''
  };
  db.doctors.push(newDoc);
  saveDb();
  res.json(newDoc);
});

const VALID_WEEK_DAYS = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
const ISO_WEEK_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function isValidIsoDateStr(val: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((val || '').trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo && dt.getUTCDate() === d;
}

function getIsoWeekdayShort(val: string): string | null {
  if (!isValidIsoDateStr(val)) return null;
  const [y, mo, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return ISO_WEEK_DAYS[dt.getUTCDay()] || null;
}

function parseTimeToMinutes(timeStr: string): number | null {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec((timeStr || '').trim());
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
  const period = m[3].toUpperCase();
  if (period === 'PM' && hour !== 12) hour += 12;
  if (period === 'AM' && hour === 12) hour = 0;
  return hour * 60 + minute;
}

app.put('/api/doctors/:id/availability', requireAuth, requireRoles(['hospital_admin']), (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const { id } = req.params;
  const index = db.doctors.findIndex((d) => d.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Doctor not found.' });
  }

  const doctor = db.doctors[index];
  const {
    availabilityStatus,
    availability,
    longLeaves,
  } = req.body || {};

  // Only Hospital Admin belonging to this doctor's hospital may edit schedules
  if (!actor.hospitalId || actor.hospitalId !== doctor.hospitalId) {
    return res.status(403).json({
      error: 'Only authorized Hospital Admin from this hospital can update doctor availability.',
    });
  }

  const nextStatus = availabilityStatus === 'On Leave' ? 'On Leave' : 'Available';
  if (!Array.isArray(availability)) {
    return res.status(400).json({ error: 'Availability schedule array is required.' });
  }

  if (nextStatus === 'Available' && availability.length === 0) {
    return res.status(400).json({
      error: 'Add at least one availability schedule or set status to On Leave.',
    });
  }

  const sanitized: Array<{ id: string; day: string; startTime: string; endTime: string }> = [];
  for (let i = 0; i < availability.length; i++) {
    const slot = availability[i];
    if (!slot || !VALID_WEEK_DAYS.has(String(slot.day))) {
      return res.status(400).json({ error: 'Each availability entry must specify a valid weekday.' });
    }
    const startMins = parseTimeToMinutes(String(slot.startTime || ''));
    const endMins = parseTimeToMinutes(String(slot.endTime || ''));
    if (startMins === null || endMins === null || startMins >= endMins) {
      return res.status(400).json({ error: 'End time must be later than start time.' });
    }

    for (const prev of sanitized) {
      if (prev.day !== slot.day) continue;
      if (prev.startTime === slot.startTime && prev.endTime === slot.endTime) {
        return res.status(409).json({
          error: `Duplicate availability entry: ${slot.day} (${slot.startTime} – ${slot.endTime}) already exists.`,
        });
      }
      const prevStart = parseTimeToMinutes(prev.startTime)!;
      const prevEnd = parseTimeToMinutes(prev.endTime)!;
      if (startMins < prevEnd && endMins > prevStart) {
        return res.status(409).json({
          error: `Time range overlaps with existing ${prev.day} schedule (${prev.startTime} – ${prev.endTime}).`,
        });
      }
    }

    sanitized.push({
      id: String(slot.id || `slot-${Date.now()}-${i}`),
      day: String(slot.day),
      startTime: String(slot.startTime).trim(),
      endTime: String(slot.endTime).trim(),
    });
  }

  let sanitizedLeaves: Array<{ id: string; startDate: string; endDate: string; reason: string }> =
    Array.isArray(doctor.longLeaves) ? doctor.longLeaves : [];

  if (longLeaves !== undefined) {
    if (!Array.isArray(longLeaves)) {
      return res.status(400).json({ error: 'Long leave entries must be an array.' });
    }
    sanitizedLeaves = [];
    for (let i = 0; i < longLeaves.length; i++) {
      const item = longLeaves[i];
      const startDate = String(item?.startDate || '').trim();
      const endDate = String(item?.endDate || '').trim();
      const reason = String(item?.reason || '').trim();
      if (!isValidIsoDateStr(startDate) || !isValidIsoDateStr(endDate)) {
        return res.status(400).json({ error: 'Each long leave must include valid start and end dates.' });
      }
      if (endDate < startDate) {
        return res.status(400).json({ error: 'Leave end date cannot be earlier than start date.' });
      }
      if (!reason) {
        return res.status(400).json({ error: 'Please provide a reason for each long leave.' });
      }
      for (const prev of sanitizedLeaves) {
        if (startDate <= prev.endDate && endDate >= prev.startDate) {
          return res.status(409).json({
            error: `Long leave (${startDate} to ${endDate}) overlaps with existing leave (${prev.startDate} to ${prev.endDate}).`,
          });
        }
      }
      sanitizedLeaves.push({
        id: String(item.id || `leave-${Date.now()}-${i}`),
        startDate,
        endDate,
        reason,
      });
    }
    sanitizedLeaves.sort((a, b) => a.startDate.localeCompare(b.startDate));
  }

  db.doctors[index] = {
    ...doctor,
    availabilityStatus: nextStatus,
    availability: sanitized,
    longLeaves: sanitizedLeaves,
    availabilityUpdatedBy: actor.name || String(req.body?.updatedBy || 'Hospital Admin'),
    availabilityUpdatedAt: new Date().toISOString(),
  };

  saveDb();
  res.json(db.doctors[index]);
});

// Departments
app.get('/api/departments', requireAuth, (_req, res) => {
  res.json(db.departments);
});

// Patients
app.get('/api/patients', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { search } = req.query;
  let visiblePatients = (db.patients as any[]).filter((p) => canUserAccessPatientRecord(user, p));
  if (search) {
    const q = String(search).toLowerCase();
    visiblePatients = visiblePatients.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.mobile || '').toLowerCase().includes(q) ||
        String(p.patientId || '').toLowerCase().includes(q)
    );
  }
  res.json(visiblePatients);
});

app.get('/api/patients/:patientId/details', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { patientId } = req.params;
  const cleanId = decodeURIComponent(String(patientId || '')).trim();
  const allPatients = db.patients as any[];
  const allApts = db.appointments as any[];

  const patient = allPatients.find(
    (p) => p.patientId === cleanId || p.id === cleanId || p.caseNumber === cleanId
  );

  if (!patient) {
    const fallbackApt = allApts.find((a) => a.patientId === cleanId || a.id === cleanId);
    if (!fallbackApt) {
      return res.status(404).json({ error: 'Patient record not found.' });
    }
    if (isHospitalScopedRole(user.role) && fallbackApt.hospitalId !== user.hospitalId) {
      return res.status(403).json({ error: 'Cannot view patient details from another hospital.' });
    }
    if (user.role === 'sales' && !isAppointmentOwnedBySalesUser(fallbackApt, user)) {
      return res.status(403).json({ error: 'Access denied for viewing this patient record.' });
    }
    const related = allApts.filter(
      (a) => a.patientId === fallbackApt.patientId && canUserAccessAppointment(user, a)
    );
    return res.json({
      patient: {
        id: fallbackApt.id,
        patientId: fallbackApt.patientId,
        name: fallbackApt.patientName,
        mobile: fallbackApt.patientMobile,
        age: fallbackApt.age ?? null,
        gender: fallbackApt.gender || '',
        address: '',
        email: '',
        bloodGroup: '',
        medicalHistory: fallbackApt.chiefComplaint || '',
        hospitalId: fallbackApt.hospitalId,
        bookedBy: fallbackApt.bookedBy,
        bookedByUserId: fallbackApt.bookedByUserId,
        bookedByRole: fallbackApt.bookedByRole,
        originalBookedBy: fallbackApt.originalBookedBy,
        originalBookedByUserId: fallbackApt.originalBookedByUserId,
        createdAt: fallbackApt.createdAt,
      },
      appointments: related,
      canEdit: canUserEditAppointment(user, fallbackApt),
      canEditAppointmentIds: related.filter((a) => canUserEditAppointment(user, a)).map((a) => a.id),
    });
  }

  if (!canUserAccessPatientRecord(user, patient)) {
    return res.status(403).json({
      error: isHospitalScopedRole(user.role)
        ? 'Cannot view patient details belonging to another hospital.'
        : 'Access denied for viewing this patient record.',
    });
  }

  const normMob = String(patient.mobile || '').trim().toLowerCase();
  const linkedApts = allApts.filter((a) => {
    const matchesPat =
      (patient.patientId && a.patientId === patient.patientId) ||
      (normMob && String(a.patientMobile || '').trim().toLowerCase() === normMob);
    if (!matchesPat) return false;
    return canUserAccessAppointment(user, a);
  });

  res.json({
    patient,
    appointments: linkedApts,
    canEdit: canUserEditPatientRecord(user, patient, linkedApts),
    canEditAppointmentIds: linkedApts.filter((a) => canUserEditAppointment(user, a)).map((a) => a.id),
  });
});

app.post('/api/patients', requireAuth, requireRoles(['admin', 'hospital_admin', 'front_desk']), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const reqHospitalId = req.body?.hospitalId ? String(req.body.hospitalId).trim() : null;
  if (isHospitalScopedRole(user.role) && reqHospitalId && reqHospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot register patients for another hospital.' });
  }
  const existing = db.patients.find(p => p.mobile === req.body.mobile || p.patientId === req.body.patientId);
  if (existing) {
    if (isHospitalScopedRole(user.role) && !canUserAccessPatientRecord(user, existing)) {
      return res.status(403).json({ error: 'Patient belongs to another hospital.' });
    }
    return res.json(existing);
  }

  const newPatient = {
    id: 'pat-' + Date.now(),
    patientId: req.body.patientId || 'PID-' + Math.floor(1000 + Math.random() * 9000),
    name: req.body.name,
    mobile: req.body.mobile,
    age: Number(req.body.age) || 30,
    gender: req.body.gender || 'Other',
    address: req.body.address || '',
    email: req.body.email || '',
    bloodGroup: req.body.bloodGroup || 'O+',
    medicalHistory: req.body.medicalHistory || '',
    hospitalId: isHospitalScopedRole(user.role) ? user.hospitalId : reqHospitalId || undefined,
    createdAt: new Date().toISOString()
  };
  db.patients.push(newPatient);
  saveDb();
  res.json(newPatient);
});

app.post('/api/patients/direct-register', requireAuth, requireRoles(['admin', 'hospital_admin', 'front_desk']), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const {
    hospitalId: reqHospitalId,
    appointmentId,
    name,
    patientName,
    age,
    gender,
    mobile,
    condition,
    occupation,
    assignedDoctor,
    howDidYouHearAboutUs,
    hasInsurance,
    insuranceCompany,
    sourceDetails,
    caseNumber,
    patientId: reqPatientId,
    arrivalDate,
  } = req.body || {};

  const hospitalId = isHospitalScopedRole(user.role)
    ? String(user.hospitalId || '')
    : String(reqHospitalId || '').trim();
  if (isHospitalScopedRole(user.role) && reqHospitalId && String(reqHospitalId).trim() !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot register patients for another hospital.' });
  }

  const cleanName = String(name || patientName || '').trim();
  const cleanMobile = String(mobile || '').trim();
  const cleanCaseNumber = String(caseNumber || reqPatientId || '').trim();

  if (!hospitalId || !cleanName || !cleanMobile || !cleanCaseNumber) {
    return res.status(400).json({ error: 'Hospital ID, name, mobile, and case number are required.' });
  }

  const normMobile = cleanMobile.toLowerCase();
  let patientIndex = db.patients.findIndex(
    p =>
      String(p.mobile || '').trim().toLowerCase() === normMobile ||
      (cleanCaseNumber && p.patientId === cleanCaseNumber && String(p.mobile || '').trim().toLowerCase() === normMobile)
  );
  const existingPatient = patientIndex !== -1 ? (db.patients[patientIndex] as any) : null;

  const nowDate = new Date();
  const now = nowDate.toISOString();
  const todayIso = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
  const cleanArrivalDate = /^\d{4}-\d{2}-\d{2}$/.test(String(arrivalDate || '').trim())
    ? String(arrivalDate).trim()
    : todayIso;

  // Check if there is an existing un-registered appointment today for this patient at this hospital
  let aptIndex = appointmentId
    ? db.appointments.findIndex(a => a.id === appointmentId)
    : db.appointments.findIndex(
        (a: any) =>
          a.hospitalId === hospitalId &&
          a.appointmentDate === cleanArrivalDate &&
          a.status === 'Scheduled' &&
          !a.registrationCompleted &&
          (String(a.patientMobile || '').trim().toLowerCase() === normMobile ||
            (existingPatient && a.patientId === existingPatient.patientId))
      );
  const existingApt = aptIndex !== -1 ? (db.appointments[aptIndex] as any) : null;

  // Ensure Case Number is not taken by ANOTHER patient
  const caseExistsInOtherPatients = db.patients.some(
    (p: any) =>
      (p.patientId === cleanCaseNumber || p.caseNumber === cleanCaseNumber) &&
      p.id !== existingPatient?.id &&
      String(p.mobile || '').trim().toLowerCase() !== normMobile
  );
  const caseExistsInOtherAppointments = db.appointments.some(
    (a: any) =>
      a.patientId === cleanCaseNumber &&
      a.id !== existingApt?.id &&
      String(a.patientMobile || '').trim().toLowerCase() !== normMobile
  );
  if (caseExistsInOtherPatients || caseExistsInOtherAppointments) {
    return res.status(409).json({
      error: `Case Number / Patient ID "${cleanCaseNumber}" already exists for another patient. Please enter a unique Case Number.`,
    });
  }

  const hasPreviousAppointments = db.appointments.some(
    (a: any) =>
      a.id !== existingApt?.id &&
      (String(a.patientMobile || '').trim().toLowerCase() === normMobile ||
        a.patientId === cleanCaseNumber ||
        (existingPatient && a.patientId === existingPatient.patientId))
  );
  const isRevisitVisit = Boolean(existingPatient?.registrationCompleted) || hasPreviousAppointments;
  const targetAptId = existingApt ? existingApt.id : 'apt-' + Date.now();
  const staffName = user.name || String(req.body?.updatedBy || 'Hospital Staff').trim();
  const cleanAge = Number(age) || existingPatient?.age || 30;
  const cleanGender = String(gender || existingPatient?.gender || 'Other').trim();
  const cleanCondition = String(condition || existingApt?.chiefComplaint || existingPatient?.condition || '').trim();
  const cleanOccupation = String(occupation || '').trim();
  const cleanDoctor = String(assignedDoctor || existingApt?.doctorName || existingPatient?.assignedDoctor || 'General Practitioner').trim();
  const cleanSource = String(howDidYouHearAboutUs || existingApt?.bookingSource || existingPatient?.howDidYouHearAboutUs || 'Walk-in').trim();
  const cleanInsurance = hasInsurance === 'Yes' ? 'Yes' : 'No';
  const cleanInsuranceCompany = cleanInsurance === 'Yes' ? String(insuranceCompany || '').trim() : '';
  const cleanSourceDetails = String(sourceDetails || '').trim();

  const matchedDoc = db.doctors.find(
    d => d.name === cleanDoctor && (!hospitalId || d.hospitalId === hospitalId)
  );
  const nextDepartment = matchedDoc ? matchedDoc.department : (existingApt?.department || cleanCondition || 'General OPD');

  let patient: any;
  if (existingPatient) {
    const existingRegIds = Array.isArray(existingPatient.registeredAppointmentIds)
      ? existingPatient.registeredAppointmentIds
      : existingPatient.appointmentId
        ? [existingPatient.appointmentId]
        : [];
    patient = {
      ...existingPatient,
      patientId: cleanCaseNumber,
      caseNumber: cleanCaseNumber,
      name: cleanName,
      mobile: cleanMobile,
      age: cleanAge,
      gender: cleanGender,
      condition: cleanCondition || existingPatient.condition,
      medicalHistory: existingPatient.medicalHistory || cleanCondition,
      occupation: cleanOccupation || existingPatient.occupation,
      assignedDoctor: cleanDoctor,
      howDidYouHearAboutUs: cleanSource,
      hasInsurance: cleanInsurance,
      insuranceCompany: cleanInsuranceCompany,
      sourceDetails: cleanSourceDetails,
      registrationCompleted: true,
      registeredAt: now,
      registeredBy: staffName,
      hospitalId,
      appointmentId: targetAptId,
      registeredAppointmentIds: Array.from(new Set([...existingRegIds, targetAptId])),
    };
    db.patients[patientIndex] = patient;
  } else {
    patient = {
      id: 'pat-' + Date.now(),
      patientId: cleanCaseNumber,
      caseNumber: cleanCaseNumber,
      name: cleanName,
      mobile: cleanMobile,
      age: cleanAge,
      gender: cleanGender,
      address: '',
      email: '',
      bloodGroup: 'O+',
      medicalHistory: cleanCondition,
      condition: cleanCondition,
      occupation: cleanOccupation,
      assignedDoctor: cleanDoctor,
      howDidYouHearAboutUs: cleanSource,
      hasInsurance: cleanInsurance,
      insuranceCompany: cleanInsuranceCompany,
      sourceDetails: cleanSourceDetails,
      registrationCompleted: true,
      registeredAt: now,
      registeredBy: staffName,
      appointmentId: targetAptId,
      registeredAppointmentIds: [targetAptId],
      hospitalId,
      createdAt: now,
    };
    db.patients.push(patient as any);
  }

  const creatorName = String(
    req.body?.originalBookedBy ||
      req.body?.salespersonName ||
      req.body?.acquireOpdMemberName ||
      req.body?.bookedBy ||
      staffName
  ).trim();
  const creatorRole = String(
    req.body?.bookedByRole ||
      (req.body?.salespersonName
        ? 'Sales Team'
        : req.body?.acquireOpdMemberName
          ? 'Acquire OPD Team'
          : 'Front Office')
  ).trim();

  let savedAppointment: any;
  if (existingApt) {
    const statusHistory = existingApt.statusHistory || [];
    statusHistory.push({
      status: 'Arrived',
      confirmationStatus: existingApt.confirmationStatus || 'Pending Confirmation',
      actionType: 'registration_arrival',
      timestamp: now,
      updatedBy: staffName,
      remarks: 'Patient registered at reception and marked as Arrived.',
    });
    const preservedOriginalCreator =
      existingApt.originalBookedBy ||
      existingApt.bookedBy ||
      resolveServerAppointmentBookedBy(existingApt, db.appointments, db.hospitals, patient) ||
      creatorName;
    savedAppointment = {
      ...existingApt,
      patientId: cleanCaseNumber,
      patientName: cleanName,
      patientMobile: cleanMobile,
      age: cleanAge,
      gender: cleanGender,
      department: nextDepartment,
      doctorName: cleanDoctor,
      bookingSource: cleanSource,
      sourceDetails: cleanSourceDetails,
      status: 'Arrived',
      isRevisit: isRevisitVisit || Boolean(existingApt.isRevisit),
      registrationCompleted: true,
      arrivalDate: cleanArrivalDate,
      arrivedAt: now,
      registeredAt: now,
      registeredBy: staffName,
      bookedBy: existingApt.bookedBy || preservedOriginalCreator,
      bookedByRole: existingApt.bookedByRole || creatorRole,
      originalBookedBy: preservedOriginalCreator,
      bookingDate:
        existingApt.bookingDate ||
        resolveServerBookingDate(existingApt, patient) ||
        todayIso,
      chiefComplaint: cleanCondition,
      occupation: cleanOccupation,
      hasInsurance: cleanInsurance,
      insuranceCompany: cleanInsuranceCompany,
      statusHistory,
    };
    db.appointments[aptIndex] = savedAppointment;
  } else {
    savedAppointment = {
      id: targetAptId,
      hospitalId,
      patientId: cleanCaseNumber,
      patientName: cleanName,
      patientMobile: cleanMobile,
      age: cleanAge,
      gender: cleanGender,
      department: nextDepartment,
      doctorName: cleanDoctor,
      appointmentDate: cleanArrivalDate,
      appointmentTime: nowDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      bookingSource: cleanSource,
      sourceDetails: cleanSourceDetails,
      status: 'Arrived',
      isRevisit: isRevisitVisit,
      registrationCompleted: true,
      arrivalDate: cleanArrivalDate,
      arrivedAt: now,
      registeredAt: now,
      registeredBy: staffName,
      bookedBy: creatorName,
      bookedByRole: creatorRole,
      originalBookedBy: creatorName,
      bookingDate: todayIso,
      chiefComplaint: cleanCondition,
      occupation: cleanOccupation,
      hasInsurance: cleanInsurance,
      insuranceCompany: cleanInsuranceCompany,
      remarks: 'Patient registered at reception and marked as Arrived.',
      followUpDate: '',
      surgeryDate: '',
      surgeryName: '',
      surgeonName: '',
      statusHistory: [
        {
          status: 'Arrived',
          actionType: 'registration_arrival',
          timestamp: now,
          updatedBy: staffName,
          remarks: 'Patient registered at reception and marked as Arrived.',
        },
      ],
      createdAt: now,
    };
    db.appointments.push(savedAppointment as any);
  }

  saveDb();
  res.json({ success: true, patient, appointment: savedAppointment });
});

// Appointments
app.get('/api/appointments', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { hospitalId, status, source, date } = req.query;

  if (isHospitalScopedRole(user.role) && hospitalId && String(hospitalId) !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot view appointments belonging to another hospital.' });
  }

  let results = (db.appointments as any[]).filter((a) => canUserAccessAppointment(user, a));
  if (hospitalId && !isHospitalScopedRole(user.role)) {
    results = results.filter(a => a.hospitalId === hospitalId);
  }
  if (status && status !== 'All') {
    results = results.filter(a => a.status === status);
  }
  if (source && source !== 'All Sources' && source !== 'All') {
    results = results.filter(a => a.bookingSource === source);
  }
  if (date) {
    results = results.filter(a => a.appointmentDate === date);
  }
  res.json(results);
});

app.get('/api/appointments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const appointment = db.appointments.find(a => a.id === id);
  if (!appointment) return res.status(404).json({ error: 'Appointment not found' });
  if (!canUserAccessAppointment(user, appointment)) {
    return res.status(403).json({ error: 'Access denied for this appointment record.' });
  }

  const normMobile = String(appointment.patientMobile || '').trim().toLowerCase();
  const patient =
    (appointment.patientId
      ? db.patients.find(p => p.patientId === appointment.patientId)
      : undefined) ||
    (normMobile
      ? db.patients.find(p => String(p.mobile || '').trim().toLowerCase() === normMobile)
      : undefined) ||
    null;

  res.json({ appointment, patient });
});

app.post('/api/appointments', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const requestedHospitalId = String(req.body.hospitalId || '').trim();
  if (isHospitalScopedRole(user.role) && requestedHospitalId && requestedHospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot book appointments for another hospital.' });
  }
  const cleanHospitalId = isHospitalScopedRole(user.role)
    ? String(user.hospitalId || '')
    : requestedHospitalId;
  const targetHospital = db.hospitals.find(h => h.id === cleanHospitalId);
  if (!targetHospital) {
    return res.status(400).json({ error: 'Please select a valid hospital.' });
  }

  const cleanComplaint = String(req.body.chiefComplaint || '').trim();
  if (!cleanComplaint) {
    return res.status(400).json({ error: 'Primary Complaint is required.' });
  }

  const hospitalTreatments = Array.isArray(targetHospital.treatments)
    ? targetHospital.treatments.filter(
        t => Boolean(t && String(t.name || '').trim()) && (!t.hospitalId || t.hospitalId === targetHospital.id)
      )
    : [];
  const treatmentNameCounts = new Map<string, number>();
  for (const t of hospitalTreatments) {
    const key = String(t.name || '').trim().toLowerCase();
    treatmentNameCounts.set(key, (treatmentNameCounts.get(key) || 0) + 1);
  }
  const validHospitalComplaints = new Set(
    hospitalTreatments.map((t) => {
      const cleanName = String(t.name || '').trim();
      const cleanDept = String(t.department || '').trim();
      const isDup = (treatmentNameCounts.get(cleanName.toLowerCase()) || 0) > 1;
      return isDup && cleanDept ? `${cleanName} (${cleanDept})` : cleanName;
    })
  );
  const isDemoComplaint = (DEMO_PRIMARY_COMPLAINTS as readonly string[]).some(
    (c) => c.toLowerCase() === cleanComplaint.toLowerCase()
  );
  if (!validHospitalComplaints.has(cleanComplaint) && !isDemoComplaint) {
    return res.status(400).json({
      error: 'Selected Primary Complaint must be a valid primary complaint or hospital treatment.',
    });
  }

  let patientId = req.body.patientId;
  const reqMobileNorm = String(req.body.patientMobile || '').trim().toLowerCase();
  let patient: any = db.patients.find(
    (p: any) =>
      (patientId && (p.id === patientId || p.patientId === patientId)) ||
      (reqMobileNorm && String(p.mobile || '').trim().toLowerCase() === reqMobileNorm)
  );
  
  if (!patient) {
    const rawAge = req.body.age;
    const parsedAge =
      rawAge !== undefined && rawAge !== null && String(rawAge).trim() !== ''
        ? Number(rawAge)
        : null;
    patient = {
      id: 'pat-' + Date.now(),
      patientId: 'PID-' + Math.floor(1000 + Math.random() * 9000),
      name: req.body.patientName,
      mobile: req.body.patientMobile,
      age: parsedAge !== null && !Number.isNaN(parsedAge) ? parsedAge : (null as unknown as number),
      gender: req.body.gender ? String(req.body.gender).trim() : '',
      address: req.body.address || '',
      email: req.body.email || '',
      bloodGroup: req.body.bloodGroup || '',
      medicalHistory: req.body.medicalHistory || '',
      hospitalId: cleanHospitalId,
      bookedBy: user.name,
      bookedByUserId: user.id,
      bookedByRole: getBookedByRoleLabelForUserRole(user.role),
      originalBookedBy: user.name,
      originalBookedByUserId: user.id,
      createdAt: new Date().toISOString()
    };
    db.patients.push(patient);
  }

  const parsedBudget = parseCurrencyField(req.body.surgeryBudget);
  const parsedFinal = parseCurrencyField(req.body.finalSurgeryAmount);
  if (!parsedBudget.valid) {
    return res.status(400).json({ error: 'Surgery Budget must be a valid non-negative number.' });
  }
  if (!parsedFinal.valid) {
    return res.status(400).json({ error: 'Final Surgery Amount must be a valid non-negative number.' });
  }
  const initialStatus = req.body.status || 'Scheduled';
  if (initialStatus === 'Surgery Completed' && (parsedFinal.value === undefined || parsedFinal.value === null)) {
    return res.status(400).json({ error: 'Final Surgery Amount is required after surgery completion.' });
  }

  const targetDate = req.body.appointmentDate || new Date().toISOString().split('T')[0];
  const targetTime = req.body.appointmentTime || '10:00 AM';

  // Respect doctor availability, multiple time slots, and long leave dates on server booking
  const matchedDoctor = db.doctors.find(
    (d) =>
      d.name === req.body.doctorName &&
      (!req.body.hospitalId || d.hospitalId === req.body.hospitalId)
  );
  if (matchedDoctor) {
    if (matchedDoctor.availabilityStatus === 'On Leave') {
      return res.status(400).json({
        error: `${matchedDoctor.name} is currently On Leave and unavailable for booking.`,
      });
    }
    const leaves = Array.isArray(matchedDoctor.longLeaves) ? matchedDoctor.longLeaves : [];
    const activeLeave = leaves.find(
      (l) => l.startDate && l.endDate && targetDate >= l.startDate && targetDate <= l.endDate
    );
    if (activeLeave) {
      return res.status(400).json({
        error: `${matchedDoctor.name} is on Long Leave (${activeLeave.startDate} to ${activeLeave.endDate})${
          activeLeave.reason ? `: ${activeLeave.reason}` : ''
        }.`,
      });
    }
    if (Array.isArray(matchedDoctor.availability)) {
      const weekday = getIsoWeekdayShort(targetDate);
      const daySlots = weekday
        ? matchedDoctor.availability.filter((s) => s.day === weekday)
        : [];
      if (weekday && daySlots.length === 0) {
        return res.status(400).json({
          error: `${matchedDoctor.name} has no available clinic timings on ${weekday}.`,
        });
      }
      const targetMins = parseTimeToMinutes(targetTime);
      if (weekday && targetMins !== null) {
        const fitsSlot = daySlots.some((s) => {
          const sStart = parseTimeToMinutes(s.startTime);
          const sEnd = parseTimeToMinutes(s.endTime);
          return sStart !== null && sEnd !== null && targetMins >= sStart && targetMins <= sEnd;
        });
        if (!fitsSlot) {
          return res.status(400).json({
            error: `${matchedDoctor.name} is unavailable at ${targetTime} on ${weekday}.`,
          });
        }
      }
    }
  }

  const normalizedMobile = String(patient.mobile || '').trim().toLowerCase();
  const duplicateApt = db.appointments.find(
    (a) =>
      a.hospitalId === req.body.hospitalId &&
      String(a.patientMobile || '').trim().toLowerCase() === normalizedMobile &&
      a.appointmentDate === targetDate &&
      a.appointmentTime === targetTime &&
      a.status !== 'Cancelled' &&
      a.status !== 'Not Arrived'
  );
  if (duplicateApt) {
    return res.status(409).json({
      error: 'This patient already has an active appointment at this date and time.'
    });
  }

  const nowIso = new Date().toISOString();
  const isAdminActor = user.role === 'admin';
  const explicitTeamMember = isAdminActor
    ? String(
        req.body.salespersonName ||
          req.body.salesPersonName ||
          req.body.acquireOpdMemberName ||
          req.body.originalBookedBy ||
          ''
      ).trim()
    : '';
  const bookingCreator = explicitTeamMember || user.name;
  const bookingCreatorRole =
    isAdminActor && (req.body.salespersonName || req.body.salesPersonName)
      ? 'Sales Team'
      : isAdminActor && req.body.acquireOpdMemberName
        ? 'Acquire OPD Team'
        : getBookedByRoleLabelForUserRole(user.role);

  const newApt = {
    id: 'apt-' + Date.now(),
    hospitalId: cleanHospitalId,
    patientId: patient.patientId,
    patientName: patient.name,
    patientMobile: patient.mobile,
    age: patient.age,
    gender: patient.gender,
    department: req.body.department || (matchedDoctor ? matchedDoctor.department : 'General Medicine'),
    doctorName: req.body.doctorName,
    appointmentDate: targetDate,
    appointmentTime: targetTime,
    bookingSource: req.body.bookingSource || 'Others',
    sourceDetails: req.body.sourceDetails || req.body.remarks || '',
    status: initialStatus,
    confirmationStatus: req.body.confirmationStatus || 'Pending Confirmation',
    confirmationTimestamp: req.body.confirmationTimestamp || '',
    confirmedBy: req.body.confirmedBy || '',
    confirmationNotes: req.body.confirmationNotes || '',
    notArrivedReason: '',
    notArrivedUpdatedBy: '',
    notArrivedAt: '',
    rescheduledFrom: null as {
      date: string;
      time: string;
      rescheduledAt: string;
      rescheduledBy: string;
      reason?: string;
    } | null,
    chiefComplaint: cleanComplaint,
    remarks: req.body.sourceDetails || req.body.remarks || '',
    followUpDate: req.body.followUpDate || '',
    surgeryDate: req.body.surgeryDate || '',
    surgeryName: req.body.surgeryName || '',
    surgeonName: req.body.surgeonName || '',
    surgeryBudget: parsedBudget.value ?? null,
    finalSurgeryAmount: parsedFinal.value ?? null,
    bookedBy: bookingCreator,
    bookedByUserId: user.id,
    bookedByRole: bookingCreatorRole,
    originalBookedBy: bookingCreator,
    originalBookedByUserId: user.id,
    bookingDate: req.body.bookingDate || nowIso.split('T')[0],
    ...(user.role === 'sales'
      ? { salespersonName: user.name }
      : req.body.salespersonName
        ? { salespersonName: String(req.body.salespersonName).trim() }
        : {}),
    ...(req.body.acquireOpdMemberName ? { acquireOpdMemberName: String(req.body.acquireOpdMemberName).trim() } : {}),
    statusHistory: [
      {
        status: initialStatus,
        confirmationStatus: req.body.confirmationStatus || 'Pending Confirmation',
        actionType: 'booking',
        timestamp: nowIso,
        updatedBy: bookingCreator,
        remarks: req.body.remarks || 'Appointment booked successfully.'
      }
    ],
    createdAt: nowIso
  };

  db.appointments.unshift(newApt);
  saveDb();
  res.json(newApt);
});

app.put('/api/appointments/:id/confirmation', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const aptIndex = db.appointments.findIndex(a => a.id === id);
  if (aptIndex === -1) return res.status(404).json({ error: 'Appointment not found' });

  const current = db.appointments[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied for this appointment.' });
  }
  const confirmationStatus = req.body.confirmationStatus;
  const validStatuses = ['Pending Confirmation', 'Confirmed', 'Not Confirmed', 'Rescheduled', 'RNR', 'Call'];
  if (!validStatuses.includes(confirmationStatus)) {
    return res.status(400).json({ error: 'Invalid confirmation status.' });
  }

  const notes = String(req.body.confirmationNotes || '').trim();
  if (confirmationStatus === 'Not Confirmed' && !notes) {
    return res.status(400).json({ error: 'Please record a note explaining why confirmation was unsuccessful.' });
  }

  const now = new Date().toISOString();
  const updatedBy = user.name || req.body.updatedBy || 'Hospital Staff';
  const statusHistory = current.statusHistory || [];
  statusHistory.push({
    status: current.status,
    confirmationStatus,
    actionType: 'confirmation',
    timestamp: now,
    updatedBy,
    remarks:
      confirmationStatus === 'Confirmed'
        ? notes || 'Patient confirmed attendance for today’s appointment.'
        : notes || `Confirmation status updated to ${confirmationStatus}.`
  });

  db.appointments[aptIndex] = {
    ...current,
    confirmationStatus,
    confirmationTimestamp: now,
    confirmedBy: updatedBy,
    confirmationNotes: notes || current.confirmationNotes || '',
    statusHistory
  };

  saveDb();
  res.json(db.appointments[aptIndex]);
});

app.put('/api/appointments/:id/reschedule', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const aptIndex = db.appointments.findIndex(a => a.id === id);
  if (aptIndex === -1) return res.status(404).json({ error: 'Appointment not found' });

  const current = db.appointments[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied for this appointment.' });
  }
  const nextDate = String(req.body.appointmentDate || '').trim();
  const nextTime = String(req.body.appointmentTime || '').trim();
  const reason = String(req.body.reason || '').trim();
  const updatedBy = user.name || req.body.updatedBy || 'Hospital Staff';

  if (!nextDate || !nextTime) {
    return res.status(400).json({ error: 'New appointment date and time slot are required.' });
  }
  if (nextDate === current.appointmentDate && nextTime === current.appointmentTime) {
    return res.status(400).json({ error: 'Select a different date or time slot to reschedule.' });
  }

  const normalizedMobile = String(current.patientMobile || '').trim().toLowerCase();
  const collision = db.appointments.find(
    (a) =>
      a.id !== current.id &&
      a.hospitalId === current.hospitalId &&
      String(a.patientMobile || '').trim().toLowerCase() === normalizedMobile &&
      a.appointmentDate === nextDate &&
      a.appointmentTime === nextTime &&
      a.status !== 'Cancelled' &&
      a.status !== 'Not Arrived'
  );
  if (collision) {
    return res.status(409).json({
      error: 'This patient already has another active appointment at the selected date and time.'
    });
  }

  const now = new Date().toISOString();
  const prevDate = current.appointmentDate;
  const prevTime = current.appointmentTime;
  const historyRemark = `Rescheduled from ${prevDate} ${prevTime} to ${nextDate} ${nextTime}${reason ? ` — ${reason}` : ''}`;

  const statusHistory = current.statusHistory || [];
  statusHistory.push({
    status: 'Scheduled',
    confirmationStatus: 'Rescheduled',
    actionType: 'reschedule',
    timestamp: now,
    updatedBy,
    remarks: historyRemark
  });

  const newOrigin = {
    date: prevDate,
    time: prevTime,
    rescheduledAt: now,
    rescheduledBy: updatedBy,
    reason: reason || undefined
  };
  const existingRescheduleHistory = Array.isArray((current as any).rescheduleHistory)
    ? [...(current as any).rescheduleHistory]
    : current.rescheduledFrom
      ? [current.rescheduledFrom]
      : [];

  const preservedCreator = resolveServerAppointmentBookedBy(
    current,
    db.appointments,
    db.hospitals
  );
  const currentAny = current as any;

  db.appointments[aptIndex] = {
    ...current,
    appointmentDate: nextDate,
    appointmentTime: nextTime,
    status: 'Scheduled',
    confirmationStatus: 'Rescheduled',
    confirmationTimestamp: now,
    confirmedBy: updatedBy,
    confirmationNotes: reason || `Rescheduled from ${prevDate} ${prevTime}`,
    rescheduledFrom: newOrigin,
    rescheduleHistory: [...existingRescheduleHistory, newOrigin],
    remarks: historyRemark,
    bookedBy: currentAny.bookedBy || preservedCreator,
    bookedByUserId: currentAny.bookedByUserId,
    bookedByRole: currentAny.bookedByRole,
    originalBookedBy: currentAny.originalBookedBy || preservedCreator,
    originalBookedByUserId: currentAny.originalBookedByUserId || currentAny.bookedByUserId,
    bookingDate: currentAny.bookingDate || resolveServerBookingDate(current),
    statusHistory
  } as any;

  saveDb();
  res.json(db.appointments[aptIndex]);
});

app.put('/api/appointments/:id/arrival', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const aptIndex = db.appointments.findIndex(a => a.id === id);
  if (aptIndex === -1) return res.status(404).json({ error: 'Appointment not found' });

  const current = db.appointments[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied for this appointment.' });
  }
  const nextStatus = req.body.status;
  if (nextStatus !== 'Arrived' && nextStatus !== 'Not Arrived') {
    return res.status(400).json({ error: 'Arrival status must be Arrived or Not Arrived.' });
  }

  const remarks = String(req.body.remarks || '').trim();
  if (nextStatus === 'Not Arrived' && !remarks) {
    return res.status(400).json({ error: 'Please provide a note explaining why the patient did not arrive.' });
  }

  const now = new Date().toISOString();
  const updatedBy = user.name || req.body.updatedBy || 'Hospital Staff';
  const finalRemarks =
    nextStatus === 'Arrived'
      ? remarks || 'Patient arrived at hospital reception and checked in.'
      : remarks;

  const statusHistory = current.statusHistory || [];
  statusHistory.push({
    status: nextStatus,
    confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
    actionType: 'arrival',
    timestamp: now,
    updatedBy,
    remarks: finalRemarks
  });

  const currentAny = current as any;
  const preservedCreator = resolveServerAppointmentBookedBy(
    current,
    db.appointments,
    db.hospitals
  );

  db.appointments[aptIndex] = {
    ...current,
    status: nextStatus,
    remarks: finalRemarks,
    bookedBy: currentAny.bookedBy || preservedCreator,
    bookedByUserId: currentAny.bookedByUserId,
    bookedByRole: currentAny.bookedByRole,
    originalBookedBy: currentAny.originalBookedBy || preservedCreator,
    originalBookedByUserId: currentAny.originalBookedByUserId || currentAny.bookedByUserId,
    bookingDate: currentAny.bookingDate || resolveServerBookingDate(current),
    ...(nextStatus === 'Arrived' ? { arrivalDate: now.split('T')[0], arrivedAt: now } : {}),
    ...(nextStatus === 'Not Arrived'
      ? {
          notArrivedReason: finalRemarks,
          notArrivedUpdatedBy: updatedBy,
          notArrivedAt: now
        }
      : {}),
    statusHistory
  } as any;

  saveDb();
  res.json(db.appointments[aptIndex]);
});

app.put('/api/appointments/:id/register-arrival', requireAuth, requireRoles(['admin', 'hospital_admin', 'front_desk']), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const aptIndex = db.appointments.findIndex(a => a.id === id);
  if (aptIndex === -1) return res.status(404).json({ error: 'Appointment not found' });

  const current = db.appointments[aptIndex] as any;
  if (isHospitalScopedRole(user.role) && current.hospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot register arrivals for another hospital.' });
  }
  if (current.registrationCompleted && current.status === 'Arrived') {
    return res.status(409).json({
      error: 'Patient registration has already been completed for this appointment.',
    });
  }

  const {
    age,
    gender,
    mobile,
    condition,
    occupation,
    assignedDoctor,
    howDidYouHearAboutUs,
    hasInsurance,
    insuranceCompany,
    sourceDetails,
    updatedBy,
  } = req.body || {};

  // Strict server-side field validation
  if (age === undefined || age === null || String(age).trim() === '') {
    return res.status(400).json({ error: 'Age is required.' });
  }
  const cleanAge = Number(age);
  if (Number.isNaN(cleanAge) || cleanAge < 0 || cleanAge > 125) {
    return res.status(400).json({ error: 'Enter a valid age (0–125).' });
  }

  const cleanGender = String(gender || '').trim();
  if (!['Male', 'Female', 'Other'].includes(cleanGender)) {
    return res.status(400).json({ error: 'Please select a valid gender.' });
  }

  const cleanMobile = String(mobile || '').trim();
  if (!cleanMobile || cleanMobile.replace(/\D/g, '').length < 7) {
    return res.status(400).json({ error: 'Enter a valid mobile number (at least 7 digits).' });
  }

  const cleanDoctor = String(assignedDoctor || '').trim();
  if (!cleanDoctor) {
    return res.status(400).json({ error: 'Assigned Doctor is required.' });
  }

  const cleanInsurance = hasInsurance === 'Yes' ? 'Yes' : 'No';
  const cleanInsuranceCompany = cleanInsurance === 'Yes' ? String(insuranceCompany || '').trim() : '';

  if (cleanInsurance === 'Yes' && !cleanInsuranceCompany) {
    return res.status(400).json({ error: 'Insurance Company Name is required when Insurance is Yes.' });
  }

  const now = new Date().toISOString();
  const staffName = user.name || String(updatedBy || 'Hospital Staff').trim();
  const cleanCondition =
    condition !== undefined ? String(condition).trim() : String(current.chiefComplaint || '').trim();
  const cleanOccupation = occupation !== undefined ? String(occupation).trim() : '';
  const cleanSource = String(howDidYouHearAboutUs || current.bookingSource || 'Others').trim();
  const cleanSourceDetails =
    sourceDetails !== undefined
      ? String(sourceDetails).trim()
      : String(current.sourceDetails || '').trim();

  // Sync department if assigned doctor was updated
  const matchedDoc = db.doctors.find(
    d => d.name === cleanDoctor && (!current.hospitalId || d.hospitalId === current.hospitalId)
  );
  const nextDepartment = matchedDoc ? matchedDoc.department : current.department;

  const cleanName = String(
    req.body?.name || req.body?.patientName || current.patientName || ''
  ).trim();
  const requestedCaseNumber = String(
    req.body?.caseNumber || req.body?.patientId || ''
  ).trim();

  // Prevent duplicate patient registrations: prioritize linked patientId, then normalized mobile
  let patientIndex = current.patientId
    ? db.patients.findIndex(p => p.patientId === current.patientId)
    : -1;
  if (patientIndex === -1) {
    const normMobile = cleanMobile.toLowerCase();
    patientIndex = db.patients.findIndex(
      p => String(p.mobile || '').trim().toLowerCase() === normMobile
    );
  }
  const existingPatForCheck = patientIndex !== -1 ? (db.patients[patientIndex] as any) : null;

  if (requestedCaseNumber) {
    const normMobile = cleanMobile.toLowerCase();
    const takenByOtherPat = db.patients.some(
      (p: any) =>
        (p.patientId === requestedCaseNumber || p.caseNumber === requestedCaseNumber) &&
        p.id !== existingPatForCheck?.id &&
        String(p.mobile || '').trim().toLowerCase() !== normMobile
    );
    const takenByOtherApt = db.appointments.some(
      (a: any) =>
        a.patientId === requestedCaseNumber &&
        a.id !== current.id &&
        String(a.patientMobile || '').trim().toLowerCase() !== normMobile
    );
    if (takenByOtherPat || takenByOtherApt) {
      return res.status(409).json({
        error: `Case Number / Patient ID "${requestedCaseNumber}" is already assigned to another patient.`,
      });
    }
  }

  let patientId =
    requestedCaseNumber ||
    existingPatForCheck?.patientId ||
    current.patientId ||
    ('PID-' + Math.floor(1000 + Math.random() * 9000));

  if (patientIndex !== -1) {
    const existingPat = db.patients[patientIndex] as any;
    const prevLinkedIds: string[] = Array.isArray(existingPat.registeredAppointmentIds)
      ? existingPat.registeredAppointmentIds
      : existingPat.appointmentId
        ? [existingPat.appointmentId]
        : [];
    const registeredAppointmentIds = Array.from(new Set([...prevLinkedIds, current.id]));

    db.patients[patientIndex] = {
      ...existingPat,
      patientId,
      caseNumber: patientId,
      name: cleanName || existingPat.name,
      age: cleanAge,
      gender: cleanGender,
      mobile: cleanMobile || existingPat.mobile,
      condition: cleanCondition,
      medicalHistory: existingPat.medicalHistory || cleanCondition,
      occupation: cleanOccupation,
      assignedDoctor: cleanDoctor,
      howDidYouHearAboutUs: cleanSource,
      hasInsurance: cleanInsurance,
      insuranceCompany: cleanInsuranceCompany,
      sourceDetails: cleanSourceDetails,
      registeredAt: now,
      registeredBy: staffName,
      registrationCompleted: true,
      hospitalId: current.hospitalId,
      appointmentId: current.id,
      registeredAppointmentIds,
    };
  } else {
    const newPatient: any = {
      id: 'pat-' + Date.now(),
      patientId,
      caseNumber: patientId,
      name: cleanName || current.patientName,
      mobile: cleanMobile,
      age: cleanAge,
      gender: cleanGender,
      address: '',
      email: '',
      bloodGroup: '',
      medicalHistory: cleanCondition,
      condition: cleanCondition,
      occupation: cleanOccupation,
      assignedDoctor: cleanDoctor,
      howDidYouHearAboutUs: cleanSource,
      hasInsurance: cleanInsurance,
      insuranceCompany: cleanInsuranceCompany,
      sourceDetails: cleanSourceDetails,
      registeredAt: now,
      registeredBy: staffName,
      registrationCompleted: true,
      hospitalId: current.hospitalId,
      appointmentId: current.id,
      registeredAppointmentIds: [current.id],
      createdAt: now,
    };
    db.patients.push(newPatient);
  }

  const finalRemarks = `Patient registered at reception and marked as Arrived.${
    cleanOccupation ? ` Occupation: ${cleanOccupation}.` : ''
  }${
    cleanInsurance === 'Yes' ? ` Insurance: ${cleanInsuranceCompany}.` : ' Insurance: No.'
  }`;

  const statusHistory = current.statusHistory || [];
  statusHistory.push({
    status: 'Arrived',
    confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
    actionType: 'registration_arrival',
    timestamp: now,
    updatedBy: staffName,
    remarks: finalRemarks,
  });

  const rawArrivalDate = String(req.body?.arrivalDate || '').trim();
  const cleanArrivalDate = /^\d{4}-\d{2}-\d{2}$/.test(rawArrivalDate)
    ? rawArrivalDate
    : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(
        new Date().getDate()
      ).padStart(2, '0')}`;

  const preservedCreator = resolveServerAppointmentBookedBy(
    current,
    db.appointments,
    db.hospitals,
    existingPatForCheck
  );

  db.appointments[aptIndex] = {
    ...current,
    patientId,
    patientName: cleanName || current.patientName,
    patientMobile: cleanMobile,
    age: cleanAge,
    gender: cleanGender,
    department: nextDepartment,
    chiefComplaint: cleanCondition,
    doctorName: cleanDoctor,
    bookingSource: cleanSource,
    sourceDetails: cleanSourceDetails,
    remarks: current.remarks || cleanSourceDetails,
    occupation: cleanOccupation,
    hasInsurance: cleanInsurance,
    insuranceCompany: cleanInsuranceCompany,
    status: 'Arrived',
    registrationCompleted: true,
    registeredAt: now,
    registeredBy: staffName,
    bookedBy: current.bookedBy || preservedCreator,
    bookedByUserId: current.bookedByUserId,
    bookedByRole: current.bookedByRole || 'Front Office',
    originalBookedBy: current.originalBookedBy || preservedCreator,
    originalBookedByUserId: current.originalBookedByUserId || current.bookedByUserId,
    bookingDate: current.bookingDate || resolveServerBookingDate(current, existingPatForCheck),
    arrivalDate: cleanArrivalDate,
    arrivedAt: now,
    statusHistory,
  };

  saveDb();
  res.json({
    appointment: db.appointments[aptIndex],
    patient: db.patients.find(p => p.patientId === patientId),
  });
});

// Edit patient & appointment details (with strict role/ownership enforcement and history preservation)
app.put('/api/appointments/:id/edit', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === id);
  if (aptIndex === -1) {
    return res.status(404).json({ error: 'Appointment not found.' });
  }

  const current = (db.appointments as any[])[aptIndex];
  if (!canUserEditAppointment(user, current)) {
    return res.status(403).json({ error: 'You do not have permission to edit this appointment record.' });
  }

  const cleanName = String(req.body?.patientName ?? req.body?.name ?? current.patientName ?? '').trim();
  const cleanMobile = String(req.body?.patientMobile ?? req.body?.mobile ?? current.patientMobile ?? '').trim();
  if (!cleanName) {
    return res.status(400).json({ error: 'Patient full name is required.' });
  }
  if (!cleanMobile || cleanMobile.replace(/\D/g, '').length < 7) {
    return res.status(400).json({ error: 'Enter a valid mobile number (at least 7 digits).' });
  }

  let parsedAge: number | null = current.age ?? null;
  if (req.body?.age !== undefined) {
    const rawAgeStr = String(req.body.age ?? '').trim();
    if (rawAgeStr === '') {
      parsedAge = null;
    } else {
      const n = Number(rawAgeStr);
      if (Number.isNaN(n) || n < 0 || n > 125) {
        return res.status(400).json({ error: 'Enter a valid age (0–125).' });
      }
      parsedAge = n;
    }
  }

  const cleanGender =
    req.body?.gender !== undefined ? String(req.body.gender || '').trim() : String(current.gender || '').trim();
  if (cleanGender && !['Male', 'Female', 'Other'].includes(cleanGender)) {
    return res.status(400).json({ error: 'Please select a valid gender.' });
  }

  const cleanEmail =
    req.body?.email !== undefined ? String(req.body.email || '').trim() : undefined;
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }

  const cleanAddress =
    req.body?.address !== undefined ? String(req.body.address || '').trim() : undefined;
  const cleanBloodGroup =
    req.body?.bloodGroup !== undefined ? String(req.body.bloodGroup || '').trim() : undefined;
  const cleanOccupation =
    req.body?.occupation !== undefined
      ? String(req.body.occupation || '').trim()
      : String(current.occupation || '').trim();
  const cleanMedicalHistory =
    req.body?.medicalHistory !== undefined ? String(req.body.medicalHistory || '').trim() : undefined;

  const hasInsRaw = req.body?.hasInsurance !== undefined ? req.body.hasInsurance : current.hasInsurance;
  const cleanHasInsurance: 'Yes' | 'No' =
    hasInsRaw === 'Yes' || hasInsRaw === true ? 'Yes' : 'No';
  const cleanInsuranceCompany =
    cleanHasInsurance === 'Yes'
      ? String(
          req.body?.insuranceCompany !== undefined
            ? req.body.insuranceCompany
            : current.insuranceCompany || ''
        ).trim()
      : '';
  if (cleanHasInsurance === 'Yes' && !cleanInsuranceCompany) {
    return res.status(400).json({ error: 'Insurance Company Name is required when Insurance is Yes.' });
  }

  const cleanComplaint = String(req.body?.chiefComplaint ?? req.body?.condition ?? current.chiefComplaint ?? '').trim();
  if (!cleanComplaint) {
    return res.status(400).json({ error: 'Primary Complaint is required.' });
  }

  const targetHospital = (db.hospitals as any[]).find((h) => h.id === current.hospitalId);
  const hospitalTreatments = Array.isArray(targetHospital?.treatments)
    ? targetHospital.treatments.filter(
        (t: any) => Boolean(t && String(t.name || '').trim()) && (!t.hospitalId || t.hospitalId === targetHospital.id)
      )
    : [];
  const treatmentNameCounts = new Map<string, number>();
  for (const t of hospitalTreatments) {
    const key = String(t.name || '').trim().toLowerCase();
    treatmentNameCounts.set(key, (treatmentNameCounts.get(key) || 0) + 1);
  }
  const validHospitalComplaints = new Set(
    hospitalTreatments.map((t: any) => {
      const n = String(t.name || '').trim();
      const d = String(t.department || '').trim();
      return (treatmentNameCounts.get(n.toLowerCase()) || 0) > 1 && d ? `${n} (${d})` : n;
    })
  );
  const isDemoComplaint = (DEMO_PRIMARY_COMPLAINTS as readonly string[]).some(
    (c) => c.toLowerCase() === cleanComplaint.toLowerCase()
  );
  const matchesExistingComplaint =
    cleanComplaint.toLowerCase() === String(current.chiefComplaint || '').trim().toLowerCase();
  if (!validHospitalComplaints.has(cleanComplaint) && !isDemoComplaint && !matchesExistingComplaint) {
    return res.status(400).json({
      error: 'Selected Primary Complaint must be a valid primary complaint or hospital treatment.',
    });
  }

  const cleanDoctor = String(req.body?.doctorName ?? req.body?.assignedDoctor ?? current.doctorName ?? '').trim();
  const cleanDate = String(req.body?.appointmentDate ?? current.appointmentDate ?? '').trim();
  const cleanTime = String(req.body?.appointmentTime ?? current.appointmentTime ?? '').trim();
  if (!cleanDoctor || !cleanDate || !cleanTime) {
    return res.status(400).json({ error: 'Doctor, appointment date, and time slot are required.' });
  }

  const cleanSource = String(
    req.body?.bookingSource ?? req.body?.howDidYouHearAboutUs ?? current.bookingSource ?? 'Others'
  ).trim();
  const cleanSourceDetails =
    req.body?.sourceDetails !== undefined
      ? String(req.body.sourceDetails || '').trim()
      : String(current.sourceDetails || '').trim();
  if ((cleanSource === 'Doctor Recommended' || cleanSource === 'Others') && !cleanSourceDetails) {
    return res.status(400).json({ error: 'Source name or details are required.' });
  }

  const cleanFollowUpDate =
    req.body?.followUpDate !== undefined
      ? String(req.body.followUpDate || '').trim()
      : String(current.followUpDate || '').trim();
  const cleanRemarks =
    req.body?.remarks !== undefined
      ? String(req.body.remarks || '').trim()
      : String(current.remarks || '').trim();

  const matchedDoctor = (db.doctors as any[]).find(
    (d) => d.name === cleanDoctor && (!current.hospitalId || d.hospitalId === current.hospitalId)
  );
  const scheduleChanged =
    cleanDate !== current.appointmentDate ||
    cleanTime !== current.appointmentTime ||
    cleanDoctor !== current.doctorName;

  if (scheduleChanged && matchedDoctor) {
    if (matchedDoctor.availabilityStatus === 'On Leave') {
      return res.status(400).json({
        error: `${matchedDoctor.name} is currently On Leave and unavailable for booking.`,
      });
    }
    const leaves = Array.isArray(matchedDoctor.longLeaves) ? matchedDoctor.longLeaves : [];
    const activeLeave = leaves.find(
      (l: any) => l.startDate && l.endDate && cleanDate >= l.startDate && cleanDate <= l.endDate
    );
    if (activeLeave) {
      return res.status(400).json({
        error: `${matchedDoctor.name} is on Long Leave (${activeLeave.startDate} to ${activeLeave.endDate})${
          activeLeave.reason ? `: ${activeLeave.reason}` : ''
        }.`,
      });
    }
    if (Array.isArray(matchedDoctor.availability)) {
      const weekday = getIsoWeekdayShort(cleanDate);
      const daySlots = weekday
        ? matchedDoctor.availability.filter((s: any) => s.day === weekday)
        : [];
      if (weekday && daySlots.length === 0) {
        return res.status(400).json({
          error: `${matchedDoctor.name} has no available clinic timings on ${weekday}.`,
        });
      }
      const targetMins = parseTimeToMinutes(cleanTime);
      if (weekday && targetMins !== null) {
        const fitsSlot = daySlots.some((s: any) => {
          const sStart = parseTimeToMinutes(s.startTime);
          const sEnd = parseTimeToMinutes(s.endTime);
          return sStart !== null && sEnd !== null && targetMins >= sStart && targetMins <= sEnd;
        });
        if (!fitsSlot) {
          return res.status(400).json({
            error: `${matchedDoctor.name} is unavailable at ${cleanTime} on ${weekday}.`,
          });
        }
      }
    }
  }

  const normalizedMobile = cleanMobile.toLowerCase();
  const duplicateApt = (db.appointments as any[]).find(
    (a) =>
      a.id !== current.id &&
      a.hospitalId === current.hospitalId &&
      String(a.patientMobile || '').trim().toLowerCase() === normalizedMobile &&
      a.appointmentDate === cleanDate &&
      a.appointmentTime === cleanTime &&
      a.status !== 'Cancelled' &&
      a.status !== 'Not Arrived'
  );
  if (duplicateApt) {
    return res.status(409).json({
      error: 'This patient already has another active appointment at this date and time.',
    });
  }

  const now = new Date().toISOString();
  const preservedCreator = resolveServerAppointmentBookedBy(
    current,
    db.appointments,
    db.hospitals
  );
  const nextDepartment = matchedDoctor?.department || String(req.body?.department || current.department || 'General Medicine').trim();

  const existingHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  existingHistory.push({
    status: current.status,
    confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
    actionType: 'edit',
    timestamp: now,
    updatedBy: user.name,
    remarks: `Record details updated by ${user.name}.`,
  });

  const oldMobileNorm = String(current.patientMobile || '').trim().toLowerCase();

  const updatedAppointment = {
    ...current,
    patientName: cleanName,
    patientMobile: cleanMobile,
    age: parsedAge,
    gender: cleanGender,
    department: nextDepartment,
    doctorName: cleanDoctor,
    appointmentDate: cleanDate,
    appointmentTime: cleanTime,
    bookingSource: cleanSource,
    sourceDetails: cleanSourceDetails,
    chiefComplaint: cleanComplaint,
    occupation: cleanOccupation,
    hasInsurance: cleanHasInsurance,
    insuranceCompany: cleanInsuranceCompany,
    followUpDate: cleanFollowUpDate,
    remarks: cleanRemarks,
    bookedBy: current.bookedBy || preservedCreator,
    bookedByUserId: current.bookedByUserId,
    bookedByRole: current.bookedByRole,
    originalBookedBy: current.originalBookedBy || preservedCreator,
    originalBookedByUserId: current.originalBookedByUserId || current.bookedByUserId,
    bookingDate: current.bookingDate || resolveServerBookingDate(current),
    statusHistory: existingHistory,
  };

  (db.appointments as any[])[aptIndex] = updatedAppointment;

  // Sync canonical patient record without creating duplicates
  let patIndex = (db.patients as any[]).findIndex(
    (p) =>
      (current.patientId && (p.patientId === current.patientId || p.caseNumber === current.patientId)) ||
      (oldMobileNorm && String(p.mobile || '').trim().toLowerCase() === oldMobileNorm)
  );
  let updatedPatient: any = null;
  if (patIndex !== -1) {
    const existingPat = (db.patients as any[])[patIndex];
    updatedPatient = {
      ...existingPat,
      name: cleanName,
      mobile: cleanMobile,
      age: parsedAge,
      gender: cleanGender || existingPat.gender || '',
      address: cleanAddress !== undefined ? cleanAddress : existingPat.address || '',
      email: cleanEmail !== undefined ? cleanEmail : existingPat.email || '',
      bloodGroup: cleanBloodGroup !== undefined ? cleanBloodGroup : existingPat.bloodGroup || '',
      medicalHistory:
        cleanMedicalHistory !== undefined ? cleanMedicalHistory : existingPat.medicalHistory || '',
      condition: cleanComplaint || existingPat.condition,
      occupation: cleanOccupation,
      assignedDoctor: cleanDoctor,
      howDidYouHearAboutUs: cleanSource,
      hasInsurance: cleanHasInsurance,
      insuranceCompany: cleanInsuranceCompany,
      sourceDetails: cleanSourceDetails,
    };
    (db.patients as any[])[patIndex] = updatedPatient;
  }

  // Keep shared patient name/mobile synchronized across sibling appointments sharing the exact patientId
  if (current.patientId) {
    for (let i = 0; i < (db.appointments as any[]).length; i++) {
      const sibling = (db.appointments as any[])[i];
      if (sibling.id !== current.id && sibling.patientId === current.patientId) {
        sibling.patientName = cleanName;
        sibling.patientMobile = cleanMobile;
        sibling.age = parsedAge;
        if (cleanGender) sibling.gender = cleanGender;
      }
    }
  }

  saveDb();
  res.json({ appointment: updatedAppointment, patient: updatedPatient });
});

app.put('/api/patients/:patientId/edit', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const cleanLookup = decodeURIComponent(String(req.params.patientId || '')).trim();
  const allPatients = db.patients as any[];
  const allApts = db.appointments as any[];

  const patIndex = allPatients.findIndex(
    (p) => p.patientId === cleanLookup || p.id === cleanLookup || p.caseNumber === cleanLookup
  );
  if (patIndex === -1) {
    return res.status(404).json({ error: 'Patient record not found.' });
  }

  const currentPat = allPatients[patIndex];
  const oldMobNorm = String(currentPat.mobile || '').trim().toLowerCase();
  const linkedApts = allApts.filter(
    (a) =>
      (currentPat.patientId && a.patientId === currentPat.patientId) ||
      (oldMobNorm && String(a.patientMobile || '').trim().toLowerCase() === oldMobNorm)
  );

  if (!canUserEditPatientRecord(user, currentPat, linkedApts)) {
    return res.status(403).json({ error: 'You do not have permission to edit this patient record.' });
  }

  const cleanName = String(req.body?.patientName ?? req.body?.name ?? currentPat.name ?? '').trim();
  const cleanMobile = String(req.body?.patientMobile ?? req.body?.mobile ?? currentPat.mobile ?? '').trim();
  if (!cleanName) {
    return res.status(400).json({ error: 'Patient full name is required.' });
  }
  if (!cleanMobile || cleanMobile.replace(/\D/g, '').length < 7) {
    return res.status(400).json({ error: 'Enter a valid mobile number (at least 7 digits).' });
  }

  const nextMobNorm = cleanMobile.toLowerCase();
  const mobileConflict = allPatients.some(
    (p) => p.id !== currentPat.id && String(p.mobile || '').trim().toLowerCase() === nextMobNorm
  );
  if (mobileConflict) {
    return res.status(409).json({ error: 'Another registered patient already uses this mobile number.' });
  }

  let parsedAge: number | null = currentPat.age ?? null;
  if (req.body?.age !== undefined) {
    const rawAgeStr = String(req.body.age ?? '').trim();
    if (rawAgeStr === '') {
      parsedAge = null;
    } else {
      const n = Number(rawAgeStr);
      if (Number.isNaN(n) || n < 0 || n > 125) {
        return res.status(400).json({ error: 'Enter a valid age (0–125).' });
      }
      parsedAge = n;
    }
  }

  const cleanGender =
    req.body?.gender !== undefined ? String(req.body.gender || '').trim() : String(currentPat.gender || '').trim();
  if (cleanGender && !['Male', 'Female', 'Other'].includes(cleanGender)) {
    return res.status(400).json({ error: 'Please select a valid gender.' });
  }

  const cleanEmail =
    req.body?.email !== undefined ? String(req.body.email || '').trim() : String(currentPat.email || '').trim();
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }

  const cleanAddress =
    req.body?.address !== undefined ? String(req.body.address || '').trim() : String(currentPat.address || '').trim();
  const cleanBloodGroup =
    req.body?.bloodGroup !== undefined ? String(req.body.bloodGroup || '').trim() : String(currentPat.bloodGroup || '').trim();
  const cleanOccupation =
    req.body?.occupation !== undefined ? String(req.body.occupation || '').trim() : String(currentPat.occupation || '').trim();
  const cleanMedicalHistory =
    req.body?.medicalHistory !== undefined
      ? String(req.body.medicalHistory || '').trim()
      : String(currentPat.medicalHistory || '').trim();

  const hasInsRaw = req.body?.hasInsurance !== undefined ? req.body.hasInsurance : currentPat.hasInsurance;
  const cleanHasInsurance: 'Yes' | 'No' =
    hasInsRaw === 'Yes' || hasInsRaw === true ? 'Yes' : 'No';
  const cleanInsuranceCompany =
    cleanHasInsurance === 'Yes'
      ? String(
          req.body?.insuranceCompany !== undefined
            ? req.body.insuranceCompany
            : currentPat.insuranceCompany || ''
        ).trim()
      : '';
  if (cleanHasInsurance === 'Yes' && !cleanInsuranceCompany) {
    return res.status(400).json({ error: 'Insurance Company Name is required when Insurance is Yes.' });
  }

  const cleanSource =
    req.body?.bookingSource !== undefined || req.body?.howDidYouHearAboutUs !== undefined
      ? String(req.body?.bookingSource ?? req.body?.howDidYouHearAboutUs ?? '').trim()
      : String(currentPat.howDidYouHearAboutUs || '').trim();
  const cleanSourceDetails =
    req.body?.sourceDetails !== undefined
      ? String(req.body.sourceDetails || '').trim()
      : String(currentPat.sourceDetails || '').trim();
  if ((cleanSource === 'Doctor Recommended' || cleanSource === 'Others') && !cleanSourceDetails) {
    return res.status(400).json({ error: 'Source name or details are required.' });
  }

  const cleanCondition =
    req.body?.chiefComplaint !== undefined || req.body?.condition !== undefined
      ? String(req.body?.chiefComplaint ?? req.body?.condition ?? '').trim()
      : String(currentPat.condition || '').trim();
  const cleanDoctor =
    req.body?.doctorName !== undefined || req.body?.assignedDoctor !== undefined
      ? String(req.body?.doctorName ?? req.body?.assignedDoctor ?? '').trim()
      : String(currentPat.assignedDoctor || '').trim();

  let updatedAppointment: any = null;
  const targetAppointmentId = String(req.body?.appointmentId || '').trim();
  if (targetAppointmentId) {
    const aptIdx = allApts.findIndex((a) => a.id === targetAppointmentId);
    if (aptIdx === -1) {
      return res.status(404).json({ error: 'Linked appointment not found.' });
    }
    const targetApt = allApts[aptIdx];
    if (!canUserEditAppointment(user, targetApt)) {
      return res.status(403).json({ error: 'You do not have permission to edit the linked appointment.' });
    }
    const nextAptDate = String(req.body?.appointmentDate ?? targetApt.appointmentDate ?? '').trim();
    const nextAptTime = String(req.body?.appointmentTime ?? targetApt.appointmentTime ?? '').trim();
    const nextAptDoctor = cleanDoctor || String(targetApt.doctorName || '').trim();
    const nextAptComplaint = cleanCondition || String(targetApt.chiefComplaint || '').trim();

    if (!nextAptComplaint || !nextAptDoctor || !nextAptDate || !nextAptTime) {
      return res.status(400).json({ error: 'Primary complaint, doctor, appointment date, and time are required.' });
    }

    const targetHospital = (db.hospitals as any[]).find((h) => h.id === targetApt.hospitalId);
    const hospitalTreatments = Array.isArray(targetHospital?.treatments)
      ? targetHospital.treatments.filter(
          (t: any) => Boolean(t && String(t.name || '').trim()) && (!t.hospitalId || t.hospitalId === targetHospital.id)
        )
      : [];
    const tCounts = new Map<string, number>();
    for (const t of hospitalTreatments) {
      const key = String(t.name || '').trim().toLowerCase();
      tCounts.set(key, (tCounts.get(key) || 0) + 1);
    }
    const validHospitalComplaints = new Set(
      hospitalTreatments.map((t: any) => {
        const n = String(t.name || '').trim();
        const d = String(t.department || '').trim();
        return (tCounts.get(n.toLowerCase()) || 0) > 1 && d ? `${n} (${d})` : n;
      })
    );
    const isDemoComplaint = (DEMO_PRIMARY_COMPLAINTS as readonly string[]).some(
      (c) => c.toLowerCase() === nextAptComplaint.toLowerCase()
    );
    const matchesExisting =
      nextAptComplaint.toLowerCase() === String(targetApt.chiefComplaint || '').trim().toLowerCase();
    if (!validHospitalComplaints.has(nextAptComplaint) && !isDemoComplaint && !matchesExisting) {
      return res.status(400).json({
        error: 'Selected Primary Complaint must be a valid primary complaint or hospital treatment.',
      });
    }

    const duplicateApt = allApts.find(
      (a) =>
        a.id !== targetApt.id &&
        a.hospitalId === targetApt.hospitalId &&
        String(a.patientMobile || '').trim().toLowerCase() === nextMobNorm &&
        a.appointmentDate === nextAptDate &&
        a.appointmentTime === nextAptTime &&
        a.status !== 'Cancelled' &&
        a.status !== 'Not Arrived'
    );
    if (duplicateApt) {
      return res.status(409).json({
        error: 'This patient already has another active appointment at this date and time.',
      });
    }

    const matchedDoc = (db.doctors as any[]).find(
      (d) => d.name === nextAptDoctor && (!targetApt.hospitalId || d.hospitalId === targetApt.hospitalId)
    );
    const scheduleChanged =
      nextAptDate !== targetApt.appointmentDate ||
      nextAptTime !== targetApt.appointmentTime ||
      nextAptDoctor !== targetApt.doctorName;
    if (scheduleChanged && matchedDoc) {
      if (matchedDoc.availabilityStatus === 'On Leave') {
        return res.status(400).json({ error: `${matchedDoc.name} is currently On Leave and unavailable.` });
      }
      const leaves = Array.isArray(matchedDoc.longLeaves) ? matchedDoc.longLeaves : [];
      const activeLeave = leaves.find(
        (l: any) => l.startDate && l.endDate && nextAptDate >= l.startDate && nextAptDate <= l.endDate
      );
      if (activeLeave) {
        return res.status(400).json({
          error: `${matchedDoc.name} is on Long Leave (${activeLeave.startDate} to ${activeLeave.endDate}).`,
        });
      }
      if (Array.isArray(matchedDoc.availability)) {
        const weekday = getIsoWeekdayShort(nextAptDate);
        const daySlots = weekday
          ? matchedDoc.availability.filter((s: any) => s.day === weekday)
          : [];
        if (weekday && daySlots.length === 0) {
          return res.status(400).json({
            error: `${matchedDoc.name} has no available clinic timings on ${weekday}.`,
          });
        }
        const targetMins = parseTimeToMinutes(nextAptTime);
        if (weekday && targetMins !== null) {
          const fitsSlot = daySlots.some((s: any) => {
            const sStart = parseTimeToMinutes(s.startTime);
            const sEnd = parseTimeToMinutes(s.endTime);
            return sStart !== null && sEnd !== null && targetMins >= sStart && targetMins <= sEnd;
          });
          if (!fitsSlot) {
            return res.status(400).json({
              error: `${matchedDoc.name} is unavailable at ${nextAptTime} on ${weekday}.`,
            });
          }
        }
      }
    }

    const now = new Date().toISOString();
    const preservedCreator = resolveServerAppointmentBookedBy(targetApt, allApts, db.hospitals, currentPat);
    const nextHistory = Array.isArray(targetApt.statusHistory) ? [...targetApt.statusHistory] : [];
    nextHistory.push({
      status: targetApt.status,
      confirmationStatus: targetApt.confirmationStatus || 'Pending Confirmation',
      actionType: 'edit',
      timestamp: now,
      updatedBy: user.name,
      remarks: `Patient and appointment details updated by ${user.name}.`,
    });

    updatedAppointment = {
      ...targetApt,
      patientName: cleanName,
      patientMobile: cleanMobile,
      age: parsedAge,
      gender: cleanGender,
      department: matchedDoc?.department || String(req.body?.department || targetApt.department || 'General Medicine').trim(),
      doctorName: nextAptDoctor,
      appointmentDate: nextAptDate,
      appointmentTime: nextAptTime,
      chiefComplaint: nextAptComplaint,
      bookingSource: cleanSource || targetApt.bookingSource,
      sourceDetails: cleanSourceDetails,
      occupation: cleanOccupation,
      hasInsurance: cleanHasInsurance,
      insuranceCompany: cleanInsuranceCompany,
      followUpDate:
        req.body?.followUpDate !== undefined
          ? String(req.body.followUpDate || '').trim()
          : targetApt.followUpDate || '',
      remarks:
        req.body?.remarks !== undefined
          ? String(req.body.remarks || '').trim()
          : targetApt.remarks || '',
      bookedBy: targetApt.bookedBy || preservedCreator,
      bookedByUserId: targetApt.bookedByUserId,
      bookedByRole: targetApt.bookedByRole,
      originalBookedBy: targetApt.originalBookedBy || preservedCreator,
      originalBookedByUserId: targetApt.originalBookedByUserId || targetApt.bookedByUserId,
      bookingDate: targetApt.bookingDate || resolveServerBookingDate(targetApt, currentPat),
      statusHistory: nextHistory,
    };
    allApts[aptIdx] = updatedAppointment;
  }

  const updatedPatient = {
    ...currentPat,
    name: cleanName,
    mobile: cleanMobile,
    age: parsedAge,
    gender: cleanGender,
    address: cleanAddress,
    email: cleanEmail,
    bloodGroup: cleanBloodGroup,
    occupation: cleanOccupation,
    medicalHistory: cleanMedicalHistory,
    condition: cleanCondition || currentPat.condition,
    assignedDoctor: cleanDoctor || currentPat.assignedDoctor,
    howDidYouHearAboutUs: cleanSource || currentPat.howDidYouHearAboutUs,
    hasInsurance: cleanHasInsurance,
    insuranceCompany: cleanInsuranceCompany,
    sourceDetails: cleanSourceDetails,
  };
  allPatients[patIndex] = updatedPatient;

  // Keep shared patient demographics synced across linked appointments without altering creator or statusHistory
  for (let i = 0; i < allApts.length; i++) {
    const a = allApts[i];
    if (a.id === targetAppointmentId) continue;
    const isLinked =
      (currentPat.patientId && a.patientId === currentPat.patientId) ||
      (oldMobNorm && String(a.patientMobile || '').trim().toLowerCase() === oldMobNorm);
    if (isLinked) {
      a.patientName = cleanName;
      a.patientMobile = cleanMobile;
      a.age = parsedAge;
      if (cleanGender) a.gender = cleanGender;
    }
  }

  saveDb();
  res.json({ patient: updatedPatient, appointment: updatedAppointment });
});

app.put('/api/appointments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const aptIndex = db.appointments.findIndex(a => a.id === id);
  if (aptIndex === -1) return res.status(404).json({ error: 'Appointment not found' });

  const current = db.appointments[aptIndex] as any;
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied for updating this appointment.' });
  }
  const newStatus = req.body.status || current.status;
  if (user.role === 'sales' && newStatus === 'Arrived' && current.status !== 'Arrived') {
    return res.status(403).json({
      error: 'Sales accounts cannot mark appointments as Arrived. Hospital Front Desk registration is required.',
    });
  }
  const rawRemarks = req.body.remarks !== undefined ? String(req.body.remarks) : String(current.remarks || '');
  const updatedBy = user.name || String(req.body.updatedBy || 'Hospital Staff').trim();

  if (newStatus === 'Not Arrived' && !rawRemarks.trim()) {
    return res.status(400).json({ error: 'Please provide a note explaining why the patient did not arrive.' });
  }

  const rawPackageInput =
    req.body.packageAmount !== undefined ? req.body.packageAmount : req.body.surgeryBudget;
  const parsedPackage = parseCurrencyField(rawPackageInput);
  const parsedFinal = parseCurrencyField(req.body.finalSurgeryAmount);
  if (!parsedPackage.valid) {
    return res.status(400).json({ error: 'Package Amount must be a valid non-negative number.' });
  }
  if (!parsedFinal.valid) {
    return res.status(400).json({ error: 'Final Surgery Amount must be a valid non-negative number.' });
  }

  const nextPackageAmount =
    parsedPackage.value !== undefined
      ? parsedPackage.value
      : (current.packageAmount ?? current.surgeryBudget ?? null);
  const nextFinalSurgeryAmount =
    parsedFinal.value !== undefined ? parsedFinal.value : (current.finalSurgeryAmount ?? null);

  if (newStatus === 'Package Proposal') {
    if (nextPackageAmount === null || nextPackageAmount === undefined) {
      return res.status(400).json({ error: 'Package Amount is required for Package Proposal.' });
    }
    const cleanPkgRemarks = String(req.body.packageRemarks ?? rawRemarks).trim();
    if (!cleanPkgRemarks) {
      return res.status(400).json({ error: 'Remarks are required for Package Proposal.' });
    }
  }

  const cleanCancellationReason =
    req.body.cancellationReason !== undefined
      ? String(req.body.cancellationReason).trim()
      : String(current.cancellationReason || '').trim();

  if (newStatus === 'Surgery Cancelled' && !cleanCancellationReason) {
    return res.status(400).json({ error: 'Please select a mandatory Cancellation Reason.' });
  }

  if (newStatus === 'Surgery Completed' && nextFinalSurgeryAmount === null) {
    return res.status(400).json({ error: 'Final Surgery Amount is required after surgery completion.' });
  }

  const now = new Date().toISOString();
  const effectiveRemarks =
    newStatus === 'Surgery Cancelled'
      ? rawRemarks.trim() || `Surgery cancelled: ${cleanCancellationReason}`
      : rawRemarks;
  const effectivePackageRemarks =
    newStatus === 'Package Proposal'
      ? String(req.body.packageRemarks ?? rawRemarks).trim()
      : current.packageRemarks || '';

  // Automatically mark lead as Closed when Surgery Completed
  const nextLeadStatus =
    newStatus === 'Surgery Completed'
      ? 'Closed'
      : current.leadStatus === 'Closed'
        ? 'Closed'
        : 'Open';

  const statusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  if (newStatus !== current.status || effectiveRemarks !== current.remarks || req.body.forceHistory) {
    const historyNote =
      newStatus === 'Surgery Completed'
        ? `${effectiveRemarks.trim()} (Lead automatically marked Closed)`.trim()
        : newStatus === 'Package Proposal'
          ? `Package Proposal ($${nextPackageAmount}): ${effectivePackageRemarks}`
          : newStatus === 'Surgery Cancelled'
            ? `Surgery Cancelled (${cleanCancellationReason})${rawRemarks.trim() ? ` — ${rawRemarks.trim()}` : ''}`
            : effectiveRemarks;

    statusHistory.push({
      status: newStatus,
      confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
      leadStatus: nextLeadStatus,
      ...(newStatus === 'Package Proposal' ? { packageAmount: nextPackageAmount } : {}),
      ...(newStatus === 'Surgery Cancelled' ? { cancellationReason: cleanCancellationReason } : {}),
      timestamp: now,
      updatedBy,
      remarks: historyNote,
    });
  }

  const preservedOriginalCreator =
    current.originalBookedBy ||
    resolveServerAppointmentBookedBy(current, db.appointments, db.hospitals);

  db.appointments[aptIndex] = {
    ...current,
    ...req.body,
    id: current.id,
    hospitalId: current.hospitalId,
    bookedByUserId: current.bookedByUserId,
    status: newStatus,
    remarks: effectiveRemarks,
    confirmationStatus: req.body.confirmationStatus || current.confirmationStatus || 'Pending Confirmation',
    leadStatus: nextLeadStatus,
    bookedBy: current.bookedBy || preservedOriginalCreator,
    bookedByRole: current.bookedByRole || req.body.bookedByRole,
    originalBookedBy: preservedOriginalCreator,
    originalBookedByUserId: current.originalBookedByUserId || current.bookedByUserId,
    bookingDate: current.bookingDate || resolveServerBookingDate(current),
    ...(newStatus === 'Arrived' && !current.arrivedAt
      ? { arrivalDate: now.split('T')[0], arrivedAt: now }
      : {}),
    ...(newStatus === 'Surgery Completed'
      ? {
          leadClosedAt: now,
          leadClosedBy: updatedBy,
        }
      : {}),
    ...(newStatus === 'Package Proposal'
      ? {
          packageAmount: nextPackageAmount,
          packageRemarks: effectivePackageRemarks,
          packageUpdatedAt: now,
        }
      : {
          packageAmount: current.packageAmount ?? current.surgeryBudget ?? null,
          packageRemarks: current.packageRemarks || '',
        }),
    ...(newStatus === 'Surgery Cancelled'
      ? {
          cancellationReason: cleanCancellationReason,
          surgeryCancelledAt: now,
          surgeryCancelledBy: updatedBy,
        }
      : {}),
    ...(newStatus === 'Not Arrived'
      ? {
          notArrivedReason: effectiveRemarks.trim(),
          notArrivedUpdatedBy: updatedBy,
          notArrivedAt: now,
        }
      : {}),
    surgeryBudget: nextPackageAmount,
    finalSurgeryAmount: nextFinalSurgeryAmount,
    statusHistory,
  };

  // Sync status-based fields to the linked patient record without duplicating patient profiles
  const patIndex = db.patients.findIndex(
    p =>
      (current.patientId && p.patientId === current.patientId) ||
      (current.patientMobile &&
        String(p.mobile || '').trim().toLowerCase() ===
          String(current.patientMobile || '').trim().toLowerCase())
  );
  if (patIndex !== -1) {
    const existingPat = db.patients[patIndex] as any;
    const patientPatch: Record<string, unknown> = {};
    if (newStatus === 'Surgery Completed') {
      patientPatch.leadStatus = 'Closed';
      patientPatch.leadClosedAt = now;
      patientPatch.leadClosedBy = updatedBy;
    }
    if (newStatus === 'Package Proposal') {
      patientPatch.packageAmount = nextPackageAmount;
      patientPatch.packageRemarks = effectivePackageRemarks;
      patientPatch.packageUpdatedAt = now;
    }
    if (newStatus === 'Surgery Cancelled') {
      patientPatch.cancellationReason = cleanCancellationReason;
      patientPatch.surgeryCancelledAt = now;
      patientPatch.surgeryCancelledBy = updatedBy;
    }
    if (Object.keys(patientPatch).length > 0) {
      db.patients[patIndex] = {
        ...existingPat,
        ...patientPatch,
      };
    }
  }

  saveDb();
  res.json(db.appointments[aptIndex]);
});

// Schedule a Revisit appointment linked to an existing patient without creating duplicate patient records
app.post('/api/patients/:patientId/revisit', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { patientId } = req.params;
  const patIndex = db.patients.findIndex(
    p => p.patientId === patientId || p.id === patientId
  );
  if (patIndex === -1) {
    return res.status(404).json({ error: 'Existing patient record not found.' });
  }

  const patient = db.patients[patIndex] as any;
  if (!canUserAccessPatientRecord(user, patient)) {
    return res.status(403).json({ error: 'Access denied for scheduling revisit for this patient.' });
  }

  const requestedHospId = String(req.body.hospitalId || patient.hospitalId || '').trim();
  if (isHospitalScopedRole(user.role) && requestedHospId && requestedHospId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot schedule revisits for another hospital.' });
  }
  const cleanHospitalId = isHospitalScopedRole(user.role) ? String(user.hospitalId || '') : requestedHospId;
  const targetHospital = db.hospitals.find(h => h.id === cleanHospitalId);
  if (!targetHospital) {
    return res.status(400).json({ error: 'Please select a valid hospital.' });
  }

  const cleanComplaint = String(req.body.chiefComplaint || '').trim();
  if (!cleanComplaint) {
    return res.status(400).json({ error: 'Primary Complaint / Treatment is required.' });
  }

  const hospitalTreatments = Array.isArray(targetHospital.treatments)
    ? targetHospital.treatments.filter(
        t =>
          Boolean(t && String(t.name || '').trim()) &&
          (!t.hospitalId || t.hospitalId === targetHospital.id)
      )
    : [];
  const treatmentNameCounts = new Map<string, number>();
  for (const t of hospitalTreatments) {
    const key = String(t.name || '').trim().toLowerCase();
    treatmentNameCounts.set(key, (treatmentNameCounts.get(key) || 0) + 1);
  }
  const validComplaints = new Set(
    hospitalTreatments.map((t) => {
      const cleanName = String(t.name || '').trim();
      const cleanDept = String(t.department || '').trim();
      const isDup = (treatmentNameCounts.get(cleanName.toLowerCase()) || 0) > 1;
      return isDup && cleanDept ? `${cleanName} (${cleanDept})` : cleanName;
    })
  );
  const isDemoComplaint = (DEMO_PRIMARY_COMPLAINTS as readonly string[]).some(
    (c) => c.toLowerCase() === cleanComplaint.toLowerCase()
  );
  if (!validComplaints.has(cleanComplaint) && !isDemoComplaint) {
    return res.status(400).json({
      error: 'Selected Primary Complaint must be a valid primary complaint or hospital treatment.',
    });
  }

  const cleanDoctor = String(req.body.doctorName || '').trim();
  if (!cleanDoctor) {
    return res.status(400).json({ error: 'Please select a doctor for the revisit.' });
  }

  const targetDate = String(req.body.appointmentDate || '').trim();
  const targetTime = String(req.body.appointmentTime || '').trim();
  if (!targetDate) {
    return res.status(400).json({ error: 'Revisit date is required.' });
  }
  if (!targetTime) {
    return res.status(400).json({ error: 'Revisit time slot is required.' });
  }

  const matchedDoctor = db.doctors.find(
    d => d.name === cleanDoctor && (!cleanHospitalId || d.hospitalId === cleanHospitalId)
  );
  if (matchedDoctor) {
    if (matchedDoctor.availabilityStatus === 'On Leave') {
      return res.status(400).json({
        error: `${matchedDoctor.name} is currently On Leave and unavailable for booking.`,
      });
    }
    const leaves = Array.isArray(matchedDoctor.longLeaves) ? matchedDoctor.longLeaves : [];
    const activeLeave = leaves.find(
      l => l.startDate && l.endDate && targetDate >= l.startDate && targetDate <= l.endDate
    );
    if (activeLeave) {
      return res.status(400).json({
        error: `${matchedDoctor.name} is on Long Leave (${activeLeave.startDate} to ${activeLeave.endDate})${
          activeLeave.reason ? `: ${activeLeave.reason}` : ''
        }.`,
      });
    }
    if (Array.isArray(matchedDoctor.availability)) {
      const weekday = getIsoWeekdayShort(targetDate);
      const daySlots = weekday
        ? matchedDoctor.availability.filter(s => s.day === weekday)
        : [];
      if (weekday && daySlots.length === 0) {
        return res.status(400).json({
          error: `${matchedDoctor.name} has no available clinic timings on ${weekday}.`,
        });
      }
      const targetMins = parseTimeToMinutes(targetTime);
      if (weekday && targetMins !== null) {
        const fitsSlot = daySlots.some((s) => {
          const sStart = parseTimeToMinutes(s.startTime);
          const sEnd = parseTimeToMinutes(s.endTime);
          return sStart !== null && sEnd !== null && targetMins >= sStart && targetMins <= sEnd;
        });
        if (!fitsSlot) {
          return res.status(400).json({
            error: `${matchedDoctor.name} is unavailable at ${targetTime} on ${weekday}.`,
          });
        }
      }
    }
  }

  const normalizedMobile = String(patient.mobile || '').trim().toLowerCase();
  const duplicateApt = db.appointments.find(
    a =>
      a.hospitalId === cleanHospitalId &&
      String(a.patientMobile || '').trim().toLowerCase() === normalizedMobile &&
      a.appointmentDate === targetDate &&
      a.appointmentTime === targetTime &&
      a.status !== 'Cancelled' &&
      a.status !== 'Not Arrived'
  );
  if (duplicateApt) {
    return res.status(409).json({
      error: 'This patient already has an active appointment at this date and time.',
    });
  }

  // Optional revisit registration completion fields (only validate/update when provided)
  let nextAge: number | null = patient.age ?? null;
  if (req.body?.age !== undefined && String(req.body.age).trim() !== '') {
    const parsedAge = Number(req.body.age);
    if (Number.isNaN(parsedAge) || parsedAge < 0 || parsedAge > 125) {
      return res.status(400).json({ error: 'Enter a valid age (0–125).' });
    }
    nextAge = parsedAge;
  }
  const nextGender =
    req.body?.gender !== undefined && String(req.body.gender).trim() !== ''
      ? String(req.body.gender).trim()
      : String(patient.gender || '').trim();
  if (nextGender && !['Male', 'Female', 'Other'].includes(nextGender)) {
    return res.status(400).json({ error: 'Please select a valid gender.' });
  }
  const nextOccupation =
    req.body?.occupation !== undefined
      ? String(req.body.occupation || '').trim()
      : String(patient.occupation || '').trim();
  const rawHasIns = req.body?.hasInsurance !== undefined ? req.body.hasInsurance : patient.hasInsurance;
  const nextHasInsurance: 'Yes' | 'No' | '' =
    rawHasIns === 'Yes' || rawHasIns === true
      ? 'Yes'
      : rawHasIns === 'No' || rawHasIns === false
        ? 'No'
        : '';
  const nextInsuranceCompany =
    nextHasInsurance === 'Yes'
      ? String(
          req.body?.insuranceCompany !== undefined
            ? req.body.insuranceCompany
            : patient.insuranceCompany || ''
        ).trim()
      : '';
  if (nextHasInsurance === 'Yes' && !nextInsuranceCompany) {
    return res.status(400).json({ error: 'Insurance Company Name is required when Insurance is Yes.' });
  }

  const now = new Date().toISOString();
  const staffName = user.name || String(req.body.updatedBy || 'Hospital Staff').trim();
  const revisitNotes = String(req.body.remarks || '').trim();
  const previousAppointmentId = String(req.body.previousAppointmentId || '').trim();

  const patientPastApts = (db.appointments as any[])
    .filter(
      (a) =>
        (patient.patientId && a.patientId === patient.patientId) ||
        (normalizedMobile && String(a.patientMobile || '').trim().toLowerCase() === normalizedMobile)
    )
    .sort((a, b) =>
      String(a.createdAt || a.appointmentDate || '').localeCompare(
        String(b.createdAt || b.appointmentDate || '')
      )
    );
  const priorOriginApt =
    (previousAppointmentId
      ? (db.appointments as any[]).find((a) => a.id === previousAppointmentId)
      : undefined) || patientPastApts[0];
  const preservedOriginalCreator = priorOriginApt
    ? resolveServerAppointmentBookedBy(priorOriginApt, db.appointments, db.hospitals, patient)
    : String(req.body.originalBookedBy || req.body.bookedBy || staffName).trim();
  const preservedOriginalCreatorId =
    priorOriginApt?.originalBookedByUserId || priorOriginApt?.bookedByUserId || user.id;
  const preservedCreatorRole =
    priorOriginApt?.bookedByRole ||
    String(req.body.bookedByRole || getBookedByRoleLabelForUserRole(user.role)).trim();

  const isSalesActor = user.role === 'sales';
  const revisitBookedBy = isSalesActor ? user.name : preservedOriginalCreator;
  const revisitBookedByUserId = isSalesActor
    ? user.id
    : priorOriginApt?.bookedByUserId || user.id;
  const revisitBookedByRole = isSalesActor ? 'Sales Team' : preservedCreatorRole;

  const newRevisitApt: any = {
    id: 'apt-' + Date.now(),
    hospitalId: cleanHospitalId,
    patientId: patient.patientId,
    patientName: patient.name,
    patientMobile: patient.mobile,
    age: nextAge,
    gender: nextGender,
    department: req.body.department || (matchedDoctor ? matchedDoctor.department : 'General Medicine'),
    doctorName: cleanDoctor,
    appointmentDate: targetDate,
    appointmentTime: targetTime,
    bookingSource: 'Self / Old Patient / Relative',
    sourceDetails: 'Old Patient Revisit',
    status: 'Scheduled',
    leadStatus: 'Open',
    isRevisit: true,
    previousAppointmentId: previousAppointmentId || priorOriginApt?.id || undefined,
    confirmationStatus: 'Confirmed',
    confirmationTimestamp: now,
    confirmedBy: staffName,
    confirmationNotes: revisitNotes || 'Scheduled as returning patient revisit.',
    notArrivedReason: '',
    notArrivedUpdatedBy: '',
    notArrivedAt: '',
    rescheduledFrom: null,
    chiefComplaint: cleanComplaint,
    remarks: revisitNotes || 'Old patient revisit appointment scheduled.',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    surgeryBudget: null,
    packageAmount: null,
    packageRemarks: '',
    finalSurgeryAmount: null,
    occupation: nextOccupation,
    hasInsurance: nextHasInsurance || patient.hasInsurance,
    insuranceCompany: nextInsuranceCompany,
    bookedBy: revisitBookedBy,
    bookedByUserId: revisitBookedByUserId,
    bookedByRole: revisitBookedByRole,
    originalBookedBy: preservedOriginalCreator,
    originalBookedByUserId: preservedOriginalCreatorId,
    ...(isSalesActor ? { salespersonName: user.name } : {}),
    bookingDate: now.split('T')[0],
    statusHistory: [
      {
        status: 'Scheduled',
        confirmationStatus: 'Confirmed',
        leadStatus: 'Open',
        actionType: 'revisit',
        timestamp: now,
        updatedBy: staffName,
        remarks: revisitNotes || 'Old patient revisit scheduled and linked to existing patient record.',
      },
    ],
    createdAt: now,
  };

  db.appointments.unshift(newRevisitApt);

  // Preserve all existing patient data & history while linking the new revisit appointment
  const prevLinkedIds: string[] = Array.isArray(patient.registeredAppointmentIds)
    ? patient.registeredAppointmentIds
    : patient.appointmentId
      ? [patient.appointmentId]
      : [];
  db.patients[patIndex] = {
    ...patient,
    age: nextAge,
    gender: nextGender,
    occupation: nextOccupation,
    ...(nextHasInsurance
      ? {
          hasInsurance: nextHasInsurance,
          insuranceCompany: nextInsuranceCompany,
        }
      : {}),
    leadStatus: 'Open',
    assignedDoctor: cleanDoctor,
    condition: cleanComplaint || patient.condition,
    registeredAppointmentIds: Array.from(new Set([...prevLinkedIds, newRevisitApt.id])),
  };

  saveDb();
  res.json({
    appointment: newRevisitApt,
    patient: db.patients[patIndex],
  });
});

// Arrived Patients (Admin & Sales across all hospitals; Front Desk & Hospital Admin scoped to own hospital)
app.get('/api/admin/arrived-patients', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role === 'sales') {
    return res.status(403).json({
      error: 'Sales accounts manage all leads and arrived patients in the Sales Appointments section.',
    });
  }
  const { search, hospitalId, appointmentDate, bookingDate, visitType } = req.query;
  if (
    isHospitalScopedRole(user.role) &&
    hospitalId &&
    hospitalId !== 'All' &&
    String(hospitalId) !== user.hospitalId
  ) {
    return res.status(403).json({ error: 'Cannot view arrived patients from another hospital.' });
  }
  const allApts = db.appointments as any[];
  const allPatients = db.patients as any[];
  const allHospitals = db.hospitals as any[];

  const rows = allApts
    .filter((apt) => {
      const st = String(apt.status || '').trim().toLowerCase();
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
      if (!arrivedOrPost.includes(st)) return false;
      if (user.role === 'front_desk' && apt.registrationCompleted === false) {
        return false;
      }
      return true;
    })
    .filter((apt) => !isHospitalScopedRole(user.role) || apt.hospitalId === user.hospitalId)
    .map((apt) => {
      const hosp = allHospitals.find((h) => h.id === apt.hospitalId);
      const normMob = String(apt.patientMobile || '').trim().toLowerCase();
      const pat =
        allPatients.find(
          (p) =>
            (apt.patientId && p.patientId === apt.patientId) ||
            (normMob && String(p.mobile || '').trim().toLowerCase() === normMob)
        ) || null;
      const patientSameApts = allApts.filter(
        (c) =>
          (apt.patientId && c.patientId === apt.patientId) ||
          (normMob && String(c.patientMobile || '').trim().toLowerCase() === normMob)
      );
      const isRevisit =
        Boolean(apt.isRevisit || apt.previousAppointmentId) || patientSameApts.length > 1;
      const bookedBy = resolveServerAppointmentBookedBy(apt, allApts, allHospitals, pat);
      const bDate = resolveServerBookingDate(apt, pat);

      return {
        id: apt.id,
        appointmentId: apt.id,
        patientRecordId: pat?.id || '',
        bookedByUserId: apt.bookedByUserId || '',
        canEdit: canUserEditAppointment(user, apt),
        patientId: pat?.caseNumber || pat?.patientId || apt.patientId || '',
        patientName: pat?.name || apt.patientName || '',
        patientMobile: pat?.mobile || apt.patientMobile || '',
        hospitalId: apt.hospitalId || '',
        hospitalName: hosp?.name || 'Unknown Hospital',
        bookedBy,
        bookedByRole: apt.bookedByRole || '',
        bookingDate: bDate,
        appointmentDate: apt.appointmentDate || '',
        appointmentTime: apt.appointmentTime || '',
        visitType: isRevisit ? 'Revisit' : 'New',
        currentStatus: apt.status || 'Arrived',
        totalVisits: Math.max(1, patientSameApts.length),
      };
    })
    .filter((row) => {
      if (hospitalId && hospitalId !== 'All' && row.hospitalId !== String(hospitalId)) {
        return false;
      }
      if (appointmentDate && row.appointmentDate !== String(appointmentDate)) {
        return false;
      }
      if (bookingDate && row.bookingDate !== String(bookingDate)) {
        return false;
      }
      if (visitType && visitType !== 'All' && row.visitType !== String(visitType)) {
        return false;
      }
      if (search) {
        const q = String(search).trim().toLowerCase();
        const hay = [
          row.patientId,
          row.patientName,
          row.patientMobile,
          row.hospitalName,
          row.bookedBy,
          row.bookingDate,
          row.appointmentDate,
        ];
        if (!hay.some((v) => String(v || '').toLowerCase().includes(q))) {
          return false;
        }
      }
      return true;
    });

  res.json(rows);
});

// Global Patient Registry (Admin & Sales across all hospitals; Front Desk & Hospital Admin scoped to own hospital)
app.get('/api/admin/global-patients', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role === 'sales') {
    return res.status(403).json({
      error: 'Sales accounts manage all leads and patient revisits in the Sales Appointments section.',
    });
  }
  const { search, hospitalId, appointmentDate, bookingDate, visitType, status } = req.query;
  if (
    isHospitalScopedRole(user.role) &&
    hospitalId &&
    hospitalId !== 'All' &&
    String(hospitalId) !== user.hospitalId
  ) {
    return res.status(403).json({ error: 'Cannot view patient registry from another hospital.' });
  }
  const allApts = db.appointments as any[];
  const allPatients = db.patients as any[];
  const allHospitals = db.hospitals as any[];

  const seenIds = new Set<string>();
  const seenMobiles = new Set<string>();
  const uniquePatients: any[] = [];

  for (const pat of allPatients) {
    const idKey = String(pat.caseNumber || pat.patientId || '').trim().toLowerCase();
    const mobKey = String(pat.mobile || '').replace(/\s+/g, '').toLowerCase();
    if ((idKey && seenIds.has(idKey)) || (mobKey && seenMobiles.has(mobKey))) {
      continue;
    }
    if (idKey) seenIds.add(idKey);
    if (mobKey) seenMobiles.add(mobKey);
    uniquePatients.push(pat);
  }

  const rows = uniquePatients
    .map((pat) => {
      const normMob = String(pat.mobile || '').trim().toLowerCase();
      const patAptsAll = allApts
        .filter(
          (a) =>
            (pat.patientId && a.patientId === pat.patientId) ||
            (normMob && String(a.patientMobile || '').trim().toLowerCase() === normMob)
        )
        .sort((a, b) =>
          String(b.appointmentDate || b.createdAt || '').localeCompare(
            String(a.appointmentDate || a.createdAt || '')
          )
        );
      const patApts = isHospitalScopedRole(user.role)
        ? patAptsAll.filter((a) => a.hospitalId === user.hospitalId)
        : patAptsAll;
      const latestApt = patApts[0] || null;
      const effectiveHospitalId = latestApt?.hospitalId || pat.hospitalId || '';
      const hosp = allHospitals.find((h) => h.id === effectiveHospitalId);
      const isRevisit =
        patApts.length > 1 ||
        patApts.some((a) => Boolean(a.isRevisit || a.previousAppointmentId));
      const bookedBy = resolveServerAppointmentBookedBy(latestApt, allApts, allHospitals, pat);
      const bDate = resolveServerBookingDate(latestApt, pat);
      const currentStatus = latestApt?.status || (pat.registrationCompleted ? 'Arrived' : 'Scheduled');

      return {
        id: pat.id || pat.patientId,
        patientRecordId: pat.id,
        appointmentId: latestApt?.id || pat.appointmentId || '',
        bookedByUserId: latestApt?.bookedByUserId || '',
        canEdit: canUserEditPatientRecord(user, pat, patAptsAll),
        patientId: pat.caseNumber || pat.patientId || '',
        patientName: pat.name || '',
        patientMobile: pat.mobile || '',
        hospitalId: effectiveHospitalId,
        hospitalName: hosp?.name || 'Unassigned',
        bookedBy,
        bookedByRole: latestApt?.bookedByRole || pat.bookedByRole || '',
        bookingDate: bDate,
        appointmentDate: latestApt?.appointmentDate || '',
        appointmentTime: latestApt?.appointmentTime || '',
        visitType: isRevisit ? 'Revisit' : 'New',
        currentStatus,
        totalVisits: patApts.length,
      };
    })
    .filter((row) => {
      if (isHospitalScopedRole(user.role) && row.hospitalId !== user.hospitalId) {
        return false;
      }
      if (hospitalId && hospitalId !== 'All' && row.hospitalId !== String(hospitalId)) {
        return false;
      }
      if (appointmentDate && row.appointmentDate !== String(appointmentDate)) {
        return false;
      }
      if (bookingDate && row.bookingDate !== String(bookingDate)) {
        return false;
      }
      if (visitType && visitType !== 'All' && row.visitType !== String(visitType)) {
        return false;
      }
      if (status && status !== 'All' && row.currentStatus !== String(status)) {
        return false;
      }
      if (search) {
        const q = String(search).trim().toLowerCase();
        const hay = [
          row.patientId,
          row.patientName,
          row.patientMobile,
          row.hospitalName,
          row.bookedBy,
          row.bookingDate,
          row.appointmentDate,
          row.currentStatus,
        ];
        if (!hay.some((v) => String(v || '').toLowerCase().includes(q))) {
          return false;
        }
      }
      return true;
    });

  res.json(rows);
});

// Stats endpoint
app.get('/api/stats', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { hospitalId } = req.query;
  if (isHospitalScopedRole(user.role) && hospitalId && String(hospitalId) !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot query stats for another hospital.' });
  }

  let apts = (db.appointments as any[]).filter((a) => canUserAccessAppointment(user, a));
  if (hospitalId && !isHospitalScopedRole(user.role)) {
    apts = apts.filter(a => a.hospitalId === hospitalId);
  }

  const today = new Date().toISOString().split('T')[0];
  const todayApts = apts.filter(a => a.appointmentDate === today);
  const closedLeads = apts.filter(
    a => a.leadStatus === 'Closed' || a.status === 'Surgery Completed'
  ).length;

  const stats = {
    totalHospitals: isHospitalScopedRole(user.role) ? 1 : db.hospitals.length,
    totalAppointments: apts.length,
    todaysAppointments: todayApts.length,
    scheduled: apts.filter(a => a.status === 'Scheduled').length,
    arrived: apts.filter(a => a.status === 'Arrived').length,
    notArrived: apts.filter(a => a.status === 'Not Arrived').length,
    pendingConfirmation: apts.filter(
      a =>
        a.status === 'Scheduled' &&
        (!a.confirmationStatus ||
          a.confirmationStatus === 'Pending Confirmation' ||
          a.confirmationStatus === 'Not Confirmed')
    ).length,
    medicationDone: apts.filter(a => a.status === 'Medication Done').length,
    packageProposal: apts.filter(a => a.status === 'Package Proposal').length,
    followUp: apts.filter(a => a.status === 'Follow Up').length,
    surgeryScheduled: apts.filter(a => a.status === 'Surgery Scheduled').length,
    followUpSurgery: apts.filter(a => a.status === 'Follow-Up Surgery').length,
    surgeryLost: apts.filter(a => a.status === 'Surgery Lost').length,
    surgeryCancelled: apts.filter(a => a.status === 'Surgery Cancelled').length,
    surgeryCompleted: apts.filter(a => a.status === 'Surgery Completed').length,
    revisit: apts.filter(a => a.status === 'Revisit').length,
    cancelled: apts.filter(a => a.status === 'Cancelled').length,
    closedLeads,
    openLeads: Math.max(0, apts.length - closedLeads),
  };

  res.json(stats);
});

// Reports export data
app.get('/api/reports', requireAuth, requireRoles(['admin', 'hospital_admin']), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { hospitalId, startDate, endDate } = req.query;
  if (user.role === 'hospital_admin' && hospitalId && String(hospitalId) !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot access reports belonging to another hospital.' });
  }
  let apts = db.appointments;
  if (user.role === 'hospital_admin') {
    apts = apts.filter(a => a.hospitalId === user.hospitalId);
  } else if (hospitalId) {
    apts = apts.filter(a => a.hospitalId === hospitalId);
  }
  if (startDate) {
    apts = apts.filter(a => a.appointmentDate >= startDate);
  }
  if (endDate) {
    apts = apts.filter(a => a.appointmentDate <= endDate);
  }
  res.json(apts);
});

// Start server inside async IIFE to support top-level await in ESM
(async () => {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MedFlow HMS server running on http://localhost:${PORT}`);
  });
})();
