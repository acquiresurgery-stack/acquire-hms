import React, { useState, useEffect, useRef } from 'react';
import { AlertCircle, X, IndianRupee } from 'lucide-react';
import type { Appointment, FollowUpType, Hospital, RoleMode } from '../../types/hms';
import { FOLLOW_UP_TYPES, STATUS_LIST, SURGERY_CANCELLATION_REASONS } from '../../types/hms';
import {
  getActualAppointmentStatus,
  getLeadStatus,
  getValidNextStageStatuses,
  inferFollowUpTypeFromAppointment,
  normalizeFollowUpTime24,
  parseCurrencyInput,
  validateStatusUpdateForm,
} from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';
import { StatusBadge } from '../StatusBadge';
import { apiFetch } from '../../utils/api';

interface StatusModalProps {
  open: boolean;
  appointment: Appointment | null;
  targetStatus?: string | null;
  allowedStatuses?: string[] | null;
  role: RoleMode;
  selectedHospital: Hospital | null;
  hideArrivedOption?: boolean;
  onClose: () => void;
  onRequireRegistration?: (apt: Appointment) => void;
  onRequireRevisit?: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error', title: string, message?: string) => void;
}

const FOCUSED_POPUP_STATUSES = new Set([
  'Package Proposal',
  'Surgery Recommended',
  'Surgery Scheduled',
  'Surgery Cancelled',
  'Surgery Completed',
  'Follow Up',
  'Follow-Up',
]);

const EMPTY_STATUS_FORM = {
  status: 'Scheduled',
  followUpType: 'General Follow-up' as FollowUpType,
  remarks: '',
  followUpDate: '',
  followUpTime: '',
  surgeryDate: '',
  surgeryName: '',
  packageAmount: '',
  cancellationReason: '',
  otherCancellationReason: '',
  finalSurgeryAmount: '',
  surgeryCompletedDate: '',
};

