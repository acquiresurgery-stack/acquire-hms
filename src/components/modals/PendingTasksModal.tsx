import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  ClipboardList,
  CheckCircle2,
  Search,
  Eye,
  Building2,
  Stethoscope,
  Loader2,
  StickyNote,
  Clock,
  User,
  AlertCircle,
  Phone,
  Calendar,
} from 'lucide-react';
import type { Appointment } from '../../types/hms';
import type { PendingTaskItem } from '../../utils/hmsLogic';
import {
  PENDING_ARRIVED_STATUS_OPTIONS,
  formatElapsedSince,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  paginateItems,
} from '../../utils/hmsLogic';
import { StatusBadge } from '../StatusBadge';
import { VisitTypeBadge } from '../VisitTypeBadge';
import { Pagination } from '../Pagination';
import { IconButtonWithTooltip } from '../IconButtonWithTooltip';

interface PendingTasksModalProps {
  open: boolean;
  onClose: () => void;
  tasks: PendingTaskItem[];
  disableEscape?: boolean;
  onViewDetails: (apt: Appointment) => void;
  onOpenStatusModal: (apt: Appointment, targetStatus: string) => void;
  onDirectStatusUpdate: (apt: Appointment, newStatus: string) => Promise<void> | void;
  onAddPatientNote?: (apt: Appointment) => void;
}

function getOverdueLabel(dateStr: string, timeStr: string, now: Date): string {
  const cleanDate = (dateStr || '').trim().slice(0, 10);
  const todayIso = getLocalIsoDate(now);
  if (!cleanDate) return 'Overdue';
  if (cleanDate < todayIso) {
    const d1 = new Date(cleanDate + 'T00:00:00');
    const d2 = new Date(todayIso + 'T00:00:00');
    const diffDays = Math.max(1, Math.round((d2.getTime() - d1.getTime()) / 86400000));
    if (diffDays === 1) return 'Yesterday';
    return `${diffDays}d overdue`;
  }
  if (cleanDate === todayIso) {
    const elapsed = formatElapsedSince(cleanDate, timeStr, now);
    if (elapsed.isPast && elapsed.label) {
      return elapsed.label;
    }
    return 'Overdue today';
  }
  return 'Overdue';
}

