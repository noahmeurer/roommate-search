import { ReviewClient } from "@/components/review-client";
import { loadReviews } from "@/lib/reviews";
export const dynamic = "force-dynamic";

export default async function Swipe() {
  const { state } = await loadReviews("swipe");
  return <ReviewClient initial={state} view="swipe" />;
}
