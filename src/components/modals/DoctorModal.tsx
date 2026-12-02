import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import type { Hospital, RoleMode } from '../../types/hms';
import { DEPARTMENTS } from '../../types/hms';
import { SearchableSelect } from '../SearchableSelect';
import { apiFetch } from '../../utils/api';

interface DoctorModalProps {
  open: boolean;
  role: RoleMode;
  selectedHospital: Hospital | null;
  hospitals: Hospital[];
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error', title: string, message?: string) => void;
}

export const DoctorModal: React.FC<DoctorModalProps> = ({
  open,
  role,
  selectedHospital,
  hospitals,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const [form, setForm] = useState({
    hospitalId: '',
    name: '',
    department: 'Cardiology',
    specialization: '',
    phone: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({
        hospitalId: role === 'hospital' && selectedHospital ? selectedHospital.id : '',
        name: '',
        department: 'Cardiology',
        specialization: '',
        phone: '',
      });
      setErrors({});
      setSubmitting(false);
    }
  }, [open, role, selectedHospital]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const errs: Record<string, string> = {};
    const targetHospId =
      role === 'hospital' && selectedHospital ? selectedHospital.id : form.hospitalId;
    if (!targetHospId) errs.hospitalId = 'Please select a hospital.';
    if (!form.name.trim()) errs.name = 'Doctor name is required.';
    if (!form.department) errs.department = 'Department is required.';
    if (!form.phone.trim()) errs.phone = 'Contact phone is required.';

    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/doctors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, hospitalId: targetHospId }),
      });
      if (!res.ok) throw new Error('Failed to add doctor');

      onNotify('success', 'Doctor Added', `${form.name} assigned to ${form.department}.`);
      await onSuccess();
      onClose();
    } catch {
      onNotify('error', 'Save Failed', 'Unable to register doctor.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doctor-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-md w-full max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <h2 id="doctor-modal-title" className="text-lg font-semibold text-slate-900">
              Add Physician
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Assign a doctor to a hospital department.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add doctor modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 sm:p-6 space-y-4" noValidate>
          {role === 'admin' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Hospital <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select hospital"
                placeholder="Choose hospital"
                error={Boolean(errors.hospitalId)}
                value={form.hospitalId}
                onChange={(val) => {
                  setForm((prev) => ({ ...prev, hospitalId: val }));
                  setErrors((prev) => ({ ...prev, hospitalId: '' }));
                }}
                options={hospitals.map((h) => ({ value: h.id, label: h.name }))}
              />
              {errors.hospitalId && (
                <p className="text-xs text-rose-600 mt-1">{errors.hospitalId}</p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="doc-name" className="block text-xs font-medium text-slate-700 mb-1">
              Doctor Full Name <span className="text-rose-600">*</span>
            </label>
            <input
              id="doc-name"
              type="text"
              placeholder="Dr. Sarah Connor"
              value={form.name}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, name: e.target.value }));
                setErrors((prev) => ({ ...prev, name: '' }));
              }}
              className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 ${
                errors.name ? 'border-rose-400' : 'border-slate-300'
              }`}
            />
            {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department <span className="text-rose-600">*</span>
            </label>
            <SearchableSelect
              ariaLabel="Select department"
              value={form.department}
              onChange={(val) => setForm((prev) => ({ ...prev, department: val }))}
              options={DEPARTMENTS.map((d) => ({ value: d, label: d }))}
            />
          </div>

          <div>
            <label htmlFor="doc-spec" className="block text-xs font-medium text-slate-700 mb-1">
              Specialization
            </label>
            <input
              id="doc-spec"
              type="text"
              placeholder="e.g. Interventional Cardiology"
              value={form.specialization}
              onChange={(e) => setForm((prev) => ({ ...prev, specialization: e.target.value }))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
            />
          </div>

          <div>
            <label htmlFor="doc-phone" className="block text-xs font-medium text-slate-700 mb-1">
              Phone <span className="text-rose-600">*</span>
            </label>
            <input
              id="doc-phone"
              type="text"
              placeholder="+1 555-7777"
              value={form.phone}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, phone: e.target.value }));
                setErrors((prev) => ({ ...prev, phone: '' }));
              }}
              className={`w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 tabular-nums ${
                errors.phone ? 'border-rose-400' : 'border-slate-300'
              }`}
            />
            {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone}</p>}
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
              {submitting ? 'Adding...' : 'Add Doctor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
