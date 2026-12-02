"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";

export function NavigationStatus({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  return <>
    <span className="navigation-indicator" data-pending={pending || undefined} aria-hidden="true" />
    <span role="status" className="screen-reader-only">{pending ? `Loading ${label}` : ""}</span>
  </>;
}

export function Navigation() {
  const pathname = usePathname();
  const nav = [
    ["/swipe", "Swipe"], ["/my-decisions", "My Decisions"], ["/dashboard", "Dashboard"],
  ];
  return <nav aria-label="Main navigation">{nav.map(([path, label]) =>
    <Link key={path} href={path} aria-label={label} aria-current={pathname === path ? "page" : undefined}>
      {label}<NavigationStatus label={label} />
    </Link>)}</nav>;
}
