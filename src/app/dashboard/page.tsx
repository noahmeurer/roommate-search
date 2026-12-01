import { DashboardContents } from "@/components/dashboard";
import { Shell } from "@/components/shell";
import { loadReviews } from "@/lib/reviews";
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const { member, state } = await loadReviews("dashboard");
  return <Shell member={member} current="dashboard"><h1>Dashboard</h1><DashboardContents state={state} /></Shell>;
}
