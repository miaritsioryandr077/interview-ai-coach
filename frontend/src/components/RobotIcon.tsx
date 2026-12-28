import React from 'react';

/** Tête de robot au même style que les icônes lucide (trait, currentColor). */
export const RobotIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
    strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M12 7V4.5" />
    <circle cx="12" cy="3.2" r="1.3" />
    <rect x="4" y="7" width="16" height="13" rx="5" />
    <path d="M1.8 12.5v2.5M22.2 12.5v2.5M9.5 16.8h5" />
    <circle cx="9" cy="12.6" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12.6" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);