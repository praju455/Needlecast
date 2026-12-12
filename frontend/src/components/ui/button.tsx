import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "./utils";

type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "heroDark" | "heroLight";
type ButtonSize = "sm" | "md" | "lg";

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-ink text-surface border border-ink hover:opacity-90 font-medium",
  secondary:
    "bg-surface text-ink border border-rule-strong hover:bg-elevated hover:border-muted font-medium",
  outline:
    "bg-transparent text-ink border border-rule-strong hover:bg-elevated hover:border-accent font-medium",
  ghost:
    "bg-transparent text-muted border border-transparent hover:text-ink hover:bg-elevated font-medium",
  heroDark:
    "bg-[#05060a] text-[#ffffff] border border-white/20 hover:bg-[#0b0c0e] hover:border-white/40 font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]",
  heroLight:
    "bg-[#ffffff] text-[#05060a] border border-white hover:bg-[#edf1fe] font-medium",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px] font-medium gap-1.5",
  md: "h-10 px-5 text-[14px] font-medium gap-2",
  lg: "h-10 px-5 text-[14px] font-medium gap-2",
};

function CornerTicks() {
  return (
    <>
      <span className="nc-tick nc-tick-tl" aria-hidden="true" />
      <span className="nc-tick nc-tick-tr" aria-hidden="true" />
      <span className="nc-tick nc-tick-bl" aria-hidden="true" />
      <span className="nc-tick nc-tick-br" aria-hidden="true" />
    </>
  );
}

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  ticks?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  ticks = false,
  className,
  children,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "nc-tick-btn inline-flex items-center justify-center rounded-xs whitespace-nowrap transition-colors",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {ticks && <CornerTicks />}
      {children}
    </button>
  );
}

export interface ButtonLinkProps extends ComponentProps<typeof Link> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  ticks?: boolean;
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  ticks = false,
  className,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <Link
      className={cn(
        "nc-tick-btn inline-flex items-center justify-center rounded-xs whitespace-nowrap no-underline transition-colors",
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {ticks && <CornerTicks />}
      {children}
    </Link>
  );
}
