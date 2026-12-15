import React, { useMemo } from 'react';
import { ShieldAlert } from 'lucide-react';
import type {
  Appointment,
  Department,
  Doctor,
  FollowUpRecord,
  FollowUpStaffOption,
  Hospital,
  HospitalTab,
  Patient,
  Stats,
  UserAccount,
} from '../types/hms';
import {
  canAccessHospitalTab,
  canExportReports,
  canManageTreatments,
  canUserEditAppointment,
  getDefaultHospitalTabForRole,
  ROLE_LABELS,
} from '../utils/rbac';
import { getLocalIsoDate, type MasterAdminPatientRow } from '../utils/hmsLogic';
import { HospitalOverviewReport } from '../components/HospitalOverviewReport';
import { AppointmentTable } from '../components/AppointmentTable';
import { PendingFollowUpView } from './PendingFollowUpView';
import { OpdRegistryView } from './OpdRegistryView';
import { GlobalSearchAuditView } from './GlobalSearchAuditView';
import { PatientsDirectoryView } from './PatientsDirectoryView';
import { DoctorsDirectoryView } from './DoctorsDirectoryView';
import { ReportsView } from './ReportsView';
import { AdminArrivedPatientsView } from './AdminArrivedPatientsView';
import { AdminGlobalPatientRegistryView } from './AdminGlobalPatientRegistryView';
import { HospitalProfileSettingsView } from './HospitalProfileSettingsView';

interface HospitalDashboardProps {
  currentUser: UserAccount;
  activeTab: HospitalTab;
  onChangeTab: (tab: HospitalTab) => void;
  hospital: Hospital;
  hospitals: Hospital[];
  departments?: Department[];
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  followUps?: FollowUpRecord[];
  followUpStaff?: FollowUpStaffOption[];
  stats: Stats;
  loading: boolean;
  onOpenBooking: (initialMobile?: string) => void;
  onOpenStatusModal: (apt: Appointment, targetStatus?: string) => void;
  onViewAppointmentDetails: (apt: Appointment) => void;
  onEditAppointment?: (apt: Appointment) => void;
  onViewPatientHistory: (patient: Patient | null) => void;
  onViewRegistryDetails: (
    patient: Patient | null,
    appointment: Appointment | null,
    context?: 'arrived-patient' | 'registry'
  ) => void;
  onEditRegistryRecord?: (
    mode: 'appointment' | 'patient',
    patient: Patient | null,
    appointment: Appointment | null,
    context?: 'arrived-patient' | 'registry'
  ) => void;
  registryRefreshKey?: number;
  onQuickArrival: (apt: Appointment) => void;
  onCancelAppointment: (apt: Appointment) => void;
  onOpenTodayConfirmationPopup: () => void;
  onRescheduleAppointment: (apt: Appointment) => void;
  onMarkNotConfirmed: (apt: Appointment) => void;
  onMarkNotArrived: (apt: Appointment) => void;
  onScheduleRevisit: (patient: Patient | null, sourceApt?: Appointment | null) => void;
  onRefreshData: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onOpenAddDoctor: () => void;
  onEditDoctor?: (doctor: Doctor) => void;
  onManageTreatments?: (hospital: Hospital) => void;
  onOpenDoctorAvailability: (doctor: Doctor) => void;
  onExportCSV: (filtered: Appointment[]) => void;
  onRevisitArrived?: (row: MasterAdminPatientRow) => void;
  onHospitalProfileUpdated?: (updatedHospital: Hospital) => Promise<void> | void;
  onAddPatientNote?: (payload: {
    appointment?: Appointment | null;
    patient?: Patient | null;
    followUp?: FollowUpRecord | null;
  }) => void;
}

