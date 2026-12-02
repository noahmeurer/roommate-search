"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { authClient, requireMember, service, setting } from "@/lib/supabase";

type Result = { error?: string; link?: string };

export async function signIn(_: Result, form: FormData): Promise<Result> {
  const values = z.object({ email: z.string().email(), password: z.string().min(1) }).safeParse({
    email: String(form.get("email") ?? "").trim(), password: form.get("password"),
  });
  if (!values.success) return { error: "Enter your email and password." };
  const db = await authClient();
  const { error } = await db.auth.signInWithPassword(values.data);
  if (error) return { error: "That email and password didn’t sign you in." };
  const { data } = await db.rpc("my_membership");
  if (!data) {
    await db.auth.signOut();
    return { error: "Your account doesn’t have access to this household." };
  }
  redirect("/swipe");
}

export async function signOut() {
  await (await authClient()).auth.signOut();
  redirect("/login");
}

export async function shareLink(_: Result, form: FormData): Promise<Result> {
  const { member } = await requireMember();
  if (member.role !== "organizer") return { error: "Organizer access is required." };
  const email = z.string().email().safeParse(String(form.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: "Enter a valid email address." };
  const type = form.get("type") === "recovery" ? "recovery" : "invite";
  const name = String(form.get("name") ?? "").trim();
  const admin = service();
  const { data: roster, error: rosterError } = await admin.from("memberships").select("user_id, active")
    .eq("household_id", member.household_id);
  if (rosterError) return { error: "The household could not be checked." };
  const existing = (await Promise.all(roster.map(async (person) => ({
    ...person,
    email: (await admin.auth.admin.getUserById(person.user_id)).data.user?.email?.toLowerCase(),
  })))).find((person) => person.email === email.data);
  if (type === "recovery" && !existing?.active) return { error: "That email isn’t an active member." };
  if (type === "invite" && (existing || !name || name.length > 120)) {
    return { error: existing ? "That email already has a membership." : "Enter a display name." };
  }
  const { data, error } = await admin.auth.admin.generateLink({ type, email: email.data });
  if (error || !data.properties?.hashed_token) {
    return { error: "The link could not be generated. Check the email and account settings." };
  }
  if (type === "invite") {
    const { error: addError } = await admin.from("memberships").insert({
      household_id: member.household_id, user_id: data.user.id, display_name: name, role: "roommate",
    });
    if (addError) return { error: "The account could not be added to the household." };
  }
  // Keep link tokens out of requests and access logs until the password form is submitted.
  const link = new URL("/auth/setup", setting("SITE_URL"));
  link.hash = new URLSearchParams({ token: data.properties.hashed_token, type }).toString();
  return { link: link.toString() };
}

export async function setPassword(_: Result, form: FormData): Promise<Result> {
  const values = z.object({ token: z.string().min(1).max(512), type: z.enum(["invite", "recovery"]),
    password: z.string().min(10).max(72), confirmation: z.string(),
  }).safeParse(Object.fromEntries(form));
  if (!values.success || values.data.password !== values.data.confirmation) {
    return { error: "Use at least ten characters and enter the same password twice." };
  }
  const db = await authClient();
  const { error } = await db.auth.verifyOtp({ token_hash: values.data.token, type: values.data.type });
  if (error) return { error: "This link has expired or was used. Ask the organizer for a new link." };
  const { data } = await db.rpc("my_membership");
  if (!data) {
    await db.auth.signOut();
    return { error: "Your account doesn’t have access to this household." };
  }
  const { error: updateError } = await db.auth.updateUser({ password: values.data.password });
  if (updateError) {
    await db.auth.signOut();
    return { error: "The password could not be set. Ask for a new recovery link." };
  }
  await db.auth.signOut();
  redirect("/login?password=set");
}

export async function updateMember(_: Result, form: FormData): Promise<Result> {
  const { member } = await requireMember();
  const id = z.string().uuid().safeParse(form.get("member"));
  const operation = form.get("operation");
  const name = z.string().trim().min(1).max(120).safeParse(form.get("name"));
  if (member.role !== "organizer" || !id.success || !["rename", "remove"].includes(String(operation))) return { error: "This change could not be made." };
  if (operation === "rename" && !name.success) return { error: "Enter a display name of up to 120 characters." };
  if (operation === "remove" && id.data === member.id) return { error: "This member cannot be removed." };
  let query = service().from("memberships").update(operation === "rename" ? { display_name: name.data! } : { active: false })
    .eq("household_id", member.household_id).eq("id", id.data).eq("active", true);
  if (operation === "remove") query = query.eq("role", "roommate");
  const { data, error } = await query.select("id").maybeSingle();
  if (error || !data) return { error: "This change could not be made. Please try again." };
  return {};
}
