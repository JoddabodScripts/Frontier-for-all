import Link from "next/link";

/**
 * The mark is a horizon: a sun just above a line. No circuits, no sparkles,
 * no robot. It should read at 16 pixels and disappear at 200.
 */
export function HorizonGlyph({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12.5" r="5" stroke="currentColor" strokeWidth="1.25" />
      <path
        d="M1.5 15.5h21"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="wordmark" style={{ color: "var(--ink)" }}>
      <HorizonGlyph className="glyph" />
      <span>Frontier for All</span>
    </Link>
  );
}
