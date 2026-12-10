import React, { useMemo, useState } from 'react';
import {
  X,
  ClipboardList,
  CheckCircle2,
  Search,
  Eye,
  Building2,
  Tag,
  Stethoscope,
  Loader2,
  StickyNote,
} from 'lucide-react';
import type { Appointment } from '../../types/hms';
import type { PendingTaskItem } from '../../utils/hmsLogic';
import {
  PENDING_ARRIVED_STATUS_OPTIONS,
  getPatientAvatarClasses,
  getPatientInitials,
  paginateItems,
} from '../../utils/hmsLogic';
import { StatusBadge } from '../StatusBadge';
import { VisitTypeBadge } from '../VisitTypeBadge';
import { Pagination } from '../Pagination';
import { IconButtonWithTooltip } from '../IconButtonWithTooltip';
import { ActionMenu } from '../ActionMenu';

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
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Close on Escape key only when no child modal is active on top
  React.useEffect(() => {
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
        t.source.toLowerCase().includes(q) ||
        t.visitType.toLowerCase().includes(q) ||
        t.bookedBy.toLowerCase().includes(q) ||
        t.appointmentDate.toLowerCase().includes(q)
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
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 md:p-6"
    >
      <div className="relative w-full max-w-7xl bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-linear-to-r from-slate-50 via-white to-blue-50/30 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-300 text-amber-600 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5 text-amber-600" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h2
                  id="pending-tasks-modal-title"
                  className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate"
                >
                  Pending Tasks
                </h2>
                <span
                  data-testid="pending-tasks-modal-count"
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200 tabular-nums"
                >
                  {tasks.length} arrived awaiting update
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Arrived patients awaiting their next clinical workflow status update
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
        <div className="px-5 sm:px-6 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600">
            Showing patients with current status{' '}
            <span className="font-semibold text-emerald-700">Arrived</span>. Selecting a next
            status saves immediately or opens its required details popup.
          </div>

          {/* Search box */}
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search patient, mobile, treatment, source..."
              className="w-full h-8.5 pl-9 pr-7 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors"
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

        {/* Table Content */}
        <div className="flex-1 overflow-y-auto min-h-0 bg-slate-50/50">
          {paginated.items.length === 0 ? (
            <div className="py-16 px-4 text-center">
              <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">No Pending Workflow Updates</p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                {searchTerm
                  ? 'No arrived patients matched your current search query.'
                  : 'All arrived patients have already been updated to their next workflow status.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="hms-table w-full text-left border-collapse min-w-[1160px]">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-700 text-xs font-semibold">
                    <th className="py-3 px-3.5 whitespace-nowrap">Patient Name</th>
                    <th className="py-3 px-3 whitespace-nowrap">Mobile Number</th>
                    <th className="py-3 px-3 whitespace-nowrap">Hospital</th>
                    <th className="py-3 px-3 whitespace-nowrap">Treatment</th>
                    <th className="py-3 px-3 whitespace-nowrap">Appointment Date</th>
                    <th className="py-3 px-3 whitespace-nowrap">Source</th>
                    <th className="py-3 px-3 whitespace-nowrap">Visit Type</th>
                    <th className="py-3 px-3 whitespace-nowrap">Booking By</th>
                    <th className="py-3 px-3 whitespace-nowrap">Current Status</th>
                    <th className="py-3 px-3.5 text-right whitespace-nowrap w-[230px]">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white text-[13px]">
                  {paginated.items.map((task) => {
                    const isRowUpdating = updatingId === task.id;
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
                              <div
                                className="font-semibold text-slate-900 truncate max-w-[160px]"
                                title={task.patientName}
                              >
                                {task.patientName}
                              </div>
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

                        {/* 5. Appointment Date */}
                        <td className="py-3 px-3 align-middle whitespace-nowrap tabular-nums">
                          <div className="font-medium text-slate-900">{task.appointmentDate}</div>
                          {task.appointmentTime && task.appointmentTime !== '—' && (
                            <div className="text-[11px] text-slate-500">{task.appointmentTime}</div>
                          )}
                        </td>

                        {/* 6. Source */}
                        <td className="py-3 px-3 align-middle whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-medium">
                            <Tag className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{task.source}</span>
                          </span>
                        </td>

                        {/* 7. Visit Type */}
                        <td className="py-3 px-3 align-middle whitespace-nowrap">
                          <VisitTypeBadge visitType={task.visitType} />
                        </td>

                        {/* 8. Booking By */}
                        <td className="py-3 px-3 align-middle">
                          <div
                            className="text-xs font-medium text-slate-700 max-w-[130px] truncate"
                            title={task.bookedBy}
                          >
                            {task.bookedBy}
                          </div>
                        </td>

                        {/* 9. Current Status */}
                        <td className="py-3 px-3 align-middle whitespace-nowrap">
                          <StatusBadge status={task.currentStatus} />
                        </td>

                        {/* 10. Action – Update Status dropdown */}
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
                                className="h-8 pl-2.5 pr-7 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-blue-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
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

                            <IconButtonWithTooltip
                              tooltip="View Details"
                              icon={Eye}
                              variant="blue"
                              onClick={() => onViewDetails(task.appointment)}
                            />
                            {onAddPatientNote && (
                              <ActionMenu
                                ariaLabel={`More actions for ${task.patientName}`}
                                items={[
                                  {
                                    label: 'Add Note',
                                    icon: StickyNote,
                                    onClick: () => onAddPatientNote(task.appointment),
                                  },
                                  {
                                    label: 'View Details',
                                    icon: Eye,
                                    onClick: () => onViewDetails(task.appointment),
                                  },
                                ]}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer / Pagination */}
        <div className="px-5 sm:px-6 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500">
            Showing <span className="font-semibold text-slate-700">{filteredTasks.length}</span> of{' '}
            <span className="font-semibold text-slate-700">{tasks.length}</span> arrived patients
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
