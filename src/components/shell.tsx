import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";
import type { Membership } from "@/lib/types";
import { Navigation } from "@/components/navigation";

export function Brand() {
  return <span className="brand"><span className="brand-icon" aria-hidden="true"><i /><i /><i /><i /></span> Roommate Review</span>;
}

export function Shell({ member, children }: {
  member: Membership;
  children: React.ReactNode;
}) {
  return <div className="app-shell">
    <header className="header">
      <div className="nav-inner">
        <Link href="/swipe" className="brand-link"><Brand /></Link>
        <Navigation />
        <AccountMenu member={member} />
      </div>
    </header>
    <main className="page-scroll">
      <div className="content">{children}</div>
    </main>
  </div>;
}
