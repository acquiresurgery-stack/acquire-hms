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
import type { Department, Hospital, HospitalTreatment } from '../../types/hms';
import {
  formatCurrency,
  formatTreatmentPriceRange,
  getTreatmentPriceRange,
  resolveDepartmentOptions,
  validateTreatmentPriceRange,
} from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';
import { apiFetch } from '../../utils/api';

interface HospitalTreatmentsModalProps {
  open: boolean;
  hospital: Hospital | null;
  departments?: Department[];
  readOnly?: boolean;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const HospitalTreatmentsModal: React.FC<HospitalTreatmentsModalProps> = ({
  open,
  hospital,
  departments,
  readOnly = false,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const departmentNames = resolveDepartmentOptions(departments);
  const defaultDepartment = departmentNames.includes('General Surgery')
    ? 'General Surgery'
    : departmentNames[0] || '';

  const [treatments, setTreatments] = useState<HospitalTreatment[]>([]);
  const [loading, setLoading] = useState(false);

  // Add new treatment form state
  const [newName, setNewName] = useState('');
  const [newMinPrice, setNewMinPrice] = useState('');
  const [newMaxPrice, setNewMaxPrice] = useState('');
  const [newDepartment, setNewDepartment] = useState<string>(defaultDepartment);
  const [addFieldErrors, setAddFieldErrors] = useState<{
    name?: string;
    minPrice?: string;
    maxPrice?: string;
  }>({});

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editMinPrice, setEditMinPrice] = useState('');
  const [editMaxPrice, setEditMaxPrice] = useState('');
  const [editDepartment, setEditDepartment] = useState<string>(defaultDepartment);
  const [editFieldErrors, setEditFieldErrors] = useState<{
    name?: string;
    minPrice?: string;
    maxPrice?: string;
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
      setNewMinPrice('');
      setNewMaxPrice('');
      setNewDepartment(defaultDepartment);
      setAddFieldErrors({});
      setEditingId(null);
      setEditName('');
      setEditMinPrice('');
      setEditMaxPrice('');
      setEditDepartment(defaultDepartment);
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
      setNewMinPrice('');
      setNewMaxPrice('');
      setNewDepartment(defaultDepartment);
      setAddFieldErrors({});
      setEditingId(null);
      setEditFieldErrors({});
      setConfirmDeleteId(null);
      setFormError('');
      setEditError('');
      setSubmitting(false);
      void fetchTreatments(hospital.id);
    } else if (editingId === null && Array.isArray(hospital.treatments)) {
      setTreatments(hospital.treatments);
    }
  }, [open, hospital, editingId, defaultDepartment]);

  if (!open || !hospital) return null;

  const handleAddTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || submitting) return;
    setFormError('');

    const trimmedName = newName.trim();
    const rangeCheck = validateTreatmentPriceRange(newMinPrice, newMaxPrice);
    const nextErrors: { name?: string; minPrice?: string; maxPrice?: string } = {};

    if (!trimmedName) {
      nextErrors.name = 'Treatment Name is required.';
    }
    if (!rangeCheck.valid) {
      if (rangeCheck.minError) nextErrors.minPrice = rangeCheck.minError;
      if (rangeCheck.maxError) nextErrors.maxPrice = rangeCheck.maxError;
    }

    if (Object.keys(nextErrors).length > 0 || rangeCheck.minPrice === null || rangeCheck.maxPrice === null) {
      setAddFieldErrors(nextErrors);
      setFormError(
        nextErrors.name ||
          rangeCheck.error ||
          nextErrors.minPrice ||
          nextErrors.maxPrice ||
          'Please fix the highlighted fields.'
      );
      return;
    }

    const { minPrice, maxPrice } = rangeCheck;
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
            surgeryCost: minPrice,
            price: minPrice,
            minPrice,
            maxPrice,
            department: newDepartment || defaultDepartment,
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
      setNewMinPrice('');
      setNewMaxPrice('');
      setAddFieldErrors({});
      onNotify(
        'success',
        'Treatment Added',
        `Added "${trimmedName}" (${formatTreatmentPriceRange({ min: minPrice, max: maxPrice })}) to ${hospital.name}.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add treatment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (t: HospitalTreatment) => {
    if (readOnly) return;
    const savedRange = getTreatmentPriceRange(t);
    setConfirmDeleteId(null);
    setEditingId(t.id);
    setEditName(t.name);
    setEditMinPrice(savedRange ? String(savedRange.min) : '');
    setEditMaxPrice(savedRange ? String(savedRange.max) : '');
    setEditDepartment(t.department || defaultDepartment);
    setEditFieldErrors({});
    setEditError('');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditFieldErrors({});
    setEditError('');
  };

  const handleSaveEdit = async (tId: string) => {
    if (readOnly || submitting) return;
    setEditError('');

    const trimmedName = editName.trim();
    const rangeCheck = validateTreatmentPriceRange(editMinPrice, editMaxPrice);
    const nextErrors: { name?: string; minPrice?: string; maxPrice?: string } = {};

    if (!trimmedName) {
      nextErrors.name = 'Treatment Name is required.';
    }
    if (!rangeCheck.valid) {
      if (rangeCheck.minError) nextErrors.minPrice = rangeCheck.minError;
      if (rangeCheck.maxError) nextErrors.maxPrice = rangeCheck.maxError;
    }

    if (Object.keys(nextErrors).length > 0 || rangeCheck.minPrice === null || rangeCheck.maxPrice === null) {
      setEditFieldErrors(nextErrors);
      setEditError(
        nextErrors.name ||
          rangeCheck.error ||
          nextErrors.minPrice ||
          nextErrors.maxPrice ||
          'Please fix the highlighted fields.'
      );
      return;
    }

    const { minPrice, maxPrice } = rangeCheck;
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
            surgeryCost: minPrice,
            price: minPrice,
            minPrice,
            maxPrice,
            department: editDepartment || defaultDepartment,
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
        `Updated "${trimmedName}" surgery price range to ${formatTreatmentPriceRange({ min: minPrice, max: maxPrice })}.`
      );
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update treatment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (tId: string, tName: string) => {
    if (readOnly || submitting) return;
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

  const departmentOptions = departmentNames.map((d) => ({ value: d, label: d }));

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hospital-treatments-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
              <Stethoscope className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="hospital-treatments-modal-title"
                  className="font-display text-base sm:text-lg font-bold text-slate-900 leading-snug"
                >
                  {readOnly
                    ? 'Assigned Treatments & Surgery Pricing'
                    : 'Hospital-Wise Treatment Management'}
                </h2>
                {readOnly && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                    View Only
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {hospital.name} ({hospital.code})
                {hospital.address ? ` · ${hospital.address}` : ''}
                {readOnly ? ' · Managed by Master Admin' : ''}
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
                Assigned Treatments &amp; Surgery Price Range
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
                {readOnly
                  ? `No treatments assigned to ${hospital.name} yet. Treatments and surgery pricing are managed by Master Admin.`
                  : `No treatments configured for ${hospital.name} yet. Add a treatment with its minimum and maximum surgery cost below.`}
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                <div className="overflow-x-auto">
                  <table
                    data-testid="hospital-treatments-table"
                    className={`w-full text-left border-collapse ${readOnly ? 'min-w-[480px]' : 'min-w-[600px]'}`}
                  >
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                        <th className="py-2.5 px-4">Treatment</th>
                        <th className="py-2.5 px-3">Department</th>
                        <th className="py-2.5 px-3 text-right">Minimum Cost</th>
                        <th className="py-2.5 px-3 text-right">Maximum Cost</th>
                        {!readOnly && <th className="py-2.5 px-4 text-right">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {treatments.map((t) => {
                        const isEditing = !readOnly && editingId === t.id;
                        if (isEditing) {
                          return (
                            <tr key={t.id} className="bg-blue-50/45">
                              <td colSpan={5} className="p-4">
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs font-semibold text-blue-800 uppercase tracking-wider">
                                      Edit Treatment &amp; Surgery Price Range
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
                                        htmlFor={`edit-treatment-min-cost-${t.id}`}
                                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                                      >
                                        Minimum Surgery Cost (₹) <span className="text-rose-600">*</span>
                                      </label>
                                      <div className="relative">
                                        <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                        <input
                                          id={`edit-treatment-min-cost-${t.id}`}
                                          type="number"
                                          inputMode="decimal"
                                          min="1"
                                          step="0.01"
                                          placeholder="e.g. 25000"
                                          value={editMinPrice}
                                          onChange={(e) => {
                                            setEditMinPrice(e.target.value);
                                            setEditFieldErrors((prev) => ({
                                              ...prev,
                                              minPrice: undefined,
                                              maxPrice: undefined,
                                            }));
                                            setEditError('');
                                          }}
                                          className={`w-full h-9 pl-8 pr-3 text-xs sm:text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                                            editFieldErrors.minPrice
                                              ? 'border-rose-400'
                                              : 'border-slate-300'
                                          }`}
                                        />
                                      </div>
                                      {editFieldErrors.minPrice && (
                                        <p className="text-[11px] text-rose-600 mt-1">
                                          {editFieldErrors.minPrice}
                                        </p>
                                      )}
                                    </div>

                                    <div>
                                      <label
                                        htmlFor={`edit-treatment-max-cost-${t.id}`}
                                        className="block text-[11px] font-semibold text-slate-700 mb-1"
                                      >
                                        Maximum Surgery Cost (₹) <span className="text-rose-600">*</span>
                                      </label>
                                      <div className="relative">
                                        <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                        <input
                                          id={`edit-treatment-max-cost-${t.id}`}
                                          type="number"
                                          inputMode="decimal"
                                          min="1"
                                          step="0.01"
                                          placeholder="e.g. 45000"
                                          value={editMaxPrice}
                                          onChange={(e) => {
                                            setEditMaxPrice(e.target.value);
                                            setEditFieldErrors((prev) => ({
                                              ...prev,
                                              minPrice: undefined,
                                              maxPrice: undefined,
                                            }));
                                            setEditError('');
                                          }}
                                          className={`w-full h-9 pl-8 pr-3 text-xs sm:text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                                            editFieldErrors.maxPrice
                                              ? 'border-rose-400'
                                              : 'border-slate-300'
                                          }`}
                                        />
                                      </div>
                                      {editFieldErrors.maxPrice && (
                                        <p className="text-[11px] text-rose-600 mt-1">
                                          {editFieldErrors.maxPrice}
                                        </p>
                                      )}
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

                        const savedRange = getTreatmentPriceRange(t);
                        const isConfirmingDelete = confirmDeleteId === t.id;

                        return (
                          <tr
                            key={t.id}
                            data-testid={`treatment-row-${t.id}`}
                            className="hover:bg-slate-50/75 transition-colors"
                          >
                            <td className="py-3 px-4 align-middle">
                              <div className="font-semibold text-slate-900 text-sm">{t.name}</div>
                            </td>
                            <td className="py-3 px-3 align-middle whitespace-nowrap">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80 text-[11px] font-medium">
                                {t.department || defaultDepartment}
                              </span>
                            </td>
                            <td
                              data-testid={`treatment-min-cost-${t.id}`}
                              className="py-3 px-3 align-middle text-right whitespace-nowrap"
                            >
                              {savedRange ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-xs font-bold tabular-nums">
                                  {formatCurrency(savedRange.min)}
                                </span>
                              ) : (
                                <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md">
                                  Not set
                                </span>
                              )}
                            </td>
                            <td
                              data-testid={`treatment-max-cost-${t.id}`}
                              className="py-3 px-3 align-middle text-right whitespace-nowrap"
                            >
                              {savedRange ? (
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-xs font-bold tabular-nums">
                                  {formatCurrency(savedRange.max)}
                                </span>
                              ) : (
                                <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md">
                                  Not set
                                </span>
                              )}
                            </td>
                            {!readOnly && (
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
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Add New Treatment Form (Master Admin Only) */}
          {!readOnly && (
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
                    placeholder="e.g. Hernia Surgery, Gallstone Surgery"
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
                    htmlFor="new-treatment-min-cost"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    Minimum Surgery Cost (₹) <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="new-treatment-min-cost"
                      type="number"
                      inputMode="decimal"
                      min="1"
                      step="0.01"
                      required
                      placeholder="e.g. 25000"
                      value={newMinPrice}
                      onChange={(e) => {
                        setNewMinPrice(e.target.value);
                        setAddFieldErrors((prev) => ({
                          ...prev,
                          minPrice: undefined,
                          maxPrice: undefined,
                        }));
                        setFormError('');
                      }}
                      className={`w-full h-10 pl-8 pr-3 text-xs sm:text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                        addFieldErrors.minPrice
                          ? 'border-rose-400 bg-rose-50/20'
                          : 'border-slate-300'
                      }`}
                    />
                  </div>
                  {addFieldErrors.minPrice && (
                    <p className="text-[11px] text-rose-600 mt-1">{addFieldErrors.minPrice}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="new-treatment-max-cost"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    Maximum Surgery Cost (₹) <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <IndianRupee className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="new-treatment-max-cost"
                      type="number"
                      inputMode="decimal"
                      min="1"
                      step="0.01"
                      required
                      placeholder="e.g. 45000"
                      value={newMaxPrice}
                      onChange={(e) => {
                        setNewMaxPrice(e.target.value);
                        setAddFieldErrors((prev) => ({
                          ...prev,
                          minPrice: undefined,
                          maxPrice: undefined,
                        }));
                        setFormError('');
                      }}
                      className={`w-full h-10 pl-8 pr-3 text-xs sm:text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                        addFieldErrors.maxPrice
                          ? 'border-rose-400 bg-rose-50/20'
                          : 'border-slate-300'
                      }`}
                    />
                  </div>
                  {addFieldErrors.maxPrice && (
                    <p className="text-[11px] text-rose-600 mt-1">{addFieldErrors.maxPrice}</p>
                  )}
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
          )}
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
