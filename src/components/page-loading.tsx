import { SwipeActions } from "./swipe-actions";
import { ViewportPlaceholders } from "./viewport-placeholders";

const titles = { dashboard: "Dashboard", decisions: "My Decisions", household: "Manage Household", swipe: "Swipe" };

export function PageLoading({ page }: { page: keyof typeof titles }) {
  return <div className={page === "swipe" ? "loading-swipe-page" : undefined}>
    <span role="status" className="screen-reader-only">Loading {titles[page]}</span>
    {page === "swipe" ? <section className="swipe-wrap">
      <div className="swipe-head"><h1>Swipe</h1></div>
      <div className="loading-panel loading-card" aria-hidden="true" />
      <SwipeActions disabled />
    </section> : page === "decisions" ? <>
      <div className="page-heading">
        <h1>My Decisions</h1>
        <div className="segmented loading-tabs" aria-hidden="true"><span>Liked</span><span>Disliked</span></div>
      </div>
      <ViewportPlaceholders kind="cards" />
    </> : <>
      <h1 className="loading-heading">{titles[page]}</h1>
      {page === "dashboard" ? <>
        <div className="panel-grid charts" aria-hidden="true">
          <div className="loading-panel loading-volume" />
          <div className="loading-panel loading-coverage" />
        </div>
        <section className="ranking">
          <h2>Candidate Ranking</h2>
          <ViewportPlaceholders kind="ranking" />
        </section>
      </> : <div aria-hidden="true">
        <div className="panel-grid">
          <div className="loading-panel loading-invite" />
          <div className="loading-panel loading-recovery" />
        </div>
        <div className="panel roster loading-panel loading-roster" />
      </div>}
    </>}
  </div>;
}
