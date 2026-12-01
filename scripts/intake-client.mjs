import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const [operation, runId, limit] = process.argv.slice(2);
if (!["get", "save"].includes(operation)) throw new Error("Use get [run-id] [limit] or save with JSON on stdin.");
const site = process.env.SITE_URL;
const secret = process.env.INTAKE_BEARER_TOKEN;
if (!site || !secret) throw new Error("Set SITE_URL and INTAKE_BEARER_TOKEN.");
const url = new URL("/api/mcp", site);
if (url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname)) {
  throw new Error("A remote intake endpoint must use HTTPS.");
}
const client = new Client({ name: "roommate-intake-client", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(url, {
  requestInit: { headers: { Authorization: `Bearer ${secret}` } },
});
try {
  await client.connect(transport);
  const result = await client.callTool({
    name: operation === "get" ? "get_unprocessed_emails" : "save_email_decision",
    arguments: operation === "get"
      ? { ...(runId ? { run_id: runId } : {}), ...(limit ? { limit: Number(limit) } : {}) }
      : JSON.parse(readFileSync(0, "utf8")),
  });
  for (const item of result.content ?? []) if (item.type === "text") console.log(item.text);
  if (result.isError) process.exitCode = 1;
} finally {
  await client.close();
}
