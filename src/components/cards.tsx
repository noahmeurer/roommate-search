"use client";

import { Paperclip, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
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

function OriginalMessages({ card, dialogRef, triggerRef, openedByPointer }: { card: Card; dialogRef: React.RefObject<HTMLDialogElement | null>; triggerRef: React.RefObject<HTMLButtonElement | null>; openedByPointer: React.RefObject<boolean> }) {
  const titleId = useId();
  return <dialog ref={dialogRef} className="message-dialog" aria-labelledby={titleId} tabIndex={-1} autoFocus
    onClose={() => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      if (openedByPointer.current) trigger.setAttribute("data-pointer-return", "");
      else trigger.removeAttribute("data-pointer-return");
      trigger.focus({ preventScroll: true });
    }}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        event.currentTarget.close();
      }
    }}>
    <div className="message-dialog-heading">
      <h2 id={titleId}>{card.display_name ?? "Name Not Stated"}</h2>
      <button className="message-dialog-close" aria-label="Close original messages" onClick={() => dialogRef.current?.close()}><X size={20} /></button>
    </div>
    <div className="message-dialog-content">{card.messages.map((message) => <section key={message.id} className="message">
      <time dateTime={message.received_at}>{receivedDate.format(new Date(message.received_at))}</time>
      <MessageText text={message.body_text} />
      {message.has_attachment && <p className="attachment"><Paperclip size={15} /> Attachment included</p>}
    </section>)}</div>
  </dialog>;
}

export function CardHoverScope({ as: Tag, className, children }: { as: "div" | "section"; className: string; children: React.ReactNode }) {
  const scope = useRef<HTMLElement>(null);

  useEffect(() => {
    const container = scope.current;
    if (!container) return;
    const canHover = window.matchMedia("(hover: hover)");
    let point: { x: number; y: number } | undefined;
    let hovered: Element | null = null;

    const update = () => {
      const card = point && canHover.matches && !document.querySelector(".message-dialog[open]")
        ? document.elementFromPoint(point.x, point.y)?.closest(".application-card")
        : null;
      const next = card && container.contains(card) ? card : null;
      if (next === hovered) return;
      hovered?.removeAttribute("data-hovered");
      next?.setAttribute("data-hovered", "");
      hovered = next;
    };

    function move(event: PointerEvent) {
      point = event.pointerType === "mouse" || event.pointerType === "pen"
        ? { x: event.clientX, y: event.clientY }
        : undefined;
      update();
    }

    function clear() {
      point = undefined;
      update();
    }

    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    window.addEventListener("pointermove", move, options);
    window.addEventListener("pointerdown", move, options);
    window.addEventListener("scroll", update, options);
    window.addEventListener("close", update, options);
    window.addEventListener("blur", clear, { signal: listeners.signal });
    document.documentElement.addEventListener("pointerleave", clear, { signal: listeners.signal });
    return () => {
      listeners.abort();
      clear();
    };
  }, []);

  return <Tag ref={(node) => { scope.current = node; }} className={className}>{children}</Tag>;
}

export function ApplicationCard({ card, children }: { card: Card; children?: React.ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pointer = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const openedByPointer = useRef(false);
  return <article className={`application-card${card.show_female_tag ? " has-female-tag" : ""}`}
    onPointerDownCapture={(event) => {
      pointer.current = { x: event.clientX, y: event.clientY, moved: false };
    }}
    onPointerMoveCapture={(event) => {
      if (pointer.current && Math.hypot(event.clientX - pointer.current.x, event.clientY - pointer.current.y) > 8) pointer.current.moved = true;
    }}
    onClick={(event) => {
      const target = event.target as HTMLElement;
      if (target.closest("dialog") || (target.closest("a, button") && target !== triggerRef.current)) return;
      if (event.detail !== 0 && pointer.current?.moved) return;
      openedByPointer.current = event.detail !== 0;
      const dialog = dialogRef.current;
      if (!dialog || dialog.open) return;
      dialog.showModal();
    }}>
    <button ref={triggerRef} className="card-open"
      onBlur={(event) => event.currentTarget.removeAttribute("data-pointer-return")}
      onKeyDown={(event) => event.currentTarget.removeAttribute("data-pointer-return")} aria-label={`Open original messages for ${card.display_name ?? "Name Not Stated"}`} />
    <SourceMark source={card.source} />
    <div className="card-meta">
      <time className="received" dateTime={card.received_at}>{receivedDate.format(new Date(card.received_at))}</time>
      {(card.show_female_tag || card.messages.length > 1) && <div className="card-tags">
        {card.show_female_tag && <span className="female-tag">Female</span>}
        {card.messages.length > 1 && <span className="updated-badge">Updated</span>}
      </div>}
    </div>
    <div className="profile-head">
      <h2>{card.display_name ?? "Name Not Stated"}</h2>
    </div>
    <dl className="profile-facts">
      <div><dt>Age</dt><dd>{card.age ?? "—"}</dd></div>
      <div><dt>Work or Studies</dt><dd>{card.work_or_studies ?? "—"}</dd></div>
    </dl>
    <p className="profile-summary" tabIndex={0} aria-label="Applicant summary">{card.summary}</p>
    <OriginalMessages card={card} dialogRef={dialogRef} triggerRef={triggerRef} openedByPointer={openedByPointer} />
    {children}
  </article>;
}
