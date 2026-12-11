import React, { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { Department, Doctor, Hospital, RoleMode } from '../../types/hms';
import { resolveDepartmentOptions } from '../../utils/hmsLogic';
import { SearchableSelect } from '../SearchableSelect';
import { apiFetch } from '../../utils/api';

interface DoctorModalProps {
  open: boolean;
  role: RoleMode;
  selectedHospital: Hospital | null;
  hospitals: Hospital[];
  departments?: Department[];
  editingDoctor?: Doctor | null;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error', title: string, message?: string) => void;
}

export const DoctorModal: React.FC<DoctorModalProps> = ({
  open,
  role,
  selectedHospital,
  hospitals,
  departments,
  editingDoctor,
  onClose,
  onSuccess,
  onNotify,
}) => {
  const departmentNames = resolveDepartmentOptions(departments);
  const defaultDepartment = departmentNames.includes('Cardiology')
    ? 'Cardiology'
    : departmentNames[0] || '';

  const [form, setForm] = useState({
    hospitalId: '',
    name: '',
    department: defaultDepartment,
    specialization: '',
    phone: '',
    treatmentsText: '',
    minSurgeryCost: '',
    maxSurgeryCost: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const initializedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open) {
      initializedKeyRef.current = '';
      setForm({
        hospitalId: '',
        name: '',
        department: defaultDepartment,
        specialization: '',
        phone: '',
        treatmentsText: '',
        minSurgeryCost: '',
        maxSurgeryCost: '',
      });
      setErrors({});
      setSubmitting(false);
      return;
    }

    const sessionKey = editingDoctor
      ? `edit::${editingDoctor.id}`
      : `add::${role}::${selectedHospital?.id || ''}`;
    if (initializedKeyRef.current === sessionKey) {
      return;
    }
    initializedKeyRef.current = sessionKey;

    if (editingDoctor) {
      setForm({
        hospitalId: editingDoctor.hospitalId || '',
        name: editingDoctor.name || '',
        department: editingDoctor.department || defaultDepartment,
        specialization: editingDoctor.specialization || '',
        phone: editingDoctor.phone || '',
        treatmentsText: Array.isArray(editingDoctor.treatments)
          ? editingDoctor.treatments.join(', ')
          : '',
        minSurgeryCost:
          typeof editingDoctor.minSurgeryCost === 'number' && editingDoctor.minSurgeryCost > 0
            ? String(editingDoctor.minSurgeryCost)
            : '',
        maxSurgeryCost:
          typeof editingDoctor.maxSurgeryCost === 'number' && editingDoctor.maxSurgeryCost > 0
            ? String(editingDoctor.maxSurgeryCost)
            : '',
      });
    } else {
      setForm({
        hospitalId: role === 'hospital' && selectedHospital ? selectedHospital.id : '',
        name: '',
        department: defaultDepartment,
        specialization: '',
        phone: '',
        treatmentsText: '',
        minSurgeryCost: '',
        maxSurgeryCost: '',
      });
    }
    setErrors({});
    setSubmitting(false);
  }, [open, role, selectedHospital, editingDoctor, defaultDepartment]);

  if (!open) return null;

  const isEditing = Boolean(editingDoctor);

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

    const parsedTreatments = form.treatmentsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const minNum = form.minSurgeryCost.trim() ? Number(form.minSurgeryCost) : undefined;
    const maxNum = form.maxSurgeryCost.trim()
      ? Number(form.maxSurgeryCost)
      : minNum;

    setSubmitting(true);
    try {
      const url = isEditing && editingDoctor ? `/api/doctors/${editingDoctor.id}` : '/api/doctors';
      const method = isEditing ? 'PUT' : 'POST';
      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hospitalId: targetHospId,
          name: form.name.trim(),
          department: form.department,
          specialization: form.specialization.trim(),
          phone: form.phone.trim(),
          treatments: parsedTreatments,
          minSurgeryCost:
            typeof minNum === 'number' && !Number.isNaN(minNum) && minNum >= 0
              ? minNum
              : undefined,
          maxSurgeryCost:
            typeof maxNum === 'number' && !Number.isNaN(maxNum) && maxNum >= 0
              ? maxNum
              : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Failed to save doctor');

      onNotify(
        'success',
        isEditing ? 'Doctor Updated' : 'Doctor Added',
        `${form.name} ${isEditing ? 'updated' : 'assigned'} under ${form.department}.`
      );
      await onSuccess();
      onClose();
    } catch (err: any) {
      onNotify('error', 'Save Failed', err?.message || 'Unable to save doctor.');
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
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 bg-white shrink-0">
          <div className="min-w-0">
            <h2 id="doctor-modal-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
              {isEditing ? 'Edit Physician Details' : 'Add Physician'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEditing
                ? 'Update doctor profile, treatments performed, and surgery cost range.'
                : 'Assign a doctor to a hospital department.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close doctor modal"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col" noValidate>
          <div className="overflow-y-auto p-5 sm:p-6 space-y-4">
            {role === 'admin' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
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
              <label htmlFor="doc-name" className="block text-xs font-semibold text-slate-700 mb-1">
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
                className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                  errors.name ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {errors.name && <p className="text-xs text-rose-600 mt-1">{errors.name}</p>}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Department <span className="text-rose-600">*</span>
              </label>
              <SearchableSelect
                ariaLabel="Select department"
                placeholder="Choose department"
                error={Boolean(errors.department)}
                value={form.department}
                onChange={(val) => {
                  setForm((prev) => ({ ...prev, department: val }));
                  setErrors((prev) => ({ ...prev, department: '' }));
                }}
                options={departmentNames.map((d) => ({ value: d, label: d }))}
              />
              {errors.department && (
                <p className="text-xs text-rose-600 mt-1">{errors.department}</p>
              )}
            </div>

            <div>
              <label htmlFor="doc-spec" className="block text-xs font-semibold text-slate-700 mb-1">
                Specialization
              </label>
              <input
                id="doc-spec"
                type="text"
                placeholder="e.g. Laparoscopic & General Surgery"
                value={form.specialization}
                onChange={(e) => setForm((prev) => ({ ...prev, specialization: e.target.value }))}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="doc-treatments" className="block text-xs font-semibold text-slate-700 mb-1">
                Treatments / Surgeries Performed
              </label>
              <input
                id="doc-treatments"
                type="text"
                placeholder="e.g. Hernia, Gallstone, Piles, Fibroid"
                value={form.treatmentsText}
                onChange={(e) => setForm((prev) => ({ ...prev, treatmentsText: e.target.value }))}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Comma-separated list of treatments and surgeries performed by this doctor.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="doc-min-cost" className="block text-xs font-semibold text-slate-700 mb-1">
                  Min Surgery Cost (₹)
                </label>
                <input
                  id="doc-min-cost"
                  type="number"
                  min={0}
                  placeholder="30000"
                  value={form.minSurgeryCost}
                  onChange={(e) => setForm((prev) => ({ ...prev, minSurgeryCost: e.target.value }))}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="doc-max-cost" className="block text-xs font-semibold text-slate-700 mb-1">
                  Max Surgery Cost (₹)
                </label>
                <input
                  id="doc-max-cost"
                  type="number"
                  min={0}
                  placeholder="50000"
                  value={form.maxSurgeryCost}
                  onChange={(e) => setForm((prev) => ({ ...prev, maxSurgeryCost: e.target.value }))}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                />
              </div>
            </div>

            <div>
              <label htmlFor="doc-phone" className="block text-xs font-semibold text-slate-700 mb-1">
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
                className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums ${
                  errors.phone ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
              {errors.phone && <p className="text-xs text-rose-600 mt-1">{errors.phone}</p>}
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
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Doctor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
