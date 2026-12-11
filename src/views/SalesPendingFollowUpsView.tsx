import React from 'react';
import type {
  Appointment,
  FollowUpRecord,
  FollowUpStaffOption,
  Hospital,
  Patient,
  SalesFollowUpCategory,
  UserAccount,
  UserRole,
} from '../types/hms';
import { PendingFollowUpsTable } from '../components/PendingFollowUpsTable';

interface SalesPendingFollowUpsViewProps {
  initialCategory?: SalesFollowUpCategory | 'all';
  followUps?: FollowUpRecord[];
  followUpStaff?: FollowUpStaffOption[];
  appointments: Appointment[];
  allAppointments?: Appointment[];
  hospitals: Hospital[];
  patients: Patient[];
  currentUser?: UserAccount | null;
  currentUserRole?: UserRole;
  loading: boolean;
  onBackToAppointments?: () => void;
  onViewDetails: (apt: Appointment) => void;
  onViewPatientHistory?: (patient: Patient | null) => void;
  onAddFollowUp?: (apt: Appointment) => void;
  onEditFollowUp?: (apt: Appointment) => void;
  onCompleteFollowUp?: (apt: Appointment) => void;
  onAddPatientNote?: (rec: FollowUpRecord) => void;
  onUpdatePatientStage?: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const SalesPendingFollowUpsView: React.FC<SalesPendingFollowUpsViewProps> = ({
  followUps = [],
  followUpStaff = [],
  appointments,
  allAppointments,
  hospitals,
  patients,
  currentUser = null,
  currentUserRole,
  loading,
  onViewDetails,
  onViewPatientHistory,
  onAddPatientNote,
  onUpdatePatientStage,
  onSuccess,
  onNotify,
}) => {
  return (
    <PendingFollowUpsTable
      followUps={followUps}
      followUpStaff={followUpStaff}
      appointments={appointments}
      allAppointments={allAppointments}
      hospitals={hospitals}
      patients={patients}
      currentUser={currentUser}
      currentUserRole={currentUserRole}
      loading={loading}
      tableTestId="sales-pending-followups-table"
      onViewDetails={onViewDetails}
      onViewPatientHistory={onViewPatientHistory}
      onAddPatientNote={onAddPatientNote}
      onUpdatePatientStage={onUpdatePatientStage}
      onSuccess={onSuccess}
      onNotify={onNotify}
    />
  );
};
