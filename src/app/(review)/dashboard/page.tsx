import { DashboardContents } from "@/components/dashboard";
import { loadReviews } from "@/lib/reviews";
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const { state } = await loadReviews("dashboard");
  return <><h1 className="screen-reader-only">Dashboard</h1><DashboardContents state={state} /></>;
}
