import type { ComponentProps } from "react";
import { cn } from "./utils";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn("rounded-xs border border-rule-strong bg-elevated px-2.5 py-2 text-[13px] text-ink", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn("rounded-xs border border-rule-strong bg-elevated px-2.5 py-2 text-[13px] text-ink", className)} {...props} />;
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  id,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className="inline-flex items-center gap-2 text-[13px] font-medium text-ink"
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors",
          checked ? "bg-accent border-accent" : "bg-elevated border-rule-strong",
        )}
      >
        <span
          className={cn(
            "inline-block h-3.5 w-3.5 rounded-full transition-transform",
            checked ? "translate-x-4 bg-on-accent" : "translate-x-0.5 bg-muted",
          )}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}
