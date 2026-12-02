import Link from "next/link";
import { AccountMenu } from "@/components/account-menu";
import type { Membership } from "@/lib/types";

export function Brand() {
  return <span className="brand"><span className="brand-icon" aria-hidden="true"><i /><i /><i /><i /></span> Roommate Review</span>;
}

export function Shell({ member, current, children }: {
  member: Membership;
  current: "swipe" | "my-decisions" | "dashboard" | "organizer";
  children: React.ReactNode;
}) {
  const nav = [
    ["swipe", "Swipe"], ["my-decisions", "My Decisions"], ["dashboard", "Dashboard"],
  ];
  return <div className="app-shell">
    <header className="header">
      <div className="nav-inner">
        <Link href="/swipe" className="brand-link"><Brand /></Link>
        <nav aria-label="Main navigation">{nav.map(([path, label]) =>
          <Link key={path} href={"/" + path} aria-current={current === path ? "page" : undefined}>{label}</Link>)}</nav>
        <AccountMenu member={member} />
      </div>
    </header>
    <main className="page-scroll">
      <div className={`content${current === "swipe" ? " swipe-content" : ""}`}>{children}</div>
    </main>
  </div>;
}
