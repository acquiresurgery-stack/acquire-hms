import React from 'react';
import type { VisitType } from '../types/hms';

interface VisitTypeBadgeProps {
  visitType: VisitType;
}

export const VisitTypeBadge: React.FC<VisitTypeBadgeProps> = ({ visitType }) => {
  const isRevisit = visitType === 'Revisit';

  return (
    <span
      className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-md text-[11.5px] font-semibold border whitespace-nowrap ${
        isRevisit
          ? 'bg-teal-50 text-teal-800 border-teal-200/90'
          : 'bg-indigo-50 text-indigo-800 border-indigo-200/90'
      }`}
    >
      {isRevisit ? 'Revisit' : 'New'}
    </span>
  );
};
