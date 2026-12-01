export function PageLoading({ page }: { page: "dashboard" | "decisions" | "organizer" | "swipe" }) {
  const title = { dashboard: "Dashboard", decisions: "My Decisions", organizer: "Organizer", swipe: "Swipe" }[page];
  return <div role="status" aria-live="polite">
    <span className="screen-reader-only">Loading {title}</span>
    {page === "swipe" ? <section className="swipe-wrap">
      <div className="swipe-head"><h1>Swipe</h1></div>
      <div className="loading-panel loading-swipe" aria-hidden="true" />
    </section> : <>
      {page === "decisions" ? <div className="page-heading">
        <h1>My Decisions</h1>
        <div className="segmented loading-tabs" aria-hidden="true"><span>Liked</span><span>Disliked</span></div>
      </div> : <h1 className="loading-heading">{title}</h1>}
      <div aria-hidden="true">
        {page === "decisions" ? <div className="loading-panel loading-decisions" /> : <>
          <div className="panel-grid">
            <div className="loading-panel loading-detail" />
            <div className="loading-panel loading-detail" />
          </div>
          <div className="loading-panel loading-wide" />
        </>}
      </div>
    </>}
  </div>;
}
