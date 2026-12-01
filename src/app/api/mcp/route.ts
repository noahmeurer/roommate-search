import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { decisionSchema, fetchIntake, saveIntake } from "@/lib/intake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const result = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data) }] });

async function handle(request: Request) {
  const key = process.env.INTAKE_BEARER_TOKEN;
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${key}`);
  if (!key || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }
  const server = new McpServer({ name: "roommate-intake", version: "1.0.0" });
  server.registerTool("get_unprocessed_emails", {
    description: "Discover eligible mailbox work and return unsaved messages oldest first. Reuse run_id until done; retry later when only read updates remain. Includes verified listing match, existing card and attachment metadata.",
    inputSchema: { limit: z.number().int().min(1).max(20).optional(), run_id: z.string().uuid().optional() },
  }, async ({ limit, run_id }) => {
    try { return result(await fetchIntake(limit ?? 10, run_id)); }
    catch { return { ...result({ status: "failed", retry: true }), isError: true }; }
  });
  server.registerTool("save_email_decision", {
    description: "Save a disposition against the Gmail id returned by get_unprocessed_emails. An accepted result includes any applicable profile fields and the verbatim applicant body. An ignored result includes a reason and whether the email was an application.",
    inputSchema: { run_id: z.string().uuid(), gmail_message_id: z.string().min(1).max(128), decision: decisionSchema },
  }, async ({ run_id, gmail_message_id, decision }) => {
    try { return result(await saveIntake(run_id, gmail_message_id, decision)); }
    catch { return { ...result({ status: "failed", retry: true }), isError: true }; }
  });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export { handle as GET, handle as POST, handle as DELETE };
