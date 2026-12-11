import React from 'react';
import { Calendar, UserCheck, X } from 'lucide-react';

export interface RevisitChoiceModalProps {
  open: boolean;
  patientName: string;
  patientId: string;
  onArrived?: () => void;
  onSchedule?: () => void;
  onClose: () => void;
}

export const RevisitChoiceModal: React.FC<RevisitChoiceModalProps> = ({
  open,
  patientName,
  patientId,
  onArrived,
  onSchedule,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="revisit-choice-modal-title"
      data-testid="revisit-choice-modal"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-sm w-full p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="min-w-0">
            <h3
              id="revisit-choice-modal-title"
              className="font-display text-base font-bold text-slate-900"
            >
              Patient Revisit
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {patientName} ({patientId})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close revisit dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-600">
          Select the revisit action you would like to perform for this patient:
        </p>

        <div className="grid grid-cols-2 gap-3 pt-1">
          {onArrived && (
            <button
              type="button"
              data-testid="revisit-choice-arrived"
              onClick={onArrived}
              className="flex flex-col items-center justify-center p-4 rounded-xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-100 text-emerald-900 transition-colors cursor-pointer group shadow-2xs"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center mb-2 shadow-sm group-hover:scale-105 transition-transform">
                <UserCheck className="w-5 h-5" />
              </div>
              <span className="font-display text-sm font-bold">Arrived</span>
              <span className="text-[11px] text-emerald-700 mt-0.5 text-center">
                Register arrival popup
              </span>
            </button>
          )}

          {onSchedule && (
            <button
              type="button"
              data-testid="revisit-choice-schedule"
              onClick={onSchedule}
              className="flex flex-col items-center justify-center p-4 rounded-xl border border-blue-200 bg-blue-50/60 hover:bg-blue-100 text-blue-900 transition-colors cursor-pointer group shadow-2xs"
            >
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center mb-2 shadow-sm group-hover:scale-105 transition-transform">
                <Calendar className="w-5 h-5" />
              </div>
              <span className="font-display text-sm font-bold">Schedule</span>
              <span className="text-[11px] text-blue-700 mt-0.5 text-center">
                Book future revisit
              </span>
            </button>
          )}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
