import { redirect } from "next/navigation";
import { HouseholdRoster } from "@/components/household-roster";
import { ShareLinkForm } from "@/components/auth-forms";
import { Shell } from "@/components/shell";
import { requireMember, service } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function Organizer() {
  const { member } = await requireMember();
  if (member.role !== "organizer") redirect("/swipe");
  const { data: members, error } = await service().from("memberships")
    .select("id,display_name,active,role").eq("household_id", member.household_id).eq("active", true).order("display_name");
  return <Shell member={member} current="organizer">
    <h1>Manage Household</h1>
    <div className="panel-grid">
      <section className="panel"><h2>Invite a Roommate</h2><ShareLinkForm type="invite" /></section>
      <section className="panel"><h2>Recover a Password</h2><ShareLinkForm type="recovery" /></section>
    </div>
    <section className="panel roster">
      <h2>Household Members</h2>
      {error && <p role="alert">The member list could not be loaded.</p>}
      <HouseholdRoster members={members ?? []} />
    </section>
  </Shell>;
}
