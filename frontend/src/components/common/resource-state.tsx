import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api";

export function ResourceState({
  loading,
  error,
  empty = false,
  emptyMessage = "No sample records are available.",
  retry,
}: {
  loading?: boolean;
  error?: Error;
  empty?: boolean;
  emptyMessage?: string;
  retry?: () => void;
}) {
  if (error) {
    const requestId = error instanceof ApiError ? error.requestId : undefined;
    return (
      <Card className="border-danger/40 bg-[var(--nc-danger-bg)]">
        <p role="alert" className="m-0 text-sm font-medium text-danger">
          {error.message}
        </p>
        {requestId && (
          <p className="mt-1.5 mb-0 font-mono text-xs text-muted">Request ID: {requestId}</p>
        )}
        {retry && (
          <div className="mt-3">
            <Button type="button" variant="secondary" size="sm" onClick={retry}>
              Try again
            </Button>
          </div>
        )}
      </Card>
    );
  }
  if (loading) {
    return (
      <Card role="status" aria-label="Loading data">
        <div className="space-y-3">
          <div className="font-mono text-xs text-muted">Loading data…</div>
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-24 w-full" />
        </div>
      </Card>
    );
  }
  if (empty) {
    return (
      <Card>
        <p className="m-0 text-sm text-muted">{emptyMessage}</p>
      </Card>
    );
  }
  return null;
}
