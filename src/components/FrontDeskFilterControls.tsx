import React from 'react';
import { Calendar, Check } from 'lucide-react';
import type { DateRangePreset, VisitType } from '../types/hms';
import {
  FRONT_DESK_STAGE_STATUS_OPTIONS,
  resolveDateRangeBounds,
} from '../utils/hmsLogic';

const DATE_PRESET_OPTIONS: Array<{ value: DateRangePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'custom', label: 'Custom Date Range' },
  { value: 'all', label: 'All Dates' },
];

const VISIT_TYPE_OPTIONS: VisitType[] = ['New', 'Revisit'];

interface FrontDeskFilterControlsProps {
  todayDate: string;
  datePreset: DateRangePreset;
  onChangeDatePreset: (preset: DateRangePreset) => void;
  customStartDate: string;
  onChangeCustomStartDate: (val: string) => void;
  customEndDate: string;
  onChangeCustomEndDate: (val: string) => void;
  selectedVisitTypes: VisitType[];
  onToggleVisitType: (visitType: VisitType) => void;
  selectedStatuses: string[];
  onToggleStatus: (status: string) => void;
}

export const FrontDeskFilterControls: React.FC<FrontDeskFilterControlsProps> = ({
  todayDate,
  datePreset,
  onChangeDatePreset,
  customStartDate,
  onChangeCustomStartDate,
  customEndDate,
  onChangeCustomEndDate,
  selectedVisitTypes,
  onToggleVisitType,
  selectedStatuses,
  onToggleStatus,
}) => {
  const activeBounds = resolveDateRangeBounds(
    datePreset,
    todayDate,
    customStartDate,
    customEndDate
  );

  const rangeHint = activeBounds
    ? activeBounds.startDate && activeBounds.endDate
      ? activeBounds.startDate === activeBounds.endDate
        ? activeBounds.startDate
        : `${activeBounds.startDate} to ${activeBounds.endDate}`
      : activeBounds.startDate
        ? `From ${activeBounds.startDate}`
        : `Up to ${activeBounds.endDate}`
    : 'All historical & upcoming dates';

  return (
    <div className="space-y-4">
      {/* Date Range */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Calendar className="w-3.5 h-3.5 text-blue-600" />
            <span>Date Range</span>
          </label>
          <span
            data-testid="front-desk-date-range-hint"
            className="text-[11px] font-medium text-slate-500 tabular-nums"
          >
            {rangeHint}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Date Range Presets">
          {DATE_PRESET_OPTIONS.map((opt) => {
            const active = datePreset === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeDatePreset(opt.value)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 hover:border-slate-400'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {datePreset === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1.5">
            <div>
              <label
                htmlFor="fd-filter-start-date"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                From Date
              </label>
              <input
                id="fd-filter-start-date"
                type="date"
                value={customStartDate}
                onChange={(e) => onChangeCustomStartDate(e.target.value)}
                aria-label="Custom Start Date"
                className="w-full h-[36px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="fd-filter-end-date"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                To Date
              </label>
              <input
                id="fd-filter-end-date"
                type="date"
                value={customEndDate}
                onChange={(e) => onChangeCustomEndDate(e.target.value)}
                aria-label="Custom End Date"
                className="w-full h-[36px] px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 tabular-nums"
              />
            </div>
          </div>
        )}
      </div>

      {/* Visit Type (Multi-select) */}
      <div className="space-y-2 pt-3 border-t border-slate-200/80">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700">Visit Type</span>
          <span className="text-[11px] text-slate-500">
            {selectedVisitTypes.length === 0
              ? 'All visit types'
              : `${selectedVisitTypes.length} selected`}
          </span>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Visit Type Filter">
          {VISIT_TYPE_OPTIONS.map((vt) => {
            const selected = selectedVisitTypes.includes(vt);
            return (
              <button
                key={vt}
                type="button"
                aria-pressed={selected}
                onClick={() => onToggleVisitType(vt)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-blue-50 text-blue-800 border-blue-400'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${
                    selected
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {selected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                </span>
                <span>{vt}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Stage / Status (Multi-select) */}
      <div className="space-y-2 pt-3 border-t border-slate-200/80">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700">Stage / Status</span>
          <span className="text-[11px] text-slate-500">
            {selectedStatuses.length === 0
              ? 'All statuses'
              : `${selectedStatuses.length} selected`}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Stage / Status Filter">
          {FRONT_DESK_STAGE_STATUS_OPTIONS.map((st) => {
            const selected = selectedStatuses.includes(st);
            return (
              <button
                key={st}
                type="button"
                aria-pressed={selected}
                onClick={() => onToggleStatus(st)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-blue-50 text-blue-800 border-blue-400'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${
                    selected
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {selected && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                </span>
                <span>{st}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
