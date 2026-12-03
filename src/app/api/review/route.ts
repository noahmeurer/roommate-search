import { z } from "zod";
import { membership } from "@/lib/supabase";
import type { ReviewState } from "@/lib/types";

export const dynamic = "force-dynamic";
const views = z.enum(["swipe", "liked", "disliked", "dashboard"]);
const action = z.object({
  applicant: z.string().uuid().nullable(), operation: z.string().uuid(),
  action: z.enum(["like", "superlike", "unsuperlike", "dislike", "skip", "clear", "undo"]),
  surface: z.enum(["swipe", "my_decisions"]), expected: z.number().int().positive().nullable(),
  view: views,
});

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin !== new URL(request.url).origin && origin !== process.env.SITE_URL) {
    return Response.json({ status: "invalid" }, { status: 403 });
  }
  const session = await membership();
  if (!session) return Response.json({ status: "unauthorized" }, { status: 401 });
  const result = action.safeParse(await request.json().catch(() => null));
  if (!result.success) return Response.json({ status: "invalid" }, { status: 400 });
  const { client, member } = session;
  const values = result.data;
  const { data, error, status } = await client.rpc("apply_review", {
    p_household: member.household_id, p_applicant: values.applicant, p_operation: values.operation,
    p_action: values.action, p_surface: values.surface, p_expected_event: values.expected,
  });
  if (error) {
    // A transport failure leaves the outcome unknown, so the client can retry the same operation.
    const definitive = status >= 400 && status < 500 && status !== 408 && status !== 429;
    return Response.json({ status: "failed" }, { status: definitive ? 400 : 503 });
  }
  const { data: state, error: stateError } = await client.rpc("review_state", {
    p_household: member.household_id, p_view: values.view,
  });
  if (stateError) return Response.json({ status: "saved", state: null });
  return Response.json({ status: data.status, state: state as ReviewState });
}
