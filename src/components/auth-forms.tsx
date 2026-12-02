"use client";

import { Check, Copy } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { setPassword, shareLink, signIn } from "@/app/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, {});
  return <form action={action} className="stack-form">
    <label>Email<input name="email" type="email" required autoComplete="email" /></label>
    <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
    {state.error && <p role="alert" className="form-error">{state.error}</p>}
    <button className="solid" disabled={pending}>{pending ? "Signing in…" : "Sign In"}</button>
  </form>;
}

export function SetupForm() {
  const [params, setParams] = useState<{ token: string; type: string }>();
  const [state, action, pending] = useActionState(setPassword, {});
  const readFragment = useRef(false);
  useEffect(() => {
    if (readFragment.current) return;
    readFragment.current = true;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    setParams({ token: fragment.get("token") ?? "", type: fragment.get("type") ?? "" });
    if (fragment.has("token")) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  if (!params) return <p>Checking the link…</p>;
  if (!params.token || !["invite", "recovery"].includes(params.type)) {
    return <p role="alert">Open the invitation or recovery link from your organizer.</p>;
  }
  return <form action={action} className="stack-form">
    <input type="hidden" name="token" value={params.token} />
    <input type="hidden" name="type" value={params.type} />
    <label>New Password<input name="password" type="password" minLength={10} maxLength={72} autoComplete="new-password" required /></label>
    <label>Confirm Password<input name="confirmation" type="password" minLength={10} maxLength={72} autoComplete="new-password" required /></label>
    {state.error && <p role="alert" className="form-error">{state.error}</p>}
    <button className="solid" disabled={pending}>{pending ? "Saving…" : "Set Password"}</button>
  </form>;
}

export function ShareLinkForm({ type }: { type: "invite" | "recovery" }) {
  const [state, action, pending] = useActionState(shareLink, {});
  return <form action={action} className="stack-form">
    <input type="hidden" name="type" value={type} />
    {type === "invite" && <label>Display Name<input name="name" maxLength={120} required /></label>}
    <label>Email<input name="email" type="email" required /></label>
    {state.error && <p role="alert" className="form-error">{state.error}</p>}
    <button className="solid" disabled={pending}>{pending ? "Generating…" : type === "invite" ? "Generate Invitation" : "Generate Recovery Link"}</button>
    {state.link && <CopyLinkButton key={state.link} link={state.link} />}
  </form>;
}

function CopyLinkButton({ link }: { link: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(link);
      setStatus("copied");
      timer.current = setTimeout(() => setStatus("idle"), 2000);
    } catch {
      setStatus("failed");
    }
  }
  return <div className="copy-link">
    <button type="button" className="solid copy-button" onClick={copy}>
      {status === "copied" ? <Check aria-hidden size={18} /> : <Copy aria-hidden size={18} />}
      {status === "copied" ? "Link Copied" : "Copy Link"}
    </button>
    <p role="status" className="muted">{status === "copied" ? "The one-time link is on your clipboard." : ""}</p>
    {status === "failed" && <label>Copy This One-Time Link<input value={link} readOnly autoFocus onFocus={(event) => event.target.select()} /></label>}
  </div>;
}
