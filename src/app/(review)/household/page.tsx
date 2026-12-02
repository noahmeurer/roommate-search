import { redirect } from "next/navigation";
import { HouseholdRoster } from "@/components/household-roster";
import { requireMember } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function ViewHousehold() {
  const { client, member } = await requireMember();
  if (member.role === "organizer") redirect("/manage-household");
  const { data: members, error } = await client.rpc("household_members", { p_household: member.household_id });
  return <>
    <h1>View Household</h1>
    <section className="panel roster">
      <h2>Household Members</h2>
      {error && <p role="alert">The member list could not be loaded.</p>}
      <HouseholdRoster members={members ?? []} />
    </section>
  </>;
}