export const PendingTasksModal: React.FC<PendingTasksModalProps> = ({
  open,
  onClose,
  tasks,
  disableEscape = false,
  onViewDetails,
  onOpenStatusModal,
  onDirectStatusUpdate,
  onAddPatientNote,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  useEffect(() => {
    if (!open) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, [open]);

  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Close on Escape key only when no child modal is active on top
  useEffect(() => {
    if (!open || disableEscape) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, disableEscape, onClose]);

  const filteredTasks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter(
      (t) =>
        t.patientName.toLowerCase().includes(q) ||
        t.patientMobile.toLowerCase().includes(q) ||
        t.patientId.toLowerCase().includes(q) ||
        t.hospitalName.toLowerCase().includes(q) ||
        t.treatment.toLowerCase().includes(q) ||
        t.bookedBy.toLowerCase().includes(q) ||
        t.appointmentDate.toLowerCase().includes(q) ||
        t.appointmentTime.toLowerCase().includes(q) ||
        (t.clinicalRemarks && t.clinicalRemarks.toLowerCase().includes(q))
    );
  }, [tasks, searchTerm]);

  const paginated = useMemo(
    () => paginateItems(filteredTasks, page, pageSize),
    [filteredTasks, page, pageSize]
  );

  const handleStatusChange = async (task: PendingTaskItem, nextStatus: string) => {
    if (!nextStatus || updatingId) return;

    const option = PENDING_ARRIVED_STATUS_OPTIONS.find((opt) => opt.value === nextStatus);
    if (!option) return;

    if (option.requiresPopup) {
      onOpenStatusModal(task.appointment, option.value);
      return;
    }

    setUpdatingId(task.id);
    try {
      await onDirectStatusUpdate(task.appointment, option.value);
    } finally {
      setUpdatingId(null);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pending-tasks-modal-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 md:p-6"
    >
      <div className="relative w-full max-w-7xl bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[94vh] sm:max-h-[92vh] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 bg-linear-to-r from-amber-50/60 via-white to-blue-50/30 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-300 text-amber-600 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5 text-amber-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="pending-tasks-modal-title"
                  className="font-display text-base sm:text-xl font-bold text-slate-900 truncate"
                >
                  Pending Tasks
                </h2>
                <span
                  data-testid="pending-tasks-modal-count"
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200 tabular-nums shrink-0"
                >
                  {tasks.length} overdue scheduled
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Overdue scheduled patients from previous days and today awaiting arrival or status update
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Info Bar */}
        <div className="px-4 sm:px-6 py-2.5 sm:py-3 border-b border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="text-xs text-slate-600 flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="truncate">
              Showing overdue scheduled patients whose appointment time has passed. Update status to Arrived, No Show, or another stage.
            </span>
          </div>

          {/* Search box */}
          <div className="relative w-full sm:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search patient, mobile, hospital, remarks..."
              className="w-full h-8.5 pl-9 pr-7 text-xs bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto min-h-0 bg-slate-50/50">
          {paginated.items.length === 0 ? (
            <div className="py-16 px-4 text-center">
              <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">No Overdue Scheduled Patients</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {searchTerm
                  ? 'No overdue scheduled patients matched your search query.'
                  : 'All past scheduled appointments have been attended, marked arrived, or moved to another stage.'}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="hms-table w-full text-left border-collapse min-w-[1200px]">
                  <thead>
                    <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-700 text-xs font-semibold">
                      <th className="py-3 px-3.5 whitespace-nowrap">Patient Name</th>
                      <th className="py-3 px-3 whitespace-nowrap">Mobile Number</th>
                      <th className="py-3 px-3 whitespace-nowrap">Hospital</th>
                      <th className="py-3 px-3 whitespace-nowrap">Treatment</th>
                      <th className="py-3 px-3 whitespace-nowrap">Appointment Date & Time</th>
                      <th className="py-3 px-3 whitespace-nowrap">Booking By</th>
                      <th className="py-3 px-3 whitespace-nowrap">Current Status</th>
                      <th className="py-3 px-3 whitespace-nowrap min-w-[190px]">Clinical Remarks / Notes</th>
                      <th className="py-3 px-3.5 text-right whitespace-nowrap w-[240px]">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white text-[13px]">
                    {paginated.items.map((task) => {
                      const isRowUpdating = updatingId === task.id;
                      const overdueLabel = getOverdueLabel(task.appointmentDate, task.appointmentTime, now);

                      return (
                        <tr
                          key={task.id}
                          data-testid={`pending-task-row-${task.id}`}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          {/* 1. Patient Name */}
                          <td className="py-3 px-3.5 align-middle">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-8 h-8 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                                  task.patientName
                                )}`}
                              >
                                {getPatientInitials(task.patientName)}
                              </div>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => onViewDetails(task.appointment)}
                                  className="font-semibold text-slate-900 hover:text-blue-600 hover:underline truncate max-w-[160px] text-left cursor-pointer"
                                  title={task.patientName}
                                >
                                  {task.patientName}
                                </button>
                                <div className="text-[11px] text-slate-500 font-mono truncate max-w-[160px]">
                                  {task.patientId}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 2. Mobile Number */}
                          <td className="py-3 px-3 align-middle whitespace-nowrap font-mono text-xs text-slate-700 tabular-nums">
                            {task.patientMobile}
                          </td>

                          {/* 3. Hospital */}
                          <td className="py-3 px-3 align-middle">
                            <div
                              className="font-medium text-slate-900 max-w-[150px] truncate flex items-center gap-1.5"
                              title={task.hospitalName}
                            >
                              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{task.hospitalName}</span>
                            </div>
                          </td>

                          {/* 4. Treatment */}
                          <td className="py-3 px-3 align-middle">
                            <div
                              className="text-xs font-medium text-slate-700 max-w-[160px] truncate flex items-center gap-1.5"
                              title={task.treatment}
                            >
                              <Stethoscope className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{task.treatment}</span>
                            </div>
                          </td>

                          {/* 5. Appointment Date & Time */}
                          <td className="py-3 px-3 align-middle whitespace-nowrap tabular-nums">
                            <div className="font-medium text-slate-900 flex items-center gap-1.5">
                              <span>{task.appointmentDate}</span>
                              {task.appointmentTime && task.appointmentTime !== '—' && (
                                <span className="text-slate-500 text-xs">· {task.appointmentTime}</span>
                              )}
                            </div>
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 mt-0.5">
                              <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                              <span>{overdueLabel}</span>
                            </span>
                          </td>

                          {/* 6. Booking By / Sales Staff */}
                          <td className="py-3 px-3 align-middle">
                            <div
                              className="text-xs font-medium text-slate-700 max-w-[130px] truncate flex items-center gap-1"
                              title={task.bookedBy}
                            >
                              <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{task.bookedBy}</span>
                            </div>
                          </td>

                          {/* 7. Current Status */}
                          <td className="py-3 px-3 align-middle whitespace-nowrap">
                            <StatusBadge status={task.currentStatus} />
                          </td>

                          {/* 8. Clinical Remarks / Notes */}
                          <td className="py-3 px-3 align-middle">
                            <div className="flex items-center justify-between gap-1.5 max-w-[220px]">
                              <span
                                className="truncate text-xs text-slate-600 font-normal"
                                title={task.clinicalRemarks || 'No remarks recorded'}
                              >
                                {task.clinicalRemarks && task.clinicalRemarks !== '—'
                                  ? task.clinicalRemarks
                                  : 'No remarks recorded'}
                              </span>
                              {onAddPatientNote && (
                                <button
                                  type="button"
                                  onClick={() => onAddPatientNote(task.appointment)}
                                  title="Add note explaining why patient has not arrived"
                                  className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer shrink-0"
                                >
                                  <StickyNote className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>

                          {/* 9. Action – Update Status dropdown + actions */}
                          <td className="py-3 px-3.5 align-middle text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <div className="relative inline-flex items-center">
                                {isRowUpdating && (
                                  <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin mr-1.5" />
                                )}
                                <select
                                  aria-label={`Update Status for ${task.patientName}`}
                                  data-testid={`pending-task-status-select-${task.id}`}
                                  value=""
                                  disabled={Boolean(updatingId)}
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    if (nextVal) {
                                      void handleStatusChange(task, nextVal);
                                    }
                                  }}
                                  className="h-8 pl-2 pr-6 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-blue-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                  <option value="">
                                    {isRowUpdating ? 'Updating...' : 'Update Status'}
                                  </option>
                                  {PENDING_ARRIVED_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {onAddPatientNote && (
                                <IconButtonWithTooltip
                                  tooltip="Add Note"
                                  icon={StickyNote}
                                  variant="neutral"
                                  onClick={() => onAddPatientNote(task.appointment)}
                                />
                              )}
                              <IconButtonWithTooltip
                                tooltip="View Details"
                                icon={Eye}
                                variant="blue"
                                onClick={() => onViewDetails(task.appointment)}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards View */}
              <div className="block md:hidden divide-y divide-slate-200">
                {paginated.items.map((task) => {
                  const isRowUpdating = updatingId === task.id;
                  const overdueLabel = getOverdueLabel(task.appointmentDate, task.appointmentTime, now);

                  return (
                    <div
                      key={task.id}
                      data-testid={`pending-task-mobile-card-${task.id}`}
                      className="p-3.5 space-y-3 bg-white"
                    >
                      {/* Top Header Row */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                              task.patientName
                            )}`}
                          >
                            {getPatientInitials(task.patientName)}
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onViewDetails(task.appointment)}
                              className="font-bold text-slate-900 text-left hover:text-blue-600 hover:underline truncate block"
                            >
                              {task.patientName}
                            </button>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {task.patientId} · {task.patientMobile}
                            </div>
                          </div>
                        </div>
                        <StatusBadge status={task.currentStatus} />
                      </div>

                      {/* Info Grid */}
                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                        <div>
                          <span className="text-slate-400 block text-[10px]">Hospital</span>
                          <span className="font-medium text-slate-800 truncate block">
                            {task.hospitalName}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Treatment</span>
                          <span className="font-medium text-slate-800 truncate block">
                            {task.treatment}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Schedule</span>
                          <span className="font-medium text-slate-800 tabular-nums">
                            {task.appointmentDate}
                            {task.appointmentTime && task.appointmentTime !== '—' && (
                              <span> · {task.appointmentTime}</span>
                            )}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block text-[10px]">Overdue Timing</span>
                          <span className="font-bold text-amber-700">{overdueLabel}</span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-400 block text-[10px]">Booking By / Sales Staff</span>
                          <span className="font-medium text-slate-800">{task.bookedBy}</span>
                        </div>
                      </div>

                      {/* Clinical Remarks / Notes Block */}
                      <div className="p-2.5 bg-amber-50/50 border border-amber-200/60 rounded-lg flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-bold text-amber-900 block uppercase tracking-wider">
                            Clinical Remarks / Notes
                          </span>
                          <p className="text-slate-700 text-xs mt-0.5 line-clamp-2">
                            {task.clinicalRemarks && task.clinicalRemarks !== '—'
                              ? task.clinicalRemarks
                              : 'No remarks recorded yet.'}
                          </p>
                        </div>
                        {onAddPatientNote && (
                          <button
                            type="button"
                            onClick={() => onAddPatientNote(task.appointment)}
                            className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-white border border-blue-200 rounded-md hover:bg-blue-50 cursor-pointer shrink-0 flex items-center gap-1 shadow-2xs"
                          >
                            <StickyNote className="w-3 h-3 text-blue-600" />
                            <span>Add Note</span>
                          </button>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1 border-t border-slate-100">
                        <div className="relative flex-1">
                          <select
                            aria-label={`Update Status for ${task.patientName}`}
                            value=""
                            disabled={Boolean(updatingId)}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              if (nextVal) {
                                void handleStatusChange(task, nextVal);
                              }
                            }}
                            className="w-full h-9 pl-2.5 pr-8 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:border-blue-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 cursor-pointer disabled:opacity-60"
                          >
                            <option value="">
                              {isRowUpdating ? 'Updating status...' : 'Update Status...'}
                            </option>
                            {PENDING_ARRIVED_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          {onAddPatientNote && (
                            <button
                              type="button"
                              onClick={() => onAddPatientNote(task.appointment)}
                              className="flex-1 sm:flex-initial h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              <StickyNote className="w-3.5 h-3.5 text-slate-500" />
                              <span>Add Note</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onViewDetails(task.appointment)}
                            className="flex-1 sm:flex-initial h-9 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Details</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer / Pagination */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500">
            Showing <span className="font-semibold text-slate-700">{filteredTasks.length}</span> of{' '}
            <span className="font-semibold text-slate-700">{tasks.length}</span> overdue scheduled patients
          </div>

          <Pagination
            currentPage={paginated.currentPage}
            totalPages={paginated.totalPages}
            totalItems={paginated.totalItems}
            startIndex={paginated.startIndex}
            endIndex={paginated.endIndex}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      </div>
    </div>
  );
};
