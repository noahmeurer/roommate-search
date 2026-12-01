import { Shell } from "@/components/shell";
import { ReviewClient } from "@/components/review-client";
import { loadReviews } from "@/lib/reviews";
export const dynamic = "force-dynamic";

export default async function Swipe() {
  const { member, state } = await loadReviews("swipe");
  return <Shell member={member} current="swipe"><ReviewClient initial={state} view="swipe" /></Shell>;
}
