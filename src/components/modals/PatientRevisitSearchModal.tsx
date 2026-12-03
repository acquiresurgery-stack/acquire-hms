import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  Search,
  RotateCcw,
  Building2,
  Calendar,
  Clock,
  Stethoscope,
  UserCheck,
  History,
  FileText,
} from 'lucide-react';
import type { Appointment, Hospital, Patient } from '../../types/hms';
import {
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getPatientVisitType,
  resolveHospitalName,
} from '../../utils/hmsLogic';
import { StatusBadge } from '../StatusBadge';
import { VisitTypeBadge } from '../VisitTypeBadge';

interface PatientRevisitSearchModalProps {
  open: boolean;
  patients: Patient[];
  appointments: Appointment[];
  hospitals: Hospital[];
  onClose: () => void;
  onBookRevisit: (patient: Patient, sourceAppointment: Appointment | null) => void;
  onViewFullHistory?: (patient: Patient) => void;
}

interface SearchablePatientEntry {
  patient: Patient;
  appointments: Appointment[];
  latestAppointment: Appointment | null;
  visitType: 'New' | 'Revisit';
  patientIdDisplay: string;
}

export const PatientRevisitSearchModal: React.FC<PatientRevisitSearchModalProps> = ({
  open,
  patients,
  appointments,
  hospitals,
  onClose,
  onBookRevisit,
  onViewFullHistory,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) {
      setQuery('');
    }
  }, [open]);

  const entries = useMemo<SearchablePatientEntry[]>(() => {
    const byKey = new Map<string, Patient>();

    const registerPatient = (pat: Patient) => {
      const idKey = String(pat.caseNumber || pat.patientId || '').trim().toLowerCase();
      const mobKey = String(pat.mobile || '').replace(/\s+/g, '').toLowerCase();
      const key = idKey || mobKey || pat.id;
      if (!key) return;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, pat);
      } else if (pat.registrationCompleted && !existing.registrationCompleted) {
        byKey.set(key, pat);
      }
    };

    for (const p of patients) {
      registerPatient(p);
    }

    for (const apt of appointments) {
      const hasMatch = Array.from(byKey.values()).some(
        (p) =>
          (apt.patientId && (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
          (apt.patientMobile &&
            p.mobile.replace(/\s+/g, '').toLowerCase() ===
              apt.patientMobile.replace(/\s+/g, '').toLowerCase())
      );
      if (!hasMatch) {
        registerPatient({
          id: `apt-pat-${apt.id}`,
          patientId: apt.patientId || apt.id,
          name: apt.patientName,
          mobile: apt.patientMobile,
          age: apt.age ?? null,
          gender: apt.gender || '',
          address: '',
          email: '',
          bloodGroup: '',
          medicalHistory: apt.chiefComplaint || '',
          hospitalId: apt.hospitalId,
          bookedBy: apt.bookedBy,
          bookedByUserId: apt.bookedByUserId,
          originalBookedBy: apt.originalBookedBy,
          originalBookedByUserId: apt.originalBookedByUserId,
          bookedByRole: apt.bookedByRole,
          assignedDoctor: apt.doctorName,
          condition: apt.chiefComplaint,
          occupation: apt.occupation,
          hasInsurance: apt.hasInsurance,
          insuranceCompany: apt.insuranceCompany,
          createdAt: apt.createdAt,
        });
      }
    }

    return Array.from(byKey.values())
      .map((patient) => {
        const patMobileNorm = String(patient.mobile || '').replace(/\s+/g, '').toLowerCase();
        const patApts = appointments
          .filter(
            (a) =>
              (patient.patientId && a.patientId === patient.patientId) ||
              (patient.caseNumber && a.patientId === patient.caseNumber) ||
              (patMobileNorm &&
                String(a.patientMobile || '').replace(/\s+/g, '').toLowerCase() === patMobileNorm)
          )
          .sort((a, b) => {
            const d = (b.appointmentDate || '').localeCompare(a.appointmentDate || '');
            if (d !== 0) return d;
            return (b.createdAt || '').localeCompare(a.createdAt || '');
          });

        const latestAppointment = patApts[0] || null;
        const patientIdDisplay = (
          patient.caseNumber ||
          patient.patientId ||
          latestAppointment?.patientId ||
          '—'
        ).trim();

        return {
          patient,
          appointments: patApts,
          latestAppointment,
          visitType: getPatientVisitType(patient, patApts),
          patientIdDisplay,
        };
      })
      .sort((a, b) => {
        const dA = a.latestAppointment?.appointmentDate || a.patient.createdAt || '';
        const dB = b.latestAppointment?.appointmentDate || b.patient.createdAt || '';
        return dB.localeCompare(dA) || a.patient.name.localeCompare(b.patient.name);
      });
  }, [patients, appointments]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    const digitsQuery = q.replace(/\D/g, '');
    return entries.filter((entry) => {
      const haystacks = [
        entry.patientIdDisplay,
        entry.patient.patientId,
        entry.patient.caseNumber,
        entry.patient.name,
        entry.patient.mobile,
      ];
      if (haystacks.some((val) => String(val || '').toLowerCase().includes(q))) {
        return true;
      }
      if (digitsQuery.length >= 3) {
        const mobDigits = String(entry.patient.mobile || '').replace(/\D/g, '');
        if (mobDigits.includes(digitsQuery)) return true;
      }
      return false;
    });
  }, [entries, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[88] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="revisit-search-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2
              id="revisit-search-modal-title"
              className="font-display text-base sm:text-lg font-bold text-slate-900"
            >
              Search Existing Patient / Book Revisit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Search your existing patients by Patient ID, Patient Name, or Mobile Number to review
              prior hospital visits and workflow stages, then schedule a Revisit under the same
              Patient ID.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close existing patient search modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Input */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50/80 border-b border-slate-200 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by Patient ID (e.g. PID-1001), Patient Name, or Mobile Number..."
              aria-label="Search existing patients by Patient ID, Name, or Mobile Number"
              data-testid="revisit-patient-search-input"
              className="w-full h-10 pl-10 pr-9 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear patient search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2">
            <span>
              Showing <strong className="text-slate-700">{filteredEntries.length}</strong> of{' '}
              <strong className="text-slate-700">{entries.length}</strong> existing patients in your
              leads
            </span>
            <span>Revisit preserves the original Patient ID and previous appointment history</span>
          </div>
        </div>

        {/* Results */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-4 flex-1">
          {filteredEntries.length === 0 ? (
            <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/40">
              <Search className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
              <p className="text-sm font-semibold text-slate-700">
                {entries.length === 0
                  ? 'No existing patient leads found yet'
                  : 'No matching patient found'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {entries.length === 0
                  ? 'Book a new appointment first to create your patient lead record.'
                  : 'Try searching with a different Patient ID, full/partial name, or mobile digits.'}
              </p>
            </div>
          ) : (
            filteredEntries.map((entry) => {
              const { patient, appointments: patApts, latestAppointment, visitType, patientIdDisplay } =
                entry;
              const isRegistered =
                Boolean(patient.registrationCompleted) ||
                patApts.some((a) => Boolean(a.registrationCompleted));
              const regHospitalName = resolveHospitalName(
                latestAppointment?.hospitalId || patient.hospitalId,
                hospitals
              );

              return (
                <div
                  key={patient.id || patientIdDisplay}
                  data-testid={`revisit-search-card-${patientIdDisplay}`}
                  className="border border-slate-200 rounded-xl bg-white shadow-2xs overflow-hidden"
                >
                  {/* Patient Registration Header */}
                  <div className="p-4 bg-slate-50/75 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 tabular-nums">
                          {patientIdDisplay}
                        </span>
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {patient.name}
                        </h3>
                        <VisitTypeBadge visitType={visitType} />
                        {isRegistered && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <UserCheck className="w-3 h-3" />
                            Registered
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
                        <span className="font-semibold text-slate-800">{patient.mobile}</span>
                        <span>·</span>
                        <span>
                          {patient.age != null ? `${patient.age} yrs` : 'Age pending'} /{' '}
                          {patient.gender || 'Gender pending'}
                        </span>
                        <span>·</span>
                        <span>
                          Primary Hospital: <strong className="text-slate-800">{regHospitalName}</strong>
                        </span>
                        {patient.condition && (
                          <>
                            <span>·</span>
                            <span>
                              Complaint: <strong className="text-slate-800">{patient.condition}</strong>
                            </span>
                          </>
                        )}
                      </div>

                      {(patient.occupation || patient.hasInsurance) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          {patient.occupation && <span>Occupation: {patient.occupation}</span>}
                          {patient.hasInsurance && (
                            <span>
                              Insurance:{' '}
                              {patient.hasInsurance === 'Yes'
                                ? `Yes (${patient.insuranceCompany || 'Provider saved'})`
                                : 'No'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {onViewFullHistory && (
                        <button
                          type="button"
                          onClick={() => onViewFullHistory(patient)}
                          className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>Full History</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onBookRevisit(patient, latestAppointment)}
                        data-testid={`book-revisit-btn-${patientIdDisplay}`}
                        className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Book Revisit</span>
                      </button>
                    </div>
                  </div>

                  {/* Previous Hospital, Appointment & Workflow History */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        Previous Hospital & Appointment History ({patApts.length})
                      </span>
                    </div>

                    {patApts.length === 0 ? (
                      <p className="text-xs text-slate-500 italic">
                        No prior appointments linked yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {patApts.map((apt) => {
                          const hospName = resolveHospitalName(apt.hospitalId, hospitals);
                          const actualStage = getActualAppointmentStatus(apt);
                          const aptVisitType = getAppointmentVisitType(apt, patApts, patient);
                          const stageTrail = Array.isArray(apt.statusHistory)
                            ? apt.statusHistory
                                .map((h) => h.status)
                                .filter((s, i, arr) => s && arr.indexOf(s) === i)
                            : [];

                          return (
                            <div
                              key={apt.id}
                              className="p-3 rounded-lg bg-slate-50/75 border border-slate-200/80 text-xs space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 text-slate-800 font-semibold">
                                  <span className="inline-flex items-center gap-1">
                                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                                    {hospName}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <Stethoscope className="w-3.5 h-3.5 text-slate-400" />
                                    {apt.doctorName}
                                  </span>
                                  {apt.chiefComplaint && (
                                    <>
                                      <span className="text-slate-300">·</span>
                                      <span className="text-teal-800">{apt.chiefComplaint}</span>
                                    </>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <VisitTypeBadge visitType={aptVisitType} />
                                  <StatusBadge status={actualStage} />
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="w-3 h-3 text-slate-400" />
                                  {apt.appointmentDate}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  {apt.appointmentTime}
                                </span>
                                {stageTrail.length > 0 && (
                                  <span className="text-slate-500">
                                    Workflow Stages: {stageTrail.join(' → ')}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
