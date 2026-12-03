import React, { useState, useEffect } from 'react';
import {
  X,
  Stethoscope,
  Plus,
  Trash2,
  RefreshCw,
  IndianRupee,
  Building2,
} from 'lucide-react';
import type { Hospital, HospitalTreatment } from '../../types/hms';
import { DEPARTMENTS } from '../../types/hms';
import { formatCurrency } from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';
import { apiFetch } from '../../utils/api';

interface HospitalTreatmentsModalProps {
  open: boolean;
  hospital: Hospital | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const HospitalTreatmentsModal: React.FC<HospitalTreatmentsModalProps> = ({
  open,
  hospital,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [treatments, setTreatments] = useState<HospitalTreatment[]>([]);
  const [loading, setLoading] = useState(false);

  // New treatment form state
  const [newName, setNewName] = useState('');
  const [newDepartment, setNewDepartment] = useState<string>(DEPARTMENTS[0]);
  const [newDescription, setNewDescription] = useState('');
  const [newPrice, setNewPrice] = useState('500');

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDepartment, setEditDepartment] = useState<string>(DEPARTMENTS[0]);
  const [editDescription, setEditDescription] = useState('');
  const [editPrice, setEditPrice] = useState('');

  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && hospital) {
      setTreatments(hospital.treatments || []);
      setNewName('');
      setNewDepartment(DEPARTMENTS[0]);
      setNewDescription('');
      setNewPrice('500');
      setEditingId(null);
      setFormError('');
      setSubmitting(false);
    }
  }, [open, hospital]);

  if (!open || !hospital) return null;

  const fetchTreatments = async () => {
    try {
      const res = await apiFetch(`/api/hospitals/${hospital.id}/treatments`);
      if (res.ok) {
        const data = await res.json();
        setTreatments(data);
      }
    } catch {
      // ignore
    }
  };

  const handleAddTreatment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    const trimmedName = newName.trim();
    if (!trimmedName) {
      setFormError('Please enter a treatment name.');
      return;
    }
    const priceNum = Number(newPrice);
    if (Number.isNaN(priceNum) || priceNum < 0) {
      setFormError('Please enter a valid non-negative treatment price.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/hospitals/${hospital.id}/treatments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          department: newDepartment,
          description: newDescription.trim(),
          price: priceNum,
        }),
      });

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

      await fetchTreatments();
      await onSuccess();
      setNewName('');
      setNewDescription('');
      setNewPrice('500');
      onNotify('success', 'Treatment Added', `Added "${trimmedName}" to ${hospital.name}.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add treatment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (t: HospitalTreatment) => {
    setEditingId(t.id);
    setEditName(t.name);
    setEditDepartment(t.department || DEPARTMENTS[0]);
    setEditDescription(t.description || '');
    setEditPrice(t.price !== undefined ? String(t.price) : '0');
    setFormError('');
  };

  const handleSaveEdit = async (tId: string) => {
    setFormError('');
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setFormError('Treatment name is required.');
      return;
    }
    const priceNum = Number(editPrice);
    if (Number.isNaN(priceNum) || priceNum < 0) {
      setFormError('Enter a valid non-negative price.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/hospitals/${hospital.id}/treatments/${tId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          department: editDepartment,
          description: editDescription.trim(),
          price: priceNum,
        }),
      });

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

      await fetchTreatments();
      await onSuccess();
      setEditingId(null);
      onNotify('success', 'Treatment Updated', `Successfully updated "${trimmedName}".`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to update treatment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (tId: string, tName: string) => {
    if (!window.confirm(`Remove treatment "${tName}" from ${hospital.name}?`)) return;
    try {
      const res = await apiFetch(`/api/hospitals/${hospital.id}/treatments/${tId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Delete failed');
      await fetchTreatments();
      await onSuccess();
      onNotify('info', 'Treatment Removed', `Removed "${tName}" from ${hospital.name}.`);
    } catch {
      onNotify('error', 'Delete Failed', 'Unable to remove treatment.');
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
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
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
                Manage Hospital Treatments
              </h2>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {hospital.name} ({hospital.code}) · {hospital.address}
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
          {/* List of Treatments */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Assigned Treatments & Procedures
              </label>
              <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded-md px-2 py-0.5 tabular-nums">
                {treatments.length} {treatments.length === 1 ? 'treatment' : 'treatments'}
              </span>
            </div>

            {treatments.length === 0 ? (
              <div className="py-8 px-4 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                No treatments configured for this hospital yet. Add one below.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
                {treatments.map((t) => {
                  const isEditing = editingId === t.id;
                  if (isEditing) {
                    return (
                      <div key={t.id} className="p-3.5 bg-blue-50/45 space-y-3">
                        <div className="text-xs font-semibold text-blue-800 uppercase tracking-wider">
                          Edit Treatment
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Treatment Name
                            </label>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                            />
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
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Estimated Price (₹)
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={editPrice}
                              onChange={(e) => setEditPrice(e.target.value)}
                              className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Description
                            </label>
                            <input
                              type="text"
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                            />
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="h-8 px-3 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleSaveEdit(t.id)}
                            className="h-8 px-3.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                          >
                            Save Treatment
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={t.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 text-sm">
                            {t.name}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80 text-[11px] font-medium">
                            {t.department}
                          </span>
                          {typeof t.price === 'number' && t.price > 0 && (
                            <span className="inline-flex items-center text-xs font-bold text-slate-700 tabular-nums">
                              {formatCurrency(t.price)}
                            </span>
                          )}
                        </div>
                        {t.description && (
                          <p className="text-xs text-slate-500 truncate">{t.description}</p>
                        )}
                      </div>

                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(t)}
                          aria-label={`Edit ${t.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50/75 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(t.id, t.name)}
                          aria-label={`Delete ${t.name}`}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add New Treatment Form */}
          <form onSubmit={handleAddTreatment} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3" noValidate>
            <div className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
              Add New Treatment / Procedure
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Treatment Name <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Coronary Angioplasty"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setFormError('');
                  }}
                  className="w-full h-10 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Department <span className="text-rose-600">*</span>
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
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Price (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="1500"
                  value={newPrice}
                  onChange={(e) => {
                    setNewPrice(e.target.value);
                    setFormError('');
                  }}
                  className="w-full h-10 px-3 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Description / Details
                </label>
                <input
                  type="text"
                  placeholder="Brief overview of procedure..."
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
              <p role="alert" className="text-xs font-medium text-rose-600">
                {formError}
              </p>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="h-9 inline-flex items-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{submitting ? 'Adding...' : 'Add Treatment'}</span>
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
