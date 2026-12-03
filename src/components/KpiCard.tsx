import React from 'react';
import { ArrowRight, TrendingUp } from 'lucide-react';

export type KpiTheme =
  | 'blue'
  | 'violet'
  | 'purple'
  | 'green'
  | 'teal'
  | 'orange'
  | 'indigo'
  | 'emerald'
  | 'red'
  | 'cyan';

interface KpiCardProps {
  label: string;
  value: number | string;
  description?: string;
  subtitle?: string;
  percentage?: number;
  onlineCount?: number;
  offlineCount?: number;
  theme: KpiTheme;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  active?: boolean;
  onClick?: () => void;
}

const THEME_STYLES: Record<
  KpiTheme,
  {
    iconBox: string;
    activeCard: string;
    trendBadge: string;
  }
> = {
  blue: {
    iconBox: 'bg-blue-50 text-blue-600 border-blue-200/80',
    activeCard: 'border-blue-500 ring-2 ring-blue-600/20 bg-blue-50/35',
    trendBadge: 'text-blue-700 bg-blue-50',
  },
  violet: {
    iconBox: 'bg-violet-50 text-violet-600 border-violet-200/80',
    activeCard: 'border-violet-500 ring-2 ring-violet-600/20 bg-violet-50/35',
    trendBadge: 'text-violet-700 bg-violet-50',
  },
  purple: {
    iconBox: 'bg-purple-50 text-purple-600 border-purple-200/80',
    activeCard: 'border-purple-500 ring-2 ring-purple-600/20 bg-purple-50/35',
    trendBadge: 'text-purple-700 bg-purple-50',
  },
  green: {
    iconBox: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
    activeCard: 'border-emerald-500 ring-2 ring-emerald-600/20 bg-emerald-50/35',
    trendBadge: 'text-emerald-700 bg-emerald-50',
  },
  teal: {
    iconBox: 'bg-teal-50 text-teal-600 border-teal-200/80',
    activeCard: 'border-teal-500 ring-2 ring-teal-600/20 bg-teal-50/35',
    trendBadge: 'text-teal-700 bg-teal-50',
  },
  orange: {
    iconBox: 'bg-amber-50 text-amber-600 border-amber-200/80',
    activeCard: 'border-amber-500 ring-2 ring-amber-600/20 bg-amber-50/35',
    trendBadge: 'text-amber-700 bg-amber-50',
  },
  indigo: {
    iconBox: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
    activeCard: 'border-indigo-500 ring-2 ring-indigo-600/20 bg-indigo-50/35',
    trendBadge: 'text-indigo-700 bg-indigo-50',
  },
  emerald: {
    iconBox: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
    activeCard: 'border-emerald-500 ring-2 ring-emerald-600/20 bg-emerald-50/35',
    trendBadge: 'text-emerald-700 bg-emerald-50',
  },
  red: {
    iconBox: 'bg-rose-50 text-rose-600 border-rose-200/80',
    activeCard: 'border-rose-500 ring-2 ring-rose-600/20 bg-rose-50/35',
    trendBadge: 'text-rose-700 bg-rose-50',
  },
  cyan: {
    iconBox: 'bg-sky-50 text-sky-600 border-sky-200/80',
    activeCard: 'border-sky-500 ring-2 ring-sky-600/20 bg-sky-50/35',
    trendBadge: 'text-sky-700 bg-sky-50',
  },
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  description,
  subtitle,
  percentage,
  onlineCount,
  offlineCount,
  theme,
  icon: Icon,
  active = false,
  onClick,
}) => {
  const styles = THEME_STYLES[theme];
  const supportingCopy = description ?? subtitle;
  const baseClassName = `group relative h-full min-h-[126px] rounded-xl border p-4 transition-[border-color,box-shadow,background-color] duration-150 flex flex-col justify-between gap-2.5 ${
    active
      ? `${styles.activeCard} shadow-xs`
      : 'bg-white border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-blue-300 hover:shadow-sm'
  }`;

  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-display text-[13px] font-semibold text-slate-600 leading-snug">
            {label}
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <div className="font-display text-[28px] font-bold tracking-tight tabular-nums leading-none text-slate-900">
              {value}
            </div>
            {percentage !== undefined && (
              <span
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold tabular-nums ${styles.trendBadge}`}
              >
                <TrendingUp className="w-3 h-3" />
                <span>{percentage}%</span>
              </span>
            )}
          </div>
        </div>

        <div
          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${styles.iconBox}`}
        >
          <Icon className="w-[18px] h-[18px]" strokeWidth={1.9} />
        </div>
      </div>

      {(onlineCount !== undefined || offlineCount !== undefined || supportingCopy) && (
        <div className="pt-2.5 border-t border-slate-100 w-full space-y-1 text-xs">
          {onlineCount !== undefined && offlineCount !== undefined ? (
            <>
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-medium text-[11.5px]">Online Count:</span>
                <span className="font-bold text-slate-900 tabular-nums">{onlineCount}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span className="font-medium text-[11.5px]">Offline Count:</span>
                <span className="font-bold text-slate-900 tabular-nums">{offlineCount}</span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-slate-500 leading-snug">
              <span className="truncate">{supportingCopy}</span>
              {onClick && (
                <ArrowRight className="w-3.5 h-3.5 shrink-0 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
              )}
            </div>
          )}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`${baseClassName} w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40`}
      >
        {content}
      </button>
    );
  }

  return <div className={baseClassName}>{content}</div>;
};
