import { Shell } from "@/components/shell";
import { requireMember } from "@/lib/supabase";

export default async function ReviewLayout({ children }: { children: React.ReactNode }) {
  const { member } = await requireMember();
  return <Shell member={member}>{children}</Shell>;
}
