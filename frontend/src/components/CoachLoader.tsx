import React from 'react';

/* Les deux ronds du logo qui se croisent, façon TikTok. */
const CSS = `
.cl{position:relative;display:inline-block;width:2.1em;height:1em;isolation:isolate;flex-shrink:0}
.cl i{position:absolute;top:0;left:0;width:1em;height:1em;border-radius:9999px;animation:cl-a 1s ease-in-out infinite}
.cl i:first-child{background:#00a6ff}
.cl i:last-child{background:rgba(190,230,255,.75);animation-name:cl-b}
@keyframes cl-a{0%{transform:translateX(0);z-index:1}25%{transform:translateX(.55em) scale(1.15);z-index:1}
50%{transform:translateX(1.1em);z-index:0}75%{transform:translateX(.55em) scale(.8);z-index:0}100%{transform:translateX(0);z-index:1}}
@keyframes cl-b{0%{transform:translateX(1.1em);z-index:0}25%{transform:translateX(.55em) scale(.8);z-index:0}
50%{transform:translateX(0);z-index:1}75%{transform:translateX(.55em) scale(1.15);z-index:1}100%{transform:translateX(1.1em);z-index:0}}
@media (prefers-reduced-motion:reduce){.cl i{animation:none}.cl i:last-child{transform:translateX(.6em)}}
`;

export const CoachLoader: React.FC<{ size?: number; label?: string }> = ({
  size = 16,
  label,
}) => (
  <span role="status" className="inline-flex items-center gap-2.5">
    <style>{CSS}</style>
    <span className="cl" style={{ fontSize: size }} aria-hidden="true">
      <i />
      <i />
    </span>
    <span className={label ? '' : 'sr-only'}>{label ?? 'Chargement'}</span>
  </span>
);