import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Membership } from "./types";

export function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server setting ${name}`);
  return value;
}

export function service() {
  return createClient(setting("SUPABASE_URL"), setting("SUPABASE_SERVICE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function authClient() {
  const store = await cookies();
  return createServerClient(setting("SUPABASE_URL"), setting("SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => store.getAll(),
      setAll(values) {
        try {
          values.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server components cannot refresh cookies. The request proxy handles refresh.
        }
      },
    },
  });
}

export async function membership() {
  const client = await authClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  const { data, error } = await client.rpc("my_membership");
  if (error || !data) return null;
  return { client, user, member: data as Membership };
}

export const requireMember = cache(async function requireMember() {
  const session = await membership();
  if (!session) redirect("/login");
  return session;
});
