import { Suspense } from "react";
import { DecisionsHeading, DecisionsPlaceholders } from "@/components/decisions-heading";
import { ReviewClient } from "@/components/review-client";
import { loadReviews } from "@/lib/reviews";
export const dynamic = "force-dynamic";

async function DecisionsResults({ view }: { view: "liked" | "disliked" }) {
  const { state } = await loadReviews(view);
  return <ReviewClient initial={state} view={view} />;
}

export default async function MyDecisions({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const view = (await searchParams).show === "disliked" ? "disliked" : "liked";
  return <>
    <DecisionsHeading view={view} />
    <Suspense key={view} fallback={<DecisionsPlaceholders />}>
      <DecisionsResults view={view} />
    </Suspense>
  </>;
}
