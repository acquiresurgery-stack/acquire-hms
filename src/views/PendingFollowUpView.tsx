import React from 'react';
import type { Appointment, Hospital, Patient, RoleMode, UserRole } from '../types/hms';
import { PendingFollowUpsTable } from '../components/PendingFollowUpsTable';

interface PendingFollowUpViewProps {
  appointments: Appointment[];
  allAppointments?: Appointment[];
  hospital: Hospital;
  hospitals?: Hospital[];
  patients?: Patient[];
  currentUserRole?: UserRole;
  loading?: boolean;
  role?: RoleMode;
  onOpenTodayPopup?: () => void;
  onReschedule?: (apt: Appointment) => void;
  onNotConfirmed?: (apt: Appointment) => void;
  onMarkArrived?: (apt: Appointment) => void;
  onMarkNotArrived?: (apt: Appointment) => void;
  onViewDetails?: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const PendingFollowUpView: React.FC<PendingFollowUpViewProps> = ({
  appointments,
  allAppointments,
  hospital,
  hospitals,
  patients = [],
  currentUserRole,
  loading = false,
  onViewDetails,
  onSuccess,
  onNotify,
}) => {
  const effectiveHospitals = hospitals && hospitals.length > 0 ? hospitals : [hospital];

  return (
    <PendingFollowUpsTable
      appointments={appointments}
      allAppointments={allAppointments}
      hospitals={effectiveHospitals}
      patients={patients}
      currentUserRole={currentUserRole}
      loading={loading}
      tableTestId="hospital-pending-followups-table"
      onViewDetails={onViewDetails}
      onSuccess={onSuccess}
      onNotify={onNotify}
    />
  );
};
