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
  Search,
  Users,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { Hospital, UserAccount, UserStatus, UserRole, Doctor } from '../types/hms';
import { apiFetch } from '../utils/api';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { ActionMenu } from '../components/ActionMenu';
import { UpdateHospitalProfileDrawer } from '../components/UpdateHospitalProfileDrawer';
import { isSafeHospitalImageUrl } from '../utils/hospitalProfileLogic';

interface HospitalStaffManagementViewProps {
  currentUser: UserAccount;
  hospitals: Hospital[];
  doctors?: Doctor[];
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onManageTreatments: (hospital: Hospital) => void;
  onEditHospital: (hospital: Hospital) => void;
  onChangeHospitalStatus: (hospital: Hospital, status: 'active' | 'inactive' | 'suspended') => void;
  onDeleteHospital: (hospital: Hospital) => void;
  onRefreshHospitals: () => Promise<void> | void;
  onHospitalProfileUpdated?: (updatedHospital: Hospital) => Promise<void> | void;
}

export const HospitalStaffManagementView: React.FC<HospitalStaffManagementViewProps> = ({
  currentUser,
  hospitals,
  doctors = [],
  onNotify,
  onManageTreatments,
  onEditHospital,
  onChangeHospitalStatus,
  onDeleteHospital,
  onRefreshHospitals,
  onHospitalProfileUpdated,
}) => {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showRegisterHospitalForm, setShowRegisterHospitalForm] = useState(false);

  // Search & Filter State for Hospitals
  const [hospSearch, setHospSearch] = useState('');
  const [hospPage, setHospPage] = useState(1);
  const hospPageSize = 5;

  // Search & Filter State for Staff
  const [staffSearch, setStaffSearch] = useState('');
  const [staffRoleFilter, setStaffRoleFilter] = useState<string>('all');
  const [staffHospitalFilter, setStaffHospitalFilter] = useState<string>('all');
  const [staffPage, setStaffPage] = useState(1);
  const staffPageSize = 8;

  // Hospital Registration & Admin Form State
  const [hospName, setHospName] = useState('');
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
  const [fdPassword, setFdPassword] = useState('');
  const [showFdPassword, setShowFdPassword] = useState(false);
  const [fdStatus, setFdStatus] = useState<UserStatus>('active');
  const [submittingFd, setSubmittingFd] = useState(false);
  const [fdModalError, setFdModalError] = useState('');

  // General Staff Modal State (Add / Edit / Reset Password)
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffModalMode, setStaffModalMode] = useState<'create' | 'edit' | 'reset_password'>('create');
  const [editingStaffUser, setEditingStaffUser] = useState<UserAccount | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<UserRole>('sales');
  const [staffHospitalId, setStaffHospitalId] = useState<string>('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [staffStatus, setStaffStatus] = useState<UserStatus>('active');
  const [submittingStaff, setSubmittingStaff] = useState(false);
  const [staffModalError, setStaffModalError] = useState('');
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);

  // Update Hospital Profile Slide-Over Drawer State
  const [profileDrawerHospital, setProfileDrawerHospital] = useState<Hospital | null>(null);
  const [brokenThumbIds, setBrokenThumbIds] = useState<Record<string, boolean>>({});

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

  // Combine user accounts and doctors for unified staff view
  const combinedStaffList = useMemo(() => {
    const list: Array<{
      id: string;
      name: string;
      role: UserRole | 'doctor';
      hospitalId: string | null;
      phone: string;
      status: UserStatus;
      createdAt: string;
      isDoctor?: boolean;
      rawUser?: UserAccount;
    }> = [];

    for (const u of users) {
      if (u.role === 'admin') continue;
      list.push({
        id: u.id,
        name: u.name,
        role: u.role,
        hospitalId: u.hospitalId ?? null,
        phone: u.phone,
        status: u.status,
        createdAt: u.createdAt || new Date().toISOString(),
        rawUser: u,
      });
    }

    for (const d of doctors) {
      list.push({
        id: `doc-${d.id}`,
        name: d.name,
        role: 'doctor',
        hospitalId: d.hospitalId,
        phone: d.phone,
        status: d.availabilityStatus === 'On Leave' ? 'inactive' : 'active',
        createdAt: new Date().toISOString(),
        isDoctor: true,
      });
    }

    return list;
  }, [users, doctors]);

  // Filtered hospitals
  const filteredHospitals = useMemo(() => {
    const term = hospSearch.trim().toLowerCase();
    if (!term) return hospitals;
    return hospitals.filter(
      (h) =>
        h.name.toLowerCase().includes(term) ||
        h.code.toLowerCase().includes(term) ||
        h.phone.includes(term) ||
        h.contactPerson.toLowerCase().includes(term) ||
        (h.area || '').toLowerCase().includes(term) ||
        (h.address || '').toLowerCase().includes(term)
    );
  }, [hospitals, hospSearch]);

  const totalHospPages = Math.max(1, Math.ceil(filteredHospitals.length / hospPageSize));
  const paginatedHospitals = useMemo(() => {
    const start = (hospPage - 1) * hospPageSize;
    return filteredHospitals.slice(start, start + hospPageSize);
  }, [filteredHospitals, hospPage, hospPageSize]);

  // Filtered staff list
  const filteredStaffList = useMemo(() => {
    return combinedStaffList.filter((s) => {
      const term = staffSearch.trim().toLowerCase();
      const matchesSearch =
        !term ||
        s.name.toLowerCase().includes(term) ||
        s.phone.includes(term);

      const matchesRole =
        staffRoleFilter === 'all' || s.role === staffRoleFilter;

      const matchesHospital =
        staffHospitalFilter === 'all' ||
        (staffHospitalFilter === 'none' && !s.hospitalId) ||
        s.hospitalId === staffHospitalFilter;

      return matchesSearch && matchesRole && matchesHospital;
    });
  }, [combinedStaffList, staffSearch, staffRoleFilter, staffHospitalFilter]);

  const totalStaffPages = Math.max(1, Math.ceil(filteredStaffList.length / staffPageSize));
  const paginatedStaffList = useMemo(() => {
    const start = (staffPage - 1) * staffPageSize;
    return filteredStaffList.slice(start, start + staffPageSize);
  }, [filteredStaffList, staffPage, staffPageSize]);

  const frontDeskUsers = useMemo(() => users.filter((u) => u.role === 'front_desk'), [users]);

  const resetRegisterHospitalForm = () => {
    setHospName('');
    setHospPhone('');
    setAdminPassword('');
    setShowAdminPassword(false);
    setHospFormError('');
  };

  const closeFrontDeskModal = () => {
    setFrontDeskModalOpen(false);
    setTargetHospitalForFd(null);
    setFdName('');
    setFdPhone('');
    setFdPassword('');
    setShowFdPassword(false);
    setFdStatus('active');
    setFdModalError('');
  };

  const closeStaffModal = () => {
    setStaffModalOpen(false);
    setEditingStaffUser(null);
    setStaffName('');
    setStaffPhone('');
    setStaffRole('sales');
    setStaffHospitalId('');
    setStaffPassword('');
    setShowStaffPassword(false);
    setStaffStatus('active');
    setStaffModalError('');
  };

  // Register Hospital Handler
  const handleRegisterHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    if (registeringHospital) return;
    setHospFormError('');

    if (!hospName.trim() || !hospPhone.trim() || !adminPassword) {
      setHospFormError('Hospital Name, Mobile Number, and Hospital Admin Password are required.');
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
          adminPhone: hospPhone.trim(),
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
      resetRegisterHospitalForm();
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
      setFdPassword('');
      setShowFdPassword(false);
      setFdStatus(existing.status);
    } else {
      setFdName('');
      setFdPhone('');
      setFdPassword('');
      setShowFdPassword(false);
      setFdStatus('active');
    }
    setFdModalError('');
    setFrontDeskModalOpen(true);
  };

  const handleSaveFrontDesk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetHospitalForFd || submittingFd) return;
    setFdModalError('');

    if (!fdName.trim() || !fdPhone.trim()) {
      setFdModalError('Full Name and Mobile Number are required.');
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

      closeFrontDeskModal();
      await loadUsers();
    } catch {
      setFdModalError('Network error while saving Front Desk account.');
    } finally {
      setSubmittingFd(false);
    }
  };

  // Toggle Activate / Deactivate for User Account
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

  // Staff Handlers (Add / Edit / Reset Password)
  const openAddStaffModal = () => {
    setStaffModalMode('create');
    setEditingStaffUser(null);
    setStaffName('');
    setStaffPhone('');
    setStaffRole('sales');
    setStaffHospitalId(hospitals[0]?.id || '');
    setStaffPassword('');
    setStaffStatus('active');
    setStaffModalError('');
    setStaffModalOpen(true);
  };

  const openEditStaffModal = (user: UserAccount) => {
    setStaffModalMode('edit');
    setEditingStaffUser(user);
    setStaffName(user.name);
    setStaffPhone(user.phone);
    setStaffRole(user.role);
    setStaffHospitalId(user.hospitalId || '');
    setStaffPassword('');
    setStaffStatus(user.status);
    setStaffModalError('');
    setStaffModalOpen(true);
  };

  const openResetPasswordStaffModal = (user: UserAccount) => {
    setStaffModalMode('reset_password');
    setEditingStaffUser(user);
    setStaffName(user.name);
    setStaffPhone(user.phone);
    setStaffRole(user.role);
    setStaffHospitalId(user.hospitalId || '');
    setStaffPassword('');
    setStaffStatus(user.status);
    setStaffModalError('');
    setStaffModalOpen(true);
  };

  const handleSaveStaffMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingStaff) return;
    setStaffModalError('');

    if (staffModalMode === 'reset_password') {
      if (!staffPassword || staffPassword.length < 6) {
        setStaffModalError('New password must be at least 6 characters.');
        return;
      }
    } else {
      if (!staffName.trim() || !staffPhone.trim()) {
        setStaffModalError('Staff Name and Mobile Number are required.');
        return;
      }
      if ((staffRole === 'front_desk' || staffRole === 'hospital_admin') && !staffHospitalId) {
        setStaffModalError('Please select a hospital assignment for Front Desk or Hospital Admin roles.');
        return;
      }
      if (!editingStaffUser && (!staffPassword || staffPassword.length < 6)) {
        setStaffPassword('');
        setStaffModalError('Password must be at least 6 characters.');
        return;
      }
      if (staffPassword && staffPassword.length < 6) {
        setStaffModalError('Password must be at least 6 characters.');
        return;
      }
    }

    setSubmittingStaff(true);
    try {
      if (editingStaffUser) {
        const payload: Record<string, unknown> = {
          name: staffName.trim(),
          countryCode: '+91',
          phone: staffPhone.trim(),
          role: staffRole,
          hospitalId: staffRole === 'sales' ? null : staffHospitalId || null,
          status: staffStatus,
        };
        if (staffPassword) {
          payload.password = staffPassword;
        }

        const res = await apiFetch(`/api/users/${editingStaffUser.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStaffModalError(data?.error || 'Could not update staff account.');
          return;
        }
        onNotify(
          'success',
          staffModalMode === 'reset_password' ? 'Password Reset' : 'Staff Account Updated',
          staffModalMode === 'reset_password'
            ? `Updated password for ${data.name}.`
            : `Updated staff member ${data.name}.`
        );
      } else {
        const res = await apiFetch('/api/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: staffName.trim(),
            countryCode: '+91',
            phone: staffPhone.trim(),
            password: staffPassword,
            role: staffRole,
            hospitalId: staffRole === 'sales' ? null : staffHospitalId || null,
            status: 'active',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStaffModalError(data?.error || 'Could not create staff account.');
          return;
        }
        onNotify('success', 'Staff Account Created', `Created ${staffRole.replace('_', ' ')} staff member ${data.name}.`);
      }

      closeStaffModal();
      await loadUsers();
    } catch {
      setStaffModalError('Network error while saving staff account.');
    } finally {
      setSubmittingStaff(false);
    }
  };

  const resolveHospitalName = (hId: string | null) => {
    if (!hId) return 'All Hospitals / Global';
    const found = hospitals.find((h) => h.id === hId);
    return found ? found.name : 'Unknown Hospital';
  };

  return (
    <div className="space-y-6">
      {/* Top Professional Page Header */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0 shadow-xs">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Hospital &amp; Staff Access Management
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Manage hospital registrations, staff accounts, and access permissions from one secure administrative dashboard.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              resetRegisterHospitalForm();
              setShowRegisterHospitalForm((prev) => !prev);
            }}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors shadow-xs cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{showRegisterHospitalForm ? 'Close Hospital Form' : 'Register New Hospital'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Register New Hospital Card */}
      {showRegisterHospitalForm && (
        <div className="bg-white border border-blue-200 rounded-xl p-5 sm:p-6 shadow-[0_4px_12px_rgba(37,99,235,0.08)] transition-all">
          <div className="flex items-center justify-between gap-2.5 mb-4 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2.5">
              <Plus className="w-5 h-5 text-blue-600" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                Register New Hospital &amp; Hospital Admin Account
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                resetRegisterHospitalForm();
                setShowRegisterHospitalForm(false);
              }}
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
                <label htmlFor="reg-hosp-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Mobile Number <span className="text-rose-600">*</span>
                </label>
                <input
                  id="reg-hosp-phone"
                  type="tel"
                  required
                  value={hospPhone}
                  onChange={(e) => setHospPhone(e.target.value)}
                  placeholder="9876543210"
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

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  resetRegisterHospitalForm();
                  setShowRegisterHospitalForm(false);
                }}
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
          1. Hospital Access Section
      ======================================================================== */}
      <section aria-labelledby="hospital-access-heading" className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 id="hospital-access-heading" className="font-display text-sm font-bold text-slate-900">
                  Hospital Access
                </h3>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 tabular-nums">
                  {hospitals.length}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage hospital facilities, mobile numbers, and front desk reception assignments.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={hospSearch}
                onChange={(e) => {
                  setHospSearch(e.target.value);
                  setHospPage(1);
                }}
                placeholder="Search hospitals..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>
        </div>

        <div className="hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse" data-testid="hospital-management-table">
            <thead>
              <tr>
                <th className="py-3.5 px-5">Hospital Name</th>
                <th className="py-3.5 px-4">Mobile Number</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Created On</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {paginatedHospitals.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-500">
                    No registered hospitals match your search criteria.
                  </td>
                </tr>
              ) : (
                paginatedHospitals.map((h) => {
                  const linkedFd = frontDeskUsers.find((u) => u.hospitalId === h.id);
                  const hasValidThumb = Boolean(
                    h.logoUrl && isSafeHospitalImageUrl(h.logoUrl) && !brokenThumbIds[h.id]
                  );
                  const cleanArea = (h.area || '').trim();
                  const cleanAddress = (h.address || '').trim();
                  const locationSubtext =
                    cleanArea && cleanAddress
                      ? cleanAddress.toLowerCase().includes(cleanArea.toLowerCase())
                        ? cleanAddress
                        : `${cleanArea} · ${cleanAddress}`
                      : cleanAddress || cleanArea || '';

                  return (
                    <tr key={h.id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-3.5 px-5 font-semibold text-slate-900">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg border border-slate-200 bg-blue-50/70 text-blue-600 flex items-center justify-center overflow-hidden shrink-0">
                            {hasValidThumb ? (
                              <img
                                src={h.logoUrl}
                                alt={`${h.name} thumbnail`}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setBrokenThumbIds((prev) => ({ ...prev, [h.id]: true }))
                                }
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Building2 className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate">{h.name}</span>
                              <span className="text-[11px] font-mono text-slate-400 font-normal shrink-0">
                                ({h.code})
                              </span>
                            </div>
                            <div
                              className={`text-xs font-normal mt-0.5 line-clamp-1 max-w-md ${
                                locationSubtext ? 'text-slate-500' : 'text-slate-400 italic'
                              }`}
                              title={locationSubtext || 'Address not specified yet'}
                            >
                              {locationSubtext || 'Address not specified yet'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 tabular-nums font-medium text-xs whitespace-nowrap">
                        <div>{h.phone}</div>
                        {Array.isArray(h.secondaryPhones) && h.secondaryPhones.length > 0 && (
                          <div className="text-[11px] text-slate-400 font-normal mt-0.5">
                            {h.secondaryPhones[0]}
                            {h.secondaryPhones.length > 1
                              ? ` +${h.secondaryPhones.length - 1} more`
                              : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold border ${
                            h.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              h.status === 'active' ? 'bg-emerald-500' : 'bg-rose-500'
                            }`}
                          />
                          {h.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {h.createdAt ? new Date(h.createdAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            data-testid={`update-hospital-profile-btn-${h.id}`}
                            onClick={() => setProfileDrawerHospital(h)}
                            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-[#1A66FF] bg-white border border-[#1A66FF]/45 hover:bg-blue-50 hover:border-[#1A66FF] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5 shrink-0" />
                            <span>Update Profile</span>
                          </button>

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

        {totalHospPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between text-xs text-slate-500">
            <div>
              Showing page <span className="font-semibold text-slate-700">{hospPage}</span> of <span className="font-semibold text-slate-700">{totalHospPages}</span> ({filteredHospitals.length} hospitals)
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={hospPage === 1}
                onClick={() => setHospPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={hospPage >= totalHospPages}
                onClick={() => setHospPage((p) => Math.min(totalHospPages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ========================================================================
          2. Staff Management Section
      ======================================================================== */}
      <section aria-labelledby="staff-management-heading" className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 id="staff-management-heading" className="font-display text-sm font-bold text-slate-900">
                  Staff Management
                </h3>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                  {filteredStaffList.length}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Manage administrative, front desk, sales executive, and doctor accounts across all hospitals.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Search staff */}
            <div className="relative w-full sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={staffSearch}
                onChange={(e) => {
                  setStaffSearch(e.target.value);
                  setStaffPage(1);
                }}
                placeholder="Search staff..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {/* Hospital Filter */}
            <div className="relative">
              <select
                value={staffHospitalFilter}
                onChange={(e) => {
                  setStaffHospitalFilter(e.target.value);
                  setStaffPage(1);
                }}
                className="h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="all">All Hospitals</option>
                <option value="none">No Hospital (Global)</option>
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Role Filter */}
            <div className="relative">
              <select
                value={staffRoleFilter}
                onChange={(e) => {
                  setStaffRoleFilter(e.target.value);
                  setStaffPage(1);
                }}
                className="h-9 px-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="all">All Roles</option>
                <option value="front_desk">Front Desk</option>
                <option value="sales">Sales</option>
                <option value="doctor">Doctor</option>
                <option value="hospital_admin">Hospital Admin</option>
              </select>
            </div>

            <button
              type="button"
              data-testid="add-staff-member-btn"
              onClick={openAddStaffModal}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors shadow-xs cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Staff Member</span>
            </button>
          </div>
        </div>

        <div className="hms-table-wrap">
          <table className="hms-table w-full text-left border-collapse" data-testid="sales-staff-table">
            <thead>
              <tr>
                <th className="py-3.5 px-5">Staff Name</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Assigned Hospital</th>
                <th className="py-3.5 px-4">Mobile Number</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading && paginatedStaffList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-slate-500">
                    Loading staff accounts...
                  </td>
                </tr>
              ) : paginatedStaffList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-slate-500">
                    No staff members found matching the selected filters.
                  </td>
                </tr>
              ) : (
                paginatedStaffList.map((u) => {
                  let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
                  let roleLabel: string = u.role;
                  if (u.role === 'front_desk') {
                    badgeClass = 'bg-blue-50 text-blue-700 border-blue-200';
                    roleLabel = 'Front Desk';
                  } else if (u.role === 'sales') {
                    badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                    roleLabel = 'Sales Executive';
                  } else if (u.role === 'doctor') {
                    badgeClass = 'bg-purple-50 text-purple-700 border-purple-200';
                    roleLabel = 'Doctor';
                  } else if (u.role === 'hospital_admin') {
                    badgeClass = 'bg-amber-50 text-amber-700 border-amber-200';
                    roleLabel = 'Hospital Admin';
                  }

                  return (
                    <tr key={u.id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-3.5 px-5 font-semibold text-slate-900">
                        {u.name}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold border ${badgeClass}`}>
                          {roleLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700">
                        {resolveHospitalName(u.hospitalId)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs text-slate-700 font-mono tabular-nums">{u.phone || '—'}</div>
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
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {!u.isDoctor && u.rawUser ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditStaffModal(u.rawUser!)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openResetPasswordStaffModal(u.rawUser!)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
                              >
                                <KeyRound className="w-3.5 h-3.5 text-teal-600" />
                                <span>Reset Password</span>
                              </button>
                              <button
                                type="button"
                                disabled={togglingUserId === u.rawUser!.id}
                                onClick={() => handleToggleUserStatus(u.rawUser!)}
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
                            </>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Managed in Doctors Directory</span>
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

        {totalStaffPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between text-xs text-slate-500">
            <div>
              Showing page <span className="font-semibold text-slate-700">{staffPage}</span> of <span className="font-semibold text-slate-700">{totalStaffPages}</span> ({filteredStaffList.length} staff members)
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={staffPage === 1}
                onClick={() => setStaffPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={staffPage >= totalStaffPages}
                onClick={() => setStaffPage((p) => Math.min(totalStaffPages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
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
                      onClick={closeFrontDeskModal}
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
                        onClick={closeFrontDeskModal}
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

      {/* Modal: Add / Edit / Reset Password Staff Member */}
      {staffModalOpen && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 bg-white">
              <h3 className="font-display text-base font-bold text-slate-900">
                {staffModalMode === 'create'
                  ? 'Add New Staff Member'
                  : staffModalMode === 'reset_password'
                    ? `Reset Password — ${editingStaffUser?.name}`
                    : `Edit Staff Member — ${editingStaffUser?.name}`}
              </h3>
              <button
                type="button"
                onClick={closeStaffModal}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStaffMember} noValidate>
              <div className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                {staffModalError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                    {staffModalError}
                  </div>
                )}

                {staffModalMode !== 'reset_password' && (
                  <>
                    <div>
                      <label htmlFor="staff-role-select" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Staff Role <span className="text-rose-600">*</span>
                      </label>
                      <select
                        id="staff-role-select"
                        value={staffRole}
                        onChange={(e) => setStaffRole(e.target.value as UserRole)}
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      >
                        <option value="sales">Sales Executive</option>
                        <option value="front_desk">Front Desk</option>
                        <option value="hospital_admin">Hospital Admin</option>
                      </select>
                    </div>

                    {(staffRole === 'front_desk' || staffRole === 'hospital_admin') && (
                      <div>
                        <label htmlFor="staff-hospital-select" className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Assigned Hospital <span className="text-rose-600">*</span>
                        </label>
                        <select
                          id="staff-hospital-select"
                          value={staffHospitalId}
                          onChange={(e) => setStaffHospitalId(e.target.value)}
                          className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        >
                          <option value="">Select Hospital...</option>
                          {hospitals.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name} ({h.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label htmlFor="staff-full-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Staff Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="staff-full-name"
                        type="text"
                        required
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder="Rahul Verma"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label htmlFor="staff-phone-number" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Mobile Number <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="staff-phone-number"
                        type="tel"
                        required
                        value={staffPhone}
                        onChange={(e) => setStaffPhone(e.target.value)}
                        placeholder="9876543210"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                    </div>

                    {editingStaffUser && (
                      <div>
                        <label htmlFor="staff-account-status" className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Account Status
                        </label>
                        <select
                          id="staff-account-status"
                          value={staffStatus}
                          onChange={(e) => setStaffStatus(e.target.value as UserStatus)}
                          className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Inactive (Deactivated)</option>
                        </select>
                      </div>
                    )}
                  </>
                )}

                {staffModalMode === 'reset_password' && (
                  <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
                    <div className="font-semibold">Password Management Notice</div>
                    <p className="text-slate-600">
                      Current Password: <span className="font-mono font-medium text-slate-800">Password not available (Supabase Auth security)</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Enter a new secure password below to securely reset credentials for {editingStaffUser?.name}.
                    </p>
                  </div>
                )}

                <div>
                  <label htmlFor="staff-password-input" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {staffModalMode === 'create'
                      ? 'Password *'
                      : staffModalMode === 'reset_password'
                        ? 'New Password *'
                        : 'New Password (Optional Reset)'}
                  </label>
                  <div className="relative">
                    <input
                      id="staff-password-input"
                      type={showStaffPassword ? 'text' : 'password'}
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder={
                        staffModalMode === 'edit' ? 'Leave blank to keep existing password' : 'Min 6 characters'
                      }
                      className="w-full h-10 pl-3 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowStaffPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showStaffPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/80">
                <button
                  type="button"
                  onClick={closeStaffModal}
                  className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingStaff}
                  className="h-9 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer shadow-xs"
                >
                  {submittingStaff
                    ? 'Saving...'
                    : staffModalMode === 'create'
                      ? 'Create Staff Member'
                      : staffModalMode === 'reset_password'
                        ? 'Update Password'
                        : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Hospital Profile Slide-Over Drawer */}
      <UpdateHospitalProfileDrawer
        open={Boolean(profileDrawerHospital)}
        hospital={profileDrawerHospital}
        allHospitals={hospitals}
        onClose={() => setProfileDrawerHospital(null)}
        onNotify={onNotify}
        onSaved={async (updatedHospital) => {
          setBrokenThumbIds((prev) => {
            const next = { ...prev };
            delete next[updatedHospital.id];
            return next;
          });
          if (onHospitalProfileUpdated) {
            await onHospitalProfileUpdated(updatedHospital);
          } else {
            await onRefreshHospitals();
          }
        }}
      />
    </div>
  );
};
