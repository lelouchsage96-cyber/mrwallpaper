/** The guessing game's sign: a phone with a question on its screen. */
export function QuizMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="5.5" y="2.2" width="13" height="19.6" rx="3.4" />
      <path d="M9.8 9.4a2.25 2.25 0 1 1 3.4 1.95c-.8.47-1.2.95-1.2 1.85" />
      <circle cx="12" cy="16.4" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}
