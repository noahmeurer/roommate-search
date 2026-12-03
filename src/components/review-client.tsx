"use client";

import Link from "next/link";
import { RotateCcw, SkipForward, Star } from "lucide-react";
import { animate, motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SwipeActions } from "./swipe-actions";
import { ApplicationCard, CardHoverScope } from "./cards";
import type { Card, ReviewAction, ReviewState, View } from "@/lib/types";

type ReviewInput = {
  applicant: string | null;
  expected: number | null;
  operation: string;
  action: ReviewAction;
  view: Exclude<View, "dashboard">;
  surface: "swipe" | "my_decisions";
};

const coveredScale = 0.95;
// Keeps the covered card's top edge in place; 414 matches --application-card-height.
const coveredLift = -(1 - coveredScale) * 414 / 2;

async function sendReview(input: ReviewInput) {
  const response = await fetch("/api/review", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 401) return { status: "unauthorized" as const };
  if ([400, 403, 422].includes(response.status)) return { status: "rejected" as const };
  if (!response.ok) throw new Error("Review result unavailable");
  const result = await response.json() as { status: "saved" | "conflict"; state: ReviewState | null };
  if ((result.status !== "saved" && result.status !== "conflict") ||
    (result.state !== null && !Array.isArray(result.state?.cards))) {
    throw new Error("Review result unavailable");
  }
  return result;
}

