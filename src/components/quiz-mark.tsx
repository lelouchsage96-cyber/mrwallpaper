/** The guessing game's sign: a cheeky masked face, white on the purple button. */
export function QuizMark({ className }: { className?: string }) {
  const purple = "#5b21b6";
  return (
    <svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true" className={className}>
      <circle cx="12" cy="11.9" r="9.95" />
      <path
        fill={purple}
        d="M2.3 9.2c3-1.5 6.4-1.3 9.7-.2 3.3-1.1 6.7-1.3 9.7.2.4 2-.1 4.3-1.7 5.3-2.5 1.5-5.9.8-8-1.5-2.1 2.3-5.5 3-8 1.5-1.6-1-2.1-3.3-1.7-5.3Z"
      />
      <ellipse cx="7.5" cy="11.5" rx="2.25" ry="2.3" />
      <ellipse cx="16.5" cy="11.5" rx="2.25" ry="2.3" />
      <circle cx="8.5" cy="11.5" r="1.15" fill={purple} />
      <circle cx="17.5" cy="11.5" r="1.15" fill={purple} />
      <path d="M9.3 17.7c2 .9 4.4.6 5.9-1.3" fill="none" stroke={purple} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