export const StatusModal: React.FC<StatusModalProps> = ({
  open,
  appointment,
  targetStatus = null,
  allowedStatuses = null,
  role,
  selectedHospital,
  hideArrivedOption = false,
  onClose,
  onRequireRegistration,
  onRequireRevisit,
  onSuccess,
  onNotify,
}) => {
  const [form, setForm] = useState(EMPTY_STATUS_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const initializedKeyRef = useRef<string>('');
  const allowedStatusesKey = Array.isArray(allowedStatuses) ? allowedStatuses.join(',') : '';

  useEffect(() => {
    if (!open || !appointment) {
      initializedKeyRef.current = '';
      setForm(EMPTY_STATUS_FORM);
      setErrors({});
      setSubmitError(null);
      setSubmitting(false);
      return;
    }

    const initKey = `${appointment.id}::${targetStatus || ''}::${allowedStatusesKey}`;
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;

    const isChoosingNextStage = !targetStatus;
    const rawTarget = targetStatus || getActualAppointmentStatus(appointment);
    const initialStatus = isChoosingNextStage
      ? ''
      : rawTarget === 'Follow-Up'
        ? 'Follow Up'
        : rawTarget;
    const existingPkg = appointment.packageAmount ?? appointment.surgeryBudget;
    const rawCancel = (appointment.cancellationReason || '').trim();
    const isKnownCancel =
      SURGERY_CANCELLATION_REASONS.includes(rawCancel as any) &&
      rawCancel !== 'Other Reason';
    const cleanedOtherReason = rawCancel.replace(/^Other:\s*/i, '').trim();

    let initialRemarks = isChoosingNextStage ? '' : appointment.remarks || '';
    if (!isChoosingNextStage) {
      if (initialStatus === 'Package Proposal' || initialStatus === 'Surgery Scheduled') {
        initialRemarks = appointment.packageRemarks || appointment.remarks || '';
      } else if (initialStatus === 'Surgery Recommended') {
        initialRemarks = appointment.remarks || '';
      } else if (initialStatus === 'Follow Up') {
        initialRemarks =
          appointment.followUpNotes || appointment.followUpRemarks || '';
      }
    }

    setForm({
      status: initialStatus,
      followUpType: inferFollowUpTypeFromAppointment({
        status: initialStatus || rawTarget,
        followUpType: appointment.followUpType,
      }),
      remarks: initialRemarks,
      followUpDate: isChoosingNextStage
        ? ''
        : initialStatus === 'Follow Up'
          ? appointment.nextFollowUpDate || appointment.followUpDate || ''
          : appointment.followUpDate || '',
      followUpTime: isChoosingNextStage
        ? ''
        : normalizeFollowUpTime24(
            appointment.nextFollowUpTime || appointment.followUpTime || ''
          ),
      surgeryDate: appointment.surgeryDate || '',
      surgeryName: appointment.surgeryName || '',
      packageAmount: existingPkg != null ? String(existingPkg) : '',
      cancellationReason: isChoosingNextStage
        ? ''
        : rawCancel
          ? isKnownCancel
            ? rawCancel
            : 'Other Reason'
          : '',
      otherCancellationReason: isChoosingNextStage
        ? ''
        : rawCancel && !isKnownCancel && cleanedOtherReason !== 'Other Reason'
          ? cleanedOtherReason
          : '',
      finalSurgeryAmount:
        appointment.finalSurgeryAmount != null
          ? String(appointment.finalSurgeryAmount)
          : '',
      surgeryCompletedDate: appointment.surgeryCompletedDate || '',
    });
    setErrors({});
    setSubmitError(null);
    setSubmitting(false);
  }, [open, appointment, targetStatus, allowedStatusesKey, allowedStatuses]);

  if (!open || !appointment) return null;

  const currentStage = getActualAppointmentStatus(appointment);
  const effectiveNextStageOptions =
    allowedStatuses && allowedStatuses.length > 0
      ? allowedStatuses
      : getValidNextStageStatuses(
          currentStage,
          hideArrivedOption ? 'sales' : role === 'admin' ? 'admin' : 'hospital_admin'
        );
  const hasAllowedFilter = !targetStatus;
  const isFocusedStatusPopup = Boolean(targetStatus && FOCUSED_POPUP_STATUSES.has(targetStatus));
  const isPureFollowUp = form.status === 'Follow Up' || form.status === 'Follow-Up';
  const isFollowUpSurgery = form.status === 'Follow-Up Surgery';
  const isPackageProposal = form.status === 'Package Proposal';
  const isSurgeryRecommended = form.status === 'Surgery Recommended';
  const isSurgeryScheduled = form.status === 'Surgery Scheduled';
  const isSurgeryCancelled = form.status === 'Surgery Cancelled';
  const isSurgeryCompleted = form.status === 'Surgery Completed';
  const isNoShow = form.status === 'No Show';
  const isRevisit = form.status === 'Revisit';
  const isOtherCancel =
    form.cancellationReason === 'Other Reason' || form.cancellationReason === 'Other';
  const isGenericOtherStage =
    Boolean(form.status) &&
    !isPureFollowUp &&
    !isPackageProposal &&
    !isSurgeryRecommended &&
    !isSurgeryScheduled &&
    !isSurgeryCancelled &&
    !isSurgeryCompleted &&
    !isRevisit;

  const requiresArrivalRegistration =
    form.status === 'Arrived' &&
    appointment.status !== 'Arrived' &&
    !appointment.registrationCompleted &&
    Boolean(onRequireRegistration);

  const triggersRevisitFlow = isRevisit && Boolean(onRequireRevisit);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (requiresArrivalRegistration && onRequireRegistration) {
      onRequireRegistration(appointment);
      return;
    }

    if (triggersRevisitFlow && onRequireRevisit) {
      onRequireRevisit(appointment);
      return;
    }

    const finalCancellationReason = isSurgeryCancelled
      ? isOtherCancel
        ? `Other: ${form.otherCancellationReason.trim()}`
        : form.cancellationReason
      : undefined;

    const validationErrors = validateStatusUpdateForm({
      status: form.status,
      remarks: form.remarks,
      followUpDate: form.followUpDate,
      followUpTime: form.followUpTime,
      followUpNotes: isPureFollowUp ? form.remarks : undefined,
      surgeryDate: form.surgeryDate,
      surgeryName: form.surgeryName,
      packageAmount: isPackageProposal || isSurgeryScheduled ? form.packageAmount : undefined,
      surgeryBudget:
        isPackageProposal || isSurgeryScheduled ? form.packageAmount : undefined,
      cancellationReason: isSurgeryCancelled ? form.cancellationReason : undefined,
      otherCancellationReason: isSurgeryCancelled ? form.otherCancellationReason : undefined,
      finalSurgeryAmount: isSurgeryCompleted ? form.finalSurgeryAmount : undefined,
      surgeryCompletedDate: isSurgeryCompleted ? form.surgeryCompletedDate : undefined,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setSubmitError(null);
      return;
    }

    const parsedPackage = parseCurrencyInput(form.packageAmount);
    const parsedFinal = parseCurrencyInput(form.finalSurgeryAmount);

    setSubmitting(true);
    setSubmitError(null);
    try {
      const updatedBy =
        role === 'admin'
          ? 'System Admin'
          : `${selectedHospital?.name || 'Hospital'} Staff`;

      const payload: Record<string, unknown> = {
        status: isPureFollowUp ? 'Follow Up' : form.status,
        updatedBy,
        forceHistory: true,
      };

      if (isPackageProposal) {
        payload.packageAmount = parsedPackage.amount;
        payload.surgeryBudget = parsedPackage.amount;
        payload.surgeryName = form.surgeryName.trim();
        if (form.followUpDate.trim()) {
          payload.followUpDate = form.followUpDate.trim();
          payload.followUpType = form.followUpType;
        }
        payload.remarks = form.remarks.trim();
        payload.packageRemarks = form.remarks.trim();
      } else if (isSurgeryRecommended) {
        payload.surgeryName = form.surgeryName.trim();
        if (form.followUpDate.trim()) {
          payload.followUpDate = form.followUpDate.trim();
          payload.followUpType = form.followUpType;
        }
        payload.remarks = form.remarks.trim();
      } else if (isSurgeryScheduled) {
        payload.packageAmount = parsedPackage.amount;
        payload.surgeryBudget = parsedPackage.amount;
        payload.surgeryName = form.surgeryName.trim();
        payload.surgeryDate = form.surgeryDate;
        payload.remarks = form.remarks.trim();
        payload.packageRemarks = form.remarks.trim();
      } else if (isSurgeryCancelled) {
        payload.cancellationReason = finalCancellationReason;
      } else if (isSurgeryCompleted) {
        payload.finalSurgeryAmount = parsedFinal.amount;
        payload.surgeryCompletedDate = form.surgeryCompletedDate.trim();
      } else if (isPureFollowUp) {
        payload.followUpType = form.followUpType;
        payload.followUpDate = form.followUpDate.trim();
        payload.followUpTime = form.followUpTime.trim();
        payload.nextFollowUpDate = form.followUpDate.trim();
        payload.nextFollowUpTime = form.followUpTime.trim();
        payload.followUpNotes = form.remarks.trim();
        payload.followUpRemarks = form.remarks.trim();
        payload.remarks = form.remarks.trim();
      } else {
        payload.remarks = form.remarks.trim();
        if (isFollowUpSurgery && form.followUpDate.trim()) {
          payload.followUpDate = form.followUpDate.trim();
          payload.followUpType = form.followUpType;
        }
      }

      const res = await apiFetch(`/api/appointments/${appointment.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        let errMessage = 'Could not update appointment status.';
        try {
          const data = await res.json();
          if (data?.error) errMessage = data.error;
        } catch {
          // ignore parse error
        }
        throw new Error(errMessage);
      }

      onNotify(
        'success',
        isPureFollowUp ? 'Follow-Up Scheduled' : 'Status Updated',
        isSurgeryCompleted
          ? `${appointment.patientName} marked as Surgery Completed. Lead automatically closed.`
          : isSurgeryCancelled
            ? `${appointment.patientName} marked as Surgery Cancelled (${finalCancellationReason}).`
            : isPureFollowUp
              ? `${appointment.patientName} updated to Follow Up (${form.followUpDate} at ${form.followUpTime}).`
              : `${appointment.patientName} updated to ${form.status}.`
      );
      await onSuccess();
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not update appointment status.';
      setSubmitError(msg);
      onNotify('error', 'Update Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const submitButtonLabel = requiresArrivalRegistration
    ? 'Continue to Patient Registration'
    : triggersRevisitFlow
      ? 'Continue to Schedule Revisit'
      : isPureFollowUp
        ? 'Submit Follow-Up'
        : isSurgeryCancelled
          ? 'Confirm Cancellation'
          : isSurgeryCompleted
            ? 'Save & Complete Surgery'
            : isPackageProposal || isSurgeryRecommended || isSurgeryScheduled
              ? 'Submit'
              : 'Save & Update Status';

  const modalTitle = isPureFollowUp
    ? 'Schedule Follow-Up'
    : isFocusedStatusPopup
      ? form.status
      : 'Update Treatment & Status';

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2 id="status-modal-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
              {modalTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums break-words">
              {appointment.patientName} · {appointment.patientId}
              {appointment.department ? ` · ${appointment.department}` : ''}
              {!isFocusedStatusPopup && (
                <>
                  {' '}
                  · Lead:{' '}
                  <span
                    className={
                      getLeadStatus(appointment) === 'Closed'
                        ? 'font-semibold text-emerald-700'
                        : 'font-medium text-slate-700'
                    }
                  >
                    {getLeadStatus(appointment)}
                  </span>
                </>
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Current Stage:
              </span>
              <StatusBadge status={currentStage} />
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close status update modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col" noValidate>
          <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {!isFocusedStatusPopup && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {hasAllowedFilter ? 'Next Workflow Stage' : 'Workflow Status'}{' '}
                <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select appointment status"
                placeholder={hasAllowedFilter ? 'Select next stage...' : 'Select workflow status'}
                value={form.status}
                error={Boolean(errors.status)}
                onChange={(val) => {
                  setForm((prev) => {
                    const existingPkg = appointment.packageAmount ?? appointment.surgeryBudget;
                    return {
                      ...prev,
                      status: val,
                      followUpType:
                        val === 'Package Proposal'
                          ? 'Package Follow-up'
                          : val === 'Surgery Recommended' || val === 'Follow-Up Surgery'
                            ? 'Surgery Recommended Follow-up'
                            : val === 'Follow Up'
                              ? 'General Follow-up'
                              : prev.followUpType,
                      packageAmount:
                        (val === 'Package Proposal' || val === 'Surgery Scheduled') &&
                        !prev.packageAmount &&
                        existingPkg != null
                          ? String(existingPkg)
                          : prev.packageAmount,
                      surgeryName:
                        (val === 'Package Proposal' ||
                          val === 'Surgery Recommended' ||
                          val === 'Surgery Scheduled') &&
                        !prev.surgeryName &&
                        appointment.surgeryName
                          ? appointment.surgeryName
                          : prev.surgeryName,
                      surgeryDate:
                        val === 'Surgery Scheduled' && !prev.surgeryDate
                          ? appointment.surgeryDate || ''
                          : prev.surgeryDate,
                      remarks:
                        (val === 'Package Proposal' || val === 'Surgery Scheduled') &&
                        !prev.remarks &&
                        (appointment.packageRemarks || appointment.remarks)
                          ? appointment.packageRemarks || appointment.remarks || ''
                          : val === 'Follow Up' &&
                              !prev.remarks &&
                              (appointment.followUpNotes || appointment.followUpRemarks)
                            ? appointment.followUpNotes || appointment.followUpRemarks || ''
                            : prev.remarks,
                    };
                  });
                  setErrors({});
                  setSubmitError(null);
                }}
                options={
                  hasAllowedFilter
                    ? effectiveNextStageOptions.map((st) => ({
                        value: st,
                        label: st === 'Follow Up' ? 'Follow-up' : st,
                      }))
                    : STATUS_LIST.filter(
                        (st) =>
                          !hideArrivedOption ||
                          st !== 'Arrived' ||
                          appointment.status === 'Arrived'
                      ).map((st) => ({ value: st, label: st }))
                }
              />
              {errors.status && <p className="text-xs text-rose-600 mt-1">{errors.status}</p>}
            </div>
          )}

          {requiresArrivalRegistration && (
            <div className="p-3.5 bg-teal-50/70 border border-teal-200 rounded-lg text-xs text-teal-900">
              Patient Registration must be completed before marking this appointment as{' '}
              <strong>Arrived</strong>. Continuing will open the Patient Registration form with
              existing booking details pre-filled.
            </div>
          )}

          {triggersRevisitFlow && (
            <div className="p-3.5 bg-cyan-50/75 border border-cyan-200 rounded-lg text-xs text-cyan-950 space-y-1">
              <div className="font-semibold">Old Patient – Revisit</div>
              <p className="text-cyan-900">
                Continuing will open the Revisit Scheduler to book a new appointment linked to{' '}
                <strong>{appointment.patientName}</strong> ({appointment.patientId}) while
                preserving all previous appointment, treatment, and surgery history without
                creating duplicate patient records.
              </p>
            </div>
          )}

          {/* 1. Package Proposal – Popup Fields */}
          {isPackageProposal && (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="status-package-amount"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Package Amount <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="status-package-amount"
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="Enter proposed package amount (e.g. 2500)"
                    value={form.packageAmount}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, packageAmount: e.target.value }));
                      setErrors((prev) => ({ ...prev, packageAmount: '', surgeryBudget: '' }));
                      setSubmitError(null);
                    }}
                    className={`w-full h-10 pl-8 pr-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                      errors.packageAmount || errors.surgeryBudget
                        ? 'border-rose-400'
                        : 'border-slate-300'
                    }`}
                  />
                </div>
                {(errors.packageAmount || errors.surgeryBudget) && (
                  <p className="text-xs text-rose-600 mt-1">
                    {errors.packageAmount || errors.surgeryBudget}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="status-pkg-surgery-name"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Surgery / Procedure Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="status-pkg-surgery-name"
                  type="text"
                  required
                  placeholder="e.g. Laparoscopic Appendectomy"
                  value={form.surgeryName}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, surgeryName: e.target.value }));
                    setErrors((prev) => ({ ...prev, surgeryName: '' }));
                    setSubmitError(null);
                  }}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.surgeryName ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.surgeryName && (
                  <p className="text-xs text-rose-600 mt-1">{errors.surgeryName}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="status-pkg-followup-date"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    Follow-up Date
                  </label>
                  <input
                    id="status-pkg-followup-date"
                    type="date"
                    value={form.followUpDate}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, followUpDate: e.target.value }));
                      setSubmitError(null);
                    }}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="status-pkg-followup-type"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    Follow-up Category
                  </label>
                  <select
                    id="status-pkg-followup-type"
                    value={form.followUpType}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, followUpType: e.target.value as FollowUpType }))
                    }
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {FOLLOW_UP_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="status-package-remarks"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Clinical Remarks &amp; Consultation Notes <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="status-package-remarks"
                  rows={3}
                  required
                  placeholder="Enter package breakdown, inclusions, room category, or consultation notes..."
                  value={form.remarks}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, remarks: e.target.value }));
                    setErrors((prev) => ({ ...prev, remarks: '' }));
                    setSubmitError(null);
                  }}
                  className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/30 focus:border-violet-600 ${
                    errors.remarks ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.remarks && (
                  <p className="text-xs text-rose-600 mt-1">{errors.remarks}</p>
                )}
              </div>
            </div>
          )}

          {/* 2. Surgery Recommended – Popup Fields */}
          {isSurgeryRecommended && (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="status-rec-surgery-name"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Surgery / Procedure Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="status-rec-surgery-name"
                  type="text"
                  required
                  placeholder="e.g. Laser Piles Surgery (PPH)"
                  value={form.surgeryName}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, surgeryName: e.target.value }));
                    setErrors((prev) => ({ ...prev, surgeryName: '' }));
                    setSubmitError(null);
                  }}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.surgeryName ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.surgeryName && (
                  <p className="text-xs text-rose-600 mt-1">{errors.surgeryName}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="status-rec-followup-date"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    Follow-up Date
                  </label>
                  <input
                    id="status-rec-followup-date"
                    type="date"
                    value={form.followUpDate}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, followUpDate: e.target.value }));
                      setSubmitError(null);
                    }}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="status-rec-followup-type"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    Follow-up Category
                  </label>
                  <select
                    id="status-rec-followup-type"
                    value={form.followUpType}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, followUpType: e.target.value as FollowUpType }))
                    }
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {FOLLOW_UP_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="status-rec-remarks"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Clinical Remarks &amp; Consultation Notes <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="status-rec-remarks"
                  rows={3}
                  required
                  placeholder="Enter diagnosis findings, procedure recommendation reasons, and consultation notes..."
                  value={form.remarks}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, remarks: e.target.value }));
                    setErrors((prev) => ({ ...prev, remarks: '' }));
                    setSubmitError(null);
                  }}
                  className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/30 focus:border-indigo-600 ${
                    errors.remarks ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.remarks && (
                  <p className="text-xs text-rose-600 mt-1">{errors.remarks}</p>
                )}
              </div>
            </div>
          )}

          {/* 3. Surgery Scheduled – Popup Fields */}
          {isSurgeryScheduled && (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="status-sched-pkg-amount"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Package Amount <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="status-sched-pkg-amount"
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="e.g. 3500"
                    value={form.packageAmount}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, packageAmount: e.target.value }));
                      setErrors((prev) => ({ ...prev, packageAmount: '', surgeryBudget: '' }));
                      setSubmitError(null);
                    }}
                    className={`w-full h-10 pl-8 pr-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                      errors.packageAmount || errors.surgeryBudget
                        ? 'border-rose-400'
                        : 'border-slate-300'
                    }`}
                  />
                </div>
                {(errors.packageAmount || errors.surgeryBudget) && (
                  <p className="text-xs text-rose-600 mt-1">
                    {errors.packageAmount || errors.surgeryBudget}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="status-sched-surgery-name"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Surgery / Procedure Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="status-sched-surgery-name"
                  type="text"
                  required
                  placeholder="e.g. Total Knee Replacement"
                  value={form.surgeryName}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, surgeryName: e.target.value }));
                    setErrors((prev) => ({ ...prev, surgeryName: '' }));
                    setSubmitError(null);
                  }}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.surgeryName ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.surgeryName && (
                  <p className="text-xs text-rose-600 mt-1">{errors.surgeryName}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="status-sched-surgery-date"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Surgery Date <span className="text-rose-600">*</span>
                </label>
                <input
                  id="status-sched-surgery-date"
                  type="date"
                  required
                  value={form.surgeryDate}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, surgeryDate: e.target.value }));
                    setErrors((prev) => ({ ...prev, surgeryDate: '' }));
                    setSubmitError(null);
                  }}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                    errors.surgeryDate ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.surgeryDate && (
                  <p className="text-xs text-rose-600 mt-1">{errors.surgeryDate}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="status-sched-remarks"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Clinical Remarks &amp; Consultation Notes <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="status-sched-remarks"
                  rows={3}
                  required
                  placeholder="Enter pre-op instructions, OT booking notes, or clinical consultation summaries..."
                  value={form.remarks}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, remarks: e.target.value }));
                    setErrors((prev) => ({ ...prev, remarks: '' }));
                    setSubmitError(null);
                  }}
                  className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 ${
                    errors.remarks ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.remarks && (
                  <p className="text-xs text-rose-600 mt-1">{errors.remarks}</p>
                )}
              </div>
            </div>
          )}

          {/* 4. Surgery Cancelled – Cancellation Reason Popup Fields */}
          {isSurgeryCancelled && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Cancellation Reason <span className="text-rose-600">*</span>
                </label>
                <SearchableSelect
                  ariaLabel="Select surgery cancellation reason"
                  placeholder="Select cancellation reason"
                  error={Boolean(errors.cancellationReason)}
                  value={form.cancellationReason}
                  onChange={(val) => {
                    setForm((prev) => ({ ...prev, cancellationReason: val }));
                    setErrors((prev) => ({
                      ...prev,
                      cancellationReason: '',
                      otherCancellationReason: '',
                    }));
                    setSubmitError(null);
                  }}
                  options={SURGERY_CANCELLATION_REASONS.map((reason) => ({
                    value: reason,
                    label: reason === 'Other Reason' ? 'Other' : reason,
                  }))}
                />
                {errors.cancellationReason && (
                  <p className="text-xs text-rose-600 mt-1">{errors.cancellationReason}</p>
                )}
              </div>

              {isOtherCancel && (
                <div>
                  <label
                    htmlFor="status-other-cancellation-reason"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    Specify Cancellation Reason <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="status-other-cancellation-reason"
                    type="text"
                    required
                    placeholder="Enter custom cancellation reason..."
                    value={form.otherCancellationReason}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, otherCancellationReason: e.target.value }));
                      setErrors((prev) => ({ ...prev, otherCancellationReason: '' }));
                      setSubmitError(null);
                    }}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-600/20 focus:border-rose-600 ${
                      errors.otherCancellationReason ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {errors.otherCancellationReason && (
                    <p className="text-xs text-rose-600 mt-1">{errors.otherCancellationReason}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. Surgery Completed – Surgery Completed Date & Discharge Total Amount */}
          {isSurgeryCompleted && (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="status-surgery-completed-date"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Surgery Completed Date <span className="text-rose-600">*</span>
                </label>
                <input
                  id="status-surgery-completed-date"
                  type="date"
                  required
                  value={form.surgeryCompletedDate}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, surgeryCompletedDate: e.target.value }));
                    setErrors((prev) => ({ ...prev, surgeryCompletedDate: '' }));
                    setSubmitError(null);
                  }}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 tabular-nums ${
                    errors.surgeryCompletedDate ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.surgeryCompletedDate && (
                  <p className="text-xs text-rose-600 mt-1">{errors.surgeryCompletedDate}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="status-discharge-total-amount"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Discharge Total Amount <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <IndianRupee className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="status-discharge-total-amount"
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="Enter discharge total amount (e.g. 3200)"
                    value={form.finalSurgeryAmount}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, finalSurgeryAmount: e.target.value }));
                      setErrors((prev) => ({ ...prev, finalSurgeryAmount: '' }));
                      setSubmitError(null);
                    }}
                    className={`w-full h-10 pl-8 pr-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 tabular-nums ${
                      errors.finalSurgeryAmount ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                </div>
                {errors.finalSurgeryAmount && (
                  <p className="text-xs text-rose-600 mt-1">{errors.finalSurgeryAmount}</p>
                )}
              </div>
            </div>
          )}

          {/* Follow-Up – Dedicated Type, Date, Time & Notes Popup Fields */}
          {isPureFollowUp && (
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="status-pure-followup-type"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Follow-Up Category <span className="text-rose-600">*</span>
                </label>
                <select
                  id="status-pure-followup-type"
                  value={form.followUpType}
                  onChange={(e) => {
                    setForm((prev) => ({
                      ...prev,
                      followUpType: e.target.value as FollowUpType,
                    }));
                    setSubmitError(null);
                  }}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {FOLLOW_UP_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="status-pure-followup-date"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    Follow-Up Date <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="status-pure-followup-date"
                    type="date"
                    required
                    value={form.followUpDate}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, followUpDate: e.target.value }));
                      setErrors((prev) => ({ ...prev, followUpDate: '' }));
                      setSubmitError(null);
                    }}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                      errors.followUpDate ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {errors.followUpDate && (
                    <p className="text-xs text-rose-600 mt-1">{errors.followUpDate}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="status-pure-followup-time"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    Follow-Up Time <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="status-pure-followup-time"
                    type="time"
                    required
                    value={form.followUpTime}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, followUpTime: e.target.value }));
                      setErrors((prev) => ({ ...prev, followUpTime: '' }));
                      setSubmitError(null);
                    }}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                      errors.followUpTime ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {errors.followUpTime && (
                    <p className="text-xs text-rose-600 mt-1">{errors.followUpTime}</p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="status-pure-followup-notes"
                  className="block text-xs font-semibold text-slate-800 mb-1"
                >
                  Follow-Up Notes <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="status-pure-followup-notes"
                  rows={3}
                  required
                  placeholder="Enter callback discussion details, patient availability, or next follow-up instructions..."
                  value={form.remarks}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, remarks: e.target.value }));
                    setErrors((prev) => ({ ...prev, remarks: '' }));
                    setSubmitError(null);
                  }}
                  className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-600/30 focus:border-orange-600 ${
                    errors.remarks ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.remarks && (
                  <p className="text-xs text-rose-600 mt-1">{errors.remarks}</p>
                )}
              </div>
            </div>
          )}

          {/* Generic fallback fields when opened from non-dropdown Update Status button */}
          {isGenericOtherStage && !requiresArrivalRegistration && (
            <>
              {isFollowUpSurgery && (
                <div>
                  <label
                    htmlFor="status-followup-date"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Follow-up Date
                  </label>
                  <input
                    id="status-followup-date"
                    type="date"
                    value={form.followUpDate}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, followUpDate: e.target.value }));
                      setErrors((prev) => ({ ...prev, followUpDate: '' }));
                    }}
                    className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                      errors.followUpDate ? 'border-rose-400' : 'border-slate-300'
                    }`}
                  />
                  {errors.followUpDate && (
                    <p className="text-xs text-rose-600 mt-1">{errors.followUpDate}</p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="status-generic-remarks"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  {isNoShow ? (
                    <>
                      Remarks &amp; Notes{' '}
                      <span className="text-slate-400 font-normal">(Optional)</span>
                    </>
                  ) : (
                    <>
                      Clinical Remarks &amp; Notes <span className="text-rose-600">*</span>
                    </>
                  )}
                </label>
                <textarea
                  id="status-generic-remarks"
                  rows={3}
                  required={!isNoShow}
                  placeholder={
                    isNoShow
                      ? 'Optional notes explaining why the patient did not show up...'
                      : 'Enter clinical remarks or status update notes...'
                  }
                  value={form.remarks}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, remarks: e.target.value }));
                    setErrors((prev) => ({ ...prev, remarks: '' }));
                  }}
                  className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 ${
                    errors.remarks ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.remarks && (
                  <p className="text-xs text-rose-600 mt-1">{errors.remarks}</p>
                )}
              </div>
            </>
          )}

          {/* Status History Timeline (shown only in generic Update Status modal, omitted in focused popups) */}
          {!isFocusedStatusPopup && (
            <div className="pt-3 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2.5">
                Status History ({appointment.statusHistory?.length || 0})
              </h3>
              <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                {(!appointment.statusHistory || appointment.statusHistory.length === 0) ? (
                  <p className="text-xs text-slate-400">No status transitions recorded yet.</p>
                ) : (
                  [...appointment.statusHistory].reverse().map((hist, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={hist.status} />
                          {hist.leadStatus === 'Closed' && (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              Lead Closed
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {new Date(hist.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-700">{hist.remarks}</p>
                      <p className="text-[11px] text-slate-500">Updated by {hist.updatedBy}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`h-9 px-4 text-xs font-semibold text-white rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap transition-colors shadow-xs ${
                isSurgeryCancelled
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : isSurgeryCompleted
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {submitting ? 'Saving...' : submitButtonLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
