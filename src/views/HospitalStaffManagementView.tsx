import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Building2,
  Plus,
  RefreshCw,
  Trash2,
  Power,
  Stethoscope,
  X,
  KeyRound,
  Edit3,
  UserCheck,
  UserX,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { Hospital, UserAccount, UserStatus } from '../types/hms';
import { apiFetch } from '../utils/api';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { ActionMenu } from '../components/ActionMenu';

interface HospitalStaffManagementViewProps {
  currentUser: UserAccount;
  hospitals: Hospital[];
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onManageTreatments: (hospital: Hospital) => void;
  onEditHospital: (hospital: Hospital) => void;
  onChangeHospitalStatus: (hospital: Hospital, status: 'active' | 'inactive' | 'suspended') => void;
  onDeleteHospital: (hospital: Hospital) => void;
  onRefreshHospitals: () => Promise<void> | void;
}

export const HospitalStaffManagementView: React.FC<HospitalStaffManagementViewProps> = ({
  currentUser,
  hospitals,
  onNotify,
  onManageTreatments,
  onEditHospital,
  onChangeHospitalStatus,
  onDeleteHospital,
  onRefreshHospitals,
}) => {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showRegisterHospitalForm, setShowRegisterHospitalForm] = useState(false);

  // Hospital Registration & Admin Form State (Section A)
  const [hospName, setHospName] = useState('');
  const [hospEmail, setHospEmail] = useState('');
  const [hospPhone, setHospPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [registeringHospital, setRegisteringHospital] = useState(false);
  const [hospFormError, setHospFormError] = useState('');

  // Front Desk Modal State
  const [frontDeskModalOpen, setFrontDeskModalOpen] = useState(false);
  const [targetHospitalForFd, setTargetHospitalForFd] = useState<Hospital | null>(null);
  const [fdName, setFdName] = useState('');
  const [fdPhone, setFdPhone] = useState('');
  const [fdEmail, setFdEmail] = useState('');
  const [fdPassword, setFdPassword] = useState('');
  const [showFdPassword, setShowFdPassword] = useState(false);
  const [fdStatus, setFdStatus] = useState<UserStatus>('active');
  const [submittingFd, setSubmittingFd] = useState(false);
  const [fdModalError, setFdModalError] = useState('');

  // Sales Staff Modal State (Section B)
  const [salesModalOpen, setSalesModalOpen] = useState(false);
  const [salesModalMode, setSalesModalMode] = useState<'create' | 'edit' | 'reset_password'>('create');
  const [editingSalesUser, setEditingSalesUser] = useState<UserAccount | null>(null);
  const [salesName, setSalesName] = useState('');
  const [salesPhone, setSalesPhone] = useState('');
  const [salesEmail, setSalesEmail] = useState('');
  const [salesPassword, setSalesPassword] = useState('');
  const [showSalesPassword, setShowSalesPassword] = useState(false);
  const [salesStatus, setSalesStatus] = useState<UserStatus>('active');
  const [submittingSales, setSubmittingSales] = useState(false);
  const [salesModalError, setSalesModalError] = useState('');
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/users', { cache: 'no-store' });
      const data = await res.json().catch(() => []);
      if (res.ok && Array.isArray(data)) {
        setUsers(data);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const frontDeskUsers = useMemo(() => users.filter((u) => u.role === 'front_desk'), [users]);
  const salesUsers = useMemo(() => users.filter((u) => u.role === 'sales'), [users]);
  const hospitalAdminUsers = useMemo(() => users.filter((u) => u.role === 'hospital_admin'), [users]);

  // Register Hospital Handler
  const handleRegisterHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    if (registeringHospital) return;
    setHospFormError('');

    if (!hospName.trim() || !hospEmail.trim() || !hospPhone.trim() || !adminPassword) {
      setHospFormError('All fields (Hospital Name, Email, Mobile Number, Hospital Admin Password) are required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hospEmail.trim())) {
      setHospFormError('Please enter a valid email address.');
      return;
    }
    if (adminPassword.length < 6) {
      setHospFormError('Hospital Admin password must be at least 6 characters.');
      return;
    }

    setRegisteringHospital(true);
    try {
      const res = await apiFetch('/api/hospitals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: hospName.trim(),
          phone: hospPhone.trim(),
          email: hospEmail.trim(),
          adminEmail: hospEmail.trim(),
          adminPassword,
          adminName: `${hospName.trim()} Admin`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHospFormError(data?.error || 'Could not register hospital.');
        return;
      }

      onNotify('success', 'Hospital Registered', `Successfully registered ${hospName} and created Hospital Admin account.`);
      setHospName('');
      setHospEmail('');
      setHospPhone('');
      setAdminPassword('');
      setShowRegisterHospitalForm(false);
      await onRefreshHospitals();
      await loadUsers();
    } catch {
      setHospFormError('Network error while registering hospital.');
    } finally {
      setRegisteringHospital(false);
    }
  };

  // Open Front Desk Modal for Hospital
  const openFrontDeskModal = (hospital: Hospital) => {
    setTargetHospitalForFd(hospital);
    const existing = frontDeskUsers.find((u) => u.hospitalId === hospital.id);
    if (existing) {
      setFdName(existing.name);
      setFdPhone(existing.phone);
      setFdEmail(existing.email || '');
      setFdPassword('');
      setFdStatus(existing.status);
    } else {
      setFdName('');
      setFdPhone('');
      setFdEmail('');
      setFdPassword('');
      setFdStatus('active');
    }
    setFdModalError('');
    setFrontDeskModalOpen(true);
  };

  const handleSaveFrontDesk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetHospitalForFd || submittingFd) return;
    setFdModalError('');

    if (!fdName.trim() || !fdPhone.trim() || !fdEmail.trim()) {
      setFdModalError('Full Name, Phone Number, and Email are required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fdEmail.trim())) {
      setFdModalError('Please enter a valid Email address.');
      return;
    }

    const existing = frontDeskUsers.find((u) => u.hospitalId === targetHospitalForFd.id);
    if (!existing && (!fdPassword || fdPassword.length < 6)) {
      setFdModalError('Password must be at least 6 characters for a new Front Desk account.');
      return;
    }
    if (fdPassword && fdPassword.length < 6) {
      setFdModalError('Password must be at least 6 characters.');
      return;
    }

    setSubmittingFd(true);
    try {
      if (existing) {
        const payload: Record<string, unknown> = {
          name: fdName.trim(),
          countryCode: '+91',
          phone: fdPhone.trim(),
          email: fdEmail.trim(),
          role: 'front_desk',
          hospitalId: targetHospitalForFd.id,
          status: fdStatus,
        };
        if (fdPassword) {
          payload.password = fdPassword;
        }

        const res = await apiFetch(`/api/users/${existing.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFdModalError(data?.error || 'Could not update Front Desk account.');
          return;
        }
        onNotify('success', 'Front Desk Updated', `Updated Front Desk for ${targetHospitalForFd.name}.`);
      } else {
        const res = await apiFetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: fdName.trim(),
            countryCode: '+91',
            phone: fdPhone.trim(),
            email: fdEmail.trim(),
            password: fdPassword,
            role: 'front_desk',
            hospitalId: targetHospitalForFd.id,
            status: 'active',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFdModalError(data?.error || 'Could not create Front Desk account.');
          return;
        }
        onNotify('success', 'Front Desk Created', `Created Front Desk staff for ${targetHospitalForFd.name}.`);
      }

      setFrontDeskModalOpen(false);
      await loadUsers();
    } catch {
      setFdModalError('Network error while saving Front Desk account.');
    } finally {
      setSubmittingFd(false);
    }
  };

  // Toggle Activate / Deactivate for Front Desk or Sales Staff directly
  const handleToggleUserStatus = async (user: UserAccount) => {
    if (togglingUserId) return;
    if (user.id === currentUser.id) {
      onNotify('error', 'Action Denied', 'You cannot deactivate your own signed-in account.');
      return;
    }
    const nextStatus: UserStatus = user.status === 'active' ? 'inactive' : 'active';
    setTogglingUserId(user.id);
    try {
      const res = await apiFetch(`/api/users/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: user.name,
          countryCode: '+91',
          phone: user.phone,
          email: user.email || '',
          role: user.role,
          hospitalId: user.hospitalId ?? null,
          status: nextStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify('error', 'Status Update Failed', data?.error || 'Could not update account status.');
        return;
      }
      onNotify(
        'success',
        nextStatus === 'active' ? 'Account Activated' : 'Account Deactivated',
        `${user.name} is now ${nextStatus === 'active' ? 'Active' : 'Inactive'}.`
      );
      await loadUsers();
    } catch {
      onNotify('error', 'Network Error', 'Could not update account status.');
    } finally {
      setTogglingUserId(null);
    }
  };

  // Sales Staff Handlers (Section B)
  const openAddSalesModal = () => {
    setSalesModalMode('create');
    setEditingSalesUser(null);
    setSalesName('');
    setSalesPhone('');
    setSalesEmail('');
    setSalesPassword('');
    setSalesStatus('active');
    setSalesModalError('');
    setSalesModalOpen(true);
  };

  const openEditSalesModal = (user: UserAccount) => {
    setSalesModalMode('edit');
    setEditingSalesUser(user);
    setSalesName(user.name);
    setSalesPhone(user.phone);
    setSalesEmail(user.email || '');
    setSalesPassword('');
    setSalesStatus(user.status);
    setSalesModalError('');
    setSalesModalOpen(true);
  };

  const openResetPasswordSalesModal = (user: UserAccount) => {
    setSalesModalMode('reset_password');
    setEditingSalesUser(user);
    setSalesName(user.name);
    setSalesPhone(user.phone);
    setSalesEmail(user.email || '');
    setSalesPassword('');
    setSalesStatus(user.status);
    setSalesModalError('');
    setSalesModalOpen(true);
  };

  const handleSaveSalesStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingSales) return;
    setSalesModalError('');

    if (salesModalMode === 'reset_password') {
      if (!salesPassword || salesPassword.length < 6) {
        setSalesModalError('New password must be at least 6 characters.');
        return;
      }
    } else {
      if (!salesName.trim() || !salesPhone.trim() || !salesEmail.trim()) {
        setSalesModalError('Full Name, Phone Number, and Email are required.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(salesEmail.trim())) {
        setSalesModalError('Please enter a valid Email address.');
        return;
      }
      if (!editingSalesUser && (!salesPassword || salesPassword.length < 6)) {
        setSalesModalError('Password must be at least 6 characters.');
        return;
      }
      if (salesPassword && salesPassword.length < 6) {
        setSalesModalError('Password must be at least 6 characters.');
        return;
      }
    }

    setSubmittingSales(true);
    try {
      if (editingSalesUser) {
        const payload: Record<string, unknown> = {
          name: salesName.trim(),
          countryCode: '+91',
          phone: salesPhone.trim(),
          email: salesEmail.trim(),
          role: 'sales',
          hospitalId: null,
          status: salesStatus,
        };
        if (salesPassword) {
          payload.password = salesPassword;
        }

        const res = await apiFetch(`/api/users/${editingSalesUser.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSalesModalError(data?.error || 'Could not update Sales staff.');
          return;
        }
        onNotify(
          'success',
          salesModalMode === 'reset_password' ? 'Password Reset' : 'Sales Staff Updated',
          salesModalMode === 'reset_password'
            ? `Updated password for ${data.name}.`
            : `Updated Sales staff ${data.name}.`
        );
      } else {
        const res = await apiFetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: salesName.trim(),
            countryCode: '+91',
            phone: salesPhone.trim(),
            email: salesEmail.trim(),
            password: salesPassword,
            role: 'sales',
            hospitalId: null,
            status: 'active',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setSalesModalError(data?.error || 'Could not create Sales staff account.');
          return;
        }
        onNotify('success', 'Sales Staff Created', `Created Sales executive ${data.name}.`);
      }

      setSalesModalOpen(false);
      await loadUsers();
    } catch {
      setSalesModalError('Network error while saving Sales staff.');
    } finally {
      setSubmittingSales(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Page Header */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Hospital &amp; Staff Access Management
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage hospital facilities, assign one dedicated Front Desk account per hospital, and manage Sales staff accounts.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowRegisterHospitalForm((prev) => !prev)}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors shadow-xs cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{showRegisterHospitalForm ? 'Close Hospital Form' : 'Register New Hospital'}</span>
        </button>
      </div>

      {/* Collapsible Register New Hospital Card */}
      {showRegisterHospitalForm && (
        <div className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-2.5 mb-4 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2.5">
              <Plus className="w-5 h-5 text-blue-600" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                Register New Hospital &amp; Hospital Admin Account
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowRegisterHospitalForm(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {hospFormError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
              {hospFormError}
            </div>
          )}

          <form onSubmit={handleRegisterHospital} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="reg-hosp-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Hospital Name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="reg-hosp-name"
                  type="text"
                  required
                  value={hospName}
                  onChange={(e) => setHospName(e.target.value)}
                  placeholder="e.g. Apex Health Center"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="reg-hosp-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email <span className="text-rose-600">*</span>
                </label>
                <input
                  id="reg-hosp-email"
                  type="email"
                  required
                  value={hospEmail}
                  onChange={(e) => setHospEmail(e.target.value)}
                  placeholder="admin@apexhealth.hms"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="reg-hosp-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mobile Number <span className="text-rose-600">*</span>
                </label>
                <input
                  id="reg-hosp-phone"
                  type="tel"
                  required
                  value={hospPhone}
                  onChange={(e) => setHospPhone(e.target.value)}
                  placeholder="+1 (555) 019-2834"
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="reg-admin-pass" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Hospital Admin Password <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <input
                    id="reg-admin-pass"
                    type={showAdminPassword ? 'text' : 'password'}
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="w-full h-10 pl-3 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRegisterHospitalForm(false)}
                className="h-9 px-4 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={registeringHospital}
                className="h-9 px-5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                {registeringHospital ? 'Registering Hospital...' : 'Register Hospital'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================================
          Hospital Management
      ======================================================================== */}
      <section aria-labelledby="section-a-heading" className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 id="section-a-heading" className="font-display text-sm font-bold text-slate-900">
              Hospital Management ({hospitals.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Each hospital can have one dedicated Front Desk account. Use Add Front Desk or Manage Front Desk to configure reception credentials.
            </p>
          </div>
        </div>

        <div className="hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse" data-testid="hospital-management-table">
            <thead>
              <tr>
                <th className="py-3.5 px-5">Hospital Name</th>
                <th className="py-3.5 px-4">Hospital Admin</th>
                <th className="py-3.5 px-4">Hospital Contact Number</th>
                <th className="py-3.5 px-4">Front Desk Status</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {hospitals.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-500">
                    No registered hospitals found.
                  </td>
                </tr>
              ) : (
                hospitals.map((h) => {
                  const linkedAdmin = hospitalAdminUsers.find((u) => u.hospitalId === h.id);
                  const linkedFd = frontDeskUsers.find((u) => u.hospitalId === h.id);
                  return (
                    <tr key={h.id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-3.5 px-5 font-semibold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span>{h.name}</span>
                          <span className="text-[11px] font-mono text-slate-400 font-normal">({h.code})</span>
                        </div>
                        <div className="text-xs text-slate-500 font-normal">{h.address}</div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">
                        {linkedAdmin ? (
                          <div>
                            <div className="font-semibold text-slate-900">{linkedAdmin.name}</div>
                            <div className="text-xs text-slate-500">{linkedAdmin.email || linkedAdmin.phone}</div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-medium text-slate-700">{h.contactPerson || '—'}</div>
                            <div className="text-xs text-slate-500">{h.email || 'No admin account'}</div>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 tabular-nums font-medium">
                        {h.phone}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {linkedFd ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold border ${
                                  linkedFd.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border-amber-200'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    linkedFd.status === 'active' ? 'bg-emerald-500' : 'bg-amber-500'
                                  }`}
                                />
                                {linkedFd.status === 'active' ? 'Active' : 'Deactivated'}
                              </span>
                              <span className="font-semibold text-slate-900 text-xs">{linkedFd.name}</span>
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums font-mono">
                              {linkedFd.phone}
                              {linkedFd.email ? ` • ${linkedFd.email}` : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            Not Assigned
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            data-testid={`front-desk-btn-${h.id}`}
                            onClick={() => openFrontDeskModal(h)}
                            className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              linkedFd
                                ? 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
                                : 'bg-blue-600 text-white hover:bg-blue-700'
                            }`}
                          >
                            {linkedFd ? 'Manage Front Desk' : 'Add Front Desk'}
                          </button>

                          {linkedFd && (
                            <button
                              type="button"
                              disabled={togglingUserId === linkedFd.id}
                              onClick={() => handleToggleUserStatus(linkedFd)}
                              className={`h-9 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                                linkedFd.status === 'active'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {linkedFd.status === 'active' ? 'Deactivate' : 'Reactivate'}
                            </button>
                          )}

                          <IconButtonWithTooltip
                            tooltip="Manage Treatments"
                            icon={Stethoscope}
                            variant="indigo"
                            onClick={() => onManageTreatments(h)}
                          />
                          <ActionMenu
                            ariaLabel={`Actions for ${h.name}`}
                            items={[
                              {
                                label: 'Edit Hospital Details',
                                icon: RefreshCw,
                                onClick: () => onEditHospital(h),
                              },
                              {
                                label: h.status === 'active' ? 'Deactivate Hospital' : 'Activate Hospital',
                                icon: Power,
                                onClick: () => onChangeHospitalStatus(h, h.status === 'active' ? 'inactive' : 'active'),
                              },
                              {
                                label: 'Delete Hospital',
                                icon: Trash2,
                                variant: 'danger',
                                onClick: () => onDeleteHospital(h),
                              },
                            ]}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ========================================================================
          Sales Staff Management
      ======================================================================== */}
      <section aria-labelledby="section-b-heading" className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 id="section-b-heading" className="font-display text-sm font-bold text-slate-900">
              Sales Staff Management ({salesUsers.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage Sales accounts independently of hospitals. Sales staff only access their own authorized appointments, leads, and follow-ups.
            </p>
          </div>

          <button
            type="button"
            data-testid="add-sales-staff-btn"
            onClick={openAddSalesModal}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors shadow-xs cursor-pointer shrink-0 whitespace-nowrap"
          >
            <span>+ Add Sales Staff</span>
          </button>
        </div>

        <div className="hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse" data-testid="sales-staff-table">
            <thead>
              <tr>
                <th className="py-3.5 px-5">Full Name</th>
                <th className="py-3.5 px-4">Phone Number</th>
                <th className="py-3.5 px-4">Email</th>
                <th className="py-3.5 px-4">Account Status</th>
                <th className="py-3.5 px-4">Created Date</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading && salesUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-slate-500">
                    Loading Sales staff accounts...
                  </td>
                </tr>
              ) : salesUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-slate-500">
                    No Sales staff accounts created yet. Click "+ Add Sales Staff" to register a sales executive.
                  </td>
                </tr>
              ) : (
                salesUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-blue-50/40 transition-colors">
                    <td className="py-3.5 px-5 font-semibold text-slate-900">
                      {u.name}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums">
                      {u.phone}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700">
                      {u.email || '—'}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold border ${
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
                    <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditSalesModal(u)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openResetPasswordSalesModal(u)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-teal-600" />
                          <span>Reset Password</span>
                        </button>
                        <button
                          type="button"
                          disabled={togglingUserId === u.id}
                          onClick={() => handleToggleUserStatus(u)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                            u.status === 'active'
                              ? 'text-amber-700 bg-amber-50 border-amber-200 hover:bg-amber-100'
                              : 'text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          {u.status === 'active' ? (
                            <>
                              <UserX className="w-3.5 h-3.5" />
                              <span>Deactivate</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal: Front Desk Add / Manage */}
      {frontDeskModalOpen && targetHospitalForFd && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
            {(() => {
              const existingFd = frontDeskUsers.find((u) => u.hospitalId === targetHospitalForFd.id);
              return (
                <>
                  <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 bg-white">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {existingFd ? 'Manage Front Desk' : 'Add Front Desk'}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Assigned Hospital: <span className="font-semibold text-slate-700">{targetHospitalForFd.name}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFrontDeskModalOpen(false)}
                      className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <form onSubmit={handleSaveFrontDesk} noValidate>
                    <div className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                      {existingFd && (
                        <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200/80 text-xs text-blue-900">
                          This hospital already has its designated Front Desk account. You can update details, reset the password, or activate/deactivate access below.
                        </div>
                      )}

                      {fdModalError && (
                        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                          {fdModalError}
                        </div>
                      )}

                      <div>
                        <label htmlFor="fd-hosp-name-locked" className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Hospital Name <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="fd-hosp-name-locked"
                          type="text"
                          readOnly
                          value={targetHospitalForFd.name}
                          className="w-full h-10 px-3 text-sm bg-slate-100 text-slate-700 border border-slate-300 rounded-lg cursor-not-allowed font-medium"
                        />
                      </div>

                      <div>
                        <label htmlFor="fd-full-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Full Name <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="fd-full-name"
                          type="text"
                          required
                          value={fdName}
                          onChange={(e) => setFdName(e.target.value)}
                          placeholder="Priya Nair"
                          className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        />
                      </div>

                      <div>
                        <label htmlFor="fd-email-address" className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Email <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="fd-email-address"
                          type="email"
                          required
                          value={fdEmail}
                          onChange={(e) => setFdEmail(e.target.value)}
                          placeholder="priya@hospital.org"
                          className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        />
                      </div>

                      <div>
                        <label htmlFor="fd-phone-number" className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Mobile Number <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id="fd-phone-number"
                          type="tel"
                          required
                          value={fdPhone}
                          onChange={(e) => setFdPhone(e.target.value)}
                          placeholder="9876543210"
                          className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        />
                      </div>

                      {existingFd && (
                        <div>
                          <label htmlFor="fd-account-status" className="block text-xs font-semibold text-slate-700 mb-1.5">
                            Account Status
                          </label>
                          <select
                            id="fd-account-status"
                            value={fdStatus}
                            onChange={(e) => setFdStatus(e.target.value as UserStatus)}
                            className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                          >
                            <option value="active">Active</option>
                            <option value="inactive">Inactive (Deactivated)</option>
                          </select>
                        </div>
                      )}

                      <div>
                        <label htmlFor="fd-password-input" className="block text-xs font-semibold text-slate-700 mb-1.5">
                          {existingFd ? 'Reset Password (Optional)' : 'Password *'}
                        </label>
                        <div className="relative">
                          <input
                            id="fd-password-input"
                            type={showFdPassword ? 'text' : 'password'}
                            value={fdPassword}
                            onChange={(e) => setFdPassword(e.target.value)}
                            placeholder={existingFd ? 'Leave blank to keep existing password' : 'Min 6 characters'}
                            className="w-full h-10 pl-3 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                          />
                          <button
                            type="button"
                            onClick={() => setShowFdPassword((prev) => !prev)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                          >
                            {showFdPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80">
                      <button
                        type="button"
                        onClick={() => setFrontDeskModalOpen(false)}
                        className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submittingFd}
                        className="h-9 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer shadow-xs"
                      >
                        {submittingFd
                          ? 'Saving...'
                          : existingFd
                            ? 'Save Front Desk Changes'
                            : 'Create Front Desk Access'}
                      </button>
                    </div>
                  </form>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal: Sales Staff Add / Edit / Reset Password */}
      {salesModalOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 bg-white">
              <h3 className="font-display text-base font-bold text-slate-900">
                {salesModalMode === 'create'
                  ? 'Add Sales Staff'
                  : salesModalMode === 'reset_password'
                    ? `Reset Password — ${editingSalesUser?.name}`
                    : `Edit Sales Staff — ${editingSalesUser?.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setSalesModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSalesStaff} noValidate>
              <div className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                {salesModalError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    {salesModalError}
                  </div>
                )}

                {salesModalMode !== 'reset_password' && (
                  <>
                    <div>
                      <label htmlFor="sales-full-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Staff Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="sales-full-name"
                        type="text"
                        required
                        value={salesName}
                        onChange={(e) => setSalesName(e.target.value)}
                        placeholder="Rahul Verma"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label htmlFor="sales-phone-number" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Mobile Number <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="sales-phone-number"
                        type="tel"
                        required
                        value={salesPhone}
                        onChange={(e) => setSalesPhone(e.target.value)}
                        placeholder="9876543210"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label htmlFor="sales-email-address" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Email <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="sales-email-address"
                        type="email"
                        required
                        value={salesEmail}
                        onChange={(e) => setSalesEmail(e.target.value)}
                        placeholder="rahul@acquirehms.com"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                    </div>

                    {editingSalesUser && (
                      <div>
                        <label htmlFor="sales-account-status" className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Account Status
                        </label>
                        <select
                          id="sales-account-status"
                          value={salesStatus}
                          onChange={(e) => setSalesStatus(e.target.value as UserStatus)}
                          className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Inactive (Deactivated)</option>
                        </select>
                      </div>
                    )}
                  </>
                )}

                <div>
                  <label htmlFor="sales-password-input" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {salesModalMode === 'create'
                      ? 'Password *'
                      : salesModalMode === 'reset_password'
                        ? 'New Password *'
                        : 'New Password (Optional Reset)'}
                  </label>
                  <div className="relative">
                    <input
                      id="sales-password-input"
                      type={showSalesPassword ? 'text' : 'password'}
                      value={salesPassword}
                      onChange={(e) => setSalesPassword(e.target.value)}
                      placeholder={
                        salesModalMode === 'edit' ? 'Leave blank to keep existing password' : 'Min 6 characters'
                      }
                      className="w-full h-10 pl-3 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSalesPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showSalesPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80">
                <button
                  type="button"
                  onClick={() => setSalesModalOpen(false)}
                  className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingSales}
                  className="h-9 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer shadow-xs"
                >
                  {submittingSales
                    ? 'Saving...'
                    : salesModalMode === 'create'
                      ? 'Create Sales Staff'
                      : salesModalMode === 'reset_password'
                        ? 'Update Password'
                        : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
