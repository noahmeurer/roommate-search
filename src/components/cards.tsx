"use client";

import { FileText, Paperclip, X } from "lucide-react";
import { useId, useRef } from "react";
import type { Card, Source } from "@/lib/types";

export const sourceLabels = { flatfox: "Flatfox", wgzimmer: "WGZimmer" };
const receivedDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "Europe/Zurich" });

export function SourceMark({ source }: { source: Source }) {
  return <span className={`source-mark source-${source}`} title={sourceLabels[source]} aria-label={sourceLabels[source]} role="img">
    <img src={`/source-icons/${source}.svg`} alt="" />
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

function OriginalMessages({ card, dialog }: { card: Card; dialog: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const label = `Original ${card.messages.length === 1 ? "Message" : "Messages"}`;
  const contents = card.messages.map((message) => <section key={message.id} className="message">
    <time dateTime={message.received_at}>{receivedDate.format(new Date(message.received_at))}</time>
    <MessageText text={message.body_text} />
    {message.has_attachment && <p className="attachment"><Paperclip size={15} /> Attachment included</p>}
  </section>);
  const updated = card.messages.length > 1 && <span className="updated-badge">Updated</span>;

  if (!dialog) return <details className="messages">
    <summary><FileText size={17} /> <span>{label}</span>{updated}</summary>
    {contents}
  </details>;

  return <>
    <button ref={buttonRef} className="messages messages-button" onClick={() => dialogRef.current?.showModal()}>
      <FileText size={17} /> <span>{label}</span>{updated}
    </button>
    <dialog ref={dialogRef} className="message-dialog" aria-labelledby={titleId}
      onClose={() => buttonRef.current?.focus()}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
          event.currentTarget.close();
        }
      }}>
      <div className="message-dialog-heading">
        <h2 id={titleId}>{label} · {card.display_name ?? "Name Not Stated"}</h2>
        <button className="message-dialog-close" aria-label="Close original messages" autoFocus onClick={() => dialogRef.current?.close()}><X size={20} /></button>
      </div>
      <div className="message-dialog-content">{contents}</div>
    </dialog>
  </>;
}

export function ApplicationCard({ card, children, messageDialog = false }: { card: Card; children?: React.ReactNode; messageDialog?: boolean }) {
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
    <OriginalMessages card={card} dialog={messageDialog} />
    {children}
  </article>;
}
