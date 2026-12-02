import React from 'react';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  PhoneOff,
  PhoneCall,
} from 'lucide-react';
import type { ConfirmationStatus } from '../types/hms';

interface ConfirmationBadgeProps {
  status?: ConfirmationStatus | string;
}

const CONFIRMATION_STYLES: Record<
  string,
  { classes: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  'Pending Confirmation': {
    classes: 'bg-amber-50 text-amber-800 border-amber-200/90',
    Icon: Clock,
  },
  Confirmed: {
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200/90',
    Icon: CheckCircle2,
  },
  'Not Confirmed': {
    classes: 'bg-rose-50 text-rose-700 border-rose-200/90',
    Icon: AlertTriangle,
  },
  RNR: {
    classes: 'bg-orange-50 text-orange-800 border-orange-200/90',
    Icon: PhoneOff,
  },
  Call: {
    classes: 'bg-sky-50 text-sky-700 border-sky-200/90',
    Icon: PhoneCall,
  },
  Rescheduled: {
    classes: 'bg-indigo-50 text-indigo-700 border-indigo-200/90',
    Icon: CalendarClock,
  },
};

export const ConfirmationBadge: React.FC<ConfirmationBadgeProps> = ({ status }) => {
  const effective = status || 'Pending Confirmation';
  const entry = CONFIRMATION_STYLES[effective] || CONFIRMATION_STYLES['Pending Confirmation'];
  const Icon = entry.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11.5px] font-semibold border whitespace-nowrap ${entry.classes}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{effective}</span>
    </span>
  );
};
