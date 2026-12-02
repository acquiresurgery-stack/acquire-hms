import React from 'react';
import type { VisitType } from '../types/hms';

interface VisitTypeBadgeProps {
  visitType: VisitType;
}

export const VisitTypeBadge: React.FC<VisitTypeBadgeProps> = ({ visitType }) => {
  const isRevisit = visitType === 'Revisit';

  return (
    <span
      className={`inline-flex items-center justify-center px-3 py-1 rounded-full text-[11.5px] font-bold tracking-[0.01em] whitespace-nowrap shadow-2xs ${
        isRevisit
          ? 'bg-[#149e85] text-white'
          : 'bg-[#4f46e5] text-white'
      }`}
    >
      {isRevisit ? 'Revisit' : 'New'}
    </span>
  );
};

