/** A winking phone, white on purple: the sign of the private tool cards on Profile. */
export function ToolMark({ className }: { className?: string }) {
  const purple = "#5b21b6";
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <g transform="rotate(-8 12 12)" fill="none" stroke={purple} strokeWidth="1.6" strokeLinecap="round">
        <rect x="5.2" y="1.6" width="13.6" height="20.8" rx="3.6" fill="#fff" stroke="none" />
        <rect x="10" y="3.5" width="4" height="1.3" rx=".65" fill={purple} stroke="none" />
        <circle cx="9.3" cy="10.4" r="1.45" fill={purple} stroke="none" />
        <path d="M13.3 10.6c.7-1 2.1-1 2.8 0" />
        <path d="M8.9 14.4c1.6 2.3 4.7 2.3 6.3 0" />
      </g>
    </svg>
  );
}
