import React from 'react';

export const ACQUIRE_HMS_LOGO_URL =
  'https://ukkyoxsogixnjmijmgtt.supabase.co/storage/v1/object/public/img/Acquire%20HMS%20Healthcare%20Logo.png';

interface AcquireLogoProps {
  className?: string;
  alt?: string;
}

export const AcquireLogo: React.FC<AcquireLogoProps> = ({
  className = 'h-10 w-auto',
  alt = 'Acquire HMS',
}) => (
  <img
    src={ACQUIRE_HMS_LOGO_URL}
    alt={alt}
    className={`object-contain select-none ${className}`}
    loading="eager"
    decoding="async"
  />
);
