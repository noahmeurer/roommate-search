import "server-only";
import { z } from "zod";
import { service, setting } from "./supabase";
import { emailDetails, type GmailMessage, type Listing } from "./gmail-model";

type Profile = { emailAddress: string; historyId: string };
type IntakeSettings = { mailbox_id: string; cursor: string | null; listings: Listing[] };
type Work = {
  pending: { gmail_message_id: string; has_card: boolean }[];
  read_updates: string[]; pending_total: number; read_pending: number;
};

export const decisionSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("ignored"), is_application_email: z.boolean(),
    ignore_reason: z.string().trim().min(1).max(300) }).strict(),
  z.object({ outcome: z.literal("accepted"), is_application_email: z.literal(true),
    display_name: z.string().trim().min(1).max(200).nullish(),
    age: z.number().int().min(1).max(29).nullish(),
    work_or_studies: z.string().trim().min(1).max(200).nullish(),
    show_female_tag: z.boolean().optional(),
    summary: z.string().trim().min(1).max(2000).nullish(),
    body_text: z.string().max(100_000),
  }).strict(),
]);

class GmailError extends Error {
  constructor(readonly status: number) { super("Gmail request failed"); }
}

async function rpc<T>(name: string, args: Record<string, unknown>) {
  const { data, error } = await service().rpc(name, args);
  if (error) throw new Error(`Intake database operation failed (${name})`);
  return data as T;
}

