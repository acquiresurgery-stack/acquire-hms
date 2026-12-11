import React from 'react';
import type {
  Appointment,
  FollowUpRecord,
  FollowUpStaffOption,
  Hospital,
  Patient,
  SalesStageFollowUpTab,
  UserAccount,
  UserRole,
} from '../types/hms';
import { PendingFollowUpsTable } from '../components/PendingFollowUpsTable';

interface SalesStageFollowUpViewProps {
  stageTab: SalesStageFollowUpTab;
  appointments: Appointment[];
  followUps?: FollowUpRecord[];
  followUpStaff?: FollowUpStaffOption[];
  hospitals: Hospital[];
  patients?: Patient[];
  currentUser?: UserAccount | null;
  currentUserRole?: UserRole;
  showHospitalColumn?: boolean;
  loading: boolean;
  onViewDetails?: (apt: Appointment) => void;
  onViewPatientHistory?: (patient: Patient | null) => void;
  onUpdateStatus: (apt: Appointment) => void;
  onAddPatientNote?: (rec: FollowUpRecord) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const SalesStageFollowUpView: React.FC<SalesStageFollowUpViewProps> = ({
  stageTab,
  appointments,
  followUps = [],
  followUpStaff = [],
  hospitals,
  patients = [],
  currentUser = null,
  currentUserRole,
  showHospitalColumn = false,
  loading,
  onViewDetails,
  onViewPatientHistory,
  onUpdateStatus,
  onAddPatientNote,
  onSuccess,
  onNotify,
}) => {
  return (
    <div data-testid={`sales-stage-view-${stageTab}`}>
      <PendingFollowUpsTable
        followUps={followUps}
        followUpStaff={followUpStaff}
        appointments={appointments}
        allAppointments={appointments}
        hospitals={hospitals}
        patients={patients}
        currentUser={currentUser}
        currentUserRole={currentUserRole}
        lockedStageTab={stageTab}
        showHospitalColumn={showHospitalColumn || currentUserRole === 'admin'}
        loading={loading}
        tableTestId={`sales-stage-followups-table-${stageTab}`}
        onViewDetails={onViewDetails}
        onViewPatientHistory={onViewPatientHistory}
        onAddPatientNote={onAddPatientNote}
        onUpdatePatientStage={onUpdateStatus}
        onSuccess={onSuccess}
        onNotify={onNotify}
      />
    </div>
  );
};
