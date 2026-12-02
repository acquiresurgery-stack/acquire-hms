import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { Building2, RefreshCw, UserCheck } from 'lucide-react';
import type { Appointment, Hospital, Patient, UserAccount } from '../types/hms';
import {
  buildMasterAdminArrivedRows,
  type MasterAdminPatientRow,
} from '../utils/hmsLogic';
import { canUserEditAppointment } from '../utils/rbac';
import { apiFetch } from '../utils/api';
import { MasterAdminRegistryTable } from '../components/MasterAdminRegistryTable';

interface AdminArrivedPatientsViewProps {
  currentUser: UserAccount;
  appointments: Appointment[];
  patients: Patient[];
  hospitals: Hospital[];
  loading: boolean;
  refreshVersion?: number;
  scopedHospital?: Hospital | null;
  isFrontDesk?: boolean;
  onViewDetails: (patient: Patient | null, appointment: Appointment | null) => void;
  onEditRecord?: (patient: Patient | null, appointment: Appointment | null) => void;
  onOpenStatusModal?: (apt: Appointment) => void;
  onRefreshData?: () => Promise<void> | void;
  onNotify?: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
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

export const AdminArrivedPatientsView: React.FC<AdminArrivedPatientsViewProps> = ({
  currentUser,
  appointments,
  patients,
  hospitals,
  loading,
  refreshVersion = 0,
  scopedHospital = null,
  isFrontDesk = false,
  onViewDetails,
  onEditRecord,
  onOpenStatusModal,
  onRefreshData,
  onNotify,
}) => {
  const [serverRows, setServerRows] = useState<MasterAdminPatientRow[] | null>(null);
  const [fetchingRows, setFetchingRows] = useState(false);

  const loadServerArrivedRows = useCallback(async () => {
    setFetchingRows(true);
    try {
      const url = scopedHospital
        ? `/api/admin/arrived-patients?hospitalId=${encodeURIComponent(scopedHospital.id)}`
        : '/api/admin/arrived-patients';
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
          id: String(row.id || row.appointmentId || row.patientId),
          appointmentId: row.appointmentId ? String(row.appointmentId) : undefined,
          patientRecordId: row.patientRecordId ? String(row.patientRecordId) : undefined,
          patientId: String(row.patientId || ''),
          patientName: String(row.patientName || ''),
          patientMobile: String(row.patientMobile || ''),
          hospitalId: String(row.hospitalId || ''),
          hospitalName: String(row.hospitalName || 'Unknown Hospital'),
          bookedBy: String(row.bookedBy || 'Front Office'),
          bookedByUserId: row.bookedByUserId ? String(row.bookedByUserId) : undefined,
          bookedByRole: String(row.bookedByRole || ''),
          bookingDate: String(row.bookingDate || ''),
          appointmentDate: String(row.appointmentDate || ''),
          appointmentTime: String(row.appointmentTime || ''),
          visitType: row.visitType === 'Revisit' ? 'Revisit' : 'New',
          currentStatus: String(row.currentStatus || 'Arrived'),
          totalVisits: Number(row.totalVisits ?? (row.visitType === 'Revisit' ? 2 : 1)),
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
    loadServerArrivedRows();
  }, [loadServerArrivedRows, refreshVersion]);

  const fallbackRows = useMemo(
    () => buildMasterAdminArrivedRows(appointments, patients, hospitals),
    [appointments, patients, hospitals]
  );

  const arrivedRows = useMemo(() => {
    const base = serverRows ?? fallbackRows;
    if (!isFrontDesk) return base;
    return base.filter((row) => row.appointment?.registrationCompleted !== false);
  }, [serverRows, fallbackRows, isFrontDesk]);

  const uniqueHospitalsCount = useMemo(
    () => new Set(arrivedRows.map((r) => r.hospitalId).filter(Boolean)).size,
    [arrivedRows]
  );

  const resolveRowTarget = (row: MasterAdminPatientRow): { pat: Patient; apt: Appointment | null } => {
    const pat = row.patient || buildFallbackPatientFromRow(row);
    const apt =
      row.appointment ||
      (row.appointmentId
        ? {
            id: row.appointmentId,
            patientId: row.patientId,
            patientName: row.patientName,
            patientMobile: row.patientMobile,
            age: null,
            gender: '',
            hospitalId: row.hospitalId,
            department: '',
            doctorName: '',
            appointmentDate: row.appointmentDate,
            appointmentTime: row.appointmentTime,
            bookingSource: 'Hospital Front Office',
            chiefComplaint: '',
            remarks: '',
            followUpDate: '',
            surgeryDate: '',
            surgeryName: '',
            surgeonName: '',
            status: row.currentStatus || 'Arrived',
            statusHistory: [],
            createdAt: row.bookingDate,
            bookedBy: row.bookedBy,
            bookedByUserId: row.bookedByUserId,
            bookedByRole: row.bookedByRole,
            bookingDate: row.bookingDate,
          }
        : null);
    return { pat, apt };
  };

  const canEditRow = useCallback(
    (row: MasterAdminPatientRow): boolean => {
      if (typeof row.canEdit === 'boolean') return row.canEdit;
      if (row.appointment) return canUserEditAppointment(currentUser, row.appointment);
      return canUserEditAppointment(currentUser, {
        hospitalId: row.hospitalId,
        bookedBy: row.bookedBy,
        bookedByUserId: row.bookedByUserId,
      });
    },
    [currentUser]
  );

  const handleUpdateRowStatus = async (row: MasterAdminPatientRow, newStatus: string) => {
    if (!row.appointmentId) return;

    const statusesRequiringDetails = [
      'Package Proposal',
      'Surgery Completed',
      'Surgery Cancelled',
      'Not Arrived',
      'Revisit',
    ];
    if (isFrontDesk && onOpenStatusModal && statusesRequiringDetails.includes(newStatus)) {
      const { apt } = resolveRowTarget(row);
      if (apt) {
        onOpenStatusModal(apt);
        return;
      }
    }

    try {
      const res = await apiFetch(`/api/appointments/${row.appointmentId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: newStatus,
          remarks: `Status updated to ${newStatus} from Arrived Patients`,
          updatedBy: currentUser.name,
          forceHistory: true,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.status === 400 && isFrontDesk && onOpenStatusModal) {
          const { apt } = resolveRowTarget(row);
          if (apt) {
            onOpenStatusModal(apt);
            return;
          }
        }
        throw new Error(errData.error || 'Could not update status');
      }
      onNotify?.('success', 'Status Updated', `${row.patientName} workflow status updated to ${newStatus}.`);
      await loadServerArrivedRows();
      await onRefreshData?.();
    } catch (err) {
      onNotify?.('error', 'Update Failed', err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:px-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Arrived Patients
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isFrontDesk && scopedHospital ? (
                <>
                  Patients at {scopedHospital.name} whose arrival and registration are completed,
                  across <span className="font-semibold text-emerald-700">Arrived</span> and
                  downstream treatment or surgery stages.
                </>
              ) : (
                <>
                  {scopedHospital
                    ? `Patients at ${scopedHospital.name} whose current appointment status is `
                    : 'Patients across all registered hospitals whose current appointment status is '}
                  <span className="font-semibold text-emerald-700">Arrived</span>. Use View Details or
                  Edit in the Actions column to inspect or update permitted records.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-xs font-semibold text-emerald-800 tabular-nums">
            <UserCheck className="w-3.5 h-3.5" />
            <span>{arrivedRows.length} Arrived</span>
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
              loadServerArrivedRows();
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
        mode="arrived"
        isFrontDesk={isFrontDesk}
        rows={arrivedRows}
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
        onUpdateRowStatus={handleUpdateRowStatus}
      />
    </div>
  );
};