async function gmailSession() {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "refresh_token", refresh_token: setting("GMAIL_REFRESH_TOKEN"),
      client_id: setting("GMAIL_CLIENT_ID"), client_secret: setting("GMAIL_CLIENT_SECRET"),
    }),
    cache: "no-store",
  });
  if (!response.ok) throw new GmailError(response.status);
  const { access_token: accessToken } = await response.json();
  async function gmail<T>(path: string, query?: URLSearchParams, body?: object): Promise<T> {
    const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/" + path);
    if (query) url.search = query.toString();
    for (let attempt = 0; ; attempt++) {
      const result = await fetch(url, {
        method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        cache: "no-store",
      });
      if (result.ok) return result.json();
      const payload = result.status === 403 ? await result.json().catch(() => null) : null;
      const rateLimited = result.status === 429 || payload?.error?.errors?.some(
        (item: { reason: string }) => ["rateLimitExceeded", "userRateLimitExceeded"].includes(item.reason),
      );
      if (attempt >= 4 || (!rateLimited && result.status < 500)) throw new GmailError(result.status);
      const retryAfter = Number(result.headers.get("Retry-After"));
      const delay = Math.min(15_000, Math.max(retryAfter * 1000 || 0, 500 * 2 ** attempt));
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  const profile = await gmail<Profile>("profile");
  if (profile.emailAddress.toLowerCase() !== setting("GMAIL_ACCOUNT").toLowerCase()) {
    throw new Error("Gmail account differs from the configured mailbox");
  }
  const settings = await rpc<IntakeSettings | null>("intake_settings", { p_account: profile.emailAddress.toLowerCase() });
  if (!settings?.listings?.length) throw new Error("The mailbox and listings have not been initialized");
  return { gmail, profile, settings };
}

type GmailSession = Awaited<ReturnType<typeof gmailSession>>;
const messagePath = (id: string) => `messages/${encodeURIComponent(id)}`;

async function registerMessages(session: GmailSession, ids: string[], cursor: string | null) {
  const { gmail, settings } = session;
  const batchSize = 4;
  for (let i = 0; i < ids.length; i += batchSize) {
    const messages = await Promise.all(ids.slice(i, i + batchSize).map(async (id) => {
      try {
        return await gmail<GmailMessage>(messagePath(id), new URLSearchParams({ format: "full" }));
      } catch (error) {
        if (error instanceof GmailError && error.status === 404) return null;
        throw error;
      }
    }));
    const records = messages.flatMap((message) => {
      if (!message || message.labelIds?.some((label) => ["TRASH", "SPAM", "DRAFT", "SENT"].includes(label))) return [];
      const { body: _body, headers: _headers, source: _source, ...record } = emailDetails(message, settings.listings);
      return [record];
    });
    await rpc("intake_register", { p_mailbox: settings.mailbox_id, p_messages: records, p_cursor: null });
  }
  if (cursor) await rpc("intake_register", { p_mailbox: settings.mailbox_id, p_messages: [], p_cursor: cursor });
}

async function discover(session: GmailSession) {
  const { gmail, profile, settings } = session;
  const ids = new Set<string>();
  let page: string | undefined;
  let cursor = profile.historyId;
  if (settings.cursor) {
    try {
      do {
        const query = new URLSearchParams({ startHistoryId: settings.cursor, historyTypes: "messageAdded", maxResults: "500" });
        if (page) query.set("pageToken", page);
        const result = await gmail<{ history?: { messagesAdded?: { message: { id: string } }[] }[];
          nextPageToken?: string; historyId: string }>("history", query);
        for (const history of result.history ?? []) {
          for (const entry of history.messagesAdded ?? []) ids.add(entry.message.id);
        }
        page = result.nextPageToken;
        cursor = result.historyId;
      } while (page);
      await registerMessages(session, [...ids], cursor);
      return;
    } catch (error) {
      if (!(error instanceof GmailError) || error.status !== 404) throw error;
      ids.clear();
      page = undefined;
    }
  }
  const dated = settings.listings.flatMap((listing) => listing.posted_at ? [Date.parse(listing.posted_at) / 1000] : []);
  const listingQueries = settings.listings.map((listing) => `"${listing.source_listing_id.replace(/[^\w-]/g, "")}"`);
  const archiveQuery = dated.length === settings.listings.length
    ? `{in:inbox after:${Math.trunc(Math.min(...dated))}}`
    : `{in:inbox ${listingQueries.join(" ")}}`;
  do {
    const query = new URLSearchParams({ q: `${archiveQuery} -in:spam -in:trash -in:sent -in:drafts`, maxResults: "500" });
    if (page) query.set("pageToken", page);
    const result = await gmail<{ messages?: { id: string }[]; nextPageToken?: string }>("messages", query);
    for (const item of result.messages ?? []) ids.add(item.id);
    page = result.nextPageToken;
  } while (page);
  await registerMessages(session, [...ids], profile.historyId);
}

async function markRead(session: GmailSession, id: string) {
  let successful = true;
  try {
    await session.gmail(messagePath(id) + "/modify", undefined, { removeLabelIds: ["UNREAD"] });
  } catch {
    successful = false;
  }
  await rpc("intake_read_result", { p_mailbox: session.settings.mailbox_id, p_message: id, p_success: successful });
  return successful;
}

export async function fetchIntake(limit: number, existingRun?: string) {
  const session = await gmailSession();
  const p_mailbox = session.settings.mailbox_id;
  const runId = existingRun ?? await rpc<string>("intake_run", { p_mailbox, p_run: null, p_status: "running" });
  try {
    if (!existingRun) await discover(session);
    const work = await rpc<Work>("intake_work", { p_mailbox, p_limit: limit });
    for (const id of work.read_updates) await markRead(session, id);
    const current = work.read_updates.length ? await rpc<Work>("intake_work", { p_mailbox, p_limit: limit }) : work;
    const emails = await Promise.all(current.pending.map(async ({ gmail_message_id, has_card }) => {
      const raw = await session.gmail<GmailMessage>(messagePath(gmail_message_id), new URLSearchParams({ format: "full" }));
      return { ...emailDetails(raw, session.settings.listings), has_card };
    }));
    const done = current.pending_total === 0 && current.read_pending === 0;
    if (done) await rpc("intake_run", { p_mailbox, p_run: runId, p_status: "completed" });
    return { run_id: runId, emails, pending_total: current.pending_total, read_pending: current.read_pending, done };
  } catch (error) {
    await rpc("intake_run", { p_mailbox, p_run: runId, p_status: "failed", p_error: "Mailbox intake failed" });
    throw error;
  }
}

export async function saveIntake(runId: string, id: string, decision: z.infer<typeof decisionSchema>) {
  const session = await gmailSession();
  const outcome = await rpc<{ outcome: string; already_saved: boolean; read_pending: boolean }>("intake_save", {
    p_mailbox: session.settings.mailbox_id, p_run: runId, p_message: id, p_result: decision,
  });
  const readPending = outcome.read_pending && !(await markRead(session, id));
  return { ...outcome, read_pending: readPending };
}
