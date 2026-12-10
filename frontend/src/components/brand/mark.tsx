import type { SVGProps } from "react";

/**
 * Original Needlecast mark: concentric reticle ring with an uncertainty-band arc
 * and angled screening needle vector.
 */
export function NeedlecastMark({ className = "h-6 w-6", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <circle cx="16" cy="16" r="12.5" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.5" />
      <path
        d="M7.2 11.2A10 10 0 0 1 24.8 11.2"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M8.5 22.8L22.6 9.4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="2.2" fill="currentColor" />
      <circle cx="23.2" cy="8.8" r="1.7" fill="currentColor" />
    </svg>
  );
}