export function ReviewClient({ initial, view }: { initial: ReviewState; view: Exclude<View, "dashboard"> }) {
  const [state, setState] = useState(initial);
  const [pending, setPending] = useState(false);
  const [phase, setPhase] = useState<"leaving" | "advanced" | null>(null);
  const [entering, setEntering] = useState<Card | null>(null);
  const lastSwipe = useRef<{ card: Card; direction: 1 | -1 | 0 | "up" } | null>(null);
  const entry = useRef<{ direction: 1 | -1 | 0 | "up"; done: () => void } | null>(null);
  const [retry, setRetry] = useState<ReviewInput | null>(null);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const opacity = useMotionValue(1);
  const rotate = useTransform(x, [-200, 200], [-7, 7]);
  const tint = useTransform(x, [-120, 0, 120], ["rgba(190, 60, 70, .2)", "rgba(190, 60, 70, 0)", "rgba(50, 150, 95, .2)"]);
  const dragControls = useDragControls();
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (inFlight.current) return;
    lastSwipe.current = null;
    setState(initial);
  }, [initial]);
  const swipe = view === "swipe";
  const cards = (entering ? [entering, ...state.cards.filter((card) => card.id !== entering.id)] :
    phase === "advanced" ? state.cards.slice(1) : state.cards).slice(0, 2);
  const current = cards[0];
  const locked = pending || retry !== null;

  useLayoutEffect(() => {
    const pendingEntry = entry.current;
    entry.current = null;
    y.jump(0);
    if (!pendingEntry) {
      x.jump(0);
      return;
    }
    const { direction, done } = pendingEntry;
    if (direction === 0) {
      x.jump(0);
      opacity.jump(0);
      void animate(opacity, 1, { duration: 0.18, ease: "easeOut" }).then(done);
    } else if (direction === "up") {
      y.jump(-window.innerHeight);
      void animate(y, 0, { duration: 0.3, ease: "easeOut" }).then(done);
    } else {
      x.jump(direction * (window.innerWidth + 200));
      void animate(x, 0, { duration: 0.3, ease: "easeOut" }).then(done);
    }
  }, [current?.id, x, y, opacity]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function bringBack() {
    const swiped = lastSwipe.current;
    lastSwipe.current = null;
    if (!swiped || reduceMotion || state.cards[0]?.id === swiped.card.id) return;
    dragControls.cancel();
    await new Promise<void>((done) => {
      entry.current = { direction: swiped.direction, done };
      setEntering(swiped.card);
    });
  }

  async function moveDeck(action: ReviewAction) {
    if (action === "undo") return bringBack();
    if (action === "skip" && state.cards.length === 1) return;
    dragControls.cancel();
    if (action !== "skip" && !reduceMotion) {
      setPhase("leaving");
      if (action === "superlike") x.jump(0);
      await animate(action === "superlike" ? y : x, action === "superlike" ? -window.innerHeight :
        (action === "like" ? 1 : -1) * (window.innerWidth + 200), { duration: 0.22, ease: "easeIn" });
    }
    setPhase("advanced");
  }

  async function save(input: ReviewInput, previouslyUncertain: boolean) {
    let uncertain = previouslyUncertain;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await sendReview(input);
        if (result.status !== "rejected" || !uncertain) return result;
        break;
      } catch {
        uncertain = true;
      }
    }
    return { status: "uncertain" as const };
  }

  async function perform(action: ReviewAction, card?: Card, retryInput?: ReviewInput) {
    if (inFlight.current || (retry && !retryInput)) return;
    inFlight.current = true;
    const location = window.location.href;
    setPending(true);
    setError("");
    const input = retryInput ?? {
      applicant: card?.id ?? null,
      expected: action === "undo" ? state.undo_event_id : card?.last_event_id ?? null,
      operation: crypto.randomUUID(), action, view, surface: swipe ? "swipe" : "my_decisions",
    };
    const saving = save(input, !!retryInput);
    // Even a fast reply waits for the outgoing card to finish its exit.
    const movement = swipe && !retryInput ? moveDeck(action) : undefined;
    const [result] = await Promise.all([saving, movement]);

    const stillOnPage = mounted.current && window.location.href === location;
    if (stillOnPage && result.status === "unauthorized") {
      window.location.assign("/login");
      return;
    }
    if (stillOnPage && (result.status === "saved" || result.status === "conflict") && !result.state) {
      window.location.reload();
      return;
    }
    if (result.status === "uncertain" && swipe) {
      setRetry(input);
      setError("Couldn’t confirm the decision. Retry the save or refresh before voting again.");
    } else {
      x.jump(0);
      y.jump(0);
      setPhase(null);
      setEntering(null);
      setRetry(null);
      lastSwipe.current = result.status === "saved" && swipe && card && (action === "like" || action === "dislike" || action === "skip" || action === "superlike")
        ? { card, direction: action === "superlike" ? "up" : action === "like" ? 1 : action === "dislike" ? -1 : 0 } : null;
      if (result.status === "saved" || result.status === "conflict") {
        if (result.state) setState(result.state);
        if (result.status === "conflict") setError("This decision changed in another tab. The queue is up to date.");
      } else {
        setError("Couldn’t save the decision. Try again or refresh the page.");
      }
    }
    inFlight.current = false;
    setPending(false);
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!swipe || !current || locked || event.defaultPrevented || event.repeat ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (event.key !== "ArrowLeft" && event.key !== "ArrowRight") ||
        document.querySelector("dialog[open]") ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest("input, textarea, select, [role='textbox']")))) return;
      event.preventDefault();
      void perform(event.key === "ArrowLeft" ? "dislike" : "like", current);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const undo = <button className="undo" aria-label="Undo last swipe" title="Undo last swipe"
    disabled={!state.undo_event_id || locked} onClick={() => perform("undo")}><RotateCcw size={18} /></button>;

  if (swipe) return <section className="swipe-wrap">
    <h1 className="screen-reader-only">Swipe</h1>
    {error && <p role="alert" className="form-error">{error}</p>}
    {retry && <button className="outline" disabled={pending} onClick={() => perform(retry.action, state.cards.find((card) => card.id === retry.applicant), retry)}>Retry Save</button>}
    {current ? <>
      <div className="swipe-stage">
        {cards.map((card, index) => {
          const covered = index !== 0;
          const leaving = !covered && phase === "leaving";
          return <motion.div
            key={card.id}
            className={covered ? "covered-card" : "drag-card"}
            inert={covered || leaving}
            aria-hidden={covered || leaving ? true : undefined}
            style={covered ? undefined : { x, translateY: y, rotate, opacity }}
            initial={false}
            animate={covered ? { scale: coveredScale, y: coveredLift } : { scale: 1, y: 0 }}
            transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
            drag={covered || locked ? false : "x"}
            dragControls={covered ? undefined : dragControls}
            dragListener={false}
            dragMomentum={false}
            dragElastic={1}
            onPointerDown={(event) => {
              const target = event.target as HTMLElement;
              if (covered || !event.isPrimary || event.button !== 0 || inFlight.current || locked ||
                target.closest("dialog") || document.querySelector("dialog[open]") ||
                (target.closest("a, button, summary, details[open], .profile-summary") && !target.closest(".card-open"))) return;
              dragControls.start(event);
            }}
            onDragEnd={(_, info) => {
              if (covered || inFlight.current || locked) return;
              const { x: dx, y: dy } = info.offset;
              if (!document.querySelector("dialog[open]") && Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                void perform(dx > 0 ? "like" : "dislike", card);
              } else {
                animate(x, 0, { type: "spring", stiffness: 500, damping: 40, velocity: info.velocity.x });
              }
            }}
          >
            <ApplicationCard card={card} />
            {!covered && <motion.div className="swipe-tint" aria-hidden style={{ backgroundColor: tint }} />}
            {undo}
            <button className="undo skip-card" aria-label="Skip" title="Skip" disabled={locked}
              onClick={() => perform("skip", card)}><SkipForward size={18} /></button>
          </motion.div>;
        })}
      </div>
      <SwipeActions disabled={locked} remaining={state.superlikes_remaining} onDecision={(action) => void perform(action, current)} />
    </> : !locked &&
      <div className="empty">{undo}<h2>You’re Caught Up</h2><p>New applications will appear here.</p><Link href="/my-decisions">Open My Decisions</Link></div>}
  </section>;

  const liked = view === "liked";
  return <>
    {error && <p role="alert" className="form-error">{error}</p>}
    {state.cards.length === 0 ? <div className="empty"><h2>No {liked ? "Liked" : "Disliked"} Applications</h2><Link href="/swipe">Open Swipe</Link></div> :
      <CardHoverScope as="div" className="card-grid">{state.cards.map((card) => <ApplicationCard key={card.id} card={card}>
        <div className="card-actions">
          {liked && <button className="outline decision-star" aria-label={card.superliked ? "Remove Superlike" : "Add Superlike"}
            title={card.superliked ? "Remove Superlike" : "Add Superlike"} aria-pressed={card.superliked}
            disabled={pending || (!card.superliked && !state.superlikes_remaining)}
            onClick={() => perform(card.superliked ? "unsuperlike" : "superlike", card)}><Star size={18} fill={card.superliked ? "currentColor" : "none"} /></button>}
          <button className="outline" disabled={pending} onClick={() => perform(liked ? "dislike" : "like", card)}>{liked ? "Dislike" : "Like"}</button>
          <button className="text-button" disabled={pending} onClick={() => perform("clear", card)}>Return to Queue</button>
        </div>
      </ApplicationCard>)}</CardHoverScope>}
  </>;
}