export const HospitalDashboard: React.FC<HospitalDashboardProps> = ({
  currentUser,
  activeTab,
  onChangeTab,
  hospital,
  hospitals,
  departments,
  doctors,
  patients,
  appointments,
  followUps = [],
  followUpStaff = [],
  loading,
  onOpenBooking,
  onOpenStatusModal,
  onViewAppointmentDetails,
  onEditAppointment,
  onViewPatientHistory,
  onViewRegistryDetails,
  onEditRegistryRecord,
  registryRefreshKey = 0,
  onQuickArrival,
  onCancelAppointment,
  onOpenTodayConfirmationPopup,
  onRescheduleAppointment,
  onMarkNotConfirmed,
  onMarkNotArrived,
  onScheduleRevisit,
  onRefreshData,
  onNotify,
  onOpenAddDoctor,
  onEditDoctor,
  onManageTreatments,
  onOpenDoctorAvailability,
  onExportCSV,
  onRevisitArrived,
  onHospitalProfileUpdated,
  onAddPatientNote,
}) => {
  const hospitalAppointments = useMemo(
    () => appointments.filter((a) => a.hospitalId === hospital.id),
    [appointments, hospital.id]
  );

  const todayDate = getLocalIsoDate();
  const isFrontDesk = currentUser.role === 'front_desk';

  const hospitalPatients = useMemo(() => {
    const ids = new Set(hospitalAppointments.map((a) => a.patientId));
    const mobiles = new Set(hospitalAppointments.map((a) => a.patientMobile));
    return patients.filter((p) => ids.has(p.patientId) || mobiles.has(p.mobile));
  }, [patients, hospitalAppointments]);

  if (activeTab === 'overview') {
    return (
      <HospitalOverviewReport
        key={hospital.id}
        hospital={hospital}
        hospitals={hospitals}
        departments={departments}
        doctors={doctors}
        patients={patients}
        appointments={appointments}
        allAppointmentsContext={appointments}
        currentUserRole={currentUser.role}
        showBanner={true}
        onViewAppointments={() => onChangeTab('appointments')}
        onChangeTab={onChangeTab}
        onOpenBooking={() => onOpenBooking()}
        onViewAppointmentDetails={onViewAppointmentDetails}
        onAddPatientNote={
          onAddPatientNote ? (apt) => onAddPatientNote({ appointment: apt }) : undefined
        }
      />
    );
  }

  if (!canAccessHospitalTab(currentUser.role, activeTab)) {
    const fallbackTab = getDefaultHospitalTabForRole(currentUser.role);
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-8 text-center max-w-lg mx-auto my-8 space-y-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
        <h2 className="text-base font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-600">
          {ROLE_LABELS[currentUser.role]} accounts do not have permission to view this section.
        </p>
        <button
          type="button"
          onClick={() => onChangeTab(fallbackTab)}
          className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors"
        >
          Return to Permitted Workspace
        </button>
      </div>
    );
  }

  if (activeTab === 'pending-followup') {
    return (
      <PendingFollowUpView
        followUps={followUps}
        followUpStaff={followUpStaff}
        appointments={hospitalAppointments}
        allAppointments={appointments}
        hospital={hospital}
        hospitals={hospitals}
        patients={patients}
        currentUser={currentUser}
        currentUserRole={currentUser.role}
        loading={loading}
        role="hospital"
        onOpenTodayPopup={onOpenTodayConfirmationPopup}
        onReschedule={onRescheduleAppointment}
        onNotConfirmed={onMarkNotConfirmed}
        onMarkArrived={onQuickArrival}
        onMarkNotArrived={onMarkNotArrived}
        onViewDetails={onViewAppointmentDetails}
        onViewPatientHistory={onViewPatientHistory}
        onAddPatientNote={
          onAddPatientNote ? (rec) => onAddPatientNote({ followUp: rec }) : undefined
        }
        onUpdatePatientStage={onOpenStatusModal}
        onSuccess={onRefreshData}
        onNotify={onNotify}
      />
    );
  }

  if (activeTab === 'opd-registry') {
    return (
      <OpdRegistryView
        hospital={hospital}
        appointments={hospitalAppointments}
        allAppointments={appointments}
        patients={patients}
        doctors={doctors}
        loading={loading}
        onUpdateStatus={onOpenStatusModal}
        onViewDetails={onViewAppointmentDetails}
        onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
        onScheduleRevisit={(pat, sourceApt) => onScheduleRevisit(pat, sourceApt)}
        onExportCSV={onExportCSV}
        onAddPatientNote={
          onAddPatientNote
            ? (apt, pat) => onAddPatientNote({ appointment: apt, patient: pat })
            : undefined
        }
      />
    );
  }

  if (activeTab === 'global-search') {
    return (
      <GlobalSearchAuditView
        hospital={hospital}
        patients={patients}
        hospitalAppointments={hospitalAppointments}
        allAppointments={appointments}
        loading={loading}
        onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
        onViewAppointmentDetails={(apt) => onViewAppointmentDetails(apt)}
        onScheduleRevisit={(pat, sourceApt) => onScheduleRevisit(pat, sourceApt)}
        onCompleteRegistration={onQuickArrival}
        onAddPatientNote={
          onAddPatientNote
            ? (pat, apt) => onAddPatientNote({ patient: pat, appointment: apt || null })
            : undefined
        }
      />
    );
  }

  if (activeTab === 'appointments') {
    return (
      <AppointmentTable
        appointments={appointments}
        hospitals={hospitals}
        departments={departments}
        doctors={doctors}
        loading={loading}
        isAdmin={false}
        isFrontDesk={isFrontDesk}
        scopedHospitalId={hospital.id}
        patients={patients}
        defaultDateFilter={todayDate}
        excludeOpdRegistered={true}
        excludeArrivedOrPostArrival={true}
        allAppointmentsForVisitType={appointments}
        canExport={canExportReports(currentUser.role)}
        canEditAppointment={(apt) => canUserEditAppointment(currentUser, apt)}
        onUpdateStatus={onOpenStatusModal}
        onViewDetails={onViewAppointmentDetails}
        onEditAppointment={onEditAppointment}
        onViewPatientHistory={(apt) => {
          const pat =
            patients.find(
              (p) => p.patientId === apt.patientId || p.mobile === apt.patientMobile
            ) || null;
          onViewPatientHistory(pat);
        }}
        onQuickArrival={onQuickArrival}
        onCancelAppointment={onCancelAppointment}
        onRescheduleAppointment={onRescheduleAppointment}
        onMarkNotArrived={onMarkNotArrived}
        onScheduleRevisit={(apt) => {
          const pat =
            patients.find(
              (p) => p.patientId === apt.patientId || p.mobile === apt.patientMobile
            ) || null;
          onScheduleRevisit(pat, apt);
        }}
        onExportCSV={onExportCSV}
        onBookNew={() => onOpenBooking()}
        onAddPatientNote={
          onAddPatientNote ? (apt) => onAddPatientNote({ appointment: apt }) : undefined
        }
      />
    );
  }

  if (activeTab === 'registration') {
    return (
      <div className="space-y-5">
        <OpdRegistryView
          title="Patient Registration"
          subtitle="Synchronized registry of arrived and registered patients with real-time visit type, arrival date, lead source, and clinical status"
          hospital={hospital}
          appointments={hospitalAppointments}
          allAppointments={appointments}
          patients={patients}
          doctors={doctors}
          loading={loading}
          onUpdateStatus={onOpenStatusModal}
          onViewDetails={onViewAppointmentDetails}
          onViewPatientHistory={(pat) => onViewPatientHistory(pat)}
          onScheduleRevisit={(pat, sourceApt) => onScheduleRevisit(pat, sourceApt)}
          onExportCSV={onExportCSV}
          onAddPatientNote={
            onAddPatientNote
              ? (apt, pat) => onAddPatientNote({ appointment: apt, patient: pat })
              : undefined
          }
        />
      </div>
    );
  }

  if (activeTab === 'patients') {
    return (
      <PatientsDirectoryView
        patients={hospitalPatients}
        appointments={hospitalAppointments}
        loading={loading}
        onViewHistory={(pat) => onViewPatientHistory(pat)}
        onBookForPatient={(mobile) => onOpenBooking(mobile)}
        onScheduleRevisit={(pat) => onScheduleRevisit(pat, null)}
        onAddPatientNote={
          onAddPatientNote ? (pat) => onAddPatientNote({ patient: pat }) : undefined
        }
      />
    );
  }

  if (activeTab === 'doctors') {
    return (
      <DoctorsDirectoryView
        doctors={doctors}
        hospitals={hospitals}
        departments={departments}
        isAdmin={false}
        scopedHospitalId={hospital.id}
        loading={loading}
        onAddDoctor={onOpenAddDoctor}
        onEditDoctor={onEditDoctor}
        onManageTreatments={
          onManageTreatments ? () => onManageTreatments(hospital) : undefined
        }
        treatmentsReadOnly={!canManageTreatments(currentUser.role)}
        onUpdateAvailability={onOpenDoctorAvailability}
      />
    );
  }

  if (activeTab === 'arrived-patients') {
    return (
      <AdminArrivedPatientsView
        currentUser={currentUser}
        appointments={hospitalAppointments}
        patients={hospitalPatients}
        hospitals={[hospital]}
        scopedHospital={hospital}
        isFrontDesk={isFrontDesk}
        loading={loading}
        refreshVersion={registryRefreshKey}
        onViewDetails={(pat, apt) => onViewRegistryDetails(pat, apt, 'arrived-patient')}
        onEditRecord={
          onEditRegistryRecord
            ? (pat, apt) => onEditRegistryRecord('appointment', pat, apt, 'arrived-patient')
            : undefined
        }
        onOpenStatusModal={onOpenStatusModal}
        onRefreshData={onRefreshData}
        onNotify={onNotify}
        onAddPatientNote={
          onAddPatientNote
            ? (pat, apt) => onAddPatientNote({ patient: pat, appointment: apt })
            : undefined
        }
      />
    );
  }

  if (activeTab === 'global-patient-registry') {
    return (
      <AdminGlobalPatientRegistryView
        currentUser={currentUser}
        patients={hospitalPatients}
        appointments={hospitalAppointments}
        hospitals={[hospital]}
        scopedHospital={hospital}
        isFrontDesk={isFrontDesk}
        loading={loading}
        refreshVersion={registryRefreshKey}
        onViewDetails={onViewRegistryDetails}
        onEditRecord={
          onEditRegistryRecord
            ? (pat, apt) => onEditRegistryRecord('patient', pat, apt)
            : undefined
        }
        onRefreshData={onRefreshData}
        onScheduleRevisit={onScheduleRevisit}
        onRevisitArrived={onRevisitArrived}
        onAddPatientNote={
          onAddPatientNote
            ? (pat, apt) => onAddPatientNote({ patient: pat, appointment: apt })
            : undefined
        }
      />
    );
  }

  if (activeTab === 'reports') {
    return (
      <ReportsView
        appointments={appointments}
        hospitals={hospitals}
        departments={departments}
        doctors={doctors}
        patients={patients}
        isAdmin={false}
        scopedHospitalId={hospital.id}
        currentUserRole={currentUser.role}
        onExportCSV={onExportCSV}
        onRefreshData={onRefreshData}
        onViewDetails={onViewAppointmentDetails}
        onAddPatientNote={
          onAddPatientNote ? (apt) => onAddPatientNote({ appointment: apt }) : undefined
        }
      />
    );
  }

  if (activeTab === 'profile-settings') {
    return (
      <HospitalProfileSettingsView
        hospital={hospital}
        doctors={doctors}
        onProfileSaved={async (updatedHospital) => {
          if (onHospitalProfileUpdated) {
            await onHospitalProfileUpdated(updatedHospital);
          } else {
            await onRefreshData();
          }
        }}
        onNotify={onNotify}
      />
    );
  }

  return null;
};
