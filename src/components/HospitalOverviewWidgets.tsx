import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CalendarPlus,
  History,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import type { Appointment, HospitalTab } from '../types/hms';
import { computeAppointmentTrend, computeStatusBreakdown } from '../utils/hmsLogic';

interface HospitalOverviewWidgetsProps {
  appointments: Appointment[];
  todayDate: string;
  onChangeTab: (tab: HospitalTab) => void;
  onOpenBooking: () => void;
}

export const HospitalOverviewWidgets: React.FC<HospitalOverviewWidgetsProps> = ({
  appointments,
  todayDate,
  onChangeTab,
  onOpenBooking,
}) => {
  const [trendRange, setTrendRange] = useState<'7' | '14'>('7');
  const [hoveredDayIndex, setHoveredDayIndex] = useState<number | null>(null);

  const trendPoints = useMemo(
    () => computeAppointmentTrend(appointments, todayDate, Number(trendRange)),
    [appointments, todayDate, trendRange]
  );

  const breakdown = useMemo(() => computeStatusBreakdown(appointments), [appointments]);

  // SVG smooth curve geometry for Appointment Overview
  const chartW = 520;
  const chartH = 186;
  const padLeft = 30;
  const padRight = 22;
  const padTop = 32;
  const padBottom = 40;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;

  const maxCount = Math.max(3, ...trendPoints.map((p) => p.count));
  const yTicks = [0, Math.ceil(maxCount / 3), Math.ceil((maxCount * 2) / 3), maxCount];

  const coords = trendPoints.map((pt, idx) => {
    const x =
      trendPoints.length > 1
        ? padLeft + (idx / (trendPoints.length - 1)) * plotW
        : padLeft + plotW / 2;
    const y = padTop + plotH - (pt.count / maxCount) * plotH;
    return { x, y, ...pt };
  });

  // Smooth cubic bezier path
  const linePath = coords
    .map((pt, i, arr) => {
      if (i === 0) return `M ${pt.x} ${pt.y}`;
      const prev = arr[i - 1];
      const cx1 = prev.x + (pt.x - prev.x) * 0.45;
      const cx2 = pt.x - (pt.x - prev.x) * 0.45;
      return `C ${cx1} ${prev.y}, ${cx2} ${pt.y}, ${pt.x} ${pt.y}`;
    })
    .join(' ');

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x} ${padTop + plotH} L ${coords[0].x} ${
          padTop + plotH
        } Z`
      : '';

  const activeIdx =
    hoveredDayIndex !== null && hoveredDayIndex < coords.length
      ? hoveredDayIndex
      : coords.length - 1;
  const activePoint = coords[activeIdx];

  // SVG donut geometry for Patient Status
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const arrivedLen = (breakdown.arrivedPct / 100) * circumference;
  const scheduledLen = (breakdown.scheduledPct / 100) * circumference;
  const othersLen = Math.max(0, circumference - arrivedLen - scheduledLen);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4">
      {/* Left: Appointment Overview Trend Card */}
      <div className="md:col-span-2 xl:col-span-4 min-[1380px]:col-span-5 relative overflow-hidden bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] flex flex-col justify-between min-w-0">
        {/* Soft corner wave tint */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-48 h-48 rounded-full bg-blue-50/75 blur-2xl"
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-500/25">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-[15px] font-bold text-slate-900 leading-tight">
                Appointment Overview
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Daily appointments trend</p>
            </div>
          </div>

          <div className="relative inline-flex items-center shrink-0">
            <Calendar className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none" />
            <select
              aria-label="Appointment trend range"
              value={trendRange}
              onChange={(e) => {
                setTrendRange(e.target.value as '7' | '14');
                setHoveredDayIndex(null);
              }}
              className="h-9 pl-8 pr-3 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-xl shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-600/30 cursor-pointer"
            >
              <option value="7">Last 7 Days</option>
              <option value="14">Last 14 Days</option>
            </select>
          </div>
        </div>

        <div className="relative z-10 w-full min-w-0">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-auto"
            role="img"
            aria-label="Appointment bookings trend chart"
          >
            <defs>
              <linearGradient id="hmsTrendArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines */}
            {yTicks.map((tick, idx) => {
              const yPos = padTop + plotH - (tick / maxCount) * plotH;
              return (
                <g key={`y-${tick}-${idx}`}>
                  <line
                    x1={padLeft}
                    y1={yPos}
                    x2={chartW - padRight}
                    y2={yPos}
                    stroke="#e8eef6"
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 8}
                    y={yPos + 4}
                    textAnchor="end"
                    className="fill-slate-500 text-[10.5px] font-medium tabular-nums"
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            {/* Subtle vertical grid lines */}
            {coords.map((pt, idx) => (
              <line
                key={`vx-${pt.date}-${idx}`}
                x1={pt.x}
                y1={padTop}
                x2={pt.x}
                y2={padTop + plotH}
                stroke="#f1f5f9"
                strokeWidth="1"
              />
            ))}

            {/* Area & smooth spline curve */}
            {areaPath && <path d={areaPath} fill="url(#hmsTrendArea)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#2563eb"
                strokeWidth="2.75"
                strokeLinecap="round"
              />
            )}

            {/* Data points & X-axis labels */}
            {coords.map((pt, idx) => {
              const isHighlighted = idx === activeIdx;
              const showLabel =
                trendPoints.length <= 7 ||
                (idx % 2 === 0 && idx !== trendPoints.length - 2) ||
                idx === trendPoints.length - 1;
              return (
                <g
                  key={pt.date}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredDayIndex(idx)}
                  onMouseLeave={() => setHoveredDayIndex(null)}
                  onClick={() => setHoveredDayIndex(idx)}
                >
                  <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                  {isHighlighted && (
                    <circle cx={pt.x} cy={pt.y} r="8" fill="#2563eb" fillOpacity="0.18" />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHighlighted ? 4.8 : 3.5}
                    fill={isHighlighted ? '#1d4ed8' : '#2563eb'}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  {showLabel && (
                    <>
                      <text
                        x={pt.x}
                        y={padTop + plotH + 17}
                        textAnchor="middle"
                        className={`text-[10.5px] ${
                          isHighlighted ? 'fill-slate-900 font-bold' : 'fill-slate-700 font-semibold'
                        }`}
                      >
                        {pt.dayShort}
                      </text>
                      <text
                        x={pt.x}
                        y={padTop + plotH + 30}
                        textAnchor="middle"
                        className="fill-slate-400 text-[9.5px] tabular-nums"
                      >
                        {pt.dateShort}
                      </text>
                    </>
                  )}
                </g>
              );
            })}

            {/* Active point callout badge with pointer */}
            {activePoint && (
              <g
                transform={`translate(${Math.min(
                  Math.max(activePoint.x - 44, padLeft),
                  chartW - padRight - 88
                )}, ${Math.max(2, activePoint.y - 34)})`}
                className="pointer-events-none"
              >
                <rect width="88" height="24" rx="8" fill="#2563eb" />
                <text
                  x="44"
                  y="15.5"
                  textAnchor="middle"
                  className="fill-white text-[11px] font-semibold tabular-nums"
                >
                  {activePoint.count} {activePoint.count === 1 ? 'Booking' : 'Bookings'}
                </text>
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Middle: Patient Status Breakdown Donut Card */}
      <div className="md:col-span-1 xl:col-span-4 min-[1380px]:col-span-3 relative overflow-hidden bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] flex flex-col justify-between min-w-0">
        {/* Soft corner wave tint */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-40 h-40 rounded-full bg-violet-50/80 blur-2xl"
        />

        <div className="relative z-10 flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-violet-500/25">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-[15px] font-bold text-slate-900 leading-tight">
                Patient Status
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-snug">Current patient flow</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onChangeTab('reports')}
            aria-label="View patient status details"
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 pt-1"
          >
            Details →
          </button>
        </div>

        <div className="relative z-10 flex flex-wrap min-[380px]:flex-nowrap items-center justify-center sm:justify-between gap-3.5 my-auto py-1">
          <div className="relative w-[112px] h-[112px] sm:w-[120px] sm:h-[120px] shrink-0">
            <svg viewBox="0 0 124 124" className="w-full h-full -rotate-90">
              <circle
                cx="62"
                cy="62"
                r={radius}
                fill="none"
                stroke="#edf2f7"
                strokeWidth="13"
              />
              {breakdown.total > 0 && (
                <>
                  {arrivedLen > 0 && (
                    <circle
                      cx="62"
                      cy="62"
                      r={radius}
                      fill="none"
                      stroke="#16a34a"
                      strokeWidth="13"
                      strokeDasharray={`${arrivedLen} ${circumference}`}
                      strokeDashoffset={0}
                    />
                  )}
                  {scheduledLen > 0 && (
                    <circle
                      cx="62"
                      cy="62"
                      r={radius}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="13"
                      strokeDasharray={`${scheduledLen} ${circumference}`}
                      strokeDashoffset={-arrivedLen}
                    />
                  )}
                  {othersLen > 0 && (
                    <circle
                      cx="62"
                      cy="62"
                      r={radius}
                      fill="none"
                      stroke="#f97316"
                      strokeWidth="13"
                      strokeDasharray={`${othersLen} ${circumference}`}
                      strokeDashoffset={-(arrivedLen + scheduledLen)}
                    />
                  )}
                </>
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span className="font-display text-[20px] sm:text-[22px] font-bold text-slate-900 tabular-nums leading-none">
                {breakdown.primaryPct}%
              </span>
              <span className="text-[11px] font-medium text-slate-500 mt-1 leading-tight">
                {breakdown.primaryLabel}
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-[92px] space-y-2.5 text-xs">
            <div className="flex items-start gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-green-600 mt-1 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 leading-tight">Arrived</div>
                <div className="text-slate-500 tabular-nums">({breakdown.arrivedPct}%)</div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 mt-1 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 leading-tight">Scheduled</div>
                <div className="text-slate-500 tabular-nums">({breakdown.scheduledPct}%)</div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-500 mt-1 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 leading-tight">Others</div>
                <div className="text-slate-500 tabular-nums">({breakdown.othersPct}%)</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right: Quick Actions 2x2 Tile Card */}
      <div className="md:col-span-1 xl:col-span-4 min-[1380px]:col-span-4 relative overflow-hidden bg-white border border-slate-200/85 rounded-2xl p-4 sm:p-5 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] flex flex-col justify-between min-w-0">
        {/* Soft corner wave tint */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-emerald-50/80 blur-2xl"
        />

        <div className="relative z-10 flex items-center gap-3 mb-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-emerald-500/25">
            <Zap className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-[15px] font-bold text-slate-900 leading-tight">
              Quick Actions
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 leading-snug">Manage hospital operations</p>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-1 min-[340px]:grid-cols-2 gap-2.5 sm:gap-3 flex-1">
          <button
            type="button"
            onClick={onOpenBooking}
            className="group min-w-0 flex items-center justify-between gap-1.5 min-[1380px]:gap-2 p-2.5 sm:p-3 min-[1380px]:p-3.5 rounded-2xl bg-gradient-to-br from-blue-50 via-[#eef5ff] to-indigo-50/70 hover:from-blue-100/80 hover:to-indigo-100/70 border border-blue-100 text-left transition-all cursor-pointer"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <CalendarPlus className="w-5 h-5 text-blue-600" />
              <div className="text-[11.5px] sm:text-[12px] min-[1380px]:text-[12.5px] font-bold text-slate-800 leading-tight">
                Book Appointment
              </div>
            </div>
            <span className="w-5 h-5 min-[1380px]:w-6 min-[1380px]:h-6 rounded-full bg-white/85 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
              <ArrowRight className="w-3 h-3 min-[1380px]:w-3.5 min-[1380px]:h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('registration')}
            className="group min-w-0 flex items-center justify-between gap-1.5 min-[1380px]:gap-2 p-2.5 sm:p-3 min-[1380px]:p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 via-[#ecfdf5] to-green-50/70 hover:from-emerald-100/80 hover:to-green-100/70 border border-emerald-100 text-left transition-all cursor-pointer"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <UserPlus className="w-5 h-5 text-emerald-600" />
              <div className="text-[11.5px] sm:text-[12px] min-[1380px]:text-[12.5px] font-bold text-slate-800 leading-tight">
                Add Patient
              </div>
            </div>
            <span className="w-5 h-5 min-[1380px]:w-6 min-[1380px]:h-6 rounded-full bg-white/85 border border-emerald-200/80 text-emerald-600 flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
              <ArrowRight className="w-3 h-3 min-[1380px]:w-3.5 min-[1380px]:h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('reports')}
            className="group min-w-0 flex items-center justify-between gap-1.5 min-[1380px]:gap-2 p-2.5 sm:p-3 min-[1380px]:p-3.5 rounded-2xl bg-gradient-to-br from-violet-50 via-[#f5f3ff] to-purple-50/70 hover:from-violet-100/80 hover:to-purple-100/70 border border-violet-100 text-left transition-all cursor-pointer"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <BarChart3 className="w-5 h-5 text-violet-600" />
              <div className="text-[11.5px] sm:text-[12px] min-[1380px]:text-[12.5px] font-bold text-slate-800 leading-tight">
                View Reports
              </div>
            </div>
            <span className="w-5 h-5 min-[1380px]:w-6 min-[1380px]:h-6 rounded-full bg-white/85 border border-violet-200/80 text-violet-600 flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
              <ArrowRight className="w-3 h-3 min-[1380px]:w-3.5 min-[1380px]:h-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('patients')}
            className="group min-w-0 flex items-center justify-between gap-1.5 min-[1380px]:gap-2 p-2.5 sm:p-3 min-[1380px]:p-3.5 rounded-2xl bg-gradient-to-br from-amber-50 via-[#fff7ed] to-orange-50/70 hover:from-amber-100/80 hover:to-orange-100/70 border border-amber-100 text-left transition-all cursor-pointer"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <History className="w-5 h-5 text-orange-600" />
              <div className="text-[11.5px] sm:text-[12px] min-[1380px]:text-[12.5px] font-bold text-slate-800 leading-tight">
                Patient History
              </div>
            </div>
            <span className="w-5 h-5 min-[1380px]:w-6 min-[1380px]:h-6 rounded-full bg-white/85 border border-amber-200/80 text-orange-600 flex items-center justify-center shrink-0 group-hover:translate-x-0.5 transition-transform">
              <ArrowRight className="w-3 h-3 min-[1380px]:w-3.5 min-[1380px]:h-3.5" />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
