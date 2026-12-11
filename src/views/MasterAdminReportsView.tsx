import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  MapPin,
  Phone,
  RefreshCw,
} from 'lucide-react';
import type {
  Appointment,
  Department,
  Doctor,
  Hospital,
  Patient,
  UserAccount,
} from '../types/hms';
import { apiFetch } from '../utils/api';
import { HospitalOverviewReport } from '../components/HospitalOverviewReport';
import { HospitalReportSelectorModal } from '../components/modals/HospitalReportSelectorModal';
import { ReportsView } from './ReportsView';

interface MasterAdminReportsViewProps {
  currentUser: UserAccount;
  hospitals: Hospital[];
  departments?: Department[];
  doctors: Doctor[];
  patients: Patient[];
  appointments: Appointment[];
  loading: boolean;
  selectorTriggerKey?: number;
  onExportCSV: (filtered: Appointment[]) => void;
  onRefreshData?: () => Promise<void> | void;
  onViewAppointmentDetails: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
}

export const MasterAdminReportsView: React.FC<MasterAdminReportsViewProps> = ({
  currentUser,
  hospitals,
  departments,
  doctors,
  patients,
  appointments,
  loading,
  selectorTriggerKey = 0,
  onExportCSV,
  onRefreshData,
  onViewAppointmentDetails,
  onAddPatientNote,
}) => {
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);
  const [selectorOpen, setSelectorOpen] = useState<boolean>(true);
  const [liveAppointmentsByHospital, setLiveAppointmentsByHospital] = useState<{
    hospitalId: string;
    records: Appointment[];
  } | null>(null);
  const [fetchingReport, setFetchingReport] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string>('');
  const requestSeqRef = useRef(0);
  const prevTriggerKeyRef = useRef(selectorTriggerKey);

  // Reopen selector popup whenever Master Admin re-clicks Reports in the sidebar
  useEffect(() => {
    if (prevTriggerKeyRef.current !== selectorTriggerKey) {
      prevTriggerKeyRef.current = selectorTriggerKey;
      setSelectorOpen(true);
    }
  }, [selectorTriggerKey]);

  const selectedHospital = useMemo(
    () =>
      selectedHospitalId
        ? hospitals.find((h) => h.id === selectedHospitalId) || null
        : null,
    [hospitals, selectedHospitalId]
  );

  const fetchHospitalReportRecords = useCallback(async (hospitalId: string, silent = false) => {
    const seq = ++requestSeqRef.current;
    if (!silent) {
      setFetchingReport(true);
    }
    setFetchError('');
    try {
      const params = new URLSearchParams({ hospitalId });
      const res = await apiFetch(`/api/reports?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to load hospital reports');
      }
      const data = (await res.json()) as Appointment[];
      if (seq !== requestSeqRef.current) return;
      const strictlyScoped = Array.isArray(data)
        ? data.filter((a) => a.hospitalId === hospitalId)
        : [];
      setLiveAppointmentsByHospital({
        hospitalId,
        records: strictlyScoped,
      });
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      if (!silent) {
        setFetchError(
          err instanceof Error ? err.message : 'Unable to fetch latest hospital report records.'
        );
      }
    } finally {
      if (seq === requestSeqRef.current && !silent) {
        setFetchingReport(false);
      }
    }
  }, []);

  const selectedHospitalAppointmentsSignature = useMemo(() => {
    if (!selectedHospitalId) return '';
    return appointments
      .filter((a) => a.hospitalId === selectedHospitalId)
      .map(
        (a) =>
          `${a.id}:${a.status}:${a.confirmationStatus || ''}:${a.appointmentDate}:${a.finalSurgeryAmount ?? ''}:${a.packageAmount ?? ''}:${a.leadStatus || ''}:${a.statusHistory?.length ?? 0}`
      )
      .join('|');
  }, [appointments, selectedHospitalId]);

  const prevSignatureRef = useRef<{ hospitalId: string | null; signature: string }>({
    hospitalId: null,
    signature: '',
  });

  useEffect(() => {
    if (!selectedHospitalId) {
      prevSignatureRef.current = { hospitalId: null, signature: '' };
      return;
    }
    if (prevSignatureRef.current.hospitalId !== selectedHospitalId) {
      prevSignatureRef.current = {
        hospitalId: selectedHospitalId,
        signature: selectedHospitalAppointmentsSignature,
      };
      return;
    }
    if (prevSignatureRef.current.signature !== selectedHospitalAppointmentsSignature) {
      prevSignatureRef.current.signature = selectedHospitalAppointmentsSignature;
      void fetchHospitalReportRecords(selectedHospitalId, true);
    }
  }, [selectedHospitalId, selectedHospitalAppointmentsSignature, fetchHospitalReportRecords]);

  const handleConfirmHospital = (hospitalId: string) => {
    setSelectedHospitalId(hospitalId);
    setSelectorOpen(false);
    setLiveAppointmentsByHospital(null);
    void fetchHospitalReportRecords(hospitalId);
  };

  const handleRefreshHospitalReport = useCallback(async () => {
    if (!selectedHospitalId) return;
    await fetchHospitalReportRecords(selectedHospitalId);
    if (onRefreshData) {
      await onRefreshData();
    }
  }, [selectedHospitalId, fetchHospitalReportRecords, onRefreshData]);

  // Strictly scope appointments, doctors, and patients to selectedHospital.id
  const scopedAppointments = useMemo(() => {
    if (!selectedHospital) return [];
    const base =
      liveAppointmentsByHospital && liveAppointmentsByHospital.hospitalId === selectedHospital.id
        ? liveAppointmentsByHospital.records
        : appointments;
    return base.filter((a) => a.hospitalId === selectedHospital.id);
  }, [selectedHospital, liveAppointmentsByHospital, appointments]);

  const hospitalDoctors = useMemo(
    () =>
      selectedHospital
        ? doctors.filter((d) => d.hospitalId === selectedHospital.id)
        : [],
    [doctors, selectedHospital]
  );

  const hospitalPatients = useMemo(() => {
    if (!selectedHospital) return [];
    const ids = new Set(scopedAppointments.map((a) => a.patientId));
    const mobiles = new Set(
      scopedAppointments
        .map((a) => String(a.patientMobile || '').trim().toLowerCase())
        .filter(Boolean)
    );
    return patients.filter(
      (p) =>
        p.hospitalId === selectedHospital.id ||
        ids.has(p.patientId) ||
        (p.mobile && mobiles.has(String(p.mobile).trim().toLowerCase()))
    );
  }, [patients, scopedAppointments, selectedHospital]);

  return (
    <div className="space-y-5">
      {!selectedHospital ? (
        <div
          data-testid="master-admin-reports-empty"
          className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-8 sm:p-12 text-center max-w-xl mx-auto my-6 space-y-4"
        >
          <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Select a Hospital to View Reports
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
              Choose a registered hospital from the popup to open its complete Dashboard Overview,
              source breakdown, online/offline revenue, and analytics reports.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => setSelectorOpen(true)}
              data-testid="select-hospital-reports-button"
              className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <Building2 className="w-4 h-4" />
              <span>Select Hospital</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5" data-testid="master-admin-hospital-report-content">
          {/* Selected Hospital Header & Switch Bar */}
          <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 sm:px-6 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    data-testid="selected-report-hospital-name"
                    className="font-display text-base sm:text-lg font-bold text-slate-900 truncate"
                  >
                    {selectedHospital.name}
                  </h2>
                  {selectedHospital.code && (
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200/80 text-blue-700 font-mono text-[11px] font-bold shrink-0">
                      {selectedHospital.code}
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wide shrink-0 ${
                      selectedHospital.status === 'active'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                        : selectedHospital.status === 'suspended'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200/80'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {selectedHospital.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1">
                  {selectedHospital.address && (
                    <span className="inline-flex items-center gap-1 truncate max-w-full">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{selectedHospital.address}</span>
                    </span>
                  )}
                  {selectedHospital.phone && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{selectedHospital.phone}</span>
                    </span>
                  )}
                  <span className="font-medium text-slate-700 tabular-nums">
                    {scopedAppointments.length}{' '}
                    {scopedAppointments.length === 1 ? 'record' : 'records'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleRefreshHospitalReport()}
                disabled={fetchingReport || loading}
                className="h-10 px-3.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${fetchingReport || loading ? 'animate-spin' : ''}`}
                />
                <span>{fetchingReport ? 'Refreshing...' : 'Refresh'}</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectorOpen(true)}
                data-testid="change-hospital-reports-button"
                className="h-10 px-4 rounded-lg text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Change Hospital</span>
              </button>
            </div>
          </div>

          {fetchError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              {fetchError}
            </div>
          )}

          {/* Selected Hospital Dashboard Overview Report */}
          <HospitalOverviewReport
            key={`overview-${selectedHospital.id}`}
            hospital={selectedHospital}
            hospitals={hospitals}
            departments={departments}
            doctors={hospitalDoctors}
            patients={hospitalPatients}
            appointments={scopedAppointments}
            allAppointmentsContext={scopedAppointments}
            currentUserRole={currentUser.role}
            showBanner={false}
            onViewAppointmentDetails={onViewAppointmentDetails}
            onAddPatientNote={onAddPatientNote}
          />

          {/* Selected Hospital Total Revenue, Workflow Stage Reports & Volume Breakdown */}
          <ReportsView
            key={`analytics-${selectedHospital.id}`}
            appointments={scopedAppointments}
            hospitals={hospitals}
            departments={departments}
            doctors={hospitalDoctors}
            patients={hospitalPatients}
            isAdmin={false}
            scopedHospitalId={selectedHospital.id}
            currentUserRole={currentUser.role}
            onExportCSV={onExportCSV}
            onRefreshData={handleRefreshHospitalReport}
            onViewDetails={onViewAppointmentDetails}
            onAddPatientNote={onAddPatientNote}
          />
        </div>
      )}

      <HospitalReportSelectorModal
        open={selectorOpen}
        hospitals={hospitals}
        initialHospitalId={selectedHospitalId}
        onConfirm={handleConfirmHospital}
        onClose={() => setSelectorOpen(false)}
      />
    </div>
  );
};
