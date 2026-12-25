interface LogoProps {
  size?: number;
  className?: string;
}

/**
 * Simple original geometric emblem for MathSpace Studio:
 * an exercise-book frame enclosing axes and a smooth parabola curve.
 */
export function Logo({ size = 32, className = '' }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="5"
        fill="var(--color-graph-bg)"
        stroke="var(--color-strong-border)"
        strokeWidth="1.75"
      />
      {/* Subtle coordinate grid hairlines */}
      <line x1="10" y1="2" x2="10" y2="34" stroke="var(--color-grid)" strokeWidth="0.9" />
      <line x1="26" y1="2" x2="26" y2="34" stroke="var(--color-grid)" strokeWidth="0.9" />
      <line x1="2" y1="10" x2="34" y2="10" stroke="var(--color-grid)" strokeWidth="0.9" />
      <line x1="2" y1="26" x2="34" y2="26" stroke="var(--color-grid)" strokeWidth="0.9" />
      {/* Primary axes */}
      <line x1="18" y1="5" x2="18" y2="31" stroke="var(--color-text)" strokeWidth="1.5" />
      <line x1="5" y1="23" x2="31" y2="23" stroke="var(--color-text)" strokeWidth="1.5" />
      {/* Parabola curve */}
      <path
        d="M8.5 10.5C11.5 23 24.5 23 27.5 10.5"
        stroke="var(--color-primary)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Vertex point */}
      <circle cx="18" cy="19.9" r="2.4" fill="var(--color-accent)" />
    </svg>
  );
}
