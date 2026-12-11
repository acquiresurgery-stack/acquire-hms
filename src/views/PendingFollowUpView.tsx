import React from 'react';
import type {
  Appointment,
  FollowUpRecord,
  FollowUpStaffOption,
  Hospital,
  Patient,
  RoleMode,
  UserAccount,
  UserRole,
} from '../types/hms';
import { PendingFollowUpsTable } from '../components/PendingFollowUpsTable';

interface PendingFollowUpViewProps {
  followUps?: FollowUpRecord[];
  followUpStaff?: FollowUpStaffOption[];
  appointments: Appointment[];
  allAppointments?: Appointment[];
  hospital: Hospital;
  hospitals?: Hospital[];
  patients?: Patient[];
  currentUser?: UserAccount | null;
  currentUserRole?: UserRole;
  loading?: boolean;
  role?: RoleMode;
  onOpenTodayPopup?: () => void;
  onReschedule?: (apt: Appointment) => void;
  onNotConfirmed?: (apt: Appointment) => void;
  onMarkArrived?: (apt: Appointment) => void;
  onMarkNotArrived?: (apt: Appointment) => void;
  onViewDetails?: (apt: Appointment) => void;
  onViewPatientHistory?: (patient: Patient | null) => void;
  onAddPatientNote?: (rec: FollowUpRecord) => void;
  onUpdatePatientStage?: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const PendingFollowUpView: React.FC<PendingFollowUpViewProps> = ({
  followUps = [],
  followUpStaff = [],
  appointments,
  allAppointments,
  hospital,
  hospitals,
  patients = [],
  currentUser = null,
  currentUserRole,
  loading = false,
  onViewDetails,
  onViewPatientHistory,
  onAddPatientNote,
  onUpdatePatientStage,
  onSuccess,
  onNotify,
}) => {
  const effectiveHospitals = hospitals && hospitals.length > 0 ? hospitals : [hospital];

  return (
    <PendingFollowUpsTable
      followUps={followUps}
      followUpStaff={followUpStaff}
      appointments={appointments}
      allAppointments={allAppointments}
      hospitals={effectiveHospitals}
      patients={patients}
      currentUser={currentUser}
      currentUserRole={currentUserRole}
      scopedHospitalId={hospital.id}
      loading={loading}
      tableTestId="hospital-pending-followups-table"
      onViewDetails={onViewDetails}
      onViewPatientHistory={onViewPatientHistory}
      onAddPatientNote={onAddPatientNote}
      onUpdatePatientStage={onUpdatePatientStage}
      onSuccess={onSuccess}
      onNotify={onNotify}
    />
  );
};
