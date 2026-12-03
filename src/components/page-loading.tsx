import { DecisionsHeading, DecisionsPlaceholders } from "./decisions-heading";
import { SwipeActions } from "./swipe-actions";
import { ViewportPlaceholders } from "./viewport-placeholders";

const titles = { dashboard: "Dashboard", decisions: "My Decisions", household: "Manage Household", householdView: "View Household", swipe: "Swipe" };

export function PageLoading({ page }: { page: keyof typeof titles }) {
  return <div className={page === "swipe" ? "loading-swipe-page" : page === "household" || page === "householdView" ? undefined : "loading-page"}>
    <span role="status" className="screen-reader-only">Loading {titles[page]}</span>
    {page === "swipe" ? <section className="swipe-wrap">
      <div className="swipe-stage"><div className="loading-panel loading-card" aria-hidden="true" /></div>
      <SwipeActions disabled remaining={null} />
    </section> : page === "decisions" ? <>
      <DecisionsHeading />
      <DecisionsPlaceholders />
    </> : <>
      <h1 className={page === "dashboard" ? "screen-reader-only" : "loading-heading"}>{titles[page]}</h1>
      {page === "dashboard" ? <>
        <div className="panel-grid charts" aria-hidden="true">
          <div className="loading-panel loading-volume" />
          <div className="loading-panel loading-coverage" />
        </div>
        <section className="ranking">
          <h2>Candidate Ranking</h2>
          <ViewportPlaceholders kind="ranking" />
        </section>
      </> : page === "householdView" ? <div aria-hidden="true">
        <div className="panel roster loading-panel loading-roster" />
      </div> : <div aria-hidden="true">
        <div className="panel roster loading-panel loading-roster" />
        <div className="panel-grid">
          <div className="loading-panel loading-invite" />
          <div className="loading-panel loading-recovery" />
        </div>
      </div>}
    </>}
  </div>;
}
