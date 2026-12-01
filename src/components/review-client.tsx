"use client";

import Link from "next/link";
import { Heart, RotateCcw, SkipForward, X } from "lucide-react";
import { animate, motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApplicationCard } from "./cards";
import type { Card, ReviewAction, ReviewState, View } from "@/lib/types";

export function ReviewClient({ initial, view }: { initial: ReviewState; view: Exclude<View, "dashboard"> }) {
  const [state, setState] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const leaving = useRef(false);
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-7, 7]);
  const tint = useTransform(x, [-120, 0, 120], ["rgba(190, 60, 70, .2)", "rgba(190, 60, 70, 0)", "rgba(50, 150, 95, .2)"]);
  const dragControls = useDragControls();
  const reduceMotion = useReducedMotion();
  useEffect(() => { setState(initial); }, [initial]);
  const current = state.cards[0];
  const swipe = view === "swipe";

  // A new card starts centered. This runs before the browser paints the new card.
  useLayoutEffect(() => { x.stop(); x.set(0); }, [current?.id, x]);

  // Returns true when the queue moved to a different first card.
  async function perform(action: ReviewAction, card?: Card): Promise<boolean> {
    if (inFlight.current) return false;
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
        return false;
      }
      if (!response.ok) throw new Error();
      const result = await response.json() as { status: string; state: ReviewState | null };
      if (result.state) setState(result.state);
      if (result.status === "conflict") {
        setError("This decision changed in another tab. The queue is up to date.");
      } else if (!result.state) {
        window.location.reload();
      }
      return !!result.state && result.state.cards[0]?.id !== card?.id;
    } catch {
      setError("Couldn’t save the decision. Try again or refresh the page.");
      return false;
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  // Slides the card off screen, saves the decision, and returns the card if the save fails.
  async function decide(action: "like" | "dislike", card: Card) {
    if (inFlight.current || leaving.current) return;
    leaving.current = true;
    try {
      if (!reduceMotion) {
        const direction = action === "like" ? 1 : -1;
        await animate(x, direction * (window.innerWidth + 200), { duration: 0.22, ease: "easeIn" });
      }
      const advanced = await perform(action, card);
      if (!advanced) animate(x, 0, { type: "spring", stiffness: 500, damping: 40 });
    } finally {
      leaving.current = false;
    }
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
        <motion.div
          key={current.id}
          className="drag-card"
          style={{ x, rotate }}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.18 }}
          drag="x"
          dragControls={dragControls}
          dragListener={false}
          dragMomentum={false}
          dragElastic={1}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0 || pending ||
              (event.target as HTMLElement).closest("a, button, summary, details[open]")) return;
            dragControls.start(event);
          }}
          onDragEnd={(_, info) => {
            const { x: dx, y: dy } = info.offset;
            if (Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              void decide(dx > 0 ? "like" : "dislike", current);
            } else {
              animate(x, 0, { type: "spring", stiffness: 500, damping: 40, velocity: info.velocity.x });
            }
          }}
        >
          <ApplicationCard card={current} />
          <motion.div className="swipe-tint" aria-hidden style={{ backgroundColor: tint }} />
        </motion.div>
      </div>
      <div className="swipe-actions" aria-label="Review This Applicant">
        <button className="vote-button dislike" disabled={pending} onClick={() => decide("dislike", current)}><X /> Dislike</button>
        <button className="vote-button skip" disabled={pending} onClick={() => perform("skip", current)}><SkipForward /> Skip</button>
        <button className="vote-button like" disabled={pending} onClick={() => decide("like", current)}><Heart /> Like</button>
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
      <div className="card-grid">{state.cards.map((card) => <ApplicationCard key={card.id} card={card} messageDialog>
        <div className="card-actions">
          <button className="outline" disabled={pending} onClick={() => perform(liked ? "dislike" : "like", card)}>{liked ? "Dislike" : "Like"}</button>
          <button className="text-button" disabled={pending} onClick={() => perform("clear", card)}>Return to Queue</button>
        </div>
      </ApplicationCard>)}</div>}
  </>;
}
