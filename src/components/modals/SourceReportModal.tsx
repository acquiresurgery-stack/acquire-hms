import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Eye, Lock, RotateCcw, Search, StickyNote, X } from 'lucide-react';
import type { Appointment, Doctor, Hospital, Patient, UserRole } from '../../types/hms';
import {
  formatBookedByDisplay,
  formatCurrency,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getLeadStatus,
  getPatientAvatarClasses,
  getPatientInitials,
  getRegisteredPatientId,
  paginateItems,
  resolveRecordSource,
} from '../../utils/hmsLogic';
import { Pagination } from '../Pagination';
import { StatusBadge } from '../StatusBadge';
import { VisitTypeBadge } from '../VisitTypeBadge';
import { ActionMenu } from '../ActionMenu';

interface SourceReportModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  records: Appointment[];
  allAppointments: Appointment[];
  patients: Patient[];
  hospitals: Hospital[];
  currentUserRole: UserRole;
  activeDateRangeLabel?: string;
  isRevenueMode?: boolean;
  onClose: () => void;
  onViewDetails?: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
}

export const SourceReportModal: React.FC<SourceReportModalProps> = ({
  open,
  title,
  subtitle,
  records,
  allAppointments,
  patients,
  hospitals,
  currentUserRole,
  activeDateRangeLabel,
  isRevenueMode = false,
  onClose,
  onViewDetails,
  onAddPatientNote,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  useEffect(() => {
    if (!open) return;
    setSearchTerm('');
    setCurrentPage(1);
  }, [open, title]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const filteredAppointments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const matched = records.filter((apt) => {
      if (q) {
        const normMob = String(apt.patientMobile || '').trim().toLowerCase();
        const linkedPat =
          patients.find(
            (p) =>
              (apt.patientId && (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
              (normMob && String(p.mobile || '').trim().toLowerCase() === normMob)
          ) || null;
        const regPid = getRegisteredPatientId(apt, linkedPat, allAppointments);
        const bookedBy = formatBookedByDisplay(apt, allAppointments, hospitals, linkedPat, currentUserRole);
        const treatment = apt.surgeryName || apt.chiefComplaint || apt.department || '';
        const haystacks = [
          regPid,
          apt.patientId,
          apt.patientName,
          apt.patientMobile,
          apt.doctorName,
          apt.department,
          treatment,
          apt.bookingSource,
          bookedBy,
        ];
        if (!haystacks.some((val) => String(val || '').toLowerCase().includes(q))) {
          return false;
        }
      }
      return true;
    });

    return [...matched].sort((a, b) => {
      const dateCmp = String(b.appointmentDate || '').localeCompare(String(a.appointmentDate || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }, [records, searchTerm, patients, allAppointments, hospitals, currentUserRole]);

  const paginated = useMemo(
    () => paginateItems(filteredAppointments, currentPage, pageSize),
    [filteredAppointments, currentPage, pageSize]
  );

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-2.5 sm:p-5 bg-slate-900/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="source-report-modal-title"
        className="w-full max-w-[1100px] max-h-[92vh] bg-white border border-slate-200 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/75 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="source-report-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-tight truncate"
              >
                {title}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Filtered Records</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums font-medium text-slate-700">
                  {filteredAppointments.length} {filteredAppointments.length === 1 ? 'record' : 'records'}
                </span>
                {activeDateRangeLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums text-slate-600">Date Range: {activeDateRangeLabel}</span>
                  </>
                )}
                {subtitle && !activeDateRangeLabel && (
                  <>
                    <span aria-hidden="true" className="hidden sm:inline">·</span>
                    <span className="hidden sm:inline truncate">{subtitle}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200/80 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="relative flex-1 min-w-0 sm:max-w-[340px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search patient, mobile, doctor, treatment..."
              aria-label="Search patient records"
              className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {searchTerm.trim() !== '' && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="h-10 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Search</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="h-10 inline-flex items-center gap-1.5 px-4 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {/* Table View */}
        <div className="flex-1 min-h-0 overflow-auto">
          <div className="hms-table-wrap">
            <table className="hms-table w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr>
                  <th className="py-3.5 px-4 sm:px-5 whitespace-nowrap">Patient Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Mobile Number</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Booked By</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Treatment</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Source</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Visit Type</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Workflow Status</th>
                  <th className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap">Surgery Amount</th>
                  {(onViewDetails || onAddPatientNote) && (
                    <th className="py-3.5 px-4 text-right whitespace-nowrap w-[108px]">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="text-[13px]">
                {paginated.items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={onViewDetails || onAddPatientNote ? 9 : 8}
                      className="py-14 text-center text-xs text-slate-500"
                    >
                      No matching appointment records found.
                    </td>
                  </tr>
                ) : (
                  paginated.items.map((apt) => {
                    const normMob = String(apt.patientMobile || '').trim().toLowerCase();
                    const linkedPat =
                      patients.find(
                        (p) =>
                          (apt.patientId && (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
                          (normMob && String(p.mobile || '').trim().toLowerCase() === normMob)
                      ) || null;
                    const visitType = getAppointmentVisitType(apt, allAppointments, linkedPat);
                    const actualStatus =
                      apt.status === 'Not Arrived' ? 'Not Arrived' : getActualAppointmentStatus(apt);
                    const bookedBy = formatBookedByDisplay(apt, allAppointments, hospitals, linkedPat, currentUserRole);
                    const treatment = apt.surgeryName || apt.chiefComplaint || apt.department || '—';
                    const isCompleted = apt.status === 'Surgery Completed';
                    const surgeryAmt =
                      isCompleted && typeof apt.finalSurgeryAmount === 'number' && !Number.isNaN(apt.finalSurgeryAmount)
                        ? apt.finalSurgeryAmount
                        : null;

                    return (
                      <tr key={apt.id} className="hover:bg-blue-50/40 transition-colors duration-150">
                        <td className="py-3.5 px-4 sm:px-5 align-middle">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                                apt.patientName
                              )}`}
                            >
                              {getPatientInitials(apt.patientName)}
                            </div>
                            <div className="font-display text-[13.5px] font-bold text-slate-900 whitespace-nowrap">
                              {apt.patientName}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-700 tabular-nums whitespace-nowrap">
                          {apt.patientMobile || '—'}
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-700 font-medium whitespace-nowrap">
                          {bookedBy}
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-800 font-semibold max-w-[200px] truncate" title={treatment}>
                          {treatment}
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-600 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                            {resolveRecordSource(apt, linkedPat, allAppointments)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <VisitTypeBadge visitType={visitType} />
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <StatusBadge status={actualStatus} />
                        </td>
                        <td className="py-3.5 px-4 sm:px-5 align-middle text-right tabular-nums font-semibold whitespace-nowrap">
                          {surgeryAmt != null ? (
                            <span className="text-emerald-700">{formatCurrency(surgeryAmt)}</span>
                          ) : (
                            <span className="text-slate-400 font-normal">—</span>
                          )}
                        </td>
                        {(onViewDetails || onAddPatientNote) && (
                          <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {onViewDetails && (
                                <button
                                  type="button"
                                  onClick={() => onViewDetails(apt)}
                                  aria-label={`View details for ${apt.patientName}`}
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-blue-600 hover:border-blue-300 hover:bg-blue-50 transition-colors cursor-pointer"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                              )}
                              <ActionMenu
                                ariaLabel={`More actions for ${apt.patientName}`}
                                items={[
                                  onAddPatientNote && {
                                    label: 'Add Note',
                                    icon: StickyNote,
                                    onClick: () => onAddPatientNote(apt),
                                  },
                                  onViewDetails && {
                                    label: 'View Details',
                                    icon: Eye,
                                    onClick: () => onViewDetails(apt),
                                  },
                                ].filter(Boolean) as any[]}
                              />
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pagination */}
        <Pagination
          currentPage={paginated.currentPage}
          totalPages={paginated.totalPages}
          totalItems={paginated.totalItems}
          startIndex={paginated.startIndex}
          endIndex={paginated.endIndex}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>
    </div>,
    document.body
  );
};
