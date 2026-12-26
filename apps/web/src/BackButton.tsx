interface BackButtonProps {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

export function BackButton({ label, onClick, disabled }: BackButtonProps) {
  return (
    <button type="button" className="nav-back" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 4 12 11 19M4 12H20" />
      </svg>
    </button>
  );
}
