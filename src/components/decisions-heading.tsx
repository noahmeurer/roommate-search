import Link from "next/link";
import { NavigationStatus } from "./navigation";
import { ViewportPlaceholders } from "./viewport-placeholders";

const filters = [
  { view: "liked", href: "/my-decisions", label: "Liked" },
  { view: "disliked", href: "/my-decisions?show=disliked", label: "Disliked" },
] as const;

export function DecisionsHeading({ view }: { view?: "liked" | "disliked" }) {
  return <div className="page-heading">
    <h1 className="screen-reader-only">My Decisions</h1>
    {view ? <div className="segmented" role="group" aria-label="Decision Type">
      {filters.map((filter) => <Link key={filter.view} href={filter.href}
        aria-label={filter.label} aria-current={view === filter.view ? "page" : undefined}>
        {filter.label}<NavigationStatus label={`${filter.label} applications`} />
      </Link>)}
    </div> : <div className="segmented loading-tabs" aria-hidden="true">
      {filters.map((filter) => <span key={filter.view} data-selected={filter.view === "liked" || undefined}>{filter.label}</span>)}
    </div>}
  </div>;
}

export function DecisionsPlaceholders() {
  return <ViewportPlaceholders kind="cards" />;
}
