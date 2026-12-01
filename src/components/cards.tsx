import { FileText, Paperclip } from "lucide-react";
import type { Card, Source } from "@/lib/types";

export const sourceLabels = { flatfox: "Flatfox", wgzimmer: "WGZimmer" };
const receivedDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "Europe/Zurich" });

export function SourceMark({ source }: { source: Source }) {
  return <span className={`source-mark source-${source}`} title={sourceLabels[source]} aria-label={sourceLabels[source]} role="img">
    {source === "flatfox" ? <svg viewBox="0 0 40 40" aria-hidden="true">
      <path fill="currentColor" d="M5 8 17 16h6L35 8l-3 17-12 10L8 25ZM11 20l8 10-5-12Zm18 0-3-2-5 12Z"/>
    </svg> : <b aria-hidden="true">wg<span>.</span></b>}
  </span>;
}

function MessageText({ text }: { text: string }) {
  const fragments = text.split(/(https?:\/\/[^\s<>\])]+)/g);
  if (!text.trim()) return null;
  return <p className="message-text">{fragments.map((fragment, index) => {
    if (index % 2 === 0) return fragment;
    return <a key={index} href={fragment} target="_blank" rel="noopener noreferrer">{fragment}</a>;
  })}</p>;
}

export function ApplicationCard({ card, children }: { card: Card; children?: React.ReactNode }) {
  return <article className={`application-card${card.show_female_tag ? " has-female-tag" : ""}`}>
    <SourceMark source={card.source} />
    <div className="card-meta">
      <time className="received" dateTime={card.received_at}>{receivedDate.format(new Date(card.received_at))}</time>
      {card.show_female_tag && <span className="female-tag">Female</span>}
    </div>
    <div className="profile-head">
      <h2>{card.display_name ?? "Name Not Stated"}</h2>
    </div>
    <dl className="profile-facts">
      <div><dt>Age</dt><dd>{card.age ?? "—"}</dd></div>
      <div><dt>Work or Studies</dt><dd>{card.work_or_studies ?? "—"}</dd></div>
    </dl>
    <p className="profile-summary">{card.summary}</p>
    <details className="messages">
      <summary><FileText size={17} /> <span>Original {card.messages.length === 1 ? "Message" : "Messages"}</span>{card.messages.length > 1 && <span className="updated-badge">Updated</span>}</summary>
      {card.messages.map((message) => <section key={message.id} className="message">
        <time dateTime={message.received_at}>{receivedDate.format(new Date(message.received_at))}</time>
        <MessageText text={message.body_text} />
        {message.has_attachment && <p className="attachment"><Paperclip size={15} /> Attachment included</p>}
      </section>)}
    </details>
    {children}
  </article>;
}
