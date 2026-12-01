import Link from "next/link";
import { signOut } from "@/app/actions";
import type { Membership } from "@/lib/types";
import { Navigation } from "@/components/navigation";

export function Brand() {
  return <span className="brand"><span className="brand-icon" aria-hidden="true"><i /><i /><i /><i /></span> Roommate Review</span>;
}

export function Shell({ member, children }: {
  member: Membership;
  children: React.ReactNode;
}) {
  return <>
    <header className="header">
      <div className="nav-inner">
        <Link href="/swipe" className="brand-link"><Brand /></Link>
        <Navigation organizer={member.role === "organizer"} />
        <form action={signOut} className="signout">
          <span>{member.display_name}</span><button className="text-button" type="submit">Sign Out</button>
        </form>
      </div>
    </header>
    <main className="content">{children}</main>
  </>;
}
