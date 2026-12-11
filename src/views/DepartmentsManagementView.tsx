import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Layers,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { Appointment, Department, Doctor, Hospital, UserAccount } from '../types/hms';
import {
  normalizeDepartmentName,
  paginateItems,
  validateDepartmentName,
} from '../utils/hmsLogic';
import { canManageDepartments } from '../utils/rbac';
import { apiFetch } from '../utils/api';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { Pagination } from '../components/Pagination';

interface DepartmentsManagementViewProps {
  currentUser: UserAccount;
  departments: Department[];
  doctors: Doctor[];
  hospitals: Hospital[];
  appointments?: Appointment[];
  loading?: boolean;
  onRefreshData?: () => Promise<void> | void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

export const DepartmentsManagementView: React.FC<DepartmentsManagementViewProps> = ({
  currentUser,
  departments,
  doctors,
  hospitals,
  appointments = [],
  loading = false,
  onRefreshData,
  onNotify,
}) => {
  const canEdit = canManageDepartments(currentUser.role);

  const [searchTerm, setSearchTerm] = useState('');
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editError, setEditError] = useState('');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const usageCounts = useMemo(() => {
    const docCounts = new Map<string, number>();
    const trtCounts = new Map<string, number>();
    const aptCounts = new Map<string, number>();

    for (const doc of doctors) {
      const key = normalizeDepartmentName(doc.department).toLowerCase();
      if (key) docCounts.set(key, (docCounts.get(key) || 0) + 1);
    }

    for (const hosp of hospitals) {
      for (const trt of hosp.treatments || []) {
        const key = normalizeDepartmentName(trt.department).toLowerCase();
        if (key) trtCounts.set(key, (trtCounts.get(key) || 0) + 1);
      }
    }

    for (const apt of appointments) {
      const key = normalizeDepartmentName(apt.department).toLowerCase();
      if (key) aptCounts.set(key, (aptCounts.get(key) || 0) + 1);
    }

    return { docCounts, trtCounts, aptCounts };
  }, [doctors, hospitals, appointments]);

