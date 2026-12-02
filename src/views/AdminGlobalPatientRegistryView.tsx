import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Building2, Database, RefreshCw, Users } from 'lucide-react';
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
    email: '',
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
          hospitalId: String(row.hospitalId || ''),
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

  const fallbackRows = useMemo(
    () => buildGlobalPatientRegistryRows(patients, appointments, hospitals),
    [patients, appointments, hospitals]
  );

  const registryRows = serverRows ?? fallbackRows;

  const uniqueHospitalsCount = useMemo(
    () => new Set(registryRows.map((r) => r.hospitalId).filter(Boolean)).size,
    [registryRows]
  );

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
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:px-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200/80 text-blue-700 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Global Patient Registry
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {scopedHospital
                ? `Centralized, deduplicated directory of all registered patients belonging to ${scopedHospital.name}. Use View Details or Edit in the Actions column.`
                : 'Centralized, deduplicated directory of all registered patients across every connected hospital. Use View Details or Edit in the Actions column.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50/80 border border-blue-200/80 text-xs font-semibold text-blue-800 tabular-nums">
            <Users className="w-3.5 h-3.5" />
            <span>{registryRows.length} Unique Patients</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 tabular-nums">
            <Building2 className="w-3.5 h-3.5 text-slate-500" />
            <span>
              {scopedHospital ? scopedHospital.name : `${uniqueHospitalsCount} Hospitals`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              loadServerGlobalRows();
              onRefreshData?.();
            }}
            className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || fetchingRows ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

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
      />
    </div>
  );
};
