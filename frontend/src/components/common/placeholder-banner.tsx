import { AlertIcon } from "@/components/ui/icons";

export function PlaceholderBanner() {
  return (
    <aside aria-label="Data notice" className="notice">
      <AlertIcon className="h-4 w-4 shrink-0" />
      <strong>Placeholder data</strong>
      <span>Scores, metrics, and diagnostics are illustrative.</span>
    </aside>
  );
}
