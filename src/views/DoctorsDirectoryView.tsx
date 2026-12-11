import React, { useState, useMemo } from 'react';
import { Search, Plus, Stethoscope, RefreshCw, Clock, X, Pencil } from 'lucide-react';
import type { Department, Doctor, Hospital } from '../types/hms';
import {
  formatDoctorAvailabilityLines,
  getDoctorAvailabilityStatus,
  paginateItems,
  resolveDepartmentOptions,
} from '../utils/hmsLogic';
import { Pagination } from '../components/Pagination';
import { SearchableSelect } from '../components/SearchableSelect';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';

interface DoctorsDirectoryViewProps {
  doctors: Doctor[];
  hospitals: Hospital[];
  departments?: Department[];
  isAdmin: boolean;
  scopedHospitalId?: string;
  loading: boolean;
  onAddDoctor?: () => void;
  onEditDoctor?: (doctor: Doctor) => void;
  onManageTreatments?: () => void;
  treatmentsReadOnly?: boolean;
  onUpdateAvailability?: (doctor: Doctor) => void;
}

export const DoctorsDirectoryView: React.FC<DoctorsDirectoryViewProps> = ({
  doctors,
  hospitals,
  departments,
  isAdmin,
  scopedHospitalId,
  loading,
  onAddDoctor,
  onEditDoctor,
  onManageTreatments,
  treatmentsReadOnly = false,
  onUpdateAvailability,
}) => {
  const departmentNames = useMemo(
    () => resolveDepartmentOptions(departments),
    [departments]
  );
  const [search, setSearch] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('All');
  const [deptFilter, setDeptFilter] = useState('All');
  const [availabilityFilter, setAvailabilityFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Unified Filter Panel state & draft controls
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftHospital, setDraftHospital] = useState('All');
  const [draftDept, setDraftDept] = useState('All');
  const [draftAvailability, setDraftAvailability] = useState('All');

  const showHospitalAvailabilityCols = !isAdmin && Boolean(onUpdateAvailability);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return doctors.filter((doc) => {
      if (!isAdmin && scopedHospitalId && doc.hospitalId !== scopedHospitalId) {
        return false;
      }
      if (isAdmin && hospitalFilter !== 'All' && doc.hospitalId !== hospitalFilter) {
        return false;
      }
      if (deptFilter !== 'All' && doc.department !== deptFilter) {
        return false;
      }
      if (availabilityFilter !== 'All') {
        const status = getDoctorAvailabilityStatus(doc);
        if (status !== availabilityFilter) return false;
      }
      if (q) {
        return (
          doc.name.toLowerCase().includes(q) ||
          doc.department.toLowerCase().includes(q) ||
          doc.specialization.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    doctors,
    search,
    hospitalFilter,
    deptFilter,
    availabilityFilter,
    isAdmin,
    scopedHospitalId,
  ]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, pageSize),
    [filtered, page, pageSize]
  );

  const activeFilterCount =
    (deptFilter !== 'All' ? 1 : 0) +
    (availabilityFilter !== 'All' ? 1 : 0) +
    (isAdmin && hospitalFilter !== 'All' ? 1 : 0);

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftDept(deptFilter);
      setDraftAvailability(availabilityFilter);
      setDraftHospital(hospitalFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setDeptFilter(draftDept);
    setAvailabilityFilter(draftAvailability);
    if (isAdmin) {
      setHospitalFilter(draftHospital);
    }
    setPage(1);
  };

  const handleResetFilters = () => {
    setDeptFilter('All');
    setAvailabilityFilter('All');
    setHospitalFilter('All');
    setDraftDept('All');
    setDraftAvailability('All');
    setDraftHospital('All');
    setPage(1);
  };

  const colCount = isAdmin ? 5 : showHospitalAvailabilityCols ? 6 : 4;

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
      <div className="p-4 sm:px-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search physician or specialization..."
            aria-label="Search doctors"
            className="w-full h-10 pl-9 pr-8 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPage(1);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <UnifiedFilterPanel
            open={filterPanelOpen}
            onToggle={handleToggleFilterPanel}
            onClose={() => setFilterPanelOpen(false)}
            onApply={handleApplyFilters}
            onReset={handleResetFilters}
            activeCount={activeFilterCount}
            title="Doctors Directory Filters"
            subtitle="Filter physicians by department, availability status, and hospital"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Department
                </label>
                <SearchableSelect
                  ariaLabel="Department"
                  value={draftDept}
                  onChange={setDraftDept}
                  options={[
                    { value: 'All', label: 'All Departments' },
                    ...departmentNames.map((d) => ({ value: d, label: d })),
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Availability Status
                </label>
                <SearchableSelect
                  ariaLabel="Availability Status"
                  searchable={false}
                  value={draftAvailability}
                  onChange={setDraftAvailability}
                  options={[
                    { value: 'All', label: 'All Statuses' },
                    { value: 'Available', label: 'Available' },
                    { value: 'On Leave', label: 'On Leave' },
                  ]}
                />
              </div>

              {isAdmin && (
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700">
                    Hospital
                  </label>
                  <SearchableSelect
                    ariaLabel="Hospital"
                    value={draftHospital}
                    onChange={setDraftHospital}
                    options={[
                      { value: 'All', label: 'All Hospitals' },
                      ...hospitals.map((h) => ({ value: h.id, label: h.name })),
                    ]}
                  />
                </div>
              )}
            </div>
          </UnifiedFilterPanel>

          {onManageTreatments && (
            <button
              type="button"
              onClick={onManageTreatments}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-3.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Stethoscope className="w-3.5 h-3.5" />
              <span>
                {treatmentsReadOnly ? 'View Treatments & Pricing' : 'Treatments & Surgery Costs'}
              </span>
            </button>
          )}

          {onAddDoctor && (
            <button
              type="button"
              onClick={onAddDoctor}
              className="h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Doctor</span>
            </button>
          )}
        </div>
      </div>

      {/* Mobile Cards for Hospital Doctors */}
      {showHospitalAvailabilityCols && (
        <div className="md:hidden divide-y divide-slate-100">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="p-4 animate-pulse space-y-2">
                <div className="h-4 bg-slate-100 rounded w-1/2" />
                <div className="h-3 bg-slate-100 rounded w-2/3" />
              </div>
            ))
          ) : paginated.items.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <Stethoscope className="w-9 h-9 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">No doctors found</p>
              <p className="text-xs text-slate-500 mt-1">
                {onAddDoctor
                  ? 'Add a physician or adjust your department filter.'
                  : 'No doctors match the current search or department filter.'}
              </p>
            </div>
          ) : (
            paginated.items.map((doc) => {
              const availStatus = getDoctorAvailabilityStatus(doc);
              const lines = formatDoctorAvailabilityLines(doc);
              const canEdit = !scopedHospitalId || doc.hospitalId === scopedHospitalId;

              return (
                <div key={doc.id} className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">
                        {doc.name}
                      </div>
                      <div className="text-teal-800 font-medium mt-0.5">
                        {doc.department} ·{' '}
                        <span className="text-slate-500 font-normal">
                          {doc.specialization || 'General Practice'}
                        </span>
                      </div>
                      <div className="text-slate-500 tabular-nums mt-0.5">{doc.phone}</div>
                    </div>

                    {canEdit && onUpdateAvailability && (
                      <div className="shrink-0">
                        <IconButtonWithTooltip
                          tooltip="Update Availability"
                          ariaLabel={`Update availability for ${doc.name}`}
                          icon={RefreshCw}
                          variant="teal"
                          onClick={() => onUpdateAvailability(doc)}
                        />
                      </div>
                    )}
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                          availStatus === 'Available'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {availStatus}
                      </span>
                    </div>
                    <div className="space-y-0.5 text-[11.5px] text-slate-600 tabular-nums">
                      {(() => {
                        const scheduleLines = lines.filter(
                          (l) => !l.startsWith('Long Leave:') && !l.startsWith('Leave:')
                        );
                        const leaveLines = lines.filter(
                          (l) => l.startsWith('Long Leave:') || l.startsWith('Leave:')
                        );
                        return (
                          <>
                            {scheduleLines.slice(0, 2).map((line, idx) => (
                              <div key={idx} className="flex items-center gap-1.5">
                                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>{line}</span>
                              </div>
                            ))}
                            {scheduleLines.length > 2 && (
                              <div className="text-[11px] font-medium text-teal-700">
                                +{scheduleLines.length - 2} more schedule{scheduleLines.length - 2 > 1 ? 's' : ''}
                              </div>
                            )}
                            {leaveLines.slice(0, 2).map((leaveLine, idx) => (
                              <div
                                key={`leave-${idx}`}
                                className="inline-flex items-center mt-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200/80 text-[11px] font-medium"
                              >
                                {leaveLine}
                              </div>
                            ))}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      <div className={showHospitalAvailabilityCols ? 'hidden md:block hms-table-wrap' : 'hms-table-wrap'}>
        <table className="hms-table w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="py-3.5 px-5 whitespace-nowrap min-w-[170px]">Doctor Name</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[130px]">Department</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">Specialization</th>
              {isAdmin && (
                <th className="py-3.5 px-4 whitespace-nowrap min-w-[180px]">Hospital</th>
              )}
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[135px]">Contact Phone</th>
              {showHospitalAvailabilityCols && (
                <>
                  <th className="py-3.5 px-4 whitespace-nowrap min-w-[220px]">
                    Availability & Timings
                  </th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap w-[100px]">
                    Action
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="text-[13.5px]">
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td colSpan={colCount} className="py-4 px-5">
                    <div className="h-4 bg-slate-100 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : paginated.items.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="py-14 px-4 text-center">
                  <Stethoscope className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">No doctors found</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {onAddDoctor
                      ? 'Add a physician or adjust your department filter.'
                      : 'No doctors match the current search or department filter.'}
                  </p>
                </td>
              </tr>
            ) : (
              paginated.items.map((doc) => {
                const hosp = hospitals.find((h) => h.id === doc.hospitalId);
                const availStatus = getDoctorAvailabilityStatus(doc);
                const lines = formatDoctorAvailabilityLines(doc);
                const canEdit = !scopedHospitalId || doc.hospitalId === scopedHospitalId;

                return (
                  <tr
                    key={doc.id}
                    className="transition-colors duration-150"
                  >
                    <td className="py-3.5 px-5 align-middle font-semibold text-slate-900 whitespace-nowrap">
                      {doc.name}
                    </td>
                    <td className="py-3.5 px-4 align-middle font-medium text-teal-800 whitespace-nowrap">
                      {doc.department}
                    </td>
                    <td className="py-3.5 px-4 align-middle text-slate-600 whitespace-nowrap">
                      {doc.specialization || 'General Practice'}
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-4 align-middle text-slate-700 font-medium whitespace-nowrap">
                        {hosp ? hosp.name : 'Unassigned'}
                      </td>
                    )}
                    <td className="py-3.5 px-4 align-middle text-slate-600 tabular-nums whitespace-nowrap">
                      {doc.phone}
                    </td>
                    {showHospitalAvailabilityCols && (
                      <>
                        <td className="py-3.5 px-4 align-middle">
                          <div className="space-y-1">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                                availStatus === 'Available'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {availStatus}
                            </span>
                            <div
                              className="space-y-0.5 text-xs text-slate-600 tabular-nums"
                              title={lines.join(' | ')}
                            >
                              {(() => {
                                const scheduleLines = lines.filter(
                                  (l) => !l.startsWith('Long Leave:') && !l.startsWith('Leave:')
                                );
                                const leaveLines = lines.filter(
                                  (l) => l.startsWith('Long Leave:') || l.startsWith('Leave:')
                                );
                                return (
                                  <>
                                    {scheduleLines.slice(0, 2).map((line, idx) => (
                                      <div key={idx} className="whitespace-nowrap">
                                        {line}
                                      </div>
                                    ))}
                                    {scheduleLines.length > 2 && (
                                      <div className="text-[11px] font-medium text-teal-700">
                                        +{scheduleLines.length - 2} more
                                      </div>
                                    )}
                                    {leaveLines.slice(0, 1).map((leaveLine, idx) => (
                                      <div
                                        key={`leave-${idx}`}
                                        className="inline-flex items-center mt-0.5 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200/80 text-[11px] font-medium whitespace-nowrap"
                                      >
                                        {leaveLine}
                                      </div>
                                    ))}
                                    {leaveLines.length > 1 && (
                                      <div className="text-[11px] font-medium text-rose-700">
                                        +{leaveLines.length - 1} more leave
                                      </div>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {canEdit && onEditDoctor && (
                              <IconButtonWithTooltip
                                tooltip="Edit Doctor & Treatments"
                                ariaLabel={`Edit details for ${doc.name}`}
                                icon={Pencil}
                                variant="blue"
                                onClick={() => onEditDoctor(doc)}
                              />
                            )}
                            {canEdit && onUpdateAvailability && (
                              <IconButtonWithTooltip
                                tooltip="Update Availability"
                                ariaLabel={`Update availability for ${doc.name}`}
                                icon={RefreshCw}
                                variant="teal"
                                onClick={() => onUpdateAvailability(doc)}
                              />
                            )}
                          </div>
                        </td>
                      </>
                    )}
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
  );
};
