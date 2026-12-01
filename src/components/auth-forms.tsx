"use client";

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
    {state.link && <label>Share This One-Time Link<input value={state.link} readOnly onFocus={(event) => event.target.select()} /></label>}
  </form>;
}
