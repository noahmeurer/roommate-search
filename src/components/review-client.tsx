"use client";

import Link from "next/link";
import { Heart, RotateCcw, SkipForward, X } from "lucide-react";
import { animate, motion, useDragControls, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
  const [retry, setRetry] = useState<ReviewInput | null>(null);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-7, 7]);
  const tint = useTransform(x, [-120, 0, 120], ["rgba(190, 60, 70, .2)", "rgba(190, 60, 70, 0)", "rgba(50, 150, 95, .2)"]);
  const dragControls = useDragControls();
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (!inFlight.current) setState(initial);
  }, [initial]);
  const swipe = view === "swipe";
  const cards = phase === "advanced" ? state.cards.slice(1) : state.cards;
  const current = cards[0];
  const locked = pending || retry !== null;

  useLayoutEffect(() => { x.jump(0); }, [current?.id, x]);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function moveDeck(action: ReviewAction) {
    if (action === "undo" || (action === "skip" && state.cards.length === 1)) return;
    dragControls.cancel();
    if (action !== "skip" && !reduceMotion) {
      setPhase("leaving");
      const direction = action === "like" ? 1 : -1;
      await animate(x, direction * (window.innerWidth + 200), { duration: 0.22, ease: "easeIn" });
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
      setPhase(null);
      setRetry(null);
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

  if (swipe) return <section className="swipe-wrap">
    <div className="swipe-head">
      <button className="undo" aria-label="Undo last swipe" title="Undo last swipe"
        disabled={!state.undo_event_id || locked} onClick={() => perform("undo")}><RotateCcw size={19} /> <span>Undo</span></button>
      <h1>Swipe</h1>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {retry && <button className="outline" disabled={pending} onClick={() => perform(retry.action, undefined, retry)}>Retry Save</button>}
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
            style={covered ? undefined : { x, rotate }}
            drag={covered || locked ? false : "x"}
            dragControls={covered ? undefined : dragControls}
            dragListener={false}
            dragMomentum={false}
            dragElastic={1}
            onPointerDown={(event) => {
              if (covered || !event.isPrimary || event.button !== 0 || inFlight.current || locked ||
                ((event.target as HTMLElement).closest("a, button, summary, details[open], .profile-summary") && !(event.target as HTMLElement).closest(".card-open"))) return;
              dragControls.start(event);
            }}
            onDragEnd={(_, info) => {
              if (covered || inFlight.current || locked) return;
              const { x: dx, y: dy } = info.offset;
              if (Math.abs(dx) >= 70 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                void perform(dx > 0 ? "like" : "dislike", card);
              } else {
                animate(x, 0, { type: "spring", stiffness: 500, damping: 40, velocity: info.velocity.x });
              }
            }}
          >
            <ApplicationCard card={card} />
            {!covered && <motion.div className="swipe-tint" aria-hidden style={{ backgroundColor: tint }} />}
          </motion.div>;
        })}
      </div>
      <div className="swipe-actions" aria-label="Review This Applicant">
        <button className="vote-button dislike" disabled={locked} onClick={() => perform("dislike", current)}><X /> Dislike</button>
        <button className="vote-button skip" disabled={locked} onClick={() => perform("skip", current)}><SkipForward /> Skip</button>
        <button className="vote-button like" disabled={locked} onClick={() => perform("like", current)}><Heart /> Like</button>
      </div>
    </> : !locked &&
      <div className="empty"><h2>You’re Caught Up</h2><p>New applications will appear here.</p><Link href="/my-decisions">Open My Decisions</Link></div>}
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
      <CardHoverScope as="div" className="card-grid">{state.cards.map((card) => <ApplicationCard key={card.id} card={card}>
        <div className="card-actions">
          <button className="outline" disabled={pending} onClick={() => perform(liked ? "dislike" : "like", card)}>{liked ? "Dislike" : "Like"}</button>
          <button className="text-button" disabled={pending} onClick={() => perform("clear", card)}>Return to Queue</button>
        </div>
      </ApplicationCard>)}</CardHoverScope>}
  </>;
}
