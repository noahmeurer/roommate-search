import { randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const destination = ".env.production.local";
const clientId = process.env.GMAIL_CLIENT_ID;
const clientSecret = process.env.GMAIL_CLIENT_SECRET;
const expectedAccount = process.env.GMAIL_ACCOUNT?.toLowerCase();
if (!clientId || !clientSecret || !expectedAccount) {
  throw new Error("Set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_ACCOUNT in .env.production.local.");
}
const state = randomBytes(32).toString("base64url");
const verifier = randomBytes(64).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const server = createServer(async (request, response) => {
  const returned = new URL(request.url, redirect);
  if (returned.pathname !== "/oauth/callback" || returned.searchParams.get("state") !== state) {
    response.writeHead(400).end("Unknown authorization request.");
    return;
  }
  try {
    const code = returned.searchParams.get("code");
    if (!code) throw new Error("The account did not grant access.");
    const exchange = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret,
        code, code_verifier: verifier, redirect_uri: redirect, grant_type: "authorization_code" }),
    });
    if (!exchange.ok) throw new Error("Google rejected the authorization code.");
    const result = await exchange.json();
    if (!result.refresh_token) throw new Error("Google did not issue a refresh token.");
    const mailbox = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
      headers: { Authorization: `Bearer ${result.access_token}` },
    });
    if (!mailbox.ok || (await mailbox.json()).emailAddress?.toLowerCase() !== expectedAccount) {
      throw new Error("The authorized account does not match GMAIL_ACCOUNT.");
    }
    const previous = readFileSync(destination, "utf8").split(/\r?\n/).filter((line) => !line.startsWith("GMAIL_REFRESH_TOKEN="));
    previous.push(`GMAIL_REFRESH_TOKEN=${result.refresh_token}`);
    writeFileSync(destination, previous.filter(Boolean).join("\n") + "\n", { mode: 0o600 });
    response.end("Gmail authorization is saved. You can close this tab.");
  } catch (error) {
    response.writeHead(400).end(error.message);
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    server.close();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const redirect = `http://127.0.0.1:${server.address().port}/oauth/callback`;
const authorization = new URL("https://accounts.google.com/o/oauth2/v2/auth");
authorization.search = new URLSearchParams({
  client_id: clientId, redirect_uri: redirect, response_type: "code",
  scope: "https://www.googleapis.com/auth/gmail.modify", access_type: "offline", prompt: "consent",
  login_hint: expectedAccount, state, code_challenge: challenge, code_challenge_method: "S256",
}).toString();
console.log(authorization.href);
