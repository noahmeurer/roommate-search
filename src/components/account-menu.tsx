"use client";

import Link from "next/link";
import { UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/actions";
import type { Membership } from "@/lib/types";

export function AccountMenu({ member }: { member: Membership }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") { setOpen(false); button.current?.focus(); }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return <div className="account" ref={container}>
    <button ref={button} className="account-button" aria-label="Account" aria-expanded={open} onClick={() => setOpen(!open)}><UserRound size={20} /></button>
    {open && <div className="account-menu">
      <p>Welcome, {member.display_name}</p>
      {member.role === "organizer"
        ? <Link href="/manage-household" onClick={() => setOpen(false)}>Manage Household</Link>
        : <Link href="/household" onClick={() => setOpen(false)}>View Household</Link>}
      <form action={signOut}><button className="text-button" type="submit">Sign Out</button></form>
    </div>}
  </div>;
}
