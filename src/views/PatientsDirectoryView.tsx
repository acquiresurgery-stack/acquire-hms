import React, { useState, useMemo } from 'react';
import { Search, History, CalendarPlus, Users, RotateCcw, X, StickyNote } from 'lucide-react';
import { SOURCE_LIST, type Appointment, type Patient } from '../types/hms';
import {
  getPatientAvatarClasses,
  getPatientInitials,
  getPatientVisitType,
  getRegisteredPatientId,
  paginateItems,
  resolveRecordSource,
} from '../utils/hmsLogic';
import { Pagination } from '../components/Pagination';
import { VisitTypeBadge } from '../components/VisitTypeBadge';
import { IconButtonWithTooltip } from '../components/IconButtonWithTooltip';
import { SearchableSelect } from '../components/SearchableSelect';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { ActionMenu } from '../components/ActionMenu';

interface PatientsDirectoryViewProps {
  patients: Patient[];
  appointments: Appointment[];
  loading: boolean;
  onViewHistory: (patient: Patient) => void;
  onBookForPatient?: (mobile: string) => void;
  onScheduleRevisit?: (patient: Patient) => void;
  onAddPatientNote?: (patient: Patient) => void;
}

export const PatientsDirectoryView: React.FC<PatientsDirectoryViewProps> = ({
  patients,
  appointments,
  loading,
  onViewHistory,
  onBookForPatient,
  onScheduleRevisit,
  onAddPatientNote,
}) => {
  const [search, setSearch] = useState('');
  const [visitTypeFilter, setVisitTypeFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('All Sources');
  const [insuranceFilter, setInsuranceFilter] = useState('All');
  const [genderFilter, setGenderFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Unified Filter Panel state & draft controls
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [draftVisitType, setDraftVisitType] = useState('All');
  const [draftSource, setDraftSource] = useState('All Sources');
  const [draftInsurance, setDraftInsurance] = useState('All');
  const [draftGender, setDraftGender] = useState('All');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => {
      if (visitTypeFilter !== 'All') {
        const vType = getPatientVisitType(p, appointments);
        if (vType !== visitTypeFilter) return false;
      }
      if (sourceFilter !== 'All Sources') {
        if ((p.howDidYouHearAboutUs || '') !== sourceFilter) return false;
      }
      if (insuranceFilter !== 'All') {
        if ((p.hasInsurance || 'No') !== insuranceFilter) return false;
      }
      if (genderFilter !== 'All') {
        if ((p.gender || '') !== genderFilter) return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.patientId.toLowerCase().includes(q) ||
        p.mobile.toLowerCase().includes(q) ||
        (p.condition || '').toLowerCase().includes(q) ||
        (p.occupation || '').toLowerCase().includes(q) ||
        (p.assignedDoctor || '').toLowerCase().includes(q) ||
        (p.howDidYouHearAboutUs || '').toLowerCase().includes(q) ||
        (p.sourceDetails || '').toLowerCase().includes(q) ||
        (p.insuranceCompany || '').toLowerCase().includes(q)
      );
    });
  }, [
    patients,
    appointments,
    search,
    visitTypeFilter,
    sourceFilter,
    insuranceFilter,
    genderFilter,
  ]);

  const paginated = useMemo(
    () => paginateItems(filtered, page, pageSize),
    [filtered, page, pageSize]
  );

  const activeFilterCount =
    (visitTypeFilter !== 'All' ? 1 : 0) +
    (sourceFilter !== 'All Sources' ? 1 : 0) +
    (insuranceFilter !== 'All' ? 1 : 0) +
    (genderFilter !== 'All' ? 1 : 0);

  const handleToggleFilterPanel = () => {
    if (!filterPanelOpen) {
      setDraftVisitType(visitTypeFilter);
      setDraftSource(sourceFilter);
      setDraftInsurance(insuranceFilter);
      setDraftGender(genderFilter);
    }
    setFilterPanelOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setVisitTypeFilter(draftVisitType);
    setSourceFilter(draftSource);
    setInsuranceFilter(draftInsurance);
    setGenderFilter(draftGender);
    setPage(1);
  };

  const handleResetFilters = () => {
    setVisitTypeFilter('All');
    setSourceFilter('All Sources');
    setInsuranceFilter('All');
    setGenderFilter('All');
    setDraftVisitType('All');
    setDraftSource('All Sources');
    setDraftInsurance('All');
    setDraftGender('All');
    setPage(1);
  };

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
            placeholder="Search by name, ID, mobile, doctor, condition, or insurance..."
            aria-label="Search patients"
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
        <div className="flex items-center justify-end gap-3 shrink-0">
          <div className="text-xs text-slate-500 tabular-nums">
            Total Registered: <strong className="text-slate-900">{filtered.length}</strong>
          </div>
          <UnifiedFilterPanel
            open={filterPanelOpen}
            onToggle={handleToggleFilterPanel}
            onClose={() => setFilterPanelOpen(false)}
            onApply={handleApplyFilters}
            onReset={handleResetFilters}
            activeCount={activeFilterCount}
            title="Patients Directory Filters"
            subtitle="Filter patient profiles by visit type, lead source, insurance coverage, and gender"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Visit Type
                </label>
                <SearchableSelect
                  ariaLabel="Visit Type"
                  searchable={false}
                  value={draftVisitType}
                  onChange={setDraftVisitType}
                  options={[
                    { value: 'All', label: 'All Visit Types' },
                    { value: 'New', label: 'New' },
                    { value: 'Revisit', label: 'Revisit' },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Lead Source
                </label>
                <SearchableSelect
                  ariaLabel="Lead Source"
                  value={draftSource}
                  onChange={setDraftSource}
                  options={[
                    { value: 'All Sources', label: 'All Sources' },
                    ...SOURCE_LIST.map((src) => ({ value: src, label: src })),
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Insurance Coverage
                </label>
                <SearchableSelect
                  ariaLabel="Insurance Coverage"
                  searchable={false}
                  value={draftInsurance}
                  onChange={setDraftInsurance}
                  options={[
                    { value: 'All', label: 'All Patients' },
                    { value: 'Yes', label: 'Insured (Yes)' },
                    { value: 'No', label: 'Uninsured (No)' },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Gender
                </label>
                <SearchableSelect
                  ariaLabel="Gender"
                  searchable={false}
                  value={draftGender}
                  onChange={setDraftGender}
                  options={[
                    { value: 'All', label: 'All Genders' },
                    { value: 'Male', label: 'Male' },
                    { value: 'Female', label: 'Female' },
                    { value: 'Other', label: 'Other' },
                  ]}
                />
              </div>
            </div>
          </UnifiedFilterPanel>
        </div>
      </div>

      <div className="hms-table-wrap">
        <table className="hms-table w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="py-3.5 px-5 whitespace-nowrap w-[105px]">Patient ID</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[170px]">Patient Name</th>
              <th className="py-3.5 px-4 whitespace-nowrap w-[130px]">Mobile</th>
              <th className="py-3.5 px-4 whitespace-nowrap w-[115px]">Age / Gender</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[165px]">Condition & Doctor</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[155px]">Source</th>
              <th className="py-3.5 px-4 whitespace-nowrap min-w-[130px]">Insurance</th>
              <th className="py-3.5 px-4 whitespace-nowrap w-[110px]">Visit Type</th>
              <th className="py-3.5 px-4 text-right whitespace-nowrap w-[75px]">Visits</th>
              <th className="py-3.5 px-5 text-right whitespace-nowrap w-[110px]">Actions</th>
            </tr>
          </thead>
          <tbody className="text-[13.5px]">
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={i} className="animate-pulse">
                  <td colSpan={10} className="py-4 px-5">
                    <div className="h-4 bg-slate-100 rounded w-full" />
                  </td>
                </tr>
              ))
            ) : paginated.items.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-14 px-4 text-center">
                  <Users className="w-9 h-9 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">No patients found</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {search
                      ? 'Adjust your search query to see matching records.'
                      : 'Patient profiles are created automatically when booking or checking in.'}
                  </p>
                </td>
              </tr>
            ) : (
              paginated.items.map((pat) => {
                const patApts = appointments.filter(
                  (a) => a.patientId === pat.patientId || a.patientMobile === pat.mobile
                );
                const visitCount = patApts.length;
                const visitType = getPatientVisitType(pat, appointments);
                const assignedPatientId = getRegisteredPatientId(null, pat, patApts);
                const ageGenderLabel = `${pat.age != null ? `${pat.age}y` : '—'} / ${pat.gender || '—'}`;
                const insuranceLabel =
                  pat.hasInsurance === 'Yes'
                    ? pat.insuranceCompany || 'Yes'
                    : pat.hasInsurance === 'No'
                      ? 'No'
                      : '—';
                return (
                  <tr
                    key={pat.id}
                    className="transition-colors duration-150"
                  >
                    <td className="py-3.5 px-5 align-middle font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                      {assignedPatientId}
                    </td>
                    <td className="py-3.5 px-4 align-middle">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                            pat.name
                          )}`}
                        >
                          {getPatientInitials(pat.name)}
                        </div>
                        <div className="font-display text-[14px] font-bold text-slate-900 whitespace-nowrap">
                          {pat.name}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-middle text-slate-600 tabular-nums whitespace-nowrap">
                      {pat.mobile}
                    </td>
                    <td className="py-3.5 px-4 align-middle text-slate-600 tabular-nums whitespace-nowrap">
                      {ageGenderLabel}
                    </td>
                    <td className="py-3.5 px-4 align-middle">
                      <div
                        className="text-xs font-medium text-slate-900 max-w-[190px] truncate"
                        title={pat.condition || ''}
                      >
                        {pat.condition || '—'}
                      </div>
                      <div
                        className="text-xs text-slate-500 max-w-[190px] truncate"
                        title={pat.assignedDoctor || ''}
                      >
                        {pat.assignedDoctor || '—'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-middle">
                      <div
                        className="text-xs font-medium text-slate-700 max-w-[175px] truncate"
                        title={resolveRecordSource(patApts[0], pat, appointments)}
                      >
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                          {resolveRecordSource(patApts[0], pat, appointments)}
                        </span>
                      </div>
                      {pat.sourceDetails && (
                        <div
                          className="text-[11px] text-slate-500 max-w-[175px] truncate"
                          title={pat.sourceDetails}
                        >
                          {pat.sourceDetails}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-middle text-xs">
                      {pat.hasInsurance === 'Yes' ? (
                        <div className="max-w-[160px] truncate font-medium text-teal-800" title={insuranceLabel}>
                          Yes · {pat.insuranceCompany || 'Insured'}
                        </div>
                      ) : (
                        <span className="text-slate-500">{insuranceLabel}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                      <VisitTypeBadge visitType={visitType} />
                    </td>
                    <td className="py-3.5 px-4 align-middle text-right font-bold text-slate-800 tabular-nums whitespace-nowrap">
                      {visitCount}
                    </td>
                    <td className="py-3.5 px-5 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <IconButtonWithTooltip
                          tooltip="View Clinical History"
                          icon={History}
                          onClick={() => onViewHistory(pat)}
                        />
                        {onScheduleRevisit && (
                          <IconButtonWithTooltip
                            tooltip="Schedule Revisit"
                            icon={RotateCcw}
                            variant="indigo"
                            onClick={() => onScheduleRevisit(pat)}
                          />
                        )}
                        {onBookForPatient && (
                          <IconButtonWithTooltip
                            tooltip="Book Appointment"
                            icon={CalendarPlus}
                            variant="teal"
                            onClick={() => onBookForPatient(pat.mobile)}
                          />
                        )}
                        <ActionMenu
                          ariaLabel={`More actions for ${pat.name}`}
                          items={[
                            onAddPatientNote && {
                              label: 'Add Note',
                              icon: StickyNote,
                              onClick: () => onAddPatientNote(pat),
                            },
                            {
                              label: 'View Clinical History',
                              icon: History,
                              onClick: () => onViewHistory(pat),
                            },
                            onScheduleRevisit && {
                              label: 'Schedule Revisit',
                              icon: RotateCcw,
                              onClick: () => onScheduleRevisit(pat),
                            },
                            onBookForPatient && {
                              label: 'Book Appointment',
                              icon: CalendarPlus,
                              onClick: () => onBookForPatient(pat.mobile),
                            },
                          ].filter(Boolean) as any[]}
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
