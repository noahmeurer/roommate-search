import { ReviewClient } from "@/components/review-client";
import { loadReviews } from "@/lib/reviews";
export const dynamic = "force-dynamic";

export default async function MyDecisions({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const view = (await searchParams).show === "disliked" ? "disliked" : "liked";
  const { state } = await loadReviews(view);
  return <ReviewClient key={view} initial={state} view={view} />;
}
