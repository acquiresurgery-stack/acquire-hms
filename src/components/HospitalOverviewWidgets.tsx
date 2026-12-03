import React, { useMemo, useState } from 'react';
import { Calendar, Users } from 'lucide-react';
import type { Appointment, HospitalTab } from '../types/hms';
import { computeAppointmentTrend, computeStatusBreakdown } from '../utils/hmsLogic';

interface HospitalOverviewWidgetsProps {
  appointments: Appointment[];
  todayDate: string;
  onChangeTab?: (tab: HospitalTab) => void;
  onOpenBooking?: () => void;
}

export const HospitalOverviewWidgets: React.FC<HospitalOverviewWidgetsProps> = ({
  appointments,
  todayDate,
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

  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const arrivedLen = (breakdown.arrivedPct / 100) * circumference;
  const scheduledLen = (breakdown.scheduledPct / 100) * circumference;
  const othersLen = Math.max(0, circumference - arrivedLen - scheduledLen);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Appointment Overview Trend Card */}
      <div className="lg:col-span-7 xl:col-span-8 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0">
              <Calendar className="w-[18px] h-[18px]" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-[15px] font-bold text-slate-900 leading-tight">
                Appointment Overview
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Daily bookings trend</p>
            </div>
          </div>

          <div className="relative inline-flex items-center shrink-0">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
            <select
              aria-label="Appointment trend range"
              value={trendRange}
              onChange={(e) => {
                setTrendRange(e.target.value as '7' | '14');
                setHoveredDayIndex(null);
              }}
              className="h-9 pl-8 pr-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 cursor-pointer"
            >
              <option value="7">Last 7 Days</option>
              <option value="14">Last 14 Days</option>
            </select>
          </div>
        </div>

        <div className="w-full min-w-0">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-auto"
            role="img"
            aria-label="Appointment bookings trend chart"
          >
            <defs>
              <linearGradient id="hmsTrendArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {yTicks.map((tick, idx) => {
              const yPos = padTop + plotH - (tick / maxCount) * plotH;
              return (
                <g key={`y-${tick}-${idx}`}>
                  <line
                    x1={padLeft}
                    y1={yPos}
                    x2={chartW - padRight}
                    y2={yPos}
                    stroke="#e2e8f0"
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

            {areaPath && <path d={areaPath} fill="url(#hmsTrendArea)" />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#2563eb"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            )}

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
                    <circle cx={pt.x} cy={pt.y} r="8" fill="#2563eb" fillOpacity="0.16" />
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

            {activePoint && (
              <g
                transform={`translate(${Math.min(
                  Math.max(activePoint.x - 44, padLeft),
                  chartW - padRight - 88
                )}, ${Math.max(2, activePoint.y - 34)})`}
                className="pointer-events-none"
              >
                <rect width="88" height="24" rx="6" fill="#1e293b" />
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

      {/* Right: Patient Status Breakdown Donut Card */}
      <div className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col justify-between min-w-0">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-200/80 text-indigo-600 flex items-center justify-center shrink-0">
              <Users className="w-[18px] h-[18px]" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-[15px] font-bold text-slate-900 leading-tight">
                Patient Status
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-snug">Current patient flow</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap min-[380px]:flex-nowrap items-center justify-center sm:justify-between gap-3.5 my-auto py-1">
          <div className="relative w-[112px] h-[112px] sm:w-[120px] sm:h-[120px] shrink-0">
            <svg viewBox="0 0 124 124" className="w-full h-full -rotate-90">
              <circle
                cx="62"
                cy="62"
                r={radius}
                fill="none"
                stroke="#e2e8f0"
                strokeWidth="12"
              />
              {breakdown.total > 0 && (
                <>
                  {arrivedLen > 0 && (
                    <circle
                      cx="62"
                      cy="62"
                      r={radius}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="12"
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
                      strokeWidth="12"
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
                      stroke="#f59e0b"
                      strokeWidth="12"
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
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 mt-1 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 leading-tight">Arrived</div>
                <div className="text-slate-500 tabular-nums">{breakdown.arrivedPct}%</div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 mt-1 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 leading-tight">Scheduled</div>
                <div className="text-slate-500 tabular-nums">{breakdown.scheduledPct}%</div>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 mt-1 shrink-0" />
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 leading-tight">Others</div>
                <div className="text-slate-500 tabular-nums">{breakdown.othersPct}%</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
