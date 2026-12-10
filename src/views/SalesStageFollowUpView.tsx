import React, { useMemo, useState } from 'react';
import {
  Search,
  MessageSquarePlus,
  RefreshCw,
  CalendarClock,
  PhoneCall,
  StickyNote,
} from 'lucide-react';
import type {
  Appointment,
  FollowUpRecord,
  Hospital,
  SalesFollowUpDueTiming,
  SalesStageFollowUpTab,
} from '../types/hms';
import {
  filterSalesStageFollowUpAppointments,
  formatFollowUpTimeDisplay,
  getActualAppointmentStatus,
  getEffectiveStageNextFollowUpDate,
  getLastFollowUpInfo,
  getLocalIsoDate,
  getPatientAvatarClasses,
  getPatientInitials,
  getSalesStageFollowUpAppointments,
  getSalesStageFollowUpTiming,
  paginateItems,
  resolveHospitalName,
} from '../utils/hmsLogic';
import { StatusBadge } from '../components/StatusBadge';
import { Pagination } from '../components/Pagination';
import { UnifiedFilterPanel } from '../components/UnifiedFilterPanel';
import { ActionMenu } from '../components/ActionMenu';

interface SalesStageFollowUpViewProps {
  stageTab: SalesStageFollowUpTab;
  appointments: Appointment[];
  followUps?: FollowUpRecord[];
  hospitals: Hospital[];
  loading: boolean;
  onAddFollowUpNote: (apt: Appointment, linkedFollowUp: FollowUpRecord | null) => void;
  onUpdateStatus: (apt: Appointment) => void;
  onAddPatientNote?: (apt: Appointment) => void;
}

const STAGE_META: Record<
  SalesStageFollowUpTab,
  {
    title: string;
    subtitle: string;
    emptyMessage: string;
  }
> = {
  'package-followup': {
    title: 'Package Follow-up',
    subtitle: 'Active patients in the Package Proposal stage awaiting follow-up.',
    emptyMessage: 'No pending Package Follow-up patients.',
  },
  'surgery-recommended-followup': {
    title: 'Surgery Recommended Follow-up',
    subtitle: 'Active patients in the Surgery Recommended stage awaiting follow-up.',
    emptyMessage: 'No pending Surgery Recommended Follow-up patients.',
  },
  followup: {
    title: 'Follow-up',
    subtitle: 'Active patients in the Follow Up stage awaiting follow-up.',
    emptyMessage: 'No pending Follow-up patients.',
  },
};

