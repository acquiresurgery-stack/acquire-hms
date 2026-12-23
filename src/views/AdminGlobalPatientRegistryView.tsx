import React, { useEffect, useMemo, useState, useCallback } from 'react';
import type { Appointment, Hospital, Patient, UserAccount } from '../types/hms';
import {
  buildGlobalPatientRegistryRows,
  type MasterAdminPatientRow,
} from '../utils/hmsLogic';
import { canUserEditPatientRecord } from '../utils/rbac';
import { apiFetch } from '../utils/api';
import { MasterAdminRegistryTable } from '../components/MasterAdminRegistryTable';

interface AdminGlobalPatientRegistryViewProps {
  currentUser: UserAccount;
  patients: Patient[];
  appointments: Appointment[];
  hospitals: Hospital[];
  loading: boolean;
  refreshVersion?: number;
  scopedHospital?: Hospital | null;
  isFrontDesk?: boolean;
  onViewDetails: (patient: Patient | null, appointment: Appointment | null) => void;
  onEditRecord?: (patient: Patient | null, appointment: Appointment | null) => void;
  onRefreshData?: () => void;
  onScheduleRevisit?: (patient: Patient | null, sourceApt?: Appointment | null) => void;
  onRevisitArrived?: (row: MasterAdminPatientRow) => void;
  onAddPatientNote?: (patient: Patient | null, appointment: Appointment | null) => void;
}

function buildFallbackPatientFromRow(row: MasterAdminPatientRow): Patient {
  return {
    id: row.patientRecordId || row.id,
    patientId: row.patientId,
    name: row.patientName,
    mobile: row.patientMobile,
    age: row.appointment?.age ?? null,
    gender: row.appointment?.gender || '',
    address: '',
    bloodGroup: '',
    medicalHistory: row.appointment?.chiefComplaint || '',
    hospitalId: row.hospitalId,
    bookedBy: row.bookedBy,
    bookedByUserId: row.bookedByUserId,
    bookedByRole: row.bookedByRole,
    createdAt: row.appointment?.createdAt || row.bookingDate,
  };
}

export const AdminGlobalPatientRegistryView: React.FC<AdminGlobalPatientRegistryViewProps> = ({
  currentUser,
  patients,
  appointments,
  hospitals,
  loading,
  refreshVersion = 0,
  scopedHospital = null,
  isFrontDesk = false,
  onViewDetails,
  onEditRecord,
  onRefreshData,
  onScheduleRevisit,
  onRevisitArrived,
  onAddPatientNote,
}) => {
  const [serverRows, setServerRows] = useState<MasterAdminPatientRow[] | null>(null);
  const [fetchingRows, setFetchingRows] = useState(false);

  const loadServerGlobalRows = useCallback(async () => {
    setFetchingRows(true);
    try {
      const url = scopedHospital
        ? `/api/admin/global-patients?hospitalId=${encodeURIComponent(scopedHospital.id)}`
        : '/api/admin/global-patients';
      const res = await apiFetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as Array<Record<string, any>>;
      if (!Array.isArray(data)) return;
      const mapped: MasterAdminPatientRow[] = data.map((row) => {
        const matchedPat =
          patients.find(
            (p) =>
              p.id === row.patientRecordId ||
              p.patientId === row.patientId ||
              (row.patientMobile && p.mobile === row.patientMobile)
          ) || null;
        const matchedApt = appointments.find((a) => a.id === row.appointmentId) || null;
        return {
          id: String(row.id || row.patientRecordId || row.patientId),
          appointmentId: row.appointmentId ? String(row.appointmentId) : undefined,
          patientRecordId: row.patientRecordId ? String(row.patientRecordId) : undefined,
          patientId: String(row.patientId || ''),
          patientName: String(row.patientName || ''),
          patientMobile: String(row.patientMobile || ''),
          hospitalId: String(row.hospitalId || '').trim(),
          hospitalName: String(row.hospitalName || 'Unassigned'),
          bookedBy: String(row.bookedBy || 'Front Office'),
          bookedByUserId: row.bookedByUserId ? String(row.bookedByUserId) : undefined,
          bookedByRole: String(row.bookedByRole || ''),
          bookingDate: String(row.bookingDate || ''),
          appointmentDate: String(row.appointmentDate || ''),
          appointmentTime: String(row.appointmentTime || ''),
          visitType: row.visitType === 'Revisit' ? 'Revisit' : 'New',
          currentStatus: String(row.currentStatus || 'Scheduled'),
          totalVisits: Number(row.totalVisits ?? 0),
          canEdit: typeof row.canEdit === 'boolean' ? row.canEdit : undefined,
          patient: matchedPat,
          appointment: matchedApt,
        };
      });
      setServerRows(mapped);
    } catch {
      // Fall back to locally computed rows if network call fails
    } finally {
      setFetchingRows(false);
    }
  }, [scopedHospital, patients, appointments]);

  useEffect(() => {
    loadServerGlobalRows();
  }, [loadServerGlobalRows, refreshVersion]);

  const fallbackRows = useMemo(() => {
    const built = buildGlobalPatientRegistryRows(patients, appointments, hospitals);
    if (!scopedHospital) return built;
    const targetHospitalId = String(scopedHospital.id || '').trim();
    return built.filter((row) => String(row.hospitalId || '').trim() === targetHospitalId);
  }, [patients, appointments, hospitals, scopedHospital]);

  const registryRows = serverRows ?? fallbackRows;

  const resolveRowTarget = (row: MasterAdminPatientRow): { pat: Patient; apt: Appointment | null } => {
    const pat = row.patient || buildFallbackPatientFromRow(row);
    const apt = row.appointment || null;
    return { pat, apt };
  };

  const canEditRow = useCallback(
    (row: MasterAdminPatientRow): boolean => {
      if (typeof row.canEdit === 'boolean') return row.canEdit;
      const linked = appointments.filter(
        (a) =>
          (row.patientId && a.patientId === row.patientId) ||
          (row.patientMobile && a.patientMobile === row.patientMobile)
      );
      const pat: Patient = row.patient || buildFallbackPatientFromRow(row);
      return canUserEditPatientRecord(currentUser, pat, linked.length > 0 ? linked : row.appointment ? [row.appointment] : []);
    },
    [currentUser, appointments]
  );

  return (
    <div className="space-y-5">

      <MasterAdminRegistryTable
        mode="global"
        isFrontDesk={isFrontDesk}
        rows={registryRows}
        hospitals={scopedHospital ? [scopedHospital] : hospitals}
        loading={loading || (fetchingRows && serverRows === null)}
        onViewDetails={(row) => {
          const { pat, apt } = resolveRowTarget(row);
          onViewDetails(pat, apt);
        }}
        onEditRow={
          onEditRecord
            ? (row) => {
                const { pat, apt } = resolveRowTarget(row);
                onEditRecord(pat, apt);
              }
            : undefined
        }
        canEditRow={canEditRow}
        onRevisitSchedule={
          onScheduleRevisit
            ? (row: MasterAdminPatientRow) => {
                const { pat, apt } = resolveRowTarget(row);
                onScheduleRevisit(pat, apt);
              }
            : undefined
        }
        onRevisitArrived={onRevisitArrived}
        onAddPatientNote={
          onAddPatientNote
            ? (row) => {
                const { pat, apt } = resolveRowTarget(row);
                onAddPatientNote(pat, apt);
              }
            : undefined
        }
      />
    </div>
  );
};
