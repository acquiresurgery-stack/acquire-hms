import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, Lock, RotateCcw, Search, Stethoscope, StickyNote, X } from 'lucide-react';
import type { Appointment, Hospital, Patient, UserRole } from '../../types/hms';
import {
  applyTreatmentReportPopupFilters,
  computeCompletedSurgeryRevenue,
  formatBookedByDisplay,
  formatCurrency,
  getActualAppointmentStatus,
  getAppointmentVisitType,
  getCompletedSurgeryRevenueAmount,
  getPatientAvatarClasses,
  getPatientInitials,
  paginateItems,
  resolveAppointmentTreatmentName,
  resolveRecordSource,
  type TreatmentMetricFilter,
} from '../../utils/hmsLogic';
import { Pagination } from '../Pagination';
import { SearchableSelect } from '../SearchableSelect';
import { StatusBadge } from '../StatusBadge';
import { UnifiedFilterPanel } from '../UnifiedFilterPanel';
import { VisitTypeBadge } from '../VisitTypeBadge';
import { ActionMenu } from '../ActionMenu';

const METRIC_FILTER_LABELS: Record<TreatmentMetricFilter, string> = {
  all: 'All Workflow Stages',
  scheduled: 'Total Scheduled',
  arrived: 'Total Arrived',
  surgery_recommended: 'Total Surgery Recommended',
  package_proposal: 'Total Package Proposal',
  surgery_scheduled: 'Total Surgery Scheduled',
  surgery_completed: 'Total Surgery Completed',
};

interface TreatmentReportModalProps {
  open: boolean;
  treatmentName: string;
  department?: string;
  records: Appointment[];
  allAppointments: Appointment[];
  patients: Patient[];
  hospitals: Hospital[];
  scopedHospitalId?: string;
  currentUserRole: UserRole;
  initialMetricFilter?: TreatmentMetricFilter;
  activeDateRangeLabel?: string;
  onClose: () => void;
  onViewDetails?: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
}

