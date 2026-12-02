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
  theme: KpiTheme;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  active?: boolean;
  onClick?: () => void;
}

const THEME_STYLES: Record<
  KpiTheme,
  {
    card: string;
    activeCard: string;
    iconBox: string;
    label: string;
    value: string;
    description: string;
    waveColor: string;
    trendText: string;
  }
> = {
  blue: {
    card: 'bg-gradient-to-br from-[#eff6ff] via-[#f5f9ff] to-[#dfeeff] border-blue-200/80 hover:border-blue-300',
    activeCard:
      'ring-2 ring-blue-600 ring-offset-2 border-blue-400 bg-gradient-to-br from-[#eaf3ff] via-[#f3f8ff] to-[#d6e8ff] shadow-[0_10px_24px_-8px_rgba(37,99,235,0.28)]',
    iconBox: 'bg-blue-100/90 text-blue-600 border-blue-200/80',
    label: 'text-blue-950',
    value: 'text-slate-900',
    description: 'text-blue-800/85',
    waveColor: '#bfdbfe',
    trendText: 'text-emerald-700',
  },
  violet: {
    card: 'bg-gradient-to-br from-[#f5f3ff] via-[#f9f8ff] to-[#ebe4ff] border-violet-200/80 hover:border-violet-300',
    activeCard:
      'ring-2 ring-violet-600 ring-offset-2 border-violet-400 bg-gradient-to-br from-[#f1edff] via-[#f8f6ff] to-[#e4daff] shadow-[0_10px_24px_-8px_rgba(124,58,237,0.28)]',
    iconBox: 'bg-violet-100/90 text-violet-600 border-violet-200/80',
    label: 'text-violet-950',
    value: 'text-slate-900',
    description: 'text-violet-800/85',
    waveColor: '#ddd6fe',
    trendText: 'text-violet-700',
  },
  purple: {
    card: 'bg-gradient-to-br from-[#faf5ff] via-[#fcfaff] to-[#f1e4ff] border-purple-200/80 hover:border-purple-300',
    activeCard:
      'ring-2 ring-purple-600 ring-offset-2 border-purple-400 bg-gradient-to-br from-[#f7eeff] via-[#fbf7ff] to-[#ebd9ff] shadow-[0_10px_24px_-8px_rgba(147,51,234,0.28)]',
    iconBox: 'bg-purple-100/90 text-purple-600 border-purple-200/80',
    label: 'text-purple-950',
    value: 'text-slate-900',
    description: 'text-purple-800/85',
    waveColor: '#e9d5ff',
    trendText: 'text-purple-700',
  },
  green: {
    card: 'bg-gradient-to-br from-[#ecfdf3] via-[#f4fef8] to-[#d9f9e6] border-green-200/80 hover:border-green-300',
    activeCard:
      'ring-2 ring-green-600 ring-offset-2 border-green-400 bg-gradient-to-br from-[#e6fced] via-[#f1fef6] to-[#ccf6dd] shadow-[0_10px_24px_-8px_rgba(22,163,74,0.28)]',
    iconBox: 'bg-green-100/90 text-green-600 border-green-200/80',
    label: 'text-green-950',
    value: 'text-slate-900',
    description: 'text-green-800/85',
    waveColor: '#bbf7d0',
    trendText: 'text-green-700',
  },
  teal: {
    card: 'bg-gradient-to-br from-[#f0fdfa] via-[#f6fefc] to-[#d6f7f0] border-teal-200/80 hover:border-teal-300',
    activeCard:
      'ring-2 ring-teal-600 ring-offset-2 border-teal-400 bg-gradient-to-br from-[#e7fcf7] via-[#f2fdfa] to-[#c7f3ea] shadow-[0_10px_24px_-8px_rgba(13,148,136,0.28)]',
    iconBox: 'bg-teal-100/90 text-teal-700 border-teal-200/80',
    label: 'text-teal-950',
    value: 'text-slate-900',
    description: 'text-teal-800/85',
    waveColor: '#99f6e4',
    trendText: 'text-teal-700',
  },
  orange: {
    card: 'bg-gradient-to-br from-[#fff7ed] via-[#fffaf4] to-[#ffead5] border-orange-200/80 hover:border-orange-300',
    activeCard:
      'ring-2 ring-orange-500 ring-offset-2 border-orange-400 bg-gradient-to-br from-[#fff2e2] via-[#fff8ef] to-[#ffe1c2] shadow-[0_10px_24px_-8px_rgba(234,88,12,0.28)]',
    iconBox: 'bg-orange-100/90 text-orange-600 border-orange-200/80',
    label: 'text-orange-950',
    value: 'text-slate-900',
    description: 'text-orange-800/85',
    waveColor: '#fed7aa',
    trendText: 'text-orange-700',
  },
  indigo: {
    card: 'bg-gradient-to-br from-[#eef2ff] via-[#f5f7ff] to-[#dfe6ff] border-indigo-200/80 hover:border-indigo-300',
    activeCard:
      'ring-2 ring-indigo-600 ring-offset-2 border-indigo-400 bg-gradient-to-br from-[#e7ecff] via-[#f1f4ff] to-[#d2dcff] shadow-[0_10px_24px_-8px_rgba(79,70,229,0.28)]',
    iconBox: 'bg-indigo-100/90 text-indigo-600 border-indigo-200/80',
    label: 'text-indigo-950',
    value: 'text-slate-900',
    description: 'text-indigo-800/85',
    waveColor: '#c7d2fe',
    trendText: 'text-indigo-700',
  },
  emerald: {
    card: 'bg-gradient-to-br from-[#ecfdf5] via-[#f3fefa] to-[#d1fae5] border-emerald-200/80 hover:border-emerald-300',
    activeCard:
      'ring-2 ring-emerald-600 ring-offset-2 border-emerald-400 bg-gradient-to-br from-[#e2fcef] via-[#effdf6] to-[#c2f7dc] shadow-[0_10px_24px_-8px_rgba(5,150,105,0.28)]',
    iconBox: 'bg-emerald-100/90 text-emerald-700 border-emerald-200/80',
    label: 'text-emerald-950',
    value: 'text-slate-900',
    description: 'text-emerald-800/85',
    waveColor: '#a7f3d0',
    trendText: 'text-emerald-700',
  },
  red: {
    card: 'bg-gradient-to-br from-[#fff1f2] via-[#fff6f7] to-[#ffe1e5] border-rose-200/80 hover:border-rose-300',
    activeCard:
      'ring-2 ring-rose-500 ring-offset-2 border-rose-400 bg-gradient-to-br from-[#ffe8eb] via-[#fff2f4] to-[#ffd4db] shadow-[0_10px_24px_-8px_rgba(225,29,72,0.28)]',
    iconBox: 'bg-rose-100/90 text-rose-600 border-rose-200/80',
    label: 'text-rose-950',
    value: 'text-slate-900',
    description: 'text-rose-800/85',
    waveColor: '#fecdd3',
    trendText: 'text-rose-700',
  },
  cyan: {
    card: 'bg-gradient-to-br from-[#ecfeff] via-[#f4feff] to-[#d5f8fc] border-cyan-200/80 hover:border-cyan-300',
    activeCard:
      'ring-2 ring-cyan-600 ring-offset-2 border-cyan-400 bg-gradient-to-br from-[#e2fcff] via-[#effdff] to-[#c4f4fa] shadow-[0_10px_24px_-8px_rgba(8,145,178,0.28)]',
    iconBox: 'bg-cyan-100/90 text-cyan-700 border-cyan-200/80',
    label: 'text-cyan-950',
    value: 'text-slate-900',
    description: 'text-cyan-800/85',
    waveColor: '#a5f3fc',
    trendText: 'text-cyan-700',
  },
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  description,
  subtitle,
  percentage,
  theme,
  icon: Icon,
  active = false,
  onClick,
}) => {
  const styles = THEME_STYLES[theme];
  const supportingCopy = description ?? subtitle;
  const baseClassName = `group relative overflow-hidden h-full min-h-[146px] rounded-2xl border p-4 sm:p-5 transition-all duration-200 flex flex-col justify-between gap-2.5 ${
    active
      ? styles.activeCard
      : `shadow-[0_2px_6px_-1px_rgba(15,23,42,0.04)] hover:shadow-[0_10px_24px_-6px_rgba(15,23,42,0.09)] hover:-translate-y-0.5 ${styles.card}`
  }`;

  const content = (
    <>
      {/* Subtle translucent wave accent matching enterprise medical UI */}
      <svg
        aria-hidden="true"
        viewBox="0 0 280 96"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-16 opacity-45"
      >
        <path
          d="M0 64 C 65 24, 145 86, 280 28 L 280 96 L 0 96 Z"
          fill={styles.waveColor}
        />
      </svg>

      {/* Top Row: Left icon container + unclipped title */}
      <div className="relative z-10 flex items-center gap-3">
        <div
          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 shadow-2xs ${styles.iconBox}`}
        >
          <Icon className="w-5 h-5" strokeWidth={1.9} />
        </div>
        <div
          className={`font-display text-[13.5px] font-semibold leading-snug tracking-[-0.01em] whitespace-normal ${styles.label}`}
        >
          {label}
        </div>
      </div>

      {/* Middle Row: Large tabular figure + live percentage indicator */}
      <div className="relative z-10 flex items-baseline justify-between gap-2 pl-[52px]">
        <div
          className={`font-display text-[32px] font-bold tracking-tight tabular-nums leading-none ${styles.value}`}
        >
          {value}
        </div>
        {percentage !== undefined && (
          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${styles.trendText}`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{percentage}%</span>
          </span>
        )}
      </div>

      {/* Bottom Row: Supporting clinical description + subtle arrow when clickable */}
      {supportingCopy && (
        <div
          className={`relative z-10 flex items-center justify-between gap-2 text-[12px] font-medium leading-snug pt-0.5 ${styles.description}`}
        >
          <span>{supportingCopy}</span>
          {onClick && (
            <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-75 group-hover:translate-x-0.5 transition-transform" />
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
        className={`${baseClassName} w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/50`}
      >
        {content}
      </button>
    );
  }

  return <div className={baseClassName}>{content}</div>;
};