const TIMING_OPTIONS: Array<{ value: 'all' | SalesFollowUpDueTiming; label: string }> = [
  { value: 'all', label: 'All Schedules' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'today', label: 'Due Today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'unscheduled', label: 'Not Scheduled' },
];

export const SalesStageFollowUpView: React.FC<SalesStageFollowUpViewProps> = ({
  stageTab,
  appointments,
  followUps = [],
  hospitals,
  loading,
  onAddFollowUpNote,
  onUpdateStatus,
  onAddPatientNote,
}) => {
  const todayDate = getLocalIsoDate();

  // Applied unified filters
  const [searchTerm, setSearchTerm] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('All');
  const [timingFilter, setTimingFilter] = useState<'all' | SalesFollowUpDueTiming>('all');

  // Draft unified filter panel state
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftSearch, setDraftSearch] = useState('');
  const [draftHospital, setDraftHospital] = useState('All');
  const [draftTiming, setDraftTiming] = useState<'all' | SalesFollowUpDueTiming>('all');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Reset pagination cleanly when switching between the 3 stage tabs
  React.useEffect(() => {
    setPage(1);
  }, [stageTab]);

  const followUpsMap = useMemo(() => {
    const map = new Map<string, FollowUpRecord>();
    for (const fu of followUps) {
      if (fu.appointmentId) {
        map.set(fu.appointmentId, fu);
      }
    }
    return map;
  }, [followUps]);

  const stageAppointments = useMemo(
    () => getSalesStageFollowUpAppointments(appointments, followUps, stageTab, todayDate),
    [appointments, followUps, stageTab, todayDate]
  );

  const timingSummary = useMemo(() => {
    let overdue = 0;
    let today = 0;
    let upcoming = 0;
    for (const apt of stageAppointments) {
      const t = getSalesStageFollowUpTiming(apt, todayDate);
      if (t === 'overdue') overdue += 1;
      else if (t === 'today') today += 1;
      else if (t === 'upcoming') upcoming += 1;
    }
    return { overdue, today, upcoming };
  }, [stageAppointments, todayDate]);

  const filteredAppointments = useMemo(
    () =>
      filterSalesStageFollowUpAppointments(stageAppointments, {
        todayDate,
        searchTerm,
        hospitalFilter,
        timingFilter,
        hospitals,
        followUps,
      }),
    [stageAppointments, todayDate, searchTerm, hospitalFilter, timingFilter, hospitals, followUps]
  );

  const paginated = useMemo(
    () => paginateItems(filteredAppointments, page, pageSize),
    [filteredAppointments, page, pageSize]
  );

  const activeFilterCount =
    (searchTerm.trim() ? 1 : 0) +
    (hospitalFilter !== 'All' ? 1 : 0) +
    (timingFilter !== 'all' ? 1 : 0);

  const handleToggleFilter = () => {
    if (!filterOpen) {
      setDraftSearch(searchTerm);
      setDraftHospital(hospitalFilter);
      setDraftTiming(timingFilter);
    }
    setFilterOpen((prev) => !prev);
  };

  const handleApplyFilters = () => {
    setSearchTerm(draftSearch);
    setHospitalFilter(draftHospital);
    setTimingFilter(draftTiming);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setHospitalFilter('All');
    setTimingFilter('all');
    setDraftSearch('');
    setDraftHospital('All');
    setDraftTiming('all');
    setPage(1);
  };

  const meta = STAGE_META[stageTab];

  return (
    <section
      data-testid={`sales-stage-view-${stageTab}`}
      className="bg-white border border-slate-200/90 rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden"
    >
      {/* Header & Single Unified Filter Button */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-base font-bold text-slate-900">{meta.title}</h2>
            <span
              data-testid={`stage-pending-count-${stageTab}`}
              className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold tabular-nums ${
                stageAppointments.length > 0
                  ? 'bg-red-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {stageAppointments.length} Pending
            </span>
            {timingSummary.overdue > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                {timingSummary.overdue} Overdue
              </span>
            )}
            {timingSummary.today > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 tabular-nums">
                {timingSummary.today} Today
              </span>
            )}
            {timingSummary.upcoming > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                {timingSummary.upcoming} Upcoming
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">{meta.subtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <UnifiedFilterPanel
            open={filterOpen}
            onToggle={handleToggleFilter}
            onClose={() => setFilterOpen(false)}
            onApply={handleApplyFilters}
            onReset={handleResetFilters}
            activeCount={activeFilterCount}
            title={`Filter ${meta.title}`}
            subtitle="Search by patient, mobile, treatment, or filter by hospital and schedule"
            panelWidth={440}
          >
            <div className="space-y-4">
              <div>
                <label
                  htmlFor={`stage-filter-search-${stageTab}`}
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  Search Patient, Mobile, Hospital or Notes
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id={`stage-filter-search-${stageTab}`}
                    type="text"
                    value={draftSearch}
                    onChange={(e) => setDraftSearch(e.target.value)}
                    placeholder="Name, phone number, treatment, or remark..."
                    className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`stage-filter-hospital-${stageTab}`}
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Hospital
                  </label>
                  <select
                    id={`stage-filter-hospital-${stageTab}`}
                    value={draftHospital}
                    onChange={(e) => setDraftHospital(e.target.value)}
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    <option value="All">All Hospitals</option>
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`stage-filter-timing-${stageTab}`}
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Follow-up Schedule
                  </label>
                  <select
                    id={`stage-filter-timing-${stageTab}`}
                    value={draftTiming}
                    onChange={(e) =>
                      setDraftTiming(e.target.value as 'all' | SalesFollowUpDueTiming)
                    }
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {TIMING_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </UnifiedFilterPanel>
        </div>
      </div>

      {/* Clean 8-Column Table */}
      <div className="hms-table-wrap">
        <table className="hms-table w-full text-left border-collapse">
          <thead>
            <tr>
              <th className="whitespace-nowrap min-w-[180px]">Patient Name</th>
              <th className="whitespace-nowrap w-[135px]">Mobile Number</th>
              <th className="whitespace-nowrap min-w-[155px]">Hospital</th>
              <th className="whitespace-nowrap min-w-[165px]">Treatment</th>
              <th className="whitespace-nowrap w-[160px]">Current Stage</th>
              <th className="whitespace-nowrap min-w-[185px]">Last Follow-up</th>
              <th className="whitespace-nowrap min-w-[155px]">Next Follow-up</th>
              <th className="text-right whitespace-nowrap w-[250px]">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[13px]">
            {loading && stageAppointments.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-xs text-slate-500">
                  Loading follow-up records...
                </td>
              </tr>
            ) : paginated.items.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-14 text-center">
                  <div className="inline-flex flex-col items-center gap-2 max-w-sm mx-auto">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                      <PhoneCall className="w-5 h-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800">
                      {activeFilterCount > 0
                        ? 'No matching patients found'
                        : meta.emptyMessage}
                    </p>
                    <p className="text-xs text-slate-500">
                      {activeFilterCount > 0
                        ? 'Try adjusting or clearing your filter criteria.'
                        : 'Patients will appear here automatically when their active stage matches this section.'}
                    </p>
                    {activeFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="mt-1 h-8 px-3 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              paginated.items.map((apt) => {
                const linkedFollowUp = followUpsMap.get(apt.id) || null;
                const hospitalName = resolveHospitalName(apt.hospitalId, hospitals);
                const actualStage = getActualAppointmentStatus(apt);
                const lastInfo = getLastFollowUpInfo(apt, linkedFollowUp, todayDate);
                const nextDate = getEffectiveStageNextFollowUpDate(apt);
                const nextTime = String(apt.nextFollowUpTime || apt.followUpTime || '').trim();
                const timing = getSalesStageFollowUpTiming(apt, todayDate);
                const treatmentName =
                  apt.surgeryName || apt.chiefComplaint || apt.department || '—';

                const rowTintClass =
                  timing === 'overdue'
                    ? 'bg-rose-50/45 hover:bg-rose-50/75'
                    : timing === 'today'
                      ? 'bg-blue-50/55 hover:bg-blue-50/85'
                      : timing === 'upcoming'
                        ? 'bg-amber-50/35 hover:bg-amber-50/65'
                        : 'hover:bg-slate-50/80';

                return (
                  <tr
                    key={apt.id}
                    data-testid={`stage-row-${apt.id}`}
                    data-timing={timing}
                    className={`transition-colors duration-150 ${rowTintClass}`}
                  >
                    {/* 1. Patient Name */}
                    <td className="align-middle">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-9 h-9 rounded-full font-display text-xs font-bold flex items-center justify-center shrink-0 ${getPatientAvatarClasses(
                            apt.patientName
                          )}`}
                        >
                          {getPatientInitials(apt.patientName)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-[13.5px] font-bold text-slate-900 max-w-[175px] truncate">
                            {apt.patientName}
                          </div>
                          {apt.patientId && (
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {apt.patientId}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* 2. Mobile Number */}
                    <td className="align-middle font-medium text-slate-800 tabular-nums whitespace-nowrap">
                      {apt.patientMobile || '—'}
                    </td>

                    {/* 3. Hospital */}
                    <td className="align-middle text-slate-700 font-medium">
                      <div className="max-w-[175px] truncate" title={hospitalName}>
                        {hospitalName}
                      </div>
                    </td>

                    {/* 4. Treatment */}
                    <td className="align-middle">
                      <div
                        className="font-medium text-slate-900 max-w-[185px] truncate"
                        title={treatmentName}
                      >
                        {treatmentName}
                      </div>
                      {apt.department && apt.department !== treatmentName && (
                        <div className="text-[11px] text-slate-500 truncate max-w-[185px]">
                          {apt.department}
                        </div>
                      )}
                    </td>

                    {/* 5. Current Stage */}
                    <td className="align-middle whitespace-nowrap">
                      <StatusBadge status={actualStage} />
                    </td>

                    {/* 6. Last Follow-up */}
                    <td className="align-middle">
                      {lastInfo.date || lastInfo.note ? (
                        <div className="space-y-0.5 max-w-[210px]">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                            <span>{lastInfo.date || 'Recorded'}</span>
                            {lastInfo.daysSince !== null && (
                              <span className="text-[11px] font-medium text-slate-500">
                                · {lastInfo.daysSinceLabel}
                              </span>
                            )}
                          </div>
                          {lastInfo.note && (
                            <p
                              className="text-[11.5px] text-slate-600 truncate"
                              title={lastInfo.note}
                            >
                              {lastInfo.note}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">No follow-up yet</span>
                      )}
                    </td>

                    {/* 7. Next Follow-up */}
                    <td className="align-middle whitespace-nowrap">
                      {nextDate ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 tabular-nums">
                            <CalendarClock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{nextDate}</span>
                            {nextTime && (
                              <span className="text-[11px] font-normal text-slate-500">
                                {formatFollowUpTimeDisplay(nextTime)}
                              </span>
                            )}
                          </div>
                          {timing === 'overdue' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-800 border border-rose-200">
                              Overdue
                            </span>
                          )}
                          {timing === 'today' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-600 text-white">
                              Due Today
                            </span>
                          )}
                          {timing === 'upcoming' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                              Upcoming
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-600">
                          Not scheduled
                        </span>
                      )}
                    </td>

                    {/* 8. Actions */}
                    <td className="align-middle text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => onAddFollowUpNote(apt, linkedFollowUp)}
                          data-testid={`add-followup-note-btn-${apt.id}`}
                          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
                          <span>Add Follow-up Note</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(apt)}
                          data-testid={`update-stage-status-btn-${apt.id}`}
                          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                        >
                          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                          <span>Update Status</span>
                        </button>
                        <ActionMenu
                          ariaLabel={`More actions for ${apt.patientName}`}
                          items={[
                            ...(onAddPatientNote
                              ? [
                                  {
                                    label: 'Add Note',
                                    icon: StickyNote,
                                    onClick: () => onAddPatientNote(apt),
                                  },
                                ]
                              : []),
                            {
                              label: 'Add Follow-up Note',
                              icon: MessageSquarePlus,
                              onClick: () => onAddFollowUpNote(apt, linkedFollowUp),
                            },
                            {
                              label: 'Update Status',
                              icon: RefreshCw,
                              onClick: () => onUpdateStatus(apt),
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

      {/* Pagination */}
      {filteredAppointments.length > 0 && (
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/50">
          <Pagination
            totalItems={paginated.totalItems}
            currentPage={paginated.currentPage}
            totalPages={paginated.totalPages}
            pageSize={pageSize}
            startIndex={paginated.startIndex}
            endIndex={paginated.endIndex}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </div>
      )}
    </section>
  );
};
