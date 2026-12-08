import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import type { Hospital, HospitalStatus } from '../../types/hms';
import { validateHospitalForm } from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';
import { apiFetch } from '../../utils/api';

interface HospitalModalProps {
  open: boolean;
  editingHospital: Hospital | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error', title: string, message?: string) => void;
}

export const HospitalModal: React.FC<HospitalModalProps> = ({
  open,
  editingHospital,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [form, setForm] = useState({
    name: '',
    code: '',
    address: '',
    phone: '',
    email: '',
    contactPerson: '',
    status: 'active' as HospitalStatus,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      if (editingHospital) {
        setForm({
          name: editingHospital.name,
          code: editingHospital.code,
          address: editingHospital.address,
          phone: editingHospital.phone,
          email: editingHospital.email,
          contactPerson: editingHospital.contactPerson,
          status: editingHospital.status,
        });
      } else {
        setForm({
          name: '',
          code: '',
          address: '',
          phone: '',
          email: '',
          contactPerson: '',
          status: 'active',
        });
      }
      setErrors({});
      setSubmitting(false);
    }
  }, [open, editingHospital]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validationErrors = validateHospitalForm(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      const url = editingHospital
        ? `/api/hospitals/${editingHospital.id}`
        : '/api/hospitals';
      const method = editingHospital ? 'PUT' : 'POST';

      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors({ general: data?.error || 'Unable to save hospital details.' });
        onNotify('error', 'Save Failed', data?.error || 'Unable to save hospital details.');
        return;
      }

      onNotify(
        'success',
        editingHospital ? 'Hospital Updated' : 'Hospital Registered',
        `${form.name} (${form.code}) saved successfully.`
      );
      await onSuccess();
      onClose();
    } catch {
      setErrors({ general: 'Unable to reach the server. Please try again.' });
      onNotify('error', 'Save Failed', 'Unable to reach the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hospital-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2 id="hospital-modal-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
              {editingHospital ? 'Edit Hospital Facility' : 'Register New Hospital'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure facility details, primary contact, and portal access status.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close hospital modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col" autoComplete="off" noValidate>
          <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
            {errors.general && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                {errors.general}
              </div>
            )}
            <div>
              <label htmlFor="hosp-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Hospital Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="hosp-name"
                type="text"
                autoComplete="off"
                placeholder="St. Mary Medical Center"
                value={form.name}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, name: e.target.value }));
                  setErrors((prev) => ({ ...prev, name: '' }));
                }}
                className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                  errors.name ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="hosp-code" className="block text-xs font-semibold text-slate-700 mb-1">
                  Facility Code <span className="text-rose-600">*</span>
                </label>
                <input
                  id="hosp-code"
                  type="text"
                  placeholder="SMC"
                  value={form.code}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }));
                    setErrors((prev) => ({ ...prev, code: '' }));
                  }}
                  className={`w-full h-10 px-3 text-sm font-mono bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.code ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.code && <p className="text-xs text-rose-600 mt-1">{errors.code}</p>}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Access Status
                </label>
                <SearchableSelect
                  ariaLabel="Hospital access status"
                  searchable={false}
                  value={form.status}
                  onChange={(val) =>
                    setForm((prev) => ({ ...prev, status: val as HospitalStatus }))
                  }
                  options={[
                    { value: 'active', label: 'Active' },
                    { value: 'inactive', label: 'Inactive' },
                    { value: 'suspended', label: 'Suspended' },
                  ]}
                />
              </div>
            </div>

            <div>
              <label htmlFor="hosp-address" className="block text-xs font-semibold text-slate-700 mb-1">
                Address <span className="text-rose-600">*</span>
              </label>
              <input
                id="hosp-address"
                type="text"
                placeholder="100 Hospital Way, Suite 200"
                value={form.address}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, address: e.target.value }));
                  setErrors((prev) => ({ ...prev, address: '' }));
                }}
                className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                  errors.address ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {errors.address && <p className="text-xs text-rose-600 mt-1">{errors.address}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="hosp-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                  Contact Phone <span className="text-rose-600">*</span>
                </label>
                <input
                  id="hosp-phone"
                  type="text"
                  placeholder="+1 555-0900"
                  value={form.phone}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, phone: e.target.value }));
                    setErrors((prev) => ({ ...prev, phone: '' }));
                  }}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                    errors.phone ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone}</p>}
              </div>

              <div>
                <label htmlFor="hosp-email" className="block text-xs font-semibold text-slate-700 mb-1">
                  Login / Portal Email <span className="text-rose-600">*</span>
                </label>
                <input
                  id="hosp-email"
                  type="email"
                  placeholder="admin@stmary.hms"
                  value={form.email}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, email: e.target.value }));
                    setErrors((prev) => ({ ...prev, email: '' }));
                  }}
                  className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                    errors.email ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {errors.email && <p className="text-xs text-rose-600 mt-1">{errors.email}</p>}
              </div>
            </div>

            <div>
              <label htmlFor="hosp-contact" className="block text-xs font-semibold text-slate-700 mb-1">
                Primary Contact Person <span className="text-rose-600">*</span>
              </label>
              <input
                id="hosp-contact"
                type="text"
                placeholder="Dr. John Hayes"
                value={form.contactPerson}
                onChange={(e) => {
                  setForm((prev) => ({ ...prev, contactPerson: e.target.value }));
                  setErrors((prev) => ({ ...prev, contactPerson: '' }));
                }}
                className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                  errors.contactPerson ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {errors.contactPerson && (
                <p className="text-xs text-rose-600 mt-1">{errors.contactPerson}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80 shrink-0">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 cursor-pointer whitespace-nowrap transition-colors shadow-xs"
            >
              {submitting
                ? 'Saving...'
                : editingHospital
                ? 'Save Changes'
                : 'Register Hospital'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
