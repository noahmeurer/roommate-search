export type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; attachmentId?: string };
  parts?: GmailPart[];
};
export type GmailMessage = {
  id: string; threadId: string; internalDate: string; labelIds?: string[]; payload: GmailPart;
};
export type Listing = {
  id: string; source: "wgzimmer" | "flatfox"; source_listing_id: string; posted_at: string | null;
};

export function header(part: GmailPart, name: string) {
  return part.headers?.find((entry) => entry.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export function textPart(part: GmailPart, mime: string): string | undefined {
  if (part.mimeType === mime && !part.filename && part.body?.data) {
    return Buffer.from(part.body.data, "base64url").toString("utf8");
  }
  if (part.mimeType?.startsWith("multipart/")) {
    for (const child of part.parts ?? []) {
      const body = textPart(child, mime);
      if (body !== undefined) return body;
    }
  }
}

function attachment(part: GmailPart): boolean {
  const disposition = header(part, "Content-Disposition");
  return /^attachment\b/i.test(disposition) || (!!part.filename && !/^inline\b/i.test(disposition))
    || !!part.parts?.some(attachment);
}

function canonicalLinks(body: string) {
  return [...body.matchAll(/https:\/\/[^\s<>"')\\]+/gi)].flatMap(([candidate]) => {
    try {
      return [new URL(candidate.replaceAll("&amp;", "&"))];
    } catch {
      return [];
    }
  });
}

export function emailDetails(message: GmailMessage, listings: Listing[]) {
  const part = message.payload;
  const plain = textPart(part, "text/plain");
  const html = plain === undefined ? textPart(part, "text/html") : undefined;
  const body = (plain ?? html?.replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "").replace(/<[^>]*>/g, "") ?? "")
    .replace(/\r\n/g, "\n");
  const from = header(part, "From");
  const domain = from.match(/@([a-z0-9.-]+)(?:>|\s|$)/i)?.[1]?.toLowerCase();
  const source = domain === "wgzimmer.ch" ? "wgzimmer" : domain === "user.flatfox.ch" ? "flatfox" : null;
  const joinedLinks = canonicalLinks(plain ?? html ?? "");
  const [envelope, , ...wrapperFooter] = body.split(/\n\s*-{20,}\s*\n/);
  const links = source === "wgzimmer" && plain ? canonicalLinks(envelope) : joinedLinks;
  const received = new Date(Number(message.internalDate)).toISOString();
  const listing = listings.find((item) =>
    source === item.source && (!item.posted_at || Date.parse(received) >= Date.parse(item.posted_at)) &&
    links.some((url) => item.source === "wgzimmer"
      ? ["wgzimmer.ch", "www.wgzimmer.ch"].includes(url.hostname) &&
        url.pathname.split("/").at(-1) === item.source_listing_id + ".html"
      : ["flatfox.ch", "www.flatfox.ch"].includes(url.hostname) &&
        (url.pathname.split("/").some((segment, i, all) => all[i - 1] === "flat" && segment === item.source_listing_id) ||
          (url.pathname.includes("/flat/") && url.pathname.split("/").filter(Boolean).at(-1) === item.source_listing_id))),
  );
  let conversation: string | null = null;
  if (listing?.source === "flatfox") {
    for (const url of [...links].reverse()) {
      if (!["flatfox.ch", "www.flatfox.ch"].includes(url.hostname)) continue;
      const match = url.pathname.match(/\/flat\/([^/]+)\/thread\/([^/]+)/);
      if (match?.[1] === listing.source_listing_id) {
        conversation = "flatfox:" + match[2];
        break;
      }
    }
  }
  if (listing?.source === "wgzimmer") {
    for (const url of plain ? canonicalLinks(wrapperFooter.join("\n")) : joinedLinks) {
      if (!["wgzimmer.ch", "www.wgzimmer.ch"].includes(url.hostname)) continue;
      const platformThread = url.pathname.endsWith("/account/messages.html") ? url.searchParams.get("gespraech") : null;
      const identifier = platformThread ?? url.searchParams.get("conversationId") ?? url.searchParams.get("threadId")
        ?? url.pathname.match(/\/(?:conversation|thread)\/([\w-]+)/)?.[1];
      if (identifier && /^[\w-]+$/.test(identifier)) {
        conversation = "wgzimmer:" + identifier;
        break;
      }
    }
  }
  return {
    id: message.id, thread_id: message.threadId, received_at: received,
    listing_id: listing?.id ?? null,
    conversation_key: conversation, has_attachment: attachment(part),
    unread: (message.labelIds ?? []).includes("UNREAD"),
    source, body, headers: {
      from, subject: header(part, "Subject"),
      reply_to: header(part, "Reply-To"),
    },
  };
}
