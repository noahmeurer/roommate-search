export function PageLoading({ title }: { title: string }) {
  return <div role="status" aria-live="polite">
    <h1>{title}</h1>
    <p className="loading-message">Loading…</p>
  </div>;
}