  const filteredDepartments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter((d) =>
      normalizeDepartmentName(d.name).toLowerCase().includes(q)
    );
  }, [departments, searchTerm]);

  const paginated = useMemo(
    () => paginateItems(filteredDepartments, page, pageSize),
    [filteredDepartments, page, pageSize]
  );

  if (!canEdit) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <ShieldAlert className="w-9 h-9 text-rose-500 mx-auto mb-2.5" />
        <h3 className="font-display text-base font-bold text-slate-900">
          Master Admin Access Required
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          Only Master Admin can create, rename, or remove clinical departments.
        </p>
      </div>
    );
  }

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const validation = validateDepartmentName(newName, departments);
    if (!validation.valid) {
      setAddError(validation.error || 'Please enter a valid department name.');
      return;
    }

    setAddError('');
    setSubmitting(true);
    try {
      const res = await apiFetch('/api/departments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: validation.normalized }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not add department.');
      }
      setNewName('');
      onNotify(
        'success',
        'Department Added',
        `"${data.name || validation.normalized}" is now available in all department dropdowns.`
      );
      await onRefreshData?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to add department.';
      setAddError(msg);
      onNotify('error', 'Add Department Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (dept: Department) => {
    setConfirmDeleteId(null);
    setEditingId(dept.id);
    setEditName(dept.name);
    setEditError('');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditName('');
    setEditError('');
  };

  const handleSaveEdit = async (dept: Department) => {
    if (submitting) return;
    const validation = validateDepartmentName(editName, departments, dept.id);
    if (!validation.valid) {
      setEditError(validation.error || 'Please enter a valid department name.');
      return;
    }

    if (validation.normalized === normalizeDepartmentName(dept.name)) {
      handleCancelEdit();
      return;
    }

    setEditError('');
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/departments/${encodeURIComponent(dept.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: validation.normalized }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not update department.');
      }
      handleCancelEdit();
      onNotify(
        'success',
        'Department Updated',
        `Renamed "${dept.name}" to "${validation.normalized}" across the system.`
      );
      await onRefreshData?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update department.';
      setEditError(msg);
      onNotify('error', 'Update Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDepartment = async (dept: Department) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/departments/${encodeURIComponent(dept.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Could not delete department.');
      }
      setConfirmDeleteId(null);
      if (editingId === dept.id) {
        handleCancelEdit();
      }
      onNotify(
        'success',
        'Department Removed',
        `"${dept.name}" has been removed from selectable department dropdowns.`
      );
      await onRefreshData?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to delete department.';
      onNotify('error', 'Delete Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Add Department Bar */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Manage Departments
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Configure centralized medical departments used across doctor profiles, treatment catalogs, and clinical filters.
              </p>
            </div>
          </div>

          <div className="text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 tabular-nums whitespace-nowrap shrink-0 self-start sm:self-auto">
            {departments.length} Active {departments.length === 1 ? 'Department' : 'Departments'}
          </div>
        </div>

        <form
          onSubmit={handleAddDepartment}
          className="pt-4 border-t border-slate-200/80"
          noValidate
        >
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="new-department-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                New Department Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="new-department-name"
                data-testid="new-department-input"
                type="text"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (addError) setAddError('');
                }}
                placeholder="e.g. Gastroenterology, Endocrinology, Pulmonology"
                maxLength={80}
                className={`w-full h-10 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                  addError ? 'border-rose-400' : 'border-slate-300'
                }`}
              />
            </div>

            <button
              type="submit"
              data-testid="add-department-btn"
              disabled={submitting}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>{submitting && !editingId ? 'Adding...' : 'Add Department'}</span>
            </button>
          </div>

          {addError && (
            <div
              role="alert"
              className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{addError}</span>
            </div>
          )}
        </form>
      </div>

      {/* Department Directory Table */}
      <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder="Search departments..."
              aria-label="Search departments"
              className="w-full h-10 pl-9 pr-8 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
            Showing {filteredDepartments.length} of {departments.length} departments
          </div>
        </div>

        <div className="hms-table-wrap">
          <table
            className="hms-table w-full text-left border-collapse"
            data-testid="departments-management-table"
          >
            <thead>
              <tr>
                <th className="py-3.5 px-5 w-16">#</th>
                <th className="py-3.5 px-4 min-w-[240px]">Department Name</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Doctors</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Treatments</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Appointments</th>
                <th className="py-3.5 px-5 text-right whitespace-nowrap w-[180px]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13.5px]">
              {loading && departments.length === 0 ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={6} className="py-4 px-5">
                      <div className="h-4 bg-slate-100 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : paginated.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-4 text-center">
                    <Layers className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">
                      {searchTerm
                        ? 'No departments match your search'
                        : 'No departments configured yet'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {searchTerm
                        ? 'Try clearing your search filter or add a new department above.'
                        : 'Add a medical department above to populate dropdowns across the system.'}
                    </p>
                  </td>
                </tr>
              ) : (
                paginated.items.map((dept, index) => {
                  const key = normalizeDepartmentName(dept.name).toLowerCase();
                  const docCount = usageCounts.docCounts.get(key) || 0;
                  const trtCount = usageCounts.trtCounts.get(key) || 0;
                  const aptCount = usageCounts.aptCounts.get(key) || 0;
                  const isEditing = editingId === dept.id;
                  const isConfirmingDelete = confirmDeleteId === dept.id;
                  const rowNum = (paginated.currentPage - 1) * pageSize + index + 1;

                  return (
                    <tr
                      key={dept.id}
                      data-testid={`department-row-${dept.id}`}
                      className="hover:bg-slate-50/75 transition-colors"
                    >
                      <td className="py-3.5 px-5 align-middle text-xs font-medium text-slate-400 tabular-nums">
                        {rowNum}
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        {isEditing ? (
                          <div className="space-y-1.5 max-w-sm">
                            <input
                              type="text"
                              data-testid={`edit-department-input-${dept.id}`}
                              value={editName}
                              onChange={(e) => {
                                setEditName(e.target.value);
                                if (editError) setEditError('');
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveEdit(dept);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  handleCancelEdit();
                                }
                              }}
                              maxLength={80}
                              autoFocus
                              aria-label={`Edit department ${dept.name}`}
                              className={`w-full h-9 px-3 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 ${
                                editError ? 'border-rose-400' : 'border-blue-400'
                              }`}
                            />
                            {editError && (
                              <p className="text-[11px] font-medium text-rose-600">
                                {editError}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="font-semibold text-slate-900">
                            {dept.name}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-middle text-right text-slate-700 tabular-nums">
                        {docCount}
                      </td>
                      <td className="py-3.5 px-4 align-middle text-right text-slate-700 tabular-nums">
                        {trtCount}
                      </td>
                      <td className="py-3.5 px-4 align-middle text-right text-slate-700 tabular-nums">
                        {aptCount}
                      </td>
                      <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={handleCancelEdit}
                              className="h-8 px-2.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              data-testid={`save-department-btn-${dept.id}`}
                              disabled={submitting}
                              onClick={() => handleSaveEdit(dept)}
                              className="h-8 inline-flex items-center gap-1 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{submitting ? 'Saving...' : 'Save'}</span>
                            </button>
                          </div>
                        ) : isConfirmingDelete ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-8 px-2.5 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              data-testid={`confirm-delete-department-btn-${dept.id}`}
                              disabled={submitting}
                              onClick={() => handleDeleteDepartment(dept)}
                              className="h-8 px-2.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-50 cursor-pointer"
                            >
                              {submitting ? 'Removing...' : 'Remove'}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <IconButtonWithTooltip
                              tooltip="Edit Department Name"
                              ariaLabel={`Edit department ${dept.name}`}
                              icon={Pencil}
                              variant="blue"
                              onClick={() => handleStartEdit(dept)}
                            />
                            <IconButtonWithTooltip
                              tooltip="Delete Department"
                              ariaLabel={`Delete department ${dept.name}`}
                              icon={Trash2}
                              variant="danger"
                              onClick={() => {
                                handleCancelEdit();
                                setConfirmDeleteId(dept.id);
                              }}
                            />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={paginated.currentPage}
          totalPages={paginated.totalPages}
          totalItems={paginated.totalItems}
          startIndex={paginated.startIndex}
          endIndex={paginated.endIndex}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
        />
      </div>
    </div>
  );
};
