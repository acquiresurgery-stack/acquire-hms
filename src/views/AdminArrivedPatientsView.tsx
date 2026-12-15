import React, { useEffect, useMemo, useState, useCallback } from 'react';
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
  onOpenStatusModal?: (apt: Appointment, targetStatus?: string) => void;
  onRefreshData?: () => Promise<void> | void;
  onNotify?: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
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
  onAddPatientNote,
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
        const rawMatchedApt = appointments.find((a) => a.id === row.appointmentId) || null;
        const freshPackageAmount =
          row.packageAmount !== undefined
            ? row.packageAmount
            : (row.surgeryBudget ?? rawMatchedApt?.packageAmount ?? rawMatchedApt?.surgeryBudget ?? null);
        const freshSurgeryName = String(
          row.surgeryName ?? rawMatchedApt?.surgeryName ?? ''
        ).trim();
        const freshFollowUpDate = String(
          row.followUpDate ?? rawMatchedApt?.nextFollowUpDate ?? rawMatchedApt?.followUpDate ?? ''
        ).trim();
        const freshClinicalRemarks = String(
          row.clinicalRemarks ??
            row.packageRemarks ??
            row.remarks ??
            rawMatchedApt?.packageRemarks ??
            rawMatchedApt?.remarks ??
            ''
        ).trim();

        const matchedApt = rawMatchedApt
          ? {
              ...rawMatchedApt,
              surgeryName: freshSurgeryName,
              packageAmount: freshPackageAmount,
              surgeryBudget: freshPackageAmount,
              followUpDate: freshFollowUpDate || rawMatchedApt.followUpDate,
              nextFollowUpDate: freshFollowUpDate || rawMatchedApt.nextFollowUpDate,
              remarks:
                row.remarks !== undefined ? String(row.remarks) : rawMatchedApt.remarks,
              packageRemarks:
                row.packageRemarks !== undefined
                  ? String(row.packageRemarks)
                  : rawMatchedApt.packageRemarks,
            }
          : null;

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
          source: row.source ? String(row.source) : undefined,
          surgeryName: freshSurgeryName,
          packageAmount: freshPackageAmount,
          followUpDate: freshFollowUpDate,
          clinicalRemarks: freshClinicalRemarks,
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
            bookingSource: row.source || 'Hospital Front Office',
            chiefComplaint: '',
            remarks: row.clinicalRemarks || '',
            packageRemarks: row.clinicalRemarks || '',
            packageAmount: row.packageAmount ?? null,
            surgeryBudget: row.packageAmount ?? null,
            followUpDate: row.followUpDate || '',
            nextFollowUpDate: row.followUpDate || '',
            surgeryDate: '',
            surgeryName: row.surgeryName || '',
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
    if (!row.appointmentId || newStatus === row.currentStatus) return;

    const statusesRequiringDetails = [
      'Package Proposal',
      'Surgery Recommended',
      'Surgery Scheduled',
      'Surgery Cancelled',
      'Surgery Completed',
      'Follow Up',
      'Follow-Up',
      'Not Arrived',
      'Revisit',
    ];
    if (onOpenStatusModal && statusesRequiringDetails.includes(newStatus)) {
      const { apt } = resolveRowTarget(row);
      if (apt) {
        onOpenStatusModal(apt, newStatus);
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
        if (res.status === 400 && onOpenStatusModal) {
          const { apt } = resolveRowTarget(row);
          if (apt) {
            onOpenStatusModal(apt, newStatus);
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
      <MasterAdminRegistryTable
        mode="arrived"
        isFrontDesk={isFrontDesk}
        viewerRole={currentUser.role}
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
