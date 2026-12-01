import "server-only";
import { requireMember } from "./supabase";
import type { ReviewState, View } from "./types";

export async function loadReviews(view: View) {
  const { client, member } = await requireMember();
  const { data, error } = await client.rpc("review_state", { p_household: member.household_id, p_view: view });
  if (error || !data) throw new Error("Could not load applications.");
  return { member, state: data as ReviewState };
}
