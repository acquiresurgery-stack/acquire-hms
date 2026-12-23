import React from 'react';
import {
  Clock,
  UserCheck,
  UserX,
  Stethoscope,
  Pill,
  RefreshCw,
  ClipboardList,
  CalendarCheck,
  CheckCircle2,
  XCircle,
  Scissors,
} from 'lucide-react';
import { STATUS_LIST } from '../types/hms';

interface StatusBadgeProps {
  status: string;
}

const ALLOWED_CLINICAL_STATUSES = new Set<string>(STATUS_LIST);

export function normalizeClinicalPatientStatus(status: string): string {
  const clean = (status || '').trim();
  if (ALLOWED_CLINICAL_STATUSES.has(clean)) {
    return clean;
  }
  const lower = clean.toLowerCase();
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
  return 'Scheduled';
}

const STATUS_STYLE_MAP: Record<
  string,
  { classes: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  Arrived: {
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200/90',
    Icon: UserCheck,
  },
  'Medication Done': {
    classes: 'bg-teal-50 text-teal-800 border-teal-200/90',
    Icon: Pill,
  },
  'Package Proposal': {
    classes: 'bg-violet-50 text-violet-800 border-violet-200/90',
    Icon: ClipboardList,
  },
  'Surgery Recommended': {
    classes: 'bg-indigo-50 text-indigo-800 border-indigo-200/90',
    Icon: Stethoscope,
  },
  'Surgery Scheduled': {
    classes: 'bg-blue-50 text-blue-800 border-blue-200/90',
    Icon: CalendarCheck,
  },
  'Follow-Up Surgery': {
    classes: 'bg-amber-50 text-amber-800 border-amber-200/90',
    Icon: Stethoscope,
  },
  'Surgery Cancelled': {
    classes: 'bg-rose-50 text-rose-800 border-rose-200/90',
    Icon: XCircle,
  },
  'Surgery Lost': {
    classes: 'bg-rose-50 text-rose-800 border-rose-200/90',
    Icon: UserX,
  },
  'Surgery Completed': {
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200/90',
    Icon: Scissors,
  },
  Scheduled: {
    classes: 'bg-sky-50 text-sky-800 border-sky-200/90',
    Icon: Clock,
  },
  'Follow Up': {
    classes: 'bg-orange-50 text-orange-800 border-orange-200/90',
    Icon: RefreshCw,
  },
  'No Show': {
    classes: 'bg-stone-100 text-stone-800 border-stone-300',
    Icon: UserX,
  },
  active: {
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200/90',
    Icon: CheckCircle2,
  },
  inactive: {
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Clock,
  },
  suspended: {
    classes: 'bg-rose-50 text-rose-800 border-rose-200/90',
    Icon: XCircle,
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const isHospitalStatus =
    status === 'active' || status === 'inactive' || status === 'suspended';
  const normalizedStatus = isHospitalStatus
    ? status
    : normalizeClinicalPatientStatus(status);

  const entry = STATUS_STYLE_MAP[normalizedStatus] || STATUS_STYLE_MAP.Scheduled;
  const Icon = entry.Icon;
  const label =
    normalizedStatus === 'active'
      ? 'Active'
      : normalizedStatus === 'inactive'
        ? 'Inactive'
        : normalizedStatus === 'suspended'
          ? 'Suspended'
          : normalizedStatus;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11.5px] font-semibold border whitespace-nowrap ${entry.classes}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};