export const TreatmentReportModal: React.FC<TreatmentReportModalProps> = ({
  open,
  treatmentName,
  department,
  records,
  allAppointments,
  patients,
  hospitals,
  scopedHospitalId,
  currentUserRole,
  initialMetricFilter = 'all',
  activeDateRangeLabel,
  onClose,
  onViewDetails,
  onAddPatientNote,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [metricFilter, setMetricFilter] = useState<TreatmentMetricFilter>(initialMetricFilter);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Unified Filter Panel draft state
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftMetricFilter, setDraftMetricFilter] =
    useState<TreatmentMetricFilter>(initialMetricFilter);
  const [draftStartDate, setDraftStartDate] = useState('');
  const [draftEndDate, setDraftEndDate] = useState('');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Lock the selected treatment and reset additional popup filters on open / selection change
  useEffect(() => {
    if (!open) {
      setFilterPanelOpen(false);
      return;
    }
    setSearchTerm('');
    setMetricFilter(initialMetricFilter);
    setStartDate('');
    setEndDate('');

    setDraftMetricFilter(initialMetricFilter);
    setDraftStartDate('');
    setDraftEndDate('');
    setCurrentPage(1);
  }, [open, treatmentName, initialMetricFilter]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !filterPanelOpen) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, filterPanelOpen, onClose]);

  const filteredAppointments = useMemo(() => {
    const matched = applyTreatmentReportPopupFilters(records, {
      metricFilter,
      searchTerm,
      startDate,
      endDate,
      scopedHospitalId,
      viewerRole: currentUserRole,
      allAppointments,
      patients,
      hospitals,
    });

    return [...matched].sort((a, b) => {
      const dateCmp = String(b.appointmentDate || '').localeCompare(String(a.appointmentDate || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }, [
    records,
    metricFilter,
    searchTerm,
    startDate,
    endDate,
    scopedHospitalId,
    currentUserRole,
    allAppointments,
    patients,
    hospitals,
  ]);

  const completedRevenueSummary = useMemo(
    () => computeCompletedSurgeryRevenue(filteredAppointments),
    [filteredAppointments]
  );

  const paginated = useMemo(
    () => paginateItems(filteredAppointments, currentPage, pageSize),
    [filteredAppointments, currentPage, pageSize]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, metricFilter, startDate, endDate]);

  if (!open) return null;

  const activeAdditionalFilterCount =
    (metricFilter !== 'all' ? 1 : 0) +
    (startDate !== '' ? 1 : 0) +
    (endDate !== '' ? 1 : 0);

  const hasAnyAdditionalFilter = activeAdditionalFilterCount > 0 || searchTerm.trim() !== '';

  const additionalDateRangeLabel =
    startDate && endDate
      ? `${startDate} to ${endDate}`
      : startDate
        ? `From ${startDate}`
        : endDate
          ? `Until ${endDate}`
          : '';

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftMetricFilter(metricFilter);
      setDraftStartDate(startDate);
      setDraftEndDate(endDate);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    let nextStart = draftStartDate;
    let nextEnd = draftEndDate;
    if (nextStart && nextEnd && nextStart > nextEnd) {
      [nextStart, nextEnd] = [nextEnd, nextStart];
    }
    setMetricFilter(draftMetricFilter);
    setStartDate(nextStart);
    setEndDate(nextEnd);
    setDraftStartDate(nextStart);
    setDraftEndDate(nextEnd);
  };

  // Clears only additional filters; keeps the selected treatment filter active
  const handleClearAdditionalFilters = () => {
    setSearchTerm('');
    setMetricFilter('all');
    setStartDate('');
    setEndDate('');
    setDraftMetricFilter('all');
    setDraftStartDate('');
    setDraftEndDate('');
  };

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
        aria-labelledby="treatment-report-modal-title"
        data-testid="treatment-report-modal"
        className="w-full max-w-[1140px] max-h-[92vh] bg-white border border-slate-200 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/75 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="treatment-report-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-tight truncate"
              >
                {treatmentName}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 text-xs text-slate-500">
                <span
                  data-testid="treatment-modal-locked-filter"
                  className="inline-flex items-center gap-1 font-semibold text-blue-700"
                >
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Treatment Filter: {treatmentName}</span>
                </span>
                {department && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{department}</span>
                  </>
                )}
                {metricFilter !== 'all' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-700">
                      Stage: {METRIC_FILTER_LABELS[metricFilter]}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span
                  data-testid="treatment-modal-record-count"
                  className="tabular-nums font-semibold text-slate-800"
                >
                  {filteredAppointments.length}{' '}
                  {filteredAppointments.length === 1 ? 'record' : 'records'}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  data-testid="treatment-modal-completed-revenue"
                  className="tabular-nums font-semibold text-emerald-700"
                >
                  Revenue: {formatCurrency(completedRevenueSummary.totalRevenue)}
                </span>
                {activeDateRangeLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums text-slate-600">
                      Overview Range: {activeDateRangeLabel}
                    </span>
                  </>
                )}
                {additionalDateRangeLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums text-blue-700 font-medium">
                      Popup Filter: {additionalDateRangeLabel}
                    </span>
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
              placeholder="Search patient, mobile, booked by, source..."
              aria-label="Search treatment records"
              className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasAnyAdditionalFilter && (
              <button
                type="button"
                onClick={handleClearAdditionalFilters}
                data-testid="treatment-modal-clear-filters"
                className="h-10 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Filter</span>
              </button>
            )}

            <UnifiedFilterPanel
              open={filterPanelOpen}
              onToggle={handleToggleFilterPanel}
              onClose={() => setFilterPanelOpen(false)}
              onApply={handleApplyFilters}
              onReset={handleClearAdditionalFilters}
              activeCount={activeAdditionalFilterCount}
              title={`Filter ${treatmentName} Records`}
              subtitle="Selected treatment remains active when clearing additional filters"
              applyLabel="Apply Filter"
              resetLabel="Clear Filter"
              panelWidth={460}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Workflow Stage
                  </label>
                  <SearchableSelect
                    ariaLabel="Workflow Stage"
                    searchable={false}
                    value={draftMetricFilter}
                    onChange={(val) => setDraftMetricFilter(val as TreatmentMetricFilter)}
                    options={[
                      { value: 'all', label: 'All Workflow Stages' },
                      { value: 'scheduled', label: 'Total Scheduled (Never Arrived)' },
                      { value: 'arrived', label: 'Total Arrived (All Post-Arrival)' },
                      { value: 'surgery_recommended', label: 'Total Surgery Recommended' },
                      { value: 'package_proposal', label: 'Total Package Proposal' },
                      { value: 'surgery_scheduled', label: 'Total Surgery Scheduled' },
                      { value: 'surgery_completed', label: 'Total Surgery Completed' },
                    ]}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="treatment-modal-start-date"
                    className="block text-xs font-bold text-slate-700"
                  >
                    Start Date
                  </label>
                  <input
                    id="treatment-modal-start-date"
                    type="date"
                    value={draftStartDate}
                    onChange={(e) => setDraftStartDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="treatment-modal-end-date"
                    className="block text-xs font-bold text-slate-700"
                  >
                    End Date
                  </label>
                  <input
                    id="treatment-modal-end-date"
                    type="date"
                    value={draftEndDate}
                    onChange={(e) => setDraftEndDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
              </div>
            </UnifiedFilterPanel>

            <button
              type="button"
              onClick={onClose}
              className="h-10 inline-flex items-center gap-1.5 px-4 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {/* Table Content */}
        <div className="flex-1 min-h-0 overflow-auto">
          <div className="hms-table-wrap">
            <table className="hms-table w-full text-left border-collapse min-w-[940px]">
              <thead>
                <tr>
                  <th className="py-3.5 px-4 sm:px-5 whitespace-nowrap">Patient Name</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Mobile Number</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Booked By</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Treatment</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Source</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Visit Type</th>
                  <th className="py-3.5 px-4 whitespace-nowrap">Workflow Status</th>
                  <th className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap">
                    Surgery Amount
                  </th>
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
                      className="py-14 px-6 text-center"
                    >
                      <div className="max-w-sm mx-auto space-y-2">
                        <p className="font-display text-sm font-bold text-slate-800">
                          No matching records for {treatmentName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {hasAnyAdditionalFilter
                            ? 'No patient visits match your current stage or date filter.'
                            : 'No appointments have been recorded for this treatment in the active date range.'}
                        </p>
                        {hasAnyAdditionalFilter && (
                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={handleClearAdditionalFilters}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Clear Filter</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginated.items.map((apt) => {
                    const normMob = String(apt.patientMobile || '').trim().toLowerCase();
                    const linkedPat =
                      patients.find(
                        (p) =>
                          (apt.patientId &&
                            (p.patientId === apt.patientId || p.caseNumber === apt.patientId)) ||
                          (normMob && String(p.mobile || '').trim().toLowerCase() === normMob)
                      ) || null;
                    const visitType = getAppointmentVisitType(apt, allAppointments, linkedPat);
                    const actualStatus =
                      apt.status === 'Not Arrived'
                        ? 'Not Arrived'
                        : getActualAppointmentStatus(apt);
                    const bookedBy = formatBookedByDisplay(
                      apt,
                      allAppointments,
                      hospitals,
                      linkedPat,
                      currentUserRole
                    );
                    const resolvedTreatment = resolveAppointmentTreatmentName(apt, linkedPat);
                    const completedSurgeryAmt = getCompletedSurgeryRevenueAmount(apt);

                    return (
                      <tr
                        key={apt.id}
                        className="hover:bg-blue-50/40 transition-colors duration-150"
                      >
                        <td className="py-3.5 px-4 sm:px-5 align-middle">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                                apt.patientName
                              )}`}
                            >
                              {getPatientInitials(apt.patientName)}
                            </div>
                            <div className="min-w-0">
                              <div className="font-display text-[13.5px] font-bold text-slate-900 whitespace-nowrap">
                                {apt.patientName}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {apt.appointmentDate} · {apt.appointmentTime}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-700 tabular-nums whitespace-nowrap">
                          {apt.patientMobile || '—'}
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-700 font-medium whitespace-nowrap">
                          {bookedBy}
                        </td>
                        <td
                          className="py-3.5 px-4 align-middle text-slate-800 font-semibold max-w-[200px] truncate"
                          title={resolvedTreatment}
                        >
                          {resolvedTreatment}
                        </td>
                        <td className="py-3.5 px-4 align-middle text-slate-600 whitespace-nowrap">
                          {resolveRecordSource(apt, linkedPat, allAppointments)}
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <VisitTypeBadge visitType={visitType} />
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <StatusBadge status={actualStatus} />
                        </td>
                        <td className="py-3.5 px-4 sm:px-5 align-middle text-right tabular-nums font-semibold whitespace-nowrap">
                          {completedSurgeryAmt !== null ? (
                            <span className="text-emerald-700">
                              {formatCurrency(completedSurgeryAmt)}
                            </span>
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
