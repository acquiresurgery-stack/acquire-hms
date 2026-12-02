import React, { useState, useEffect } from 'react';
import { X, DollarSign } from 'lucide-react';
import type { Appointment, Hospital, RoleMode } from '../../types/hms';
import { STATUS_LIST, SURGERY_CANCELLATION_REASONS } from '../../types/hms';
import {
  formatCurrency,
  getActualAppointmentStatus,
  getLeadStatus,
  parseCurrencyInput,
  validateStatusUpdateForm,
} from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';
import { StatusBadge } from '../StatusBadge';
import { apiFetch } from '../../utils/api';

interface StatusModalProps {
  open: boolean;
  appointment: Appointment | null;
  role: RoleMode;
  selectedHospital: Hospital | null;
  hideArrivedOption?: boolean;
  onClose: () => void;
  onRequireRegistration?: (apt: Appointment) => void;
  onRequireRevisit?: (apt: Appointment) => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error', title: string, message?: string) => void;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  open,
  appointment,
  role,
  selectedHospital,
  hideArrivedOption = false,
  onClose,
  onRequireRegistration,
  onRequireRevisit,
  onSuccess,
  onNotify,
}) => {
  const [form, setForm] = useState({
    status: 'Scheduled',
    remarks: '',
    followUpDate: '',
    surgeryDate: '',
    surgeryName: '',
    surgeonName: '',
    packageAmount: '',
    cancellationReason: '',
    finalSurgeryAmount: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && appointment) {
      const existingPkg = appointment.packageAmount ?? appointment.surgeryBudget;
      const clinicalStatus = getActualAppointmentStatus(appointment);
      setForm({
        status: clinicalStatus,
        remarks:
          clinicalStatus === 'Package Proposal'
            ? appointment.packageRemarks || appointment.remarks || ''
            : appointment.remarks || '',
        followUpDate: appointment.followUpDate || '',
        surgeryDate: appointment.surgeryDate || '',
        surgeryName: appointment.surgeryName || '',
        surgeonName: appointment.surgeonName || appointment.doctorName || '',
        packageAmount: existingPkg != null ? String(existingPkg) : '',
        cancellationReason: appointment.cancellationReason || '',
        finalSurgeryAmount:
          appointment.finalSurgeryAmount != null
            ? String(appointment.finalSurgeryAmount)
            : '',
      });
      setErrors({});
      setSubmitting(false);
    }
  }, [open, appointment]);

  if (!open || !appointment) return null;

  const isFollowUp =
    form.status === 'Follow Up' || form.status === 'Follow-Up Surgery';
  const isPackageProposal = form.status === 'Package Proposal';
  const isSurgeryCancelled = form.status === 'Surgery Cancelled';
  const isSurgeryCompleted = form.status === 'Surgery Completed';
  const isRevisit = form.status === 'Revisit';
  const isSurgery =
    form.status === 'Surgery Scheduled' ||
    form.status === 'Follow-Up Surgery' ||
    form.status === 'Surgery Completed' ||
    form.status === 'Surgery Lost';

  const requiresArrivalRegistration =
    form.status === 'Arrived' &&
    appointment.status !== 'Arrived' &&
    !appointment.registrationCompleted &&
    Boolean(onRequireRegistration);

  const triggersRevisitFlow =
    isRevisit && Boolean(onRequireRevisit);

  const savedPackageAmount = appointment.packageAmount ?? appointment.surgeryBudget;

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

    const validationErrors = validateStatusUpdateForm({
      status: form.status,
      remarks: form.remarks,
      followUpDate: form.followUpDate,
      surgeryDate: form.surgeryDate,
      surgeryName: form.surgeryName,
      packageAmount: isPackageProposal ? form.packageAmount : undefined,
      surgeryBudget: isPackageProposal || form.packageAmount !== '' ? form.packageAmount : undefined,
      cancellationReason: isSurgeryCancelled ? form.cancellationReason : undefined,
      finalSurgeryAmount:
        isSurgeryCompleted || form.finalSurgeryAmount !== ''
          ? form.finalSurgeryAmount
          : undefined,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const parsedPackage = parseCurrencyInput(form.packageAmount);
    const parsedFinal = parseCurrencyInput(form.finalSurgeryAmount);

    const nextPackageAmount = isPackageProposal
      ? parsedPackage.amount
      : (savedPackageAmount ?? null);
    const nextFinalSurgeryAmount = isSurgeryCompleted
      ? parsedFinal.amount
      : (appointment.finalSurgeryAmount ?? null);

    setSubmitting(true);
    try {
      const updatedBy =
        role === 'admin'
          ? 'System Admin'
          : `${selectedHospital?.name || 'Hospital'} Staff`;

      const res = await apiFetch(`/api/appointments/${appointment.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: form.status,
          remarks: form.remarks,
          updatedBy,
          followUpDate: form.followUpDate,
          surgeryDate: form.surgeryDate,
          surgeryName: form.surgeryName,
          surgeonName: form.surgeonName,
          surgeryBudget: nextPackageAmount,
          packageAmount: nextPackageAmount,
          ...(isPackageProposal ? { packageRemarks: form.remarks.trim() } : {}),
          ...(isSurgeryCancelled ? { cancellationReason: form.cancellationReason } : {}),
          finalSurgeryAmount: nextFinalSurgeryAmount,
          forceHistory: true,
        }),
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
        'Status Updated',
        isSurgeryCompleted
          ? `${appointment.patientName} marked as Surgery Completed. Lead automatically closed.`
          : isSurgeryCancelled
            ? `${appointment.patientName} marked as Surgery Cancelled (${form.cancellationReason}).`
            : `${appointment.patientName} updated to ${form.status}.`
      );
      await onSuccess();
      onClose();
    } catch (err) {
      onNotify(
        'error',
        'Update Failed',
        err instanceof Error ? err.message : 'Could not update appointment status.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <h2 id="status-modal-title" className="text-lg font-semibold text-slate-900">
              Update Treatment & Status
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums break-words">
              {appointment.patientName} · {appointment.patientId} · {appointment.department} · Lead:{' '}
              <span
                className={
                  getLeadStatus(appointment) === 'Closed'
                    ? 'font-semibold text-emerald-700'
                    : 'font-medium text-slate-700'
                }
              >
                {getLeadStatus(appointment)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close status update modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 sm:p-6 space-y-4" noValidate>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Workflow Status <span className="text-rose-600">*</span>
            </label>
            <SearchableSelect
              ariaLabel="Select appointment status"
              value={form.status}
              error={Boolean(errors.status)}
              onChange={(val) => {
                setForm((prev) => ({
                  ...prev,
                  status: val,
                  remarks:
                    val === 'Package Proposal' && appointment.packageRemarks
                      ? appointment.packageRemarks
                      : prev.remarks,
                }));
                setErrors((prev) => ({
                  ...prev,
                  status: '',
                  packageAmount: '',
                  surgeryBudget: '',
                  cancellationReason: '',
                  finalSurgeryAmount: '',
                  remarks: '',
                }));
              }}
              options={STATUS_LIST.filter(
                (st) => !hideArrivedOption || st !== 'Arrived' || appointment.status === 'Arrived'
              ).map((st) => ({ value: st, label: st }))}
            />
            {errors.status && <p className="text-xs text-rose-600 mt-1">{errors.status}</p>}
          </div>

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

          {/* Package Proposal Conditional Fields (ONLY shown when Package Proposal is selected) */}
          {isPackageProposal && (
            <div className="p-3.5 bg-violet-50/60 border border-violet-200/80 rounded-lg space-y-3">
              <div>
                <label
                  htmlFor="status-package-amount"
                  className="block text-xs font-semibold text-violet-950 mb-1"
                >
                  Package Amount ($) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <DollarSign className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    id="status-package-amount"
                    type="text"
                    inputMode="decimal"
                    required
                    placeholder="Enter proposed package amount (e.g. 2500)"
                    value={form.packageAmount}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, packageAmount: e.target.value }));
                      setErrors((prev) => ({
                        ...prev,
                        packageAmount: '',
                        surgeryBudget: '',
                      }));
                    }}
                    className={`w-full pl-8 pr-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-600/30 focus:border-violet-600 tabular-nums ${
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
                  htmlFor="status-package-remarks"
                  className="block text-xs font-semibold text-violet-950 mb-1"
                >
                  Remarks <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="status-package-remarks"
                  rows={3}
                  required
                  placeholder="Enter package breakdown, inclusions, room category, or patient feedback..."
                  value={form.remarks}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, remarks: e.target.value }));
                    setErrors((prev) => ({ ...prev, remarks: '' }));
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

          {/* Surgery Cancelled Conditional Field (ONLY shown when Surgery Cancelled is selected) */}
          {isSurgeryCancelled && (
            <div className="p-3.5 bg-rose-50/70 border border-rose-200 rounded-lg space-y-2">
              <label className="block text-xs font-semibold text-rose-950">
                Cancellation Reason <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select surgery cancellation reason"
                placeholder="Select cancellation reason"
                error={Boolean(errors.cancellationReason)}
                value={form.cancellationReason}
                onChange={(val) => {
                  setForm((prev) => ({ ...prev, cancellationReason: val }));
                  setErrors((prev) => ({ ...prev, cancellationReason: '' }));
                }}
                options={SURGERY_CANCELLATION_REASONS.map((reason) => ({
                  value: reason,
                  label: reason,
                }))}
              />
              {errors.cancellationReason && (
                <p className="text-xs text-rose-600 mt-1">{errors.cancellationReason}</p>
              )}
            </div>
          )}

          {!isPackageProposal && savedPackageAmount != null && (
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-600">Saved Package Amount</span>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatCurrency(savedPackageAmount)}
              </span>
            </div>
          )}

          {isFollowUp && (
            <div>
              <label
                htmlFor="status-followup-date"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Follow-up Date{' '}
                {form.status === 'Follow Up' && <span className="text-rose-600">*</span>}
              </label>
              <input
                id="status-followup-date"
                type="date"
                value={form.followUpDate}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, followUpDate: e.target.value }));
                  setErrors((prev) => ({ ...prev, followUpDate: '' }));
                }}
                className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 tabular-nums ${
                  errors.followUpDate ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {errors.followUpDate && (
                <p className="text-xs text-rose-600 mt-1">{errors.followUpDate}</p>
              )}
            </div>
          )}

          {isSurgery && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <label
                  htmlFor="status-surgery-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Surgery / Procedure Name{' '}
                  {form.status === 'Surgery Scheduled' && <span className="text-rose-600">*</span>}
                </label>
                <input
                  id="status-surgery-name"
                  type="text"
                  placeholder="e.g. Laparoscopic Appendectomy"
                  value={form.surgeryName}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, surgeryName: e.target.value }));
                    setErrors((prev) => ({ ...prev, surgeryName: '' }));
                  }}
                  className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 ${
                    errors.surgeryName ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.surgeryName && (
                  <p className="text-xs text-rose-600 mt-1">{errors.surgeryName}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="status-surgery-date"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Surgery Date {form.status === 'Surgery Scheduled' && <span className="text-rose-600">*</span>}
                </label>
                <input
                  id="status-surgery-date"
                  type="date"
                  value={form.surgeryDate}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, surgeryDate: e.target.value }));
                    setErrors((prev) => ({ ...prev, surgeryDate: '' }));
                  }}
                  className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 tabular-nums ${
                    errors.surgeryDate ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.surgeryDate && (
                  <p className="text-xs text-rose-600 mt-1">{errors.surgeryDate}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="status-surgeon-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Assigned Surgeon
                </label>
                <input
                  id="status-surgeon-name"
                  type="text"
                  placeholder="Dr. James Wilson"
                  value={form.surgeonName}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, surgeonName: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                />
              </div>

              {isSurgeryCompleted && (
                <div className="sm:col-span-2 pt-2 border-t border-slate-200/80 space-y-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="status-final-surgery-amount"
                      className="block text-xs font-semibold text-emerald-950"
                    >
                      Final Surgery Amount ($) <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <DollarSign className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                      <input
                        id="status-final-surgery-amount"
                        type="text"
                        inputMode="decimal"
                        required
                        placeholder="Enter actual final surgery amount (e.g. 3200)"
                        value={form.finalSurgeryAmount}
                        onChange={(e) => {
                          setForm((prev) => ({
                            ...prev,
                            finalSurgeryAmount: e.target.value,
                          }));
                          setErrors((prev) => ({ ...prev, finalSurgeryAmount: '' }));
                        }}
                        className={`w-full pl-8 pr-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 tabular-nums ${
                          errors.finalSurgeryAmount ? 'border-rose-400' : 'border-slate-300'
                        }`}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Mandatory upon surgery completion. Used in hospital reports without altering Package Amount.
                    </p>
                    {errors.finalSurgeryAmount && (
                      <p className="text-xs text-rose-600 mt-1">
                        {errors.finalSurgeryAmount}
                      </p>
                    )}
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                    Lead Status will automatically be marked as <strong>Closed</strong> across dashboards and reports.
                  </div>
                </div>
              )}
            </div>
          )}

          {!isSurgeryCompleted && appointment.finalSurgeryAmount != null && (
            <div className="px-3.5 py-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-emerald-900">Saved Final Surgery Amount</span>
              <span className="font-bold text-emerald-800 tabular-nums">
                {formatCurrency(appointment.finalSurgeryAmount)}
              </span>
            </div>
          )}

          {!isPackageProposal && !triggersRevisitFlow && (
            <div>
              <label
                htmlFor="status-remarks"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {form.status === 'Not Arrived'
                  ? 'Not Arrived Reason / Notes'
                  : isSurgeryCancelled
                    ? 'Additional Cancellation Notes (Optional)'
                    : 'Clinical Remarks & Consultation Notes'}{' '}
                {!isSurgeryCancelled && <span className="text-rose-600">*</span>}
              </label>
              <textarea
                id="status-remarks"
                rows={3}
                placeholder={
                  form.status === 'Not Arrived'
                    ? 'Mandatory note explaining why the patient did not arrive...'
                    : isSurgeryCancelled
                      ? 'Optional extra context regarding the surgery cancellation...'
                      : 'Enter examination findings, prescribed medication, or transition notes...'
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
          )}

          {/* Status History Timeline */}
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

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
            >
              {requiresArrivalRegistration
                ? 'Continue to Patient Registration'
                : triggersRevisitFlow
                  ? 'Continue to Schedule Revisit'
                  : submitting
                    ? 'Saving...'
                    : 'Save Status Update'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

