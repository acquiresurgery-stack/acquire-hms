import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, RotateCcw, SlidersHorizontal, X } from 'lucide-react';

interface UnifiedFilterPanelProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onApply: () => void;
  onReset: () => void;
  activeCount: number;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  align?: 'right' | 'left';
  panelWidth?: number;
  resetLabel?: string;
}

export const UnifiedFilterPanel: React.FC<UnifiedFilterPanelProps> = ({
  open,
  onToggle,
  onClose,
  onApply,
  onReset,
  activeCount,
  title = 'Filter Records',
  subtitle,
  children,
  align = 'right',
  panelWidth = 520,
  resetLabel = 'Reset Filters',
}) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  }>({
    top: 0,
    left: 0,
    width: panelWidth,
    maxHeight: 540,
  });

  const updateCoords = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const width = Math.min(panelWidth, vw - margin * 2);

    let left = align === 'right' ? rect.right - width : rect.left;
    if (left + width > vw - margin) {
      left = vw - width - margin;
    }
    if (left < margin) {
      left = margin;
    }

    const top = Math.min(rect.bottom + 8, Math.max(margin, vh - 320));
    const maxHeight = Math.max(280, vh - top - margin);

    setCoords({ top, left, width, maxHeight });
  }, [align, panelWidth]);

  useEffect(() => {
    if (!open) return;
    updateCoords();

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const handleWindowChange = () => {
      updateCoords();
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('scroll', handleWindowChange, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('scroll', handleWindowChange, true);
    };
  }, [open, onClose, updateCoords]);

  const dropdownPortal = open
    ? createPortal(
        <div
          ref={panelRef}
          role="dialog"
          aria-label={title}
          data-testid="unified-filter-dropdown"
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            width: coords.width,
            maxHeight: coords.maxHeight,
          }}
          className="z-[110] bg-white border border-slate-200/95 rounded-2xl shadow-[0_22px_50px_-12px_rgba(15,23,42,0.24)] flex flex-col overflow-visible"
        >
          {/* Panel Header */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/85 bg-slate-50/85 rounded-t-2xl flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-sm font-bold text-slate-900 truncate">
                  {title}
                </h3>
                {activeCount > 0 && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold tabular-nums">
                    {activeCount} Active
                  </span>
                )}
              </div>
              {subtitle && (
                <p className="text-[11.5px] text-slate-500 mt-0.5 truncate">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close filter panel"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Panel Filter Controls */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4">{children}</div>

          {/* Panel Footer Actions */}
          <div className="px-4 sm:px-5 py-3 border-t border-slate-200/85 bg-slate-50/75 rounded-b-2xl flex items-center justify-between gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onReset();
                onClose();
              }}
              data-testid="reset-filters-button"
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-semibold text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resetLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onApply();
                onClose();
              }}
              data-testid="apply-filters-button"
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 shadow-sm shadow-blue-600/20 transition-all cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Apply Filters</span>
            </button>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <div className="inline-flex">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          updateCoords();
          onToggle();
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="unified-filter-button"
        className={`h-[38px] inline-flex items-center gap-2 px-3.5 rounded-xl text-xs font-semibold border transition-all whitespace-nowrap cursor-pointer ${
          open || activeCount > 0
            ? 'bg-blue-50/90 text-blue-800 border-blue-300 shadow-xs hover:bg-blue-100/80'
            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 hover:border-slate-400 shadow-2xs'
        }`}
      >
        <SlidersHorizontal
          className={`w-3.5 h-3.5 shrink-0 ${
            open || activeCount > 0 ? 'text-blue-600' : 'text-slate-500'
          }`}
        />
        <span>Filter</span>
        {activeCount > 0 && (
          <span
            data-testid="active-filter-count"
            className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-blue-600 text-white text-[11px] font-bold tabular-nums leading-none"
          >
            {activeCount}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180 text-blue-600' : ''
          }`}
        />
      </button>
      {dropdownPortal}
    </div>
  );
};
