import React, { useState, useRef } from 'react';

interface IconButtonWithTooltipProps {
  tooltip: string;
  ariaLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  variant?: 'neutral' | 'teal' | 'blue' | 'indigo' | 'amber' | 'danger';
  rounded?: 'lg' | 'full';
  disabled?: boolean;
  testId?: string;
}

const VARIANT_CLASSES: Record<NonNullable<IconButtonWithTooltipProps['variant']>, string> = {
  neutral:
    'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 hover:border-slate-300',
  teal:
    'border-teal-200 bg-teal-50/70 text-teal-700 hover:bg-teal-100 hover:text-teal-900 hover:border-teal-300',
  blue:
    'border-blue-200/80 bg-blue-50 text-blue-600 hover:bg-blue-100 hover:text-blue-800 hover:border-blue-300',
  indigo:
    'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-900 hover:border-indigo-300',
  amber:
    'border-amber-200 bg-amber-50/80 text-amber-700 hover:bg-amber-100 hover:text-amber-900 hover:border-amber-300',
  danger:
    'border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 hover:text-rose-900 hover:border-rose-300',
};

export const IconButtonWithTooltip: React.FC<IconButtonWithTooltipProps> = ({
  tooltip,
  ariaLabel,
  icon: Icon,
  onClick,
  variant = 'neutral',
  rounded = 'lg',
  disabled = false,
  testId,
}) => {
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);

  const updatePos = () => {
    if (!btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    setPos({
      top: rect.top - 8,
      left: rect.left + rect.width / 2,
    });
  };

  return (
    <div className="inline-flex">
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        data-testid={testId}
        aria-label={ariaLabel || tooltip}
        title={tooltip}
        onClick={onClick}
        onMouseEnter={() => {
          updatePos();
          setVisible(true);
        }}
        onMouseLeave={() => setVisible(false)}
        onFocus={() => {
          updatePos();
          setVisible(true);
        }}
        onBlur={() => setVisible(false)}
        className={`w-8 h-8 inline-flex items-center justify-center border transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-600/25 disabled:opacity-40 disabled:pointer-events-none ${
          rounded === 'full' ? 'rounded-full' : 'rounded-lg'
        } ${VARIANT_CLASSES[variant]}`}
      >
        <Icon className="w-3.5 h-3.5" />
      </button>

      {visible && !disabled && (
        <div
          role="tooltip"
          style={{
            position: 'fixed',
            top: pos.top,
            left: pos.left,
            transform: 'translate(-50%, -100%)',
          }}
          className="z-[130] pointer-events-none px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-lg"
        >
          {tooltip}
        </div>
      )}
    </div>
  );
};
