"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Navigation({ organizer }: { organizer: boolean }) {
  const pathname = usePathname();
  const nav = [
    ["/swipe", "Swipe"], ["/my-decisions", "My Decisions"], ["/dashboard", "Dashboard"],
    ...(organizer ? [["/organizer", "Organizer"]] : []),
  ];
  return <nav aria-label="Main navigation">{nav.map(([path, label]) =>
    <Link key={path} href={path} aria-current={pathname === path ? "page" : undefined}>{label}</Link>)}</nav>;
}
