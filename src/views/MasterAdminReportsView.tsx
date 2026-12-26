import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Download,
  FileSpreadsheet,
  MapPin,
  Phone,
  Printer,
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
import {
  findPatientForAppointment,
  formatAppointmentsExcelHTML,
  formatCurrency,
  getActualAppointmentStatus,
  resolvePatientTreatmentDisease,
} from '../utils/hmsLogic';
import { HospitalOverviewReport } from '../components/HospitalOverviewReport';
import { SearchableSelect } from '../components/SearchableSelect';
import { HospitalReportSelectorModal } from '../components/modals/HospitalReportSelectorModal';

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
  const [filteredOverviewState, setFilteredOverviewState] = useState<{
    hospitalId: string;
    records: Appointment[];
    dateRangeLabel?: string;
  } | null>(null);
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

  const hospitalOptions = useMemo(
    () =>
      [...hospitals]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((h) => ({
          value: h.id,
          label: h.name,
          sublabel: [h.code, h.address].filter(Boolean).join(' · '),
        })),
    [hospitals]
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
      const trimmedTargetHospitalId = String(hospitalId || '').trim();
      const strictlyScoped = Array.isArray(data)
        ? data.filter((a) => String(a.hospitalId || '').trim() === trimmedTargetHospitalId)
        : [];
      setLiveAppointmentsByHospital({
        hospitalId: trimmedTargetHospitalId,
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
    const targetId = String(selectedHospitalId).trim();
    return appointments
      .filter((a) => String(a.hospitalId || '').trim() === targetId)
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
    setFilteredOverviewState(null);
    void fetchHospitalReportRecords(hospitalId);
  };

  const handleFilteredAppointmentsChange = useCallback(
    (filtered: Appointment[], dateRangeLabel?: string) => {
      if (!selectedHospitalId) return;
      const targetId = String(selectedHospitalId).trim();
      setFilteredOverviewState({
        hospitalId: targetId,
        records: filtered.filter((a) => String(a.hospitalId || '').trim() === targetId),
        dateRangeLabel,
      });
    },
    [selectedHospitalId]
  );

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
    const targetId = String(selectedHospital.id || '').trim();
    const base =
      liveAppointmentsByHospital &&
      String(liveAppointmentsByHospital.hospitalId || '').trim() === targetId
        ? liveAppointmentsByHospital.records
        : appointments;
    return base.filter((a) => String(a.hospitalId || '').trim() === targetId);
  }, [selectedHospital, liveAppointmentsByHospital, appointments]);

  const hospitalDoctors = useMemo(
    () =>
      selectedHospital
        ? doctors.filter(
            (d) => String(d.hospitalId || '').trim() === String(selectedHospital.id || '').trim()
          )
        : [],
    [doctors, selectedHospital]
  );

  const hospitalPatients = useMemo(() => {
    if (!selectedHospital) return [];
    const targetId = String(selectedHospital.id || '').trim();
    const ids = new Set(scopedAppointments.map((a) => a.patientId));
    const mobiles = new Set(
      scopedAppointments
        .map((a) => String(a.patientMobile || '').trim().toLowerCase())
        .filter(Boolean)
    );
    return patients.filter(
      (p) =>
        String(p.hospitalId || '').trim() === targetId ||
        ids.has(p.patientId) ||
        (p.mobile && mobiles.has(String(p.mobile).trim().toLowerCase()))
    );
  }, [patients, scopedAppointments, selectedHospital]);

  const exportRecords = useMemo(() => {
    if (!selectedHospital) return [];
    if (filteredOverviewState && filteredOverviewState.hospitalId === selectedHospital.id) {
      return filteredOverviewState.records;
    }
    return scopedAppointments;
  }, [selectedHospital, filteredOverviewState, scopedAppointments]);

  const activeDateRangeLabel =
    selectedHospital && filteredOverviewState?.hospitalId === selectedHospital.id
      ? filteredOverviewState.dateRangeLabel
      : undefined;

  const handleExportExcel = useCallback(() => {
    if (!selectedHospital || exportRecords.length === 0) return;
    const html = formatAppointmentsExcelHTML(
      exportRecords,
      hospitals,
      hospitalPatients,
      `${selectedHospital.name} — Report`
    );
    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeHospName = selectedHospital.name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_|_$/g, '');
    link.download = `Acquire_HMS_${safeHospName || 'Report'}_${new Date().toISOString().split('T')[0]}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [selectedHospital, exportRecords, hospitals, hospitalPatients]);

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
              Choose a registered hospital to open its Hospital Overview, Revenue, Source-Wise,
              and Treatment-Wise reports.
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
          <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 sm:px-6 sm:py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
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
                    {exportRecords.length}{' '}
                    {exportRecords.length === 1 ? 'record' : 'records'}
                  </span>
                  {activeDateRangeLabel && (
                    <span className="font-medium text-blue-700 tabular-nums">
                      ({activeDateRangeLabel})
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="w-full sm:w-56">
                <SearchableSelect
                  searchable={true}
                  ariaLabel="Switch Hospital"
                  placeholder="Select hospital..."
                  searchPlaceholder="Search hospital..."
                  options={hospitalOptions}
                  value={selectedHospital.id}
                  onChange={(nextId) => {
                    if (nextId && nextId !== selectedHospital.id) {
                      handleConfirmHospital(nextId);
                    }
                  }}
                />
              </div>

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
                onClick={handleExportExcel}
                disabled={fetchingReport || exportRecords.length === 0}
                data-testid="master-admin-export-excel-button"
                className="h-10 px-3.5 rounded-lg text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 hover:bg-teal-100 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>

              <button
                type="button"
                onClick={() => onExportCSV(exportRecords)}
                disabled={fetchingReport || exportRecords.length === 0}
                data-testid="master-admin-export-csv-button"
                className="h-10 px-3.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                disabled={fetchingReport}
                data-testid="master-admin-print-pdf-button"
                className="h-10 px-3.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / PDF</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectorOpen(true)}
                data-testid="change-hospital-reports-button"
                className="h-10 px-3.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer whitespace-nowrap"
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

          {/* Selected Hospital Dashboard Overview Report — Exact parity with Hospital Admin */}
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
            exactStatusMetrics={true}
            onViewAppointmentDetails={onViewAppointmentDetails}
            onAddPatientNote={onAddPatientNote}
            onFilteredAppointmentsChange={handleFilteredAppointmentsChange}
          />

          {/* Print / PDF Patient Details Table including Treatment / Disease */}
          {exportRecords.length > 0 && (
            <section className="hidden print:block pt-4 space-y-2 break-before-page">
              <div className="flex items-baseline justify-between border-b border-slate-300 pb-1.5">
                <h3 className="text-sm font-bold text-slate-900">
                  Patient Report — {selectedHospital.name}
                </h3>
                <span className="text-[11px] text-slate-600 tabular-nums">
                  {exportRecords.length} {exportRecords.length === 1 ? 'record' : 'records'}
                  {activeDateRangeLabel ? ` · ${activeDateRangeLabel}` : ''}
                </span>
              </div>
              <table className="w-full text-left border-collapse text-[10px]">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2 py-1 font-bold">Patient ID</th>
                    <th className="border border-slate-300 px-2 py-1 font-bold">Patient Name</th>
                    <th className="border border-slate-300 px-2 py-1 font-bold">Mobile</th>
                    <th className="border border-slate-300 px-2 py-1 font-bold">Treatment / Disease</th>
                    <th className="border border-slate-300 px-2 py-1 font-bold">Doctor</th>
                    <th className="border border-slate-300 px-2 py-1 font-bold">Date</th>
                    <th className="border border-slate-300 px-2 py-1 font-bold">Status</th>
                    <th className="border border-slate-300 px-2 py-1 font-bold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {exportRecords.map((apt) => {
                    const matchedPat = findPatientForAppointment(apt, hospitalPatients);
                    const treatment = resolvePatientTreatmentDisease(apt, matchedPat);
                    const amount = apt.finalSurgeryAmount ?? apt.packageAmount ?? apt.surgeryBudget;
                    return (
                      <tr key={apt.id}>
                        <td className="border border-slate-300 px-2 py-1 whitespace-nowrap">{apt.patientId || '—'}</td>
                        <td className="border border-slate-300 px-2 py-1">{apt.patientName || '—'}</td>
                        <td className="border border-slate-300 px-2 py-1 whitespace-nowrap">{apt.patientMobile || '—'}</td>
                        <td className="border border-slate-300 px-2 py-1 font-medium">{treatment || '—'}</td>
                        <td className="border border-slate-300 px-2 py-1">{apt.doctorName || '—'}</td>
                        <td className="border border-slate-300 px-2 py-1 whitespace-nowrap">{apt.appointmentDate || '—'}</td>
                        <td className="border border-slate-300 px-2 py-1 whitespace-nowrap">{getActualAppointmentStatus(apt)}</td>
                        <td className="border border-slate-300 px-2 py-1 text-right whitespace-nowrap">
                          {amount != null ? formatCurrency(amount) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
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
