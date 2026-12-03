import React from 'react';
import type {
  Appointment,
  Hospital,
  Patient,
  SalesFollowUpCategory,
  UserRole,
} from '../types/hms';
import { PendingFollowUpsTable } from '../components/PendingFollowUpsTable';

interface SalesPendingFollowUpsViewProps {
  initialCategory?: SalesFollowUpCategory | 'all';
  appointments: Appointment[];
  allAppointments?: Appointment[];
  hospitals: Hospital[];
  patients: Patient[];
  currentUserRole?: UserRole;
  loading: boolean;
  onBackToAppointments?: () => void;
  onViewDetails: (apt: Appointment) => void;
  onAddFollowUp?: (apt: Appointment) => void;
  onEditFollowUp?: (apt: Appointment) => void;
  onCompleteFollowUp?: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const SalesPendingFollowUpsView: React.FC<SalesPendingFollowUpsViewProps> = ({
  appointments,
  allAppointments,
  hospitals,
  patients,
  currentUserRole,
  loading,
  onViewDetails,
  onSuccess,
  onNotify,
}) => {
  return (
    <PendingFollowUpsTable
      appointments={appointments}
      allAppointments={allAppointments}
      hospitals={hospitals}
      patients={patients}
      currentUserRole={currentUserRole}
      loading={loading}
      tableTestId="sales-pending-followups-table"
      onViewDetails={onViewDetails}
      onSuccess={onSuccess}
      onNotify={onNotify}
    />
  );
};
