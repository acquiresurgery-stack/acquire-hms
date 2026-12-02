import React from 'react';
import {
  Clock,
  UserCheck,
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
  if (clean === 'Cancelled') {
    return 'Surgery Cancelled';
  }
  return 'Scheduled';
}

const STATUS_STYLE_MAP: Record<
  string,
  { classes: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  Arrived: {
    classes: 'bg-[#10b981] text-white border-transparent shadow-2xs',
    Icon: UserCheck,
  },
  'Medication Done': {
    classes: 'bg-[#0d9488] text-white border-transparent shadow-2xs',
    Icon: Pill,
  },
  'Package Proposal': {
    classes: 'bg-[#7c3aed] text-white border-transparent shadow-2xs',
    Icon: ClipboardList,
  },
  'Surgery Scheduled': {
    classes: 'bg-[#4f46e5] text-white border-transparent shadow-2xs',
    Icon: CalendarCheck,
  },
  'Follow-Up Surgery': {
    classes: 'bg-[#d97706] text-white border-transparent shadow-2xs',
    Icon: Stethoscope,
  },
  'Surgery Lost': {
    classes: 'bg-[#e11d48] text-white border-transparent shadow-2xs',
    Icon: XCircle,
  },
  'Surgery Cancelled': {
    classes: 'bg-[#dc2626] text-white border-transparent shadow-2xs',
    Icon: XCircle,
  },
  'Surgery Completed': {
    classes: 'bg-[#16a34a] text-white border-transparent shadow-2xs',
    Icon: Scissors,
  },
  Scheduled: {
    classes: 'bg-[#2f9df4] text-white border-transparent shadow-2xs',
    Icon: Clock,
  },
  'Follow Up': {
    classes: 'bg-[#ea580c] text-white border-transparent shadow-2xs',
    Icon: RefreshCw,
  },
  active: {
    classes: 'bg-[#10b981] text-white border-transparent shadow-2xs',
    Icon: CheckCircle2,
  },
  inactive: {
    classes: 'bg-slate-500 text-white border-transparent shadow-2xs',
    Icon: Clock,
  },
  suspended: {
    classes: 'bg-[#e11d48] text-white border-transparent shadow-2xs',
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
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-bold border whitespace-nowrap ${entry.classes}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
};

