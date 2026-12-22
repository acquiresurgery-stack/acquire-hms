import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Building2, MapPin, Phone, X } from 'lucide-react';
import type { Hospital } from '../../types/hms';
import { SearchableSelect } from '../SearchableSelect';

interface HospitalReportSelectorModalProps {
  open: boolean;
  hospitals: Hospital[];
  initialHospitalId?: string | null;
  onConfirm: (hospitalId: string) => void;
  onClose: () => void;
}

export const HospitalReportSelectorModal: React.FC<HospitalReportSelectorModalProps> = ({
  open,
  hospitals,
  initialHospitalId = null,
  onConfirm,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<string>(initialHospitalId || '');

  useEffect(() => {
    if (!open) return;
    setSelectedId(initialHospitalId || '');
  }, [open, initialHospitalId]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const hospitalOptions = useMemo(
    () =>
      [...hospitals]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((h) => ({
          value: h.id,
          label: h.name,
          sublabel: [
            h.code,
            h.address,
            h.status !== 'active' ? h.status.toUpperCase() : null,
          ]
            .filter(Boolean)
            .join(' · '),
        })),
    [hospitals]
  );

  const chosenHospital = useMemo(
    () => hospitals.find((h) => h.id === selectedId) || null,
    [hospitals, selectedId]
  );

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="hospital-report-selector-title"
        data-testid="hospital-report-selector-modal"
        className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-[0_24px_60px_-15px_rgba(15,23,42,0.3)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/75 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0 mt-0.5">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="hospital-report-selector-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 leading-tight"
              >
                Select Hospital for Reports
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Choose any registered hospital to open its Hospital Overview, Revenue,
                Source-Wise, and Treatment-Wise reports.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close hospital selection popup"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Registered Hospital <span className="text-rose-600">*</span>
            </label>
            <SearchableSelect
              searchable={true}
              ariaLabel="Registered Hospital"
              placeholder="Search and select a hospital..."
              searchPlaceholder="Search by hospital name, code, or address..."
              options={hospitalOptions}
              value={selectedId}
              onChange={setSelectedId}
            />
            {hospitals.length === 0 && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2">
                No registered hospitals found in the system.
              </p>
            )}
          </div>

          {chosenHospital && (
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-display text-sm font-bold text-slate-900 truncate">
                  {chosenHospital.name}
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide shrink-0 ${
                    chosenHospital.status === 'active'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      : chosenHospital.status === 'suspended'
                        ? 'bg-rose-100 text-rose-800 border border-rose-200'
                        : 'bg-slate-200 text-slate-700 border border-slate-300'
                  }`}
                >
                  {chosenHospital.status}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                {chosenHospital.code && (
                  <span className="font-mono font-semibold text-blue-800">
                    Code: {chosenHospital.code}
                  </span>
                )}
                {chosenHospital.address && (
                  <span className="inline-flex items-center gap-1 truncate">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{chosenHospital.address}</span>
                  </span>
                )}
                {chosenHospital.phone && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{chosenHospital.phone}</span>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50/75 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!chosenHospital}
            data-testid="open-hospital-reports-button"
            onClick={() => {
              if (chosenHospital) {
                onConfirm(chosenHospital.id);
              }
            }}
            className="h-10 px-5 rounded-lg text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
          >
            <span>Open Reports</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
