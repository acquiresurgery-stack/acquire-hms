import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Building2,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  COUNTRY_CODES,
  type Hospital,
  type UserAccount,
  type UserRole,
  type UserStatus,
} from '../types/hms';
import {
  isValidPhoneNumber,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_PERMISSION_MATRIX,
  splitPhoneWithCountryCode,
  USER_ROLES,
} from '../utils/rbac';
import { apiFetch } from '../utils/api';

interface UsersPermissionsViewProps {
  currentUser: UserAccount;
  hospitals: Hospital[];
  scopedHospital?: Hospital | null;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}

const ROLE_BADGE_CLASSES: Record<UserRole, string> = {
  admin: 'bg-slate-900 text-white border-slate-900',
  sales: 'bg-sky-50 text-sky-800 border-sky-200',
  front_desk: 'bg-amber-50 text-amber-800 border-amber-200',
  hospital_admin: 'bg-violet-50 text-violet-800 border-violet-200',
};

export const UsersPermissionsView: React.FC<UsersPermissionsViewProps> = ({
  currentUser,
  hospitals,
  scopedHospital = null,
  onNotify,
}) => {
  const isHospitalAdminMode = currentUser.role === 'hospital_admin';
  const assignableRoles: UserRole[] = isHospitalAdminMode
    ? ['front_desk', 'hospital_admin']
    : USER_ROLES;

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'All' | UserRole>('All');
  const [demoManagedByEnv, setDemoManagedByEnv] = useState(false);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [name, setName] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>(isHospitalAdminMode ? 'front_desk' : 'sales');
  const [hospitalId, setHospitalId] = useState<string>(scopedHospital?.id || hospitals[0]?.id || '');
  const [status, setStatus] = useState<UserStatus>('active');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Controlled Demo Setup modal state (Master Admin only)
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoPasscode, setDemoPasscode] = useState('');
  const [showDemoPasscode, setShowDemoPasscode] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);
  const [demoFormError, setDemoFormError] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const [res, statusRes] = await Promise.all([
        apiFetch('/api/users', { cache: 'no-store' }),
        apiFetch('/api/auth/status', { cache: 'no-store' }),
      ]);
      const data = await res.json().catch(() => []);
      if (!res.ok) {
        onNotify('error', 'Failed to Load Users', data?.error || 'Unable to fetch user accounts.');
        return;
      }
      setUsers(Array.isArray(data) ? data : []);
      if (statusRes.ok) {
        const statusData = await statusRes.json().catch(() => ({}));
        setDemoManagedByEnv(Boolean(statusData?.demoManagedByEnv));
      }
    } catch {
      onNotify('error', 'Network Error', 'Unable to fetch user accounts.');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'All' && u.role !== roleFilter) return false;
      if (q) {
        const hospName = hospitals.find((h) => h.id === u.hospitalId)?.name || '';
        return (
          u.name.toLowerCase().includes(q) ||
          String(u.phone || '').toLowerCase().includes(q) ||
          String(u.email || '').toLowerCase().includes(q) ||
          ROLE_LABELS[u.role].toLowerCase().includes(q) ||
          hospName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, searchTerm, roleFilter, hospitals]);

  const openCreateModal = () => {
    setEditingUser(null);
    setName('');
    setCountryCode('+91');
    setPhone('');
    setEmail('');
    setRole(isHospitalAdminMode ? 'front_desk' : 'sales');
    setHospitalId(
      isHospitalAdminMode
        ? scopedHospital?.id || currentUser.hospitalId || ''
        : hospitals[0]?.id || ''
    );
    setStatus('active');
    setPassword('');
    setShowPassword(false);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (u: UserAccount) => {
    const split = splitPhoneWithCountryCode(u.phone || '');
    setEditingUser(u);
    setName(u.name);
    setCountryCode(split.countryCode);
    setPhone(split.localPhone);
    setEmail(u.email || '');
    setRole(u.role);
    setHospitalId(
      u.hospitalId ||
        (isHospitalAdminMode ? scopedHospital?.id || currentUser.hospitalId || '' : hospitals[0]?.id || '')
    );
    setStatus(u.status);
    setPassword('');
    setShowPassword(false);
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName) {
      setFormError('Full name is required.');
      return;
    }
    if (!cleanPhone || !isValidPhoneNumber(cleanPhone, countryCode)) {
      setFormError('Please enter a valid phone number for the selected country code.');
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!editingUser && password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }
    if (editingUser && password && password.length < 6) {
      setFormError('New password must be at least 6 characters.');
      return;
    }
    const needsHospital = role === 'front_desk' || role === 'hospital_admin';
    const targetHospitalId = isHospitalAdminMode
      ? scopedHospital?.id || currentUser.hospitalId || ''
      : needsHospital
        ? hospitalId
        : null;

    if (needsHospital && !targetHospitalId) {
      setFormError('Please assign a hospital for this role.');
      return;
    }

    setSubmitting(true);
    try {
      const url = editingUser ? `/api/users/${editingUser.id}` : '/api/users';
      const method = editingUser ? 'PUT' : 'POST';
      const bodyPayload: Record<string, unknown> = {
        name: cleanName,
        countryCode,
        phone: cleanPhone,
        email: cleanEmail,
        role,
        hospitalId: needsHospital ? targetHospitalId : null,
        status,
      };
      if (password) {
        bodyPayload.password = password;
      }

      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data?.error || 'Unable to save user.');
        return;
      }

      onNotify(
        'success',
        editingUser ? 'User Updated' : 'User Created',
        `${data.name} (${ROLE_LABELS[data.role as UserRole]}) saved.`
      );
      setModalOpen(false);
      await loadUsers();
    } catch {
      setFormError('Network error while saving user.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDemoAccounts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (demoSubmitting) return;
    setDemoFormError('');

    if (demoPasscode.length < 6) {
      setDemoFormError('Demo testing passcode must be at least 6 characters.');
      return;
    }

    setDemoSubmitting(true);
    try {
      const res = await apiFetch('/api/auth/demo-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: demoPasscode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDemoFormError(data?.error || 'Unable to configure demo accounts.');
        return;
      }
      setDemoPasscode('');
      setDemoModalOpen(false);
      onNotify(
        'success',
        'Demo Accounts Ready',
        'All 4 demo testing accounts are active for phone login.'
      );
      await loadUsers();
    } catch {
      setDemoFormError('Network error while configuring demo accounts.');
    } finally {
      setDemoSubmitting(false);
    }
  };

  const handleDeleteUser = async (u: UserAccount) => {
    if (u.id === currentUser.id) {
      onNotify('error', 'Action Not Allowed', 'You cannot delete your currently signed-in account.');
      return;
    }
    try {
      const res = await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', 'Delete Failed', data?.error || 'Unable to remove user.');
        return;
      }
      onNotify('info', 'User Removed', `${u.name} has been deleted.`);
      await loadUsers();
    } catch {
      onNotify('error', 'Network Error', 'Unable to delete user.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:px-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200/80 text-blue-700 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              {isHospitalAdminMode
                ? `Hospital User Management — ${scopedHospital?.name || 'Assigned Hospital'}`
                : 'Users, Roles & Permissions'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isHospitalAdminMode
                ? 'Manage Front Desk and Hospital Admin phone-login accounts scoped strictly to your hospital.'
                : 'Manage Admin, Sales, Front Desk, and Hospital Admin phone-login accounts with hospital assignments and role boundaries.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadUsers}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {currentUser.role === 'admin' && !demoManagedByEnv && (
            <button
              type="button"
              onClick={() => {
                setDemoPasscode('');
                setShowDemoPasscode(false);
                setDemoFormError('');
                setDemoModalOpen(true);
              }}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-xs font-semibold text-teal-800 transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Demo Accounts</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add User</span>
          </button>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search user name, phone, role, or hospital..."
              aria-label="Search users"
              className="w-full h-[38px] pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="user-role-filter" className="text-xs font-semibold text-slate-600">
              Role:
            </label>
            <select
              id="user-role-filter"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'All' | UserRole)}
              className="h-[38px] bg-white border border-slate-300 rounded-xl px-3 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            >
              <option value="All">All Roles</option>
              {assignableRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#f4f7fb] border-b border-slate-200 text-xs font-bold text-slate-700 tracking-[0.015em]">
                <th className="py-3.5 px-5 whitespace-nowrap">User &amp; Phone</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Role</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Assigned Hospital</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-3.5 px-5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={5} className="py-4 px-5">
                      <div className="h-4 bg-slate-100 rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-500">
                    No matching user accounts found. Click &ldquo;Add User&rdquo; to provision a team
                    member.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const assignedHosp = hospitals.find((h) => h.id === u.hospitalId);
                  const isSelf = u.id === currentUser.id;
                  return (
                    <tr
                      key={u.id}
                      className="odd:bg-white even:bg-slate-50/45 hover:bg-blue-50/40 transition-colors"
                    >
                      <td className="py-3.5 px-5 align-middle">
                        <div className="font-semibold text-slate-900 flex items-center gap-2">
                          <span>{u.name}</span>
                          {isSelf && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              You
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-600 mt-0.5">
                          {u.phone || '—'}
                        </div>
                        {u.email && (
                          <div className="text-[11px] text-slate-400 mt-0.5">{u.email}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                            ROLE_BADGE_CLASSES[u.role]
                          }`}
                        >
                          {ROLE_LABELS[u.role]}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-middle text-slate-700 font-medium">
                        {u.role === 'admin' || u.role === 'sales' ? (
                          <span className="text-xs text-slate-500">All Hospitals (Central)</span>
                        ) : assignedHosp ? (
                          <span>
                            {assignedHosp.name}{' '}
                            <span className="text-xs font-mono text-slate-400">
                              ({assignedHosp.code})
                            </span>
                          </span>
                        ) : (
                          <span className="text-xs text-rose-600">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                            u.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              u.status === 'active' ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                          {u.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Role & Permission Matrix Reference */}
      <div className="bg-white border border-slate-200/90 rounded-2xl shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-blue-600" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">Role &amp; Permission Matrix</h3>
            <p className="text-xs text-slate-500">
              Enforced across UI menus, direct URL routing, and API endpoints.
            </p>
          </div>
        </div>
        <div className="hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f4f7fb] border-b border-slate-200 font-bold text-slate-700">
                <th className="py-3 px-5">Section</th>
                <th className="py-3 px-4">Admin</th>
                <th className="py-3 px-4">Sales</th>
                <th className="py-3 px-4">Front Desk</th>
                <th className="py-3 px-4">Hospital Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ROLE_PERMISSION_MATRIX.map((row) => (
                <tr key={row.section} className="odd:bg-white even:bg-slate-50/45">
                  <td className="py-3 px-5 font-semibold text-slate-900">{row.section}</td>
                  <td className="py-3 px-4 text-slate-700">{row.admin}</td>
                  <td className="py-3 px-4 text-slate-700">{row.sales}</td>
                  <td className="py-3 px-4 text-slate-700">{row.front_desk}</td>
                  <td className="py-3 px-4 text-slate-700">{row.hospital_admin}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit User Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
              <div>
                <h3 id="user-modal-title" className="text-base font-bold text-slate-900">
                  {editingUser ? `Edit User — ${editingUser.name}` : 'Create Role Account'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assign phone login credentials, role scope, and hospital permissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close user modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="overflow-y-auto p-6 space-y-4" noValidate>
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

              <div>
                <label htmlFor="user-name" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Full Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="user-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="user-phone" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Phone Number (Login ID) <span className="text-rose-600">*</span>
                </label>
                <div className="flex gap-2">
                  <select
                    id="user-country-code"
                    aria-label="Country code"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="h-10 px-2.5 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 shrink-0"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                  <div className="relative flex-1">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <input
                      id="user-phone"
                      type="tel"
                      inputMode="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="9876543210"
                      className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="user-email" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Email Address <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="user-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="priya@hospital.org"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="user-role" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Assigned Role <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="user-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    disabled={editingUser?.id === currentUser.id}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 disabled:bg-slate-50"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="user-status" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Account Status
                  </label>
                  <select
                    id="user-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as UserStatus)}
                    disabled={editingUser?.id === currentUser.id}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 disabled:bg-slate-50"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2">
                <UserCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>{ROLE_DESCRIPTIONS[role]}</span>
              </div>

              {(role === 'front_desk' || role === 'hospital_admin') && (
                <div>
                  <label
                    htmlFor="user-hospital"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Assigned Hospital <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <select
                      id="user-hospital"
                      value={hospitalId}
                      onChange={(e) => setHospitalId(e.target.value)}
                      disabled={isHospitalAdminMode}
                      className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600 disabled:bg-slate-50"
                    >
                      {hospitals.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name} ({h.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="user-password"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  {editingUser ? 'New Password (optional)' : 'Password'}{' '}
                  {!editingUser && <span className="text-rose-600">*</span>}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    id="user-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editingUser ? 'Leave blank to keep existing password' : 'Minimum 6 characters'}
                    className="w-full h-10 pl-9 pr-9 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9.5 px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-9.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'Saving...' : editingUser ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Controlled Demo Testing Accounts Setup Modal (Admin only) */}
      {demoModalOpen && currentUser.role === 'admin' && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-setup-modal-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full flex flex-col">
            <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
              <div>
                <h3 id="demo-setup-modal-title" className="text-base font-bold text-slate-900">
                  Configure Demo Login Accounts
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Provision or update the passcode for all 4 role demo accounts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDemoModalOpen(false)}
                aria-label="Close demo accounts modal"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDemoAccounts} className="p-6 space-y-4" noValidate>
              {demoFormError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {demoFormError}
                </div>
              )}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <div className="font-semibold text-slate-800">4 Provisioned Demo Phone Numbers:</div>
                <div>Admin Demo: <span className="font-mono">+91 9000000001</span></div>
                <div>Sales Demo: <span className="font-mono">+91 9000000002</span></div>
                <div>Front Desk Demo: <span className="font-mono">+91 9000000003</span></div>
                <div>Hospital Admin Demo: <span className="font-mono">+91 9000000004</span></div>
              </div>

              <div>
                <label
                  htmlFor="admin-demo-passcode"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Demo Testing Passcode <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    id="admin-demo-passcode"
                    type={showDemoPasscode ? 'text' : 'password'}
                    value={demoPasscode}
                    onChange={(e) => setDemoPasscode(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full h-10 pl-9 pr-9 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDemoPasscode((prev) => !prev)}
                    aria-label={showDemoPasscode ? 'Hide demo passcode' : 'Show demo passcode'}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showDemoPasscode ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(false)}
                  className="h-9.5 px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={demoSubmitting}
                  className="h-9.5 px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-xs font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  {demoSubmitting ? 'Saving...' : 'Save Demo Passcode'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
