import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Stethoscope,
  Plus,
  Trash2,
  Pencil,
  IndianRupee,
  Check,
  AlertCircle,
} from 'lucide-react';
import type { Hospital, HospitalTreatment } from '../../types/hms';
import { DEPARTMENTS } from '../../types/hms';
import {
  formatCurrency,
  getTreatmentSurgeryCost,
  validateTreatmentSurgeryCost,
} from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';
import { apiFetch } from '../../utils/api';

interface HospitalTreatmentsModalProps {
  open: boolean;
  hospital: Hospital | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const DEFAULT_DEPARTMENT = 'General Surgery';

export const HospitalTreatmentsModal: React.FC<HospitalTreatmentsModalProps> = ({
  open,
  hospital,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [treatments, setTreatments] = useState<HospitalTreatment[]>([]);
  const [loading, setLoading] = useState(false);

  // Add new treatment form state
  const [newName, setNewName] = useState('');
  const [newSurgeryCost, setNewSurgeryCost] = useState('');
  const [newDepartment, setNewDepartment] = useState<string>(DEFAULT_DEPARTMENT);
  const [newDescription, setNewDescription] = useState('');
  const [addFieldErrors, setAddFieldErrors] = useState<{
    name?: string;
    surgeryCost?: string;
  }>({});

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSurgeryCost, setEditSurgeryCost] = useState('');
  const [editDepartment, setEditDepartment] = useState<string>(DEFAULT_DEPARTMENT);
  const [editDescription, setEditDescription] = useState('');
  const [editFieldErrors, setEditFieldErrors] = useState<{
    name?: string;
    surgeryCost?: string;
  }>({});

  // Inline delete confirmation state (avoids window.confirm in iframe)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [formError, setFormError] = useState('');
  const [editError, setEditError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const initializedHospitalIdRef = useRef<string>('');

  const fetchTreatments = async (hospitalId: string) => {
    setLoading(true);
    try {
      const res = await apiFetch(
        `/api/hospitals/${encodeURIComponent(hospitalId)}/treatments`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = (await res.json()) as HospitalTreatment[];
        if (Array.isArray(data)) {
          setTreatments(data);
        }
      }
    } catch {
      // Keep cached treatments if refresh fails
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !hospital) {
      initializedHospitalIdRef.current = '';
      setNewName('');
      setNewSurgeryCost('');
      setNewDepartment(DEFAULT_DEPARTMENT);
      setNewDescription('');
      setAddFieldErrors({});
      setEditingId(null);
      setEditName('');
      setEditSurgeryCost('');
      setEditDepartment(DEFAULT_DEPARTMENT);
      setEditDescription('');
      setEditFieldErrors({});
      setConfirmDeleteId(null);
      setFormError('');
      setEditError('');
      setSubmitting(false);
      return;
    }

    if (initializedHospitalIdRef.current !== hospital.id) {
      initializedHospitalIdRef.current = hospital.id;
      setTreatments(hospital.treatments || []);
      setNewName('');
      setNewSurgeryCost('');
      setNewDepartment(DEFAULT_DEPARTMENT);
      setNewDescription('');
      setAddFieldErrors({});
      setEditingId(null);
      setEditFieldErrors({});
      setConfirmDeleteId(null);
      setFormError('');
      setEditError('');
      setSubmitting(false);
      void fetchTreatments(hospital.id);
    }
  }, [open, hospital]);

  if (!open || !hospital) return null;

  const handleAddTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    const trimmedName = newName.trim();
    const costCheck = validateTreatmentSurgeryCost(newSurgeryCost);
    const nextErrors: { name?: string; surgeryCost?: string } = {};

    if (!trimmedName) {
      nextErrors.name = 'Treatment Name is required.';
    }
    if (!costCheck.valid || costCheck.amount === null) {
      nextErrors.surgeryCost =
        costCheck.error || 'Enter a valid positive Surgery Cost (₹).';
    }

    if (Object.keys(nextErrors).length > 0) {
      setAddFieldErrors(nextErrors);
      setFormError(nextErrors.name || nextErrors.surgeryCost || 'Please fix the highlighted fields.');
      return;
    }

    const surgeryCost = costCheck.amount!;
    setAddFieldErrors({});
    setSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/hospitals/${encodeURIComponent(hospital.id)}/treatments`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: trimmedName,
            surgeryCost,
            price: surgeryCost,
            minPrice: surgeryCost,
            maxPrice: surgeryCost,
            department: newDepartment || DEFAULT_DEPARTMENT,
            description: newDescription.trim(),
          }),
        }
      );

      if (!res.ok) {
        let msg = 'Unable to add treatment.';
        try {
          const data = await res.json();
          if (data?.error) msg = data.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      await fetchTreatments(hospital.id);
      await onSuccess();
      setNewName('');
      setNewSurgeryCost('');
      setNewDescription('');
      setAddFieldErrors({});
      onNotify(
        'success',
        'Treatment Added',
        `Added "${trimmedName}" (${formatCurrency(surgeryCost)}) to ${hospital.name}.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add treatment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (t: HospitalTreatment) => {
    const savedCost = getTreatmentSurgeryCost(t);
    setConfirmDeleteId(null);
    setEditingId(t.id);
    setEditName(t.name);
    setEditSurgeryCost(savedCost !== null ? String(savedCost) : '');
    setEditDepartment(t.department || DEFAULT_DEPARTMENT);
    setEditDescription(t.description || '');
    setEditFieldErrors({});
    setEditError('');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditFieldErrors({});
    setEditError('');
  };

  const handleSaveEdit = async (tId: string) => {
    if (submitting) return;
    setEditError('');

    const trimmedName = editName.trim();
    const costCheck = validateTreatmentSurgeryCost(editSurgeryCost);
    const nextErrors: { name?: string; surgeryCost?: string } = {};

    if (!trimmedName) {
      nextErrors.name = 'Treatment Name is required.';
    }
    if (!costCheck.valid || costCheck.amount === null) {
      nextErrors.surgeryCost =
        costCheck.error || 'Enter a valid positive Surgery Cost (₹).';
    }

    if (Object.keys(nextErrors).length > 0) {
      setEditFieldErrors(nextErrors);
      setEditError(nextErrors.name || nextErrors.surgeryCost || 'Please fix the highlighted fields.');
      return;
    }

    const surgeryCost = costCheck.amount!;
    setEditFieldErrors({});
    setSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/hospitals/${encodeURIComponent(hospital.id)}/treatments/${encodeURIComponent(tId)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: trimmedName,
            surgeryCost,
            price: surgeryCost,
            minPrice: surgeryCost,
            maxPrice: surgeryCost,
            department: editDepartment || DEFAULT_DEPARTMENT,
            description: editDescription.trim(),
          }),
        }
      );

      if (!res.ok) {
        let msg = 'Unable to update treatment.';
        try {
          const data = await res.json();
          if (data?.error) msg = data.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      await fetchTreatments(hospital.id);
      await onSuccess();
      setEditingId(null);
      setEditFieldErrors({});
      onNotify(
        'success',
        'Treatment Updated',
        `Updated "${trimmedName}" surgery cost to ${formatCurrency(surgeryCost)}.`
      );
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update treatment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (tId: string, tName: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await apiFetch(
        `/api/hospitals/${encodeURIComponent(hospital.id)}/treatments/${encodeURIComponent(tId)}`,
        {
          method: 'DELETE',
        }
      );
      if (!res.ok) {
        let msg = 'Unable to remove treatment.';
        try {
          const data = await res.json();
          if (data?.error) msg = data.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      setConfirmDeleteId(null);
      await fetchTreatments(hospital.id);
      await onSuccess();
      onNotify('info', 'Treatment Removed', `Removed "${tName}" from ${hospital.name}.`);
    } catch (err) {
      onNotify(
        'error',
        'Delete Failed',
        err instanceof Error ? err.message : 'Unable to remove treatment.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const departmentOptions = DEPARTMENTS.map((d) => ({ value: d, label: d }));

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hospital-treatments-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
              <Stethoscope className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="hospital-treatments-modal-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug"
              >
                Hospital-Wise Treatment Management
              </h2>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {hospital.name} ({hospital.code})
                {hospital.address ? ` · ${hospital.address}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close treatments modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Hospital-Wise Treatments Table */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Assigned Treatments &amp; Surgery Cost
              </span>
              <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded-md px-2 py-0.5 tabular-nums">
                {treatments.length} {treatments.length === 1 ? 'treatment' : 'treatments'}
              </span>
            </div>

            {loading && treatments.length === 0 ? (
              <div className="py-8 px-4 text-center border border-slate-200 rounded-xl text-xs text-slate-500">
                Loading treatments for {hospital.name}...
              </div>
            ) : treatments.length === 0 ? (
              <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                No treatments configured for {hospital.name} yet. Add a treatment with its surgery cost below.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                <div className="overflow-x-auto">
                  <table
                    data-testid="hospital-treatments-table"
                    className="w-full text-left border-collapse min-w-[540px]"
                  >
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                        <th className="py-2.5 px-4">Treatment Name</th>
                        <th className="py-2.5 px-3">Department</th>
                        <th className="py-2.5 px-3 text-right">Surgery Cost (₹)</th>
                        <th className="py-2.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {treatments.map((t) => {
                        const isEditing = editingId === t.id;
                        if (isEditing) {
                          return (
                            <tr key={t.id} className="bg-blue-50/45">
                              <td colSpan={4} className="p-4">
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-blue-800 uppercase tracking-wider">
                                      Edit Treatment &amp; Surgery Cost
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                      <label
                                        htmlFor={`edit-treatment-name-${t.id}`}
                                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                                      >
                                        Treatment Name <span className="text-rose-600">*</span>
                                      </label>
                                      <input
                                        id={`edit-treatment-name-${t.id}`}
                                        type="text"
                                        value={editName}
                                        onChange={(e) => {
                                          setEditName(e.target.value);
                                          setEditFieldErrors((prev) => ({ ...prev, name: undefined }));
                                          setEditError('');
                                        }}
                                        className={`w-full h-9 px-3 text-xs sm:text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                                          editFieldErrors.name ? 'border-rose-400' : 'border-slate-300'
                                        }`}
                                      />
                                      {editFieldErrors.name && (
                                        <p className="text-[11px] text-rose-600 mt-1">{editFieldErrors.name}</p>
                                      )}
                                    </div>

                                    <div>
                                      <label
                                        htmlFor={`edit-treatment-cost-${t.id}`}
                                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                                      >
                                        Surgery Cost (₹) <span className="text-rose-600">*</span>
                                      </label>
                                      <div className="relative">
                                        <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                        <input
                                          id={`edit-treatment-cost-${t.id}`}
                                          type="number"
                                          inputMode="decimal"
                                          min="1"
                                          step="0.01"
                                          placeholder="e.g. 45000"
                                          value={editSurgeryCost}
                                          onChange={(e) => {
                                            setEditSurgeryCost(e.target.value);
                                            setEditFieldErrors((prev) => ({
                                              ...prev,
                                              surgeryCost: undefined,
                                            }));
                                            setEditError('');
                                          }}
                                          className={`w-full h-9 pl-8 pr-3 text-xs sm:text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                                            editFieldErrors.surgeryCost
                                              ? 'border-rose-400'
                                              : 'border-slate-300'
                                          }`}
                                        />
                                      </div>
                                      {editFieldErrors.surgeryCost && (
                                        <p className="text-[11px] text-rose-600 mt-1">
                                          {editFieldErrors.surgeryCost}
                                        </p>
                                      )}
                                    </div>

                                    <div>
                                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                        Department
                                      </label>
                                      <SearchableSelect
                                        ariaLabel="Edit department"
                                        value={editDepartment}
                                        onChange={(val) => setEditDepartment(val)}
                                        options={departmentOptions}
                                      />
                                    </div>

                                    <div>
                                      <label
                                        htmlFor={`edit-treatment-desc-${t.id}`}
                                        className="block text-[11px] font-medium text-slate-600 mb-1"
                                      >
                                        Description
                                      </label>
                                      <input
                                        id={`edit-treatment-desc-${t.id}`}
                                        type="text"
                                        placeholder="Optional procedure notes"
                                        value={editDescription}
                                        onChange={(e) => setEditDescription(e.target.value)}
                                        className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                                      />
                                    </div>
                                  </div>

                                  {editError && (
                                    <div
                                      role="alert"
                                      className="flex items-center gap-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
                                    >
                                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                      <span>{editError}</span>
                                    </div>
                                  )}

                                  <div className="flex items-center justify-end gap-2 pt-1">
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={handleCancelEdit}
                                      className="h-8 px-3 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={submitting}
                                      onClick={() => handleSaveEdit(t.id)}
                                      className="h-8 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      <span>{submitting ? 'Saving...' : 'Save Changes'}</span>
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        const savedCost = getTreatmentSurgeryCost(t);
                        const isConfirmingDelete = confirmDeleteId === t.id;

                        return (
                          <tr
                            key={t.id}
                            data-testid={`treatment-row-${t.id}`}
                            className="hover:bg-slate-50/75 transition-colors"
                          >
                            <td className="py-3 px-4 align-middle">
                              <div className="font-semibold text-slate-900 text-sm">{t.name}</div>
                              {t.description && (
                                <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                                  {t.description}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-3 align-middle whitespace-nowrap">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80 text-[11px] font-medium">
                                {t.department || DEFAULT_DEPARTMENT}
                              </span>
                            </td>
                            <td
                              data-testid={`treatment-cost-${t.id}`}
                              className="py-3 px-3 align-middle text-right whitespace-nowrap"
                            >
                              {savedCost !== null ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-xs font-bold tabular-nums">
                                  {formatCurrency(savedCost)}
                                </span>
                              ) : (
                                <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md">
                                  Not set
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 align-middle text-right whitespace-nowrap">
                              {isConfirmingDelete ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => handleDelete(t.id, t.name)}
                                    className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-md cursor-pointer disabled:opacity-50"
                                  >
                                    Remove
                                  </button>
                                  <button
                                    type="button"
                                    disabled={submitting}
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 text-xs font-medium text-slate-600 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleStartEdit(t)}
                                    aria-label={`Edit ${t.name}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50/75 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingId(null);
                                      setConfirmDeleteId(t.id);
                                    }}
                                    aria-label={`Delete ${t.name}`}
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Add New Treatment Form */}
          <form
            onSubmit={handleAddTreatment}
            className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
            noValidate
          >
            <div className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
              Add New Treatment for {hospital.name}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="new-treatment-name"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Treatment Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="new-treatment-name"
                  type="text"
                  required
                  placeholder="e.g. Hernia, Gallstone, Piles"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setAddFieldErrors((prev) => ({ ...prev, name: undefined }));
                    setFormError('');
                  }}
                  className={`w-full h-10 px-3 text-xs sm:text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    addFieldErrors.name ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
                  }`}
                />
                {addFieldErrors.name && (
                  <p className="text-[11px] text-rose-600 mt-1">{addFieldErrors.name}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="new-treatment-surgery-cost"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Surgery Cost (₹) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="new-treatment-surgery-cost"
                    type="number"
                    inputMode="decimal"
                    min="1"
                    step="0.01"
                    required
                    placeholder="e.g. 45000"
                    value={newSurgeryCost}
                    onChange={(e) => {
                      setNewSurgeryCost(e.target.value);
                      setAddFieldErrors((prev) => ({ ...prev, surgeryCost: undefined }));
                      setFormError('');
                    }}
                    className={`w-full h-10 pl-8 pr-3 text-xs sm:text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                      addFieldErrors.surgeryCost
                        ? 'border-rose-400 bg-rose-50/20'
                        : 'border-slate-300'
                    }`}
                  />
                </div>
                {addFieldErrors.surgeryCost && (
                  <p className="text-[11px] text-rose-600 mt-1">{addFieldErrors.surgeryCost}</p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Department
                </label>
                <SearchableSelect
                  ariaLabel="New treatment department"
                  value={newDepartment}
                  onChange={(val) => {
                    setNewDepartment(val);
                    setFormError('');
                  }}
                  options={departmentOptions}
                />
              </div>

              <div>
                <label
                  htmlFor="new-treatment-description"
                  className="block text-[11px] font-medium text-slate-700 mb-1"
                >
                  Description / Details
                </label>
                <input
                  id="new-treatment-description"
                  type="text"
                  placeholder="Optional procedure overview..."
                  value={newDescription}
                  onChange={(e) => {
                    setNewDescription(e.target.value);
                    setFormError('');
                  }}
                  className="w-full h-10 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-center gap-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{submitting ? 'Saving...' : 'Add Treatment'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
