export function ResourceState({ loading, error, empty = false, emptyMessage = "No sample records are available.", retry }: {
  loading?: boolean; error?: Error; empty?: boolean; emptyMessage?: string; retry?: () => void;
}) {
  if (error) return <div className="section-card"><p role="alert">{error.message}</p>
    {retry && <button type="button" className="secondary" onClick={retry}>Try again</button>}
  </div>;
  if (loading) return <div className="section-card skeleton" role="status">Loading data…</div>;
  if (empty) return <div className="section-card">{emptyMessage}</div>;
  return null;
}
