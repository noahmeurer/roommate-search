import { ChevronDown, Heart, Star, X } from "lucide-react";
import { ScrollToEnd } from "./scroll-to-end";
import { ApplicationCard, CardHoverScope, SourceMark } from "./cards";
import type { ReviewState } from "@/lib/types";
import { formatApplicationTime } from "@/lib/application-time";

const dayLabel = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });

export function DashboardContents({ state }: { state: ReviewState }) {
  const latestApplication = state.cards.reduce<string | null>((latest, card) =>
    !latest || Date.parse(card.received_at) > Date.parse(latest) ? card.received_at : latest, null);
  const volume = state.volume ?? [];
  const dates = [...new Set(volume.map((point) => point.day))];
  const byDay = new Map(volume.map((point) => [`${point.day}/${point.source}`, point.count]));
  const volumeMax = Math.max(1, ...volume.map((point) => point.count));
  const stats = state.coverage ?? { others_reviewed: 0, you_reviewed: 0, total: 0 };
  const categories = [
    ["Reviewed", stats.others_reviewed, stats.you_reviewed],
    ["Unreviewed", stats.total - stats.others_reviewed, stats.total - stats.you_reviewed],
  ] as const;
  return <>
    <div className="panel-grid charts">
      <section className="panel" aria-label="Application Volume">
        <div className="panel-heading"><h2>Application Volume</h2>
          {latestApplication && <span className="received">Last Updated: <time dateTime={latestApplication}>{formatApplicationTime(latestApplication)}</time></span>}
        </div>
        <div className="legend"><span><i className="wg-bar" /> WGZimmer</span><span><i className="flat-bar" /> Flatfox</span></div>
        {dates.length ? <ScrollToEnd className="chart-scroll" watch={dates.length}><div className="volume-chart">
          {dates.map((day) => {
            const wg = byDay.get(day + "/wgzimmer") ?? 0;
            const flat = byDay.get(day + "/flatfox") ?? 0;
            const label = dayLabel.format(new Date(day));
            return <div key={day} className="volume-day" aria-label={`${label}: WGZimmer ${wg}, Flatfox ${flat}`}>
              <div className="volume-bars">
                {[["wg-bar", wg], ["flat-bar", flat]].map(([style, value]) =>
                  <span key={style} className={String(style)} style={{ height: `${Number(value) / volumeMax * 100}%` }}>
                    {Number(value) > 0 && <b>{value}</b>}
                  </span>)}
              </div><small>{label}</small>
            </div>;
          })}
        </div></ScrollToEnd> : <p className="muted">Applications will appear here once they’re imported.</p>}
      </section>
      <section className="panel" aria-label="Review Coverage">
        <h2>Review Coverage</h2>
        <div className="legend"><span><i className="you-bar" /> You</span><span><i className="others-bar" /> Others</span></div>
        <div className="coverage">{categories.map(([label, others, you]) => <div className="coverage-row" key={label}>
          <h3>{label}</h3>
          <div className="tracks">{[["You", "you-bar", you], ["Others", "others-bar", others]].map(([who, style, value]) =>
            <div className="track-line" key={who} aria-label={`${label} by ${who}: ${value}`}>
              <div className="track"><span className={String(style)} style={{ width: `${Number(value) / Math.max(1, stats.total) * 100}%` }} /></div>
              <b>{value}</b>
            </div>)}</div>
        </div>)}</div>
      </section>
    </div>
    <CardHoverScope as="section" className="ranking"><h2>Candidate Ranking</h2>
      {state.cards.length === 0 ? <p className="muted">No applications yet.</p> : state.cards.map((card) =>
        <details className="candidate" key={card.id}>
          <summary>
            <SourceMark source={card.source} />
            <b>{card.display_name ?? "Name Not Stated"}</b>
            {!!card.superlikes && <span className="star-badge" role="img" aria-label={`${card.superlikes} ${card.superlikes === 1 ? "Superlike" : "Superlikes"}`}>
              <Star size={15} fill="currentColor" aria-hidden="true" />
              {card.superlikes > 1 && <sup>{card.superlikes}</sup>}
            </span>}
            {card.show_female_tag && <span className="female-indicator" aria-label="Female">F</span>}
            <span className="ranking-votes">
              <span aria-label={`${card.likes} likes`}><Heart size={17} /> {card.likes}</span>
              <span aria-label={`${card.dislikes} dislikes`}><X size={17} /> {card.dislikes}</span>
            </span>
            <ChevronDown size={18} />
          </summary>
          <div className="rank-card">
            {card.named_votes && <section className="named-votes"><h3>Roommate Decisions</h3>
              <ul>{card.named_votes.map((vote, i) => <li key={i}>{vote.name} <span>{vote.superliked
                ? <><Star className="named-star" size={14} fill="currentColor" aria-hidden="true" /> Superliked</>
                : vote.state === "liked" ? "Liked" : "Disliked"}</span></li>)}</ul>
            </section>}
            <ApplicationCard card={card} />
          </div>
        </details>
      )}
    </CardHoverScope>
  </>;
}
