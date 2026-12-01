"use client";

import Link from "next/link";
import { Heart, RotateCcw, SkipForward, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApplicationCard } from "./cards";
import type { Card, ReviewAction, ReviewState, View } from "@/lib/types";

export function ReviewClient({ initial, view }: { initial: ReviewState; view: Exclude<View, "dashboard"> }) {
  const [state, setState] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const inFlight = useRef(false);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => { setState(initial); }, [initial]);
  const current = state.cards[0];
  const swipe = view === "swipe";

  async function perform(action: ReviewAction, card?: Card) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    const input = {
      applicant: card?.id ?? null,
      expected: action === "undo" ? state.undo_event_id : card?.last_event_id ?? null,
      operation: crypto.randomUUID(), action, view, surface: swipe ? "swipe" : "my_decisions",
    };
    const send = () => fetch("/api/review", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    });
    try {
      const response = await send().catch(send);
      if (response.status === 401) {
        window.location.assign("/login");
        return;
      }
      if (!response.ok) throw new Error();
      const result = await response.json() as { status: string; state: ReviewState | null };
      if (result.state) setState(result.state);
      if (result.status === "conflict") {
        setError("This decision changed in another tab. The queue is up to date.");
      } else if (!result.state) {
        window.location.reload();
      }
    } catch {
      setError("Couldn’t save the decision. Try again or refresh the page.");
    } finally {
      inFlight.current = false;
      setPending(false);
      setOffset(0);
    }
  }

  function resetDrag() {
    pointer.current = null;
    setOffset(0);
  }

  if (swipe) return <section className="swipe-wrap">
    <div className="swipe-head">
      <button className="undo" aria-label="Undo last swipe" title="Undo last swipe"
        disabled={!state.undo_event_id || pending} onClick={() => perform("undo")}><RotateCcw size={19} /> <span>Undo</span></button>
      <h1>Swipe</h1>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {current ? <>
      <div className={`swipe-stage ${state.cards.length > 1 ? "stacked" : ""}`}>
        <div
          className="drag-card"
          style={{ transform: offset ? `translateX(${offset}px) rotate(${offset / 25}deg)` : undefined }}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0 || pending ||
              (event.target as HTMLElement).closest("a, button, summary, details[open]")) return;
            pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const start = pointer.current;
            if (!start || start.id !== event.pointerId) return;
            const x = event.clientX - start.x;
            const y = event.clientY - start.y;
            if (Math.abs(y) > 18 && Math.abs(y) > Math.abs(x)) resetDrag();
            else setOffset(Math.max(-112, Math.min(112, x)));
          }}
          onPointerUp={(event) => {
            const start = pointer.current;
            resetDrag();
            if (!start || start.id !== event.pointerId) return;
            const x = event.clientX - start.x;
            if (Math.abs(x) >= 70 && Math.abs(x) > Math.abs(event.clientY - start.y) * 1.2) {
              void perform(x > 0 ? "like" : "dislike", current);
            }
          }}
          onPointerCancel={resetDrag}
          onLostPointerCapture={resetDrag}
        >
          <ApplicationCard key={current.id} card={current} />
        </div>
      </div>
      <div className="swipe-actions" aria-label="Review This Applicant">
        <button className="vote-button dislike" disabled={pending} onClick={() => perform("dislike", current)}><X /> Dislike</button>
        <button className="vote-button skip" disabled={pending} onClick={() => perform("skip", current)}><SkipForward /> Skip</button>
        <button className="vote-button like" disabled={pending} onClick={() => perform("like", current)}><Heart /> Like</button>
      </div>
    </> : <div className="empty"><h2>You’re Caught Up</h2><p>New applications will appear here.</p><Link href="/my-decisions">Open My Decisions</Link></div>}
  </section>;

  const liked = view === "liked";
  return <>
    <div className="page-heading"><h1>My Decisions</h1>
      <div className="segmented" role="group" aria-label="Decision Type">
        <Link href="/my-decisions" aria-current={liked ? "page" : undefined}>Liked</Link>
        <Link href="/my-decisions?show=disliked" aria-current={!liked ? "page" : undefined}>Disliked</Link>
      </div>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {state.cards.length === 0 ? <div className="empty"><h2>No {liked ? "Liked" : "Disliked"} Applications</h2><Link href="/swipe">Open Swipe</Link></div> :
      <div className="card-grid">{state.cards.map((card) => <ApplicationCard key={card.id} card={card}>
        <div className="card-actions">
          <button className="outline" disabled={pending} onClick={() => perform(liked ? "dislike" : "like", card)}>{liked ? "Dislike" : "Like"}</button>
          <button className="text-button" disabled={pending} onClick={() => perform("clear", card)}>Return to Queue</button>
        </div>
      </ApplicationCard>)}</div>}
  </>;
}
