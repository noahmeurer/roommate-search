import { redirect } from "next/navigation";
import { HouseholdRoster } from "@/components/household-roster";
import { ShareLinkForm } from "@/components/auth-forms";
import { requireMember } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function Organizer() {
  const { client, member } = await requireMember();
  if (member.role !== "organizer") redirect("/swipe");
  const { data: members, error } = await client.rpc("household_members", { p_household: member.household_id });
  return <>
    <h1>Manage Household</h1>
    <section className="panel roster">
      <h2>Household Members</h2>
      {error && <p role="alert">The member list could not be loaded.</p>}
      <HouseholdRoster members={members ?? []} editable />
    </section>
    <div className="panel-grid">
      <section className="panel"><h2>Invite a Roommate</h2><ShareLinkForm type="invite" /></section>
      <section className="panel"><h2>Recover a Password</h2><ShareLinkForm type="recovery" /></section>
    </div>
  </>;
}
