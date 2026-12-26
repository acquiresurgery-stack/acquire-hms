import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  createStatelessSupabaseAuthClient,
  createSupabaseUserScopedClient,
  ensureAuthenticatedSupabaseServerClient,
  getPublicSupabaseConfig,
  getSupabaseAdminClient,
  getSupabasePublicServerClient,
  hasSupabaseServiceKey,
  inspectSupabaseUrlAlignment,
  isAllowedSupabaseUrl,
  isPublicSupabaseAnonKey,
  resolveSupabaseClientFromHeaders,
  resolveSupabaseStatusContext,
  resolveSupabaseTargetClients,
  setPersistedSupabaseConfig,
} from './supabaseServer.ts';

type UserRole = 'admin' | 'sales' | 'front_desk' | 'hospital_admin';
type UserStatus = 'active' | 'inactive';

const USER_ROLES: UserRole[] = ['admin', 'sales', 'front_desk', 'hospital_admin'];

function isValidUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}

function normalizeUserRole(value: unknown): UserRole | null {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (
    normalized === 'admin' ||
    normalized === 'master_admin' ||
    normalized === 'masteradmin' ||
    normalized === 'super_admin' ||
    normalized === 'superadmin'
  ) {
    return 'admin';
  }
  if (
    normalized === 'sales' ||
    normalized === 'sales_executive' ||
    normalized === 'sales_team'
  ) {
    return 'sales';
  }
  if (
    normalized === 'front_desk' ||
    normalized === 'frontdesk' ||
    normalized === 'front_office'
  ) {
    return 'front_desk';
  }
  if (normalized === 'hospital_admin' || normalized === 'hospitaladmin') {
    return 'hospital_admin';
  }
  return null;
}

function isProfileInactive(status: unknown): boolean {
  const normalized = String(status ?? 'active').trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized === 'inactive' ||
    normalized === 'disabled' ||
    normalized === 'suspended' ||
    normalized === 'blocked'
  );
}

function getBookedByRoleLabelForUserRole(role: UserRole): string {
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

function normalizePhoneNumber(rawPhone: string, defaultCountryCode = '+91'): string {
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

  const localDigits =
    digitsOnly.length === 11 && digitsOnly.startsWith('0')
      ? digitsOnly.slice(1)
      : digitsOnly;

  if (defaultDigits === '91' && localDigits.length === 12 && localDigits.startsWith('91')) {
    return `+${localDigits}`;
  }

  return `+${defaultDigits}${localDigits}`;
}

function isValidPhoneNumber(rawPhone: string, defaultCountryCode = '+91'): boolean {
  const normalized = normalizePhoneNumber(rawPhone, defaultCountryCode);
  if (!normalized.startsWith('+')) return false;
  const digits = normalized.slice(1);
  if (digits.length < 7 || digits.length > 15) return false;
  if (normalized.startsWith('+91') && digits.length !== 12) return false;
  return true;
}

function splitPhoneWithCountryCode(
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

function isAppointmentOwnedBySalesUser(
  apt: any,
  user: { id?: string; authUserId?: string | null; name?: string; email?: string; role: string }
): boolean {
  if (user.role !== 'sales') return true;
  const ownerUserId = String(apt.bookedByUserId || '').trim();
  const originalOwnerUserId = String(apt.originalBookedByUserId || '').trim();
  const userIds = [String(user.id || '').trim(), String(user.authUserId || '').trim()].filter(Boolean);
  if (
    userIds.length > 0 &&
    (userIds.includes(ownerUserId) || userIds.includes(originalOwnerUserId))
  ) {
    return true;
  }
  if (ownerUserId || originalOwnerUserId) {
    return false;
  }
  const userNameNorm = String(user.name || '').trim().toLowerCase();
  const userEmailNorm = String(user.email || '').trim().toLowerCase();
  const candidates = [
    apt.salespersonName,
    apt.salesPersonName,
    apt.originalBookedBy,
    apt.bookedBy,
    apt.createdBy,
  ]
    .map((s) => String(s || '').trim().toLowerCase())
    .filter(Boolean);

  if (userNameNorm && candidates.some((c) => c === userNameNorm)) return true;
  if (userEmailNorm && candidates.some((c) => c === userEmailNorm)) return true;
  return false;
}

const ROLE_PERMISSION_MATRIX = [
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
    sales: 'No',
    front_desk: 'Own Hospital',
    hospital_admin: 'Own Hospital',
  },
  {
    section: 'Global Patient Registry',
    admin: 'Full (All Hospitals)',
    sales: 'No',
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

const DEMO_PRIMARY_COMPLAINTS = [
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

function getLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

type SalesFollowUpCategory = 'overdue' | 'today' | 'upcoming';
type FollowUpDueState = 'overdue' | 'due' | 'scheduled' | 'completed' | 'none';

function parseFollowUpTimeParts(rawTime: string): { hours: number; minutes: number } | null {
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

function normalizeFollowUpTime24(rawTime: string): string {
  const parts = parseFollowUpTimeParts(rawTime);
  if (!parts) return '';
  return `${String(parts.hours).padStart(2, '0')}:${String(parts.minutes).padStart(2, '0')}`;
}

function parseLocalFollowUpDateTimeMs(dateStr: string, timeStr?: string): number | null {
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

function getEffectiveSalesFollowUpDate(apt: any): string {
  if (apt.followUpStatus === 'completed') return '';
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

function getEffectiveSalesFollowUpTime(apt: any): string {
  if (apt.followUpStatus === 'completed') return '';
  return String(apt.nextFollowUpTime || apt.followUpTime || '').trim();
}

function getFollowUpDueState(apt: any, now: Date = new Date()): FollowUpDueState {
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

  const timeStr = getEffectiveSalesFollowUpTime(apt);
  if (!timeStr) return 'due';
  const scheduledMs = parseLocalFollowUpDateTimeMs(dateStr, timeStr);
  if (scheduledMs === null) return 'due';
  return scheduledMs > now.getTime() ? 'scheduled' : 'due';
}

function isSalesLeadPendingFollowUp(apt: any): boolean {
  if (apt.followUpStatus === 'completed') return false;
  return Boolean(getEffectiveSalesFollowUpDate(apt));
}

function getSalesFollowUpCategory(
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

function compareFollowUpsChronologically(a: any, b: any): number {
  const dateA = getEffectiveSalesFollowUpDate(a);
  const dateB = getEffectiveSalesFollowUpDate(b);
  if (dateA !== dateB) return dateA.localeCompare(dateB);
  const timeA = normalizeFollowUpTime24(getEffectiveSalesFollowUpTime(a)) || '23:59';
  const timeB = normalizeFollowUpTime24(getEffectiveSalesFollowUpTime(b)) || '23:59';
  if (timeA !== timeB) return timeA.localeCompare(timeB);
  return String(a.patientName || '').localeCompare(String(b.patientName || ''), undefined, {
    sensitivity: 'base',
  });
}

function computeSalesFollowUpSummary(
  appointments: any[],
  todayDate: string = getLocalIsoDate(),
  now?: Date
): { totalPending: number; overdue: number; today: number; upcoming: number } {
  const summary = {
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

function getSalesPendingFollowUpAppointments(
  appointments: any[],
  todayDate: string = getLocalIsoDate(),
  now?: Date
): any[] {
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

function closeOpenFollowUpHistoryEntries(history: any[], nowIso: string, actorName: string): any[] {
  return history.map((entry) =>
    entry && entry.status !== 'completed'
      ? {
          ...entry,
          status: 'completed',
          completedAt: entry.completedAt || nowIso,
          completedBy: entry.completedBy || actorName,
          updatedAt: nowIso,
          updatedBy: actorName,
        }
      : entry
  );
}

type FollowUpCategoryType =
  | 'Package Follow-up'
  | 'Surgery Recommended Follow-up'
  | 'General Follow-up';

type FollowUpWorkflowStatusType = 'Pending' | 'Follow-up Done' | 'Rescheduled';

function normalizeFollowUpTypeValue(raw: unknown, fallbackStatus?: unknown): FollowUpCategoryType {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'package follow-up' || clean === 'package') {
    return 'Package Follow-up';
  }
  if (clean === 'surgery recommended follow-up' || clean === 'surgery recommended') {
    return 'Surgery Recommended Follow-up';
  }
  if (clean === 'general follow-up' || clean === 'general') {
    return 'General Follow-up';
  }
  const statusLower = String(fallbackStatus || '').trim().toLowerCase();
  if (statusLower === 'package proposal') {
    return 'Package Follow-up';
  }
  if (statusLower === 'surgery recommended' || statusLower === 'follow-up surgery') {
    return 'Surgery Recommended Follow-up';
  }
  return 'General Follow-up';
}

function normalizeFollowUpWorkflowStatus(raw: unknown): FollowUpWorkflowStatusType {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'follow-up done' || clean === 'completed' || clean === 'done') {
    return 'Follow-up Done';
  }
  if (clean === 'rescheduled' || clean === 'reschedule') {
    return 'Rescheduled';
  }
  return 'Pending';
}

function formatLocalTimeHHMM(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function normalizeNotesHistoryArray(raw: unknown): any[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item: any) => ({
      id: String(item.id || `fnh-${crypto.randomUUID()}`),
      note: String(item.note ?? item.remarks ?? '').trim(),
      createdAt: String(item.createdAt || new Date().toISOString()),
      createdBy: String(item.createdBy || 'Staff'),
      createdByUserId: item.createdByUserId ? String(item.createdByUserId) : undefined,
      action: item.action || 'note_updated',
      scheduledDate: item.scheduledDate ? String(item.scheduledDate).slice(0, 10) : undefined,
      status: item.status ? normalizeFollowUpWorkflowStatus(item.status) : undefined,
    }));
}

interface StoredUser {
  id: string;
  authUserId?: string | null;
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
app.use(express.json({ limit: '10mb' }));

function resolveServerPort(): number {
  for (let i = 0; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg === '--port' && process.argv[i + 1]) {
      const parsed = Number(process.argv[i + 1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  if (Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort) {
    return envPort;
  }
  return 3000;
}

const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const PORT = resolveServerPort();
const BUNDLED_DATA_FILE = fs.existsSync(path.resolve(__dirname, 'hms_data.json'))
  ? path.resolve(__dirname, 'hms_data.json')
  : path.resolve(process.cwd(), 'hms_data.json');
const DATA_FILE = isVercel ? '/tmp/hms_data.json' : BUNDLED_DATA_FILE;
const SESSION_COOKIE_NAME = 'hms_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const ENV_ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || '').trim();
const ENV_ADMIN_PHONE = normalizePhoneNumber(process.env.ADMIN_PHONE || '', '+91');
const ENV_ADMIN_EMAIL =
  (process.env.ADMIN_EMAIL || '').trim().toLowerCase() || 'masteradmin@acquirehms.com';

function resolveSessionSecret(): string {
  const explicit = (process.env.SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const seedMaterial = [
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.SUPABASE_SECRET_KEY,
    process.env.SUPABASE_JWT_SECRET,
    process.env.ADMIN_PASSCODE,
    process.env.SUPABASE_URL,
    process.env.POSTGRES_PASSWORD,
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join('|');
  if (seedMaterial) {
    return crypto
      .createHmac('sha256', 'acquire-hms-session-secret-v1')
      .update(seedMaterial)
      .digest('hex');
  }
  return crypto.randomBytes(32).toString('hex');
}

const SESSION_SECRET = resolveSessionSecret();
let supabaseAdmin = getSupabaseAdminClient();
let supabasePublic = getSupabasePublicServerClient();

function refreshServerSupabaseClients() {
  supabaseAdmin = getSupabaseAdminClient();
  supabasePublic = getSupabasePublicServerClient();
}

// Initial clean production schema (no pre-seeded demo hospitals, doctors, patients, appointments, or users)
const initialData = {
  hospitals: [] as Array<{
    id: string;
    name: string;
    code: string;
    address: string;
    phone: string;
    email: string;
    contactPerson: string;
    status: string;
    treatments?: Array<{
      id: string;
      hospitalId: string;
      name: string;
      department: string;
      description: string;
      price: number;
    }>;
    createdAt: string;
    [key: string]: any;
  }>,
  doctors: [] as Array<{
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
    { id: '11111111-1111-4111-8111-000000000001', name: 'Gastroenterology', isActive: true, displayOrder: 1 },
    { id: '11111111-1111-4111-8111-000000000002', name: 'General Surgery', isActive: true, displayOrder: 2 },
    { id: '11111111-1111-4111-8111-000000000003', name: 'General Medicine', isActive: true, displayOrder: 3 },
    { id: '11111111-1111-4111-8111-000000000004', name: 'Orthopaedics', isActive: true, displayOrder: 4 },
    { id: '11111111-1111-4111-8111-000000000005', name: 'Gynaecology', isActive: true, displayOrder: 5 },
    { id: '11111111-1111-4111-8111-000000000006', name: 'Urology', isActive: true, displayOrder: 6 },
    { id: '11111111-1111-4111-8111-000000000007', name: 'Cardiology', isActive: true, displayOrder: 7 },
    { id: '11111111-1111-4111-8111-000000000008', name: 'Neurology', isActive: true, displayOrder: 8 },
    { id: '11111111-1111-4111-8111-000000000009', name: 'ENT', isActive: true, displayOrder: 9 },
    { id: '11111111-1111-4111-8111-000000000010', name: 'Dermatology', isActive: true, displayOrder: 10 },
    { id: '11111111-1111-4111-8111-000000000011', name: 'Paediatrics', isActive: true, displayOrder: 11 },
    { id: '11111111-1111-4111-8111-000000000012', name: 'Oncology', isActive: true, displayOrder: 12 },
  ] as Array<{
    id: string;
    name: string;
    isActive?: boolean;
    displayOrder?: number;
    createdAt?: string;
    updatedAt?: string;
  }>,
  patients: [] as Array<Record<string, any>>,
  appointments: [] as Array<Record<string, any>>,
  followUps: [] as Array<Record<string, any>>,
  patientNotes: [] as Array<Record<string, any>>,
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
const READ_DATA_FILE = fs.existsSync(DATA_FILE) ? DATA_FILE : BUNDLED_DATA_FILE;
if (fs.existsSync(READ_DATA_FILE)) {
  try {
    const fileContent = fs.readFileSync(READ_DATA_FILE, 'utf-8');
    db = JSON.parse(fileContent);
  } catch (e) {
    console.error('Error reading data file, using default seed:', e);
  }
} else if (!isVercel) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(initialData, null, 2));
  } catch (e) {
    console.error('Unable to initialize local data file (continuing in-memory):', e);
  }
}

if (!Array.isArray((db as any).users)) {
  (db as any).users = [];
}
if (!Array.isArray((db as any).followUps)) {
  (db as any).followUps = [];
}
if (!Array.isArray((db as any).patientNotes)) {
  (db as any).patientNotes = [];
}
if (!Array.isArray((db as any).departments) || (db as any).departments.length === 0) {
  (db as any).departments = [...initialData.departments];
}

function saveDb() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2));
  } catch (e) {
    console.error('Unable to persist local data file (continuing in-memory):', e);
  }
}

if ((db as any).supabaseConfig && typeof (db as any).supabaseConfig === 'object') {
  setPersistedSupabaseConfig((db as any).supabaseConfig);
  refreshServerSupabaseClients();
}

function persistPublicSupabaseConfig(rawUrl: string, rawAnonKey: string): boolean {
  const cleanUrl = String(rawUrl || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  const cleanKey = String(rawAnonKey || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  const validUrl =
    cleanUrl && isAllowedSupabaseUrl(cleanUrl)
      ? cleanUrl
      : (db as any).supabaseConfig?.url || 'https://ukkyoxsogixnjmijmgtt.supabase.co';
  if (!cleanKey || !isPublicSupabaseAnonKey(cleanKey)) {
    return false;
  }
  const existing = (db as any).supabaseConfig;
  if (existing && existing.url === validUrl && existing.anonKey === cleanKey) {
    setPersistedSupabaseConfig({ url: validUrl, anonKey: cleanKey });
    refreshServerSupabaseClients();
    return true;
  }
  (db as any).supabaseConfig = {
    url: validUrl,
    anonKey: cleanKey,
    updatedAt: new Date().toISOString(),
  };
  setPersistedSupabaseConfig({ url: validUrl, anonKey: cleanKey });
  refreshServerSupabaseClients();

  saveDb();
  return true;
}

app.use('/api', (req, _res, next) => {
  const headerKey = String(req.headers['x-supabase-anon-key'] || '').trim();
  const headerUrl = String(req.headers['x-supabase-url'] || '').trim();
  if (headerKey && isPublicSupabaseAnonKey(headerKey) && !(db as any).supabaseConfig?.anonKey) {
    persistPublicSupabaseConfig(headerUrl, headerKey);
  }
  next();
});

const ALLOWED_CLINICAL_STATUSES = new Set([
  'Arrived',
  'Not Arrived',
  'No Show',
  'Medication Done',
  'Package Proposal',
  'Surgery Recommended',
  'Surgery Scheduled',
  'Follow-Up Surgery',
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
      } else if (apt.status === 'Cancelled' || apt.status === 'Surgery Lost') {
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

function encodeScryptPassword(password: string): string {
  const { hash, salt } = hashPassword(password);
  return `scrypt$${salt}$${hash}`;
}

function verifyStoredProfilePassword(plainPassword: string, profile: any): boolean {
  if (!plainPassword || !profile) return false;
  if (profile.password_hash && profile.password_salt) {
    return verifyPassword(
      plainPassword,
      String(profile.password_hash),
      String(profile.password_salt)
    );
  }
  const storedRaw = profile.password;
  if (typeof storedRaw !== 'string' && typeof storedRaw !== 'number') {
    return false;
  }
  const stored = String(storedRaw);
  if (!stored) return false;
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length === 3 && parts[1] && parts[2]) {
      return verifyPassword(plainPassword, parts[2], parts[1]);
    }
    return false;
  }
  return verifyConstantString(plainPassword, stored);
}

function sanitizeUser(user: StoredUser) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone || '',
    role: user.role,
    hospitalId: user.hospitalId ?? null,
    status: user.status,
    createdAt: user.createdAt,
    createdBy: user.createdBy,
    updatedAt: user.updatedAt,
  };
}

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

interface SessionPayload {
  uid: string;
  role: UserRole;
  hospitalId: string | null;
  authSource?: 'supabase' | 'local' | 'env_admin';
  name?: string;
  phone?: string;
  email?: string;
  createdAt?: string;
  iat: number;
  exp: number;
}

function signSessionToken(
  user: Pick<StoredUser, 'id' | 'role' | 'hospitalId' | 'name' | 'phone' | 'email' | 'createdAt'>,
  authSource: 'supabase' | 'local' | 'env_admin' = 'local'
): string {
  const now = Date.now();
  const payload: SessionPayload = {
    uid: user.id,
    role: user.role,
    hospitalId: user.hospitalId ?? null,
    authSource,
    name: user.name,
    phone: user.phone || '',
    email: user.email || '',
    createdAt: user.createdAt,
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

  if (payload.authSource === 'env_admin') {
    if (!ENV_ADMIN_PASSCODE) {
      return { errorStatus: 401, errorMessage: 'Master Admin environment session is no longer active.' };
    }
    const envAdminUser: StoredUser = {
      id: payload.uid,
      name: payload.name || 'Master Admin',
      phone: payload.phone || ENV_ADMIN_PHONE || '',
      email: payload.email || ENV_ADMIN_EMAIL || '',
      role: 'admin',
      hospitalId: null,
      status: 'active',
      passwordHash: '',
      passwordSalt: '',
      createdAt: payload.createdAt || new Date().toISOString(),
    };
    return { user: envAdminUser, hospital: null };
  }

  if (payload.authSource === 'supabase') {
    if (!isValidUserRole(payload.role)) {
      return { errorStatus: 401, errorMessage: 'Session role is invalid.' };
    }
    const supaUser: StoredUser = {
      id: payload.uid,
      name: payload.name || 'User',
      phone: payload.phone || '',
      email: payload.email || '',
      role: payload.role,
      hospitalId: payload.hospitalId ?? null,
      status: 'active',
      passwordHash: '',
      passwordSalt: '',
      createdAt: payload.createdAt || new Date().toISOString(),
    };
    let hospital: any | null = null;
    if (supaUser.role === 'front_desk' || supaUser.role === 'hospital_admin') {
      hospital = (db.hospitals as any[]).find((h) => h.id === supaUser.hospitalId) || null;
      if (hospital && hospital.status !== 'active') {
        return { errorStatus: 403, errorMessage: `Hospital "${hospital.name}" portal access is currently ${hospital.status}.` };
      }
      if (!hospital && supaUser.hospitalId) {
        hospital = {
          id: supaUser.hospitalId,
          name: 'Assigned Hospital',
          code: 'HMS',
          address: '',
          phone: '',
          email: '',
          contactPerson: '',
          status: 'active',
        };
      }
      if (!hospital) {
        return { errorStatus: 403, errorMessage: 'Assigned hospital no longer exists.' };
      }
    }
    return { user: supaUser, hospital };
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

async function resolveSupabaseHospital(
  client: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
  hospitalId: string | null
): Promise<{ hospital: any | null; error?: string; status?: number }> {
  if (!hospitalId) {
    return { hospital: null, error: 'No valid hospital is assigned to this account.', status: 403 };
  }
  try {
    const { data: supaHosp } = await client
      .from('hms_hospitals')
      .select('id, name, code, address, phone, email, contact_person, status, created_at')
      .eq('id', hospitalId)
      .maybeSingle();

    if (supaHosp) {
      if (supaHosp.status !== 'active') {
        return {
          hospital: null,
          error: `${supaHosp.name} access is currently ${supaHosp.status}.`,
          status: 403,
        };
      }
      return {
        hospital: {
          id: supaHosp.id,
          name: supaHosp.name,
          code: supaHosp.code,
          address: supaHosp.address || '',
          phone: supaHosp.phone || '',
          email: supaHosp.email || '',
          contactPerson: supaHosp.contact_person || '',
          status: supaHosp.status,
          createdAt: supaHosp.created_at,
        },
      };
    }
  } catch {
    // Fall back to local hospital list if hms_hospitals query fails
  }

  const localHosp = (db.hospitals as any[]).find((h) => h.id === hospitalId) || null;
  if (!localHosp) {
    return { hospital: null, error: 'No valid hospital is assigned to this account.', status: 403 };
  }
  if (localHosp.status !== 'active') {
    return { hospital: null, error: `${localHosp.name} access is currently ${localHosp.status}.`, status: 403 };
  }
  return { hospital: localHosp };
}

async function findSupabaseUserProfile(
  params: {
    mode: 'email' | 'phone';
    email?: string;
    phone?: string;
  },
  clientOverride?: ReturnType<typeof getSupabaseAdminClient>
): Promise<{ found: boolean; profile: any | null }> {
  const client = clientOverride || supabaseAdmin || supabasePublic;
  if (!client) return { found: false, profile: null };

  try {
    if (params.mode === 'email' && params.email) {
      const targetEmail = params.email.trim().toLowerCase();
      const { data, error } = await client
        .from('hms_user_profiles')
        .select('*')
        .ilike('email', targetEmail)
        .limit(10);
      if (!error && Array.isArray(data)) {
        const match = data.find(
          (r) => String(r?.email || '').trim().toLowerCase() === targetEmail
        );
        if (match) {
          return { found: true, profile: match };
        }
      }
      const scan = await client.from('hms_user_profiles').select('*').limit(200);
      if (!scan.error && Array.isArray(scan.data)) {
        const match = scan.data.find(
          (r) => String(r?.email || '').trim().toLowerCase() === targetEmail
        );
        if (match) {
          return { found: true, profile: match };
        }
      }
      return { found: false, profile: null };
    }

    if (params.mode === 'phone' && params.phone) {
      const targetPhone = params.phone;
      const targetDigits = targetPhone.replace(/\D/g, '');
      const targetLocalTen = targetDigits.length >= 10 ? targetDigits.slice(-10) : targetDigits;
      const byNorm = await client
        .from('hms_user_profiles')
        .select('*')
        .eq('phone_normalized', targetPhone)
        .limit(5);
      if (!byNorm.error && Array.isArray(byNorm.data) && byNorm.data.length > 0) {
        return { found: true, profile: byNorm.data[0] };
      }

      const byRaw = await client
        .from('hms_user_profiles')
        .select('*')
        .eq('phone', targetPhone)
        .limit(5);
      if (!byRaw.error && Array.isArray(byRaw.data) && byRaw.data.length > 0) {
        return { found: true, profile: byRaw.data[0] };
      }

      const scan = await client.from('hms_user_profiles').select('*').limit(500);
      if (!scan.error && Array.isArray(scan.data)) {
        const match = scan.data.find(
          (r) =>
            normalizePhoneNumber(String(r?.phone_normalized || r?.phone || ''), '+91') === targetPhone ||
            normalizePhoneNumber(String(r?.phone || ''), '+91') === targetPhone
        );
        if (match) {
          return { found: true, profile: match };
        }
        const suffixMatches = scan.data.filter((r) => {
          const digits = String(r?.phone || r?.phone_normalized || '').replace(/\D/g, '');
          return digits.length >= 7 && targetLocalTen && digits.slice(-10) === targetLocalTen;
        });
        if (suffixMatches.length === 1) {
          return { found: true, profile: suffixMatches[0] };
        }
      }
    }
  } catch {
    // ignore transient lookup error
  }

  return { found: false, profile: null };
}

function hasStoredProfilePassword(profile: any): boolean {
  if (!profile) return false;
  if (profile.password_hash && profile.password_salt) return true;
  if (profile.password === undefined || profile.password === null) return false;
  return String(profile.password).length > 0;
}

async function authenticateWithSupabase(
  params: {
    mode: 'email' | 'phone';
    email?: string;
    phone?: string;
    password: string;
  },
  reqHeaders?: any
): Promise<
  | { handled: false }
  | { handled: true; ok: false; status: number; error: string }
  | { handled: true; ok: true; user: StoredUser; hospital: any | null }
> {
  const tableClient = resolveSupabaseClientFromHeaders(reqHeaders) || supabaseAdmin || supabasePublic;
  let profileMatchedButPasswordMismatch = false;

  // 1. Primary authentication directly against Supabase hms_user_profiles (email, role, password)
  if (tableClient) {
    const { found, profile } = await findSupabaseUserProfile(
      {
        mode: params.mode,
        email: params.email,
        phone: params.phone,
      },
      tableClient
    );

    if (found && profile && hasStoredProfilePassword(profile)) {
      const normalizedRole = normalizeUserRole(profile.role);
      if (!normalizedRole) {
        return {
          handled: true,
          ok: false,
          status: 403,
          error: 'No authorized HMS role is assigned to this account. Contact your administrator.',
        };
      }

      if (isProfileInactive(profile.status)) {
        return {
          handled: true,
          ok: false,
          status: 403,
          error: 'Your user account is inactive. Contact your administrator.',
        };
      }

      if (verifyStoredProfilePassword(params.password, profile)) {
        let hospital: any | null = null;
        if (isHospitalScopedRole(normalizedRole)) {
          const resolvedHosp = await resolveSupabaseHospital(
            tableClient,
            profile.hospital_id ?? null
          );
          if (resolvedHosp.error) {
            return {
              handled: true,
              ok: false,
              status: resolvedHosp.status || 403,
              error: resolvedHosp.error,
            };
          }
          hospital = resolvedHosp.hospital;
        }

        const resolvedEmail = String(profile.email || params.email || '')
          .trim()
          .toLowerCase();
        const resolvedUser: StoredUser = {
          id: String(profile.id || `usr-supa-${resolvedEmail || params.phone || Date.now()}`),
          authUserId: profile.auth_user_id || null,
          name:
            String(profile.name || '').trim() ||
            (resolvedEmail ? resolvedEmail.split('@')[0] : 'HMS User'),
          phone: String(profile.phone_normalized || profile.phone || params.phone || '').trim(),
          email: resolvedEmail,
          role: normalizedRole,
          hospitalId: profile.hospital_id ?? null,
          status: 'active',
          passwordHash: '',
          passwordSalt: '',
          createdAt: profile.created_at || new Date().toISOString(),
          updatedAt: profile.updated_at || new Date().toISOString(),
        };

        return {
          handled: true,
          ok: true,
          user: resolvedUser,
          hospital,
        };
      }

      // Password didn't match stored profile field; still attempt Supabase Auth below before failing
      profileMatchedButPasswordMismatch = true;
    }
  }

  // 2. Fallback: Supabase Auth password verification + hms_user_profiles role lookup
  const authClient = createStatelessSupabaseAuthClient(false, reqHeaders);
  if (!authClient) {
    if (profileMatchedButPasswordMismatch) {
      return {
        handled: true,
        ok: false,
        status: 401,
        error: 'Invalid phone number or password.',
      };
    }
    return { handled: false };
  }

  const credentials =
    params.mode === 'email'
      ? { email: params.email || '', password: params.password }
      : { phone: params.phone || '', password: params.password };

  let { data: authData, error: authError } = await authClient.auth.signInWithPassword(credentials);

  const hasCustomUrlHeader = Boolean(
    reqHeaders?.['x-supabase-url'] || reqHeaders?.['X-Supabase-Url']
  );

  if (
    authError &&
    !hasCustomUrlHeader &&
    hasSupabaseServiceKey() &&
    /api key|apikey|invalid key|jwt|legacy|fetch failed/i.test(String(authError.message || ''))
  ) {
    const fallbackClient = createStatelessSupabaseAuthClient(true, reqHeaders);
    if (fallbackClient) {
      const adminAttempt = await fallbackClient.auth.signInWithPassword(credentials);
      authData = adminAttempt.data;
      authError = adminAttempt.error;
    }
  }

  if ((authError || !authData?.user) && params.mode === 'phone' && params.phone && tableClient) {
    const phoneLookup = await findSupabaseUserProfile(
      { mode: 'phone', phone: params.phone },
      tableClient
    );
    if (phoneLookup.profile?.email) {
      const emailAuthClient = createStatelessSupabaseAuthClient(false, reqHeaders) || authClient;
      const emailAttempt = await emailAuthClient.auth.signInWithPassword({
        email: String(phoneLookup.profile.email).trim().toLowerCase(),
        password: params.password,
      });
      authData = emailAttempt.data;
      authError = emailAttempt.error;
    }
  }

  if (authError || !authData?.user) {
    const authErrMsg = String(authError?.message || '').trim();
    if (/email logins are disabled|provider.*disabled|phone.*disabled/i.test(authErrMsg)) {
      if (profileMatchedButPasswordMismatch) {
        return {
          handled: true,
          ok: false,
          status: 401,
          error: 'Invalid phone number or password.',
        };
      }
      if (tableClient) {
        const existing = await findSupabaseUserProfile(
          {
            mode: 'phone',
            phone: params.phone,
          },
          tableClient
        );
        if (existing.found) {
          return {
            handled: true,
            ok: false,
            status: 401,
            error: 'Invalid phone number or password.',
          };
        }
      }
      return { handled: false };
    }
    if (/api key|apikey|invalid key|invalid jwt|legacy|fetch failed|enotfound|econnrefused|network|timeout/i.test(authErrMsg)) {
      return {
        handled: true,
        ok: false,
        status: 500,
        error: `Supabase Auth configuration error: ${authErrMsg}`,
      };
    }
    if (/rate limit|too many/i.test(authErrMsg)) {
      return {
        handled: true,
        ok: false,
        status: 429,
        error: 'Too many sign-in attempts. Please wait a minute and try again.',
      };
    }
    if (profileMatchedButPasswordMismatch) {
      return {
        handled: true,
        ok: false,
        status: 401,
        error: 'Invalid phone number or password.',
      };
    }
    if (tableClient) {
      const existing = await findSupabaseUserProfile(
        {
          mode: params.mode,
          phone: params.phone,
        },
        tableClient
      );
      if (existing.found) {
        return {
          handled: true,
          ok: false,
          status: 401,
          error: 'Invalid phone number or password.',
        };
      }
    }
    return { handled: false };
  }

  const profileClient =
    (!hasCustomUrlHeader && supabaseAdmin) ||
    (authData.session?.access_token
      ? createSupabaseUserScopedClient(authData.session.access_token, reqHeaders)
      : tableClient);

  if (!profileClient) {
    return {
      handled: true,
      ok: false,
      status: 500,
      error: 'Unable to verify user role profile in Supabase.',
    };
  }

  let profile: any = null;
  const { data: byAuth } = await profileClient
    .from('hms_user_profiles')
    .select('*')
    .eq('auth_user_id', authData.user.id)
    .maybeSingle();
  profile = byAuth || null;

  const verifiedEmail = String(params.email || authData.user.email || '').trim().toLowerCase();

  if (!profile) {
    const byIdentity = await findSupabaseUserProfile(
      {
        mode: verifiedEmail ? 'email' : params.mode,
        email: verifiedEmail || undefined,
        phone: params.phone,
      },
      profileClient
    );
    profile = byIdentity.profile;
  }

  const normalizedRole = normalizeUserRole(profile?.role);
  if (!profile || !normalizedRole) {
    return {
      handled: true,
      ok: false,
      status: 403,
      error: 'No authorized HMS role is assigned to this account. Contact your administrator.',
    };
  }

  if (isProfileInactive(profile.status)) {
    return {
      handled: true,
      ok: false,
      status: 403,
      error: 'Your user account is inactive. Contact your administrator.',
    };
  }

  let hospital: any | null = null;
  if (isHospitalScopedRole(normalizedRole)) {
    const resolvedHosp = await resolveSupabaseHospital(profileClient, profile.hospital_id ?? null);
    if (resolvedHosp.error) {
      return {
        handled: true,
        ok: false,
        status: resolvedHosp.status || 403,
        error: resolvedHosp.error,
      };
    }
    hospital = resolvedHosp.hospital;
  }

  const resolvedUser: StoredUser = {
    id: String(profile.id || `usr-supa-${verifiedEmail}`),
    authUserId: profile.auth_user_id || authData.user.id,
    name:
      String(profile.name || '').trim() ||
      authData.user.user_metadata?.name ||
      (verifiedEmail ? verifiedEmail.split('@')[0] : 'HMS User'),
    phone: String(profile.phone || authData.user.phone || '').trim(),
    email: String(profile.email || authData.user.email || '').trim().toLowerCase(),
    role: normalizedRole,
    hospitalId: profile.hospital_id ?? null,
    status: 'active',
    passwordHash: '',
    passwordSalt: '',
    createdAt: profile.created_at || new Date().toISOString(),
    updatedAt: profile.updated_at || new Date().toISOString(),
  };

  return {
    handled: true,
    ok: true,
    user: resolvedUser,
    hospital,
  };
}

async function requireAuth(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) {
  const resolved = resolveAuthSession(req);
  if (!resolved.user) {
    return res.status(resolved.errorStatus || 401).json({ error: resolved.errorMessage || 'Unauthorized' });
  }
  if (!isCsrfValidForCookieMutation(req)) {
    return res.status(403).json({ error: 'Cross-site mutation rejected.' });
  }

  // Re-verify active status in Supabase hms_user_profiles if authenticated via Supabase
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookies = parseCookies(req.headers.cookie);
  const token = bearerToken || cookies[SESSION_COOKIE_NAME] || '';
  const payload = verifySessionToken(token);
  const liveClient = resolveSupabaseClientFromHeaders(req.headers) || supabaseAdmin || supabasePublic;
  if (payload?.authSource === 'supabase' && liveClient) {
    try {
      let liveProfile: any = null;
      let liveErr: any = null;
      if (payload.uid && !String(payload.uid).startsWith('usr-supa-')) {
        const resById = await liveClient
          .from('hms_user_profiles')
          .select('*')
          .eq('id', payload.uid)
          .maybeSingle();
        liveProfile = resById.data;
        liveErr = resById.error;
      }
      if (!liveProfile && payload.phone) {
        const cleanLookupPhone = normalizePhoneNumber(payload.phone, '+91');
        if (cleanLookupPhone) {
          const resByPhone = await liveClient
            .from('hms_user_profiles')
            .select('*')
            .eq('phone_normalized', cleanLookupPhone)
            .limit(5);
          if (!resByPhone.error && Array.isArray(resByPhone.data) && resByPhone.data.length > 0) {
            liveProfile = resByPhone.data[0];
            liveErr = null;
          }
        }
      }
      if (!liveErr && liveProfile) {
        const liveRole = normalizeUserRole(liveProfile.role);
        if (isProfileInactive(liveProfile.status) || !liveRole) {
          return res.status(401).json({ error: 'Account is inactive or no longer authorized.' });
        }
        resolved.user.role = liveRole;
        resolved.user.hospitalId = liveProfile.hospital_id ?? null;
      }
    } catch {
      // keep verified token session if transient lookup fails
    }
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

async function hasAnyActiveAdminAccount(reqHeaders?: any): Promise<boolean> {
  if (ENV_ADMIN_PASSCODE) return true;
  const users = (db.users || []) as StoredUser[];
  if (users.some((u) => u.role === 'admin' && u.status === 'active')) {
    return true;
  }
  const client = resolveSupabaseClientFromHeaders(reqHeaders) || supabaseAdmin || supabasePublic;
  if (client) {
    try {
      const { data } = await client
        .from('hms_user_profiles')
        .select('*')
        .limit(100);
      if (
        Array.isArray(data) &&
        data.some((r) => normalizeUserRole(r?.role) === 'admin' && !isProfileInactive(r?.status))
      ) {
        return true;
      }
    } catch {
      // ignore transient Supabase check
    }
  }
  return false;
}

// Authentication & Session Endpoints
app.get('/api/auth/status', async (req, res) => {
  const resolved = resolveAuthSession(req);
  const supaClient = resolveSupabaseClientFromHeaders(req.headers) || supabasePublic || supabaseAdmin;
  const hasConfiguredAdmin = resolved.user ? true : await hasAnyActiveAdminAccount(req.headers);
  const publicSupabaseConfig = getPublicSupabaseConfig(req.headers);
  if (resolved.user) {
    return res.json({
      hasConfiguredAdmin,
      supabaseAuthEnabled: Boolean(supaClient),
      publicSupabaseConfig,
      authenticated: true,
      user: sanitizeUser(resolved.user),
      hospital: resolved.hospital ?? null,
    });
  }
  return res.json({
    hasConfiguredAdmin,
    supabaseAuthEnabled: Boolean(supaClient),
    publicSupabaseConfig,
    authenticated: false,
    user: null,
    hospital: null,
  });
});

app.post('/api/auth/supabase-config', (req, res) => {
  const rawUrl = String(req.body?.url || req.headers['x-supabase-url'] || '').trim();
  const rawAnonKey = String(req.body?.anonKey || req.headers['x-supabase-anon-key'] || '').trim();

  if (rawUrl && !isAllowedSupabaseUrl(rawUrl)) {
    return res.status(400).json({
      error: 'Please enter a valid HTTPS Supabase project URL (e.g. https://your-project.supabase.co).',
    });
  }

  if (!rawAnonKey || !isPublicSupabaseAnonKey(rawAnonKey)) {
    return res.status(400).json({
      error: 'Please enter a valid Supabase public Anon or Publishable key (do not use a secret service_role key).',
    });
  }

  persistPublicSupabaseConfig(rawUrl, rawAnonKey);
  const publicSupabaseConfig = getPublicSupabaseConfig(req.headers);
  return res.json({
    saved: true,
    publicSupabaseConfig,
  });
});

app.get('/api/auth/supabase-status', async (req, res) => {
  const ctx = resolveSupabaseStatusContext(req.headers);
  const alignment = inspectSupabaseUrlAlignment(req.headers);

  if (!ctx.url || !ctx.anonKey || !ctx.publicClient) {
    return res.json({
      connected: false,
      databaseConnected: false,
      authConnected: false,
      profilesReady: false,
      profileCheckStatus: 'not_run',
      authenticatedSession: false,
      projectRef: alignment.activeProjectRef || null,
      schema: 'public',
      projectAligned: alignment.aligned,
      mismatchedSources: alignment.mismatchedSources,
      schemaExposed: false,
      schemaCacheReady: null,
      publicSupabaseConfig: getPublicSupabaseConfig(req.headers),
      message:
        'Supabase is not connected (missing API key in server environment variables or Configure Keys).',
    });
  }

  // Step 1: Unauthenticated-safe Database, Auth & PostgREST public schema exposure checks
  let authConnected = false;
  let databaseConnected = false;
  let schemaExposed = true;
  let schemaCacheReady: boolean | null = null;
  let exposedSchemaError = '';
  let connectivityError = '';

  const baseUrl = ctx.url.replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  const isNewFormatKey =
    ctx.anonKey.startsWith('sb_publishable_') || ctx.anonKey.startsWith('sb_secret_');
  const authSettingsHeaders: Record<string, string> = {
    apikey: ctx.anonKey,
  };
  if (!isNewFormatKey) {
    authSettingsHeaders.Authorization = `Bearer ${ctx.anonKey}`;
  }

  try {
    const [authRes, restRootRes] = await Promise.all([
      fetch(`${baseUrl}/auth/v1/settings`, {
        method: 'GET',
        headers: authSettingsHeaders,
        signal: controller.signal,
      }),
      fetch(`${baseUrl}/rest/v1/`, {
        method: 'GET',
        headers: {
          apikey: ctx.anonKey,
          'Accept-Profile': 'public',
        },
        signal: controller.signal,
      }).catch(() => null),
    ]);

    if (authRes.ok) {
      authConnected = true;
      if (isPublicSupabaseAnonKey(ctx.anonKey)) {
        persistPublicSupabaseConfig(ctx.url, ctx.anonKey);
      }
    } else {
      const authBody = await authRes.text().catch(() => '');
      connectivityError =
        authRes.status === 401 || authRes.status === 403
          ? 'Invalid Supabase API key.'
          : `Supabase Auth returned HTTP ${authRes.status}${authBody ? `: ${authBody.slice(0, 120)}` : ''}`;
    }

    if (restRootRes) {
      const restText = await restRootRes.text().catch(() => '');
      let restJson: any = null;
      try {
        restJson = restText ? JSON.parse(restText) : null;
      } catch {
        restJson = null;
      }

      if (
        restJson?.code === 'PGRST106' ||
        /The schema must be one of the following/i.test(String(restJson?.message || restText))
      ) {
        schemaExposed = false;
        exposedSchemaError = String(
          restJson?.message || 'The "public" schema is not listed in PostgREST Exposed Schemas.'
        );
      } else if (restRootRes.ok && restJson && typeof restJson === 'object') {
        const defs = restJson.definitions || {};
        const paths = restJson.paths || {};
        if (Object.keys(defs).length > 0 || Object.keys(paths).length > 0) {
          const hasProfiles = Boolean(defs.hms_user_profiles || paths['/hms_user_profiles']);
          schemaCacheReady = hasProfiles;
        }
      }
    }
  } catch (err: any) {
    connectivityError =
      err?.name === 'AbortError'
        ? 'Timed out connecting to Supabase.'
        : `Unable to reach Supabase: ${err?.message || 'network error'}`;
  } finally {
    clearTimeout(timer);
  }

  if (!authConnected) {
    return res.json({
      connected: false,
      databaseConnected: false,
      authConnected: false,
      profilesReady: false,
      profileCheckStatus: 'not_run',
      authenticatedSession: false,
      projectRef: alignment.activeProjectRef || null,
      schema: 'public',
      projectAligned: alignment.aligned,
      mismatchedSources: alignment.mismatchedSources,
      schemaExposed,
      schemaCacheReady,
      message: `Supabase is not connected: ${connectivityError || 'Authentication service unreachable.'}`,
    });
  }

  if (!schemaExposed) {
    return res.json({
      connected: true,
      databaseConnected: false,
      authConnected,
      profilesReady: false,
      profileCheckStatus: 'error',
      authenticatedSession: false,
      projectRef: alignment.activeProjectRef || null,
      schema: 'public',
      projectAligned: alignment.aligned,
      mismatchedSources: alignment.mismatchedSources,
      schemaExposed: false,
      schemaCacheReady: false,
      message: `Supabase is connected (${alignment.activeProjectRef}), but "public" is not exposed in PostgREST API Settings (${exposedSchemaError}).`,
    });
  }

  try {
    const { error: dbPingErr } = await ctx.publicClient
      .schema('public')
      .from('hms_hospitals')
      .select('id', { count: 'exact', head: true });

    if (!dbPingErr) {
      databaseConnected = true;
    } else {
      const dbMsg = String(dbPingErr.message || '');
      if (
        dbPingErr.code === 'PGRST106' ||
        /The schema must be one of the following/i.test(dbMsg)
      ) {
        return res.json({
          connected: true,
          databaseConnected: false,
          authConnected,
          profilesReady: false,
          profileCheckStatus: 'error',
          authenticatedSession: false,
          projectRef: alignment.activeProjectRef || null,
          schema: 'public',
          projectAligned: alignment.aligned,
          mismatchedSources: alignment.mismatchedSources,
          schemaExposed: false,
          schemaCacheReady: false,
          message: `Supabase is connected (${alignment.activeProjectRef}), but schema "public" is not exposed in PostgREST (${dbMsg}).`,
        });
      }
      if (
        /invalid api key|apikey|jwt|unauthorized|fetch failed|enotfound|econnrefused|network|timeout|invalid url/i.test(
          dbMsg
        )
      ) {
        return res.json({
          connected: false,
          databaseConnected: false,
          authConnected,
          profilesReady: false,
          profileCheckStatus: 'not_run',
          authenticatedSession: false,
          projectRef: alignment.activeProjectRef || null,
          schema: 'public',
          projectAligned: alignment.aligned,
          mismatchedSources: alignment.mismatchedSources,
          schemaExposed,
          schemaCacheReady,
          message: `Supabase is not connected: ${dbMsg}`,
        });
      }
      // REST API responded cleanly even if table/schema permission restricted anon head query
      databaseConnected = true;
    }
  } catch (err: any) {
    return res.json({
      connected: false,
      databaseConnected: false,
      authConnected,
      profilesReady: false,
      profileCheckStatus: 'not_run',
      authenticatedSession: false,
      projectRef: alignment.activeProjectRef || null,
      schema: 'public',
      projectAligned: alignment.aligned,
      mismatchedSources: alignment.mismatchedSources,
      schemaExposed,
      schemaCacheReady,
      message: `Supabase database connection error: ${err?.message || 'unknown'}`,
    });
  }

  const mismatchWarning = !alignment.aligned
    ? ` Project mismatch detected (active backend: ${alignment.activeProjectRef}; mismatched: ${alignment.mismatchedSources.join(', ')}).`
    : '';

  const buildDiagnosticPayload = (overrides: Record<string, unknown>) => ({
    connected: true,
    databaseConnected,
    authConnected,
    projectRef: alignment.activeProjectRef || null,
    schema: 'public',
    projectAligned: alignment.aligned,
    mismatchedSources: alignment.mismatchedSources,
    schemaExposed,
    schemaCacheReady,
    ...overrides,
  });

  // Step 2: Authenticated user profile check (only runs with an authenticated session or server admin client)
  const rawUserToken = String(req.headers['x-supabase-access-token'] || '').trim();
  if (rawUserToken) {
    const userClient = createSupabaseUserScopedClient(rawUserToken, req.headers);
    if (userClient) {
      try {
        const { data: userData, error: userErr } = await userClient.auth.getUser(rawUserToken);
        if (!userErr && userData?.user) {
          const { data: byAuth, error: profErr } = await userClient
            .schema('public')
            .from('hms_user_profiles')
            .select('id, email, role, status')
            .eq('auth_user_id', userData.user.id)
            .maybeSingle();

          if (profErr) {
            const profMsg = String(profErr.message || '');
            const isCacheMiss =
              profErr.code === 'PGRST205' ||
              /Could not find the table .* in the schema cache/i.test(profMsg);
            return res.json(
              buildDiagnosticPayload({
                profilesReady: false,
                profileCheckStatus: 'error',
                authenticatedSession: true,
                schemaCacheReady: isCacheMiss ? false : schemaCacheReady,
                message: isCacheMiss
                  ? `Supabase is connected (${alignment.activeProjectRef}), but public.hms_user_profiles is missing from the PostgREST schema cache on this project.${mismatchWarning}`
                  : `Supabase is connected, but authenticated profile check failed: ${profMsg}${mismatchWarning}`,
              })
            );
          }

          schemaCacheReady = true;
          if (byAuth) {
            return res.json(
              buildDiagnosticPayload({
                profilesReady: alignment.aligned,
                profileCheckStatus: 'verified',
                authenticatedSession: true,
                schemaCacheReady: true,
                message: alignment.aligned
                  ? `Supabase is connected (${alignment.activeProjectRef}). Authenticated user profile verified.`
                  : `Authenticated user profile verified on ${alignment.activeProjectRef}, but environment/client URLs differ.${mismatchWarning}`,
              })
            );
          }

          return res.json(
            buildDiagnosticPayload({
              profilesReady: false,
              profileCheckStatus: 'missing_user_profile',
              authenticatedSession: true,
              schemaCacheReady: true,
              message:
                `Supabase is connected (${alignment.activeProjectRef}), but no matching row was found in hms_user_profiles for the signed-in user.${mismatchWarning}`,
            })
          );
        }
      } catch {
        // Fall through if provided browser token is stale/expired
      }
    }
  }

  const hmsSession = resolveAuthSession(req);
  if (hmsSession.user && ctx.adminClient) {
    try {
      const { data: sessionProfile, error: profErr } = await ctx.adminClient
        .schema('public')
        .from('hms_user_profiles')
        .select('id, status')
        .eq('id', hmsSession.user.id)
        .maybeSingle();

      if (!profErr && sessionProfile) {
        return res.json(
          buildDiagnosticPayload({
            profilesReady: alignment.aligned,
            profileCheckStatus: 'verified',
            authenticatedSession: true,
            schemaCacheReady: true,
            message: alignment.aligned
              ? `Supabase is connected (${alignment.activeProjectRef}). Authenticated user profile verified.`
              : `Authenticated user profile verified on ${alignment.activeProjectRef}, but environment/client URLs differ.${mismatchWarning}`,
          })
        );
      }
    } catch {
      // ignore transient error
    }
  }

  if (ctx.adminClient) {
    try {
      const { count: profileCount, error: profileErr } = await ctx.adminClient
        .schema('public')
        .from('hms_user_profiles')
        .select('id', { count: 'exact', head: true });

      if (profileErr) {
        const profMsg = String(profileErr.message || '');
        const isCacheMiss =
          profileErr.code === 'PGRST205' ||
          /Could not find the table .* in the schema cache/i.test(profMsg);
        return res.json(
          buildDiagnosticPayload({
            profilesReady: false,
            profileCheckStatus: 'error',
            authenticatedSession: false,
            schemaCacheReady: isCacheMiss ? false : schemaCacheReady,
            message: isCacheMiss
              ? `Supabase is connected (${alignment.activeProjectRef}), but PostgREST schema cache cannot find public.hms_user_profiles on this project.${mismatchWarning}`
              : `Supabase is connected (${alignment.activeProjectRef}), but hms_user_profiles check returned: ${profMsg}${mismatchWarning}`,
          })
        );
      }

      const count = profileCount ?? 0;
      if (count > 0) {
        return res.json(
          buildDiagnosticPayload({
            profilesReady: alignment.aligned,
            profileCheckStatus: 'verified',
            authenticatedSession: false,
            schemaCacheReady: true,
            message: alignment.aligned
              ? `Supabase is connected (${alignment.activeProjectRef}).`
              : `Supabase is connected (${alignment.activeProjectRef}), but frontend/backend project references differ.${mismatchWarning}`,
          })
        );
      }

      return res.json(
        buildDiagnosticPayload({
          profilesReady: false,
          profileCheckStatus: 'empty',
          authenticatedSession: false,
          schemaCacheReady: true,
          message: `Supabase is connected (${alignment.activeProjectRef}), but no user profile rows exist in hms_user_profiles.${mismatchWarning}`,
        })
      );
    } catch (err: any) {
      return res.json(
        buildDiagnosticPayload({
          profilesReady: false,
          profileCheckStatus: 'error',
          authenticatedSession: false,
          message: `Supabase is connected (${alignment.activeProjectRef}), but profile check failed: ${err?.message || 'unknown'}${mismatchWarning}`,
        })
      );
    }
  }

  if (schemaCacheReady === false) {
    return res.json(
      buildDiagnosticPayload({
        profilesReady: false,
        profileCheckStatus: 'error',
        authenticatedSession: false,
        schemaCacheReady: false,
        message: `Supabase is connected (${alignment.activeProjectRef}), but hms_user_profiles is not yet visible in the public PostgREST schema cache.${mismatchWarning}`,
      })
    );
  }

  // Standard unauthenticated login-screen check with anon key & RLS enabled:
  // Connectivity is verified without running an anonymous SELECT against RLS-protected hms_user_profiles.
  return res.json(
    buildDiagnosticPayload({
      profilesReady: alignment.aligned,
      profileCheckStatus: 'requires_auth',
      authenticatedSession: false,
      rlsProtected: true,
      message: alignment.aligned
        ? `Supabase database and Auth are connected (${alignment.activeProjectRef}). User profiles are protected by RLS and verified upon sign-in.`
        : `Supabase database and Auth are connected (${alignment.activeProjectRef}), but frontend/backend project references differ.${mismatchWarning}`,
    })
  );
});

app.post('/api/auth/login', async (req, res) => {
  const modeParam = req.body?.mode === 'email' || req.body?.mode === 'phone' ? req.body.mode : null;
  const countryCode = String(req.body?.countryCode || '+91').trim() || '+91';
  const rawPhone = String(req.body?.phone || req.body?.identifier || '').trim();
  const password = String(req.body?.password || '');

  if (modeParam === 'email' || req.body?.email || /[a-zA-Z@]/.test(rawPhone)) {
    return res.status(400).json({
      error: 'Email login is disabled. Please sign in with your registered phone number and password.',
    });
  }

  if (!rawPhone || !password) {
    return res.status(400).json({ error: 'Phone number and password are required.' });
  }

  if (!isValidPhoneNumber(rawPhone, countryCode)) {
    return res.status(400).json({ error: 'Please enter a valid phone number.' });
  }

  const users = (db.users || []) as StoredUser[];
  const cleanPhone = normalizePhoneNumber(rawPhone, countryCode);

  // 1. Primary Check: Local registered users (ensures newly added sales & reset accounts work reliably)
  const user = findUserByNormalizedPhone(users, cleanPhone, countryCode);
  if (user && verifyPassword(password, user.passwordHash, user.passwordSalt)) {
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
    const token = signSessionToken(user, 'local');
    setSessionCookie(req, res, token);
    return res.json({
      token,
      user: sanitizeUser(user),
      hospital,
    });
  }

  // 2. Fallback: Optional environment admin credentials if configured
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
        id: 'usr-admin-env-master',
        name: 'Master Admin',
        phone: cleanPhone,
        email: '',
        role: 'admin',
        hospitalId: null,
        status: 'active',
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: now,
        createdBy: 'Environment Admin',
        updatedAt: now,
      };
      users.push(adminUser);
      db.users = users as any;
      saveDb();
    }
    if (adminUser.status !== 'active') {
      return res.status(403).json({ error: 'This admin account has been deactivated.' });
    }
    const token = signSessionToken(adminUser, 'env_admin');
    setSessionCookie(req, res, token);
    return res.json({ token, user: sanitizeUser(adminUser), hospital: null });
  }

  // 3. Fallback: Supabase hms_user_profiles or Supabase Auth
  const supaPhoneResult = await authenticateWithSupabase(
    {
      mode: 'phone',
      phone: cleanPhone,
      password,
    },
    req.headers
  );
  if (supaPhoneResult.handled) {
    if (!supaPhoneResult.ok) {
      return res.status(supaPhoneResult.status).json({ error: supaPhoneResult.error });
    }
    const token = signSessionToken(supaPhoneResult.user, 'supabase');
    setSessionCookie(req, res, token);
    return res.json({
      token,
      user: sanitizeUser(supaPhoneResult.user),
      hospital: supaPhoneResult.hospital,
    });
  }

  return res.status(401).json({ error: 'Invalid phone number or password.' });
});

app.post('/api/auth/forgot-password', (_req, res) => {
  return res.status(400).json({
    error: 'Email password reset is disabled. Contact your Master Admin to reset your password.',
  });
});

app.post('/api/auth/reset-password', (_req, res) => {
  return res.status(400).json({
    error: 'Email password recovery is disabled. Contact your Master Admin to reset your password.',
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

// Supabase + Local User & Hospital Access Synchronization Helpers
async function syncHospitalToSupabase(hospital: any, reqHeaders?: any): Promise<{ error: any | null }> {
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client || !hospital?.id) return { error: null };
  try {
    const payload: Record<string, unknown> = {
      id: hospital.id,
      name: hospital.name,
      code: hospital.code || '',
      address: hospital.address || '',
      phone: hospital.phone || '',
      email: hospital.email || '',
      contact_person: hospital.contactPerson || '',
      status: hospital.status || 'active',
      created_at: hospital.createdAt || new Date().toISOString(),
      ...(hospital.area !== undefined ? { area: hospital.area || '' } : {}),
      ...(hospital.city !== undefined ? { city: hospital.city || '' } : {}),
      ...(hospital.pinCode !== undefined ? { pin_code: hospital.pinCode || '' } : {}),
      ...(hospital.landmark !== undefined ? { landmark: hospital.landmark || '' } : {}),
      ...(hospital.googleMapsUrl !== undefined ? { google_maps_url: hospital.googleMapsUrl || '' } : {}),
      ...(hospital.secondaryPhones !== undefined ? { secondary_phones: hospital.secondaryPhones } : {}),
      ...(hospital.timings !== undefined ? { timings: hospital.timings || '' } : {}),
      ...(hospital.operatingHours !== undefined ? { operating_hours: hospital.operatingHours } : {}),
      ...(hospital.logoUrl !== undefined ? { logo_url: hospital.logoUrl || '' } : {}),
    };

    for (let attempt = 0; attempt < 12; attempt++) {
      const res = await client
        .schema('public')
        .from('hms_hospitals')
        .upsert(payload, { onConflict: 'id' });
      if (!res.error) return { error: null };

      const msg = String(res.error.message || '');
      const missingColMatch =
        msg.match(/Could not find the ['"]([^'"]+)['"] column/i) ||
        msg.match(/column ['"]([^'"]+)['"] of relation/i) ||
        msg.match(/column (?:[a-z0-9_]+\.)?([a-z0-9_]+) does not exist/i);

      if (
        missingColMatch?.[1] &&
        missingColMatch[1] in payload &&
        missingColMatch[1] !== 'id' &&
        missingColMatch[1] !== 'name'
      ) {
        delete payload[missingColMatch[1]];
        continue;
      }

      return { error: res.error };
    }
    return { error: null };
  } catch (err: any) {
    return { error: err };
  }
}

async function upsertSupabaseUserProfileRow(
  client: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
  rowPayload: Record<string, unknown>
): Promise<{ error: any | null }> {
  const payload = { ...rowPayload };
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await client
      .schema('public')
      .from('hms_user_profiles')
      .upsert(payload, { onConflict: 'id' });
    if (!res.error) return { error: null };

    const msg = String(res.error.message || '');
    const missingColMatch =
      msg.match(/Could not find the ['"]([^'"]+)['"] column/i) ||
      msg.match(/column ['"]([^'"]+)['"] of relation/i) ||
      msg.match(/column (?:[a-z0-9_]+\.)?([a-z0-9_]+) does not exist/i);

    if (missingColMatch && missingColMatch[1] && missingColMatch[1] in payload) {
      delete payload[missingColMatch[1]];
      continue;
    }

    // Fallback when table lacks unique index on id or uses email as conflict target
    if (/no unique or exclusion constraint matching/i.test(msg)) {
      const insertRes = await client.schema('public').from('hms_user_profiles').insert(payload);
      return { error: insertRes.error || null };
    }

    return { error: res.error };
  }
  return { error: { message: 'Unable to match Supabase user profile schema.' } };
}

async function loadMergedUsers(reqHeaders?: any): Promise<StoredUser[]> {
  const localUsers = ((db.users || []) as StoredUser[]).map((u) => ({ ...u }));
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient: client } = resolveSupabaseTargetClients(reqHeaders);
  if (!client) return localUsers;

  try {
    const { data, error } = await client
      .schema('public')
      .from('hms_user_profiles')
      .select('*');

    if (error || !Array.isArray(data)) return localUsers;

    const merged = [...localUsers];
    for (const row of data) {
      const normalizedRole = normalizeUserRole(row?.role);
      if (!normalizedRole) continue;
      const rowEmail = String(row.email || '').trim().toLowerCase();
      const rowId = String(row.id || (rowEmail ? `usr-supa-${rowEmail}` : ''));
      if (!rowId) continue;
      const rowPhone = String(row.phone_normalized || row.phone || '').trim();
      const existingIdx = merged.findIndex(
        (u) =>
          u.id === rowId ||
          (rowEmail && (u.email || '').trim().toLowerCase() === rowEmail) ||
          (rowPhone && normalizePhoneNumber(u.phone || '', '+91') === normalizePhoneNumber(rowPhone, '+91'))
      );

      const supaUser: StoredUser = {
        id: rowId,
        authUserId: row.auth_user_id || null,
        name: String(row.name || rowEmail || rowPhone || 'Staff Member'),
        phone: rowPhone,
        email: rowEmail,
        role: normalizedRole,
        hospitalId: row.hospital_id ?? null,
        status: isProfileInactive(row.status) ? 'inactive' : 'active',
        passwordHash: existingIdx >= 0 ? merged[existingIdx].passwordHash : '',
        passwordSalt: existingIdx >= 0 ? merged[existingIdx].passwordSalt : '',
        createdAt: row.created_at || (existingIdx >= 0 ? merged[existingIdx].createdAt : new Date().toISOString()),
        createdBy: existingIdx >= 0 ? merged[existingIdx].createdBy : undefined,
        updatedAt: row.updated_at || new Date().toISOString(),
      };

      if (existingIdx >= 0) {
        merged[existingIdx] = { ...merged[existingIdx], ...supaUser };
      } else {
        merged.push(supaUser);
      }
    }
    return merged.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  } catch {
    return localUsers;
  }
}

function parsePositiveSurgeryCost(
  raw: unknown,
  fieldLabel = 'Surgery Cost (₹)'
): {
  valid: boolean;
  value: number | null;
  error?: string;
} {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { valid: false, value: null, error: `${fieldLabel} is required.` };
  }
  const cleaned = String(raw).trim().replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return {
      valid: false,
      value: null,
      error: `${fieldLabel} must be a valid positive numeric amount.`,
    };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) {
    return {
      valid: false,
      value: null,
      error: `${fieldLabel} must be a positive amount greater than 0.`,
    };
  }
  if (num > 100_000_000) {
    return {
      valid: false,
      value: null,
      error: `${fieldLabel} exceeds the maximum allowed amount.`,
    };
  }
  return { valid: true, value: Math.round(num * 100) / 100 };
}

function parseTreatmentPriceRange(
  minRaw: unknown,
  maxRaw: unknown
): {
  valid: boolean;
  minPrice: number | null;
  maxPrice: number | null;
  error?: string;
} {
  const minCheck = parsePositiveSurgeryCost(minRaw, 'Minimum Surgery Cost (₹)');
  if (!minCheck.valid || minCheck.value === null) {
    return { valid: false, minPrice: null, maxPrice: null, error: minCheck.error };
  }
  const maxCheck = parsePositiveSurgeryCost(maxRaw, 'Maximum Surgery Cost (₹)');
  if (!maxCheck.valid || maxCheck.value === null) {
    return { valid: false, minPrice: null, maxPrice: null, error: maxCheck.error };
  }
  if (minCheck.value > maxCheck.value) {
    return {
      valid: false,
      minPrice: null,
      maxPrice: null,
      error: 'Minimum surgery cost cannot be greater than maximum surgery cost.',
    };
  }
  return {
    valid: true,
    minPrice: minCheck.value,
    maxPrice: maxCheck.value,
  };
}

function getServerTreatmentPriceRange(
  treatment: any
): { minPrice: number; maxPrice: number } | null {
  if (!treatment || typeof treatment !== 'object') return null;
  const toPositive = (val: unknown): number | null => {
    if (val === undefined || val === null || String(val).trim() === '') return null;
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  };
  const explicitMin = toPositive(treatment.minPrice ?? treatment.min_price);
  const explicitMax = toPositive(treatment.maxPrice ?? treatment.max_price);
  const fallback =
    toPositive(treatment.surgeryCost ?? treatment.surgery_cost) ??
    toPositive(treatment.price);

  const minVal = explicitMin ?? fallback;
  const maxVal = explicitMax ?? explicitMin ?? fallback;
  if (minVal === null && maxVal === null) return null;
  const low = minVal ?? maxVal!;
  const high = maxVal ?? minVal!;
  return {
    minPrice: Math.min(low, high),
    maxPrice: Math.max(low, high),
  };
}

function getServerTreatmentSurgeryCost(treatment: any): number | null {
  if (!treatment || typeof treatment !== 'object') return null;
  const candidates = [
    treatment.minPrice,
    treatment.min_price,
    treatment.surgeryCost,
    treatment.surgery_cost,
    treatment.price,
    treatment.maxPrice,
    treatment.max_price,
  ];
  for (const candidate of candidates) {
    if (candidate !== undefined && candidate !== null && String(candidate).trim() !== '') {
      const n = Number(candidate);
      if (Number.isFinite(n) && n > 0) {
        return Math.round(n * 100) / 100;
      }
    }
  }
  return null;
}

function resolveServerHospitalTreatmentMatch(
  hospital: any,
  selectedTreatmentValue: string
): { treatment: any; surgeryCost: number | null } | null {
  const cleanVal = String(selectedTreatmentValue || '').trim().toLowerCase();
  if (!hospital || !cleanVal || !Array.isArray(hospital.treatments)) return null;
  const scoped = hospital.treatments.filter(
    (t: any) =>
      Boolean(t && String(t.name || '').trim()) &&
      (!t.hospitalId || t.hospitalId === hospital.id)
  );
  if (scoped.length === 0) return null;

  const nameCounts = new Map<string, number>();
  for (const t of scoped) {
    const key = String(t.name || '').trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
  }

  let matched = scoped.find((t: any) => {
    const cleanName = String(t.name || '').trim();
    const cleanDept = String(t.department || '').trim();
    const isDup = (nameCounts.get(cleanName.toLowerCase()) || 0) > 1;
    const optionVal = isDup && cleanDept ? `${cleanName} (${cleanDept})` : cleanName;
    return optionVal.toLowerCase() === cleanVal;
  });

  if (!matched) {
    matched = scoped.find(
      (t: any) => String(t.name || '').trim().toLowerCase() === cleanVal
    );
  }

  if (!matched) return null;
  return {
    treatment: matched,
    surgeryCost: getServerTreatmentSurgeryCost(matched),
  };
}

function encodeTreatmentDescriptionWithRange(
  cleanDescription: string,
  minPrice?: number,
  maxPrice?: number
): string {
  const base = String(cleanDescription || '').replace(/\s*\[HMS_RANGE:\d+(?:\.\d+)?:\d+(?:\.\d+)?\]\s*$/i, '').trim();
  const minVal = typeof minPrice === 'number' && Number.isFinite(minPrice) && minPrice >= 0 ? minPrice : null;
  const maxVal = typeof maxPrice === 'number' && Number.isFinite(maxPrice) && maxPrice >= 0 ? maxPrice : null;
  if (minVal !== null && maxVal !== null && (minVal > 0 || maxVal > 0)) {
    const low = Math.min(minVal, maxVal);
    const high = Math.max(minVal, maxVal);
    return `${base}${base ? ' ' : ''}[HMS_RANGE:${low}:${high}]`;
  }
  return base;
}

function decodeTreatmentDescriptionAndRange(
  rawDescription: unknown,
  rawPrice: unknown,
  rawMinPrice?: unknown,
  rawMaxPrice?: unknown,
  rawSurgeryCost?: unknown
): { description: string; surgeryCost: number; price: number; minPrice: number; maxPrice: number } {
  const rawDescStr = String(rawDescription || '').trim();
  const tagMatch = rawDescStr.match(/\[HMS_RANGE:(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)\]\s*$/i);
  const cleanDescription = rawDescStr.replace(/\s*\[HMS_RANGE:\d+(?:\.\d+)?:\d+(?:\.\d+)?\]\s*$/i, '').trim();

  const explicitSurgeryCost =
    rawSurgeryCost != null && String(rawSurgeryCost).trim() !== '' && Number.isFinite(Number(rawSurgeryCost)) && Number(rawSurgeryCost) > 0
      ? Math.round(Number(rawSurgeryCost) * 100) / 100
      : 0;
  const basePrice =
    rawPrice != null && String(rawPrice).trim() !== '' && Number.isFinite(Number(rawPrice)) && Number(rawPrice) >= 0
      ? Math.round(Number(rawPrice) * 100) / 100
      : 0;
  const primaryCost = explicitSurgeryCost > 0 ? explicitSurgeryCost : basePrice;

  const tagMin = tagMatch ? Math.round(Number(tagMatch[1]) * 100) / 100 : 0;
  const tagMax = tagMatch ? Math.round(Number(tagMatch[2]) * 100) / 100 : 0;

  let minPrice =
    rawMinPrice != null && Number.isFinite(Number(rawMinPrice)) && Number(rawMinPrice) > 0
      ? Math.round(Number(rawMinPrice) * 100) / 100
      : tagMin > 0
        ? tagMin
        : primaryCost;
  let maxPrice =
    rawMaxPrice != null && Number.isFinite(Number(rawMaxPrice)) && Number(rawMaxPrice) > 0
      ? Math.round(Number(rawMaxPrice) * 100) / 100
      : tagMax > 0
        ? tagMax
        : minPrice || primaryCost;

  if (minPrice > maxPrice && maxPrice > 0) {
    const tmp = minPrice;
    minPrice = maxPrice;
    maxPrice = tmp;
  } else if (maxPrice < minPrice) {
    maxPrice = minPrice;
  }
  const effectivePrice = primaryCost > 0 ? primaryCost : minPrice;

  return {
    description: cleanDescription,
    surgeryCost: effectivePrice,
    price: effectivePrice,
    minPrice: minPrice || effectivePrice,
    maxPrice: maxPrice || effectivePrice,
  };
}

async function loadMergedHospitals(reqHeaders?: any): Promise<any[]> {
  const localHospitals = ((db.hospitals || []) as any[]).map((h) => ({ ...h }));
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client) return localHospitals;

  try {
    const { data, error } = await client
      .schema('public')
      .from('hms_hospitals')
      .select('*');

    if (error || !Array.isArray(data)) return localHospitals;

    let treatmentsByHosp = new Map<string, any[]>();
    let trtQuerySucceeded = false;
    try {
      const { data: trtRows, error: trtError } = await client
        .schema('public')
        .from('hms_hospital_treatments')
        .select('*');
      if (!trtError && Array.isArray(trtRows)) {
        trtQuerySucceeded = true;
        for (const tr of trtRows) {
          if (!tr || !tr.hospital_id) continue;
          const hid = String(tr.hospital_id).trim();
          const list = treatmentsByHosp.get(hid) || [];
          const decoded = decodeTreatmentDescriptionAndRange(
            tr.description,
            tr.price,
            tr.min_price ?? tr.minPrice,
            tr.max_price ?? tr.maxPrice,
            tr.surgery_cost ?? tr.surgeryCost
          );
          list.push({
            id: String(tr.id || ''),
            hospitalId: hid,
            name: String(tr.name || '').trim(),
            department: String(tr.department || 'General Surgery').trim(),
            description: decoded.description,
            surgeryCost: decoded.surgeryCost,
            price: decoded.price,
            minPrice: decoded.minPrice,
            maxPrice: decoded.maxPrice,
          });
          treatmentsByHosp.set(hid, list);
        }
      }
    } catch {
      // Non-blocking fallback
    }

    const merged = [...localHospitals];
    for (const row of data) {
      const rowId = String(row.id || '').trim();
      if (!rowId) continue;
      const rowName = String(row.name || '').trim();
      const existingIdx = merged.findIndex(
        (h) => h.id === rowId || (rowName && h.name.toLowerCase() === rowName.toLowerCase())
      );

      const remoteTrts = treatmentsByHosp.get(rowId) || [];
      const localTrts = existingIdx >= 0 && Array.isArray(merged[existingIdx].treatments) ? merged[existingIdx].treatments : [];
      let mergedTrts: any[];
      if (trtQuerySucceeded && isValidUuid(rowId)) {
        mergedTrts = remoteTrts.map((rt: any) => {
          const localMatch = localTrts.find(
            (lt: any) =>
              lt.id === rt.id ||
              (String(lt.name || '').toLowerCase() === String(rt.name || '').toLowerCase() &&
                String(lt.department || '').toLowerCase() === String(rt.department || '').toLowerCase())
          );
          const remoteRange = getServerTreatmentPriceRange(rt);
          const localRange = getServerTreatmentPriceRange(localMatch);
          if (remoteRange === null && localRange !== null) {
            return {
              ...rt,
              surgeryCost: localRange.minPrice,
              price: localRange.minPrice,
              minPrice: localRange.minPrice,
              maxPrice: localRange.maxPrice,
            };
          }
          return rt;
        });
      } else {
        mergedTrts = [...localTrts];
        for (const rt of remoteTrts) {
          const tIdx = mergedTrts.findIndex(
            (lt: any) => lt.id === rt.id || (lt.name.toLowerCase() === rt.name.toLowerCase() && lt.department.toLowerCase() === rt.department.toLowerCase())
          );
          if (tIdx >= 0) {
            mergedTrts[tIdx] = { ...mergedTrts[tIdx], ...rt };
          } else {
            mergedTrts.push(rt);
          }
        }
      }

      const rowSecondaryPhones = Array.isArray(row.secondary_phones)
        ? row.secondary_phones.map((p: any) => String(p || '').trim()).filter(Boolean)
        : Array.isArray(row.secondaryPhones)
          ? row.secondaryPhones.map((p: any) => String(p || '').trim()).filter(Boolean)
          : undefined;
      const rowOperatingHours =
        row.operating_hours && typeof row.operating_hours === 'object'
          ? row.operating_hours
          : row.operatingHours && typeof row.operatingHours === 'object'
            ? row.operatingHours
            : undefined;
      const rowLogoUrl =
        typeof row.logo_url === 'string' && row.logo_url.trim()
          ? row.logo_url.trim()
          : typeof row.logoUrl === 'string' && row.logoUrl.trim()
            ? row.logoUrl.trim()
            : undefined;

      const supaHospital = {
        id: rowId,
        name: rowName || 'Hospital Facility',
        code: String(row.code || (rowName ? rowName.slice(0, 3).toUpperCase() : 'HSP')),
        address: String(row.address || ''),
        phone: String(row.phone || ''),
        email: String(row.email || ''),
        contactPerson: String(row.contact_person || row.contactPerson || ''),
        status: String(row.status || 'active'),
        ...(row.area ? { area: String(row.area) } : {}),
        ...(row.city ? { city: String(row.city) } : {}),
        ...(row.pin_code || row.pinCode ? { pinCode: String(row.pin_code || row.pinCode) } : {}),
        ...(row.landmark ? { landmark: String(row.landmark) } : {}),
        ...(row.google_maps_url || row.googleMapsUrl
          ? { googleMapsUrl: String(row.google_maps_url || row.googleMapsUrl) }
          : {}),
        ...(rowSecondaryPhones ? { secondaryPhones: rowSecondaryPhones } : {}),
        ...(row.timings ? { timings: String(row.timings) } : {}),
        ...(rowOperatingHours ? { operatingHours: rowOperatingHours } : {}),
        ...(rowLogoUrl ? { logoUrl: rowLogoUrl } : {}),
        treatments: mergedTrts,
        createdAt: row.created_at || row.createdAt || (existingIdx >= 0 ? merged[existingIdx].createdAt : new Date().toISOString()),
      };

      if (existingIdx >= 0) {
        merged[existingIdx] = { ...merged[existingIdx], ...supaHospital };
      } else {
        merged.push(supaHospital);
      }
    }
    const sorted = merged.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    db.hospitals = sorted as any;
    return sorted;
  } catch {
    return localHospitals;
  }
}

async function syncTreatmentToSupabase(
  treatment: any,
  reqHeaders?: any
): Promise<{ error: any | null }> {
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client || !treatment?.hospitalId) return { error: null };

  try {
    const hospId = String(treatment.hospitalId).trim();
    if (!isValidUuid(hospId)) return { error: null };

    const rawId = String(treatment.id || '').trim();
    const trtId = isValidUuid(rawId) ? rawId : crypto.randomUUID();
    treatment.id = trtId;

    const resolvedRange = getServerTreatmentPriceRange(treatment);
    const minVal = resolvedRange?.minPrice ?? 0;
    const maxVal = resolvedRange?.maxPrice ?? minVal;
    const costVal =
      minVal > 0
        ? minVal
        : (getServerTreatmentSurgeryCost(treatment) ??
          (treatment.price != null && Number.isFinite(Number(treatment.price))
            ? Math.round(Number(treatment.price) * 100) / 100
            : 0));

    const encodedDescription = encodeTreatmentDescriptionWithRange('', minVal, maxVal);

    const payload: Record<string, unknown> = {
      id: trtId,
      hospital_id: hospId,
      name: String(treatment.name || '').trim(),
      department: String(treatment.department || 'General Surgery').trim(),
      description: encodedDescription,
      price: costVal,
      surgery_cost: costVal,
      min_price: minVal,
      max_price: maxVal,
      updated_at: new Date().toISOString(),
    };

    let hospitalSyncedForFk = false;
    for (let attempt = 0; attempt < 8; attempt++) {
      const { error } = await client
        .schema('public')
        .from('hms_hospital_treatments')
        .upsert(payload, { onConflict: 'id' });

      if (!error) {
        return { error: null };
      }

      const code = String(error.code || '');
      const msg = String(error.message || '');

      // Foreign key missing hospital in Supabase: sync parent hospital first and retry once
      if (code === '23503' && !hospitalSyncedForFk) {
        hospitalSyncedForFk = true;
        const localHosp = (db.hospitals || []).find((h: any) => h && h.id === hospId);
        if (localHosp) {
          await syncHospitalToSupabase(localHosp, reqHeaders);
          continue;
        }
      }

      // Column not yet migrated in Supabase (e.g. surgery_cost or updated_at): strip missing column & retry
      const missingColMatch =
        msg.match(/Could not find the ['"]([^'"]+)['"] column/i) ||
        msg.match(/column ['"]([^'"]+)['"] of relation/i) ||
        msg.match(/column (?:[a-z0-9_]+\.)?([a-z0-9_]+) does not exist/i);
      if (
        (code === '42703' || code === 'PGRST204' || missingColMatch) &&
        missingColMatch?.[1] &&
        missingColMatch[1] in payload &&
        missingColMatch[1] !== 'price' &&
        missingColMatch[1] !== 'name'
      ) {
        delete payload[missingColMatch[1]];
        continue;
      }

      return { error };
    }

    return { error: null };
  } catch (err: any) {
    return { error: err };
  }
}

async function deleteTreatmentFromSupabase(
  treatmentId: string,
  hospitalId: string,
  reqHeaders?: any
): Promise<{ error: any | null }> {
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client || !isValidUuid(treatmentId)) return { error: null };
  try {
    let query = client
      .schema('public')
      .from('hms_hospital_treatments')
      .delete()
      .eq('id', treatmentId);
    if (isValidUuid(hospitalId)) {
      query = query.eq('hospital_id', hospitalId);
    }
    const { error } = await query;
    return { error: error || null };
  } catch (err: any) {
    return { error: err };
  }
}

async function loadMergedDoctors(reqHeaders?: any): Promise<any[]> {
  const localDoctors = ((db.doctors || []) as any[]).map((d) => ({ ...d }));
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client) return localDoctors;

  try {
    const { data, error } = await client
      .schema('public')
      .from('hms_doctors')
      .select('*');

    if (error || !Array.isArray(data)) return localDoctors;

    const schedulesByDoc = new Map<string, any[]>();
    const docsWithAnyScheduleRow = new Set<string>();
    let schedQuerySucceeded = false;
    try {
      const { data: schedRows, error: schedError } = await client
        .schema('public')
        .from('hms_doctor_schedules')
        .select('*');
      if (!schedError && Array.isArray(schedRows)) {
        schedQuerySucceeded = true;
        for (const sr of schedRows) {
          if (!sr || !sr.doctor_id) continue;
          const did = String(sr.doctor_id).trim();
          docsWithAnyScheduleRow.add(did);
          if (sr.is_active === false) continue;
          const normDay = normalizeWeekdayShort(sr.day_of_week || sr.day || '');
          const normStart = normalizeTimeStr12h(sr.start_time || sr.startTime || '');
          const normEnd = normalizeTimeStr12h(sr.end_time || sr.endTime || '');
          if (!normDay || !normStart || !normEnd) continue;

          const rawDur = Number(
            sr.slot_duration ?? sr.consultation_duration ?? sr.interval_minutes ?? sr.slotDuration
          );
          const rawBreakStart = sr.break_start || sr.breakStart || '';
          const rawBreakEnd = sr.break_end || sr.breakEnd || '';
          const normBreakStart = rawBreakStart ? normalizeTimeStr12h(rawBreakStart) : '';
          const normBreakEnd = rawBreakEnd ? normalizeTimeStr12h(rawBreakEnd) : '';

          const list = schedulesByDoc.get(did) || [];
          list.push({
            id: String(sr.id || ''),
            day: normDay,
            startTime: normStart,
            endTime: normEnd,
            ...(Number.isFinite(rawDur) && rawDur >= 5 && rawDur <= 240
              ? { slotDuration: Math.round(rawDur) }
              : {}),
            ...(normBreakStart ? { breakStart: normBreakStart } : {}),
            ...(normBreakEnd ? { breakEnd: normBreakEnd } : {}),
          });
          schedulesByDoc.set(did, list);
        }
      }
    } catch {
      // Non-blocking fallback
    }

    const leavesByDoc = new Map<string, any[]>();
    let leaveQuerySucceeded = false;
    try {
      const { data: leaveRows, error: leaveError } = await client
        .schema('public')
        .from('hms_doctor_long_leaves')
        .select('*');
      if (!leaveError && Array.isArray(leaveRows)) {
        leaveQuerySucceeded = true;
        for (const lr of leaveRows) {
          if (!lr || !lr.doctor_id) continue;
          const did = String(lr.doctor_id).trim();
          const list = leavesByDoc.get(did) || [];
          list.push({
            id: String(lr.id || ''),
            startDate: lr.start_date ? String(lr.start_date).slice(0, 10) : '',
            endDate: lr.end_date ? String(lr.end_date).slice(0, 10) : '',
            reason: String(lr.reason || '').trim(),
          });
          leavesByDoc.set(did, list);
        }
      }
    } catch {
      // Non-blocking fallback
    }

    const merged = [...localDoctors];
    for (const row of data) {
      const rowId = String(row.id || '').trim();
      if (!rowId) continue;
      const rowName = String(row.name || '').trim();
      const existingIdx = merged.findIndex(
        (d) => d.id === rowId || (rowName && d.name.toLowerCase() === rowName.toLowerCase() && d.hospitalId === String(row.hospital_id || ''))
      );

      const remoteSchedules = schedulesByDoc.get(rowId);
      const remoteLeaves = leavesByDoc.get(rowId);

      const docSlotDurationRaw = Number(
        row.slot_duration ?? row.consultation_duration ?? row.interval_minutes
      );
      const docBreakStart = row.break_start ? normalizeTimeStr12h(row.break_start) : '';
      const docBreakEnd = row.break_end ? normalizeTimeStr12h(row.break_end) : '';

      const fallbackWorkingDaysRaw = Array.isArray(row.working_days)
        ? row.working_days
        : typeof row.working_days === 'string' && row.working_days.trim()
          ? row.working_days.split(',').map((s: string) => s.trim())
          : [];
      const docStart = row.start_time ? normalizeTimeStr12h(row.start_time) : '';
      const docEnd = row.end_time ? normalizeTimeStr12h(row.end_time) : '';
      const docLevelSchedules =
        fallbackWorkingDaysRaw.length > 0 && docStart && docEnd
          ? fallbackWorkingDaysRaw
              .map((wd: string) => normalizeWeekdayShort(wd))
              .filter((wd: string | null): wd is string => Boolean(wd))
              .map((wd: string) => ({
                id: `doc-${rowId}-${wd.toLowerCase()}`,
                day: wd,
                startTime: docStart,
                endTime: docEnd,
              }))
          : [];

      const hasExplicitEmptySchedule =
        schedQuerySucceeded &&
        (docsWithAnyScheduleRow.has(rowId) || Boolean(row.availability_updated_at));

      const rawSpec = String(row.specialization || '').trim();
      const docMetaMatch = rawSpec.match(/\[HMS_DOC_META:([^\]]+)\]\s*$/i);
      const cleanSpec = rawSpec.replace(/\s*\[HMS_DOC_META:[^\]]+\]\s*$/i, '').trim();
      let decodedTreatments: string[] | undefined;
      let decodedMinCost: number | undefined;
      let decodedMaxCost: number | undefined;
      if (docMetaMatch && docMetaMatch[1]) {
        try {
          const parsedMeta = JSON.parse(Buffer.from(docMetaMatch[1], 'base64url').toString('utf8'));
          if (Array.isArray(parsedMeta.t)) {
            decodedTreatments = parsedMeta.t.map((x: unknown) => String(x || '').trim()).filter(Boolean);
          }
          if (typeof parsedMeta.min === 'number' && parsedMeta.min >= 0) decodedMinCost = parsedMeta.min;
          if (typeof parsedMeta.max === 'number' && parsedMeta.max >= 0) decodedMaxCost = parsedMeta.max;
        } catch {
          // ignore malformed meta tag
        }
      }
      if (!decodedTreatments && Array.isArray(row.treatments)) {
        decodedTreatments = row.treatments.map((x: unknown) => String(x || '').trim()).filter(Boolean);
      }

      const supaDoc: any = {
        id: rowId,
        hospitalId: String(row.hospital_id || row.hospitalId || ''),
        name: rowName || 'Doctor',
        department: String(row.department || 'General'),
        specialization: cleanSpec,
        phone: String(row.phone || ''),
        ...(decodedTreatments ? { treatments: decodedTreatments } : {}),
        ...(decodedMinCost !== undefined ? { minSurgeryCost: decodedMinCost } : {}),
        ...(decodedMaxCost !== undefined ? { maxSurgeryCost: decodedMaxCost } : {}),
        ...(row.availability_status ? { availabilityStatus: String(row.availability_status) } : {}),
        ...(Number.isFinite(docSlotDurationRaw) &&
        docSlotDurationRaw >= 5 &&
        docSlotDurationRaw <= 240
          ? { slotDuration: Math.round(docSlotDurationRaw) }
          : {}),
        ...(docBreakStart ? { breakStart: docBreakStart } : {}),
        ...(docBreakEnd ? { breakEnd: docBreakEnd } : {}),
        ...(remoteSchedules && remoteSchedules.length > 0
          ? { availability: remoteSchedules }
          : docLevelSchedules.length > 0
            ? { availability: docLevelSchedules }
            : hasExplicitEmptySchedule
              ? { availability: [] }
              : {}),
        ...(leaveQuerySucceeded && isValidUuid(rowId)
          ? { longLeaves: remoteLeaves || [] }
          : remoteLeaves && remoteLeaves.length > 0
            ? { longLeaves: remoteLeaves }
            : {}),
      };

      if (existingIdx >= 0) {
        merged[existingIdx] = { ...merged[existingIdx], ...supaDoc };
      } else {
        merged.push(supaDoc);
      }
    }
    db.doctors = merged as any;
    return merged;
  } catch {
    return localDoctors;
  }
}

async function syncDoctorAvailabilityToSupabase(doctor: any, reqHeaders?: any): Promise<void> {
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client || !doctor?.id || !isValidUuid(String(doctor.id))) return;

  const docId = String(doctor.id).trim();
  try {
    await client.schema('public').from('hms_doctors').update({
      availability_status: doctor.availabilityStatus || 'Available',
      availability_updated_at: doctor.availabilityUpdatedAt || new Date().toISOString(),
    }).eq('id', docId);
  } catch {
    // Non-blocking
  }

  try {
    await client.schema('public').from('hms_doctor_schedules').delete().eq('doctor_id', docId);
    if (Array.isArray(doctor.availability) && doctor.availability.length > 0) {
      const schedPayload = doctor.availability.map((s: any) => {
        const sid = isValidUuid(String(s.id || '')) ? String(s.id) : crypto.randomUUID();
        s.id = sid;
        return {
          id: sid,
          doctor_id: docId,
          day_of_week: String(s.day || ''),
          start_time: String(s.startTime || ''),
          end_time: String(s.endTime || ''),
          is_active: true,
        };
      });
      await client.schema('public').from('hms_doctor_schedules').insert(schedPayload);
    }
  } catch {
    // Non-blocking
  }

  try {
    await client.schema('public').from('hms_doctor_long_leaves').delete().eq('doctor_id', docId);
    if (Array.isArray(doctor.longLeaves) && doctor.longLeaves.length > 0) {
      const leavePayload = doctor.longLeaves.map((l: any) => {
        const lid = isValidUuid(String(l.id || '')) ? String(l.id) : crypto.randomUUID();
        l.id = lid;
        return {
          id: lid,
          doctor_id: docId,
          start_date: String(l.startDate || '').slice(0, 10),
          end_date: String(l.endDate || '').slice(0, 10),
          reason: String(l.reason || ''),
        };
      });
      await client.schema('public').from('hms_doctor_long_leaves').insert(leavePayload);
    }
  } catch {
    // Non-blocking
  }
}

function isValidUuid(val: unknown): boolean {
  return (
    typeof val === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val.trim())
  );
}

async function syncDoctorToSupabase(doctor: any, reqHeaders?: any): Promise<{ error: any | null }> {
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client || !doctor?.id) return { error: null };
  try {
    const rawId = String(doctor.id || '').trim();
    const cleanId = rawId.startsWith('doc-') ? rawId.slice(4) : rawId;
    const docId = isValidUuid(cleanId) ? cleanId : (isValidUuid(rawId) ? rawId : null);
    if (!docId) {
      // Non-UUID doctor record, skip remote DB sync to prevent invalid UUID syntax error
      return { error: null };
    }

    const rawHospId = String(doctor.hospitalId || '').trim();
    const cleanHospId = rawHospId.startsWith('hosp-') ? rawHospId.slice(5) : rawHospId;
    const hospId = isValidUuid(cleanHospId) ? cleanHospId : (isValidUuid(rawHospId) ? rawHospId : null);

    const cleanSpec = String(doctor.specialization || '').replace(/\s*\[HMS_DOC_META:[^\]]+\]\s*$/i, '').trim();
    const hasMeta =
      (Array.isArray(doctor.treatments) && doctor.treatments.length > 0) ||
      (typeof doctor.minSurgeryCost === 'number' && doctor.minSurgeryCost > 0) ||
      (typeof doctor.maxSurgeryCost === 'number' && doctor.maxSurgeryCost > 0);
    const encodedSpec = hasMeta
      ? `${cleanSpec}${cleanSpec ? ' ' : ''}[HMS_DOC_META:${Buffer.from(
          JSON.stringify({
            ...(Array.isArray(doctor.treatments) && doctor.treatments.length > 0 ? { t: doctor.treatments } : {}),
            ...(typeof doctor.minSurgeryCost === 'number' && doctor.minSurgeryCost > 0 ? { min: doctor.minSurgeryCost } : {}),
            ...(typeof doctor.maxSurgeryCost === 'number' && doctor.maxSurgeryCost > 0 ? { max: doctor.maxSurgeryCost } : {}),
          }),
          'utf8'
        ).toString('base64url')}]`
      : cleanSpec;

    const res = await client
      .schema('public')
      .from('hms_doctors')
      .upsert(
        {
          id: docId,
          hospital_id: hospId,
          name: doctor.name,
          department: doctor.department || '',
          specialization: encodedSpec,
          phone: doctor.phone || '',
        },
        { onConflict: 'id' }
      );
    if (res.error) {
      const msg = String(res.error.message || '');
      const code = String(res.error.code || '');
      if (code === 'PGRST205' || /relation "public\.hms_doctors" does not exist|Could not find the table/i.test(msg)) {
        return { error: null };
      }
      return { error: res.error };
    }
    return { error: null };
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (/relation .* does not exist|Could not find the table/i.test(msg)) {
      return { error: null };
    }
    return { error: err };
  }
}

function normalizeAppointmentStatus(val: unknown): string {
  const raw = String(val || '').trim();
  if (!raw) return 'Scheduled';
  const lower = raw.toLowerCase();
  if (lower === 'scheduled') return 'Scheduled';
  if (lower === 'arrived') return 'Arrived';
  if (lower === 'not arrived') return 'Not Arrived';
  if (lower === 'no show' || lower === 'no-show') return 'No Show';
  if (lower === 'follow up' || lower === 'follow-up') return 'Follow Up';
  if (lower === 'medication done') return 'Medication Done';
  if (lower === 'package proposal' || lower === 'package done') return 'Package Proposal';
  if (lower === 'surgery recommended') return 'Surgery Recommended';
  if (lower === 'surgery scheduled') return 'Surgery Scheduled';
  if (lower === 'follow-up surgery') return 'Follow-Up Surgery';
  if (lower === 'surgery lost') return 'Surgery Lost';
  if (lower === 'surgery completed') return 'Surgery Completed';
  if (lower === 'surgery cancelled') return 'Surgery Cancelled';
  if (lower === 'cancelled') return 'Cancelled';
  if (lower === 'revisit') return 'Revisit';
  return raw;
}

function isPostScheduledClinicalStatus(status: unknown): boolean {
  const normalized = normalizeAppointmentStatus(status);
  return (
    normalized !== 'Scheduled' &&
    normalized !== 'Not Arrived' &&
    normalized !== 'No Show' &&
    normalized !== 'Cancelled' &&
    normalized !== 'Revisit'
  );
}

function resolveMergedAppointmentStatus(hmsRow: any, himasRow: any): string {
  const hmsStatus = hmsRow?.status ? normalizeAppointmentStatus(hmsRow.status) : '';
  const himasStatus = himasRow?.booking_status ? normalizeAppointmentStatus(himasRow.booking_status) : '';
  const historyArr = Array.isArray(himasRow?.status_history) ? himasRow.status_history : [];
  const latestHistoryEntry = historyArr.length > 0 ? historyArr[historyArr.length - 1] : null;
  const latestHistoryStatus = latestHistoryEntry?.status
    ? normalizeAppointmentStatus(latestHistoryEntry.status)
    : '';

  // 1. Preserve Surgery Lost and Surgery Recommended from hms_appointments so trigger fallbacks cannot overwrite them.
  if (hmsStatus === 'Surgery Lost') {
    return 'Surgery Lost';
  }
  if (hmsStatus === 'Surgery Recommended') {
    return 'Surgery Recommended';
  }
  if (
    latestHistoryStatus === 'Surgery Recommended' &&
    (!hmsStatus || hmsStatus === 'Follow Up' || hmsStatus === 'Scheduled')
  ) {
    return 'Surgery Recommended';
  }

  // 2. If hms_appointments has a post-scheduled clinical stage while himas_appointments is still on initial Scheduled
  if (hmsStatus && hmsStatus !== 'Scheduled' && (!himasStatus || himasStatus === 'Scheduled') && historyArr.length <= 1) {
    return hmsStatus;
  }

  // 3. Prefer latest status recorded in status_history ONLY when hmsStatus is missing or matches the fallback-mapped value
  if (
    latestHistoryStatus &&
    latestHistoryStatus !== himasStatus &&
    (himasStatus === 'Follow Up' || himasStatus === 'Arrived') &&
    (!hmsStatus || hmsStatus === himasStatus)
  ) {
    return latestHistoryStatus;
  }

  return hmsStatus || latestHistoryStatus || himasStatus || 'Scheduled';
}

function mapSupabaseAppointmentRow(row: any): any {
  if (!row || typeof row !== 'object') return row;
  const historyArr = Array.isArray(row.status_history)
    ? row.status_history
    : Array.isArray(row.statusHistory)
      ? row.statusHistory
      : [];
  const latestHistoryStatus =
    historyArr.length > 0 && historyArr[historyArr.length - 1]?.status
      ? normalizeAppointmentStatus(historyArr[historyArr.length - 1].status)
      : '';
  const rawRowStatus = row.status ? normalizeAppointmentStatus(row.status) : '';
  const normalizedStatus = normalizeAppointmentStatus(
    row.resolved_status ||
      (latestHistoryStatus === 'Surgery Recommended' && (!rawRowStatus || rawRowStatus === 'Follow Up')
        ? 'Surgery Recommended'
        : '') ||
      row.status ||
      latestHistoryStatus ||
      row.booking_status ||
      'Scheduled'
  );
  const resolvedPatientId =
    row.patient_code ||
    (!isValidUuid(String(row.patient_id || '')) ? row.patient_id : '') ||
    row.patientId ||
    row.patient_id ||
    '';
  const rawAge = row.age;
  const parsedAge =
    rawAge != null && String(rawAge).trim() !== '' && !Number.isNaN(Number(rawAge))
      ? Number(rawAge)
      : null;

  const rawClinicalStage = String(row.clinical_stage || '').trim();
  const fallbackComplaint =
    rawClinicalStage &&
    rawClinicalStage.toLowerCase() !== 'opd' &&
    rawClinicalStage.toLowerCase() !== normalizedStatus.toLowerCase()
      ? rawClinicalStage
      : '';

  const isClinicalStage = isPostScheduledClinicalStatus(normalizedStatus);

  return {
    id: String(row.id || ''),
    hospitalId: row.hospital_id ?? row.hospitalId ?? '',
    patientId: String(resolvedPatientId || ''),
    patientName: row.patient_name ?? row.patientName ?? '',
    patientMobile: row.patient_mobile ?? row.patientMobile ?? row.phone ?? '',
    age: parsedAge,
    gender: row.gender ?? '',
    department: row.department ?? 'General Medicine',
    doctorName: row.doctor_name ?? row.doctorName ?? '',
    appointmentDate: row.appointment_date ? String(row.appointment_date).slice(0, 10) : (row.appointmentDate ?? ''),
    appointmentTime: row.appointment_time ?? row.appointmentTime ?? '10:00 AM',
    bookingSource: row.booking_source ?? row.bookingSource ?? 'Walk-in',
    sourceDetails: row.source_details ?? row.sourceDetails ?? '',
    status: normalizedStatus,
    confirmationStatus: row.confirmation_status ?? row.confirmationStatus ?? 'Pending Confirmation',
    confirmationTimestamp: row.confirmation_timestamp ?? row.confirmationTimestamp ?? '',
    confirmedBy: row.confirmed_by ?? row.confirmedBy ?? '',
    confirmationNotes: row.confirmation_notes ?? row.confirmationNotes ?? '',
    notArrivedReason: row.not_arrived_reason ?? row.notArrivedReason ?? '',
    notArrivedUpdatedBy: row.not_arrived_updated_by ?? row.notArrivedUpdatedBy ?? '',
    notArrivedAt: row.not_arrived_at ?? row.notArrivedAt ?? '',
    rescheduledFrom: row.rescheduled_from ?? row.rescheduledFrom ?? null,
    rescheduleHistory: Array.isArray(row.reschedule_history)
      ? row.reschedule_history
      : Array.isArray(row.rescheduleHistory)
        ? row.rescheduleHistory
        : [],
    chiefComplaint: row.chief_complaint ?? row.chiefComplaint ?? fallbackComplaint,
    remarks: row.remarks ?? '',
    followUpDate: row.follow_up_date ? String(row.follow_up_date).slice(0, 10) : (row.followUpDate ?? ''),
    followUpTime: row.follow_up_time ?? row.followUpTime ?? '',
    nextFollowUpDate: row.next_follow_up_date ? String(row.next_follow_up_date).slice(0, 10) : (row.nextFollowUpDate ?? ''),
    nextFollowUpTime: row.next_follow_up_time ?? row.nextFollowUpTime ?? '',
    lastFollowUpDate: row.last_follow_up_date ? String(row.last_follow_up_date).slice(0, 10) : (row.lastFollowUpDate ?? ''),
    lastFollowUpTime: row.last_follow_up_time ?? row.lastFollowUpTime ?? '',
    followUpRemarks: row.follow_up_remarks ?? row.followUpRemarks ?? '',
    followUpNotes: row.follow_up_notes ?? row.followUpNotes ?? '',
    followUpConversationNotes: row.follow_up_conversation_notes ?? row.followUpConversationNotes ?? '',
    followUpStatus: row.follow_up_status ?? row.followUpStatus ?? undefined,
    followUpType: row.follow_up_type ?? row.followUpType ?? undefined,
    followUpCompletedAt: row.follow_up_completed_at ?? row.followUpCompletedAt ?? '',
    followUpCompletedBy: row.follow_up_completed_by ?? row.followUpCompletedBy ?? '',
    followUpHistory: Array.isArray(row.follow_up_history)
      ? row.follow_up_history
      : Array.isArray(row.followUpHistory)
        ? row.followUpHistory
        : [],
    surgeryDate: row.surgery_date ? String(row.surgery_date).slice(0, 10) : (row.surgeryDate ?? ''),
    surgeryName: row.surgery_name ?? row.surgeryName ?? '',
    surgeonName: row.surgeon_name ?? row.surgeonName ?? '',
    surgeryBudget: row.surgery_budget != null ? Number(row.surgery_budget) : (row.surgeryBudget ?? null),
    packageAmount: row.package_amount != null ? Number(row.package_amount) : (row.packageAmount ?? null),
    packageRemarks: row.package_remarks ?? row.packageRemarks ?? '',
    packageUpdatedAt: row.package_updated_at ?? row.packageUpdatedAt ?? '',
    finalSurgeryAmount: row.final_surgery_amount != null ? Number(row.final_surgery_amount) : (row.finalSurgeryAmount ?? null),
    surgeryCompletedDate: row.surgery_completed_date ? String(row.surgery_completed_date).slice(0, 10) : (row.surgeryCompletedDate ?? ''),
    cancellationReason: row.cancellation_reason ?? row.cancellationReason ?? '',
    surgeryCancelledAt: row.surgery_cancelled_at ?? row.surgeryCancelledAt ?? '',
    surgeryCancelledBy: row.surgery_cancelled_by ?? row.surgeryCancelledBy ?? '',
    leadStatus: row.lead_status ?? row.leadStatus ?? 'Open',
    leadClosedAt: row.lead_closed_at ?? row.leadClosedAt ?? '',
    leadClosedBy: row.lead_closed_by ?? row.leadClosedBy ?? '',
    isRevisit: row.is_revisit ?? row.isRevisit ?? false,
    visitType: row.visit_type ?? row.visitType ?? (row.is_revisit ? 'Revisit' : 'New'),
    revisitReferenceId:
      row.revisit_reference_id ??
      row.revisitReferenceId ??
      (String(row.remarks || '').match(/\b(REV-[A-Z0-9-]{3,20})\b/i)?.[1] || undefined),
    previousAppointmentId: row.previous_appointment_id ?? row.previousAppointmentId ?? undefined,
    occupation: row.occupation ?? '',
    hasInsurance: row.has_insurance ?? row.hasInsurance ?? undefined,
    insuranceCompany: row.insurance_company ?? row.insuranceCompany ?? '',
    registrationCompleted: Boolean(row.registration_completed || row.registrationCompleted || isClinicalStage),
    registeredAt: row.registered_at ?? row.registeredAt ?? '',
    registeredBy: row.registered_by ?? row.registeredBy ?? '',
    arrivalDate: row.arrival_date ? String(row.arrival_date).slice(0, 10) : (row.arrivalDate ?? ''),
    arrivedAt: row.arrived_at ?? row.arrivedAt ?? '',
    bookedBy: row.booked_by ?? row.bookedBy ?? '',
    bookedByUserId: row.booked_by_user_id ?? row.bookedByUserId ?? '',
    bookedByRole: row.booked_by_role ?? row.bookedByRole ?? '',
    originalBookedBy: row.original_booked_by ?? row.originalBookedBy ?? '',
    originalBookedByUserId: row.original_booked_by_user_id ?? row.originalBookedByUserId ?? '',
    salespersonName: row.salesperson_name ?? row.salespersonName ?? '',
    salesPersonName: row.sales_person_name ?? row.salesPersonName ?? '',
    acquireOpdMemberName: row.acquire_opd_member_name ?? row.acquireOpdMemberName ?? '',
    bookingDate: row.booking_date ? String(row.booking_date).slice(0, 10) : (row.bookingDate ?? ''),
    statusHistory: historyArr,
    createdAt: row.created_at ?? row.createdAt ?? '',
    updatedAt: row.updated_at ?? row.updatedAt ?? '',
  };
}

async function syncPatientToSupabase(patient: any, reqHeaders?: any): Promise<{ error: any | null }> {
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client || !patient) return { error: null };

  try {
    const rawHospId = String(patient.hospitalId || '').trim();
    const cleanHospId = rawHospId.startsWith('hosp-') ? rawHospId.slice(5) : rawHospId;
    const hospId = isValidUuid(cleanHospId) ? cleanHospId : (isValidUuid(rawHospId) ? rawHospId : null);
    if (!hospId) {
      return { error: null };
    }

    const rawId = String(patient.id || '').trim();
    const cleanId = rawId.startsWith('pat-') ? rawId.slice(4) : rawId;
    let patId = isValidUuid(cleanId) ? cleanId : (isValidUuid(rawId) ? rawId : null);

    const cleanMobile = String(patient.mobile || '').trim();
    const digitsOnly = cleanMobile.replace(/\D/g, '');
    const normVariants = new Set<string>();
    if (cleanMobile) normVariants.add(cleanMobile);
    if (digitsOnly.length >= 10) {
      const last10 = digitsOnly.slice(-10);
      normVariants.add(last10);
      normVariants.add(`+91${last10}`);
      normVariants.add(`+${digitsOnly}`);
    }

    // Check if patient already exists in hms_patients by mobile, mobile_normalized, or id
    // (Use explicit insert vs update instead of upsert so Postgres RLS policies that allow
    // INSERT and UPDATE independently do not reject brand-new rows with 42501.)
    let existsInSupabase = false;
    if (normVariants.size > 0) {
      const variantList = Array.from(normVariants);
      const { data: existingByMob } = await client
        .schema('public')
        .from('hms_patients')
        .select('id, patient_code')
        .in('mobile', variantList)
        .limit(1);

      let matchedRow = Array.isArray(existingByMob) && existingByMob.length > 0 ? existingByMob[0] : null;
      if (!matchedRow) {
        const { data: existingByNorm } = await client
          .schema('public')
          .from('hms_patients')
          .select('id, patient_code')
          .in('mobile_normalized', variantList)
          .limit(1);
        matchedRow = Array.isArray(existingByNorm) && existingByNorm.length > 0 ? existingByNorm[0] : null;
      }

      if (matchedRow?.id) {
        patId = matchedRow.id;
        existsInSupabase = true;
        if (!patient.patientId && matchedRow.patient_code) {
          patient.patientId = matchedRow.patient_code;
        }
      }
    }

    if (!existsInSupabase && patId) {
      const { data: existingById } = await client
        .schema('public')
        .from('hms_patients')
        .select('id, patient_code')
        .eq('id', patId)
        .limit(1);
      if (Array.isArray(existingById) && existingById[0]?.id) {
        existsInSupabase = true;
        if (!patient.patientId && existingById[0].patient_code) {
          patient.patientId = existingById[0].patient_code;
        }
      }
    }

    if (!patId) {
      patId = crypto.randomUUID();
    }
    if (patient.id !== patId) {
      patient.id = patId;
    }

    const rawAge = patient.age;
    const ageNum =
      rawAge != null && String(rawAge).trim() !== '' && !Number.isNaN(Number(rawAge))
        ? Math.round(Number(rawAge))
        : null;

    const payload: any = {
      id: patId,
      hospital_id: hospId,
      patient_code: patient.patientId || ('PID-' + Math.floor(1000 + Math.random() * 9000)),
      case_number: patient.caseNumber || patient.patientId || null,
      name: String(patient.name || 'Patient').trim(),
      mobile: cleanMobile,
      mobile_normalized: digitsOnly.length >= 10 ? `+91${digitsOnly.slice(-10)}` : cleanMobile,
      age: ageNum,
      gender: String(patient.gender || '').trim(),
      address: String(patient.address || '').trim(),
      email: String(patient.email || '').trim(),
      blood_group: String(patient.bloodGroup || '').trim(),
      medical_history: String(patient.medicalHistory || '').trim(),
      condition: String(patient.condition || '').trim(),
      occupation: String(patient.occupation || '').trim(),
      assigned_doctor: String(patient.assignedDoctor || '').trim(),
      how_did_you_hear_about_us: String(patient.howDidYouHearAboutUs || '').trim(),
      has_insurance: String(patient.hasInsurance || 'No'),
      insurance_company: String(patient.insuranceCompany || '').trim(),
      source_details: String(patient.sourceDetails || '').trim(),
      registration_completed: Boolean(patient.registrationCompleted),
      registered_at: toIsoTimestampOrNull(patient.registeredAt),
      registered_by: patient.registeredBy || null,
      lead_status: patient.leadStatus || 'Open',
      lead_closed_at: toIsoTimestampOrNull(patient.leadClosedAt),
      lead_closed_by: patient.leadClosedBy || null,
      package_amount: toFiniteNumberOrNull(patient.packageAmount),
      package_remarks: patient.packageRemarks || null,
      package_updated_at: toIsoTimestampOrNull(patient.packageUpdatedAt),
      cancellation_reason: patient.cancellationReason || null,
      surgery_cancelled_at: toIsoTimestampOrNull(patient.surgeryCancelledAt),
      surgery_cancelled_by: patient.surgeryCancelledBy || null,
      booked_by: patient.bookedBy || null,
      booked_by_role: patient.bookedByRole || null,
      original_booked_by: patient.originalBookedBy || null,
    };

    if (isValidUuid(patient.appointmentId)) {
      payload.appointment_id = patient.appointmentId;
    }
    if (Array.isArray(patient.registeredAppointmentIds)) {
      payload.registered_appointment_ids = patient.registeredAppointmentIds;
    }
    if (isValidUuid(patient.bookedByUserId)) {
      payload.booked_by_user_id = patient.bookedByUserId;
    }
    if (isValidUuid(patient.originalBookedByUserId)) {
      payload.original_booked_by_user_id = patient.originalBookedByUserId;
    }

    let currentPayload = { ...payload };
    let res: any = { error: null };
    let handledDuplicateMobile = false;

    for (let attempt = 0; attempt < 25; attempt++) {
      if (existsInSupabase) {
        const { id: _omitId, ...updatePayload } = currentPayload;
        res = await client
          .schema('public')
          .from('hms_patients')
          .update(updatePayload)
          .eq('id', patId);
      } else {
        res = await client
          .schema('public')
          .from('hms_patients')
          .insert(currentPayload);
      }

      if (!res.error) break;
      if (isMissingSupabaseTableError(res.error)) {
        return { error: null };
      }

      const missingCol = extractMissingSupabaseColumn(res.error);
      if (missingCol && missingCol !== 'id' && missingCol in currentPayload) {
        delete currentPayload[missingCol];
        continue;
      }

      // Handle optional FK user constraint if user profile ID isn't in hms_user_profiles
      if (String(res.error.code || '') === '23503') {
        const hadOptionalFk =
          'booked_by_user_id' in currentPayload ||
          'original_booked_by_user_id' in currentPayload ||
          'appointment_id' in currentPayload;
        if (hadOptionalFk) {
          delete currentPayload.booked_by_user_id;
          delete currentPayload.original_booked_by_user_id;
          delete currentPayload.appointment_id;
          continue;
        }
      }

      // Handle boolean has_insurance mismatch on older schemas
      if (
        String(res.error.code || '') === '22P02' &&
        /boolean/i.test(String(res.error.message || '')) &&
        'has_insurance' in currentPayload &&
        typeof currentPayload.has_insurance !== 'boolean'
      ) {
        currentPayload.has_insurance = ['yes', 'true', '1'].includes(
          String(currentPayload.has_insurance).trim().toLowerCase()
        );
        continue;
      }

      // Handle duplicate primary key or mobile_normalized race condition by switching to update
      if (!handledDuplicateMobile && String(res.error.code || '') === '23505') {
        handledDuplicateMobile = true;
        let conflictId: string | null = null;
        if (!existsInSupabase && patId) {
          const { data: idRows } = await client
            .schema('public')
            .from('hms_patients')
            .select('id')
            .eq('id', patId)
            .limit(1);
          if (Array.isArray(idRows) && idRows[0]?.id) {
            conflictId = idRows[0].id;
          }
        }
        if (!conflictId && normVariants.size > 0) {
          const { data: conflictRows } = await client
            .schema('public')
            .from('hms_patients')
            .select('id')
            .in('mobile_normalized', Array.from(normVariants))
            .limit(1);
          if (Array.isArray(conflictRows) && conflictRows[0]?.id) {
            conflictId = conflictRows[0].id;
          }
        }
        if (conflictId) {
          patId = conflictId;
          patient.id = patId;
          currentPayload = { ...currentPayload, id: patId };
          delete currentPayload.booked_by_user_id;
          delete currentPayload.original_booked_by_user_id;
          existsInSupabase = true;
          continue;
        }
      }

      break;
    }

    if (res.error) {
      if (isMissingSupabaseTableError(res.error)) {
        return { error: null };
      }
      return { error: res.error };
    }
    return { error: null };
  } catch (err: any) {
    return { error: err };
  }
}

async function loadMergedPatients(reqHeaders?: any): Promise<any[]> {
  const localPatients = ((db.patients || []) as any[]).map((p) => ({ ...p }));
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client) return localPatients;

  try {
    const data = await fetchAllSupabaseRows(client, 'hms_patients');
    if (!Array.isArray(data)) return localPatients;

    const merged = [...localPatients];
    const localById = new Map<string, number>();
    const localByPid = new Map<string, number>();
    const localByMobile = new Map<string, number>();

    merged.forEach((p, idx) => {
      if (p.id) localById.set(p.id, idx);
      if (p.patientId) localByPid.set(p.patientId, idx);
      if (p.mobile) localByMobile.set(String(p.mobile).trim().toLowerCase(), idx);
    });

    for (const row of data) {
      if (!row || !row.id) continue;
      const rowId = String(row.id).trim();
      const patientId = String(row.patient_code || row.patientId || '').trim();
      const mobile = String(row.mobile || '').trim().toLowerCase();

      const mappedPatient = {
        id: rowId,
        patientId: patientId || ('PID-' + rowId.slice(0, 4)),
        caseNumber: row.case_number || patientId || undefined,
        name: String(row.name || 'Patient').trim(),
        mobile: String(row.mobile || '').trim(),
        age: row.age != null ? Number(row.age) : null,
        gender: String(row.gender || '').trim(),
        address: String(row.address || '').trim(),
        email: String(row.email || '').trim(),
        bloodGroup: String(row.blood_group || '').trim(),
        medicalHistory: String(row.medical_history || '').trim(),
        condition: String(row.condition || '').trim(),
        occupation: String(row.occupation || '').trim(),
        assignedDoctor: String(row.assigned_doctor || '').trim(),
        howDidYouHearAboutUs: String(row.how_did_you_hear_about_us || '').trim(),
        hasInsurance: row.has_insurance || 'No',
        insuranceCompany: String(row.insurance_company || '').trim(),
        sourceDetails: String(row.source_details || '').trim(),
        registrationCompleted: Boolean(row.registration_completed),
        registeredAt: row.registered_at || undefined,
        registeredBy: row.registered_by || undefined,
        hospitalId: row.hospital_id || undefined,
        appointmentId: row.appointment_id || undefined,
        registeredAppointmentIds: Array.isArray(row.registered_appointment_ids) ? row.registered_appointment_ids : undefined,
        leadStatus: row.lead_status || 'Open',
        leadClosedAt: row.lead_closed_at || undefined,
        leadClosedBy: row.lead_closed_by || undefined,
        packageAmount: row.package_amount != null ? Number(row.package_amount) : null,
        packageRemarks: row.package_remarks || undefined,
        packageUpdatedAt: row.package_updated_at || undefined,
        cancellationReason: row.cancellation_reason || undefined,
        surgeryCancelledAt: row.surgery_cancelled_at || undefined,
        surgeryCancelledBy: row.surgery_cancelled_by || undefined,
        bookedBy: row.booked_by || undefined,
        bookedByUserId: row.booked_by_user_id || undefined,
        bookedByRole: row.booked_by_role || undefined,
        originalBookedBy: row.original_booked_by || undefined,
        originalBookedByUserId: row.original_booked_by_user_id || undefined,
        createdAt: row.created_at || new Date().toISOString(),
      };

      const existingIdx =
        localById.get(rowId) ??
        (patientId ? localByPid.get(patientId) : undefined) ??
        (mobile ? localByMobile.get(mobile) : undefined);

      if (existingIdx !== undefined) {
        merged[existingIdx] = { ...merged[existingIdx], ...mappedPatient };
      } else {
        merged.push(mappedPatient);
        localById.set(rowId, merged.length - 1);
      }
    }

    db.patients = merged as any;
    return merged;
  } catch {
    return localPatients;
  }
}

function toIsoDateOrNull(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const raw = String(val).trim();
  if (!raw) return null;
  const isoPrefix = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoPrefix) return isoPrefix[1];
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function toIsoTimestampOrNull(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const raw = String(val).trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function toFiniteNumberOrNull(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function extractMissingSupabaseColumn(err: any): string | null {
  if (!err) return null;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  const match =
    msg.match(/Could not find the ['"]([^'"]+)['"] column/i) ||
    msg.match(/column ['"]([^'"]+)['"] of relation/i) ||
    msg.match(/column (?:[a-z0-9_]+\.)?([a-z0-9_]+) does not exist/i);
  if (match && match[1]) {
    return match[1];
  }
  if (code === 'PGRST204' || code === '42703') {
    return null;
  }
  return null;
}

function isMissingSupabaseTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    /relation .* does not exist|Could not find the table/i.test(msg)
  );
}

function mapLegacyMirrorBookingStatus(status: unknown): string {
  const s = String(status || '').trim();
  if (s === 'Follow Up' || s === 'Follow-Up') return 'Follow-Up';
  if (s === 'Not Arrived') return 'No Show';
  if (s === 'Surgery Cancelled') return 'Cancelled';
  if (s === 'Surgery Completed') return 'Completed';
  if (
    s === 'Package Proposal' ||
    s === 'Surgery Recommended' ||
    s === 'Surgery Scheduled'
  ) {
    return 'Arrived';
  }
  if (['Scheduled', 'Arrived', 'Completed', 'Cancelled', 'No Show'].includes(s)) {
    return s;
  }
  return 'Scheduled';
}

async function upsertAppointmentWithAdaptiveFallback(
  client: any,
  tableName: 'hms_appointments' | 'himas_appointments',
  initialPayload: Record<string, any>,
  options?: {
    syncHospitalFn?: () => Promise<void>;
    fallbackStripColumns?: string[];
  }
): Promise<{ error: any | null }> {
  const payload: Record<string, any> = { ...initialPayload };
  let hospitalSyncTried = false;
  let legacyStatusTried = false;
  let unparsedColumnStripped = false;

  let rlsInsertUpdateFallbackTried = false;

  for (let attempt = 0; attempt < 35; attempt++) {
    let res = await client
      .schema('public')
      .from(tableName)
      .upsert(payload, { onConflict: 'id' });

    if (res.error && String(res.error.code || '') === '42501' && !rlsInsertUpdateFallbackTried && payload.id) {
      rlsInsertUpdateFallbackTried = true;
      const { data: existingRow } = await client
        .schema('public')
        .from(tableName)
        .select('id')
        .eq('id', payload.id)
        .limit(1);
      if (Array.isArray(existingRow) && existingRow[0]?.id) {
        const { id: _omitId, ...updateFields } = payload;
        res = await client
          .schema('public')
          .from(tableName)
          .update(updateFields)
          .eq('id', payload.id);
      } else {
        res = await client
          .schema('public')
          .from(tableName)
          .insert(payload);
      }
    }

    if (!res.error) {
      return { error: null };
    }

    if (isMissingSupabaseTableError(res.error)) {
      return { error: null };
    }

    const code = String(res.error.code || '');
    const msg = String(res.error.message || '');
    const details = String(res.error.details || '');

    // 1. Missing column in PostgREST schema cache (PGRST204) or Postgres (42703)
    const missingCol = extractMissingSupabaseColumn(res.error);
    if (missingCol && missingCol !== 'id' && missingCol in payload) {
      delete payload[missingCol];
      continue;
    }
    if (
      (code === 'PGRST204' ||
        code === '42703' ||
        /Could not find the .* column|column .* does not exist/i.test(msg)) &&
      !unparsedColumnStripped &&
      Array.isArray(options?.fallbackStripColumns)
    ) {
      unparsedColumnStripped = true;
      let removedAny = false;
      for (const col of options.fallbackStripColumns) {
        if (col !== 'id' && col in payload) {
          delete payload[col];
          removedAny = true;
        }
      }
      if (removedAny) continue;
    }

    // 2. Foreign key violations (23503)
    if (code === '23503') {
      if (
        !hospitalSyncTried &&
        options?.syncHospitalFn &&
        /hospital_id|hms_hospitals|himas_hospitals/i.test(`${details} ${msg}`)
      ) {
        hospitalSyncTried = true;
        await options.syncHospitalFn();
        continue;
      }

      const optionalFkCols = [
        'booked_by_user_id',
        'original_booked_by_user_id',
        'registered_by_user_id',
        'previous_appointment_id',
      ];
      let removedFk = false;
      for (const col of optionalFkCols) {
        if (col in payload) {
          delete payload[col];
          removedFk = true;
        }
      }
      if (removedFk) continue;

      const fkColMatch = details.match(/Key \(([^)]+)\)=/i);
      if (fkColMatch && fkColMatch[1]) {
        const fkCol = fkColMatch[1].trim();
        if (fkCol !== 'id' && fkCol !== 'hospital_id' && fkCol in payload) {
          delete payload[fkCol];
          continue;
        }
      }
    }

    // 3. Type syntax mismatches (22P02 / 22007 / 42804)
    if (code === '22P02' || code === '22007' || code === '42804') {
      if (
        /boolean/i.test(msg) &&
        'has_insurance' in payload &&
        typeof payload.has_insurance !== 'boolean'
      ) {
        payload.has_insurance = ['yes', 'true', '1'].includes(
          String(payload.has_insurance || '').trim().toLowerCase()
        );
        continue;
      }

      if (
        'rescheduled_from' in payload &&
        payload.rescheduled_from !== null &&
        typeof payload.rescheduled_from === 'object'
      ) {
        if (/date/i.test(msg) && (payload.rescheduled_from as any).date) {
          payload.rescheduled_from = toIsoDateOrNull((payload.rescheduled_from as any).date);
        } else {
          payload.rescheduled_from = null;
        }
        continue;
      }

      if (/integer|numeric|bigint/i.test(msg) && 'age' in payload && payload.age !== null) {
        payload.age = null;
        continue;
      }
    }

    // 4. Legacy check constraint (23514) and PostgreSQL trigger validation (P0001) fallback
    if (code === '23514' || code === 'P0001') {
      if (
        tableName === 'himas_appointments' &&
        /registration_completed|registration must be completed/i.test(msg) &&
        !payload.registration_completed
      ) {
        payload.registration_completed = true;
        continue;
      }
      if (tableName === 'himas_appointments' && /booking_status/i.test(msg) && 'booking_status' in payload) {
        if (String(payload.booking_status).trim() === 'Surgery Recommended') {
          payload.booking_status = 'Follow-Up';
          continue;
        }
        if (!legacyStatusTried) {
          legacyStatusTried = true;
          const mapped = mapLegacyMirrorBookingStatus(payload.booking_status);
          if (mapped !== payload.booking_status) {
            payload.booking_status = mapped;
            continue;
          }
        }
        delete payload.booking_status;
        continue;
      }
      if (/has_insurance/i.test(msg) && 'has_insurance' in payload) {
        delete payload.has_insurance;
        continue;
      }
      if (/visit_type/i.test(msg) && 'visit_type' in payload) {
        delete payload.visit_type;
        continue;
      }
      if (/confirmation_status/i.test(msg) && 'confirmation_status' in payload) {
        delete payload.confirmation_status;
        continue;
      }
      if (/lead_status/i.test(msg) && 'lead_status' in payload) {
        delete payload.lead_status;
        continue;
      }
    }

    return { error: res.error };
  }

  return { error: { code: 'SYNC_RETRY_EXHAUSTED', message: `Exceeded retry attempts syncing to ${tableName}` } };
}

async function syncAppointmentToSupabase(apt: any, reqHeaders?: any): Promise<{ error: any | null }> {
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient, hasCustomUrlHeader } = resolveSupabaseTargetClients(reqHeaders);
  const hasServiceRoleClient = Boolean(hasSupabaseServiceKey() && !hasCustomUrlHeader);
  const client = adminClient || dataClient;
  if (!client || !apt) return { error: null };

  try {
    const rawHospId = String(apt.hospitalId || '').trim();
    const cleanHospId = rawHospId.startsWith('hosp-') ? rawHospId.slice(5) : rawHospId;
    const hospId = isValidUuid(cleanHospId) ? cleanHospId : (isValidUuid(rawHospId) ? rawHospId : null);
    if (!hospId) {
      return { error: null };
    }

    const rawId = String(apt.id || '').trim();
    const cleanId = rawId.startsWith('apt-') ? rawId.slice(4) : rawId;
    let aptId = isValidUuid(cleanId) ? cleanId : (isValidUuid(rawId) ? rawId : null);
    if (!aptId) {
      aptId = crypto.randomUUID();
    }
    if (apt.id !== aptId) {
      apt.id = aptId;
    }

    const appointmentDate = toIsoDateOrNull(apt.appointmentDate);
    const followUpDate = toIsoDateOrNull(apt.followUpDate);
    const nextFollowUpDate = toIsoDateOrNull(apt.nextFollowUpDate) || followUpDate || null;
    const lastFollowUpDate = toIsoDateOrNull(apt.lastFollowUpDate);
    const surgeryDate = toIsoDateOrNull(apt.surgeryDate);
    const surgeryCompletedDate = toIsoDateOrNull(apt.surgeryCompletedDate);

    const syncMatchedHospital = async () => {
      const localHosp = (db.hospitals || []).find(
        (h: any) => h && (h.id === hospId || h.id === rawHospId)
      );
      if (localHosp) {
        await syncHospitalToSupabase({ ...localHosp, id: hospId }, reqHeaders);
      }
    };

    // 1. Sync to public.hms_appointments (with full clinical, follow-up, and ownership columns)
    const isClinicalStageForHms = isPostScheduledClinicalStatus(apt.status);
    const hmsPayload: any = {
      id: aptId,
      hospital_id: hospId,
      patient_id: apt.patientId || null,
      patient_name: apt.patientName || '',
      phone: apt.patientMobile || apt.phone || '',
      age: apt.age != null && String(apt.age).trim() !== '' ? String(apt.age) : null,
      gender: apt.gender || '',
      department: apt.department || null,
      doctor_name: apt.doctorName || null,
      chief_complaint: apt.chiefComplaint || null,
      booking_source: apt.bookingSource || null,
      source_details: apt.sourceDetails || null,
      visit_type: apt.visitType || (apt.isRevisit ? 'Revisit' : 'New'),
      is_revisit: Boolean(apt.isRevisit),
      appointment_date: appointmentDate,
      appointment_time: apt.appointmentTime || null,
      status: apt.status || 'Scheduled',
      clinical_stage: apt.clinicalStage || apt.status || 'OPD',
      confirmation_status: apt.confirmationStatus || 'Pending Confirmation',
      confirmation_timestamp: toIsoTimestampOrNull(apt.confirmationTimestamp),
      confirmed_by: apt.confirmedBy || null,
      confirmation_notes: apt.confirmationNotes || null,
      not_arrived_reason: apt.notArrivedReason || null,
      not_arrived_updated_by: apt.notArrivedUpdatedBy || null,
      not_arrived_at: toIsoTimestampOrNull(apt.notArrivedAt),
      rescheduled_from: apt.rescheduledFrom || null,
      reschedule_history: Array.isArray(apt.rescheduleHistory) ? apt.rescheduleHistory : [],
      status_history: Array.isArray(apt.statusHistory) ? apt.statusHistory : [],
      remarks: apt.remarks || '',
      follow_up_date: followUpDate,
      follow_up_time: apt.followUpTime || null,
      next_follow_up_date: nextFollowUpDate,
      next_follow_up_time: apt.nextFollowUpTime || null,
      last_follow_up_date: lastFollowUpDate,
      last_follow_up_time: apt.lastFollowUpTime || null,
      follow_up_remarks: apt.followUpRemarks || null,
      follow_up_notes: apt.followUpNotes || null,
      follow_up_conversation_notes: apt.followUpConversationNotes || null,
      follow_up_status: apt.followUpStatus || null,
      follow_up_type: apt.followUpType || null,
      follow_up_completed_at: toIsoTimestampOrNull(apt.followUpCompletedAt),
      follow_up_completed_by: apt.followUpCompletedBy || null,
      follow_up_history: Array.isArray(apt.followUpHistory) ? apt.followUpHistory : [],
      surgery_date: surgeryDate,
      surgery_name: apt.surgeryName || null,
      surgeon_name: apt.surgeonName || null,
      surgery_budget: toFiniteNumberOrNull(apt.surgeryBudget),
      package_amount: toFiniteNumberOrNull(apt.packageAmount),
      package_remarks: apt.packageRemarks || null,
      package_updated_at: toIsoTimestampOrNull(apt.packageUpdatedAt),
      final_surgery_amount: toFiniteNumberOrNull(apt.finalSurgeryAmount),
      surgery_completed_date: surgeryCompletedDate,
      revenue: toFiniteNumberOrNull(apt.revenue),
      cancellation_reason: apt.cancellationReason || null,
      surgery_cancelled_at: toIsoTimestampOrNull(apt.surgeryCancelledAt),
      surgery_cancelled_by: apt.surgeryCancelledBy || null,
      lead_status: apt.leadStatus || 'Open',
      lead_closed_at: toIsoTimestampOrNull(apt.leadClosedAt),
      lead_closed_by: apt.leadClosedBy || null,
      occupation: apt.occupation || null,
      has_insurance: apt.hasInsurance ? String(apt.hasInsurance) : 'No',
      insurance_company: apt.insuranceCompany || null,
      registration_completed: Boolean(apt.registrationCompleted || isClinicalStageForHms),
      registered_at: toIsoTimestampOrNull(apt.registeredAt),
      registered_by: apt.registeredBy || null,
      arrival_date: toIsoDateOrNull(apt.arrivalDate),
      arrived_at: toIsoTimestampOrNull(apt.arrivedAt),
      booked_by: apt.bookedBy || null,
      booked_by_role: apt.bookedByRole || null,
      original_booked_by: apt.originalBookedBy || null,
      salesperson_name: apt.salespersonName || apt.salesPersonName || null,
      acquire_opd_member_name: apt.acquireOpdMemberName || null,
      booking_date: toIsoDateOrNull(apt.bookingDate),
    };

    if (isValidUuid(apt.previousAppointmentId)) {
      hmsPayload.previous_appointment_id = apt.previousAppointmentId;
    }
    if (isValidUuid(apt.bookedByUserId)) {
      hmsPayload.booked_by_user_id = apt.bookedByUserId;
    }
    if (isValidUuid(apt.originalBookedByUserId)) {
      hmsPayload.original_booked_by_user_id = apt.originalBookedByUserId;
    }
    if (isValidUuid(apt.registeredByUserId)) {
      hmsPayload.registered_by_user_id = apt.registeredByUserId;
    }

    const hmsSyncRes = await upsertAppointmentWithAdaptiveFallback(
      client,
      'hms_appointments',
      hmsPayload,
      {
        syncHospitalFn: syncMatchedHospital,
        fallbackStripColumns: [],
      }
    );

    const hmsHardError = hmsSyncRes.error;
    if (hmsHardError) {
      const msg = String(hmsHardError.message || '');
      const code = String(hmsHardError.code || '');
      console.error(`Error syncing to hms_appointments [${code}]: ${msg}`);
    }

    // 2. Sync to public.himas_appointments (mirror with all rich details)
    const himasBookingStatus = apt.status === 'Follow Up' ? 'Follow-Up' : apt.status || 'Scheduled';
    const parsedAge = toFiniteNumberOrNull(apt.age);
    const himasAge = parsedAge !== null ? Math.round(parsedAge) : null;
    const isClinicalStage = isPostScheduledClinicalStatus(apt.status);

    const himasPayload: any = {
      id: aptId,
      hospital_id: hospId,
      patient_name: apt.patientName || '',
      patient_mobile: apt.patientMobile || apt.phone || '',
      patient_code: apt.patientId || null,
      age: himasAge,
      gender: apt.gender || null,
      department: apt.department || null,
      doctor_name: apt.doctorName || null,
      appointment_date: appointmentDate,
      appointment_time: apt.appointmentTime || null,
      chief_complaint: apt.chiefComplaint || null,
      booking_source: apt.bookingSource || null,
      source_details: apt.sourceDetails || null,
      visit_type: apt.visitType || (apt.isRevisit ? 'Revisit' : 'New'),
      booking_status: himasBookingStatus,
      is_revisit: Boolean(apt.isRevisit),
      confirmation_status: apt.confirmationStatus || 'Pending Confirmation',
      confirmation_timestamp: toIsoTimestampOrNull(apt.confirmationTimestamp),
      confirmed_by: apt.confirmedBy || null,
      confirmation_notes: apt.confirmationNotes || null,
      not_arrived_reason: apt.notArrivedReason || null,
      not_arrived_updated_by: apt.notArrivedUpdatedBy || null,
      not_arrived_at: toIsoTimestampOrNull(apt.notArrivedAt),
      rescheduled_from: apt.rescheduledFrom || null,
      reschedule_history: Array.isArray(apt.rescheduleHistory) ? apt.rescheduleHistory : [],
      status_history: Array.isArray(apt.statusHistory) ? apt.statusHistory : [],
      remarks: apt.remarks || '',
      follow_up_date: followUpDate,
      follow_up_time: apt.followUpTime || null,
      next_follow_up_date: nextFollowUpDate,
      next_follow_up_time: apt.nextFollowUpTime || null,
      last_follow_up_date: lastFollowUpDate,
      last_follow_up_time: apt.lastFollowUpTime || null,
      follow_up_notes: apt.followUpNotes || null,
      follow_up_status: apt.followUpStatus || null,
      follow_up_completed_at: toIsoTimestampOrNull(apt.followUpCompletedAt),
      follow_up_completed_by: apt.followUpCompletedBy || null,
      follow_up_type: apt.followUpType || null,
      surgery_date: surgeryDate,
      surgery_name: apt.surgeryName || null,
      surgeon_name: apt.surgeonName || null,
      surgery_budget: toFiniteNumberOrNull(apt.surgeryBudget),
      package_amount: toFiniteNumberOrNull(apt.packageAmount),
      package_remarks: apt.packageRemarks || null,
      package_updated_at: toIsoTimestampOrNull(apt.packageUpdatedAt),
      final_surgery_amount: toFiniteNumberOrNull(apt.finalSurgeryAmount),
      surgery_completed_date: surgeryCompletedDate,
      revenue: toFiniteNumberOrNull(apt.revenue),
      cancellation_reason: apt.cancellationReason || null,
      surgery_cancelled_at: toIsoTimestampOrNull(apt.surgeryCancelledAt),
      surgery_cancelled_by: apt.surgeryCancelledBy || null,
      lead_status: apt.leadStatus || 'Open',
      lead_closed_at: toIsoTimestampOrNull(apt.leadClosedAt),
      lead_closed_by: apt.leadClosedBy || null,
      occupation: apt.occupation || null,
      has_insurance: apt.hasInsurance ? String(apt.hasInsurance) : 'No',
      insurance_company: apt.insuranceCompany || null,
      registration_completed: Boolean(apt.registrationCompleted || isClinicalStage),
      registered_at: toIsoTimestampOrNull(apt.registeredAt),
      registered_by: apt.registeredBy || null,
      arrival_date: toIsoDateOrNull(apt.arrivalDate),
      arrived_at: toIsoTimestampOrNull(apt.arrivedAt),
      booked_by: apt.bookedBy || null,
      booked_by_role: apt.bookedByRole || null,
      original_booked_by: apt.originalBookedBy || null,
      salesperson_name: apt.salespersonName || apt.salesPersonName || null,
      acquire_opd_member_name: apt.acquireOpdMemberName || null,
      booking_date: toIsoDateOrNull(apt.bookingDate),
    };

    if (isValidUuid(apt.previousAppointmentId)) {
      himasPayload.previous_appointment_id = apt.previousAppointmentId;
    }
    if (isValidUuid(apt.bookedByUserId)) {
      himasPayload.booked_by_user_id = apt.bookedByUserId;
    }
    if (isValidUuid(apt.originalBookedByUserId)) {
      himasPayload.original_booked_by_user_id = apt.originalBookedByUserId;
    }
    if (isValidUuid(apt.registeredByUserId)) {
      himasPayload.registered_by_user_id = apt.registeredByUserId;
    }

    let himasHardError: any = null;
    try {
      const himasSyncRes = await upsertAppointmentWithAdaptiveFallback(
        client,
        'himas_appointments',
        himasPayload,
        {
          syncHospitalFn: syncMatchedHospital,
          fallbackStripColumns: [
            'follow_up_time',
            'next_follow_up_date',
            'next_follow_up_time',
            'last_follow_up_date',
            'last_follow_up_time',
            'follow_up_notes',
            'follow_up_status',
            'follow_up_completed_at',
            'follow_up_completed_by',
            'follow_up_type',
            'surgery_completed_date',
            'lead_status',
            'lead_closed_at',
            'lead_closed_by',
            'package_amount',
            'package_remarks',
            'package_updated_at',
            'final_surgery_amount',
            'not_arrived_reason',
            'not_arrived_updated_by',
            'not_arrived_at',
            'acquire_opd_member_name',
            'cancellation_reason',
            'surgery_cancelled_at',
            'surgery_cancelled_by',
            'revenue',
          ],
        }
      );

      if (himasSyncRes.error) {
        const msg = String(himasSyncRes.error.message || '');
        const code = String(himasSyncRes.error.code || '');
        const isMirrorRlsOnly = code === '42501' && !hasServiceRoleClient && !hmsHardError;
        if (isMirrorRlsOnly) {
          console.warn(`Skipped mirror sync to himas_appointments (RLS policy without service role): ${msg}`);
        } else {
          console.error(`Error syncing to himas_appointments [${code}]: ${msg}`);
          himasHardError = himasSyncRes.error;
        }
      }
    } catch (err: any) {
      console.error(`Exception syncing to himas_appointments: ${err?.message || String(err)}`);
    }

    const isHmsRlsOnly =
      hmsHardError &&
      String(hmsHardError.code || '') === '42501' &&
      !hasServiceRoleClient &&
      !himasHardError;
    if (hmsHardError && !isHmsRlsOnly) {
      return { error: hmsHardError };
    }
    if (himasHardError) {
      return { error: himasHardError };
    }
    return { error: null };
  } catch (err: any) {
    return { error: err };
  }
}

async function fetchAllSupabaseRows(
  client: any,
  tableName: string,
  pageSize = 1000
): Promise<any[] | null> {
  const allRows: any[] = [];
  let from = 0;
  while (true) {
    const res = await client
      .schema('public')
      .from(tableName)
      .select('*')
      .range(from, from + pageSize - 1);
    if (res.error || !Array.isArray(res.data)) {
      return allRows.length > 0 ? allRows : null;
    }
    allRows.push(...res.data);
    if (res.data.length < pageSize) {
      break;
    }
    from += pageSize;
  }
  return allRows;
}

async function loadMergedAppointments(reqHeaders?: any): Promise<any[]> {
  const localApts = ((db.appointments || []) as any[]).map((a) => ({ ...a }));
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client) return localApts;

  try {
    let hmsData: any[] | null = null;
    try {
      hmsData = await fetchAllSupabaseRows(client, 'hms_appointments');
    } catch {
      hmsData = null;
    }

    let himasData: any[] | null = null;
    try {
      himasData = await fetchAllSupabaseRows(client, 'himas_appointments');
    } catch {
      himasData = null;
    }

    const himasById = new Map<string, any>();
    if (Array.isArray(himasData)) {
      for (const row of himasData) {
        if (row && row.id) {
          himasById.set(String(row.id).trim(), row);
        }
      }
    }

    const merged = [...localApts];
    const localById = new Map<string, number>();
    merged.forEach((a, idx) => {
      if (a.id) localById.set(String(a.id).trim(), idx);
    });

    const pickNonEmpty = (primary: any, secondary: any) =>
      primary !== undefined && primary !== null && primary !== '' ? primary : secondary;

    if (Array.isArray(hmsData)) {
      for (const row of hmsData) {
        if (!row || !row.id) continue;
        const rowId = String(row.id).trim();
        const himasRow = himasById.get(rowId);
        const resolvedStatus = resolveMergedAppointmentStatus(row, himasRow);
        const combined = himasRow
          ? {
              ...row,
              ...himasRow,
              hospital_id: pickNonEmpty(row.hospital_id, himasRow.hospital_id),
              appointment_date: pickNonEmpty(row.appointment_date, himasRow.appointment_date),
              appointment_time: pickNonEmpty(row.appointment_time, himasRow.appointment_time),
              booking_date: pickNonEmpty(row.booking_date, himasRow.booking_date),
              booking_source: pickNonEmpty(row.booking_source, himasRow.booking_source),
              doctor_name: pickNonEmpty(row.doctor_name, himasRow.doctor_name),
              department: pickNonEmpty(row.department, himasRow.department),
              chief_complaint: pickNonEmpty(row.chief_complaint, himasRow.chief_complaint),
              patient_name: pickNonEmpty(row.patient_name, himasRow.patient_name),
              created_at: pickNonEmpty(row.created_at, himasRow.created_at),
              patient_id:
                himasRow.patient_code ||
                (!isValidUuid(String(row.patient_id || '')) ? row.patient_id : '') ||
                himasRow.patient_id,
              phone: himasRow.patient_mobile || row.phone || '',
              status: resolvedStatus,
              resolved_status: resolvedStatus,
              follow_up_date: pickNonEmpty(row.follow_up_date, himasRow.follow_up_date),
              follow_up_time: pickNonEmpty(row.follow_up_time, himasRow.follow_up_time),
              next_follow_up_date: pickNonEmpty(row.next_follow_up_date, himasRow.next_follow_up_date || himasRow.follow_up_date),
              next_follow_up_time: pickNonEmpty(row.next_follow_up_time, himasRow.next_follow_up_time),
              last_follow_up_date: pickNonEmpty(row.last_follow_up_date, himasRow.last_follow_up_date),
              last_follow_up_time: pickNonEmpty(row.last_follow_up_time, himasRow.last_follow_up_time),
              follow_up_remarks: pickNonEmpty(row.follow_up_remarks, himasRow.follow_up_remarks),
              follow_up_notes: pickNonEmpty(row.follow_up_notes, himasRow.follow_up_notes),
              follow_up_conversation_notes: pickNonEmpty(row.follow_up_conversation_notes, himasRow.follow_up_conversation_notes),
              follow_up_status: pickNonEmpty(row.follow_up_status, himasRow.follow_up_status),
              follow_up_type: pickNonEmpty(row.follow_up_type, himasRow.follow_up_type),
              follow_up_completed_at: pickNonEmpty(row.follow_up_completed_at, himasRow.follow_up_completed_at),
              follow_up_completed_by: pickNonEmpty(row.follow_up_completed_by, himasRow.follow_up_completed_by),
              follow_up_history: Array.isArray(row.follow_up_history) && row.follow_up_history.length > 0 ? row.follow_up_history : himasRow.follow_up_history,
              surgery_date: pickNonEmpty(himasRow.surgery_date, row.surgery_date),
              surgery_name: pickNonEmpty(himasRow.surgery_name, row.surgery_name),
              surgeon_name: pickNonEmpty(himasRow.surgeon_name, row.surgeon_name),
              surgery_budget: pickNonEmpty(himasRow.surgery_budget, row.surgery_budget),
              package_amount: pickNonEmpty(himasRow.package_amount, row.package_amount),
              package_remarks: pickNonEmpty(himasRow.package_remarks, row.package_remarks),
              package_updated_at: pickNonEmpty(himasRow.package_updated_at, row.package_updated_at),
              final_surgery_amount: pickNonEmpty(himasRow.final_surgery_amount, row.final_surgery_amount),
              surgery_completed_date: pickNonEmpty(himasRow.surgery_completed_date, row.surgery_completed_date),
              lead_status: pickNonEmpty(row.lead_status, himasRow.lead_status),
              lead_closed_at: pickNonEmpty(row.lead_closed_at, himasRow.lead_closed_at),
              lead_closed_by: pickNonEmpty(row.lead_closed_by, himasRow.lead_closed_by),
            }
          : {
              ...row,
              resolved_status: resolvedStatus,
            };
        const mapped = mapSupabaseAppointmentRow(combined);

        const existingIdx = localById.get(rowId);
        if (existingIdx !== undefined) {
          merged[existingIdx] = { ...merged[existingIdx], ...mapped };
        } else {
          localById.set(rowId, merged.length);
          merged.push(mapped);
        }
      }
    }

    if (Array.isArray(himasData)) {
      for (const row of himasData) {
        if (!row || !row.id) continue;
        const rowId = String(row.id).trim();
        if (!localById.has(rowId)) {
          const resolvedStatus = resolveMergedAppointmentStatus(null, row);
          const mapped = mapSupabaseAppointmentRow({
            ...row,
            resolved_status: resolvedStatus,
          });
          localById.set(rowId, merged.length);
          merged.push(mapped);
        }
      }
    }

    merged.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    db.appointments = merged as any;
    return merged;
  } catch {
    return localApts;
  }
}

function mapSupabaseFollowUpRow(row: any): any {
  if (!row || typeof row !== 'object') return row;
  return {
    id: String(row.id || ''),
    patientId: String(row.patient_id ?? row.patientId ?? ''),
    patientRecordId: String(row.patient_record_id ?? row.patientRecordId ?? ''),
    patientName: String(row.patient_name ?? row.patientName ?? ''),
    patientMobile: String(row.patient_mobile ?? row.patientMobile ?? ''),
    hospitalId: String(row.hospital_id ?? row.hospitalId ?? ''),
    appointmentId: row.appointment_id ?? row.appointmentId ?? undefined,
    followUpType: normalizeFollowUpTypeValue(row.follow_up_type ?? row.followUpType),
    scheduledDate: row.scheduled_date ? String(row.scheduled_date).slice(0, 10) : String(row.scheduledDate || '').slice(0, 10),
    scheduledTime: String(row.scheduled_time ?? row.scheduledTime ?? ''),
    status: normalizeFollowUpWorkflowStatus(row.status),
    latestNote: String(row.latest_note ?? row.latestNote ?? ''),
    notesHistory: normalizeNotesHistoryArray(row.notes_history ?? row.notesHistory),
    assignedStaffId: String(row.assigned_staff_id ?? row.assignedStaffId ?? ''),
    assignedStaffName: String(row.assigned_staff_name ?? row.assignedStaffName ?? ''),
    completedAt: String(row.completed_at ?? row.completedAt ?? ''),
    completedDate: row.completed_date ? String(row.completed_date).slice(0, 10) : String(row.completedDate || '').slice(0, 10),
    completedTime: String(row.completed_time ?? row.completedTime ?? ''),
    completedBy: String(row.completed_by ?? row.completedBy ?? ''),
    completedByUserId: String(row.completed_by_user_id ?? row.completedByUserId ?? ''),
    completedNotes: String(row.completed_notes ?? row.completedNotes ?? ''),
    createdAt: String(row.created_at ?? row.createdAt ?? ''),
    createdBy: String(row.created_by ?? row.createdBy ?? ''),
    createdByUserId: String(row.created_by_user_id ?? row.createdByUserId ?? ''),
    updatedAt: String(row.updated_at ?? row.updatedAt ?? ''),
    updatedBy: String(row.updated_by ?? row.updatedBy ?? ''),
  };
}

async function syncFollowUpRecordToSupabase(record: any, reqHeaders?: any): Promise<{ error: any | null }> {
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client || !record) return { error: null };

  try {
    const rawId = String(record.id || '').trim();
    const cleanId = rawId.startsWith('fu-') ? rawId.slice(3) : rawId;
    let validId = isValidUuid(cleanId) ? cleanId : (isValidUuid(rawId) ? rawId : crypto.randomUUID());

    const rawHospId = String(record.hospitalId || '').trim();
    const cleanHospId = rawHospId.startsWith('hosp-') ? rawHospId.slice(5) : rawHospId;
    const validHospId = isValidUuid(cleanHospId) ? cleanHospId : (isValidUuid(rawHospId) ? rawHospId : null);

    const rawAptId = String(record.appointmentId || '').trim();
    const cleanAptId = rawAptId.startsWith('apt-') ? rawAptId.slice(4) : rawAptId;
    const validAptId = isValidUuid(cleanAptId) ? cleanAptId : (isValidUuid(rawAptId) ? rawAptId : null);

    // If linked to an appointment, reuse the existing Supabase row ID so we update in-place instead of duplicating
    if (validAptId) {
      try {
        const existingLookup = await client
          .schema('public')
          .from('hms_patient_followups')
          .select('id')
          .eq('appointment_id', validAptId)
          .maybeSingle();
        if (!existingLookup.error && existingLookup.data?.id && isValidUuid(String(existingLookup.data.id))) {
          validId = String(existingLookup.data.id);
        }
      } catch {
        // proceed with validId
      }
    }

    // Stabilize record.id in memory so repeated updates always target the exact same row
    if (record.id !== validId) {
      record.id = validId;
    }

    const payload: any = {
      id: validId,
      patient_id: String(record.patientId || record.patientRecordId || record.id || ''),
      patient_record_id: record.patientRecordId || null,
      patient_name: record.patientName || '',
      patient_mobile: record.patientMobile || '',
      hospital_id: validHospId,
      appointment_id: validAptId,
      follow_up_type: normalizeFollowUpTypeValue(record.followUpType),
      scheduled_date: record.scheduledDate ? String(record.scheduledDate).slice(0, 10) : getLocalIsoDate(),
      scheduled_time: record.scheduledTime || '',
      status: normalizeFollowUpWorkflowStatus(record.status),
      latest_note: record.latestNote || '',
      notes_history: Array.isArray(record.notesHistory) ? record.notesHistory : [],
      assigned_staff_id: record.assignedStaffId || null,
      assigned_staff_name: record.assignedStaffName || '',
      completed_at: record.completedAt || null,
      completed_date: record.completedDate ? String(record.completedDate).slice(0, 10) : null,
      completed_time: record.completedTime || '',
      completed_by: record.completedBy || '',
      completed_by_user_id: record.completedByUserId || null,
      completed_notes: record.completedNotes || '',
      created_at: record.createdAt || new Date().toISOString(),
      created_by: record.createdBy || '',
      created_by_user_id: record.createdByUserId || null,
      updated_at: record.updatedAt || new Date().toISOString(),
      updated_by: record.updatedBy || '',
    };

    let res = await client
      .schema('public')
      .from('hms_patient_followups')
      .upsert(payload, { onConflict: 'id' })
      .select('id, created_at, updated_at')
      .maybeSingle();

    if (res.error && String(res.error.code || '') === '23505' && validAptId) {
      // Unique constraint collision on appointment_id — update directly by appointment_id
      const updatePayload = { ...payload };
      delete updatePayload.id;
      res = await client
        .schema('public')
        .from('hms_patient_followups')
        .update(updatePayload)
        .eq('appointment_id', validAptId)
        .select('id, created_at, updated_at')
        .maybeSingle();
    }

    if (res.error && String(res.error.code || '') === '23503') {
      const errMsg = String(res.error.message || '').toLowerCase();
      const stripped = errMsg.includes('hospital')
        ? { ...payload, hospital_id: null }
        : errMsg.includes('appointment')
          ? { ...payload, appointment_id: null }
          : { ...payload, hospital_id: null };
      res = await client
        .schema('public')
        .from('hms_patient_followups')
        .upsert(stripped, { onConflict: 'id' })
        .select('id, created_at, updated_at')
        .maybeSingle();
    }

    if (res.error) {
      const msg = String(res.error.message || '');
      const code = String(res.error.code || '');
      if (code === 'PGRST205' || /relation "public\.hms_patient_followups" does not exist|Could not find the table/i.test(msg)) {
        return { error: null };
      }
      return { error: res.error };
    }
    if (res.data) {
      if (res.data.id) record.id = String(res.data.id);
      if (res.data.created_at) record.createdAt = String(res.data.created_at);
      if (res.data.updated_at) record.updatedAt = String(res.data.updated_at);
    }
    return { error: null };
  } catch (err: any) {
    return { error: err };
  }
}

function isStageFollowUpStatus(status: unknown): boolean {
  const clean = String(status || '').trim().toLowerCase();
  return (
    clean === 'package proposal' ||
    clean === 'surgery recommended' ||
    clean === 'follow-up surgery' ||
    clean === 'follow up' ||
    clean === 'follow-up'
  );
}

function isClosedOrNonFollowUpStage(status: unknown): boolean {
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

function buildFollowUpRecordFromAppointment(apt: any): any | null {
  if (!apt || !apt.id) return null;
  const statusClean = String(apt.status || '').trim();
  const isCompleted = apt.followUpStatus === 'completed';
  const isLeadClosed = String(apt.leadStatus || '').trim() === 'Closed' || statusClean === 'Surgery Completed';
  const inFollowUpStage = isStageFollowUpStatus(statusClean);
  const rawDate = String(
    apt.nextFollowUpDate ||
      apt.followUpDate ||
      (inFollowUpStage && !isLeadClosed
        ? (apt.packageUpdatedAt ? String(apt.packageUpdatedAt).slice(0, 10) : '') ||
          apt.appointmentDate ||
          getLocalIsoDate()
        : '') ||
      (isCompleted ? apt.lastFollowUpDate || (apt.followUpCompletedAt ? String(apt.followUpCompletedAt).slice(0, 10) : '') : '')
  )
    .trim()
    .slice(0, 10);

  if (!rawDate || !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return null;
  }
  if (
    !isCompleted &&
    (statusClean === 'Cancelled' ||
      statusClean === 'Surgery Cancelled' ||
      statusClean === 'Not Arrived' ||
      statusClean === 'No Show')
  ) {
    return null;
  }

  const rawTime = String(apt.nextFollowUpTime || apt.followUpTime || apt.lastFollowUpTime || '').trim();
  const historyList = Array.isArray(apt.followUpHistory) ? apt.followUpHistory : [];
  const notesHistory = historyList.map((entry: any) => ({
    id: String(entry.id || `fnh-${crypto.randomUUID()}`),
    note: [entry.remarks, entry.conversationNotes].map((s) => String(s || '').trim()).filter(Boolean).join(' — '),
    createdAt: String(entry.updatedAt || entry.createdAt || apt.createdAt || new Date().toISOString()),
    createdBy: String(entry.updatedBy || entry.createdBy || apt.bookedBy || 'Staff'),
    createdByUserId: entry.createdByUserId ? String(entry.createdByUserId) : undefined,
    action: entry.status === 'completed' ? 'completed' : 'created',
    scheduledDate: String(entry.nextFollowUpDate || entry.followUpDate || rawDate).slice(0, 10),
    status: entry.status === 'completed' ? 'Follow-up Done' : 'Pending',
  }));

  const latestNote = String(
    apt.followUpNotes ||
      apt.followUpRemarks ||
      (notesHistory.length > 0 ? notesHistory[notesHistory.length - 1].note : '') ||
      apt.remarks ||
      ''
  ).trim();

  if (notesHistory.length === 0 && latestNote) {
    notesHistory.push({
      id: `fnh-${crypto.randomUUID()}`,
      note: latestNote,
      createdAt: String(apt.createdAt || new Date().toISOString()),
      createdBy: String(apt.bookedBy || 'Staff'),
      createdByUserId: apt.bookedByUserId ? String(apt.bookedByUserId) : undefined,
      action: isCompleted ? 'completed' : 'created',
      scheduledDate: rawDate,
      status: isCompleted ? 'Follow-up Done' : 'Pending',
    });
  }

  const hasReschedule =
    !isCompleted &&
    (historyList.length > 1 ||
      (Array.isArray(apt.statusHistory) &&
        apt.statusHistory.some((s: any) => s?.actionType === 'followup_reschedule')));
  const resolvedStatus: FollowUpWorkflowStatusType = isCompleted
    ? 'Follow-up Done'
    : hasReschedule
      ? 'Rescheduled'
      : 'Pending';

  const completedAt = isCompleted ? String(apt.followUpCompletedAt || '') : '';
  const completedDate = isCompleted
    ? (completedAt ? completedAt.slice(0, 10) : String(apt.lastFollowUpDate || rawDate).slice(0, 10))
    : '';
  const completedTime = isCompleted && completedAt
    ? formatLocalTimeHHMM(new Date(completedAt))
    : isCompleted
      ? String(apt.lastFollowUpTime || '')
      : '';

  const assignedStaffName = String(
    apt.salespersonName || apt.salesPersonName || apt.bookedBy || apt.originalBookedBy || 'Hospital Staff'
  ).trim();
  const assignedStaffId = String(apt.bookedByUserId || apt.originalBookedByUserId || '').trim();

  return {
    id: isValidUuid(String(apt.id)) ? String(apt.id) : `fu-${apt.id}`,
    patientId: String(apt.patientId || apt.id),
    patientRecordId: '',
    patientName: String(apt.patientName || ''),
    patientMobile: String(apt.patientMobile || ''),
    hospitalId: String(apt.hospitalId || ''),
    appointmentId: String(apt.id),
    followUpType: normalizeFollowUpTypeValue(apt.followUpType, apt.status),
    scheduledDate: rawDate,
    scheduledTime: rawTime,
    status: resolvedStatus,
    latestNote,
    notesHistory,
    assignedStaffId,
    assignedStaffName,
    completedAt,
    completedDate,
    completedTime,
    completedBy: isCompleted ? String(apt.followUpCompletedBy || '') : '',
    completedByUserId: '',
    completedNotes: isCompleted ? latestNote : '',
    createdAt: String(apt.createdAt || new Date().toISOString()),
    createdBy: String(apt.bookedBy || apt.originalBookedBy || 'Staff'),
    createdByUserId: String(apt.bookedByUserId || ''),
    updatedAt: String(apt.followUpCompletedAt || apt.createdAt || new Date().toISOString()),
    updatedBy: String(apt.followUpCompletedBy || apt.bookedBy || 'Staff'),
  };
}

async function loadMergedFollowUps(reqHeaders?: any): Promise<any[]> {
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  if (!Array.isArray((db as any).followUps)) {
    (db as any).followUps = [];
  }
  const localFollowUps = ((db as any).followUps as any[]).map((f) => ({
    ...f,
    followUpType: normalizeFollowUpTypeValue(f.followUpType),
    status: normalizeFollowUpWorkflowStatus(f.status),
    notesHistory: normalizeNotesHistoryArray(f.notesHistory),
  }));

  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  const merged = [...localFollowUps];
  const byId = new Map<string, number>();
  const byAptId = new Map<string, number>();

  const registerRecord = (rec: any, overwriteIfNewer = false) => {
    if (!rec || !rec.id) return;
    const idKey = String(rec.id).trim();
    const aptKey = rec.appointmentId ? String(rec.appointmentId).trim() : '';

    if (byId.has(idKey)) {
      if (overwriteIfNewer) {
        const idx = byId.get(idKey)!;
        const existing = merged[idx];
        const mergedHistory =
          Array.isArray(rec.notesHistory) && rec.notesHistory.length >= (existing.notesHistory?.length || 0)
            ? rec.notesHistory
            : existing.notesHistory || [];
        merged[idx] = { ...existing, ...rec, notesHistory: mergedHistory };
      }
      return;
    }
    if (aptKey && byAptId.has(aptKey)) {
      if (overwriteIfNewer) {
        const idx = byAptId.get(aptKey)!;
        const existing = merged[idx];
        const mergedHistory =
          Array.isArray(rec.notesHistory) && rec.notesHistory.length >= (existing.notesHistory?.length || 0)
            ? rec.notesHistory
            : existing.notesHistory || [];
        merged[idx] = { ...existing, ...rec, notesHistory: mergedHistory };
      }
      return;
    }

    const nextIdx = merged.length;
    merged.push(rec);
    byId.set(idKey, nextIdx);
    if (aptKey) byAptId.set(aptKey, nextIdx);
  };

  merged.forEach((f, idx) => {
    if (f.id) byId.set(String(f.id).trim(), idx);
    if (f.appointmentId) byAptId.set(String(f.appointmentId).trim(), idx);
  });

  if (client) {
    try {
      const res = await client.schema('public').from('hms_patient_followups').select('*');
      if (!res.error && Array.isArray(res.data)) {
        for (const row of res.data) {
          const mapped = mapSupabaseFollowUpRow(row);
          registerRecord(mapped, true);
        }
      }
    } catch {
      // ignore if hms_patient_followups is not yet created
    }
  }

  // Ensure existing appointment-linked follow-ups are represented without creating duplicates
  const allApts = Array.isArray(db.appointments) ? (db.appointments as any[]) : [];
  const aptById = new Map<string, any>();
  for (const apt of allApts) {
    if (!apt?.id) continue;
    const aptIdStr = String(apt.id).trim();
    aptById.set(aptIdStr, apt);
    if (byAptId.has(aptIdStr)) continue;
    const derived = buildFollowUpRecordFromAppointment(apt);
    if (derived) {
      registerRecord(derived, false);
    }
  }

  // Reconcile appointment-linked follow-ups with live appointment stages so outdated sections never appear
  for (let i = 0; i < merged.length; i++) {
    const rec = merged[i];
    const aptKey = rec.appointmentId ? String(rec.appointmentId).trim() : '';
    if (!aptKey) continue;
    const linkedApt = aptById.get(aptKey);
    if (!linkedApt) continue;

    const stageStatus = String(linkedApt.status || '').trim();
    const isLeadClosed = String(linkedApt.leadStatus || '').trim() === 'Closed' || stageStatus === 'Surgery Completed';
    const isAptFollowUpCompleted = linkedApt.followUpStatus === 'completed';

    if ((isClosedOrNonFollowUpStage(stageStatus) || isLeadClosed || isAptFollowUpCompleted) && rec.status !== 'Follow-up Done') {
      merged[i] = {
        ...rec,
        ...(isStageFollowUpStatus(stageStatus) ? { followUpType: normalizeFollowUpTypeValue(undefined, stageStatus) } : {}),
        status: 'Follow-up Done',
        completedAt: rec.completedAt || linkedApt.followUpCompletedAt || linkedApt.leadClosedAt || rec.updatedAt || new Date().toISOString(),
        completedDate: rec.completedDate || String(linkedApt.followUpCompletedAt || linkedApt.leadClosedAt || rec.updatedAt || getLocalIsoDate()).slice(0, 10),
        completedBy: rec.completedBy || linkedApt.followUpCompletedBy || linkedApt.leadClosedBy || rec.updatedBy || 'Staff',
      };
    } else if (isStageFollowUpStatus(stageStatus) && !isLeadClosed) {
      const expectedType = normalizeFollowUpTypeValue(undefined, stageStatus);
      if (rec.followUpType !== expectedType) {
        merged[i] = { ...rec, followUpType: expectedType };
      }
    }
  }

  // Enrich patientRecordId / hospitalId from db.patients if missing
  const allPats = Array.isArray(db.patients) ? (db.patients as any[]) : [];
  for (const rec of merged) {
    if (!rec.patientRecordId || !rec.patientMobile || !rec.hospitalId) {
      const matchedPat = allPats.find(
        (p) =>
          (rec.patientId && (p.patientId === rec.patientId || p.id === rec.patientId)) ||
          (rec.patientMobile &&
            String(p.mobile || '').replace(/\D/g, '').slice(-10) ===
              String(rec.patientMobile || '').replace(/\D/g, '').slice(-10))
      );
      if (matchedPat) {
        if (!rec.patientRecordId) rec.patientRecordId = matchedPat.id || '';
        if (!rec.patientId && matchedPat.patientId) rec.patientId = matchedPat.patientId;
        if (!rec.patientMobile && matchedPat.mobile) rec.patientMobile = matchedPat.mobile;
        if (!rec.hospitalId && matchedPat.hospitalId) rec.hospitalId = matchedPat.hospitalId;
      }
    }
  }

  (db as any).followUps = merged;
  return merged;
}

function normalizeServerPatientNoteKey(val: unknown): string {
  return String(val || '').trim().toLowerCase();
}

function normalizeServerPatientNoteMobile(val: unknown): string {
  const digits = String(val || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function matchesServerPatientNoteTarget(
  note: any,
  target: { patientId?: string; caseNumber?: string; patientRecordId?: string; patientMobile?: string; appointmentId?: string }
): boolean {
  const tApt = normalizeServerPatientNoteKey(target.appointmentId);
  const nApt = normalizeServerPatientNoteKey(note.appointmentId);
  if (tApt && nApt && tApt === nApt) {
    return true;
  }
  const targetIds = new Set(
    [normalizeServerPatientNoteKey(target.patientId), normalizeServerPatientNoteKey(target.caseNumber)].filter(Boolean)
  );
  const noteIds = [
    normalizeServerPatientNoteKey(note.patientId),
    normalizeServerPatientNoteKey(note.caseNumber),
  ].filter(Boolean);
  if (noteIds.some((id) => targetIds.has(id))) {
    return true;
  }
  const tRec = normalizeServerPatientNoteKey(target.patientRecordId);
  const nRec = normalizeServerPatientNoteKey(note.patientRecordId);
  if (tRec && nRec && tRec === nRec) {
    return true;
  }
  const tMob = normalizeServerPatientNoteMobile(target.patientMobile);
  const nMob = normalizeServerPatientNoteMobile(note.patientMobile);
  if (tMob && nMob && tMob.length >= 10 && tMob === nMob) {
    return true;
  }
  return false;
}

function sortServerPatientNotesNewestFirst(notes: any[]): any[] {
  return [...notes].sort((a, b) => {
    const tA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
    return (Number.isNaN(tB) ? 0 : tB) - (Number.isNaN(tA) ? 0 : tA);
  });
}

const SERVER_KNOWN_NOTE_TYPES: Record<string, string> = {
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

function getServerDefaultNoteTypeForRole(role: unknown): string {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'sales' || clean.includes('sales')) return 'Sales Note';
  if (clean === 'front_desk' || clean === 'frontdesk' || clean.includes('front')) return 'Front Desk Note';
  if (clean === 'hospital_admin' || clean === 'hospital admin') return 'Hospital Admin Note';
  if (clean === 'admin' || clean === 'super admin' || clean === 'master admin') return 'Admin Note';
  return 'Staff Note';
}

function parseServerNoteTypeAndContent(
  rawNote: unknown,
  role?: unknown,
  explicitType?: unknown
): { noteType: string; content: string } {
  const raw = String(rawNote || '').trim();
  const match = raw.match(/^\[([^\]]{2,40})\]\s*([\s\S]*)$/);
  if (match) {
    const tagKey = match[1].trim().toLowerCase();
    const mapped = SERVER_KNOWN_NOTE_TYPES[tagKey];
    if (mapped) {
      return {
        noteType: mapped,
        content: match[2].trim() || raw,
      };
    }
  }
  const explicitKey = String(explicitType || '').trim().toLowerCase();
  const mappedExplicit = explicitKey ? SERVER_KNOWN_NOTE_TYPES[explicitKey] : undefined;
  return {
    noteType: mappedExplicit || getServerDefaultNoteTypeForRole(role),
    content: raw,
  };
}

function encodeServerNoteForStorage(noteText: string, noteType?: unknown, role?: unknown): string {
  const parsed = parseServerNoteTypeAndContent(noteText, role, noteType);
  const cleanBody = parsed.content.trim();
  if (!cleanBody) return '';
  const defaultType = getServerDefaultNoteTypeForRole(role);
  if (parsed.noteType && parsed.noteType !== defaultType) {
    return `[${parsed.noteType}] ${cleanBody}`;
  }
  return cleanBody;
}

function mapSupabasePatientNoteRow(row: any) {
  const rawRole = String(row.created_by_role ?? row.createdByRole ?? '');
  const parsed = parseServerNoteTypeAndContent(
    row.note ?? '',
    rawRole,
    row.note_type ?? row.noteType
  );
  return {
    id: String(row.id || ''),
    patientId: String(row.patient_id ?? row.patientId ?? ''),
    caseNumber: String(row.case_number ?? row.caseNumber ?? ''),
    patientRecordId: String(row.patient_record_id ?? row.patientRecordId ?? ''),
    appointmentId: String(row.appointment_id ?? row.appointmentId ?? ''),
    patientName: String(row.patient_name ?? row.patientName ?? ''),
    patientMobile: String(row.patient_mobile ?? row.patientMobile ?? ''),
    hospitalId: String(row.hospital_id ?? row.hospitalId ?? ''),
    note: parsed.content,
    noteType: parsed.noteType,
    createdAt: String(row.created_at ?? row.createdAt ?? ''),
    createdByUserId: String(row.created_by_user_id ?? row.createdByUserId ?? ''),
    createdByName: String(row.created_by_name ?? row.createdByName ?? 'Staff'),
    createdByRole: rawRole,
  };
}

async function syncPatientNoteToSupabase(
  record: any,
  reqHeaders?: any
): Promise<{ error: any | null; savedRow?: any }> {
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client || !record) return { error: null };

  try {
    const rawId = String(record.id || '').trim();
    const validId = isValidUuid(rawId) ? rawId : crypto.randomUUID();
    const rawHospId = String(record.hospitalId || '').trim();
    const cleanHospId = rawHospId.startsWith('hosp-') ? rawHospId.slice(5) : rawHospId;
    const validHospId = isValidUuid(cleanHospId) ? cleanHospId : (isValidUuid(rawHospId) ? rawHospId : null);

    const rawAptId = String(record.appointmentId || '').trim();
    const cleanAptId = rawAptId.startsWith('apt-') ? rawAptId.slice(4) : rawAptId;
    const validAptId = isValidUuid(cleanAptId) ? cleanAptId : (isValidUuid(rawAptId) ? rawAptId : null);

    const encodedNote = encodeServerNoteForStorage(
      String(record.note || ''),
      record.noteType,
      record.createdByRole
    );

    // Omit created_at so PostgreSQL DEFAULT now() assigns the authoritative database timestamp
    const basePayload: any = {
      id: validId,
      patient_id: String(record.patientId || record.caseNumber || record.patientRecordId || ''),
      case_number: String(record.caseNumber || ''),
      patient_record_id: String(record.patientRecordId || ''),
      patient_name: String(record.patientName || 'Patient'),
      patient_mobile: String(record.patientMobile || ''),
      hospital_id: validHospId,
      note: encodedNote || String(record.note || ''),
      created_by_user_id: String(record.createdByUserId || ''),
      created_by_name: String(record.createdByName || 'Staff'),
      created_by_role: String(record.createdByRole || ''),
    };
    const payload = validAptId ? { ...basePayload, appointment_id: validAptId } : basePayload;

    let res = await client
      .schema('public')
      .from('hms_patient_notes')
      .insert(payload)
      .select('*')
      .maybeSingle();

    // Graceful fallback if appointment_id column has not been migrated yet
    if (
      res.error &&
      validAptId &&
      (String(res.error.code || '') === '42703' ||
        String(res.error.code || '') === 'PGRST204' ||
        /appointment_id/i.test(String(res.error.message || '')))
    ) {
      res = await client
        .schema('public')
        .from('hms_patient_notes')
        .insert(basePayload)
        .select('*')
        .maybeSingle();
    }

    if (res.error && String(res.error.code || '') === '23503') {
      const errMsg = String(res.error.message || '').toLowerCase();
      const retryPayload = errMsg.includes('appointment')
        ? { ...basePayload }
        : { ...basePayload, hospital_id: null };
      res = await client
        .schema('public')
        .from('hms_patient_notes')
        .insert(retryPayload)
        .select('*')
        .maybeSingle();
    }

    if (res.error) {
      const msg = String(res.error.message || '');
      const code = String(res.error.code || '');
      if (code === 'PGRST205' || /relation "public\.hms_patient_notes" does not exist|Could not find the table/i.test(msg)) {
        return { error: null };
      }
      return { error: res.error };
    }

    const mapped = res.data ? mapSupabasePatientNoteRow(res.data) : undefined;
    if (mapped) {
      record.id = mapped.id || validId;
      if (mapped.createdAt) {
        record.createdAt = mapped.createdAt;
      }
    }
    return { error: null, savedRow: mapped };
  } catch (err: any) {
    return { error: err };
  }
}

async function loadMergedPatientNotes(reqHeaders?: any): Promise<any[]> {
  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  if (!Array.isArray((db as any).patientNotes)) {
    (db as any).patientNotes = [];
  }
  const localNotes = ((db as any).patientNotes as any[]).filter((n) => n && n.id && n.note);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;

  const byId = new Map<string, any>();
  for (const item of localNotes) {
    byId.set(String(item.id).trim(), item);
  }

  if (client) {
    try {
      const res = await client
        .schema('public')
        .from('hms_patient_notes')
        .select('*')
        .order('created_at', { ascending: false });
      if (!res.error && Array.isArray(res.data)) {
        for (const row of res.data) {
          const mapped = mapSupabasePatientNoteRow(row);
          if (mapped.id) {
            const existing = byId.get(mapped.id);
            byId.set(mapped.id, {
              ...(existing || {}),
              ...mapped,
              appointmentId: mapped.appointmentId || existing?.appointmentId || '',
            });
          }
        }
      }
    } catch {
      // ignore if hms_patient_notes migration has not been run yet
    }
  }

  const merged = sortServerPatientNotesNewestFirst(Array.from(byId.values()));
  (db as any).patientNotes = merged;
  return merged;
}

async function createAndSyncPatientNoteRecord(params: {
  user: StoredUser;
  noteText: string;
  noteType?: string;
  patientId: string;
  caseNumber?: string;
  patientRecordId?: string;
  appointmentId?: string;
  patientName: string;
  patientMobile?: string;
  hospitalId?: string;
  reqHeaders?: any;
}): Promise<{ note: any; deduplicated: boolean; error: any | null }> {
  const parsed = parseServerNoteTypeAndContent(params.noteText, params.user.role, params.noteType);
  const cleanNote = parsed.content;
  const resolvedNoteType = parsed.noteType;
  const notesList = Array.isArray((db as any).patientNotes)
    ? ((db as any).patientNotes as any[])
    : ((db as any).patientNotes = []);

  const targetMatch = {
    patientId: params.patientId,
    caseNumber: params.caseNumber || '',
    patientRecordId: params.patientRecordId || '',
    patientMobile: params.patientMobile || '',
    appointmentId: params.appointmentId || '',
  };

  // Prevent accidental duplicate note rows from rapid double-submits (same user, same patient, identical text within 5s)
  const nowMs = Date.now();
  const recentDuplicate = notesList.find((existing) => {
    if (!existing) return false;
    if (String(existing.createdByUserId || '') !== String(params.user.id || '')) return false;
    if (String(existing.note || '').trim() !== cleanNote) return false;
    if (!matchesServerPatientNoteTarget(existing, targetMatch)) return false;
    const existingMs = existing.createdAt ? new Date(existing.createdAt).getTime() : 0;
    return !Number.isNaN(existingMs) && Math.abs(nowMs - existingMs) <= 5000;
  });

  if (recentDuplicate) {
    return { note: recentDuplicate, deduplicated: true, error: null };
  }

  const createdNote: any = {
    id: crypto.randomUUID(),
    patientId: String(params.patientId || params.caseNumber || params.patientRecordId || '').trim(),
    caseNumber: String(params.caseNumber || '').trim(),
    patientRecordId: String(params.patientRecordId || '').trim(),
    appointmentId: String(params.appointmentId || '').trim(),
    patientName: String(params.patientName || 'Patient').trim(),
    patientMobile: String(params.patientMobile || '').trim(),
    hospitalId: String(params.hospitalId || '').trim(),
    note: cleanNote,
    noteType: resolvedNoteType,
    createdAt: new Date().toISOString(),
    createdByUserId: params.user.id,
    createdByName: params.user.name,
    createdByRole: params.user.role,
  };

  const syncRes = await syncPatientNoteToSupabase(createdNote, params.reqHeaders);
  if (syncRes.error) {
    return { note: null, deduplicated: false, error: syncRes.error };
  }

  // Ensure DB-returned timestamp is retained
  if (syncRes.savedRow?.createdAt) {
    createdNote.createdAt = syncRes.savedRow.createdAt;
  }

  notesList.unshift(createdNote);
  return { note: createdNote, deduplicated: false, error: null };
}

function canUserAccessPatientNoteTarget(
  user: StoredUser,
  target: { patientId?: string; caseNumber?: string; patientRecordId?: string; patientMobile?: string; appointmentId?: string }
): { allowed: boolean; exists: boolean; matchedPat: any | null; matchedApts: any[] } {
  const allPats = Array.isArray(db.patients) ? (db.patients as any[]) : [];
  const allApts = Array.isArray(db.appointments) ? (db.appointments as any[]) : [];

  const targetAptId = String(target.appointmentId || '').trim();
  const directApt = targetAptId
    ? allApts.find((a) => String(a.id || '').trim() === targetAptId) || null
    : null;

  const targetIds = new Set(
    [
      normalizeServerPatientNoteKey(target.patientId),
      normalizeServerPatientNoteKey(target.caseNumber),
      normalizeServerPatientNoteKey(directApt?.patientId),
    ].filter(Boolean)
  );
  const tRec = normalizeServerPatientNoteKey(target.patientRecordId);
  const tMob = normalizeServerPatientNoteMobile(target.patientMobile || directApt?.patientMobile);

  const matchedPats = allPats.filter((p) => {
    if (tRec && normalizeServerPatientNoteKey(p.id) === tRec) return true;
    if (
      targetIds.has(normalizeServerPatientNoteKey(p.patientId)) ||
      targetIds.has(normalizeServerPatientNoteKey(p.caseNumber)) ||
      targetIds.has(normalizeServerPatientNoteKey(p.id))
    ) {
      return true;
    }
    const pMob = normalizeServerPatientNoteMobile(p.mobile);
    return Boolean(tMob && pMob && tMob.length >= 10 && tMob === pMob);
  });

  const matchedPat = matchedPats[0] || null;
  const patIds = new Set(targetIds);
  if (matchedPat) {
    if (matchedPat.patientId) patIds.add(normalizeServerPatientNoteKey(matchedPat.patientId));
    if (matchedPat.caseNumber) patIds.add(normalizeServerPatientNoteKey(matchedPat.caseNumber));
  }
  const patMob = normalizeServerPatientNoteMobile(matchedPat?.mobile || target.patientMobile || directApt?.patientMobile);

  const matchedApts = allApts.filter((a) => {
    if (targetAptId && String(a.id || '').trim() === targetAptId) return true;
    if (patIds.has(normalizeServerPatientNoteKey(a.patientId))) return true;
    const aMob = normalizeServerPatientNoteMobile(a.patientMobile);
    return Boolean(patMob && aMob && patMob.length >= 10 && patMob === aMob);
  });

  const exists = matchedPats.length > 0 || matchedApts.length > 0;
  if (user.role === 'admin') {
    return { allowed: true, exists, matchedPat, matchedApts };
  }
  if (!exists) {
    return { allowed: false, exists: false, matchedPat: null, matchedApts: [] };
  }

  const allowed =
    matchedPats.some((p) => canUserAccessPatientRecord(user, p)) ||
    matchedApts.some((a) => canUserAccessAppointment(user, a));

  return { allowed, exists, matchedPat, matchedApts };
}

async function upsertAppointmentDerivedFollowUp(
  apt: any,
  actor: { id?: string; name?: string },
  action: 'created' | 'note_updated' | 'rescheduled' | 'completed',
  noteText?: string,
  reqHeaders?: any
): Promise<any | null> {
  await loadMergedFollowUps(reqHeaders);
  const list = (db as any).followUps as any[];
  const aptId = String(apt?.id || '').trim();
  if (!aptId) return null;

  const matchingIndices: number[] = [];
  for (let i = 0; i < list.length; i++) {
    if (String(list[i]?.appointmentId || '').trim() === aptId) {
      matchingIndices.push(i);
    }
  }
  const existingIdx =
    matchingIndices.find((i) => list[i]?.status !== 'Follow-up Done') ??
    (matchingIndices.length > 0 ? matchingIndices[0] : -1);
  const now = new Date().toISOString();
  const actorName = String(actor?.name || 'Staff').trim();
  const derived = buildFollowUpRecordFromAppointment(apt);

  if (existingIdx !== -1) {
    const existing = list[existingIdx];
    const cleanNote = String(noteText ?? derived?.latestNote ?? existing.latestNote ?? '').trim();
    const prevNotes = normalizeNotesHistoryArray(existing.notesHistory);
    const lastHistNote = prevNotes.length > 0 ? prevNotes[prevNotes.length - 1].note : '';
    const nextStatus =
      action === 'completed'
        ? 'Follow-up Done'
        : action === 'rescheduled'
          ? 'Rescheduled'
          : action === 'created'
            ? 'Pending'
            : derived?.status || normalizeFollowUpWorkflowStatus(existing.status);
    const nextDate = derived?.scheduledDate || existing.scheduledDate;
    const nextTime = derived?.scheduledTime ?? existing.scheduledTime ?? '';

    if (cleanNote && (cleanNote !== lastHistNote || action === 'rescheduled' || action === 'completed')) {
      prevNotes.push({
        id: `fnh-${crypto.randomUUID()}`,
        note: cleanNote,
        createdAt: now,
        createdBy: actorName,
        createdByUserId: actor?.id,
        action,
        scheduledDate: nextDate,
        status: nextStatus,
      });
    }

    const resolvedTypeForApt = isStageFollowUpStatus(apt.status)
      ? normalizeFollowUpTypeValue(undefined, apt.status)
      : apt.followUpType
        ? normalizeFollowUpTypeValue(apt.followUpType, apt.status)
        : existing.followUpType || normalizeFollowUpTypeValue(undefined, apt.status);

    const updated = {
      ...existing,
      patientId: String(apt.patientId || existing.patientId),
      patientName: String(apt.patientName || existing.patientName),
      patientMobile: String(apt.patientMobile || existing.patientMobile),
      hospitalId: String(apt.hospitalId || existing.hospitalId),
      followUpType: resolvedTypeForApt,
      scheduledDate: nextDate,
      scheduledTime: nextTime,
      status: nextStatus,
      latestNote: cleanNote || existing.latestNote || '',
      notesHistory: prevNotes,
      ...(nextStatus === 'Follow-up Done'
        ? {
            completedAt: derived?.completedAt || now,
            completedDate: derived?.completedDate || getLocalIsoDate(),
            completedTime: derived?.completedTime || formatLocalTimeHHMM(),
            completedBy: derived?.completedBy || actorName,
            completedByUserId: actor?.id || existing.completedByUserId || '',
            completedNotes: cleanNote || existing.latestNote || '',
          }
        : {
            completedAt: '',
            completedDate: '',
            completedTime: '',
            completedBy: '',
            completedByUserId: '',
            completedNotes: '',
          }),
      updatedAt: now,
      updatedBy: actorName,
    };

    list[existingIdx] = updated;
    await syncFollowUpRecordToSupabase(updated, reqHeaders);

    // Close any stray duplicate active rows for the same appointmentId so a patient never appears in two stages
    for (const otherIdx of matchingIndices) {
      if (otherIdx === existingIdx) continue;
      const other = list[otherIdx];
      if (other && other.status !== 'Follow-up Done') {
        other.status = 'Follow-up Done';
        other.completedAt = now;
        other.completedDate = getLocalIsoDate();
        other.completedTime = formatLocalTimeHHMM();
        other.completedBy = actorName;
        other.updatedAt = now;
        other.updatedBy = actorName;
        await syncFollowUpRecordToSupabase(other, reqHeaders);
      }
    }
    return updated;
  }

  if (!derived) return null;
  if (noteText && String(noteText).trim()) {
    derived.latestNote = String(noteText).trim();
  }
  list.unshift(derived);
  await syncFollowUpRecordToSupabase(derived, reqHeaders);
  return derived;
}

function canUserAccessFollowUpRecord(user: StoredUser, record: any): boolean {
  if (!user || !record) return false;
  if (user.role === 'admin') return true;
  if (isHospitalScopedRole(user.role)) {
    return Boolean(user.hospitalId && record.hospitalId === user.hospitalId);
  }
  if (user.role === 'sales') {
    if (record.appointmentId) {
      const linkedApt = (db.appointments as any[]).find((a) => a.id === record.appointmentId);
      if (linkedApt) {
        return isAppointmentOwnedBySalesUser(linkedApt, user);
      }
    }
    if (record.createdByUserId && record.createdByUserId === user.id) return true;
    if (record.assignedStaffId && record.assignedStaffId === user.id) return true;
    const normMob = String(record.patientMobile || '').replace(/\D/g, '').slice(-10);
    return (db.appointments as any[]).some(
      (a) =>
        isAppointmentOwnedBySalesUser(a, user) &&
        ((record.patientId && a.patientId === record.patientId) ||
          (normMob && String(a.patientMobile || '').replace(/\D/g, '').slice(-10) === normMob))
    );
  }
  return false;
}

async function findExistingFrontDeskForHospital(
  hospitalId: string,
  excludeUserId?: string,
  reqHeaders?: any
): Promise<{ id: string; name: string; status: UserStatus } | null> {
  const localUsers = (db.users || []) as StoredUser[];
  const localMatch = localUsers.find(
    (u) => u.role === 'front_desk' && u.hospitalId === hospitalId && u.id !== excludeUserId
  );
  if (localMatch) {
    return { id: localMatch.id, name: localMatch.name, status: localMatch.status };
  }

  const { dataClient: client } = resolveSupabaseTargetClients(reqHeaders);
  if (client) {
    try {
      const { data } = await client
        .schema('public')
        .from('hms_user_profiles')
        .select('*')
        .eq('hospital_id', hospitalId);

      if (Array.isArray(data)) {
        const remoteMatch = data.find(
          (r) => normalizeUserRole(r?.role) === 'front_desk' && String(r?.id || '') !== excludeUserId
        );
        if (remoteMatch) {
          return {
            id: String(remoteMatch.id),
            name: String(remoteMatch.name || remoteMatch.email || 'Front Desk'),
            status: isProfileInactive(remoteMatch.status) ? 'inactive' : 'active',
          };
        }
      }
    } catch {
      // ignore if Supabase query fails; local check already enforced
    }
  }
  return null;
}

async function findDuplicateUserIdentity(
  cleanPhone: string,
  _email: string,
  excludeUserId?: string,
  reqHeaders?: any
): Promise<string | null> {
  const localUsers = (db.users || []) as StoredUser[];
  if (
    cleanPhone &&
    localUsers.some(
      (u) => u.id !== excludeUserId && normalizePhoneNumber(u.phone || '', '+91') === cleanPhone
    )
  ) {
    return 'A user with this phone number already exists.';
  }

  const { dataClient: client } = resolveSupabaseTargetClients(reqHeaders);
  if (client) {
    try {
      if (cleanPhone) {
        const { data: phoneRows } = await client
          .schema('public')
          .from('hms_user_profiles')
          .select('*')
          .eq('phone_normalized', cleanPhone);
        if (Array.isArray(phoneRows) && phoneRows.some((r) => r.id !== excludeUserId)) {
          return 'A user with this phone number already exists.';
        }
      }
    } catch {
      // fall through to local duplicate validation
    }
  }
  return null;
}

async function provisionSupabaseUserAccount(
  params: {
    id: string;
    name: string;
    cleanPhone: string;
    email?: string;
    password: string;
    role: UserRole;
    hospitalId: string | null;
    status: UserStatus;
    now: string;
  },
  reqHeaders?: any
): Promise<{ ok: true; authUserId: string | null } | { ok: false; status: number; error: string }> {
  const { url: projectUrl, dataClient: client, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const targetClient = adminClient || client;
  if (!targetClient) {
    return { ok: true, authUserId: null };
  }

  let authUserId: string | null = null;
  try {
    if (adminClient && params.cleanPhone) {
      try {
        const createPayload: Record<string, unknown> = {
          phone: params.cleanPhone,
          phone_confirm: true,
          password: params.password,
          user_metadata: {
            name: params.name,
            role: params.role,
            hospital_id: params.hospitalId,
            phone: params.cleanPhone,
          },
        };
        const { data: authData } = await adminClient.auth.admin.createUser(createPayload as any);
        authUserId = authData?.user?.id || null;
      } catch {
        // Proceed with profile-based scrypt authentication if phone auth is disabled in Supabase Auth
      }
    }

    const { error: profileErr } = await upsertSupabaseUserProfileRow(targetClient, {
      id: params.id,
      auth_user_id: authUserId,
      name: params.name,
      phone: params.cleanPhone,
      phone_normalized: params.cleanPhone,
      email: params.email || '',
      role: params.role,
      password: encodeScryptPassword(params.password),
      hospital_id: params.hospitalId,
      status: params.status,
      created_at: params.now,
      updated_at: params.now,
    });

    if (profileErr) {
      if (authUserId && adminClient) {
        await adminClient.auth.admin.deleteUser(authUserId).catch(() => {});
      }
      const errMsg = String(profileErr.message || '');
      if (/unique|duplicate/i.test(errMsg)) {
        return {
          ok: false,
          status: 409,
          error: 'Duplicate user or Front Desk assignment rejected by database constraint.',
        };
      }
      if (profileErr.code === 'PGRST205' || /Could not find the table .* in the schema cache|relation .* does not exist/i.test(errMsg)) {
        const alignment = inspectSupabaseUrlAlignment(reqHeaders);
        const mismatchHint = !alignment.aligned
          ? ` Project mismatch detected (active: ${alignment.activeProjectRef}, mismatched: ${alignment.mismatchedSources.join(', ')}).`
          : '';
        return {
          ok: false,
          status: 500,
          error:
            `Could not persist user profile on ${projectUrl}: ${errMsg}.${mismatchHint} Verify Production SUPABASE_URL matches the project containing public.hms_user_profiles, ensure "public" is in Exposed Schemas, and run "NOTIFY pgrst, 'reload schema';" in Supabase SQL Editor.`,
        };
      }
      return {
        ok: false,
        status: 500,
        error: `Could not persist user profile: ${errMsg || 'Unknown error'}`,
      };
    }

    return { ok: true, authUserId };
  } catch (err: any) {
    return {
      ok: false,
      status: 500,
      error: err?.message || 'Failed to provision user profile.',
    };
  }
}

async function updateSupabaseUserAccount(
  target: StoredUser,
  next: {
    name: string;
    phone: string;
    email: string;
    role: UserRole;
    hospitalId: string | null;
    status: UserStatus;
    updatedAt: string;
  },
  newPassword?: string,
  reqHeaders?: any
): Promise<{ ok: true; authUserId: string | null } | { ok: false; status: number; error: string }> {
  const { dataClient: client, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  if (!client) {
    return { ok: true, authUserId: target.authUserId ?? null };
  }

  try {
    let authUserId = target.authUserId || null;
    if (adminClient && !authUserId) {
      const { data: existingProfile } = await adminClient
        .schema('public')
        .from('hms_user_profiles')
        .select('*')
        .eq('id', target.id)
        .maybeSingle();
      authUserId = existingProfile?.auth_user_id || null;
    }

    if (adminClient && authUserId) {
      const updatePayload: Record<string, unknown> = {
        user_metadata: {
          name: next.name,
          role: next.role,
          hospital_id: next.hospitalId,
          phone: next.phone,
        },
      };
      if (newPassword) {
        updatePayload.password = newPassword;
      }
      if (next.email && next.email !== (target.email || '').trim().toLowerCase()) {
        updatePayload.email = next.email;
        updatePayload.email_confirm = true;
      }
      await adminClient.auth.admin
        .updateUserById(authUserId, updatePayload as any)
        .catch(() => {});
    }

    const rowData: Record<string, unknown> = {
      id: target.id,
      auth_user_id: authUserId,
      name: next.name,
      phone: next.phone,
      phone_normalized: next.phone,
      email: next.email || '',
      role: next.role,
      hospital_id: next.hospitalId,
      status: next.status,
      created_at: target.createdAt || next.updatedAt,
      updated_at: next.updatedAt,
    };
    if (newPassword) {
      rowData.password = encodeScryptPassword(newPassword);
    }

    const { error: profileErr } = await upsertSupabaseUserProfileRow(client, rowData);
    if (profileErr) {
      const errMsg = String(profileErr.message || '');
      if (/unique|duplicate/i.test(errMsg)) {
        return { ok: false, status: 409, error: 'Duplicate user or Front Desk assignment rejected.' };
      }
      return { ok: false, status: 500, error: `Could not update Supabase profile: ${errMsg}` };
    }

    return { ok: true, authUserId };
  } catch (err: any) {
    return { ok: false, status: 500, error: err?.message || 'Failed to update Supabase account.' };
  }
}

// User & Role Management (Master Admin only)
app.get('/api/users', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const merged = await loadMergedUsers(req.headers);
  res.json(merged.map(sanitizeUser));
});

app.post('/api/users', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const name = String(req.body?.name || '').trim();
  const countryCode = String(req.body?.countryCode || '+91').trim() || '+91';
  const rawPhone = String(req.body?.phone || '').trim();
  const cleanPhone = normalizePhoneNumber(rawPhone, countryCode);
  const email = '';
  const password = String(req.body?.password || '');
  const roleInput = req.body?.role;
  const statusInput: UserStatus = req.body?.status === 'inactive' ? 'inactive' : 'active';
  const reqHospitalId = req.body?.hospitalId ? String(req.body.hospitalId).trim() : null;

  if (!name) return res.status(400).json({ error: 'Full name is required.' });
  if (!rawPhone || !isValidPhoneNumber(rawPhone, countryCode)) {
    return res.status(400).json({ error: 'Valid phone number is required.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  if (!isValidUserRole(roleInput)) {
    return res.status(400).json({ error: 'Please select a valid role.' });
  }

  let effectiveHospitalId: string | null = null;
  if (roleInput === 'front_desk' || roleInput === 'hospital_admin') {
    effectiveHospitalId = reqHospitalId;
    if (!effectiveHospitalId) {
      return res.status(400).json({ error: 'Assigned hospital is required for hospital roles.' });
    }
    const targetHosp = (db.hospitals as any[]).find((h) => h.id === effectiveHospitalId);
    if (!targetHosp) {
      return res.status(400).json({ error: 'Selected hospital does not exist.' });
    }
  }

  // Strictly enforce ONE Front Desk account per hospital at database/backend level
  if (roleInput === 'front_desk' && effectiveHospitalId) {
    const existingFd = await findExistingFrontDeskForHospital(effectiveHospitalId, undefined, req.headers);
    if (existingFd) {
      return res.status(409).json({
        error: `This hospital already has a Front Desk account (${existingFd.name}). Each hospital can have only one Front Desk account — please edit or reactivate the existing account instead.`,
      });
    }
  }

  const dupError = await findDuplicateUserIdentity(cleanPhone, email, undefined, req.headers);
  if (dupError) {
    return res.status(409).json({ error: dupError });
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();

  // Provision through Supabase Auth & hms_user_profiles when Supabase is configured
  const supaProvision = await provisionSupabaseUserAccount(
    {
      id: userId,
      name,
      cleanPhone,
      email,
      password,
      role: roleInput,
      hospitalId: effectiveHospitalId,
      status: statusInput,
      now,
    },
    req.headers
  );
  if (!supaProvision.ok) {
    return res.status(supaProvision.status).json({ error: supaProvision.error });
  }

  const { hash, salt } = hashPassword(password);
  const newUser: StoredUser = {
    id: userId,
    authUserId: supaProvision.authUserId,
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

  const users = (db.users || []) as StoredUser[];
  users.push(newUser);
  db.users = users as any;
  saveDb();
  res.json(sanitizeUser(newUser));
});

app.put('/api/users/:id', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const { id } = req.params;
  const users = (db.users || []) as StoredUser[];
  let idx = users.findIndex((u) => u.id === id);
  let target: StoredUser | undefined = idx >= 0 ? users[idx] : undefined;

  const { dataClient: reqSupaClient } = resolveSupabaseTargetClients(req.headers);

  if (!target && reqSupaClient) {
    const merged = await loadMergedUsers(req.headers);
    target = merged.find((u) => u.id === id);
  }
  if (!target) return res.status(404).json({ error: 'User not found.' });

  const nextName = req.body?.name !== undefined ? String(req.body.name).trim() : target.name;
  const countryCode = String(req.body?.countryCode || '+91').trim() || '+91';
  const rawNextPhone = req.body?.phone !== undefined ? String(req.body.phone).trim() : target.phone;
  const nextPhone = normalizePhoneNumber(rawNextPhone, countryCode);
  const nextEmail = '';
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
  if (!isValidUserRole(nextRole)) {
    return res.status(400).json({ error: 'Invalid role selected.' });
  }

  const dupError = await findDuplicateUserIdentity(nextPhone, '', id, req.headers);
  if (dupError) {
    return res.status(409).json({ error: dupError });
  }

  if (target.id === actor.id && (nextStatus !== 'active' || nextRole !== actor.role)) {
    return res.status(400).json({ error: 'You cannot deactivate or change your own role while signed in.' });
  }

  if (target.role === 'admin' && (nextRole !== 'admin' || nextStatus !== 'active')) {
    const mergedUsers = await loadMergedUsers(req.headers);
    const otherActiveAdmins = mergedUsers.filter(
      (u) => u.id !== target!.id && u.role === 'admin' && u.status === 'active'
    );
    if (otherActiveAdmins.length === 0) {
      return res.status(400).json({ error: 'At least one active Admin user must remain in the system.' });
    }
  }

  let nextHospitalId: string | null = null;
  if (nextRole === 'front_desk' || nextRole === 'hospital_admin') {
    nextHospitalId =
      req.body?.hospitalId !== undefined
        ? String(req.body.hospitalId || '').trim()
        : target.hospitalId;
    if (!nextHospitalId || !(db.hospitals as any[]).some((h) => h.id === nextHospitalId)) {
      return res.status(400).json({ error: 'Valid assigned hospital is required.' });
    }
    if (nextRole === 'front_desk') {
      const otherFd = await findExistingFrontDeskForHospital(nextHospitalId, id, req.headers);
      if (otherFd) {
        return res.status(409).json({
          error: `This hospital already has a Front Desk account (${otherFd.name}). Each hospital can only have one Front Desk account.`,
        });
      }
    }
  }

  const rawNewPass = req.body?.password !== undefined ? String(req.body.password) : '';
  let passwordHash = target.passwordHash;
  let passwordSalt = target.passwordSalt;
  if (rawNewPass !== '') {
    if (rawNewPass.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    const hashed = hashPassword(rawNewPass);
    passwordHash = hashed.hash;
    passwordSalt = hashed.salt;
  }

  const updatedAt = new Date().toISOString();
  const supaUpdate = await updateSupabaseUserAccount(
    target,
    {
      name: nextName,
      phone: nextPhone,
      email: nextEmail,
      role: nextRole,
      hospitalId: nextHospitalId,
      status: nextStatus,
      updatedAt,
    },
    rawNewPass || undefined,
    req.headers
  );
  if (!supaUpdate.ok) {
    return res.status(supaUpdate.status).json({ error: supaUpdate.error });
  }

  const updatedUser: StoredUser = {
    ...target,
    authUserId: supaUpdate.authUserId ?? target.authUserId ?? null,
    name: nextName,
    phone: nextPhone,
    email: nextEmail,
    role: nextRole,
    hospitalId: nextHospitalId,
    status: nextStatus,
    passwordHash,
    passwordSalt,
    updatedAt,
  };

  if (idx >= 0) {
    users[idx] = updatedUser;
  } else {
    users.push(updatedUser);
  }

  db.users = users as any;
  saveDb();
  res.json(sanitizeUser(updatedUser));
});

app.delete('/api/users/:id', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const { id } = req.params;
  const users = (db.users || []) as StoredUser[];
  let target = users.find((u) => u.id === id);
  const { dataClient: profileClient, adminClient: deleteAdminClient } = resolveSupabaseTargetClients(req.headers);

  if (!target && profileClient) {
    const merged = await loadMergedUsers(req.headers);
    target = merged.find((u) => u.id === id);
  }
  if (!target) return res.status(404).json({ error: 'User not found.' });

  if (target.id === actor.id) {
    return res.status(400).json({ error: 'You cannot delete your own active account.' });
  }
  if (target.role === 'admin' && target.status === 'active') {
    const mergedUsers = await loadMergedUsers(req.headers);
    const otherActiveAdmins = mergedUsers.filter(
      (u) => u.id !== target!.id && u.role === 'admin' && u.status === 'active'
    );
    if (otherActiveAdmins.length === 0) {
      return res.status(400).json({ error: 'Cannot delete the last active Admin account.' });
    }
  }

  if (profileClient) {
    try {
      const { data: profileRow } = await profileClient
        .schema('public')
        .from('hms_user_profiles')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      const authUid = target.authUserId || profileRow?.auth_user_id || null;
      await profileClient.schema('public').from('hms_user_profiles').delete().eq('id', id);
      if (authUid && deleteAdminClient) {
        await deleteAdminClient.auth.admin.deleteUser(authUid).catch(() => {});
      }
    } catch {
      // continue local cleanup
    }
  }

  db.users = users.filter((u) => u.id !== id) as any;
  saveDb();
  res.json({ success: true });
});

// Hospitals
app.get('/api/hospitals', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const hospitals = await loadMergedHospitals(req.headers);
  if (isHospitalScopedRole(user.role)) {
    return res.json(hospitals.filter((h) => h.id === user.hospitalId));
  }
  res.json(hospitals);
});

app.post('/api/hospitals', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const name = String(req.body.name || '').trim();
  const phone = String(req.body.phone || '').trim();
  const adminPassword = String(req.body.adminPassword || '');
  const adminName = String(req.body.adminName || `${name} Admin`).trim();
  const adminPhone = String(req.body.adminPhone || phone).trim();

  if (!name) return res.status(400).json({ error: 'Hospital name is required.' });
  if (!phone || !isValidPhoneNumber(phone, '+91')) {
    return res.status(400).json({ error: 'Valid hospital mobile number is required.' });
  }

  const normHospitalPhone = normalizePhoneNumber(phone, '+91');
  const hospitals = await loadMergedHospitals(req.headers);
  if (
    hospitals.some(
      (h) =>
        h.name.toLowerCase() === name.toLowerCase() ||
        h.phone === phone ||
        normalizePhoneNumber(h.phone || '', '+91') === normHospitalPhone
    )
  ) {
    return res.status(409).json({ error: 'A hospital with this name or mobile number already exists.' });
  }

  const { dataClient, adminClient } = resolveSupabaseTargetClients(req.headers);
  const targetClient = adminClient || dataClient;
  if (targetClient) {
    try {
      const { data: remoteHospitals } = await targetClient
        .schema('public')
        .from('hms_hospitals')
        .select('*');
      if (Array.isArray(remoteHospitals)) {
        if (
          remoteHospitals.some(
            (h) =>
              String(h.name || '').trim().toLowerCase() === name.toLowerCase() ||
              String(h.phone || '').trim() === phone ||
              normalizePhoneNumber(String(h.phone || ''), '+91') === normHospitalPhone
          )
        ) {
          return res.status(409).json({ error: 'A hospital with this name or mobile number already exists.' });
        }
      }
    } catch {}
  }

  const normAdminPhone = normalizePhoneNumber(adminPhone || phone, '+91');
  if (adminPassword) {
    if (!normAdminPhone || !isValidPhoneNumber(adminPhone || phone, '+91')) {
      return res.status(400).json({ error: 'Valid Hospital Admin mobile number is required.' });
    }
    if (adminPassword.length < 6) {
      return res.status(400).json({ error: 'Hospital Admin password must be at least 6 characters.' });
    }
    const dupErr = await findDuplicateUserIdentity(normAdminPhone, '', undefined, req.headers);
    if (dupErr) {
      return res.status(409).json({ error: dupErr });
    }
  }

  const now = new Date().toISOString();
  const hospId = crypto.randomUUID();
  const newHosp = {
    id: hospId,
    name,
    code: req.body.code || name.slice(0, 3).toUpperCase() + '-' + Math.floor(100 + Math.random() * 900),
    address: req.body.address || '',
    phone: normHospitalPhone || phone,
    email: '',
    contactPerson: req.body.contactPerson || adminName,
    status: req.body.status || 'active',
    treatments: [],
    createdAt: now,
  };

  // 1. Create the hospital record in Supabase FIRST before provisioning admin user referencing its UUID
  let hospitalCreatedInSupabase = false;
  if (targetClient) {
    const syncRes = await syncHospitalToSupabase(newHosp, req.headers);
    if (syncRes.error) {
      const errCode = String(syncRes.error.code || '');
      const errMsg = String(syncRes.error.message || '');
      if (errCode === 'PGRST205' || /Could not find the table .* in the schema cache|relation .* does not exist/i.test(errMsg)) {
        return res.status(500).json({
          error: `Could not create hospital on Supabase: ${errMsg}. Verify hms_hospitals table exists in public schema and run schema reload.`,
        });
      }
      return res.status(500).json({ error: `Could not create hospital record in database: ${errMsg}` });
    }
    hospitalCreatedInSupabase = true;
  }

  let createdAdminUser: any = null;
  let adminUserToStore: StoredUser | null = null;
  if (normAdminPhone && adminPassword) {
    const adminUserId = crypto.randomUUID();
    const supaProvision = await provisionSupabaseUserAccount(
      {
        id: adminUserId,
        name: adminName,
        cleanPhone: normAdminPhone,
        email: '',
        password: adminPassword,
        role: 'hospital_admin',
        hospitalId: hospId,
        status: 'active',
        now,
      },
      req.headers
    );
    if (!supaProvision.ok) {
      // Handle failure without leaving incomplete records: cleanup hospital from Supabase if created
      if (hospitalCreatedInSupabase && targetClient) {
        try {
          await targetClient.schema('public').from('hms_hospitals').delete().eq('id', hospId);
        } catch {}
      }
      return res.status(supaProvision.status).json({ error: supaProvision.error });
    }

    const { hash, salt } = hashPassword(adminPassword);
    adminUserToStore = {
      id: adminUserId,
      authUserId: supaProvision.authUserId,
      name: adminName,
      phone: normAdminPhone,
      email: '',
      role: 'hospital_admin',
      hospitalId: hospId,
      status: 'active',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      createdBy: req.authUser?.name || 'Master Admin',
      updatedAt: now,
    };
    createdAdminUser = sanitizeUser(adminUserToStore);
  }

  hospitals.push(newHosp);
  db.hospitals = hospitals as any;
  if (adminUserToStore) {
    const users = (db.users || []) as StoredUser[];
    users.push(adminUserToStore);
    db.users = users as any;
  }

  saveDb();
  res.json({ hospital: newHosp, adminUser: createdAdminUser });
});

app.put('/api/hospitals/:id', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  await loadMergedHospitals(req.headers);
  const index = db.hospitals.findIndex((h) => h.id === id);
  if (index === -1) return res.status(404).json({ error: 'Hospital not found' });

  const existing: any = db.hospitals[index];
  const nextName = req.body?.name !== undefined ? String(req.body.name || '').trim() : existing.name;
  const nextPhone = req.body?.phone !== undefined ? String(req.body.phone || '').trim() : existing.phone;
  if (!nextName) return res.status(400).json({ error: 'Hospital name is required.' });
  if (req.body?.phone !== undefined && nextPhone && !isValidPhoneNumber(nextPhone, '+91')) {
    return res.status(400).json({ error: 'Valid hospital mobile number is required.' });
  }

  const normalizedPhone = nextPhone ? normalizePhoneNumber(nextPhone, '+91') || nextPhone : existing.phone;
  db.hospitals[index] = {
    ...existing,
    id,
    name: nextName,
    code: req.body?.code !== undefined ? String(req.body.code || '').trim() || existing.code : existing.code,
    address: req.body?.address !== undefined ? String(req.body.address || '').trim() : existing.address,
    phone: normalizedPhone,
    email: '',
    contactPerson:
      req.body?.contactPerson !== undefined
        ? String(req.body.contactPerson || '').trim()
        : existing.contactPerson,
    status: req.body?.status !== undefined ? String(req.body.status || 'active') : existing.status,
    ...(req.body?.area !== undefined ? { area: String(req.body.area || '').trim() } : {}),
    ...(req.body?.city !== undefined ? { city: String(req.body.city || '').trim() } : {}),
    ...(req.body?.pinCode !== undefined ? { pinCode: String(req.body.pinCode || '').trim() } : {}),
    ...(req.body?.timings !== undefined ? { timings: String(req.body.timings || '').trim() } : {}),
  };
  await syncHospitalToSupabase(db.hospitals[index], req.headers);
  saveDb();
  res.json(db.hospitals[index]);
});

const SERVER_WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const SERVER_TIME_24_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const SERVER_SAFE_DATA_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i;

function isValidServerHospitalPhone(phone: string): boolean {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function formatServerTime24To12(time24: string): string {
  const m = String(time24 || '').match(SERVER_TIME_24_REGEX);
  if (!m) return time24;
  const h = Number.parseInt(m[1], 10);
  const mins = m[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${suffix}`;
}

function summarizeServerOperatingHours(hours: {
  mode: '24_7' | 'custom';
  days: Record<string, { isOpen: boolean; openTime: string; closeTime: string }>;
}): string {
  if (hours.mode === '24_7') return '24/7 Open (Emergency & OPD)';
  const groups: Array<{ days: string[]; sig: string; label: string }> = [];
  for (const day of SERVER_WEEK_DAYS) {
    const sched = hours.days[day];
    const sig = sched?.isOpen ? `open:${sched.openTime}-${sched.closeTime}` : 'closed';
    const label = sched?.isOpen
      ? `${formatServerTime24To12(sched.openTime)} – ${formatServerTime24To12(sched.closeTime)}`
      : 'Closed';
    const last = groups[groups.length - 1];
    if (last && last.sig === sig) {
      last.days.push(day);
    } else {
      groups.push({ days: [day], sig, label });
    }
  }
  return groups
    .map((g) => {
      const range =
        g.days.length === 1
          ? g.days[0]
          : g.days.length === 2
            ? `${g.days[0]}, ${g.days[1]}`
            : `${g.days[0]}–${g.days[g.days.length - 1]}`;
      return `${range}: ${g.label}`;
    })
    .join(' · ');
}

app.put(
  '/api/hospitals/:id/profile',
  requireAuth,
  requireRoles(['admin', 'hospital_admin']),
  async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const user = req.authUser!;

    // Strict ownership check: Hospital Admin can only edit their own hospital ID
    if (user.role === 'hospital_admin' && (!user.hospitalId || user.hospitalId !== id)) {
      return res.status(403).json({
        error: 'Access denied. You can only update profile settings for your own hospital.',
      });
    }

    await loadMergedHospitals(req.headers);
    const index = db.hospitals.findIndex((h) => h.id === id);
    if (index === -1) return res.status(404).json({ error: 'Hospital not found' });

    const existing: any = db.hospitals[index];
    const body = req.body && typeof req.body === 'object' ? req.body : {};

    const address =
      body.address !== undefined ? String(body.address || '').trim().slice(0, 500) : existing.address || '';
    const area =
      body.area !== undefined ? String(body.area || '').trim().slice(0, 120) : existing.area || '';
    const city =
      body.city !== undefined ? String(body.city || '').trim().slice(0, 100) : existing.city || '';
    const pinCode =
      body.pinCode !== undefined
        ? String(body.pinCode || '').replace(/[^\dA-Za-z\-\s]/g, '').trim().slice(0, 16)
        : existing.pinCode || '';
    const landmark =
      body.landmark !== undefined ? String(body.landmark || '').trim().slice(0, 200) : existing.landmark || '';
    const googleMapsUrl =
      body.googleMapsUrl !== undefined
        ? String(body.googleMapsUrl || '').trim().slice(0, 500)
        : existing.googleMapsUrl || '';

    if (googleMapsUrl) {
      let validMapUrl = false;
      try {
        const parsed = new URL(googleMapsUrl);
        validMapUrl = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        validMapUrl = false;
      }
      if (!validMapUrl) {
        return res.status(400).json({
          error: 'Google Maps link must be a valid http:// or https:// URL.',
        });
      }
    }

    const phone =
      body.phone !== undefined ? String(body.phone || '').trim().slice(0, 30) : existing.phone || '';
    if (!phone || !isValidServerHospitalPhone(phone)) {
      return res.status(400).json({
        error: 'Please enter a valid primary reception phone number (7–15 digits).',
      });
    }

    let secondaryPhones: string[] = Array.isArray(existing.secondaryPhones)
      ? existing.secondaryPhones
      : [];
    if (body.secondaryPhones !== undefined) {
      if (!Array.isArray(body.secondaryPhones)) {
        return res.status(400).json({ error: 'Secondary phone numbers must be a list.' });
      }
      const cleanedSecondaries: string[] = [];
      for (const rawNum of body.secondaryPhones.slice(0, 5)) {
        const trimmed = String(rawNum || '').trim().slice(0, 30);
        if (!trimmed) continue;
        if (!isValidServerHospitalPhone(trimmed)) {
          return res.status(400).json({
            error: `Secondary phone number "${trimmed}" is invalid (must be 7–15 digits).`,
          });
        }
        if (!cleanedSecondaries.includes(trimmed)) {
          cleanedSecondaries.push(trimmed);
        }
      }
      secondaryPhones = cleanedSecondaries;
    }

    let logoUrl: string = existing.logoUrl || '';
    if (body.logoUrl !== undefined) {
      const candidateLogo = String(body.logoUrl || '').trim();
      if (!candidateLogo) {
        logoUrl = '';
      } else {
        const dataMatch = candidateLogo.match(SERVER_SAFE_DATA_IMAGE_REGEX);
        if (dataMatch) {
          const decodedBytes = Math.ceil((dataMatch[2].length * 3) / 4);
          if (decodedBytes > 5 * 1024 * 1024) {
            return res.status(400).json({
              error: 'Hospital image must be 5MB or smaller.',
            });
          }
          logoUrl = candidateLogo;
        } else {
          let validHttps = false;
          try {
            const parsed = new URL(candidateLogo);
            validHttps = parsed.protocol === 'https:';
          } catch {
            validHttps = false;
          }
          if (!validHttps) {
            return res.status(400).json({
              error: 'Hospital image must be a JPG, PNG, or WebP image (up to 5MB).',
            });
          }
          logoUrl = candidateLogo;
        }
      }
    }

    let operatingHours = existing.operatingHours;
    let timings =
      body.timings !== undefined ? String(body.timings || '').trim().slice(0, 300) : existing.timings || '';

    if (body.operatingHours !== undefined && body.operatingHours !== null) {
      if (typeof body.operatingHours !== 'object') {
        return res.status(400).json({ error: 'Invalid operating hours format.' });
      }
      const mode: '24_7' | 'custom' = body.operatingHours.mode === '24_7' ? '24_7' : 'custom';
      const normalizedDays: Record<string, { isOpen: boolean; openTime: string; closeTime: string }> = {};
      for (const day of SERVER_WEEK_DAYS) {
        const rawDay = body.operatingHours.days?.[day];
        const isOpen = rawDay ? Boolean(rawDay.isOpen) : true;
        const openTime =
          rawDay && SERVER_TIME_24_REGEX.test(String(rawDay.openTime || '').trim())
            ? String(rawDay.openTime).trim()
            : day === 'Sun'
              ? '10:00'
              : '09:00';
        const closeTime =
          rawDay && SERVER_TIME_24_REGEX.test(String(rawDay.closeTime || '').trim())
            ? String(rawDay.closeTime).trim()
            : day === 'Sun'
              ? '14:00'
              : '21:00';
        normalizedDays[day] = { isOpen, openTime, closeTime };
      }
      operatingHours = { mode, days: normalizedDays };
      timings = summarizeServerOperatingHours(operatingHours);
    }

    const updatedHospital = {
      ...existing,
      id,
      address,
      area,
      city,
      pinCode,
      landmark,
      googleMapsUrl,
      phone,
      secondaryPhones,
      logoUrl,
      timings,
      ...(operatingHours ? { operatingHours } : {}),
    };

    db.hospitals[index] = updatedHospital;
    await syncHospitalToSupabase(updatedHospital, req.headers);
    saveDb();
    res.json(updatedHospital);
  }
);

app.delete('/api/hospitals/:id', requireAuth, requireRoles(['admin']), (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  db.hospitals = db.hospitals.filter(h => h.id !== id);
  saveDb();
  res.json({ success: true });
});

// Hospital Treatments Management
app.get('/api/hospitals/:id/treatments', requireAuth, async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const user = req.authUser!;
  if (isHospitalScopedRole(user.role) && user.hospitalId !== id) {
    return res.status(403).json({ error: 'Cannot view treatments for another hospital.' });
  }
  const hospitals = await loadMergedHospitals(req.headers);
  const hospital = hospitals.find(h => h.id === id);
  if (!hospital) return res.status(404).json({ error: 'Hospital not found' });
  const treatments = Array.isArray(hospital.treatments)
    ? hospital.treatments
        .filter((t: any) => Boolean(t && String(t.name || '').trim()) && (!t.hospitalId || t.hospitalId === id))
        .map((t: any) => {
          const range = getServerTreatmentPriceRange(t);
          const surgeryCost = range?.minPrice ?? getServerTreatmentSurgeryCost(t) ?? 0;
          return {
            ...t,
            hospitalId: id,
            description: '',
            surgeryCost,
            price: surgeryCost,
            minPrice: range?.minPrice ?? surgeryCost,
            maxPrice: range?.maxPrice ?? surgeryCost,
          };
        })
    : [];
  res.setHeader('Cache-Control', 'no-store');
  res.json(treatments);
});

app.post('/api/hospitals/:id/treatments', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  await loadMergedHospitals(req.headers);
  const hospIndex = db.hospitals.findIndex(h => h.id === id);
  if (hospIndex === -1) return res.status(404).json({ error: 'Hospital not found' });

  const name = String(req.body.name || '').trim();
  const department = String(req.body.department || 'General Surgery').trim() || 'General Surgery';
  const fallbackSingle =
    req.body.surgeryCost ??
    req.body.surgery_cost ??
    req.body.price;
  const rawMinInput =
    req.body.minPrice !== undefined
      ? req.body.minPrice
      : req.body.min_price !== undefined
        ? req.body.min_price
        : req.body.minSurgeryCost !== undefined
          ? req.body.minSurgeryCost
          : fallbackSingle;
  const rawMaxInput =
    req.body.maxPrice !== undefined
      ? req.body.maxPrice
      : req.body.max_price !== undefined
        ? req.body.max_price
        : req.body.maxSurgeryCost !== undefined
          ? req.body.maxSurgeryCost
          : fallbackSingle;

  if (!name) return res.status(400).json({ error: 'Treatment name is required.' });

  const parsedRange = parseTreatmentPriceRange(rawMinInput, rawMaxInput);
  if (!parsedRange.valid || parsedRange.minPrice === null || parsedRange.maxPrice === null) {
    return res.status(400).json({
      error: parsedRange.error || 'Minimum and Maximum Surgery Cost (₹) must be valid positive numeric amounts.',
    });
  }
  const { minPrice, maxPrice } = parsedRange;

  const treatments = Array.isArray(db.hospitals[hospIndex].treatments)
    ? db.hospitals[hospIndex].treatments!
    : [];

  const duplicate = treatments.some(
    t =>
      t.name.toLowerCase() === name.toLowerCase() &&
      String(t.department || 'General Surgery').toLowerCase() === department.toLowerCase()
  );
  if (duplicate) {
    return res.status(409).json({ error: `Treatment "${name}" under department "${department}" already exists for this hospital.` });
  }

  const newTreatment = {
    id: crypto.randomUUID(),
    hospitalId: id,
    name,
    department,
    description: '',
    surgeryCost: minPrice,
    price: minPrice,
    minPrice,
    maxPrice,
  };

  const syncRes = await syncTreatmentToSupabase(newTreatment, req.headers);
  if (syncRes.error) {
    const errMsg = String(syncRes.error.message || syncRes.error);
    console.error('Failed to save treatment to Supabase:', errMsg);
    return res.status(500).json({ error: `Unable to save treatment to database: ${errMsg}` });
  }

  treatments.push(newTreatment);
  db.hospitals[hospIndex].treatments = treatments;
  saveDb();
  res.json(newTreatment);
});

app.put('/api/hospitals/:hospitalId/treatments/:treatmentId', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const { hospitalId, treatmentId } = req.params;
  await loadMergedHospitals(req.headers);
  const hospIndex = db.hospitals.findIndex(h => h.id === hospitalId);
  if (hospIndex === -1) return res.status(404).json({ error: 'Hospital not found' });

  const treatments = Array.isArray(db.hospitals[hospIndex].treatments)
    ? db.hospitals[hospIndex].treatments!
    : [];
  const trtIndex = treatments.findIndex(t => t.id === treatmentId);
  if (trtIndex === -1) return res.status(404).json({ error: 'Treatment not found' });

  const existingTrt: any = treatments[trtIndex];
  const existingRange = getServerTreatmentPriceRange(existingTrt);
  const name = req.body.name !== undefined ? String(req.body.name).trim() : String(existingTrt.name || '').trim();
  const department =
    req.body.department !== undefined
      ? String(req.body.department).trim() || 'General Surgery'
      : String(existingTrt.department || 'General Surgery').trim() || 'General Surgery';

  const fallbackSingle =
    req.body.surgeryCost ??
    req.body.surgery_cost ??
    req.body.price;
  const rawMinInput =
    req.body.minPrice !== undefined
      ? req.body.minPrice
      : req.body.min_price !== undefined
        ? req.body.min_price
        : req.body.minSurgeryCost !== undefined
          ? req.body.minSurgeryCost
          : fallbackSingle !== undefined
            ? fallbackSingle
            : existingRange?.minPrice;
  const rawMaxInput =
    req.body.maxPrice !== undefined
      ? req.body.maxPrice
      : req.body.max_price !== undefined
        ? req.body.max_price
        : req.body.maxSurgeryCost !== undefined
          ? req.body.maxSurgeryCost
          : fallbackSingle !== undefined
            ? fallbackSingle
            : existingRange?.maxPrice;

  if (!name) return res.status(400).json({ error: 'Treatment name is required.' });

  const parsedRange = parseTreatmentPriceRange(rawMinInput, rawMaxInput);
  if (!parsedRange.valid || parsedRange.minPrice === null || parsedRange.maxPrice === null) {
    return res.status(400).json({
      error: parsedRange.error || 'Minimum and Maximum Surgery Cost (₹) must be valid positive numeric amounts.',
    });
  }
  const { minPrice, maxPrice } = parsedRange;

  const duplicate = treatments.some(
    t =>
      t.id !== treatmentId &&
      t.name.toLowerCase() === name.toLowerCase() &&
      String(t.department || 'General Surgery').toLowerCase() === department.toLowerCase()
  );
  if (duplicate) {
    return res.status(409).json({ error: `Treatment "${name}" under department "${department}" already exists for this hospital.` });
  }

  const updatedTreatment = {
    ...existingTrt,
    id: existingTrt.id,
    hospitalId,
    name,
    department,
    description: '',
    surgeryCost: minPrice,
    price: minPrice,
    minPrice,
    maxPrice,
  };

  const syncRes = await syncTreatmentToSupabase(updatedTreatment, req.headers);
  if (syncRes.error) {
    const errMsg = String(syncRes.error.message || syncRes.error);
    console.error('Failed to update treatment in Supabase:', errMsg);
    return res.status(500).json({ error: `Unable to update treatment in database: ${errMsg}` });
  }

  treatments[trtIndex] = updatedTreatment;
  db.hospitals[hospIndex].treatments = treatments;
  saveDb();
  res.json(updatedTreatment);
});

app.delete('/api/hospitals/:hospitalId/treatments/:treatmentId', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const { hospitalId, treatmentId } = req.params;
  await loadMergedHospitals(req.headers);
  const hospIndex = db.hospitals.findIndex(h => h.id === hospitalId);
  if (hospIndex === -1) return res.status(404).json({ error: 'Hospital not found' });

  const delRes = await deleteTreatmentFromSupabase(treatmentId, hospitalId, req.headers);
  if (delRes.error) {
    const errMsg = String(delRes.error.message || delRes.error);
    console.error('Failed to delete treatment from Supabase:', errMsg);
    return res.status(500).json({ error: `Unable to remove treatment from database: ${errMsg}` });
  }

  const treatments = Array.isArray(db.hospitals[hospIndex].treatments)
    ? db.hospitals[hospIndex].treatments!
    : [];
  db.hospitals[hospIndex].treatments = treatments.filter(t => t.id !== treatmentId);
  saveDb();
  res.json({ success: true });
});

// Doctors
app.get('/api/doctors', requireAuth, async (req: AuthenticatedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const user = req.authUser!;
  const { hospitalId } = req.query;
  const doctors = await loadMergedDoctors(req.headers);
  if (isHospitalScopedRole(user.role)) {
    if (hospitalId && String(hospitalId) !== user.hospitalId) {
      return res.status(403).json({ error: 'Cannot query doctors for another hospital.' });
    }
    return res.json(doctors.filter(d => d.hospitalId === user.hospitalId));
  }
  if (hospitalId) {
    return res.json(doctors.filter(d => d.hospitalId === String(hospitalId)));
  }
  res.json(doctors);
});

app.post('/api/doctors', requireAuth, requireRoles(['hospital_admin']), async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const reqHospitalId = String(req.body?.hospitalId || '').trim();
  const targetHospitalId = user.role === 'hospital_admin' ? String(user.hospitalId || '') : reqHospitalId;
  if (user.role === 'hospital_admin' && reqHospitalId && reqHospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot add doctors to another hospital.' });
  }
  if (!targetHospitalId) {
    return res.status(400).json({ error: 'Hospital assignment is required for doctors.' });
  }
  const docId = crypto.randomUUID();
  const rawHospId = targetHospitalId.trim();
  const cleanHospId = rawHospId.startsWith('hosp-') ? rawHospId.slice(5) : rawHospId;
  const effectiveHospId = isValidUuid(cleanHospId) ? cleanHospId : rawHospId;

  const rawTreatments = Array.isArray(req.body.treatments)
    ? req.body.treatments
    : typeof req.body.treatments === 'string' && req.body.treatments.trim()
      ? req.body.treatments.split(',')
      : [];
  const cleanTreatments = rawTreatments.map((t: unknown) => String(t || '').trim()).filter(Boolean);
  const parsedMinCost = req.body.minSurgeryCost !== undefined && req.body.minSurgeryCost !== '' ? parseCurrencyField(req.body.minSurgeryCost) : { valid: true, value: null };
  const parsedMaxCost = req.body.maxSurgeryCost !== undefined && req.body.maxSurgeryCost !== '' ? parseCurrencyField(req.body.maxSurgeryCost) : { valid: true, value: null };

  const newDoc: any = {
    id: docId,
    hospitalId: effectiveHospId,
    name: String(req.body.name || '').trim(),
    department: String(req.body.department || '').trim(),
    specialization: String(req.body.specialization || '').trim(),
    phone: String(req.body.phone || '').trim(),
    ...(cleanTreatments.length > 0 ? { treatments: cleanTreatments } : {}),
    ...(parsedMinCost.valid && parsedMinCost.value != null && parsedMinCost.value > 0 ? { minSurgeryCost: parsedMinCost.value } : {}),
    ...(parsedMaxCost.valid && parsedMaxCost.value != null && parsedMaxCost.value > 0 ? { maxSurgeryCost: parsedMaxCost.value } : {}),
  };

  if (!newDoc.name || !newDoc.department) {
    return res.status(400).json({ error: 'Doctor name and department are required.' });
  }

  const syncRes = await syncDoctorToSupabase(newDoc, req.headers);
  if (syncRes.error) {
    const errMsg = String(syncRes.error.message || '');
    return res.status(500).json({ error: `Could not save doctor to database: ${errMsg}` });
  }

  db.doctors.push(newDoc);
  saveDb();
  res.json(newDoc);
});

app.put('/api/doctors/:id', requireAuth, requireRoles(['admin', 'hospital_admin']), async (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const { id } = req.params;
  await loadMergedDoctors(req.headers);
  const index = db.doctors.findIndex((d) => d.id === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Doctor not found.' });
  }
  const existingDoc: any = db.doctors[index];
  if (actor.role === 'hospital_admin' && (!actor.hospitalId || actor.hospitalId !== existingDoc.hospitalId)) {
    return res.status(403).json({ error: 'Cannot modify doctors from another hospital.' });
  }

  const rawTreatments =
    req.body.treatments !== undefined
      ? Array.isArray(req.body.treatments)
        ? req.body.treatments
        : typeof req.body.treatments === 'string'
          ? req.body.treatments.split(',')
          : []
      : existingDoc.treatments || [];
  const cleanTreatments = rawTreatments.map((t: unknown) => String(t || '').trim()).filter(Boolean);

  const parsedMinCost =
    req.body.minSurgeryCost !== undefined
      ? req.body.minSurgeryCost === '' || req.body.minSurgeryCost === null
        ? { valid: true, value: null }
        : parseCurrencyField(req.body.minSurgeryCost)
      : { valid: true, value: existingDoc.minSurgeryCost ?? null };
  const parsedMaxCost =
    req.body.maxSurgeryCost !== undefined
      ? req.body.maxSurgeryCost === '' || req.body.maxSurgeryCost === null
        ? { valid: true, value: null }
        : parseCurrencyField(req.body.maxSurgeryCost)
      : { valid: true, value: existingDoc.maxSurgeryCost ?? null };

  const updatedDoc: any = {
    ...existingDoc,
    name: req.body.name !== undefined ? String(req.body.name).trim() : existingDoc.name,
    department: req.body.department !== undefined ? String(req.body.department).trim() : existingDoc.department,
    specialization: req.body.specialization !== undefined ? String(req.body.specialization).trim() : existingDoc.specialization,
    phone: req.body.phone !== undefined ? String(req.body.phone).trim() : existingDoc.phone,
    treatments: cleanTreatments,
    minSurgeryCost: parsedMinCost.valid && parsedMinCost.value != null && parsedMinCost.value > 0 ? parsedMinCost.value : undefined,
    maxSurgeryCost: parsedMaxCost.valid && parsedMaxCost.value != null && parsedMaxCost.value > 0 ? parsedMaxCost.value : undefined,
  };

  if (!updatedDoc.name || !updatedDoc.department) {
    return res.status(400).json({ error: 'Doctor name and department are required.' });
  }

  const syncRes = await syncDoctorToSupabase(updatedDoc, req.headers);
  if (syncRes.error) {
    const errMsg = String(syncRes.error.message || '');
    return res.status(500).json({ error: `Could not update doctor in database: ${errMsg}` });
  }

  db.doctors[index] = updatedDoc;
  saveDb();
  res.json(updatedDoc);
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

function normalizeWeekdayShort(day: unknown): string | null {
  const clean = String(day || '').trim().toLowerCase();
  if (!clean) return null;
  const map: Record<string, string> = {
    mon: 'Mon',
    monday: 'Mon',
    tue: 'Tue',
    tuesday: 'Tue',
    wed: 'Wed',
    wednesday: 'Wed',
    thu: 'Thu',
    thursday: 'Thu',
    fri: 'Fri',
    friday: 'Fri',
    sat: 'Sat',
    saturday: 'Sat',
    sun: 'Sun',
    sunday: 'Sun',
  };
  return map[clean] || null;
}

function parseTimeToMinutes(timeStr: string): number | null {
  const raw = String(timeStr || '').trim();
  if (!raw) return null;

  const ampmMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i.exec(raw);
  if (ampmMatch) {
    let hour = Number(ampmMatch[1]);
    const minute = Number(ampmMatch[2]);
    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
    const period = ampmMatch[4].toUpperCase();
    if (period === 'PM' && hour !== 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    return hour * 60 + minute;
  }

  const h24Match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
  if (h24Match) {
    const hour = Number(h24Match[1]);
    const minute = Number(h24Match[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return hour * 60 + minute;
  }

  return null;
}

function normalizeTimeStr12h(timeStr: unknown): string {
  const raw = String(timeStr || '').trim();
  const mins = parseTimeToMinutes(raw);
  if (mins === null) return raw;
  const hour24 = Math.floor(mins / 60);
  const minute = mins % 60;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${period}`;
}

function isTimeWithinDoctorDaySlots(daySlots: any[], targetMins: number, doctor?: any): boolean {
  const docBreakStart = doctor?.breakStart ? parseTimeToMinutes(doctor.breakStart) : null;
  const docBreakEnd = doctor?.breakEnd ? parseTimeToMinutes(doctor.breakEnd) : null;

  return daySlots.some((s: any) => {
    const sStart = parseTimeToMinutes(s.startTime);
    const sEnd = parseTimeToMinutes(s.endTime);
    if (sStart === null || sEnd === null || targetMins < sStart || targetMins > sEnd) {
      return false;
    }
    const bStart = s.breakStart ? parseTimeToMinutes(s.breakStart) : docBreakStart;
    const bEnd = s.breakEnd ? parseTimeToMinutes(s.breakEnd) : docBreakEnd;
    if (bStart !== null && bEnd !== null && bEnd > bStart && targetMins >= bStart && targetMins < bEnd) {
      return false;
    }
    return true;
  });
}

app.put('/api/doctors/:id/availability', requireAuth, requireRoles(['hospital_admin']), async (req: AuthenticatedRequest, res) => {
  const actor = req.authUser!;
  const { id } = req.params;
  await loadMergedDoctors(req.headers);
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
      id: isValidUuid(String(slot.id || '')) ? String(slot.id) : crypto.randomUUID(),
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
        id: isValidUuid(String(item.id || '')) ? String(item.id) : crypto.randomUUID(),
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

  await syncDoctorAvailabilityToSupabase(db.doctors[index], req.headers);
  saveDb();
  res.json(db.doctors[index]);
});

// Departments (Centralized Master Admin Management + Dynamic Dropdown Feed)
let departmentsDeletedAll = false;

function shouldIgnoreSupabaseSchemaOrTableError(code: string, msg: string): boolean {
  return (
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === '42703' ||
    code === '42P01' ||
    /relation .*hms_departments.* does not exist/i.test(msg) ||
    /schema cache|column .* does not exist|could not find the/i.test(msg)
  );
}

function normalizeDeptLabel(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function loadMergedDepartments(reqHeaders?: any): Promise<any[]> {
  const localDepartments = (Array.isArray(db.departments) ? db.departments : []).map((d: any, idx: number) => ({
    id: String(d.id || `dept-${idx + 1}`),
    name: normalizeDeptLabel(d.name),
    isActive: d.isActive !== false,
    displayOrder: typeof d.displayOrder === 'number' ? d.displayOrder : idx + 1,
    ...(d.createdAt ? { createdAt: d.createdAt } : {}),
    ...(d.updatedAt ? { updatedAt: d.updatedAt } : {}),
  })).filter((d: any) => Boolean(d.name));

  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (!client) return localDepartments;

  try {
    const { data, error } = await client
      .schema('public')
      .from('hms_departments')
      .select('*')
      .order('display_order', { ascending: true })
      .order('name', { ascending: true });

    if (error || !Array.isArray(data)) {
      return localDepartments;
    }

    if (data.length === 0) {
      return departmentsDeletedAll ? [] : localDepartments;
    }

    const mapped = data
      .filter((r: any) => r && normalizeDeptLabel(r.name) && r.is_active !== false)
      .map((r: any, idx: number) => ({
        id: String(r.id),
        name: normalizeDeptLabel(r.name),
        isActive: r.is_active !== false,
        displayOrder: typeof r.display_order === 'number' ? r.display_order : idx + 1,
        createdAt: r.created_at || undefined,
        updatedAt: r.updated_at || undefined,
      }));

    departmentsDeletedAll = false;
    db.departments = mapped as any;
    return mapped;
  } catch {
    return localDepartments;
  }
}

async function cascadeDepartmentRename(
  oldName: string,
  newName: string,
  reqHeaders?: any
): Promise<{ doctors: number; treatments: number; appointments: number }> {
  const oldLower = normalizeDeptLabel(oldName).toLowerCase();
  let updatedDoctors = 0;
  let updatedTreatments = 0;
  let updatedAppointments = 0;

  if (!oldLower || oldLower === newName.toLowerCase()) {
    return { doctors: 0, treatments: 0, appointments: 0 };
  }

  // Update local in-memory arrays & track Supabase IDs
  const matchedDoctorIds: string[] = [];
  for (const doc of db.doctors || []) {
    if (normalizeDeptLabel(doc?.department).toLowerCase() === oldLower) {
      doc.department = newName;
      updatedDoctors += 1;
      if (isValidUuid(String(doc.id || ''))) {
        matchedDoctorIds.push(String(doc.id));
      }
    }
  }

  const matchedTreatmentIds: string[] = [];
  for (const hosp of db.hospitals || []) {
    if (!Array.isArray(hosp?.treatments)) continue;
    for (const trt of hosp.treatments) {
      if (normalizeDeptLabel(trt?.department).toLowerCase() === oldLower) {
        trt.department = newName;
        updatedTreatments += 1;
        if (isValidUuid(String(trt.id || ''))) {
          matchedTreatmentIds.push(String(trt.id));
        }
      }
    }
  }

  const matchedAppointmentIds: string[] = [];
  for (const apt of db.appointments || []) {
    if (normalizeDeptLabel(apt?.department).toLowerCase() === oldLower) {
      apt.department = newName;
      updatedAppointments += 1;
      if (isValidUuid(String(apt.id || ''))) {
        matchedAppointmentIds.push(String(apt.id));
      }
    }
  }

  await ensureAuthenticatedSupabaseServerClient(reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (client) {
    const nowIso = new Date().toISOString();
    // Query remote rows first so Supabase records not in memory cache also cascade accurately
    try {
      const { data: docRows } = await client.schema('public').from('hms_doctors').select('id, department');
      if (Array.isArray(docRows)) {
        const ids = Array.from(
          new Set([
            ...matchedDoctorIds,
            ...docRows
              .filter((r: any) => normalizeDeptLabel(r?.department).toLowerCase() === oldLower)
              .map((r: any) => String(r.id)),
          ])
        ).filter((id) => isValidUuid(id));
        if (ids.length > 0) {
          await client.schema('public').from('hms_doctors').update({ department: newName }).in('id', ids);
        }
      }
    } catch {}

    try {
      const { data: trtRows } = await client
        .schema('public')
        .from('hms_hospital_treatments')
        .select('id, department');
      if (Array.isArray(trtRows)) {
        const ids = Array.from(
          new Set([
            ...matchedTreatmentIds,
            ...trtRows
              .filter((r: any) => normalizeDeptLabel(r?.department).toLowerCase() === oldLower)
              .map((r: any) => String(r.id)),
          ])
        ).filter((id) => isValidUuid(id));
        if (ids.length > 0) {
          await client
            .schema('public')
            .from('hms_hospital_treatments')
            .update({ department: newName, updated_at: nowIso })
            .in('id', ids);
        }
      }
    } catch {}

    try {
      const { data: aptRows } = await client
        .schema('public')
        .from('hms_appointments')
        .select('id, department');
      if (Array.isArray(aptRows)) {
        const ids = Array.from(
          new Set([
            ...matchedAppointmentIds,
            ...aptRows
              .filter((r: any) => normalizeDeptLabel(r?.department).toLowerCase() === oldLower)
              .map((r: any) => String(r.id)),
          ])
        ).filter((id) => isValidUuid(id));
        if (ids.length > 0) {
          await client
            .schema('public')
            .from('hms_appointments')
            .update({ department: newName })
            .in('id', ids);
        }
      }
    } catch {}
  }

  return {
    doctors: updatedDoctors,
    treatments: updatedTreatments,
    appointments: updatedAppointments,
  };
}

app.get('/api/departments', requireAuth, async (req: AuthenticatedRequest, res) => {
  const departments = await loadMergedDepartments(req.headers);
  res.setHeader('Cache-Control', 'no-store');
  res.json(departments);
});

app.post('/api/departments', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const name = normalizeDeptLabel(req.body?.name);
  if (!name) return res.status(400).json({ error: 'Department name is required.' });
  if (name.length < 2) return res.status(400).json({ error: 'Department name must be at least 2 characters.' });
  if (name.length > 80) return res.status(400).json({ error: 'Department name must be 80 characters or fewer.' });

  const current = await loadMergedDepartments(req.headers);
  const existing = current.find((d) => normalizeDeptLabel(d.name).toLowerCase() === name.toLowerCase());
  if (existing) {
    return res.status(409).json({ error: `Department "${existing.name}" already exists.` });
  }

  const now = new Date().toISOString();
  const maxOrder = current.reduce(
    (max, d) => (typeof d.displayOrder === 'number' && d.displayOrder > max ? d.displayOrder : max),
    0
  );
  const newDept = {
    id: crypto.randomUUID(),
    name,
    isActive: true,
    displayOrder: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
  };

  await ensureAuthenticatedSupabaseServerClient(req.headers);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(req.headers);
  const client = adminClient || dataClient;
  if (client) {
    try {
      const { error } = await client
        .schema('public')
        .from('hms_departments')
        .insert({
          id: newDept.id,
          name: newDept.name,
          is_active: true,
          display_order: newDept.displayOrder,
          created_at: now,
          updated_at: now,
        });
      if (error) {
        const code = String(error.code || '');
        const msg = String(error.message || '');
        if (code === '23505') {
          return res.status(409).json({ error: `Department "${newDept.name}" already exists.` });
        }
        if (code === '42501') {
          return res.status(403).json({ error: 'Only Master Admin can add departments.' });
        }
        if (!shouldIgnoreSupabaseSchemaOrTableError(code, msg)) {
          return res.status(500).json({ error: `Unable to save department to database: ${msg}` });
        }
      }
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Unable to save department.' });
    }
  }

  departmentsDeletedAll = false;
  db.departments = [...current, newDept] as any;
  saveDb();
  res.status(201).json(newDept);
});

app.put('/api/departments/:id', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const nextName = normalizeDeptLabel(req.body?.name);
  if (!nextName) return res.status(400).json({ error: 'Department name is required.' });
  if (nextName.length < 2) return res.status(400).json({ error: 'Department name must be at least 2 characters.' });
  if (nextName.length > 80) return res.status(400).json({ error: 'Department name must be 80 characters or fewer.' });

  const current = await loadMergedDepartments(req.headers);
  const idx = current.findIndex((d) => d.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Department not found.' });

  const duplicate = current.find(
    (d) => d.id !== id && normalizeDeptLabel(d.name).toLowerCase() === nextName.toLowerCase()
  );
  if (duplicate) {
    return res.status(409).json({ error: `Department "${duplicate.name}" already exists.` });
  }

  const oldName = normalizeDeptLabel(current[idx].name);
  const now = new Date().toISOString();
  const updatedDept = {
    ...current[idx],
    name: nextName,
    updatedAt: now,
  };

  await ensureAuthenticatedSupabaseServerClient(req.headers);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(req.headers);
  const client = adminClient || dataClient;
  if (client && isValidUuid(id)) {
    try {
      const { error } = await client
        .schema('public')
        .from('hms_departments')
        .upsert(
          {
            id,
            name: nextName,
            is_active: updatedDept.isActive !== false,
            display_order: updatedDept.displayOrder ?? idx + 1,
            created_at: updatedDept.createdAt || now,
            updated_at: now,
          },
          { onConflict: 'id' }
        );
      if (error) {
        const code = String(error.code || '');
        const msg = String(error.message || '');
        if (code === '23505') {
          return res.status(409).json({ error: `Department "${nextName}" already exists.` });
        }
        if (code === '42501') {
          return res.status(403).json({ error: 'Only Master Admin can edit departments.' });
        }
        if (!shouldIgnoreSupabaseSchemaOrTableError(code, msg)) {
          return res.status(500).json({ error: `Unable to update department in database: ${msg}` });
        }
      }
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Unable to update department.' });
    }
  }

  const nextList = current.map((d) => (d.id === id ? updatedDept : d));
  db.departments = nextList as any;

  const cascaded = await cascadeDepartmentRename(oldName, nextName, req.headers);
  saveDb();
  res.json({ department: updatedDept, oldName, cascaded });
});

app.delete('/api/departments/:id', requireAuth, requireRoles(['admin']), async (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const current = await loadMergedDepartments(req.headers);
  const target = current.find((d) => d.id === id);
  if (!target) return res.status(404).json({ error: 'Department not found.' });

  await ensureAuthenticatedSupabaseServerClient(req.headers);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(req.headers);
  const client = adminClient || dataClient;
  if (client && isValidUuid(id)) {
    try {
      const { error } = await client
        .schema('public')
        .from('hms_departments')
        .delete()
        .eq('id', id);
      if (error) {
        const code = String(error.code || '');
        const msg = String(error.message || '');
        if (code === '42501') {
          return res.status(403).json({ error: 'Only Master Admin can delete departments.' });
        }
        if (!shouldIgnoreSupabaseSchemaOrTableError(code, msg)) {
          return res.status(500).json({ error: `Unable to delete department from database: ${msg}` });
        }
      }
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Unable to delete department.' });
    }
  }

  const remaining = current.filter((d) => d.id !== id);
  departmentsDeletedAll = remaining.length === 0;
  db.departments = remaining as any;
  saveDb();
  res.json({ success: true, deletedId: id, deletedName: target.name });
});

// Patients
app.get('/api/patients', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { search } = req.query;
  const mergedPatients = await loadMergedPatients(req.headers);
  let visiblePatients = mergedPatients.filter((p) => canUserAccessPatientRecord(user, p));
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

app.get('/api/patients/:patientId/details', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { patientId } = req.params;
  const cleanId = decodeURIComponent(String(patientId || '')).trim();
  const [allPatients, allApts, allFollowUps, allNotes] = await Promise.all([
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
    loadMergedFollowUps(req.headers),
    loadMergedPatientNotes(req.headers),
  ]);

  // Global read-only visibility across all hospitals for Admin and Sales (write/edit still strictly ownership-gated)
  const isGlobalViewer = user.role === 'admin' || user.role === 'sales';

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
    const related = allApts.filter(
      (a) =>
        a.patientId === fallbackApt.patientId &&
        (isGlobalViewer || canUserAccessAppointment(user, a))
    );
    const relatedFollowUps = allFollowUps.filter(
      (fu) =>
        (fu.patientId === fallbackApt.patientId ||
          (fallbackApt.patientMobile &&
            String(fu.patientMobile || '').replace(/\D/g, '').slice(-10) ===
              String(fallbackApt.patientMobile || '').replace(/\D/g, '').slice(-10))) &&
        (isGlobalViewer || canUserAccessFollowUpRecord(user, fu))
    );
    const relatedNotes = collectUnifiedPatientNotes(
      allNotes,
      {
        patientId: fallbackApt.patientId || '',
        patientMobile: fallbackApt.patientMobile || '',
        appointmentId: fallbackApt.id || '',
      },
      fallbackApt.patientName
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
      followUps: relatedFollowUps,
      patientNotes: relatedNotes,
      canEdit: canUserEditAppointment(user, fallbackApt),
      canEditAppointmentIds: related.filter((a) => canUserEditAppointment(user, a)).map((a) => a.id),
    });
  }

  if (!isGlobalViewer && !canUserAccessPatientRecord(user, patient)) {
    return res.status(403).json({
      error: isHospitalScopedRole(user.role)
        ? 'Cannot view patient details belonging to another hospital.'
        : 'Access denied for viewing this patient record.',
    });
  }

  const normMob = String(patient.mobile || '').trim().toLowerCase();
  const normMobDigits = normMob.replace(/\D/g, '').slice(-10);
  const linkedApts = allApts.filter((a) => {
    const matchesPat =
      (patient.patientId && a.patientId === patient.patientId) ||
      (normMob && String(a.patientMobile || '').trim().toLowerCase() === normMob);
    if (!matchesPat) return false;
    return isGlobalViewer || canUserAccessAppointment(user, a);
  });

  const linkedFollowUps = allFollowUps
    .filter((fu) => {
      const fuDigits = String(fu.patientMobile || '').replace(/\D/g, '').slice(-10);
      const matchesPat =
        (patient.patientId && fu.patientId === patient.patientId) ||
        (patient.id && fu.patientRecordId === patient.id) ||
        (normMobDigits && fuDigits && fuDigits === normMobDigits);
      if (!matchesPat) return false;
      return isGlobalViewer || canUserAccessFollowUpRecord(user, fu);
    })
    .sort((a, b) =>
      String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
    );

  const linkedNotes = collectUnifiedPatientNotes(
    allNotes,
    {
      patientId: patient.patientId || '',
      caseNumber: patient.caseNumber || '',
      patientRecordId: patient.id || '',
      patientMobile: patient.mobile || '',
      appointmentId: linkedApts[0]?.id || '',
    },
    patient.name
  );

  res.json({
    patient,
    appointments: linkedApts,
    followUps: linkedFollowUps,
    patientNotes: linkedNotes,
    canEdit: canUserEditPatientRecord(user, patient, linkedApts),
    canEditAppointmentIds: linkedApts.filter((a) => canUserEditAppointment(user, a)).map((a) => a.id),
  });
});

app.post('/api/patients', requireAuth, requireRoles(['hospital_admin', 'front_desk']), async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const reqHospitalId = req.body?.hospitalId ? String(req.body.hospitalId).trim() : null;
  if (isHospitalScopedRole(user.role) && reqHospitalId && reqHospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot register patients for another hospital.' });
  }
  await loadMergedPatients(req.headers);
  const existing = db.patients.find(p => p.mobile === req.body.mobile || (req.body.patientId && p.patientId === req.body.patientId));
  if (existing) {
    if (isHospitalScopedRole(user.role) && !canUserAccessPatientRecord(user, existing)) {
      return res.status(403).json({ error: 'Patient belongs to another hospital.' });
    }
    return res.json(existing);
  }

  const newPatient = {
    id: crypto.randomUUID(),
    patientId: req.body.patientId || 'PID-' + Math.floor(1000 + Math.random() * 9000),
    name: req.body.name,
    mobile: req.body.mobile,
    age: Number(req.body.age) || 30,
    gender: req.body.gender || 'Other',
    address: req.body.address || '',
    email: '',
    bloodGroup: req.body.bloodGroup || 'O+',
    medicalHistory: req.body.medicalHistory || '',
    hospitalId: isHospitalScopedRole(user.role) ? user.hospitalId : reqHospitalId || undefined,
    createdAt: new Date().toISOString()
  };
  const patSync = await syncPatientToSupabase(newPatient, req.headers);
  if (patSync.error) {
    return res.status(500).json({ error: `Could not save patient to database: ${String(patSync.error.message || patSync.error)}` });
  }
  db.patients.push(newPatient);
  saveDb();
  res.json(newPatient);
});

app.post('/api/patients/direct-register', requireAuth, requireRoles(['hospital_admin', 'front_desk']), async (req: AuthenticatedRequest, res) => {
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

  await Promise.all([
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
    loadMergedDoctors(req.headers),
    loadMergedHospitals(req.headers),
  ]);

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
  const targetAptId = existingApt ? existingApt.id : crypto.randomUUID();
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
  const targetHospitalForReg = db.hospitals.find(h => h.id === hospitalId);
  const matchedTreatmentForReg = resolveServerHospitalTreatmentMatch(targetHospitalForReg, cleanCondition);
  const resolvedTreatmentSurgeryCost = matchedTreatmentForReg?.surgeryCost ?? null;
  const nextDepartment = matchedDoc ? matchedDoc.department : (existingApt?.department || matchedTreatmentForReg?.treatment?.department || cleanCondition || 'General OPD');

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
      ...(resolvedTreatmentSurgeryCost !== null ? { treatmentSurgeryCost: resolvedTreatmentSurgeryCost } : {}),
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
  } else {
    patient = {
      id: crypto.randomUUID(),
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
      ...(resolvedTreatmentSurgeryCost !== null ? { treatmentSurgeryCost: resolvedTreatmentSurgeryCost } : {}),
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
    const statusHistory = Array.isArray(existingApt.statusHistory) ? [...existingApt.statusHistory] : [];
    statusHistory.push({
      previousStatus: existingApt.status || 'Scheduled',
      status: 'Arrived',
      confirmationStatus: existingApt.confirmationStatus || 'Pending Confirmation',
      actionType: 'registration_arrival',
      timestamp: now,
      updatedBy: staffName,
      updatedByRole: user.role,
      updatedByUserId: user.id,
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
      ...(resolvedTreatmentSurgeryCost !== null
        ? {
            treatmentSurgeryCost: resolvedTreatmentSurgeryCost,
            surgeryBudget: existingApt.surgeryBudget ?? resolvedTreatmentSurgeryCost,
          }
        : {}),
      occupation: cleanOccupation,
      hasInsurance: cleanInsurance,
      insuranceCompany: cleanInsuranceCompany,
      statusHistory,
    };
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
      ...(resolvedTreatmentSurgeryCost !== null
        ? {
            treatmentSurgeryCost: resolvedTreatmentSurgeryCost,
            surgeryBudget: resolvedTreatmentSurgeryCost,
          }
        : {}),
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
          previousStatus: 'Walk-in Registration',
          status: 'Arrived',
          actionType: 'registration_arrival',
          timestamp: now,
          updatedBy: staffName,
          updatedByRole: user.role,
          updatedByUserId: user.id,
          remarks: 'Patient registered at reception and marked as Arrived.',
        },
      ],
      createdAt: now,
    };
  }

  const patSync = await syncPatientToSupabase(patient, req.headers);
  if (patSync.error) {
    return res.status(500).json({ error: `Could not save patient to database: ${String(patSync.error.message || patSync.error)}` });
  }
  const aptSync = await syncAppointmentToSupabase(savedAppointment, req.headers);
  if (aptSync.error) {
    return res.status(500).json({ error: `Could not save registration appointment to database: ${String(aptSync.error.message || aptSync.error)}` });
  }

  if (existingPatient) {
    db.patients[patientIndex] = patient;
  } else {
    db.patients.push(patient as any);
  }
  if (existingApt) {
    db.appointments[aptIndex] = savedAppointment;
  } else {
    db.appointments.unshift(savedAppointment as any);
  }

  saveDb();
  res.json({ success: true, patient, appointment: savedAppointment });
});

// Appointments
app.get('/api/appointments', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { hospitalId, status, source, date } = req.query;

  if (isHospitalScopedRole(user.role) && hospitalId && String(hospitalId) !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot view appointments belonging to another hospital.' });
  }

  const [allAppointments, allNotes] = await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedPatientNotes(req.headers),
  ]);
  let results = allAppointments.filter((a) => canUserAccessAppointment(user, a));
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

  const latestNoteByAptId = new Map<string, string>();
  const latestNoteByPatientId = new Map<string, string>();
  const latestNoteByMobile = new Map<string, string>();
  const recordLatestTs = (map: Map<string, string>, key: string, ts: string) => {
    const cleanKey = key.trim().toLowerCase();
    if (!cleanKey || !ts) return;
    const prev = map.get(cleanKey) || '';
    if (!prev || ts > prev) {
      map.set(cleanKey, ts);
    }
  };
  for (const n of allNotes || []) {
    const ts = String(n?.createdAt || '').trim();
    if (!ts) continue;
    if (n.appointmentId) recordLatestTs(latestNoteByAptId, String(n.appointmentId), ts);
    if (n.patientId) recordLatestTs(latestNoteByPatientId, String(n.patientId), ts);
    if (n.caseNumber) recordLatestTs(latestNoteByPatientId, String(n.caseNumber), ts);
    if (n.patientMobile) recordLatestTs(latestNoteByMobile, String(n.patientMobile), ts);
  }

  const enrichedResults = results.map((apt) => {
    const aptNoteTs =
      latestNoteByAptId.get(String(apt.id || '').trim().toLowerCase()) ||
      latestNoteByPatientId.get(String(apt.patientId || '').trim().toLowerCase()) ||
      latestNoteByMobile.get(String(apt.patientMobile || '').trim().toLowerCase()) ||
      '';
    if (!aptNoteTs) return apt;
    const existingLatest = String(apt.latestNoteAt || '').trim();
    if (existingLatest && existingLatest >= aptNoteTs) return apt;
    return {
      ...apt,
      latestNoteAt: aptNoteTs,
    };
  });

  res.json(enrichedResults);
});

app.get('/api/appointments/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const [allAppointments, allPatients] = await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedPatients(req.headers),
  ]);
  const appointment = allAppointments.find(a => a.id === id);
  if (!appointment) return res.status(404).json({ error: 'Appointment not found' });
  const canReadGlobal = user.role === 'admin' || user.role === 'sales';
  if (!canReadGlobal && !canUserAccessAppointment(user, appointment)) {
    return res.status(403).json({ error: 'Access denied for this appointment record.' });
  }

  const normMobile = String(appointment.patientMobile || '').trim().toLowerCase();
  const patient =
    (appointment.patientId
      ? allPatients.find(p => p.patientId === appointment.patientId)
      : undefined) ||
    (normMobile
      ? allPatients.find(p => String(p.mobile || '').trim().toLowerCase() === normMobile)
      : undefined) ||
    null;

  res.json({
    appointment,
    patient,
    canEdit: canUserEditAppointment(user, appointment),
  });
});

app.post('/api/appointments', requireAuth, requireRoles(['sales', 'hospital_admin', 'front_desk']), async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const requestedHospitalId = String(req.body.hospitalId || '').trim();
  if (isHospitalScopedRole(user.role) && requestedHospitalId && requestedHospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot book appointments for another hospital.' });
  }
  const cleanHospitalId = isHospitalScopedRole(user.role)
    ? String(user.hospitalId || '')
    : requestedHospitalId;

  const [hospitals, doctors, patients, existingAppointments] = await Promise.all([
    loadMergedHospitals(req.headers),
    loadMergedDoctors(req.headers),
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
  ]);

  const targetHospital = hospitals.find(h => h.id === cleanHospitalId);
  if (!targetHospital) {
    return res.status(400).json({ error: 'Please select a valid hospital.' });
  }

  const cleanComplaint = String(req.body.chiefComplaint || '').trim();
  if (!cleanComplaint) {
    return res.status(400).json({ error: 'Primary Complaint is required.' });
  }

  const hospitalTreatments = Array.isArray(targetHospital.treatments)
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

  const isRevisitBooking =
    req.body.isRevisit === true ||
    String(req.body.visitType || '').trim().toLowerCase() === 'revisit';

  let patientId = String(req.body.patientId || '').trim();
  const reqMobileNorm = String(req.body.patientMobile || '').trim().toLowerCase();
  let patient: any = patients.find(
    (p: any) =>
      (patientId &&
        (p.id === patientId || p.patientId === patientId || p.caseNumber === patientId)) ||
      (reqMobileNorm && String(p.mobile || '').trim().toLowerCase() === reqMobileNorm)
  );
  let isNewPatient = false;

  if (!patient) {
    isNewPatient = true;
    const rawAge = req.body.age;
    const parsedAge =
      rawAge !== undefined && rawAge !== null && String(rawAge).trim() !== ''
        ? Number(rawAge)
        : null;
    patient = {
      id: crypto.randomUUID(),
      patientId: patientId || ('PID-' + Math.floor(1000 + Math.random() * 9000)),
      name: req.body.patientName,
      mobile: req.body.patientMobile,
      age: parsedAge !== null && !Number.isNaN(parsedAge) ? parsedAge : (null as unknown as number),
      gender: req.body.gender ? String(req.body.gender).trim() : '',
      address: req.body.address || '',
      email: '',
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

  const rawRequestedDate = String(req.body.appointmentDate || '').trim();
  if (isRevisitBooking && !rawRequestedDate) {
    return res.status(400).json({ error: 'Appointment date is required.' });
  }
  const targetDate = rawRequestedDate || new Date().toISOString().split('T')[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    return res.status(400).json({ error: 'Appointment date must be a valid YYYY-MM-DD date.' });
  }
  const targetTime = String(req.body.appointmentTime || '').trim();
  if (!targetTime) {
    return res.status(400).json({ error: 'Appointment time slot is required.' });
  }

  // Respect doctor availability, multiple time slots, break windows, and long leave dates on server booking
  const matchedDoctor = doctors.find(
    (d) =>
      d.name === req.body.doctorName &&
      (!cleanHospitalId || d.hospitalId === cleanHospitalId)
  );
  if (matchedDoctor) {
    if (matchedDoctor.availabilityStatus === 'On Leave') {
      return res.status(400).json({
        error: `${matchedDoctor.name} is currently On Leave and unavailable for booking.`,
      });
    }
    const leaves = Array.isArray(matchedDoctor.longLeaves) ? matchedDoctor.longLeaves : [];
    const activeLeave = leaves.find(
      (l: any) => l.startDate && l.endDate && targetDate >= l.startDate && targetDate <= l.endDate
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
        ? matchedDoctor.availability.filter((s: any) => s.day === weekday)
        : [];
      if (weekday && daySlots.length === 0) {
        return res.status(400).json({
          error: `${matchedDoctor.name} has no available clinic timings on ${weekday}.`,
        });
      }
      const targetMins = parseTimeToMinutes(targetTime);
      if (weekday && targetMins !== null) {
        if (!isTimeWithinDoctorDaySlots(daySlots, targetMins, matchedDoctor)) {
          return res.status(400).json({
            error: `${matchedDoctor.name} is unavailable at ${targetTime} on ${weekday}.`,
          });
        }
      }
    }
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

  const matchedBookingTreatment = resolveServerHospitalTreatmentMatch(targetHospital, cleanComplaint);
  const resolvedBookingTreatmentCost = matchedBookingTreatment?.surgeryCost ?? null;

  const priorPatientApt = existingAppointments.find(
    (a: any) =>
      (patient.patientId && a.patientId === patient.patientId) ||
      (reqMobileNorm && String(a.patientMobile || '').trim().toLowerCase() === reqMobileNorm)
  );
  const resolvedPreviousAppointmentId = isRevisitBooking
    ? String(req.body.previousAppointmentId || priorPatientApt?.id || '').trim() || undefined
    : undefined;

  const newApt = {
    id: crypto.randomUUID(),
    hospitalId: cleanHospitalId,
    patientId: patient.patientId,
    patientName: String(req.body.patientName || patient.name || '').trim() || patient.name,
    patientMobile: String(req.body.patientMobile || patient.mobile || '').trim() || patient.mobile,
    age: patient.age,
    gender: patient.gender,
    department: req.body.department || (matchedDoctor ? matchedDoctor.department : 'General Medicine'),
    doctorName: req.body.doctorName,
    appointmentDate: targetDate,
    appointmentTime: targetTime,
    bookingSource: req.body.bookingSource || 'Others',
    sourceDetails: req.body.sourceDetails || req.body.remarks || '',
    status: initialStatus,
    isRevisit: isRevisitBooking,
    visitType: isRevisitBooking ? ('Revisit' as const) : ('New' as const),
    ...(resolvedPreviousAppointmentId ? { previousAppointmentId: resolvedPreviousAppointmentId } : {}),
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
    followUpDate: req.body.followUpDate ? String(req.body.followUpDate).trim().slice(0, 10) : '',
    followUpTime: req.body.followUpTime ? String(req.body.followUpTime).trim() : '',
    nextFollowUpDate: req.body.followUpDate ? String(req.body.followUpDate).trim().slice(0, 10) : '',
    nextFollowUpTime: req.body.followUpTime ? String(req.body.followUpTime).trim() : '',
    ...(req.body.followUpDate ? { followUpStatus: 'pending' as const } : {}),
    surgeryDate: req.body.surgeryDate || '',
    surgeryName: req.body.surgeryName || '',
    surgeonName: req.body.surgeonName || '',
    surgeryBudget: parsedBudget.value ?? resolvedBookingTreatmentCost ?? null,
    ...(resolvedBookingTreatmentCost !== null ? { treatmentSurgeryCost: resolvedBookingTreatmentCost } : {}),
    finalSurgeryAmount: parsedFinal.value ?? null,
    bookedBy: bookingCreator,
    bookedByUserId: user.id,
    bookedByRole: bookingCreatorRole,
    originalBookedBy: isRevisitBooking
      ? patient.originalBookedBy || priorPatientApt?.originalBookedBy || bookingCreator
      : bookingCreator,
    originalBookedByUserId: isRevisitBooking
      ? patient.originalBookedByUserId || priorPatientApt?.originalBookedByUserId || user.id
      : user.id,
    bookingDate: req.body.bookingDate || nowIso.split('T')[0],
    ...(user.role === 'sales'
      ? { salespersonName: user.name }
      : req.body.salespersonName
        ? { salespersonName: String(req.body.salespersonName).trim() }
        : {}),
    ...(req.body.acquireOpdMemberName ? { acquireOpdMemberName: String(req.body.acquireOpdMemberName).trim() } : {}),
    statusHistory: [
      {
        previousStatus: isRevisitBooking ? 'New Revisit' : 'New Booking',
        status: initialStatus,
        confirmationStatus: req.body.confirmationStatus || 'Pending Confirmation',
        actionType: isRevisitBooking ? 'revisit' : 'booking',
        timestamp: nowIso,
        updatedBy: bookingCreator,
        updatedByRole: user.role,
        updatedByUserId: user.id,
        remarks:
          req.body.remarks ||
          (isRevisitBooking
            ? 'Revisit appointment scheduled successfully.'
            : 'Appointment booked successfully.')
      }
    ],
    createdAt: nowIso
  };

  if (isNewPatient) {
    const patSync = await syncPatientToSupabase(patient, req.headers);
    if (patSync.error) {
      return res.status(500).json({ error: `Could not save patient record to database: ${String(patSync.error.message || patSync.error)}` });
    }
    // Re-sync patientId if matched existing in Supabase
    newApt.patientId = patient.patientId;
  }

  const aptSync = await syncAppointmentToSupabase(newApt, req.headers);
  if (aptSync.error) {
    return res.status(500).json({ error: `Could not save appointment to database: ${String(aptSync.error.message || aptSync.error)}` });
  }

  if (isNewPatient) {
    db.patients.push(patient);
  }
  db.appointments.unshift(newApt);
  saveDb();
  res.json(newApt);
});

app.put('/api/appointments/:id/confirmation', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  await loadMergedAppointments(req.headers);
  const aptIndex = db.appointments.findIndex(a => a.id === id);
  if (aptIndex === -1) return res.status(404).json({ error: 'Appointment not found' });

  const current = db.appointments[aptIndex] as any;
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
  const statusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  statusHistory.push({
    previousStatus: current.status || 'Scheduled',
    status: current.status,
    confirmationStatus,
    actionType: 'confirmation',
    timestamp: now,
    updatedBy,
    updatedByRole: user.role,
    updatedByUserId: user.id,
    remarks:
      confirmationStatus === 'Confirmed'
        ? notes || 'Patient confirmed attendance for today’s appointment.'
        : notes || `Confirmation status updated to ${confirmationStatus}.`
  });

  const existingFollowUpDate = String(current.nextFollowUpDate || current.followUpDate || '').trim();
  const preservePendingFollowUp =
    confirmationStatus === 'RNR' &&
    (Boolean(existingFollowUpDate) ||
      current.status === 'Follow Up' ||
      current.status === 'Follow-Up');

  const updatedApt = {
    ...current,
    confirmationStatus,
    confirmationTimestamp: now,
    confirmedBy: updatedBy,
    confirmationNotes: notes || current.confirmationNotes || '',
    ...(preservePendingFollowUp
      ? {
          followUpStatus: 'pending' as const,
          followUpDate: existingFollowUpDate || current.appointmentDate || getLocalIsoDate(),
          nextFollowUpDate: existingFollowUpDate || current.appointmentDate || getLocalIsoDate(),
          followUpCompletedAt: '',
          followUpCompletedBy: '',
        }
      : {}),
    statusHistory
  };

  const syncRes = await syncAppointmentToSupabase(updatedApt, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not update appointment confirmation in database: ${String(syncRes.error.message || syncRes.error)}` });
  }

  db.appointments[aptIndex] = updatedApt;
  saveDb();
  res.json(updatedApt);
});

app.put('/api/appointments/:id/reschedule', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
  ]);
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

  const now = new Date().toISOString();
  const prevDate = current.appointmentDate;
  const prevTime = current.appointmentTime;
  const historyRemark = `Rescheduled from ${prevDate} ${prevTime} to ${nextDate} ${nextTime}${reason ? ` — ${reason}` : ''}`;

  const statusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  statusHistory.push({
    previousStatus: current.status || 'Scheduled',
    status: 'Scheduled',
    confirmationStatus: 'Rescheduled',
    actionType: 'reschedule',
    timestamp: now,
    updatedBy,
    updatedByRole: user.role,
    updatedByUserId: user.id,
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

  const updatedRescheduledApt = {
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

  const syncRes = await syncAppointmentToSupabase(updatedRescheduledApt, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not reschedule appointment in database: ${String(syncRes.error.message || syncRes.error)}` });
  }

  db.appointments[aptIndex] = updatedRescheduledApt;
  saveDb();
  res.json(updatedRescheduledApt);
});

app.put('/api/appointments/:id/arrival', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
  ]);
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

  const statusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  statusHistory.push({
    previousStatus: current.status || 'Scheduled',
    status: nextStatus,
    confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
    actionType: 'arrival',
    timestamp: now,
    updatedBy,
    updatedByRole: user.role,
    updatedByUserId: user.id,
    remarks: finalRemarks
  });

  const currentAny = current as any;
  const preservedCreator = resolveServerAppointmentBookedBy(
    current,
    db.appointments,
    db.hospitals
  );

  const updatedArrivalApt = {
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

  const syncRes = await syncAppointmentToSupabase(updatedArrivalApt, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not update arrival status in database: ${String(syncRes.error.message || syncRes.error)}` });
  }

  db.appointments[aptIndex] = updatedArrivalApt;
  saveDb();
  res.json(updatedArrivalApt);
});

app.put('/api/appointments/:id/register-arrival', requireAuth, requireRoles(['hospital_admin', 'front_desk', 'sales']), async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  const isSyntheticRevisitId = String(id || '').startsWith('apt-rev-');
  const isRevisitRequest =
    isSyntheticRevisitId ||
    req.body?.isRevisit === true ||
    String(req.body?.visitType || '').trim().toLowerCase() === 'revisit';

  await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedPatients(req.headers),
    loadMergedDoctors(req.headers),
    loadMergedHospitals(req.headers),
  ]);
  const aptIndex = db.appointments.findIndex(a => a.id === id);
  const isNewRevisitArrival = aptIndex === -1 && isRevisitRequest;
  if (aptIndex === -1 && !isNewRevisitArrival) {
    return res.status(404).json({ error: 'Appointment not found' });
  }

  const rawRequestedHospId = String(req.body?.hospitalId || '').trim();
  if (isNewRevisitArrival) {
    if (
      isHospitalScopedRole(user.role) &&
      rawRequestedHospId &&
      rawRequestedHospId !== String(user.hospitalId || '')
    ) {
      return res.status(403).json({ error: 'Cannot register arrivals for another hospital.' });
    }
    const resolvedHospId = isHospitalScopedRole(user.role)
      ? String(user.hospitalId || '')
      : rawRequestedHospId;
    if (!resolvedHospId || !db.hospitals.some((h: any) => h.id === resolvedHospId)) {
      return res.status(400).json({ error: 'Please select a valid hospital for revisit registration.' });
    }
  }

  const generateUniqueRevisitRefId = (): string => {
    const requestedRef = String(req.body?.revisitReferenceId || '').trim().toUpperCase();
    const existingRefs = new Set(
      db.appointments
        .map((a: any) => String(a.revisitReferenceId || '').trim().toUpperCase())
        .filter(Boolean)
    );
    if (/^REV-[A-Z0-9-]{3,20}$/.test(requestedRef) && !existingRefs.has(requestedRef)) {
      return requestedRef;
    }
    for (let attempt = 0; attempt < 50; attempt++) {
      const candidate = `REV-${Math.floor(1000 + Math.random() * 9000)}`;
      if (!existingRefs.has(candidate)) return candidate;
    }
    return `REV-${Date.now().toString().slice(-6)}`;
  };

  const revisitReferenceId = isNewRevisitArrival
    ? generateUniqueRevisitRefId()
    : (db.appointments[aptIndex] as any)?.revisitReferenceId || undefined;

  const rawArrivalDatePre = String(req.body?.arrivalDate || '').trim();
  const defaultArrivalDatePre = /^\d{4}-\d{2}-\d{2}$/.test(rawArrivalDatePre)
    ? rawArrivalDatePre
    : `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(
        new Date().getDate()
      ).padStart(2, '0')}`;
  const defaultArrivalTimePre = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const current: any = isNewRevisitArrival
    ? {
        id: crypto.randomUUID(),
        hospitalId: isHospitalScopedRole(user.role)
          ? String(user.hospitalId || '')
          : rawRequestedHospId,
        patientId: String(
          req.body?.originalPatientId || req.body?.patientId || req.body?.caseNumber || ''
        ).trim(),
        patientName: String(req.body?.name || req.body?.patientName || '').trim(),
        patientMobile: String(req.body?.mobile || '').trim(),
        department: '',
        doctorName: String(req.body?.assignedDoctor || '').trim(),
        appointmentDate: defaultArrivalDatePre,
        appointmentTime: defaultArrivalTimePre,
        bookingSource: String(req.body?.howDidYouHearAboutUs || 'Walk-in').trim(),
        sourceDetails: String(req.body?.sourceDetails || '').trim(),
        status: 'Scheduled',
        confirmationStatus: 'Confirmed',
        isRevisit: true,
        visitType: 'Revisit',
        revisitReferenceId,
        previousAppointmentId: String(req.body?.previousAppointmentId || '').trim() || undefined,
        chiefComplaint: String(req.body?.condition || '').trim(),
        remarks: `Revisit arrival registered (${revisitReferenceId})`,
        followUpDate: '',
        surgeryDate: '',
        surgeryName: '',
        surgeonName: '',
        statusHistory: [],
        createdAt: new Date().toISOString(),
      }
    : (db.appointments[aptIndex] as any);

  if (isHospitalScopedRole(user.role) && current.hospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot register arrivals for another hospital.' });
  }
  if (!isNewRevisitArrival && user.role === 'sales' && !canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Cannot register arrivals for another user’s appointment.' });
  }
  if (!isNewRevisitArrival && current.registrationCompleted && current.status === 'Arrived') {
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

  // Sync department & hospital-specific surgery cost for selected treatment
  const matchedDoc = db.doctors.find(
    d => d.name === cleanDoctor && (!current.hospitalId || d.hospitalId === current.hospitalId)
  );
  const targetHospitalForArrival = db.hospitals.find(h => h.id === current.hospitalId);
  const matchedArrivalTreatment = resolveServerHospitalTreatmentMatch(targetHospitalForArrival, cleanCondition);
  const resolvedArrivalTreatmentCost = matchedArrivalTreatment?.surgeryCost ?? null;
  const nextDepartment = matchedDoc ? matchedDoc.department : current.department;

  const cleanName = String(
    req.body?.name || req.body?.patientName || current.patientName || ''
  ).trim();
  const requestedCaseNumber = String(
    req.body?.caseNumber || req.body?.patientId || ''
  ).trim();

  // Prevent duplicate patient registrations: prioritize linked originalPatientId / patientId, then normalized mobile
  const lookupPatientId = String(
    req.body?.originalPatientId || current.patientId || requestedCaseNumber || ''
  ).trim();
  let patientIndex = lookupPatientId
    ? db.patients.findIndex(
        (p: any) => p.patientId === lookupPatientId || p.caseNumber === lookupPatientId
      )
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

  let savedPatientRecord: any;
  if (patientIndex !== -1) {
    const existingPat = db.patients[patientIndex] as any;
    const prevLinkedIds: string[] = Array.isArray(existingPat.registeredAppointmentIds)
      ? existingPat.registeredAppointmentIds
      : existingPat.appointmentId
        ? [existingPat.appointmentId]
        : [];
    const registeredAppointmentIds = Array.from(new Set([...prevLinkedIds, current.id]));

    savedPatientRecord = {
      ...existingPat,
      patientId,
      caseNumber: patientId,
      name: cleanName || existingPat.name,
      age: cleanAge,
      gender: cleanGender,
      mobile: cleanMobile || existingPat.mobile,
      condition: cleanCondition,
      ...(resolvedArrivalTreatmentCost !== null ? { treatmentSurgeryCost: resolvedArrivalTreatmentCost } : {}),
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
    savedPatientRecord = {
      id: crypto.randomUUID(),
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
      ...(resolvedArrivalTreatmentCost !== null ? { treatmentSurgeryCost: resolvedArrivalTreatmentCost } : {}),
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
      bookedBy: current.bookedBy || staffName,
      bookedByUserId: current.bookedByUserId || user.id,
      bookedByRole: current.bookedByRole || getBookedByRoleLabelForUserRole(user.role),
      originalBookedBy: current.originalBookedBy || current.bookedBy || staffName,
      originalBookedByUserId: current.originalBookedByUserId || current.bookedByUserId || user.id,
      createdAt: now,
    };
  }

  const finalRemarks = isNewRevisitArrival
    ? `Revisit (${revisitReferenceId}) registered and marked as Arrived.${
        cleanOccupation ? ` Occupation: ${cleanOccupation}.` : ''
      }${
        cleanInsurance === 'Yes' ? ` Insurance: ${cleanInsuranceCompany}.` : ' Insurance: No.'
      }`
    : `Patient registered at reception and marked as Arrived.${
        cleanOccupation ? ` Occupation: ${cleanOccupation}.` : ''
      }${
        cleanInsurance === 'Yes' ? ` Insurance: ${cleanInsuranceCompany}.` : ' Insurance: No.'
      }`;

  const statusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  statusHistory.push({
    previousStatus: isNewRevisitArrival ? 'New Revisit' : current.status || 'Scheduled',
    status: 'Arrived',
    confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
    actionType: isNewRevisitArrival ? 'revisit_arrival' : 'registration_arrival',
    timestamp: now,
    updatedBy: staffName,
    updatedByRole: user.role,
    updatedByUserId: user.id,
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

  const patSync = await syncPatientToSupabase(savedPatientRecord, req.headers);
  if (patSync.error) {
    return res.status(500).json({ error: `Could not save patient registration to database: ${String(patSync.error.message || patSync.error)}` });
  }

  const revisitPreviousAptId = isNewRevisitArrival
    ? current.previousAppointmentId ||
      db.appointments.find(
        (a: any) =>
          (savedPatientRecord.patientId && a.patientId === savedPatientRecord.patientId) ||
          (cleanMobile && String(a.patientMobile || '').trim().toLowerCase() === cleanMobile.toLowerCase())
      )?.id ||
      undefined
    : current.previousAppointmentId;

  const updatedArrivedApt = {
    ...current,
    patientId: savedPatientRecord.patientId || patientId,
    patientName: cleanName || current.patientName,
    patientMobile: cleanMobile,
    age: cleanAge,
    gender: cleanGender,
    department: nextDepartment || current.department || 'General Medicine',
    chiefComplaint: cleanCondition,
    ...(resolvedArrivalTreatmentCost !== null
      ? {
          treatmentSurgeryCost: resolvedArrivalTreatmentCost,
          surgeryBudget: current.surgeryBudget ?? resolvedArrivalTreatmentCost,
        }
      : {}),
    doctorName: cleanDoctor,
    bookingSource: cleanSource,
    sourceDetails: cleanSourceDetails,
    remarks: isNewRevisitArrival
      ? `${finalRemarks}${cleanSourceDetails ? ` Notes: ${cleanSourceDetails}` : ''}`
      : current.remarks || cleanSourceDetails,
    occupation: cleanOccupation,
    hasInsurance: cleanInsurance,
    insuranceCompany: cleanInsuranceCompany,
    ...(isNewRevisitArrival
      ? {
          isRevisit: true,
          visitType: 'Revisit' as const,
          revisitReferenceId,
          ...(revisitPreviousAptId ? { previousAppointmentId: revisitPreviousAptId } : {}),
        }
      : {}),
    status: 'Arrived',
    registrationCompleted: true,
    registeredAt: now,
    registeredBy: staffName,
    registeredByUserId: user.id,
    bookedBy: isNewRevisitArrival ? staffName : current.bookedBy || preservedCreator,
    bookedByUserId: isNewRevisitArrival ? user.id : current.bookedByUserId,
    bookedByRole: isNewRevisitArrival
      ? getBookedByRoleLabelForUserRole(user.role)
      : current.bookedByRole || 'Front Office',
    ...(isNewRevisitArrival && user.role === 'sales' ? { salespersonName: user.name } : {}),
    originalBookedBy:
      existingPatForCheck?.originalBookedBy || current.originalBookedBy || preservedCreator,
    originalBookedByUserId:
      existingPatForCheck?.originalBookedByUserId ||
      current.originalBookedByUserId ||
      current.bookedByUserId ||
      user.id,
    bookingDate: isNewRevisitArrival
      ? cleanArrivalDate
      : current.bookingDate || resolveServerBookingDate(current, existingPatForCheck),
    arrivalDate: cleanArrivalDate,
    arrivedAt: now,
    statusHistory,
  };

  const aptSync = await syncAppointmentToSupabase(updatedArrivedApt, req.headers);
  if (aptSync.error) {
    return res.status(500).json({ error: `Could not save arrival registration to database: ${String(aptSync.error.message || aptSync.error)}` });
  }

  if (patientIndex !== -1) {
    db.patients[patientIndex] = savedPatientRecord;
  } else {
    db.patients.push(savedPatientRecord);
  }
  if (isNewRevisitArrival) {
    db.appointments.unshift(updatedArrivedApt);
  } else {
    db.appointments[aptIndex] = updatedArrivedApt;
  }

  saveDb();
  res.json({
    appointment: updatedArrivedApt,
    patient: savedPatientRecord,
    ...(revisitReferenceId ? { revisitReferenceId } : {}),
  });
});

// Sales-only Arrived Patient edit (Package Amount, Surgery/Procedure Name, Follow-up Date, Clinical Remarks & Consultation Notes)
app.put(
  '/api/appointments/:id/sales-arrived-edit',
  requireAuth,
  requireRoles(['sales']),
  async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const { id } = req.params;
    await Promise.all([
      loadMergedAppointments(req.headers),
      loadMergedPatients(req.headers),
      loadMergedFollowUps(req.headers),
    ]);

    const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === id);
    if (aptIndex === -1) {
      return res.status(404).json({ error: 'Appointment record not found.' });
    }

    const current = (db.appointments as any[])[aptIndex];
    if (!canUserEditAppointment(user, current)) {
      return res
        .status(403)
        .json({ error: 'You do not have permission to edit this arrived patient record.' });
    }

    if (!isPostScheduledClinicalStatus(current.status)) {
      return res.status(400).json({
        error: 'Only arrived or post-arrival patient records can be updated here.',
      });
    }

    const rawPackageInput =
      req.body?.packageAmount !== undefined ? req.body.packageAmount : req.body?.surgeryBudget;
    const parsedPackage = parseCurrencyField(rawPackageInput);
    if (!parsedPackage.valid) {
      return res
        .status(400)
        .json({ error: 'Package Amount must be a valid non-negative number.' });
    }

    const cleanSurgeryName = String(req.body?.surgeryName ?? '').trim();
    if (!cleanSurgeryName) {
      return res.status(400).json({ error: 'Surgery / Procedure Name is required.' });
    }

    const rawFollowUpDate =
      req.body?.followUpDate !== undefined ? String(req.body.followUpDate || '').trim() : '';
    if (rawFollowUpDate && !isValidIsoDateString(rawFollowUpDate)) {
      return res
        .status(400)
        .json({ error: 'Follow-up Date must be a valid date (YYYY-MM-DD).' });
    }
    const cleanFollowUpDate = rawFollowUpDate ? rawFollowUpDate.slice(0, 10) : '';

    const cleanRemarks = String(
      req.body?.remarks ?? req.body?.packageRemarks ?? ''
    ).trim();
    if (!cleanRemarks) {
      return res
        .status(400)
        .json({ error: 'Clinical Remarks & Consultation Notes are required.' });
    }

    const nextPackageAmount =
      parsedPackage.value !== undefined
        ? parsedPackage.value
        : (current.packageAmount ?? current.surgeryBudget ?? null);

    const now = new Date().toISOString();
    const preservedCreator = resolveServerAppointmentBookedBy(
      current,
      db.appointments,
      db.hospitals
    );
    const existingHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
    existingHistory.push({
      status: current.status,
      confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
      actionType: 'edit',
      timestamp: now,
      updatedBy: user.name,
      updatedByRole: user.role,
      updatedByUserId: user.id,
      ...(nextPackageAmount !== null && nextPackageAmount !== undefined
        ? { packageAmount: nextPackageAmount }
        : {}),
      remarks: `Arrived patient clinical/package details updated by ${user.name} (${cleanSurgeryName}${
        nextPackageAmount != null ? `, Package: ₹${nextPackageAmount}` : ''
      }${cleanFollowUpDate ? `, Follow-up: ${cleanFollowUpDate}` : ''}): ${cleanRemarks}`,
    });

    const updatedAppointment = {
      ...current,
      packageAmount: nextPackageAmount,
      surgeryBudget: nextPackageAmount,
      packageUpdatedAt: now,
      surgeryName: cleanSurgeryName,
      followUpDate: cleanFollowUpDate,
      nextFollowUpDate: cleanFollowUpDate
        ? cleanFollowUpDate
        : current.followUpStatus === 'completed'
          ? ''
          : (current.nextFollowUpDate && current.nextFollowUpDate === current.followUpDate
              ? ''
              : current.nextFollowUpDate || ''),
      ...(cleanFollowUpDate
        ? {
            followUpStatus: 'pending' as const,
            followUpCompletedAt: '',
            followUpCompletedBy: '',
          }
        : {}),
      remarks: cleanRemarks,
      packageRemarks: cleanRemarks,
      bookedBy: current.bookedBy || preservedCreator,
      bookedByUserId: current.bookedByUserId,
      bookedByRole: current.bookedByRole,
      originalBookedBy: current.originalBookedBy || preservedCreator,
      originalBookedByUserId: current.originalBookedByUserId || current.bookedByUserId,
      bookingDate: current.bookingDate || resolveServerBookingDate(current),
      statusHistory: existingHistory,
    };

    (db.appointments as any[])[aptIndex] = updatedAppointment;

    // Preserve all existing patient demographic/profile data without duplication; only sync package metadata if linked patient exists
    const normMob = String(current.patientMobile || '').trim().toLowerCase();
    const patIndex = (db.patients as any[]).findIndex(
      (p) =>
        (current.patientId &&
          (p.patientId === current.patientId || p.caseNumber === current.patientId)) ||
        (normMob && String(p.mobile || '').trim().toLowerCase() === normMob)
    );
    let updatedPatient: any = null;
    if (patIndex !== -1) {
      const existingPat = (db.patients as any[])[patIndex];
      updatedPatient = {
        ...existingPat,
        packageAmount: nextPackageAmount,
        packageRemarks: cleanRemarks,
        packageUpdatedAt: now,
      };
      (db.patients as any[])[patIndex] = updatedPatient;
    }

    const aptSync = await syncAppointmentToSupabase(updatedAppointment, req.headers);
    if (aptSync.error) {
      return res.status(500).json({
        error: `Could not update arrived patient record in database: ${String(
          aptSync.error.message || aptSync.error
        )}`,
      });
    }
    if (updatedPatient) {
      await syncPatientToSupabase(updatedPatient, req.headers);
    }

    // Keep any existing linked follow-up synchronized without duplicating records
    const linkedFollowUp = ((db as any).followUps || []).find(
      (f: any) => String(f.appointmentId || '') === String(current.id) && f.status !== 'Follow-up Done'
    );
    if (linkedFollowUp) {
      if (cleanFollowUpDate) {
        linkedFollowUp.scheduledDate = cleanFollowUpDate;
      }
      linkedFollowUp.latestNote = cleanRemarks;
      linkedFollowUp.updatedAt = now;
      linkedFollowUp.updatedBy = user.name;
      await syncFollowUpRecordToSupabase(linkedFollowUp, req.headers);
    } else if (
      cleanFollowUpDate &&
      (isStageFollowUpStatus(current.status) ||
        current.status === 'Package Proposal' ||
        current.status === 'Surgery Recommended' ||
        current.status === 'Follow Up')
    ) {
      await upsertAppointmentDerivedFollowUp(
        updatedAppointment,
        { id: user.id, name: user.name },
        'note_updated',
        cleanRemarks,
        req.headers
      );
    }

    saveDb();
    res.json({ appointment: updatedAppointment, patient: updatedPatient });
  }
);

// Edit patient & appointment details (with strict role/ownership enforcement and history preservation)
app.put('/api/appointments/:id/edit', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedPatients(req.headers),
    loadMergedDoctors(req.headers),
    loadMergedHospitals(req.headers),
  ]);
  const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === id);
  if (aptIndex === -1) {
    return res.status(404).json({ error: 'Appointment not found.' });
  }

  const current = (db.appointments as any[])[aptIndex];
  if (!canUserEditAppointment(user, current)) {
    return res.status(403).json({ error: 'You do not have permission to edit this appointment record.' });
  }

  if (
    user.role !== 'sales' &&
    (req.body?.packageAmount !== undefined ||
      req.body?.surgeryBudget !== undefined ||
      req.body?.surgeryName !== undefined ||
      req.body?.packageRemarks !== undefined ||
      (req.body?.editContext === 'arrived-patient' &&
        (req.body?.followUpDate !== undefined || req.body?.remarks !== undefined)))
  ) {
    return res.status(403).json({
      error:
        'Only Sales users are permitted to edit Arrived Patient package, surgery, follow-up, and clinical remark fields.',
    });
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

  const cleanEmail = '';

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

  const requestedHospitalId =
    req.body?.hospitalId !== undefined
      ? String(req.body.hospitalId || '').trim()
      : String(current.hospitalId || '').trim();
  if (!requestedHospitalId) {
    return res.status(400).json({ error: 'Please select a hospital.' });
  }
  if (
    requestedHospitalId !== current.hospitalId &&
    isHospitalScopedRole(user.role) &&
    requestedHospitalId !== user.hospitalId
  ) {
    return res.status(403).json({
      error: 'You do not have permission to reassign an appointment to another hospital.',
    });
  }

  const targetHospital = (db.hospitals as any[]).find((h) => h.id === requestedHospitalId);
  if (!targetHospital) {
    return res.status(400).json({ error: 'Selected hospital does not exist.' });
  }
  if (requestedHospitalId !== current.hospitalId && targetHospital.status !== 'active') {
    return res.status(400).json({ error: 'Selected hospital is not active.' });
  }

  const cleanComplaint = String(req.body?.chiefComplaint ?? req.body?.condition ?? current.chiefComplaint ?? '').trim();
  if (!cleanComplaint) {
    return res.status(400).json({ error: 'Primary Complaint is required.' });
  }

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
    requestedHospitalId === current.hospitalId &&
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
    (d) => d.name === cleanDoctor && (!requestedHospitalId || d.hospitalId === requestedHospitalId)
  );
  const scheduleChanged =
    requestedHospitalId !== current.hospitalId ||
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
        if (!isTimeWithinDoctorDaySlots(daySlots, targetMins, matchedDoctor)) {
          return res.status(400).json({
            error: `${matchedDoctor.name} is unavailable at ${cleanTime} on ${weekday}.`,
          });
        }
      }
    }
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
    hospitalId: requestedHospitalId,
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
    nextFollowUpDate: cleanFollowUpDate
      ? cleanFollowUpDate
      : current.followUpStatus === 'completed'
        ? ''
        : (current.nextFollowUpDate && current.nextFollowUpDate === current.followUpDate
            ? ''
            : current.nextFollowUpDate || ''),
    ...(cleanFollowUpDate && cleanFollowUpDate !== String(current.followUpDate || '').trim()
      ? { followUpStatus: 'pending' as const }
      : {}),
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
  const updatedSiblings: any[] = [];
  if (current.patientId) {
    for (let i = 0; i < (db.appointments as any[]).length; i++) {
      const sibling = (db.appointments as any[])[i];
      if (sibling.id !== current.id && sibling.patientId === current.patientId) {
        sibling.patientName = cleanName;
        sibling.patientMobile = cleanMobile;
        sibling.age = parsedAge;
        if (cleanGender) sibling.gender = cleanGender;
        updatedSiblings.push(sibling);
      }
    }
  }

  const aptSync = await syncAppointmentToSupabase(updatedAppointment, req.headers);
  if (aptSync.error) {
    return res.status(500).json({ error: `Could not update appointment in database: ${String(aptSync.error.message || aptSync.error)}` });
  }
  if (updatedPatient) {
    await syncPatientToSupabase(updatedPatient, req.headers);
  }
  if (updatedSiblings.length > 0) {
    await Promise.all(updatedSiblings.map((s) => syncAppointmentToSupabase(s, req.headers)));
  }

  saveDb();
  res.json({ appointment: updatedAppointment, patient: updatedPatient });
});

app.put('/api/patients/:patientId/edit', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const cleanLookup = decodeURIComponent(String(req.params.patientId || '')).trim();
  await Promise.all([
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
    loadMergedDoctors(req.headers),
    loadMergedHospitals(req.headers),
  ]);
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

  const cleanEmail = '';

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
          if (!isTimeWithinDoctorDaySlots(daySlots, targetMins, matchedDoc)) {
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
  const updatedLinkedApts: any[] = [];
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
      updatedLinkedApts.push(a);
    }
  }

  const patSync = await syncPatientToSupabase(updatedPatient, req.headers);
  if (patSync.error) {
    return res.status(500).json({ error: `Could not update patient in database: ${String(patSync.error.message || patSync.error)}` });
  }
  if (updatedAppointment) {
    const aptSync = await syncAppointmentToSupabase(updatedAppointment, req.headers);
    if (aptSync.error) {
      return res.status(500).json({ error: `Could not update linked appointment in database: ${String(aptSync.error.message || aptSync.error)}` });
    }
  }
  if (updatedLinkedApts.length > 0) {
    await Promise.all(updatedLinkedApts.map((a) => syncAppointmentToSupabase(a, req.headers)));
  }

  saveDb();
  res.json({ patient: updatedPatient, appointment: updatedAppointment });
});

async function syncAppointmentStatusToSupabase(appointment: any, reqHeaders?: any) {
  return syncAppointmentToSupabase(appointment, reqHeaders);
}

app.put('/api/appointments/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedPatients(req.headers),
    loadMergedHospitals(req.headers),
    loadMergedFollowUps(req.headers),
  ]);
  const aptIndex = db.appointments.findIndex(a => a.id === id);
  if (aptIndex === -1) return res.status(404).json({ error: 'Appointment not found' });

  const current = db.appointments[aptIndex] as any;
  const canUpdateStage = canUserAccessAppointment(user, current) || user.role === 'sales';
  if (!canUpdateStage) {
    return res.status(403).json({ error: 'Access denied for updating this appointment.' });
  }
  const requestedStatusRaw = String(req.body.status || current.status || '').trim();
  const newStatus = normalizeAppointmentStatus(
    requestedStatusRaw === 'Follow-Up' || requestedStatusRaw.toLowerCase() === 'follow-up'
      ? 'Follow Up'
      : requestedStatusRaw
  );
  if (user.role === 'sales' && newStatus === 'Arrived' && current.status !== 'Arrived') {
    return res.status(403).json({
      error: 'Sales accounts cannot mark appointments as Arrived. Hospital Front Desk registration is required.',
    });
  }
  const hasRemarksInBody = req.body.remarks !== undefined;
  const submittedRemarks = hasRemarksInBody ? String(req.body.remarks) : '';
  const rawRemarks = hasRemarksInBody
    ? (submittedRemarks.trim() ? submittedRemarks : String(current.remarks || ''))
    : String(current.remarks || '');
  const updatedBy = user.name || String(req.body.updatedBy || 'Hospital Staff').trim();

  if (newStatus === 'Not Arrived' && !(hasRemarksInBody ? submittedRemarks.trim() : rawRemarks.trim())) {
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
    return res.status(400).json({ error: 'Discharge Total Amount must be a valid non-negative number.' });
  }

  const nextPackageAmount =
    parsedPackage.value !== undefined
      ? parsedPackage.value
      : (current.packageAmount ?? current.surgeryBudget ?? null);
  const nextFinalSurgeryAmount =
    parsedFinal.value !== undefined ? parsedFinal.value : (current.finalSurgeryAmount ?? null);
  const nextSurgeryCompletedDate =
    req.body.surgeryCompletedDate !== undefined
      ? String(req.body.surgeryCompletedDate).trim().slice(0, 10)
      : String(current.surgeryCompletedDate || '').trim();
  const nextSurgeryName =
    req.body.surgeryName !== undefined
      ? String(req.body.surgeryName).trim()
      : String(current.surgeryName || '').trim();
  const nextSurgeryDate =
    req.body.surgeryDate !== undefined
      ? String(req.body.surgeryDate).trim()
      : String(current.surgeryDate || '').trim();

  if (newStatus === 'Package Proposal') {
    if (nextPackageAmount === null || nextPackageAmount === undefined) {
      return res.status(400).json({ error: 'Package Amount is required for Package Proposal.' });
    }
    if (!nextSurgeryName) {
      return res.status(400).json({ error: 'Surgery / Procedure Name is required for Package Proposal.' });
    }
    const cleanPkgRemarks = String(req.body.packageRemarks ?? rawRemarks).trim();
    if (!cleanPkgRemarks) {
      return res.status(400).json({ error: 'Clinical Remarks & Consultation Notes are required for Package Proposal.' });
    }
  }

  if (newStatus === 'Surgery Recommended') {
    if (!nextSurgeryName) {
      return res.status(400).json({ error: 'Surgery / Procedure Name is required for Surgery Recommended.' });
    }
    if (!rawRemarks.trim()) {
      return res.status(400).json({ error: 'Clinical Remarks & Consultation Notes are required for Surgery Recommended.' });
    }
  }

  if (newStatus === 'Surgery Scheduled') {
    if (nextPackageAmount === null || nextPackageAmount === undefined) {
      return res.status(400).json({ error: 'Package Amount is required for Surgery Scheduled.' });
    }
    if (!nextSurgeryName) {
      return res.status(400).json({ error: 'Surgery / Procedure Name is required for Surgery Scheduled.' });
    }
    if (!nextSurgeryDate) {
      return res.status(400).json({ error: 'Surgery Date is required for Surgery Scheduled.' });
    }
    if (!rawRemarks.trim()) {
      return res.status(400).json({ error: 'Clinical Remarks & Consultation Notes are required for Surgery Scheduled.' });
    }
  }

  const cleanFollowUpDate = String(
    req.body.nextFollowUpDate ?? req.body.followUpDate ?? ''
  )
    .trim()
    .slice(0, 10);
  const cleanFollowUpTime = String(
    req.body.nextFollowUpTime ?? req.body.followUpTime ?? ''
  ).trim();
  const cleanFollowUpNotes = String(
    req.body.followUpNotes ?? req.body.followUpRemarks ?? (hasRemarksInBody ? rawRemarks : '')
  ).trim();

  if (newStatus === 'Follow Up') {
    if (!isValidIsoDateString(cleanFollowUpDate)) {
      return res.status(400).json({ error: 'Follow-Up Date is required (YYYY-MM-DD).' });
    }
    if (!cleanFollowUpTime || !parseFollowUpTimeParts(cleanFollowUpTime)) {
      return res.status(400).json({ error: 'Follow-Up Time is required.' });
    }
    if (!cleanFollowUpNotes) {
      return res.status(400).json({ error: 'Follow-Up Notes are required.' });
    }
  }

  const cleanCancellationReason =
    req.body.cancellationReason !== undefined
      ? String(req.body.cancellationReason).trim()
      : String(current.cancellationReason || '').trim();

  if (newStatus === 'Surgery Cancelled' && !cleanCancellationReason) {
    return res.status(400).json({ error: 'Please select a mandatory Cancellation Reason.' });
  }

  if (newStatus === 'Surgery Completed') {
    if (!nextSurgeryCompletedDate || !isValidIsoDateString(nextSurgeryCompletedDate)) {
      return res.status(400).json({ error: 'Surgery Completed Date is required after surgery completion.' });
    }
    if (nextFinalSurgeryAmount === null) {
      return res.status(400).json({ error: 'Discharge Total Amount is required after surgery completion.' });
    }
  }

  const now = new Date().toISOString();
  const effectiveRemarks =
    newStatus === 'Surgery Cancelled'
      ? (hasRemarksInBody && String(req.body.remarks).trim()) || current.remarks || `Surgery cancelled: ${cleanCancellationReason}`
      : newStatus === 'Surgery Completed'
        ? (hasRemarksInBody && String(req.body.remarks).trim()) || current.remarks || ''
        : newStatus === 'Follow Up'
          ? cleanFollowUpNotes
          : rawRemarks;
  const effectivePackageRemarks =
    newStatus === 'Package Proposal' || newStatus === 'Surgery Scheduled'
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
  let recordedHistoryNote = '';
  if (newStatus !== current.status || effectiveRemarks !== current.remarks || req.body.forceHistory) {
    const historyNote =
      newStatus === 'Surgery Completed'
        ? `Surgery Completed on ${nextSurgeryCompletedDate} (Discharge Total: $${nextFinalSurgeryAmount}) — Lead automatically marked Closed${hasRemarksInBody && submittedRemarks.trim() ? ` — ${submittedRemarks.trim()}` : ''}`
        : newStatus === 'Package Proposal'
          ? `Package Proposal ($${nextPackageAmount}${nextSurgeryName ? ` · ${nextSurgeryName}` : ''}): ${effectivePackageRemarks}`
          : newStatus === 'Surgery Recommended'
            ? `Surgery Recommended (${nextSurgeryName}): ${rawRemarks.trim()}`
            : newStatus === 'Surgery Scheduled'
              ? `Surgery Scheduled (${nextSurgeryName} on ${nextSurgeryDate}, Package $${nextPackageAmount}): ${rawRemarks.trim()}`
              : newStatus === 'Surgery Cancelled'
                ? `Surgery Cancelled (${cleanCancellationReason})${hasRemarksInBody && submittedRemarks.trim() ? ` — ${submittedRemarks.trim()}` : ''}`
                : newStatus === 'Follow Up'
                  ? `Follow-Up scheduled for ${cleanFollowUpDate} at ${cleanFollowUpTime}: ${cleanFollowUpNotes}`
                  : newStatus === 'No Show' && !effectiveRemarks.trim()
                    ? 'Appointment marked as No Show'
                    : (hasRemarksInBody && submittedRemarks.trim()) || effectiveRemarks;

    recordedHistoryNote = historyNote;
    statusHistory.push({
      previousStatus: current.status || 'Scheduled',
      status: newStatus,
      confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
      leadStatus: nextLeadStatus,
      ...(newStatus === 'Package Proposal' || newStatus === 'Surgery Scheduled' ? { packageAmount: nextPackageAmount } : {}),
      ...(newStatus === 'Surgery Cancelled' ? { cancellationReason: cleanCancellationReason } : {}),
      actionType: 'status_update',
      timestamp: now,
      updatedBy,
      updatedByRole: user.role,
      updatedByUserId: user.id,
      remarks: historyNote,
    });
  }

  let followUpHistoryPatch: Record<string, unknown> = {};
  let latestFollowUpEntry: any = null;
  let shouldCloseDerivedFollowUp = false;
  const resolvedFollowUpType =
    req.body.followUpType !== undefined
      ? normalizeFollowUpTypeValue(req.body.followUpType, newStatus)
      : newStatus === 'Package Proposal' || newStatus === 'Surgery Recommended' || newStatus === 'Follow Up'
        ? normalizeFollowUpTypeValue(undefined, newStatus)
        : current.followUpType
          ? normalizeFollowUpTypeValue(current.followUpType, newStatus)
          : normalizeFollowUpTypeValue(undefined, newStatus);

  if (newStatus === 'Follow Up') {
    const prevFollowUpHistory = Array.isArray(current.followUpHistory)
      ? closeOpenFollowUpHistoryEntries(current.followUpHistory, now, updatedBy)
      : [];
    const todayLocal = getLocalIsoDate();
    latestFollowUpEntry = {
      id: `sfu-${crypto.randomUUID()}`,
      appointmentId: current.id,
      followUpDate: todayLocal,
      followUpTime: cleanFollowUpTime,
      remarks: cleanFollowUpNotes,
      conversationNotes: current.followUpConversationNotes || '',
      nextFollowUpDate: cleanFollowUpDate,
      nextFollowUpTime: cleanFollowUpTime,
      status: 'pending',
      createdAt: now,
      createdBy: updatedBy,
      createdByUserId: user.id,
    };
    prevFollowUpHistory.push(latestFollowUpEntry);
    followUpHistoryPatch = {
      followUpDate: cleanFollowUpDate,
      followUpTime: cleanFollowUpTime,
      nextFollowUpDate: cleanFollowUpDate,
      nextFollowUpTime: cleanFollowUpTime,
      followUpRemarks: cleanFollowUpNotes,
      followUpNotes: cleanFollowUpNotes,
      followUpStatus: 'pending' as const,
      followUpType: resolvedFollowUpType,
      followUpCompletedAt: '',
      followUpCompletedBy: '',
      followUpHistory: prevFollowUpHistory,
    };
  } else if (
    newStatus === 'Package Proposal' ||
    newStatus === 'Surgery Recommended'
  ) {
    const optionalDate =
      req.body.followUpDate !== undefined
        ? String(req.body.followUpDate || '').trim().slice(0, 10)
        : '';
    const optionalTime = String(req.body.nextFollowUpTime ?? req.body.followUpTime ?? '').trim();
    const validOptionalDate = optionalDate && isValidIsoDateString(optionalDate) ? optionalDate : '';
    const stageChanged = newStatus !== current.status;
    followUpHistoryPatch = {
      followUpType: resolvedFollowUpType,
      ...(stageChanged || validOptionalDate
        ? {
            followUpStatus: 'pending' as const,
            followUpCompletedAt: '',
            followUpCompletedBy: '',
          }
        : {}),
      ...(validOptionalDate
        ? {
            followUpDate: validOptionalDate,
            nextFollowUpDate: validOptionalDate,
            ...(optionalTime ? { followUpTime: optionalTime, nextFollowUpTime: optionalTime } : {}),
          }
        : stageChanged
          ? {
              followUpDate: '',
              nextFollowUpDate: '',
              followUpTime: '',
              nextFollowUpTime: '',
            }
          : {}),
    };
  } else {
    const optionalDate =
      req.body.followUpDate !== undefined
        ? String(req.body.followUpDate || '').trim().slice(0, 10)
        : '';
    const optionalTime = String(req.body.nextFollowUpTime ?? req.body.followUpTime ?? '').trim();
    const validOptionalDate = optionalDate && isValidIsoDateString(optionalDate) ? optionalDate : '';
    if (
      validOptionalDate &&
      newStatus !== 'Cancelled' &&
      newStatus !== 'Surgery Cancelled' &&
      newStatus !== 'Surgery Completed' &&
      newStatus !== 'Not Arrived' &&
      newStatus !== 'No Show'
    ) {
      followUpHistoryPatch = {
        followUpDate: validOptionalDate,
        nextFollowUpDate: validOptionalDate,
        ...(optionalTime ? { followUpTime: optionalTime, nextFollowUpTime: optionalTime } : {}),
        followUpType: resolvedFollowUpType,
        followUpStatus: 'pending' as const,
        followUpCompletedAt: '',
        followUpCompletedBy: '',
      };
    } else if (
      newStatus === 'Cancelled' ||
      newStatus === 'Surgery Cancelled' ||
      newStatus === 'Surgery Completed' ||
      newStatus === 'Not Arrived' ||
      newStatus === 'No Show' ||
      newStatus !== current.status
    ) {
      const prevFollowUpHistory = Array.isArray(current.followUpHistory)
        ? closeOpenFollowUpHistoryEntries(current.followUpHistory, now, updatedBy)
        : [];
      shouldCloseDerivedFollowUp = true;
      followUpHistoryPatch = {
        nextFollowUpDate: '',
        nextFollowUpTime: '',
        followUpDate: '',
        followUpTime: '',
        followUpStatus: 'completed' as const,
        followUpCompletedAt: now,
        followUpCompletedBy: updatedBy,
        followUpHistory: prevFollowUpHistory,
      };
    }
  }

  const preservedOriginalCreator =
    current.originalBookedBy ||
    resolveServerAppointmentBookedBy(current, db.appointments, db.hospitals);

  const sanitizedBody = { ...req.body };
  delete sanitizedBody.id;
  delete sanitizedBody.hospitalId;
  delete sanitizedBody.bookedBy;
  delete sanitizedBody.bookedByUserId;
  delete sanitizedBody.bookedByRole;
  delete sanitizedBody.originalBookedBy;
  delete sanitizedBody.originalBookedByUserId;
  delete sanitizedBody.salespersonName;
  delete sanitizedBody.salesPersonName;
  delete sanitizedBody.acquireOpdMemberName;
  delete sanitizedBody.createdBy;
  delete sanitizedBody.followUpDate;
  delete sanitizedBody.followUpTime;
  delete sanitizedBody.nextFollowUpDate;
  delete sanitizedBody.nextFollowUpTime;
  delete sanitizedBody.followUpStatus;
  delete sanitizedBody.followUpType;
  delete sanitizedBody.followUpNotes;
  delete sanitizedBody.followUpRemarks;
  delete sanitizedBody.followUpCompletedAt;
  delete sanitizedBody.followUpCompletedBy;
  delete sanitizedBody.followUpHistory;

  const isClinicalStage = isPostScheduledClinicalStatus(newStatus);
  const nextRegistrationCompleted =
    req.body.registrationCompleted !== undefined
      ? Boolean(req.body.registrationCompleted)
      : Boolean(current.registrationCompleted || isClinicalStage);

  db.appointments[aptIndex] = {
    ...current,
    ...sanitizedBody,
    id: current.id,
    hospitalId: current.hospitalId,
    bookedByUserId: current.bookedByUserId,
    status: newStatus,
    registrationCompleted: nextRegistrationCompleted,
    remarks: effectiveRemarks,
    surgeryName: nextSurgeryName,
    surgeryDate: nextSurgeryDate,
    confirmationStatus: req.body.confirmationStatus || current.confirmationStatus || 'Pending Confirmation',
    leadStatus: nextLeadStatus,
    bookedBy: current.bookedBy || preservedOriginalCreator,
    bookedByRole: current.bookedByRole || req.body.bookedByRole,
    originalBookedBy: preservedOriginalCreator,
    originalBookedByUserId: current.originalBookedByUserId || current.bookedByUserId,
    ...(current.salespersonName ? { salespersonName: current.salespersonName } : {}),
    ...(current.salesPersonName ? { salesPersonName: current.salesPersonName } : {}),
    ...(current.acquireOpdMemberName ? { acquireOpdMemberName: current.acquireOpdMemberName } : {}),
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
    ...(newStatus === 'Package Proposal' || newStatus === 'Surgery Scheduled'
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
    surgeryCompletedDate: nextSurgeryCompletedDate,
    ...followUpHistoryPatch,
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
  let patientPatchApplied = false;
  if (patIndex !== -1) {
    const existingPat = db.patients[patIndex] as any;
    const patientPatch: Record<string, unknown> = {};
    if (isClinicalStage && !existingPat.registrationCompleted) {
      patientPatch.registrationCompleted = true;
    }
    if (newStatus === 'Surgery Completed') {
      patientPatch.leadStatus = 'Closed';
      patientPatch.leadClosedAt = now;
      patientPatch.leadClosedBy = updatedBy;
    }
    if (newStatus === 'Package Proposal' || newStatus === 'Surgery Scheduled') {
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
      patientPatchApplied = true;
    }
  }

  const syncRes = await syncAppointmentStatusToSupabase(db.appointments[aptIndex], req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not update appointment in database: ${String(syncRes.error.message || syncRes.error)}` });
  }
  if (patientPatchApplied) {
    await syncPatientToSupabase(db.patients[patIndex], req.headers);
  }
  // Permanently append clinical/consultation/surgery/package/follow-up remarks to hms_patient_notes so notes never disappear on stage changes
  const permanentStageNoteText =
    newStatus === 'Package Proposal' ||
    newStatus === 'Surgery Recommended' ||
    newStatus === 'Surgery Scheduled' ||
    newStatus === 'Surgery Completed' ||
    newStatus === 'Surgery Cancelled'
      ? recordedHistoryNote
      : newStatus === 'Follow Up'
        ? cleanFollowUpNotes
        : hasRemarksInBody && submittedRemarks.trim()
          ? submittedRemarks.trim()
          : '';
  if (permanentStageNoteText) {
    const stageNoteType =
      newStatus === 'Package Proposal' ||
      newStatus === 'Surgery Recommended' ||
      newStatus === 'Surgery Scheduled' ||
      newStatus === 'Surgery Completed' ||
      newStatus === 'Surgery Cancelled' ||
      newStatus === 'Follow-Up Surgery'
        ? 'Surgery & Package Remark'
        : newStatus === 'Follow Up'
          ? 'Follow-Up Note'
          : newStatus === 'Medication Done' || newStatus === 'Arrived'
            ? 'Clinical Note'
            : 'Consultation Remark';
    const linkedPatForNote = patIndex !== -1 ? (db.patients[patIndex] as any) : null;
    await loadMergedPatientNotes(req.headers);
    await createAndSyncPatientNoteRecord({
      user,
      noteText: permanentStageNoteText,
      noteType: stageNoteType,
      patientId: linkedPatForNote?.patientId || current.patientId || '',
      caseNumber: linkedPatForNote?.caseNumber || '',
      patientRecordId: linkedPatForNote?.id || '',
      appointmentId: current.id,
      patientName: linkedPatForNote?.name || current.patientName || 'Patient',
      patientMobile: linkedPatForNote?.mobile || current.patientMobile || '',
      hospitalId: current.hospitalId || '',
      reqHeaders: req.headers,
    });
  }
  if (latestFollowUpEntry) {
    await syncSalesFollowUpToSupabase(db.appointments[aptIndex], latestFollowUpEntry, req.headers);
  }
  if (isStageFollowUpStatus(newStatus) || followUpHistoryPatch.followUpDate) {
    const stageAction =
      newStatus !== current.status || newStatus === 'Follow Up' || Boolean(followUpHistoryPatch.followUpDate)
        ? 'created'
        : 'note_updated';
    const stageNote =
      cleanFollowUpNotes ||
      effectivePackageRemarks ||
      effectiveRemarks ||
      `Stage updated to ${newStatus}`;
    await upsertAppointmentDerivedFollowUp(
      db.appointments[aptIndex],
      { id: user.id, name: updatedBy },
      stageAction,
      stageNote,
      req.headers
    );
  } else if (shouldCloseDerivedFollowUp) {
    const closingNote = effectiveRemarks || `Appointment updated to ${newStatus}`;
    const closingDate = getLocalIsoDate();
    const closingTime = formatLocalTimeHHMM();
    const matchingFollowUps = ((db as any).followUps || []).filter(
      (f: any) => String(f.appointmentId || '') === String(current.id) && f.status !== 'Follow-up Done'
    );
    for (const fu of matchingFollowUps) {
      const prevNotes = normalizeNotesHistoryArray(fu.notesHistory);
      prevNotes.push({
        id: `fnh-${crypto.randomUUID()}`,
        note: closingNote,
        createdAt: now,
        createdBy: updatedBy,
        createdByUserId: user.id,
        action: 'completed',
        scheduledDate: fu.scheduledDate || closingDate,
        status: 'Follow-up Done',
      });
      fu.status = 'Follow-up Done';
      fu.latestNote = closingNote;
      fu.notesHistory = prevNotes;
      fu.completedAt = now;
      fu.completedDate = closingDate;
      fu.completedTime = closingTime;
      fu.completedBy = updatedBy;
      fu.completedByUserId = user.id;
      fu.completedNotes = closingNote;
      fu.updatedAt = now;
      fu.updatedBy = updatedBy;
      await syncFollowUpRecordToSupabase(fu, req.headers);
    }

    // Safety net: directly close any remaining active Supabase rows for this appointment_id
    const rawAptId = String(current.id || '').trim();
    const cleanAptId = rawAptId.startsWith('apt-') ? rawAptId.slice(4) : rawAptId;
    const validAptId = isValidUuid(cleanAptId) ? cleanAptId : (isValidUuid(rawAptId) ? rawAptId : null);
    if (validAptId) {
      await ensureAuthenticatedSupabaseServerClient(req.headers);
      const { dataClient, adminClient } = resolveSupabaseTargetClients(req.headers);
      const client = adminClient || dataClient;
      if (client) {
        try {
          await client
            .schema('public')
            .from('hms_patient_followups')
            .update({
              status: 'Follow-up Done',
              latest_note: closingNote,
              completed_at: now,
              completed_date: closingDate,
              completed_time: closingTime,
              completed_by: updatedBy,
              completed_by_user_id: user.id,
              completed_notes: closingNote,
              updated_at: now,
              updated_by: updatedBy,
            })
            .eq('appointment_id', validAptId)
            .neq('status', 'Follow-up Done');
        } catch {
          // ignore if table does not exist yet
        }
      }
    }
  }

  saveDb();
  res.json(db.appointments[aptIndex]);
});

// Schedule a Revisit appointment linked to an existing patient without creating duplicate patient records
app.post('/api/patients/:patientId/revisit', requireAuth, requireRoles(['sales', 'hospital_admin', 'front_desk']), async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { patientId } = req.params;
  await Promise.all([
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
    loadMergedDoctors(req.headers),
    loadMergedHospitals(req.headers),
  ]);
  const cleanPatientLookup = decodeURIComponent(String(patientId || '')).trim();
  const patIndex = db.patients.findIndex(
    p =>
      p.patientId === cleanPatientLookup ||
      p.id === cleanPatientLookup ||
      (p.caseNumber && p.caseNumber === cleanPatientLookup)
  );
  if (patIndex === -1) {
    return res.status(404).json({ error: 'Existing patient record not found.' });
  }

  const patient = db.patients[patIndex] as any;
  const canBookRevisit = canUserAccessPatientRecord(user, patient) || user.role === 'sales';
  if (!canBookRevisit) {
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
        if (!isTimeWithinDoctorDaySlots(daySlots, targetMins, matchedDoctor)) {
          return res.status(400).json({
            error: `${matchedDoctor.name} is unavailable at ${targetTime} on ${weekday}.`,
          });
        }
      }
    }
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

  const normalizedMobile = String(patient.mobile || '').trim().toLowerCase();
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

  const matchedRevisitTreatment = resolveServerHospitalTreatmentMatch(targetHospital, cleanComplaint);
  const resolvedRevisitTreatmentCost = matchedRevisitTreatment?.surgeryCost ?? null;

  const newRevisitApt: any = {
    id: crypto.randomUUID(),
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
    surgeryBudget: resolvedRevisitTreatmentCost ?? null,
    ...(resolvedRevisitTreatmentCost !== null ? { treatmentSurgeryCost: resolvedRevisitTreatmentCost } : {}),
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
        previousStatus: 'New Revisit',
        status: 'Scheduled',
        confirmationStatus: 'Confirmed',
        leadStatus: 'Open',
        actionType: 'revisit',
        timestamp: now,
        updatedBy: staffName,
        updatedByRole: user.role,
        updatedByUserId: user.id,
        remarks: revisitNotes || 'Old patient revisit scheduled and linked to existing patient record.',
      },
    ],
    createdAt: now,
  };

  // Preserve all existing patient data & history while linking the new revisit appointment
  const prevLinkedIds: string[] = Array.isArray(patient.registeredAppointmentIds)
    ? patient.registeredAppointmentIds
    : patient.appointmentId
      ? [patient.appointmentId]
      : [];
  const updatedRevisitPatient = {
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

  const aptSync = await syncAppointmentToSupabase(newRevisitApt, req.headers);
  if (aptSync.error) {
    return res.status(500).json({ error: `Could not save revisit appointment to database: ${String(aptSync.error.message || aptSync.error)}` });
  }
  await syncPatientToSupabase(updatedRevisitPatient, req.headers);

  if (revisitNotes) {
    await loadMergedPatientNotes(req.headers);
    await createAndSyncPatientNoteRecord({
      user,
      noteText: revisitNotes,
      noteType: 'Consultation Remark',
      patientId: patient.patientId || '',
      caseNumber: patient.caseNumber || '',
      patientRecordId: patient.id || '',
      appointmentId: newRevisitApt.id,
      patientName: patient.name || 'Patient',
      patientMobile: patient.mobile || '',
      hospitalId: cleanHospitalId,
      reqHeaders: req.headers,
    });
  }

  db.appointments.unshift(newRevisitApt);
  db.patients[patIndex] = updatedRevisitPatient;

  saveDb();
  res.json({
    appointment: newRevisitApt,
    patient: updatedRevisitPatient,
  });
});

// Arrived Patients (Admin across all hospitals; Sales scoped to own leads; Front Desk & Hospital Admin scoped to own hospital)
app.get('/api/admin/arrived-patients', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { search, hospitalId, appointmentDate, bookingDate, visitType } = req.query;
  if (
    isHospitalScopedRole(user.role) &&
    hospitalId &&
    hospitalId !== 'All' &&
    String(hospitalId) !== user.hospitalId
  ) {
    return res.status(403).json({ error: 'Cannot view arrived patients from another hospital.' });
  }
  const [allApts, allPatients, allHospitals] = await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedPatients(req.headers),
    loadMergedHospitals(req.headers),
  ]);

  const rows = allApts
    .filter((apt) => {
      const st = String(apt.status || '').trim().toLowerCase();
      const arrivedOrPost = [
        'arrived',
        'medication done',
        'package proposal',
        'surgery recommended',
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
    .filter((apt) => {
      if (isHospitalScopedRole(user.role)) return apt.hospitalId === user.hospitalId;
      if (user.role === 'sales') return canUserAccessAppointment(user, apt);
      return true;
    })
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
        source: String(apt.bookingSource || pat?.howDidYouHearAboutUs || 'Direct / Walk-in').trim(),
        doctorName: String(apt.doctorName || pat?.assignedDoctor || '').trim(),
        department: String(apt.department || '').trim(),
        chiefComplaint: String(apt.chiefComplaint || '').trim(),
        surgeryName: String(apt.surgeryName || '').trim(),
        packageAmount: apt.packageAmount ?? apt.surgeryBudget ?? null,
        surgeryBudget: apt.surgeryBudget ?? apt.packageAmount ?? null,
        followUpDate: String(apt.nextFollowUpDate || apt.followUpDate || '').trim(),
        remarks: String(apt.remarks || '').trim(),
        packageRemarks: String(apt.packageRemarks || '').trim(),
        clinicalRemarks: String(
          apt.packageRemarks || apt.remarks || apt.followUpNotes || ''
        ).trim(),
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
          row.surgeryName,
          row.followUpDate,
          row.clinicalRemarks,
        ];
        if (!hay.some((v) => String(v || '').toLowerCase().includes(q))) {
          return false;
        }
      }
      return true;
    });

  res.json(rows);
});

// Global Patient Registry / Directory (Admin & Sales read-only across all hospitals; Front Desk & Hospital Admin scoped to own hospital)
app.get('/api/admin/global-patients', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { search, hospitalId, appointmentDate, bookingDate, startDate, endDate, visitType, status, treatment } = req.query;
  const requestedHospitalId =
    hospitalId && hospitalId !== 'All' ? String(hospitalId).trim() : '';
  if (
    isHospitalScopedRole(user.role) &&
    requestedHospitalId &&
    requestedHospitalId !== String(user.hospitalId || '').trim()
  ) {
    return res.status(403).json({ error: 'Cannot view patient registry from another hospital.' });
  }

  const [mergedApts, mergedPatients, allHospitals, allFollowUps] = await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedPatients(req.headers),
    loadMergedHospitals(req.headers),
    loadMergedFollowUps(req.headers),
  ]);

  const scopedHospitalId = isHospitalScopedRole(user.role)
    ? String(user.hospitalId || '').trim()
    : requestedHospitalId;

  const allApts = (mergedApts as any[]).filter((a) => {
    const aptHospId = String(a.hospitalId || '').trim();
    if (scopedHospitalId) {
      return aptHospId === scopedHospitalId;
    }
    return true;
  });

  const allPatients = (mergedPatients as any[]).filter((p) => {
    const patHospId = String(p.hospitalId || '').trim();
    if (scopedHospitalId) {
      return !patHospId || patHospId === scopedHospitalId;
    }
    return true;
  });

  const coveredAppointmentIds = new Set<string>();
  const rows: any[] = [];

  // 1. Process every appointment as an independent entry across all hospitals
  for (const apt of allApts) {
    if (coveredAppointmentIds.has(apt.id)) continue;
    coveredAppointmentIds.add(apt.id);

    const normMob = String(apt.patientMobile || '').trim().toLowerCase();
    const normMobDigits = normMob.replace(/\D/g, '').slice(-10);
    const pat =
      allPatients.find(
        (p) =>
          (apt.patientId && (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
          (normMob && String(p.mobile || '').trim().toLowerCase() === normMob)
      ) || null;

    const patientSameApts = (mergedApts as any[]).filter(
      (c) =>
        (apt.patientId && c.patientId === apt.patientId) ||
        (normMob && String(c.patientMobile || '').trim().toLowerCase() === normMob)
    );

    const linkedFollowUp = (allFollowUps as any[]).find(
      (fu) =>
        (apt.id && fu.appointmentId === apt.id) ||
        (apt.patientId && fu.patientId === apt.patientId) ||
        (normMobDigits &&
          String(fu.patientMobile || '').replace(/\D/g, '').slice(-10) === normMobDigits)
    );

    const isRevisit =
      Boolean(apt.isRevisit || apt.previousAppointmentId) || patientSameApts.length > 1;
    const bookedBy = resolveServerAppointmentBookedBy(apt, mergedApts as any[], allHospitals, pat);
    const bDate = resolveServerBookingDate(apt, pat);
    const hosp = allHospitals.find((h) => h.id === apt.hospitalId);
    const treatmentLabel = String(
      apt.chiefComplaint || apt.surgeryName || apt.department || pat?.condition || ''
    ).trim();
    const sourceLabel = String(
      apt.bookingSource || pat?.howDidYouHearAboutUs || ''
    ).trim();

    rows.push({
      id: apt.id,
      appointmentId: apt.id,
      patientRecordId: pat?.id || '',
      bookedByUserId: apt.bookedByUserId || '',
      canEdit: canUserEditAppointment(user, apt),
      patientId: pat?.caseNumber || pat?.patientId || apt.patientId || '',
      patientName: pat?.name || apt.patientName || '',
      patientMobile: pat?.mobile || apt.patientMobile || '',
      age: pat?.age ?? apt.age ?? null,
      gender: String(pat?.gender || apt.gender || '').trim(),
      hospitalId: apt.hospitalId || '',
      hospitalName: hosp?.name || 'Unknown Hospital',
      treatment: treatmentLabel,
      department: String(apt.department || '').trim(),
      doctorName: String(apt.doctorName || pat?.assignedDoctor || '').trim(),
      source: sourceLabel || 'Direct / Walk-in',
      sourceDetails: String(apt.sourceDetails || pat?.sourceDetails || '').trim(),
      bookedBy,
      bookedByRole: apt.bookedByRole || '',
      bookingDate: bDate,
      appointmentDate: apt.appointmentDate || '',
      appointmentTime: apt.appointmentTime || '',
      followUpDate: String(apt.nextFollowUpDate || apt.followUpDate || linkedFollowUp?.scheduledDate || '').trim(),
      followUpTime: String(apt.nextFollowUpTime || apt.followUpTime || linkedFollowUp?.scheduledTime || '').trim(),
      followUpType: String(apt.followUpType || linkedFollowUp?.followUpType || '').trim(),
      followUpNotes: String(apt.followUpNotes || apt.followUpRemarks || linkedFollowUp?.latestNote || '').trim(),
      chiefComplaint: String(apt.chiefComplaint || '').trim(),
      remarks: String(apt.remarks || '').trim(),
      packageAmount: apt.packageAmount ?? apt.surgeryBudget ?? null,
      surgeryBudget: apt.surgeryBudget ?? apt.packageAmount ?? null,
      packageRemarks: String(apt.packageRemarks || '').trim(),
      surgeryName: String(apt.surgeryName || '').trim(),
      surgeryDate: String(apt.surgeryDate || '').trim(),
      surgeryCompletedDate: String(apt.surgeryCompletedDate || '').trim(),
      finalSurgeryAmount: apt.finalSurgeryAmount ?? null,
      cancellationReason: String(apt.cancellationReason || '').trim(),
      confirmationStatus: String(apt.confirmationStatus || 'Pending Confirmation').trim(),
      registrationCompleted: Boolean(apt.registrationCompleted),
      leadStatus: String(apt.leadStatus || pat?.leadStatus || 'Open').trim(),
      isRevisit,
      visitType: isRevisit ? 'Revisit' : 'New',
      currentStatus: apt.status || 'Scheduled',
      totalVisits: Math.max(1, patientSameApts.length),
    });
  }

  // 2. Also include any patient with zero appointments
  const processedPatientIds = new Set<string>();
  for (const apt of allApts) {
    const normMob = String(apt.patientMobile || '').trim().toLowerCase();
    const p = allPatients.find(
      (pr) =>
        (apt.patientId && (pr.patientId === apt.patientId || pr.caseNumber === apt.patientId)) ||
        (normMob && String(pr.mobile || '').trim().toLowerCase() === normMob)
    );
    if (p) processedPatientIds.add(p.id || p.patientId);
  }

  for (const pat of allPatients) {
    const patKey = pat.id || pat.patientId;
    if (processedPatientIds.has(patKey)) continue;
    processedPatientIds.add(patKey);

    const effectiveHospitalId = pat.hospitalId || '';
    if (isHospitalScopedRole(user.role) && effectiveHospitalId && effectiveHospitalId !== user.hospitalId) {
      continue;
    }
    const hosp = allHospitals.find((h) => h.id === effectiveHospitalId);

    rows.push({
      id: pat.id || pat.patientId,
      appointmentId: '',
      patientRecordId: pat.id || '',
      bookedByUserId: pat.bookedByUserId || '',
      canEdit: canUserEditPatientRecord(user, pat, []),
      patientId: pat.caseNumber || pat.patientId || '',
      patientName: pat.name || '',
      patientMobile: pat.mobile || '',
      age: pat.age ?? null,
      gender: String(pat.gender || '').trim(),
      hospitalId: effectiveHospitalId,
      hospitalName: hosp?.name || 'Unassigned',
      treatment: String(pat.condition || pat.medicalHistory || '').trim(),
      department: '',
      doctorName: String(pat.assignedDoctor || '').trim(),
      source: String(pat.howDidYouHearAboutUs || '').trim() || 'Direct / Walk-in',
      sourceDetails: String(pat.sourceDetails || '').trim(),
      bookedBy: pat.bookedBy || 'System',
      bookedByRole: pat.bookedByRole || 'front_desk',
      bookingDate: pat.createdAt || '',
      appointmentDate: '',
      appointmentTime: '',
      followUpDate: '',
      followUpNotes: '',
      visitType: 'New',
      currentStatus: pat.registrationCompleted ? 'Arrived' : 'Scheduled',
      totalVisits: 0,
    });
  }

  const normalizeDateKey = (val: unknown): string => {
    const raw = String(val || '').trim();
    if (!raw) return '';
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
    if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    const dmyMatch = /^(\d{2})[/-](\d{2})[/-](\d{4})/.exec(raw);
    if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return '';
    return parsed.toISOString().slice(0, 10);
  };

  let effectiveRangeStart = startDate ? normalizeDateKey(startDate) : '';
  let effectiveRangeEnd = endDate ? normalizeDateKey(endDate) : '';
  if (effectiveRangeStart && effectiveRangeEnd && effectiveRangeStart > effectiveRangeEnd) {
    [effectiveRangeStart, effectiveRangeEnd] = [effectiveRangeEnd, effectiveRangeStart];
  }

  const targetAptDateFilter = appointmentDate ? normalizeDateKey(appointmentDate) : '';
  const targetBookingDateFilter = bookingDate ? normalizeDateKey(bookingDate) : '';

  const filtered = rows.filter((row) => {
    if (effectiveRangeStart || effectiveRangeEnd) {
      const targetKey = normalizeDateKey(row.appointmentDate || row.bookingDate);
      if (!targetKey) return false;
      if (effectiveRangeStart && targetKey < effectiveRangeStart) return false;
      if (effectiveRangeEnd && targetKey > effectiveRangeEnd) return false;
    } else if (targetAptDateFilter && normalizeDateKey(row.appointmentDate) !== targetAptDateFilter) {
      return false;
    }
    if (targetBookingDateFilter && normalizeDateKey(row.bookingDate) !== targetBookingDateFilter) {
      return false;
    }
    if (visitType && visitType !== 'All' && row.visitType !== String(visitType)) {
      return false;
    }
    if (
      status &&
      status !== 'All' &&
      normalizeAppointmentStatus(row.currentStatus) !== normalizeAppointmentStatus(status)
    ) {
      return false;
    }
    if (treatment && treatment !== 'All') {
      const targetTr = String(treatment).trim().toLowerCase();
      const rowTr = String(row.treatment || '').trim().toLowerCase();
      const rowDept = String(row.department || '').trim().toLowerCase();
      if (rowTr !== targetTr && rowDept !== targetTr) {
        return false;
      }
    }
    if (search) {
      const q = String(search).trim().toLowerCase();
      const hay = [
        row.patientId,
        row.patientName,
        row.patientMobile,
        row.hospitalName,
        row.treatment,
        row.department,
        row.doctorName,
        row.source,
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

  res.json(filtered);
});

async function syncSalesFollowUpToSupabase(appointment: any, latestEntry?: any, reqHeaders?: any): Promise<{ error: any | null }> {
  const aptSync = await syncAppointmentToSupabase(appointment, reqHeaders);
  const { dataClient, adminClient } = resolveSupabaseTargetClients(reqHeaders);
  const client = adminClient || dataClient;
  if (client && latestEntry?.id && appointment?.id) {
    try {
      const rawSfuId = String(latestEntry.id).trim();
      const cleanSfuId = rawSfuId.startsWith('sfu-') ? rawSfuId.slice(4) : rawSfuId;
      const validSfuId = isValidUuid(cleanSfuId) ? cleanSfuId : (isValidUuid(rawSfuId) ? rawSfuId : null);
      if (validSfuId && isValidUuid(appointment.hospitalId) && isValidUuid(appointment.id)) {
        const combinedNotes = [latestEntry.remarks, latestEntry.conversationNotes]
          .map((s) => String(s || '').trim())
          .filter(Boolean)
          .join(' | ');
        const sfuPayload: any = {
          id: validSfuId,
          hospital_id: appointment.hospitalId,
          appointment_id: appointment.id,
          follow_up_date: latestEntry.followUpDate || null,
          follow_up_time: latestEntry.followUpTime || null,
          next_follow_up_date: latestEntry.nextFollowUpDate || null,
          next_follow_up_time: latestEntry.nextFollowUpTime || null,
          notes: combinedNotes || '',
          status: latestEntry.status || 'pending',
          completed_at: latestEntry.completedAt || null,
          completed_by: latestEntry.completedBy || null,
          created_at: latestEntry.createdAt || new Date().toISOString(),
        };
        if (isValidUuid(latestEntry.createdByUserId)) {
          sfuPayload.created_by_user_id = latestEntry.createdByUserId;
        }
        let sfuRes = await client
          .schema('public')
          .from('hms_sales_followups')
          .upsert(sfuPayload, { onConflict: 'id' });
        if (sfuRes.error && String(sfuRes.error.code || '') === '23503') {
          const stripped = { ...sfuPayload };
          delete stripped.created_by_user_id;
          await client
            .schema('public')
            .from('hms_sales_followups')
            .upsert(stripped, { onConflict: 'id' });
        }
      }
    } catch {
      // Non-blocking when optional followups table is not provisioned remotely
    }
  }
  return aptSync;
}

function isValidIsoDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// Rebuilt Pending Follow-Ups & Follow-Up Lifecycle APIs
app.get('/api/follow-ups', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const now = new Date();
  const todayDate = getLocalIsoDate(now);
  await Promise.all([
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
  ]);
  const allFollowUps = await loadMergedFollowUps(req.headers);
  const hospitalIdFilter = req.query.hospitalId ? String(req.query.hospitalId).trim() : '';

  if (isHospitalScopedRole(user.role) && hospitalIdFilter && hospitalIdFilter !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot view follow-ups for another hospital.' });
  }

  const visible = allFollowUps.filter((rec) => {
    if (!canUserAccessFollowUpRecord(user, rec)) return false;
    if (hospitalIdFilter && rec.hospitalId !== hospitalIdFilter) return false;
    return true;
  });

  let dueToday = 0;
  let overdue = 0;
  let upcoming = 0;
  let completed = 0;
  for (const rec of visible) {
    if (rec.status === 'Follow-up Done') {
      completed += 1;
    } else if (rec.scheduledDate < todayDate) {
      overdue += 1;
    } else if (rec.scheduledDate > todayDate) {
      upcoming += 1;
    } else {
      dueToday += 1;
    }
  }

  res.json({
    nowIso: now.toISOString(),
    todayDate,
    counts: {
      dueToday,
      overdue,
      upcoming,
      completed,
      actionableTotal: dueToday + overdue,
    },
    followUps: visible,
  });
});

app.get('/api/follow-ups/staff', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const users = await loadMergedUsers(req.headers);
  const activeUsers = users.filter((u) => u.status !== 'inactive');

  const scoped = activeUsers
    .filter((u) => {
      if (user.role === 'admin') return true;
      if (isHospitalScopedRole(user.role)) {
        return !u.hospitalId || u.hospitalId === user.hospitalId || u.id === user.id;
      }
      if (user.role === 'sales') {
        return u.id === user.id || u.role === 'sales' || u.role === 'admin';
      }
      return u.id === user.id;
    })
    .map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      hospitalId: u.hospitalId || null,
    }));

  if (!scoped.some((s) => s.id === user.id)) {
    scoped.unshift({
      id: user.id,
      name: user.name,
      role: user.role,
      hospitalId: user.hospitalId || null,
    });
  }

  res.json(scoped);
});

app.post('/api/follow-ups', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  await Promise.all([
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
    loadMergedUsers(req.headers),
  ]);
  await loadMergedFollowUps(req.headers);

  const rawPatientId = String(req.body?.patientId || '').trim();
  const rawPatientRecordId = String(req.body?.patientRecordId || '').trim();
  const rawAppointmentId = String(req.body?.appointmentId || '').trim();
  const scheduledDate = String(req.body?.scheduledDate || req.body?.followUpDate || '').trim().slice(0, 10);
  const scheduledTime = String(req.body?.scheduledTime || req.body?.followUpTime || '').trim();
  const followUpType = normalizeFollowUpTypeValue(req.body?.followUpType);
  const initialNote = String(req.body?.note ?? req.body?.latestNote ?? req.body?.notes ?? '').trim();

  if (!isValidIsoDateString(scheduledDate)) {
    return res.status(400).json({ error: 'Follow-up Date is required (YYYY-MM-DD).' });
  }

  const matchedApt = rawAppointmentId
    ? (db.appointments as any[]).find((a) => a.id === rawAppointmentId)
    : null;
  const matchedPat = (db.patients as any[]).find(
    (p) =>
      (rawPatientRecordId && p.id === rawPatientRecordId) ||
      (rawPatientId && (p.patientId === rawPatientId || p.id === rawPatientId || p.caseNumber === rawPatientId)) ||
      (matchedApt?.patientId && p.patientId === matchedApt.patientId)
  );

  if (!matchedPat && !matchedApt) {
    return res.status(404).json({ error: 'Selected patient record was not found.' });
  }

  if (matchedApt && !canUserAccessAppointment(user, matchedApt)) {
    return res.status(403).json({ error: 'Access denied: you can only create follow-ups for your permitted leads.' });
  }
  if (!matchedApt && matchedPat && !canUserAccessPatientRecord(user, matchedPat)) {
    return res.status(403).json({ error: 'Access denied: you can only create follow-ups for your permitted patients.' });
  }

  const resolvedHospitalId = String(
    req.body?.hospitalId || matchedApt?.hospitalId || matchedPat?.hospitalId || user.hospitalId || ''
  ).trim();
  if (isHospitalScopedRole(user.role) && user.hospitalId && resolvedHospitalId && resolvedHospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot create follow-ups for another hospital.' });
  }

  const resolvedPatientId = String(
    matchedPat?.patientId || matchedApt?.patientId || rawPatientId || matchedPat?.id || ''
  ).trim();
  const resolvedPatientRecordId = String(matchedPat?.id || rawPatientRecordId || '').trim();
  const resolvedPatientName = String(
    matchedPat?.name || matchedApt?.patientName || req.body?.patientName || ''
  ).trim();
  const resolvedPatientMobile = String(
    matchedPat?.mobile || matchedApt?.patientMobile || req.body?.patientMobile || ''
  ).trim();

  const reqStaffId = String(req.body?.assignedStaffId || '').trim();
  const staffMatch = reqStaffId
    ? (db.users as StoredUser[]).find((u) => u.id === reqStaffId)
    : null;
  const assignedStaffId = staffMatch?.id || reqStaffId || user.id;
  const assignedStaffName =
    staffMatch?.name || String(req.body?.assignedStaffName || '').trim() || user.name;

  const now = new Date().toISOString();
  const list = (db as any).followUps as any[];

  // Prevent duplicate follow-up entries when linking the same appointment or identical active follow-up
  const existingDuplicate = list.find(
    (f) =>
      (rawAppointmentId && String(f.appointmentId || '') === rawAppointmentId) ||
      (!rawAppointmentId &&
        f.status !== 'Follow-up Done' &&
        f.patientId === resolvedPatientId &&
        f.followUpType === followUpType &&
        f.scheduledDate === scheduledDate)
  );

  if (existingDuplicate) {
    if (!canUserAccessFollowUpRecord(user, existingDuplicate)) {
      return res.status(403).json({ error: 'Access denied to update existing follow-up record.' });
    }
    let noteCreatedAt = now;
    if (initialNote) {
      await loadMergedPatientNotes(req.headers);
      const savedNoteRes = await createAndSyncPatientNoteRecord({
        user,
        noteText: initialNote,
        patientId: resolvedPatientId,
        caseNumber: matchedPat?.caseNumber || '',
        patientRecordId: resolvedPatientRecordId,
        appointmentId: rawAppointmentId || existingDuplicate.appointmentId || '',
        patientName: resolvedPatientName,
        patientMobile: resolvedPatientMobile,
        hospitalId: resolvedHospitalId,
        reqHeaders: req.headers,
      });
      if (savedNoteRes.error) {
        return res.status(500).json({
          error: `Could not save note in database: ${String(savedNoteRes.error.message || savedNoteRes.error)}`,
        });
      }
      if (savedNoteRes.note?.createdAt) {
        noteCreatedAt = savedNoteRes.note.createdAt;
      }
    }
    const prevNotes = normalizeNotesHistoryArray(existingDuplicate.notesHistory);
    if (initialNote) {
      prevNotes.push({
        id: `fnh-${crypto.randomUUID()}`,
        note: initialNote,
        createdAt: noteCreatedAt,
        createdBy: user.name,
        createdByUserId: user.id,
        action: 'note_updated',
        scheduledDate,
        status: existingDuplicate.status,
      });
    }
    const updatedExisting = {
      ...existingDuplicate,
      followUpType:
        matchedApt && isStageFollowUpStatus(matchedApt.status)
          ? normalizeFollowUpTypeValue(undefined, matchedApt.status)
          : followUpType,
      scheduledDate,
      scheduledTime: scheduledTime || existingDuplicate.scheduledTime || '',
      latestNote: initialNote || existingDuplicate.latestNote || '',
      notesHistory: prevNotes,
      assignedStaffId,
      assignedStaffName,
      status: existingDuplicate.status === 'Follow-up Done' ? 'Pending' : existingDuplicate.status,
      ...(existingDuplicate.status === 'Follow-up Done'
        ? { completedAt: '', completedDate: '', completedTime: '', completedBy: '', completedByUserId: '', completedNotes: '' }
        : {}),
      updatedAt: now,
      updatedBy: user.name,
    };
    const idx = list.findIndex((f) => f.id === existingDuplicate.id);
    if (idx !== -1) list[idx] = updatedExisting;
    const syncRes = await syncFollowUpRecordToSupabase(updatedExisting, req.headers);
    if (syncRes.error) {
      return res.status(500).json({ error: `Could not update follow-up: ${String(syncRes.error.message || syncRes.error)}` });
    }
    if (matchedApt) {
      const aptIdx = (db.appointments as any[]).findIndex((a) => a.id === matchedApt.id);
      if (aptIdx !== -1) {
        const updatedApt = {
          ...(db.appointments as any[])[aptIdx],
          followUpType: updatedExisting.followUpType,
          followUpDate: scheduledDate,
          nextFollowUpDate: scheduledDate,
          ...(scheduledTime ? { followUpTime: scheduledTime, nextFollowUpTime: scheduledTime } : {}),
          ...(initialNote ? { followUpNotes: initialNote, followUpRemarks: initialNote } : {}),
          followUpStatus: 'pending' as const,
          followUpCompletedAt: '',
          followUpCompletedBy: '',
        };
        (db.appointments as any[])[aptIdx] = updatedApt;
        await syncAppointmentToSupabase(updatedApt, req.headers);
      }
    }
    saveDb();
    return res.json(updatedExisting);
  }

  let initialNoteCreatedAt = now;
  if (initialNote) {
    await loadMergedPatientNotes(req.headers);
    const savedNoteRes = await createAndSyncPatientNoteRecord({
      user,
      noteText: initialNote,
      patientId: resolvedPatientId,
      caseNumber: matchedPat?.caseNumber || '',
      patientRecordId: resolvedPatientRecordId,
      appointmentId: rawAppointmentId,
      patientName: resolvedPatientName,
      patientMobile: resolvedPatientMobile,
      hospitalId: resolvedHospitalId,
      reqHeaders: req.headers,
    });
    if (savedNoteRes.error) {
      return res.status(500).json({
        error: `Could not save note in database: ${String(savedNoteRes.error.message || savedNoteRes.error)}`,
      });
    }
    if (savedNoteRes.note?.createdAt) {
      initialNoteCreatedAt = savedNoteRes.note.createdAt;
    }
  }

  const effectiveCreateFollowUpType =
    matchedApt && isStageFollowUpStatus(matchedApt.status)
      ? normalizeFollowUpTypeValue(undefined, matchedApt.status)
      : followUpType;

  const notesHistory = initialNote
    ? [
        {
          id: `fnh-${crypto.randomUUID()}`,
          note: initialNote,
          createdAt: initialNoteCreatedAt,
          createdBy: user.name,
          createdByUserId: user.id,
          action: 'created' as const,
          scheduledDate,
          status: 'Pending' as const,
        },
      ]
    : [];

  const createdRecord = {
    id: crypto.randomUUID(),
    patientId: resolvedPatientId,
    patientRecordId: resolvedPatientRecordId,
    patientName: resolvedPatientName,
    patientMobile: resolvedPatientMobile,
    hospitalId: resolvedHospitalId,
    ...(rawAppointmentId ? { appointmentId: rawAppointmentId } : {}),
    followUpType: effectiveCreateFollowUpType,
    scheduledDate,
    scheduledTime,
    status: 'Pending' as const,
    latestNote: initialNote,
    notesHistory,
    assignedStaffId,
    assignedStaffName,
    completedAt: '',
    completedDate: '',
    completedTime: '',
    completedBy: '',
    completedByUserId: '',
    completedNotes: '',
    createdAt: now,
    createdBy: user.name,
    createdByUserId: user.id,
    updatedAt: now,
    updatedBy: user.name,
  };

  const syncRes = await syncFollowUpRecordToSupabase(createdRecord, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not save follow-up in database: ${String(syncRes.error.message || syncRes.error)}` });
  }

  list.unshift(createdRecord);

  // Sync linked appointment follow-up fields if linked to an appointment
  if (matchedApt) {
    const aptIdx = (db.appointments as any[]).findIndex((a) => a.id === matchedApt.id);
    if (aptIdx !== -1) {
      const updatedApt = {
        ...(db.appointments as any[])[aptIdx],
        followUpType: effectiveCreateFollowUpType,
        followUpDate: scheduledDate,
        nextFollowUpDate: scheduledDate,
        ...(scheduledTime ? { followUpTime: scheduledTime, nextFollowUpTime: scheduledTime } : {}),
        ...(initialNote ? { followUpNotes: initialNote, followUpRemarks: initialNote } : {}),
        followUpStatus: 'pending' as const,
        followUpCompletedAt: '',
        followUpCompletedBy: '',
      };
      (db.appointments as any[])[aptIdx] = updatedApt;
      await syncAppointmentToSupabase(updatedApt, req.headers);
    }
  }

  saveDb();
  res.status(201).json(createdRecord);
});

app.put('/api/follow-ups/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { id } = req.params;
  await Promise.all([
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
    loadMergedUsers(req.headers),
  ]);
  await loadMergedFollowUps(req.headers);

  const list = (db as any).followUps as any[];
  const idx = list.findIndex((f) => f.id === id || (f.appointmentId && String(f.appointmentId) === id));
  if (idx === -1) {
    return res.status(404).json({ error: 'Follow-up record not found.' });
  }

  const current = list[idx];
  if (!canUserAccessFollowUpRecord(user, current)) {
    return res.status(403).json({ error: 'Access denied for updating this follow-up.' });
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const todayDate = getLocalIsoDate(now);
  const currentTimeStr = formatLocalTimeHHMM(now);

  const requestedStatus =
    req.body?.status !== undefined
      ? normalizeFollowUpWorkflowStatus(req.body.status)
      : normalizeFollowUpWorkflowStatus(current.status);
  const nextType =
    req.body?.followUpType !== undefined
      ? normalizeFollowUpTypeValue(req.body.followUpType)
      : normalizeFollowUpTypeValue(current.followUpType);

  const hasNoteInput =
    req.body?.note !== undefined ||
    req.body?.newNote !== undefined ||
    req.body?.latestNote !== undefined ||
    req.body?.notes !== undefined;
  const incomingNote = hasNoteInput
    ? String(
        req.body?.note ?? req.body?.newNote ?? req.body?.latestNote ?? req.body?.notes ?? ''
      ).trim()
    : '';

  let nextScheduledDate = String(current.scheduledDate || '').slice(0, 10);
  if (req.body?.scheduledDate !== undefined || req.body?.followUpDate !== undefined) {
    const candidate = String(req.body?.scheduledDate ?? req.body?.followUpDate ?? '').trim().slice(0, 10);
    if (!isValidIsoDateString(candidate)) {
      return res.status(400).json({ error: 'Please provide a valid Follow-up Date (YYYY-MM-DD).' });
    }
    nextScheduledDate = candidate;
  }

  const nextScheduledTime =
    req.body?.scheduledTime !== undefined || req.body?.followUpTime !== undefined
      ? String(req.body?.scheduledTime ?? req.body?.followUpTime ?? '').trim()
      : String(current.scheduledTime || '');

  if (requestedStatus === 'Rescheduled') {
    if (!isValidIsoDateString(nextScheduledDate)) {
      return res.status(400).json({ error: 'New Follow-up Date is required when rescheduling.' });
    }
    if (!incomingNote) {
      return res.status(400).json({ error: 'Please add an updated note when rescheduling.' });
    }
  }

  if (req.body?.action === 'note' && !incomingNote) {
    return res.status(400).json({ error: 'Please enter a note to save.' });
  }

  const reqStaffId =
    req.body?.assignedStaffId !== undefined ? String(req.body.assignedStaffId || '').trim() : undefined;
  let assignedStaffId = current.assignedStaffId || '';
  let assignedStaffName = current.assignedStaffName || '';
  if (reqStaffId !== undefined) {
    const matchedUser = reqStaffId
      ? (db.users as StoredUser[]).find((u) => u.id === reqStaffId)
      : null;
    assignedStaffId = matchedUser?.id || reqStaffId;
    assignedStaffName =
      matchedUser?.name ||
      String(req.body?.assignedStaffName ?? current.assignedStaffName ?? '').trim() ||
      user.name;
  } else if (req.body?.assignedStaffName !== undefined) {
    assignedStaffName = String(req.body.assignedStaffName || '').trim();
  }

  // Always preserve previous notes as history instead of overwriting, and save every explicit note as a separate record in hms_patient_notes
  let savedPatientNote: any = null;
  if (incomingNote) {
    await loadMergedPatientNotes(req.headers);
    const linkedPatForNote = (db.patients as any[]).find(
      (p) =>
        (current.patientRecordId && p.id === current.patientRecordId) ||
        (current.patientId && (p.patientId === current.patientId || p.caseNumber === current.patientId))
    );
    const noteSaveRes = await createAndSyncPatientNoteRecord({
      user,
      noteText: incomingNote,
      patientId: String(linkedPatForNote?.patientId || current.patientId || ''),
      caseNumber: String(linkedPatForNote?.caseNumber || ''),
      patientRecordId: String(linkedPatForNote?.id || current.patientRecordId || ''),
      appointmentId: String(current.appointmentId || ''),
      patientName: String(linkedPatForNote?.name || current.patientName || 'Patient'),
      patientMobile: String(linkedPatForNote?.mobile || current.patientMobile || ''),
      hospitalId: String(current.hospitalId || linkedPatForNote?.hospitalId || ''),
      reqHeaders: req.headers,
    });
    if (noteSaveRes.error) {
      return res.status(500).json({
        error: `Could not save note in database: ${String(noteSaveRes.error.message || noteSaveRes.error)}`,
      });
    }
    savedPatientNote = noteSaveRes.note;
  }

  const entryTimestamp = savedPatientNote?.createdAt || nowIso;
  const nextNotesHistory = normalizeNotesHistoryArray(current.notesHistory);
  const statusChanged = requestedStatus !== current.status;
  const typeChanged = req.body?.followUpType !== undefined && nextType !== current.followUpType;
  const actionKind: 'note_updated' | 'rescheduled' | 'completed' =
    requestedStatus === 'Follow-up Done' && statusChanged
      ? 'completed'
      : requestedStatus === 'Rescheduled' && (statusChanged || nextScheduledDate !== current.scheduledDate)
        ? 'rescheduled'
        : 'note_updated';

  if (incomingNote || statusChanged) {
    const historyNoteText =
      incomingNote ||
      (requestedStatus === 'Follow-up Done'
        ? current.latestNote || 'Follow-up marked as Follow-up Done.'
        : `Status updated to ${requestedStatus}`);
    nextNotesHistory.push({
      id: savedPatientNote?.id ? `fnh-${savedPatientNote.id}` : `fnh-${crypto.randomUUID()}`,
      note: historyNoteText,
      createdAt: entryTimestamp,
      createdBy: user.name,
      createdByUserId: user.id,
      action: actionKind,
      scheduledDate: nextScheduledDate,
      status: requestedStatus,
    });
  }

  const nextLatestNote = incomingNote || String(current.latestNote || '');
  const completionFields =
    requestedStatus === 'Follow-up Done'
      ? {
          completedAt: current.status === 'Follow-up Done' && current.completedAt ? current.completedAt : entryTimestamp,
          completedDate: current.status === 'Follow-up Done' && current.completedDate ? current.completedDate : todayDate,
          completedTime: current.status === 'Follow-up Done' && current.completedTime ? current.completedTime : currentTimeStr,
          completedBy: current.status === 'Follow-up Done' && current.completedBy ? current.completedBy : user.name,
          completedByUserId: current.status === 'Follow-up Done' && current.completedByUserId ? current.completedByUserId : user.id,
          completedNotes: incomingNote || current.completedNotes || nextLatestNote,
        }
      : {
          completedAt: '',
          completedDate: '',
          completedTime: '',
          completedBy: '',
          completedByUserId: '',
          completedNotes: '',
        };

  const updatedRecord = {
    ...current,
    followUpType: nextType,
    scheduledDate: nextScheduledDate,
    scheduledTime: nextScheduledTime,
    status: requestedStatus,
    latestNote: nextLatestNote,
    notesHistory: nextNotesHistory,
    assignedStaffId,
    assignedStaffName,
    ...completionFields,
    updatedAt: entryTimestamp,
    updatedBy: user.name,
  };

  const syncRes = await syncFollowUpRecordToSupabase(updatedRecord, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not update follow-up in database: ${String(syncRes.error.message || syncRes.error)}` });
  }

  list[idx] = updatedRecord;

  // Keep linked appointment synchronized cleanly (including syncing treatment stage when follow-up type is moved)
  if (updatedRecord.appointmentId) {
    const aptIdx = (db.appointments as any[]).findIndex((a) => a.id === updatedRecord.appointmentId);
    if (aptIdx !== -1) {
      const aptCurrent = (db.appointments as any[])[aptIdx];
      const prevAptFollowHistory = Array.isArray(aptCurrent.followUpHistory)
        ? [...aptCurrent.followUpHistory]
        : [];
      const prevAptStatusHistory = Array.isArray(aptCurrent.statusHistory)
        ? [...aptCurrent.statusHistory]
        : [];

      const mappedStageFromType =
        typeChanged && isStageFollowUpStatus(aptCurrent.status) && !isClosedOrNonFollowUpStage(aptCurrent.status)
          ? nextType === 'Package Follow-up'
            ? 'Package Proposal'
            : nextType === 'Surgery Recommended Follow-up'
              ? 'Surgery Recommended'
              : 'Follow Up'
          : aptCurrent.status;

      let updatedApt: any;
      if (requestedStatus === 'Follow-up Done') {
        const closedHist = closeOpenFollowUpHistoryEntries(prevAptFollowHistory, entryTimestamp, user.name);
        if (incomingNote || closedHist.length === 0) {
          closedHist.push({
            id: `sfu-${crypto.randomUUID()}`,
            appointmentId: aptCurrent.id,
            followUpDate: todayDate,
            followUpTime: currentTimeStr,
            remarks: incomingNote || nextLatestNote || 'Follow-up Done',
            conversationNotes: aptCurrent.followUpConversationNotes || '',
            nextFollowUpDate: '',
            nextFollowUpTime: '',
            status: 'completed',
            completedAt: entryTimestamp,
            completedBy: user.name,
            createdAt: entryTimestamp,
            createdBy: user.name,
            createdByUserId: user.id,
          });
        }
        prevAptStatusHistory.push({
          previousStatus: aptCurrent.status || 'Follow Up',
          status: mappedStageFromType,
          confirmationStatus: aptCurrent.confirmationStatus || 'Pending Confirmation',
          actionType: 'followup_complete',
          timestamp: entryTimestamp,
          updatedBy: user.name,
          updatedByRole: user.role,
          updatedByUserId: user.id,
          remarks: `Follow-up Done (${nextType})${incomingNote ? `: ${incomingNote}` : ''}`,
        });
        updatedApt = {
          ...aptCurrent,
          status: mappedStageFromType,
          followUpType: nextType,
          lastFollowUpDate: todayDate,
          lastFollowUpTime: currentTimeStr,
          followUpNotes: nextLatestNote,
          followUpRemarks: nextLatestNote,
          nextFollowUpDate: '',
          nextFollowUpTime: '',
          followUpDate: '',
          followUpTime: '',
          followUpStatus: 'completed' as const,
          followUpCompletedAt: entryTimestamp,
          followUpCompletedBy: user.name,
          followUpHistory: closedHist,
          statusHistory: prevAptStatusHistory,
        };
      } else {
        const closedHist = statusChanged
          ? closeOpenFollowUpHistoryEntries(prevAptFollowHistory, entryTimestamp, user.name)
          : prevAptFollowHistory;
        if (incomingNote || statusChanged) {
          closedHist.push({
            id: `sfu-${crypto.randomUUID()}`,
            appointmentId: aptCurrent.id,
            followUpDate: todayDate,
            followUpTime: nextScheduledTime || currentTimeStr,
            remarks: incomingNote || nextLatestNote || `Follow-up ${requestedStatus}`,
            conversationNotes: aptCurrent.followUpConversationNotes || '',
            nextFollowUpDate: nextScheduledDate,
            nextFollowUpTime: nextScheduledTime,
            status: 'pending',
            createdAt: entryTimestamp,
            createdBy: user.name,
            createdByUserId: user.id,
          });
        }
        if (statusChanged || requestedStatus === 'Rescheduled' || mappedStageFromType !== aptCurrent.status) {
          prevAptStatusHistory.push({
            previousStatus: aptCurrent.status || 'Follow Up',
            status: mappedStageFromType,
            confirmationStatus: aptCurrent.confirmationStatus || 'Pending Confirmation',
            actionType: requestedStatus === 'Rescheduled' ? 'followup_reschedule' : 'followup_update',
            timestamp: entryTimestamp,
            updatedBy: user.name,
            updatedByRole: user.role,
            updatedByUserId: user.id,
            remarks: `Follow-up ${requestedStatus} (${nextType}) for ${nextScheduledDate}: ${nextLatestNote}`,
          });
        }
        updatedApt = {
          ...aptCurrent,
          status: mappedStageFromType,
          followUpType: nextType,
          ...(incomingNote
            ? {
                lastFollowUpDate: todayDate,
                lastFollowUpTime: currentTimeStr,
              }
            : {}),
          followUpNotes: nextLatestNote,
          followUpRemarks: nextLatestNote,
          followUpDate: nextScheduledDate,
          nextFollowUpDate: nextScheduledDate,
          followUpTime: nextScheduledTime,
          nextFollowUpTime: nextScheduledTime,
          followUpStatus: 'pending' as const,
          followUpCompletedAt: '',
          followUpCompletedBy: '',
          followUpHistory: closedHist,
          statusHistory: prevAptStatusHistory,
        };
      }

      (db.appointments as any[])[aptIdx] = updatedApt;
      await syncAppointmentToSupabase(updatedApt, req.headers);
    }
  }

  saveDb();
  res.json({ ...updatedRecord, savedNote: savedPatientNote || undefined });
});

function collectUnifiedPatientNotes(
  allNotes: any[],
  expandedTarget: {
    patientId?: string;
    caseNumber?: string;
    patientRecordId?: string;
    patientMobile?: string;
    appointmentId?: string;
  },
  fallbackPatientName?: string
): any[] {
  const matchedNotes = allNotes.filter((n) => matchesServerPatientNoteTarget(n, expandedTarget));

  // Include any legacy follow-up notesHistory entries not yet stored in hms_patient_notes (deduplicated)
  const seenKeys = new Set(
    matchedNotes.map((n) => {
      const tsMin = n.createdAt ? String(n.createdAt).slice(0, 16) : '';
      return `${String(n.note || '').trim().toLowerCase()}::${tsMin}`;
    })
  );
  const seenIds = new Set(matchedNotes.map((n) => String(n.id || '')));

  const allFollowUps = Array.isArray((db as any).followUps) ? ((db as any).followUps as any[]) : [];
  const allUsers = Array.isArray(db.users) ? (db.users as StoredUser[]) : [];
  for (const fu of allFollowUps) {
    if (!fu) continue;
    if (
      !matchesServerPatientNoteTarget(
        {
          patientId: fu.patientId,
          patientRecordId: fu.patientRecordId,
          patientMobile: fu.patientMobile,
          appointmentId: fu.appointmentId,
        },
        expandedTarget
      )
    ) {
      continue;
    }
    const hist = normalizeNotesHistoryArray(fu.notesHistory);
    for (const item of hist) {
      const cleanNote = String(item.note || '').trim();
      if (!cleanNote) continue;
      const rawRefId = String(item.id || '').replace(/^fnh-/, '');
      if (rawRefId && seenIds.has(rawRefId)) continue;
      const tsMin = item.createdAt ? String(item.createdAt).slice(0, 16) : '';
      const dedupeKey = `${cleanNote.toLowerCase()}::${tsMin}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      const authorUser = item.createdByUserId
        ? allUsers.find((u) => u.id === item.createdByUserId)
        : allUsers.find((u) => u.name.toLowerCase() === String(item.createdBy || '').toLowerCase());
      matchedNotes.push({
        id: String(item.id || `legacy-${fu.id}-${tsMin}`),
        patientId: expandedTarget.patientId || String(fu.patientId || ''),
        caseNumber: expandedTarget.caseNumber || '',
        patientRecordId: expandedTarget.patientRecordId || String(fu.patientRecordId || ''),
        appointmentId: String(fu.appointmentId || ''),
        patientName: String(fu.patientName || fallbackPatientName || 'Patient'),
        patientMobile: String(fu.patientMobile || expandedTarget.patientMobile || ''),
        hospitalId: String(fu.hospitalId || ''),
        note: cleanNote,
        noteType: 'Follow-Up Note',
        createdAt: String(item.createdAt || fu.updatedAt || fu.createdAt || ''),
        createdByUserId: String(item.createdByUserId || ''),
        createdByName: String(item.createdBy || 'Staff'),
        createdByRole: String(authorUser?.role || ''),
      });
    }
  }

  return sortServerPatientNotesNewestFirst(matchedNotes);
}

// Centralized Patient Notes API (shared across all dashboards, append-only history)
app.get('/api/patient-notes', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const patientId = String(req.query.patientId || '').trim();
  const caseNumber = String(req.query.caseNumber || '').trim();
  const patientRecordId = String(req.query.patientRecordId || '').trim();
  const patientMobile = String(req.query.patientMobile || '').trim();
  const appointmentId = String(req.query.appointmentId || '').trim();

  if (!patientId && !caseNumber && !patientRecordId && !patientMobile && !appointmentId) {
    return res.status(400).json({ error: 'Patient identifier is required.' });
  }

  await Promise.all([
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
    loadMergedFollowUps(req.headers),
  ]);
  const allNotes = await loadMergedPatientNotes(req.headers);

  const target = { patientId, caseNumber, patientRecordId, patientMobile, appointmentId };
  const access = canUserAccessPatientNoteTarget(user, target);
  const canReadGlobally = user.role === 'sales' && access.exists;
  if (!access.allowed && !canReadGlobally) {
    return res.status(access.exists ? 403 : 404).json({
      error: access.exists ? 'Access denied to view notes for this patient.' : 'Patient record not found.',
    });
  }

  const expandedTarget = {
    patientId: patientId || access.matchedPat?.patientId || access.matchedApts[0]?.patientId || '',
    caseNumber: caseNumber || access.matchedPat?.caseNumber || '',
    patientRecordId: patientRecordId || access.matchedPat?.id || '',
    patientMobile: patientMobile || access.matchedPat?.mobile || access.matchedApts[0]?.patientMobile || '',
    appointmentId: appointmentId || access.matchedApts[0]?.id || '',
  };

  const notes = collectUnifiedPatientNotes(allNotes, expandedTarget, access.matchedPat?.name);
  res.json({ notes });
});

app.post('/api/patient-notes', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const noteText = String(req.body?.note || '').trim();
  if (!noteText) {
    return res.status(400).json({ error: 'New Note is required.' });
  }
  if (noteText.length > 5000) {
    return res.status(400).json({ error: 'Note must be 5000 characters or fewer.' });
  }

  const rawPatientId = String(req.body?.patientId || '').trim();
  const rawCaseNumber = String(req.body?.caseNumber || '').trim();
  const rawPatientRecordId = String(req.body?.patientRecordId || '').trim();
  const rawPatientMobile = String(req.body?.patientMobile || '').trim();
  const rawAppointmentId = String(req.body?.appointmentId || '').trim();
  const rawPatientName = String(req.body?.patientName || '').trim();
  const rawHospitalId = String(req.body?.hospitalId || '').trim();
  const rawNoteType = String(req.body?.noteType || '').trim();

  if (!rawPatientId && !rawCaseNumber && !rawPatientRecordId && !rawPatientMobile && !rawAppointmentId) {
    return res.status(400).json({ error: 'Patient identifier is required.' });
  }

  await Promise.all([
    loadMergedPatients(req.headers),
    loadMergedAppointments(req.headers),
    loadMergedFollowUps(req.headers),
  ]);
  await loadMergedPatientNotes(req.headers);

  const target = {
    patientId: rawPatientId,
    caseNumber: rawCaseNumber,
    patientRecordId: rawPatientRecordId,
    patientMobile: rawPatientMobile,
    appointmentId: rawAppointmentId,
  };
  const access = canUserAccessPatientNoteTarget(user, target);
  const canAddGlobally = user.role === 'sales' && access.exists;
  if (!access.allowed && !canAddGlobally) {
    return res.status(access.exists ? 403 : 404).json({
      error: access.exists ? 'Access denied to add notes for this patient.' : 'Patient record not found.',
    });
  }

  const matchedPat = access.matchedPat;
  const matchedApt =
    (rawAppointmentId && access.matchedApts.find((a) => String(a.id) === rawAppointmentId)) ||
    access.matchedApts[0] ||
    null;
  const resolvedHospitalId = String(
    rawHospitalId || matchedApt?.hospitalId || matchedPat?.hospitalId || user.hospitalId || ''
  ).trim();

  if (
    isHospitalScopedRole(user.role) &&
    user.hospitalId &&
    resolvedHospitalId &&
    resolvedHospitalId !== user.hospitalId &&
    !access.matchedApts.some((a) => a.hospitalId === user.hospitalId) &&
    matchedPat?.hospitalId !== user.hospitalId
  ) {
    return res.status(403).json({ error: 'Cannot add notes for a patient from another hospital.' });
  }

  const resolvedCaseNumber = String(rawCaseNumber || matchedPat?.caseNumber || '').trim();
  const resolvedPatientId = String(
    rawPatientId || resolvedCaseNumber || matchedPat?.patientId || matchedApt?.patientId || matchedPat?.id || ''
  ).trim();
  const resolvedRecordId = String(rawPatientRecordId || matchedPat?.id || '').trim();
  const resolvedAppointmentId = String(rawAppointmentId || matchedApt?.id || '').trim();
  const resolvedPatientName = String(
    matchedPat?.name || matchedApt?.patientName || rawPatientName || 'Patient'
  ).trim();
  const resolvedPatientMobile = String(
    matchedPat?.mobile || matchedApt?.patientMobile || rawPatientMobile || ''
  ).trim();

  const saveRes = await createAndSyncPatientNoteRecord({
    user,
    noteText,
    noteType: rawNoteType || undefined,
    patientId: resolvedPatientId,
    caseNumber: resolvedCaseNumber,
    patientRecordId: resolvedRecordId,
    appointmentId: resolvedAppointmentId,
    patientName: resolvedPatientName,
    patientMobile: resolvedPatientMobile,
    hospitalId: resolvedHospitalId,
    reqHeaders: req.headers,
  });
  if (saveRes.error) {
    return res.status(500).json({
      error: `Could not save patient note in database: ${String(saveRes.error.message || saveRes.error)}`,
    });
  }

  const createdNote = saveRes.note;

  // Also reflect the latest note on matching active follow-up records without overwriting any history
  if (!saveRes.deduplicated && createdNote) {
    const followUpsList = Array.isArray((db as any).followUps) ? ((db as any).followUps as any[]) : [];
    const matchingFu = followUpsList.find(
      (f) =>
        f &&
        f.status !== 'Follow-up Done' &&
        ((resolvedAppointmentId && String(f.appointmentId || '') === resolvedAppointmentId) ||
          matchesServerPatientNoteTarget(
            {
              patientId: f.patientId,
              patientRecordId: f.patientRecordId,
              patientMobile: f.patientMobile,
              appointmentId: f.appointmentId,
            },
            {
              patientId: resolvedPatientId,
              caseNumber: resolvedCaseNumber,
              patientRecordId: resolvedRecordId,
              patientMobile: resolvedPatientMobile,
              appointmentId: resolvedAppointmentId,
            }
          ))
    );
    if (matchingFu) {
      const prevHist = normalizeNotesHistoryArray(matchingFu.notesHistory);
      prevHist.push({
        id: `fnh-${createdNote.id}`,
        note: noteText,
        createdAt: createdNote.createdAt,
        createdBy: user.name,
        createdByUserId: user.id,
        action: 'note_updated',
        scheduledDate: matchingFu.scheduledDate,
        status: matchingFu.status,
      });
      matchingFu.latestNote = noteText;
      matchingFu.notesHistory = prevHist;
      matchingFu.updatedAt = createdNote.createdAt;
      matchingFu.updatedBy = user.name;
      await syncFollowUpRecordToSupabase(matchingFu, req.headers);
    }
  }

  if (!saveRes.deduplicated && createdNote && resolvedAppointmentId) {
    const matchedAptRecord = (db.appointments || []).find(
      (a: any) => String(a?.id || '') === resolvedAppointmentId
    );
    if (matchedAptRecord) {
      (matchedAptRecord as any).latestNoteAt = createdNote.createdAt;
      (matchedAptRecord as any).updatedAt = createdNote.createdAt;
      await syncAppointmentToSupabase(matchedAptRecord, req.headers);
    }
  }

  saveDb();

  const expandedTarget = {
    patientId: resolvedPatientId,
    caseNumber: resolvedCaseNumber,
    patientRecordId: resolvedRecordId,
    patientMobile: resolvedPatientMobile,
    appointmentId: resolvedAppointmentId,
  };
  const notesList = (db as any).patientNotes as any[];
  const notes = collectUnifiedPatientNotes(notesList, expandedTarget, resolvedPatientName);

  res.status(saveRes.deduplicated ? 200 : 201).json({ note: createdNote, notes });
});

// Unified Role-Scoped Pending Follow-Ups API (Front Desk, Hospital Admin, Sales, Master Admin)
app.get('/api/follow-ups/pending', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const now = new Date();
  const todayDate = getLocalIsoDate(now);
  const [mergedApts, mergedHospitals] = await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
  ]);
  const hospitalMap = new Map((mergedHospitals as any[]).map((h) => [h.id, h.name]));
  const visibleApts = (mergedApts as any[]).filter((a) => canUserAccessAppointment(user, a));

  const enrich = (apt: any) => ({
    ...apt,
    hospitalName: hospitalMap.get(apt.hospitalId) || 'Unknown Hospital',
    dueState: getFollowUpDueState(apt, now),
  });

  const dueAndOverdue = visibleApts
    .filter((apt) => {
      const st = getFollowUpDueState(apt, now);
      return st === 'overdue' || st === 'due';
    })
    .sort((a, b) => {
      const stA = getFollowUpDueState(a, now);
      const stB = getFollowUpDueState(b, now);
      if (stA !== stB) return stA === 'overdue' ? -1 : 1;
      return compareFollowUpsChronologically(a, b);
    })
    .map(enrich);

  const scheduled = visibleApts
    .filter((apt) => getFollowUpDueState(apt, now) === 'scheduled')
    .sort(compareFollowUpsChronologically)
    .map(enrich);

  const completed = visibleApts
    .filter(
      (apt) =>
        apt.followUpStatus === 'completed' &&
        Boolean(
          apt.followUpCompletedAt ||
            apt.lastFollowUpDate ||
            (Array.isArray(apt.followUpHistory) && apt.followUpHistory.length > 0)
        )
    )
    .sort((a, b) =>
      String(b.followUpCompletedAt || b.lastFollowUpDate || '').localeCompare(
        String(a.followUpCompletedAt || a.lastFollowUpDate || '')
      )
    )
    .map(enrich);

  res.json({
    nowIso: now.toISOString(),
    todayDate,
    counts: {
      overdue: dueAndOverdue.filter((a) => a.dueState === 'overdue').length,
      due: dueAndOverdue.filter((a) => a.dueState === 'due').length,
      actionablePending: dueAndOverdue.length,
      scheduled: scheduled.length,
      completed: completed.length,
    },
    dueAndOverdue,
    scheduled,
    completed,
  });
});

// Complete an active Follow-Up without duplicating entries or altering workflow stage
app.post('/api/follow-ups/:appointmentId/complete', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { appointmentId } = req.params;
  await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
  ]);
  const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === appointmentId);
  if (aptIndex === -1) {
    return res.status(404).json({ error: 'Appointment record not found.' });
  }
  const current = (db.appointments as any[])[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied for updating this follow-up.' });
  }

  const remarks = String(
    req.body?.remarks ?? current.followUpNotes ?? current.followUpRemarks ?? ''
  ).trim();
  const conversationNotes = String(
    req.body?.conversationNotes ?? current.followUpConversationNotes ?? ''
  ).trim();
  const todayDate = getLocalIsoDate();
  const now = new Date().toISOString();

  const prevHistory = Array.isArray(current.followUpHistory)
    ? closeOpenFollowUpHistoryEntries(current.followUpHistory, now, user.name)
    : [];

  let latestEntry = prevHistory[prevHistory.length - 1];
  if (!latestEntry) {
    latestEntry = {
      id: `sfu-${crypto.randomUUID()}`,
      appointmentId: current.id,
      followUpDate: current.nextFollowUpDate || current.followUpDate || todayDate,
      followUpTime: current.nextFollowUpTime || current.followUpTime || '10:00 AM',
      remarks: remarks || 'Follow-up completed',
      conversationNotes,
      nextFollowUpDate: '',
      nextFollowUpTime: '',
      status: 'completed',
      completedAt: now,
      completedBy: user.name,
      createdAt: now,
      createdBy: user.name,
      createdByUserId: user.id,
    };
    prevHistory.push(latestEntry);
  } else {
    latestEntry = {
      ...latestEntry,
      ...(remarks ? { remarks } : {}),
      ...(conversationNotes ? { conversationNotes } : {}),
      status: 'completed',
      completedAt: now,
      completedBy: user.name,
      updatedAt: now,
      updatedBy: user.name,
    };
    prevHistory[prevHistory.length - 1] = latestEntry;
  }

  const resolvedConfirmationStatus =
    String(req.body?.confirmationStatus || '').trim() || 'Confirmed';

  const prevStatusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  prevStatusHistory.push({
    status: current.status,
    confirmationStatus: resolvedConfirmationStatus,
    actionType: 'followup_complete',
    timestamp: now,
    updatedBy: user.name,
    remarks: `Follow-up confirmed & completed${remarks ? `: ${remarks}` : ''}`,
  });

  const preservedOriginalCreator =
    current.originalBookedBy ||
    resolveServerAppointmentBookedBy(current, db.appointments, db.hospitals);

  const updated = {
    ...current,
    bookedBy: current.bookedBy || preservedOriginalCreator,
    originalBookedBy: preservedOriginalCreator,
    originalBookedByUserId: current.originalBookedByUserId || current.bookedByUserId,
    confirmationStatus: resolvedConfirmationStatus,
    confirmationTimestamp: now,
    confirmedBy: user.name,
    lastFollowUpDate: todayDate,
    lastFollowUpTime: latestEntry.followUpTime || current.lastFollowUpTime || '',
    followUpRemarks: remarks || current.followUpRemarks || '',
    followUpNotes: remarks || current.followUpNotes || '',
    followUpConversationNotes: conversationNotes,
    nextFollowUpDate: '',
    nextFollowUpTime: '',
    followUpDate: '',
    followUpTime: '',
    followUpStatus: 'completed' as const,
    followUpCompletedAt: now,
    followUpCompletedBy: user.name,
    followUpHistory: prevHistory,
    statusHistory: prevStatusHistory,
  };

  const syncRes = await syncSalesFollowUpToSupabase(updated, latestEntry, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not complete follow-up in database: ${String(syncRes.error.message || syncRes.error)}` });
  }
  (db.appointments as any[])[aptIndex] = updated;
  await upsertAppointmentDerivedFollowUp(updated, user, 'completed', remarks || 'Follow-up Done', req.headers);
  saveDb();
  res.json(updated);
});

// Mark a Follow-Up as RNR (Ring No Response) — keeps follow-up pending so it stays visible
app.post('/api/follow-ups/:appointmentId/rnr', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { appointmentId } = req.params;
  await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
  ]);
  const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === appointmentId);
  if (aptIndex === -1) {
    return res.status(404).json({ error: 'Appointment record not found.' });
  }
  const current = (db.appointments as any[])[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied for updating this follow-up.' });
  }

  const todayDate = getLocalIsoDate();
  const now = new Date().toISOString();
  const noteInput = String(req.body?.notes ?? req.body?.remarks ?? '').trim();
  const preservedFollowUpDate =
    String(current.nextFollowUpDate || current.followUpDate || '').trim().slice(0, 10) ||
    String(current.appointmentDate || '').trim().slice(0, 10) ||
    todayDate;
  const preservedFollowUpTime = String(current.nextFollowUpTime || current.followUpTime || '').trim();
  const existingNotes = String(current.followUpNotes || current.followUpRemarks || '').trim();
  const nextFollowUpNotes = noteInput || existingNotes || 'RNR (Ring No Response) — Follow-up still pending';
  const attemptNote = noteInput || 'Marked RNR (Ring No Response) — kept pending for follow-up';

  const prevHistory = Array.isArray(current.followUpHistory) ? [...current.followUpHistory] : [];
  const rnrEntry = {
    id: `sfu-${crypto.randomUUID()}`,
    appointmentId: current.id,
    followUpDate: todayDate,
    followUpTime: preservedFollowUpTime || '10:00 AM',
    remarks: noteInput || existingNotes || 'RNR (Ring No Response)',
    conversationNotes: String(current.followUpConversationNotes || '').trim(),
    nextFollowUpDate: preservedFollowUpDate,
    nextFollowUpTime: preservedFollowUpTime,
    status: 'pending' as const,
    createdAt: now,
    createdBy: user.name,
    createdByUserId: user.id,
  };
  prevHistory.push(rnrEntry);

  const prevStatusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  prevStatusHistory.push({
    status: current.status,
    confirmationStatus: 'RNR',
    actionType: 'followup_rnr',
    timestamp: now,
    updatedBy: user.name,
    remarks: attemptNote,
  });

  const preservedOriginalCreator =
    current.originalBookedBy ||
    resolveServerAppointmentBookedBy(current, db.appointments, db.hospitals);

  const updated = {
    ...current,
    bookedBy: current.bookedBy || preservedOriginalCreator,
    originalBookedBy: preservedOriginalCreator,
    originalBookedByUserId: current.originalBookedByUserId || current.bookedByUserId,
    confirmationStatus: 'RNR' as const,
    confirmationTimestamp: now,
    confirmedBy: user.name,
    confirmationNotes: attemptNote,
    lastFollowUpDate: todayDate,
    lastFollowUpTime: preservedFollowUpTime || current.lastFollowUpTime || '',
    followUpDate: preservedFollowUpDate,
    nextFollowUpDate: preservedFollowUpDate,
    followUpTime: preservedFollowUpTime,
    nextFollowUpTime: preservedFollowUpTime,
    followUpRemarks: nextFollowUpNotes,
    followUpNotes: nextFollowUpNotes,
    followUpStatus: 'pending' as const,
    followUpCompletedAt: '',
    followUpCompletedBy: '',
    followUpHistory: prevHistory,
    statusHistory: prevStatusHistory,
  };

  const syncRes = await syncSalesFollowUpToSupabase(updated, rnrEntry, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not update RNR status in database: ${String(syncRes.error.message || syncRes.error)}` });
  }
  (db.appointments as any[])[aptIndex] = updated;
  await upsertAppointmentDerivedFollowUp(updated, user, 'note_updated', attemptNote, req.headers);
  saveDb();
  res.json(updated);
});

// Reschedule a Follow-Up cleanly: replaces previous pending item without duplicates
app.post('/api/follow-ups/:appointmentId/reschedule', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { appointmentId } = req.params;
  await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
  ]);
  const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === appointmentId);
  if (aptIndex === -1) {
    return res.status(404).json({ error: 'Appointment record not found.' });
  }
  const current = (db.appointments as any[])[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied for rescheduling this follow-up.' });
  }

  const nextDate = String(req.body?.followUpDate ?? req.body?.nextFollowUpDate ?? '')
    .trim()
    .slice(0, 10);
  const nextTime = String(req.body?.followUpTime ?? req.body?.nextFollowUpTime ?? '').trim();
  const notes = String(
    req.body?.notes ?? req.body?.followUpNotes ?? req.body?.remarks ?? ''
  ).trim();

  if (!isValidIsoDateString(nextDate)) {
    return res.status(400).json({ error: 'Follow-Up Date is required (YYYY-MM-DD).' });
  }
  if (!nextTime || !parseFollowUpTimeParts(nextTime)) {
    return res.status(400).json({ error: 'Follow-Up Time is required.' });
  }
  if (!notes) {
    return res.status(400).json({ error: 'Follow-Up Notes are required.' });
  }

  const todayDate = getLocalIsoDate();
  const now = new Date().toISOString();
  const prevHistory = Array.isArray(current.followUpHistory)
    ? closeOpenFollowUpHistoryEntries(current.followUpHistory, now, user.name)
    : [];

  const newEntry = {
    id: `sfu-${crypto.randomUUID()}`,
    appointmentId: current.id,
    followUpDate: todayDate,
    followUpTime: nextTime,
    remarks: notes,
    conversationNotes: String(req.body?.conversationNotes ?? current.followUpConversationNotes ?? '').trim(),
    nextFollowUpDate: nextDate,
    nextFollowUpTime: nextTime,
    status: 'pending' as const,
    createdAt: now,
    createdBy: user.name,
    createdByUserId: user.id,
  };
  prevHistory.push(newEntry);

  const nextConfirmationStatus =
    current.confirmationStatus === 'RNR'
      ? 'Pending Confirmation'
      : current.confirmationStatus || 'Pending Confirmation';

  const prevStatusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  prevStatusHistory.push({
    status: current.status,
    confirmationStatus: nextConfirmationStatus,
    actionType: 'followup_reschedule',
    timestamp: now,
    updatedBy: user.name,
    remarks: `Follow-up rescheduled to ${nextDate} at ${nextTime}: ${notes}`,
  });

  const preservedOriginalCreator =
    current.originalBookedBy ||
    resolveServerAppointmentBookedBy(current, db.appointments, db.hospitals);

  const updated = {
    ...current,
    bookedBy: current.bookedBy || preservedOriginalCreator,
    originalBookedBy: preservedOriginalCreator,
    originalBookedByUserId: current.originalBookedByUserId || current.bookedByUserId,
    confirmationStatus: nextConfirmationStatus,
    lastFollowUpDate: todayDate,
    lastFollowUpTime: nextTime,
    followUpRemarks: notes,
    followUpNotes: notes,
    remarks: current.status === 'Follow Up' ? notes : current.remarks,
    nextFollowUpDate: nextDate,
    nextFollowUpTime: nextTime,
    followUpDate: nextDate,
    followUpTime: nextTime,
    followUpStatus: 'pending' as const,
    followUpCompletedAt: '',
    followUpCompletedBy: '',
    followUpHistory: prevHistory,
    statusHistory: prevStatusHistory,
  };

  const syncRes = await syncSalesFollowUpToSupabase(updated, newEntry, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not reschedule follow-up in database: ${String(syncRes.error.message || syncRes.error)}` });
  }
  (db.appointments as any[])[aptIndex] = updated;
  await upsertAppointmentDerivedFollowUp(updated, user, 'rescheduled', notes, req.headers);
  saveDb();
  res.json(updated);
});

// Sales Pending Follow-Ups: list + summary scoped strictly to authenticated salesperson (or Admin)
app.get('/api/sales/follow-ups', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role !== 'sales' && user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied to Sales Pending Follow-Ups.' });
  }
  const now = new Date();
  const todayDate = getLocalIsoDate(now);
  const mergedApts = await loadMergedAppointments(req.headers);
  const visibleApts = (mergedApts as any[]).filter((a) => canUserAccessAppointment(user, a));
  const pendingList = getSalesPendingFollowUpAppointments(visibleApts, todayDate, now);
  const summary = computeSalesFollowUpSummary(visibleApts, todayDate, now);
  res.json({
    todayDate,
    summary,
    appointments: pendingList,
  });
});

// Add Follow-Up entry for a Sales-owned (or Admin) appointment
app.post('/api/sales/follow-ups/:appointmentId', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role !== 'sales' && user.role !== 'admin') {
    return res.status(403).json({ error: 'Only authorized Sales or Admin accounts can log follow-ups.' });
  }
  const { appointmentId } = req.params;
  await loadMergedAppointments(req.headers);
  const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === appointmentId);
  if (aptIndex === -1) {
    return res.status(404).json({ error: 'Appointment record not found.' });
  }
  const current = (db.appointments as any[])[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied: you can only manage follow-ups for your own leads.' });
  }

  const followUpDate = String(req.body?.followUpDate || '').trim().slice(0, 10);
  const followUpTime = String(req.body?.followUpTime || '').trim();
  const remarks = String(req.body?.remarks || '').trim();
  const conversationNotes = String(req.body?.conversationNotes || '').trim();
  const nextFollowUpDateRaw = String(req.body?.nextFollowUpDate || '').trim();
  const nextFollowUpDate = nextFollowUpDateRaw ? nextFollowUpDateRaw.slice(0, 10) : '';
  const nextFollowUpTime = String(req.body?.nextFollowUpTime || '').trim();

  if (!isValidIsoDateString(followUpDate)) {
    return res.status(400).json({ error: 'Follow-Up Date is required (YYYY-MM-DD).' });
  }
  if (!followUpTime) {
    return res.status(400).json({ error: 'Follow-Up Time is required.' });
  }
  if (!remarks) {
    return res.status(400).json({ error: 'Follow-Up Remarks are required.' });
  }
  if (nextFollowUpDate && !isValidIsoDateString(nextFollowUpDate)) {
    return res.status(400).json({ error: 'Next Follow-Up Date must be valid (YYYY-MM-DD).' });
  }

  const now = new Date().toISOString();
  const existingNextDate =
    current.followUpStatus !== 'completed'
      ? String(current.nextFollowUpDate || current.followUpDate || '').trim().slice(0, 10)
      : '';
  const effectiveNextDate = nextFollowUpDate || existingNextDate;
  const effectiveNextTime = nextFollowUpDate
    ? nextFollowUpTime
    : existingNextDate
      ? nextFollowUpTime || String(current.nextFollowUpTime || current.followUpTime || '').trim()
      : '';
  const entryStatus: 'pending' | 'completed' = effectiveNextDate ? 'pending' : 'completed';
  const entry = {
    id: `sfu-${crypto.randomUUID()}`,
    appointmentId: current.id,
    followUpDate,
    followUpTime,
    remarks,
    conversationNotes,
    nextFollowUpDate: effectiveNextDate,
    nextFollowUpTime: effectiveNextTime,
    status: entryStatus,
    ...(entryStatus === 'completed' ? { completedAt: now, completedBy: user.name } : {}),
    createdAt: now,
    createdBy: user.name,
    createdByUserId: user.id,
  };

  const prevHistory = Array.isArray(current.followUpHistory)
    ? closeOpenFollowUpHistoryEntries(current.followUpHistory, now, user.name)
    : [];
  prevHistory.push(entry);

  const prevStatusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  prevStatusHistory.push({
    status: current.status,
    confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
    actionType: 'sales_followup',
    timestamp: now,
    updatedBy: user.name,
    remarks: effectiveNextDate
      ? `Follow-up logged (${followUpDate} ${followUpTime}): ${remarks} — Next follow-up: ${effectiveNextDate}${effectiveNextTime ? ` ${effectiveNextTime}` : ''}`
      : `Follow-up logged & completed (${followUpDate} ${followUpTime}): ${remarks}`,
  });

  const updated = {
    ...current,
    ...(req.body?.followUpType
      ? { followUpType: normalizeFollowUpTypeValue(req.body.followUpType, current.status) }
      : {}),
    lastFollowUpDate: followUpDate,
    lastFollowUpTime: followUpTime,
    followUpRemarks: remarks,
    followUpNotes: remarks,
    followUpConversationNotes: conversationNotes,
    nextFollowUpDate: effectiveNextDate,
    nextFollowUpTime: effectiveNextTime,
    followUpDate: effectiveNextDate,
    followUpTime: effectiveNextTime,
    followUpStatus: entryStatus,
    followUpCompletedAt: entryStatus === 'completed' ? now : '',
    followUpCompletedBy: entryStatus === 'completed' ? user.name : '',
    followUpHistory: prevHistory,
    statusHistory: prevStatusHistory,
  };

  const syncRes = await syncSalesFollowUpToSupabase(updated, entry, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not save follow-up in database: ${String(syncRes.error.message || syncRes.error)}` });
  }
  (db.appointments as any[])[aptIndex] = updated;
  await upsertAppointmentDerivedFollowUp(
    updated,
    user,
    entryStatus === 'completed' ? 'completed' : 'created',
    [remarks, conversationNotes].filter(Boolean).join(' — '),
    req.headers
  );
  saveDb();
  res.json(updated);
});

// Add Follow-up Note for Sales stage-wise follow-up workflow (keeps patient in same stage as pending)
app.post('/api/sales/stage-followups/:appointmentId/note', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role !== 'sales' && user.role !== 'admin') {
    return res.status(403).json({ error: 'Only authorized Sales or Admin accounts can add follow-up notes.' });
  }
  const { appointmentId } = req.params;
  await loadMergedAppointments(req.headers);
  const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === appointmentId);
  if (aptIndex === -1) {
    return res.status(404).json({ error: 'Appointment record not found.' });
  }
  const current = (db.appointments as any[])[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied: you can only manage follow-ups for your own leads.' });
  }

  const note = String(req.body?.note ?? req.body?.remarks ?? '').trim();
  const hasNextDateField = req.body?.nextFollowUpDate !== undefined;
  const rawNextDate = hasNextDateField
    ? String(req.body?.nextFollowUpDate || '').trim().slice(0, 10)
    : '';

  if (!note) {
    return res.status(400).json({ error: 'New Follow-up Note is required.' });
  }
  if (rawNextDate && !isValidIsoDateString(rawNextDate)) {
    return res.status(400).json({ error: 'Next Follow-up Date must be valid (YYYY-MM-DD).' });
  }

  const todayDate = getLocalIsoDate();
  const currentTime = formatLocalTimeHHMM();
  const now = new Date().toISOString();
  const existingNextDate =
    current.followUpStatus !== 'completed'
      ? String(current.nextFollowUpDate || current.followUpDate || '').trim().slice(0, 10)
      : '';
  const effectiveNextDate = hasNextDateField ? rawNextDate : existingNextDate;
  const effectiveNextTime = effectiveNextDate
    ? String(current.nextFollowUpTime || current.followUpTime || '').trim()
    : '';

  const entry = {
    id: `sfu-${crypto.randomUUID()}`,
    appointmentId: current.id,
    followUpType: normalizeFollowUpTypeValue(current.followUpType, current.status),
    followUpDate: todayDate,
    followUpTime: currentTime,
    remarks: note,
    conversationNotes: '',
    nextFollowUpDate: effectiveNextDate,
    nextFollowUpTime: effectiveNextTime,
    status: 'pending' as const,
    createdAt: now,
    createdBy: user.name,
    createdByUserId: user.id,
  };

  const prevHistory = Array.isArray(current.followUpHistory)
    ? closeOpenFollowUpHistoryEntries(current.followUpHistory, now, user.name)
    : [];
  prevHistory.push(entry);

  const prevStatusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  prevStatusHistory.push({
    status: current.status,
    confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
    actionType: 'sales_followup',
    timestamp: now,
    updatedBy: user.name,
    remarks: effectiveNextDate
      ? `Follow-up note logged (${todayDate}): ${note} — Next follow-up: ${effectiveNextDate}`
      : `Follow-up note logged (${todayDate}): ${note}`,
  });

  const resolvedType = normalizeFollowUpTypeValue(current.followUpType, current.status);
  const updated = {
    ...current,
    followUpType: resolvedType,
    lastFollowUpDate: todayDate,
    lastFollowUpTime: currentTime,
    followUpRemarks: note,
    followUpNotes: note,
    nextFollowUpDate: effectiveNextDate,
    nextFollowUpTime: effectiveNextTime,
    followUpDate: effectiveNextDate,
    followUpTime: effectiveNextTime,
    followUpStatus: 'pending' as const,
    followUpCompletedAt: '',
    followUpCompletedBy: '',
    followUpHistory: prevHistory,
    statusHistory: prevStatusHistory,
  };

  const syncRes = await syncSalesFollowUpToSupabase(updated, entry, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not save follow-up note in database: ${String(syncRes.error.message || syncRes.error)}` });
  }
  (db.appointments as any[])[aptIndex] = updated;
  const matchedPat = (db.patients as any[]).find(
    (p) =>
      (updated.patientId && (p.patientId === updated.patientId || p.id === updated.patientId)) ||
      (updated.patientMobile &&
        normalizeServerPatientNoteMobile(p.mobile) &&
        normalizeServerPatientNoteMobile(p.mobile) ===
          normalizeServerPatientNoteMobile(updated.patientMobile))
  );
  await createAndSyncPatientNoteRecord({
    user,
    noteText: note,
    patientId: String(updated.patientId || matchedPat?.patientId || '').trim(),
    caseNumber: String(matchedPat?.caseNumber || '').trim(),
    patientRecordId: String(matchedPat?.id || '').trim(),
    appointmentId: String(updated.id || '').trim(),
    patientName: String(updated.patientName || matchedPat?.name || 'Patient').trim(),
    patientMobile: String(updated.patientMobile || matchedPat?.mobile || '').trim(),
    hospitalId: String(updated.hospitalId || matchedPat?.hospitalId || '').trim(),
    reqHeaders: req.headers,
  });
  await upsertAppointmentDerivedFollowUp(
    updated,
    user,
    'note_updated',
    note,
    req.headers
  );
  saveDb();
  res.json(updated);
});

// Update Package Follow-Up: Update status, next follow-up date, and note; syncs to appointment, follow-ups, Supabase, and patient notes
app.put('/api/sales/package-followup/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role !== 'sales' && user.role !== 'admin') {
    return res.status(403).json({ error: 'Only authorized Sales or Admin accounts can update package follow-ups.' });
  }

  const { id } = req.params;
  await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedPatients(req.headers),
    loadMergedFollowUps(req.headers),
    loadMergedPatientNotes(req.headers),
  ]);

  const rawStatus = String(req.body?.status || '').trim();
  const rawNextDate = String(req.body?.nextFollowUpDate || '').trim().slice(0, 10);
  const rawNote = String(req.body?.note || req.body?.remarks || '').trim();

  if (!rawStatus) {
    return res.status(400).json({ error: 'Update Status is required.' });
  }
  if (!rawNote) {
    return res.status(400).json({ error: 'Follow-up Note is required.' });
  }
  if (rawNextDate && !isValidIsoDateString(rawNextDate)) {
    return res.status(400).json({ error: 'Next Follow-up Date must be valid (YYYY-MM-DD).' });
  }

  const aptList = db.appointments as any[];
  const fuList = (db as any).followUps as any[];

  // Find linked appointment by ID or appointmentId
  let aptIndex = aptList.findIndex((a) => a.id === id);
  let fuIndex = fuList.findIndex((f) => f.id === id);

  if (aptIndex === -1 && fuIndex !== -1 && fuList[fuIndex]?.appointmentId) {
    aptIndex = aptList.findIndex((a) => a.id === fuList[fuIndex].appointmentId);
  }
  if (fuIndex === -1 && aptIndex !== -1) {
    fuIndex = fuList.findIndex((f) => String(f.appointmentId || '') === aptList[aptIndex].id);
  }

  if (aptIndex === -1 && fuIndex === -1) {
    return res.status(404).json({ error: 'Package follow-up record not found.' });
  }

  const currentApt = aptIndex !== -1 ? aptList[aptIndex] : null;
  const currentFu = fuIndex !== -1 ? fuList[fuIndex] : null;

  if (currentApt && !canUserAccessAppointment(user, currentApt)) {
    return res.status(403).json({ error: 'Access denied: you can only update follow-ups for your own leads.' });
  }
  if (!currentApt && currentFu && !canUserAccessFollowUpRecord(user, currentFu)) {
    return res.status(403).json({ error: 'Access denied: you can only update follow-ups for your own leads.' });
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const todayDate = getLocalIsoDate(now);
  const currentTime = formatLocalTimeHHMM(now);

  const isCompleted = rawStatus === 'Follow-up Done';
  const effectiveStatus = isCompleted ? (currentApt?.status || 'Package Proposal') : rawStatus;
  const effectiveNextDate = isCompleted ? '' : rawNextDate;

  // 1. Update appointment if linked
  let updatedApt: any = null;
  if (currentApt) {
    const prevFollowUpHistory = Array.isArray(currentApt.followUpHistory)
      ? closeOpenFollowUpHistoryEntries(currentApt.followUpHistory, nowIso, user.name)
      : [];

    const followUpEntry = {
      id: `sfu-${crypto.randomUUID()}`,
      appointmentId: currentApt.id,
      followUpType: normalizeFollowUpTypeValue(currentApt.followUpType, effectiveStatus),
      followUpDate: todayDate,
      followUpTime: currentTime,
      remarks: rawNote,
      conversationNotes: '',
      nextFollowUpDate: effectiveNextDate,
      nextFollowUpTime: '',
      status: isCompleted ? ('completed' as const) : ('pending' as const),
      completedAt: isCompleted ? nowIso : '',
      completedBy: isCompleted ? user.name : '',
      createdAt: nowIso,
      createdBy: user.name,
      createdByUserId: user.id,
    };
    prevFollowUpHistory.push(followUpEntry);

    const prevStatusHistory = Array.isArray(currentApt.statusHistory)
      ? [...currentApt.statusHistory]
      : [];
    prevStatusHistory.push({
      previousStatus: currentApt.status || 'Package Proposal',
      status: effectiveStatus,
      confirmationStatus: currentApt.confirmationStatus || 'Pending Confirmation',
      actionType: 'package_followup_update',
      timestamp: nowIso,
      updatedBy: user.name,
      updatedByRole: user.role,
      updatedByUserId: user.id,
      remarks: effectiveNextDate
        ? `Package Follow-up Update (${effectiveStatus}): ${rawNote} — Next: ${effectiveNextDate}`
        : `Package Follow-up Update (${effectiveStatus}): ${rawNote}`,
    });

    const isSurgeryCompleted = effectiveStatus === 'Surgery Completed';

    updatedApt = {
      ...currentApt,
      status: effectiveStatus,
      followUpType: normalizeFollowUpTypeValue(currentApt.followUpType, effectiveStatus),
      lastFollowUpDate: todayDate,
      lastFollowUpTime: currentTime,
      followUpRemarks: rawNote,
      followUpNotes: rawNote,
      ...(effectiveStatus === 'Package Proposal' ? { packageRemarks: rawNote, packageUpdatedAt: nowIso } : {}),
      nextFollowUpDate: effectiveNextDate,
      nextFollowUpTime: '',
      followUpDate: effectiveNextDate,
      followUpTime: '',
      followUpStatus: isCompleted || isSurgeryCompleted ? ('completed' as const) : ('pending' as const),
      followUpCompletedAt: isCompleted || isSurgeryCompleted ? nowIso : '',
      followUpCompletedBy: isCompleted || isSurgeryCompleted ? user.name : '',
      ...(isSurgeryCompleted
        ? {
            leadStatus: 'Closed',
            leadClosedAt: nowIso,
            leadClosedBy: user.name,
            surgeryCompletedDate: todayDate,
          }
        : {}),
      followUpHistory: prevFollowUpHistory,
      statusHistory: prevStatusHistory,
    };

    aptList[aptIndex] = updatedApt;
    await syncAppointmentToSupabase(updatedApt, req.headers);
  }

  // 2. Update or Upsert Follow-Up record
  let updatedFu: any = null;
  if (currentFu) {
    const prevNotes = normalizeNotesHistoryArray(currentFu.notesHistory);
    prevNotes.push({
      id: `fnh-${crypto.randomUUID()}`,
      note: rawNote,
      createdAt: nowIso,
      createdBy: user.name,
      createdByUserId: user.id,
      action: isCompleted ? 'completed' : effectiveNextDate ? 'rescheduled' : 'note_updated',
      scheduledDate: effectiveNextDate || currentFu.scheduledDate,
      status: isCompleted ? 'Follow-up Done' : (effectiveNextDate > todayDate ? 'Rescheduled' : 'Pending'),
    });

    updatedFu = {
      ...currentFu,
      followUpType: normalizeFollowUpTypeValue(currentFu.followUpType, effectiveStatus),
      scheduledDate: effectiveNextDate || (isCompleted ? currentFu.scheduledDate : todayDate),
      status: isCompleted ? 'Follow-up Done' : (effectiveNextDate > todayDate ? 'Rescheduled' : 'Pending'),
      latestNote: rawNote,
      notesHistory: prevNotes,
      ...(isCompleted
        ? {
            completedAt: nowIso,
            completedDate: todayDate,
            completedTime: currentTime,
            completedBy: user.name,
            completedByUserId: user.id,
            completedNotes: rawNote,
          }
        : {
            completedAt: '',
            completedDate: '',
            completedTime: '',
            completedBy: '',
            completedByUserId: '',
            completedNotes: '',
          }),
      updatedAt: nowIso,
      updatedBy: user.name,
    };
    fuList[fuIndex] = updatedFu;
    await syncFollowUpRecordToSupabase(updatedFu, req.headers);
  } else if (updatedApt) {
    updatedFu = await upsertAppointmentDerivedFollowUp(
      updatedApt,
      user,
      isCompleted ? 'completed' : effectiveNextDate ? 'rescheduled' : 'note_updated',
      rawNote,
      req.headers
    );
  }

  // 3. Save shared note in hms_patient_notes table
  const patTarget = (db.patients as any[]).find(
    (p) =>
      (updatedApt?.patientId && (p.patientId === updatedApt.patientId || p.id === updatedApt.patientId)) ||
      (currentFu?.patientId && (p.patientId === currentFu.patientId || p.id === currentFu.patientId)) ||
      (updatedApt?.patientMobile &&
        normalizeServerPatientNoteMobile(p.mobile) === normalizeServerPatientNoteMobile(updatedApt.patientMobile))
  );

  await createAndSyncPatientNoteRecord({
    user,
    noteText: rawNote,
    patientId: String(updatedApt?.patientId || currentFu?.patientId || patTarget?.patientId || '').trim(),
    caseNumber: String(patTarget?.caseNumber || '').trim(),
    patientRecordId: String(patTarget?.id || currentFu?.patientRecordId || '').trim(),
    appointmentId: String(updatedApt?.id || currentFu?.appointmentId || '').trim(),
    patientName: String(updatedApt?.patientName || currentFu?.patientName || patTarget?.name || 'Patient').trim(),
    patientMobile: String(updatedApt?.patientMobile || currentFu?.patientMobile || patTarget?.mobile || '').trim(),
    hospitalId: String(updatedApt?.hospitalId || currentFu?.hospitalId || patTarget?.hospitalId || '').trim(),
    reqHeaders: req.headers,
  });

  saveDb();
  res.json({
    success: true,
    appointment: updatedApt,
    followUp: updatedFu,
  });
});

// Edit Follow-Up entry for a Sales-owned (or Admin) appointment
app.put('/api/sales/follow-ups/:appointmentId', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role !== 'sales' && user.role !== 'admin') {
    return res.status(403).json({ error: 'Only authorized Sales or Admin accounts can edit follow-ups.' });
  }
  const { appointmentId } = req.params;
  await loadMergedAppointments(req.headers);
  const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === appointmentId);
  if (aptIndex === -1) {
    return res.status(404).json({ error: 'Appointment record not found.' });
  }
  const current = (db.appointments as any[])[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied: you can only edit follow-ups for your own leads.' });
  }

  const entryId = String(req.body?.entryId || '').trim();
  const followUpDate = String(req.body?.followUpDate || '').trim().slice(0, 10);
  const followUpTime = String(req.body?.followUpTime || '').trim();
  const remarks = String(req.body?.remarks || '').trim();
  const conversationNotes = String(req.body?.conversationNotes || '').trim();
  const nextFollowUpDateRaw = String(req.body?.nextFollowUpDate || '').trim();
  const nextFollowUpDate = nextFollowUpDateRaw ? nextFollowUpDateRaw.slice(0, 10) : '';
  const nextFollowUpTime = String(req.body?.nextFollowUpTime ?? current.nextFollowUpTime ?? '').trim();

  if (followUpDate && !isValidIsoDateString(followUpDate)) {
    return res.status(400).json({ error: 'Follow-Up Date must be valid (YYYY-MM-DD).' });
  }
  if (!remarks) {
    return res.status(400).json({ error: 'Follow-Up Remarks are required.' });
  }
  if (nextFollowUpDate && !isValidIsoDateString(nextFollowUpDate)) {
    return res.status(400).json({ error: 'Next Follow-Up Date must be valid (YYYY-MM-DD).' });
  }

  const now = new Date().toISOString();
  const markCompleted = req.body?.markCompleted === true;
  const existingNextDate =
    !markCompleted && current.followUpStatus !== 'completed'
      ? String(current.nextFollowUpDate || current.followUpDate || '').trim().slice(0, 10)
      : '';
  const effectiveNextDate = markCompleted ? '' : nextFollowUpDate || existingNextDate;
  const effectiveNextTime = markCompleted
    ? ''
    : nextFollowUpDate
      ? nextFollowUpTime
      : existingNextDate
        ? nextFollowUpTime || String(current.nextFollowUpTime || current.followUpTime || '').trim()
        : '';
  const entryStatus: 'pending' | 'completed' = effectiveNextDate ? 'pending' : 'completed';
  const prevHistory = Array.isArray(current.followUpHistory) ? [...current.followUpHistory] : [];

  const targetIdx = entryId ? prevHistory.findIndex((e: any) => e.id === entryId) : prevHistory.length - 1;
  let updatedEntry: any;

  if (targetIdx !== -1 && prevHistory[targetIdx]) {
    updatedEntry = {
      ...prevHistory[targetIdx],
      followUpDate: followUpDate || prevHistory[targetIdx].followUpDate || getLocalIsoDate(),
      followUpTime: followUpTime || prevHistory[targetIdx].followUpTime || '10:00 AM',
      remarks,
      conversationNotes,
      nextFollowUpDate: effectiveNextDate,
      nextFollowUpTime: effectiveNextTime,
      status: entryStatus,
      ...(entryStatus === 'completed'
        ? { completedAt: now, completedBy: user.name }
        : { completedAt: '', completedBy: '' }),
      updatedAt: now,
      updatedBy: user.name,
    };
    prevHistory[targetIdx] = updatedEntry;
  } else {
    updatedEntry = {
      id: `sfu-${crypto.randomUUID()}`,
      appointmentId: current.id,
      followUpDate: followUpDate || current.lastFollowUpDate || getLocalIsoDate(),
      followUpTime: followUpTime || current.lastFollowUpTime || '10:00 AM',
      remarks,
      conversationNotes,
      nextFollowUpDate: effectiveNextDate,
      nextFollowUpTime: effectiveNextTime,
      status: entryStatus,
      ...(entryStatus === 'completed' ? { completedAt: now, completedBy: user.name } : {}),
      createdAt: now,
      createdBy: user.name,
      createdByUserId: user.id,
      updatedAt: now,
      updatedBy: user.name,
    };
    prevHistory.push(updatedEntry);
  }

  const prevStatusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  prevStatusHistory.push({
    status: current.status,
    confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
    actionType: 'sales_followup_edit',
    timestamp: now,
    updatedBy: user.name,
    remarks: effectiveNextDate
      ? `Follow-up updated: ${remarks} — Next follow-up: ${effectiveNextDate}${effectiveNextTime ? ` ${effectiveNextTime}` : ''}`
      : `Follow-up updated & completed: ${remarks}`,
  });

  const updated = {
    ...current,
    ...(req.body?.followUpType
      ? { followUpType: normalizeFollowUpTypeValue(req.body.followUpType, current.status) }
      : {}),
    lastFollowUpDate: updatedEntry.followUpDate,
    lastFollowUpTime: updatedEntry.followUpTime,
    followUpRemarks: remarks,
    followUpNotes: remarks,
    followUpConversationNotes: conversationNotes,
    nextFollowUpDate: effectiveNextDate,
    nextFollowUpTime: effectiveNextTime,
    followUpDate: effectiveNextDate,
    followUpTime: effectiveNextTime,
    followUpStatus: entryStatus,
    followUpCompletedAt: entryStatus === 'completed' ? now : '',
    followUpCompletedBy: entryStatus === 'completed' ? user.name : '',
    followUpHistory: prevHistory,
    statusHistory: prevStatusHistory,
  };

  const syncRes = await syncSalesFollowUpToSupabase(updated, updatedEntry, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not update follow-up in database: ${String(syncRes.error.message || syncRes.error)}` });
  }
  (db.appointments as any[])[aptIndex] = updated;
  await upsertAppointmentDerivedFollowUp(
    updated,
    user,
    entryStatus === 'completed' ? 'completed' : 'note_updated',
    [remarks, conversationNotes].filter(Boolean).join(' — '),
    req.headers
  );
  saveDb();
  res.json(updated);
});

// Mark Follow-Up Completed (optionally scheduling a new Next Follow-Up Date which keeps it pending)
app.post('/api/sales/follow-ups/:appointmentId/complete', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role !== 'sales' && user.role !== 'admin') {
    return res.status(403).json({ error: 'Only authorized Sales or Admin accounts can complete follow-ups.' });
  }
  const { appointmentId } = req.params;
  await loadMergedAppointments(req.headers);
  const aptIndex = (db.appointments as any[]).findIndex((a) => a.id === appointmentId);
  if (aptIndex === -1) {
    return res.status(404).json({ error: 'Appointment record not found.' });
  }
  const current = (db.appointments as any[])[aptIndex];
  if (!canUserAccessAppointment(user, current)) {
    return res.status(403).json({ error: 'Access denied: you can only complete follow-ups for your own leads.' });
  }

  const nextFollowUpDateRaw = String(req.body?.nextFollowUpDate || '').trim();
  const nextFollowUpDate = nextFollowUpDateRaw ? nextFollowUpDateRaw.slice(0, 10) : '';
  const nextFollowUpTime = String(req.body?.nextFollowUpTime || '').trim();
  if (nextFollowUpDate && !isValidIsoDateString(nextFollowUpDate)) {
    return res.status(400).json({ error: 'Next Follow-Up Date must be valid (YYYY-MM-DD).' });
  }

  const remarks = String(req.body?.remarks || current.followUpRemarks || '').trim();
  const conversationNotes = String(
    req.body?.conversationNotes ?? current.followUpConversationNotes ?? ''
  ).trim();
  const todayDate = getLocalIsoDate();
  const now = new Date().toISOString();
  const prevHistory = Array.isArray(current.followUpHistory)
    ? closeOpenFollowUpHistoryEntries(current.followUpHistory, now, user.name)
    : [];

  let latestEntry: any;
  if (nextFollowUpDate) {
    latestEntry = {
      id: `sfu-${crypto.randomUUID()}`,
      appointmentId: current.id,
      followUpDate: todayDate,
      followUpTime: String(req.body?.followUpTime || nextFollowUpTime || current.lastFollowUpTime || '10:00 AM').trim(),
      remarks: remarks || 'Previous follow-up completed; new follow-up scheduled.',
      conversationNotes,
      nextFollowUpDate,
      nextFollowUpTime,
      status: 'pending',
      createdAt: now,
      createdBy: user.name,
      createdByUserId: user.id,
    };
    prevHistory.push(latestEntry);
  } else {
    latestEntry = {
      id: `sfu-${crypto.randomUUID()}`,
      appointmentId: current.id,
      followUpDate: current.lastFollowUpDate || current.nextFollowUpDate || current.followUpDate || todayDate,
      followUpTime: current.lastFollowUpTime || '10:00 AM',
      remarks: remarks || 'Follow-up completed',
      conversationNotes,
      nextFollowUpDate: '',
      nextFollowUpTime: '',
      status: 'completed',
      completedAt: now,
      completedBy: user.name,
      createdAt: now,
      createdBy: user.name,
      createdByUserId: user.id,
    };
    prevHistory.push(latestEntry);
  }

  const prevStatusHistory = Array.isArray(current.statusHistory) ? [...current.statusHistory] : [];
  prevStatusHistory.push({
    status: current.status,
    confirmationStatus: current.confirmationStatus || 'Pending Confirmation',
    actionType: 'sales_followup_complete',
    timestamp: now,
    updatedBy: user.name,
    remarks: nextFollowUpDate
      ? `Follow-up completed and rescheduled to ${nextFollowUpDate}${nextFollowUpTime ? ` ${nextFollowUpTime}` : ''}${remarks ? `: ${remarks}` : ''}`
      : `Follow-up marked completed${remarks ? `: ${remarks}` : ''}`,
  });

  const updated = {
    ...current,
    ...(req.body?.followUpType
      ? { followUpType: normalizeFollowUpTypeValue(req.body.followUpType, current.status) }
      : {}),
    lastFollowUpDate: todayDate,
    lastFollowUpTime: latestEntry.followUpTime,
    followUpRemarks: remarks || current.followUpRemarks || '',
    followUpNotes: remarks || current.followUpNotes || '',
    followUpConversationNotes: conversationNotes,
    nextFollowUpDate,
    nextFollowUpTime,
    followUpDate: nextFollowUpDate || '',
    followUpTime: nextFollowUpTime || '',
    followUpStatus: nextFollowUpDate ? ('pending' as const) : ('completed' as const),
    followUpCompletedAt: nextFollowUpDate ? '' : now,
    followUpCompletedBy: nextFollowUpDate ? '' : user.name,
    followUpHistory: prevHistory,
    statusHistory: prevStatusHistory,
  };

  const syncRes = await syncSalesFollowUpToSupabase(updated, latestEntry, req.headers);
  if (syncRes.error) {
    return res.status(500).json({ error: `Could not complete follow-up in database: ${String(syncRes.error.message || syncRes.error)}` });
  }
  (db.appointments as any[])[aptIndex] = updated;
  await upsertAppointmentDerivedFollowUp(
    updated,
    user,
    nextFollowUpDate ? 'rescheduled' : 'completed',
    remarks || (nextFollowUpDate ? 'Follow-up rescheduled' : 'Follow-up Done'),
    req.headers
  );
  saveDb();
  res.json(updated);
});

// Stats endpoint
app.get('/api/stats', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { hospitalId, today: todayQuery } = req.query;
  const reqHospId = hospitalId ? String(hospitalId).trim() : '';
  if (isHospitalScopedRole(user.role) && reqHospId && reqHospId !== String(user.hospitalId || '').trim()) {
    return res.status(403).json({ error: 'Cannot query stats for another hospital.' });
  }

  const [mergedApts, mergedHospitals] = await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedHospitals(req.headers),
  ]);

  let apts = (mergedApts as any[]).filter((a) => canUserAccessAppointment(user, a));
  if (reqHospId && !isHospitalScopedRole(user.role)) {
    apts = apts.filter(a => String(a.hospitalId || '').trim() === reqHospId);
  }

  const today =
    typeof todayQuery === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayQuery.trim())
      ? todayQuery.trim()
      : new Date().toISOString().split('T')[0];

  const getNormStatus = (a: any) => normalizeAppointmentStatus(a?.status);
  const todayApts = apts.filter(a => String(a.appointmentDate || '').trim().slice(0, 10) === today);
  const closedLeads = apts.filter(
    a => a.leadStatus === 'Closed' || getNormStatus(a) === 'Surgery Completed'
  ).length;

  const stats = {
    totalHospitals: isHospitalScopedRole(user.role) ? 1 : mergedHospitals.length,
    totalAppointments: apts.length,
    todaysAppointments: todayApts.length,
    scheduled: apts.filter(a => getNormStatus(a) === 'Scheduled').length,
    arrived: apts.filter(a => getNormStatus(a) === 'Arrived').length,
    notArrived: apts.filter(a => getNormStatus(a) === 'Not Arrived').length,
    noShow: apts.filter(a => getNormStatus(a) === 'No Show').length,
    pendingConfirmation: apts.filter(
      a =>
        getNormStatus(a) === 'Scheduled' &&
        (!a.confirmationStatus ||
          a.confirmationStatus === 'Pending Confirmation' ||
          a.confirmationStatus === 'Not Confirmed')
    ).length,
    medicationDone: apts.filter(a => getNormStatus(a) === 'Medication Done').length,
    surgeryRecommended: apts.filter(a => getNormStatus(a) === 'Surgery Recommended').length,
    packageProposal: apts.filter(a => getNormStatus(a) === 'Package Proposal').length,
    followUp: apts.filter(a => getNormStatus(a) === 'Follow Up').length,
    surgeryScheduled: apts.filter(a => getNormStatus(a) === 'Surgery Scheduled').length,
    followUpSurgery: apts.filter(a => getNormStatus(a) === 'Follow-Up Surgery').length,
    surgeryCancelled: apts.filter(a => getNormStatus(a) === 'Surgery Cancelled').length,
    surgeryLost: apts.filter(a => getNormStatus(a) === 'Surgery Lost').length,
    surgeryCompleted: apts.filter(a => getNormStatus(a) === 'Surgery Completed').length,
    revisit: apts.filter(a => getNormStatus(a) === 'Revisit').length,
    cancelled: apts.filter(a => getNormStatus(a) === 'Cancelled').length,
    closedLeads,
    openLeads: Math.max(0, apts.length - closedLeads),
  };

  res.json(stats);
});

// Reports export & interactive popup data (Supabase-first when configured, local store fallback)
app.get('/api/reports', requireAuth, requireRoles(['admin', 'hospital_admin']), async (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const { hospitalId, startDate, endDate } = req.query;
  const requestedHospitalId = typeof hospitalId === 'string' && hospitalId !== 'All' ? hospitalId.trim() : '';

  if (user.role === 'hospital_admin' && requestedHospitalId && requestedHospitalId !== user.hospitalId) {
    return res.status(403).json({ error: 'Cannot access reports belonging to another hospital.' });
  }

  const effectiveHospitalId = user.role === 'hospital_admin' ? String(user.hospitalId || '') : requestedHospitalId;
  const start = typeof startDate === 'string' ? startDate.trim() : '';
  const end = typeof endDate === 'string' ? endDate.trim() : '';

  const [allAppointments, allNotes, allPatients] = await Promise.all([
    loadMergedAppointments(req.headers),
    loadMergedPatientNotes(req.headers),
    loadMergedPatients(req.headers),
  ]);
  let apts: any[] = allAppointments;
  if (effectiveHospitalId) {
    apts = apts.filter((a) => String(a.hospitalId || '').trim() === effectiveHospitalId);
  }
  if (start) {
    apts = apts.filter((a) => String(a.appointmentDate || '') >= start);
  }
  if (end) {
    apts = apts.filter((a) => String(a.appointmentDate || '') <= end);
  }

  const patientById = new Map<string, any>();
  const patientByMobile = new Map<string, any>();
  for (const pat of allPatients || []) {
    const pid = String(pat.patientId || '').trim().toLowerCase();
    const caseNo = String(pat.caseNumber || '').trim().toLowerCase();
    const mob = normalizePhoneNumber(pat.mobile || '');
    if (pid) patientById.set(pid, pat);
    if (caseNo) patientById.set(caseNo, pat);
    if (mob && !patientByMobile.has(mob)) patientByMobile.set(mob, pat);
  }

  const latestNoteByAptId = new Map<string, string>();
  const latestNoteByPatientId = new Map<string, string>();
  const latestNoteByMobile = new Map<string, string>();
  const recordLatestTs = (map: Map<string, string>, key: string, ts: string) => {
    const cleanKey = key.trim().toLowerCase();
    if (!cleanKey || !ts) return;
    const prev = map.get(cleanKey) || '';
    if (!prev || ts > prev) {
      map.set(cleanKey, ts);
    }
  };
  for (const n of allNotes || []) {
    const ts = String(n?.createdAt || '').trim();
    if (!ts) continue;
    if (n.appointmentId) recordLatestTs(latestNoteByAptId, String(n.appointmentId), ts);
    if (n.patientId) recordLatestTs(latestNoteByPatientId, String(n.patientId), ts);
    if (n.caseNumber) recordLatestTs(latestNoteByPatientId, String(n.caseNumber), ts);
    if (n.patientMobile) recordLatestTs(latestNoteByMobile, String(n.patientMobile), ts);
  }

  const enrichedApts = apts.map((apt) => {
    const aptNoteTs =
      latestNoteByAptId.get(String(apt.id || '').trim().toLowerCase()) ||
      latestNoteByPatientId.get(String(apt.patientId || '').trim().toLowerCase()) ||
      latestNoteByMobile.get(String(apt.patientMobile || '').trim().toLowerCase()) ||
      '';
    const existingLatest = String(apt.latestNoteAt || '').trim();
    const nextLatestNoteAt =
      aptNoteTs && (!existingLatest || aptNoteTs > existingLatest) ? aptNoteTs : apt.latestNoteAt;

    const currentChief = String(apt.chiefComplaint || '').trim();
    let nextChief = apt.chiefComplaint;
    if (!currentChief || currentChief.toLowerCase() === 'other') {
      const pid = String(apt.patientId || '').trim().toLowerCase();
      const mob = normalizePhoneNumber(apt.patientMobile || '');
      const matchedPat = (pid && patientById.get(pid)) || (mob && patientByMobile.get(mob)) || null;
      const patCond = String(matchedPat?.condition || matchedPat?.medicalHistory || '').trim();
      if (patCond && patCond.toLowerCase() !== 'other') {
        nextChief = patCond;
      }
    }

    if (nextLatestNoteAt === apt.latestNoteAt && nextChief === apt.chiefComplaint) {
      return apt;
    }
    return {
      ...apt,
      ...(nextLatestNoteAt !== apt.latestNoteAt ? { latestNoteAt: nextLatestNoteAt } : {}),
      ...(nextChief !== apt.chiefComplaint ? { chiefComplaint: nextChief } : {}),
    };
  });

  res.json(enrichedApts);
});

// Start standalone HTTP server outside Vercel serverless runtime
if (!isVercel) {
  (async () => {
    const isDev =
      process.env.NODE_ENV !== 'production' &&
      (process.env.npm_lifecycle_event === 'dev' ||
        process.argv.some((arg) => arg === '--port' || arg.startsWith('--port=')));
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.resolve(distDir, 'index.html');
    const httpServer = http.createServer(app);

    if (!isDev && fs.existsSync(indexHtml)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) return next();
        res.sendFile(indexHtml);
      });
    } else {
      const vitePkg = 'vite';
      const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }

    httpServer.on('error', (err) => {
      console.error('MedFlow HMS server failed to listen:', err);
      process.exit(1);
    });

    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`MedFlow HMS server running on http://localhost:${PORT}`);
    });
  })();
}

export { app };
export default app;
