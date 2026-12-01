# Roommate Review

A private room search site. The household reviews applications, revisits decisions, and sees shared progress. Gmail intake runs through the Model Context Protocol (MCP) endpoint at `/api/mcp`.

## Local Setup

Install Node.js 22 or newer, Docker, and the Supabase command-line interface. Run `npm ci`, then start local Supabase. Copy `.env.example` to `.env.local` and fill the Supabase URL and keys from `supabase status`. Set a random `INTAKE_BEARER_TOKEN` for local protocol tests.

```sh
supabase start -x studio,mailpit,storage-api,imgproxy,edge-runtime,logflare,vector,realtime,postgres-meta,supavisor
npm run dev -- --hostname 127.0.0.1
npm test
node --env-file=.env.local node_modules/@playwright/test/cli.js test
```

The browser tests use Google Chrome by default and require the local Supabase Auth service. They create synthetic households and users. The test configuration disables screenshots and traces of invitation links. Set `PLAYWRIGHT_CHANNEL` to a compatible installed browser channel if needed.

## Hosted Setup

Deploy the Next.js site on Vercel. `vercel.json` places server functions in Frankfurt, near the hosted Supabase database. Apply the migrations to the dedicated Supabase project and disable public signup in its Auth settings. Set the Auth site address to the deployed address and allow the exact `/auth/setup` return address. Configure the Vercel environment from `.env.example` using server-side secrets. Keep the database service key, Gmail credentials, and intake bearer token in the deployment environment.

Set the organizer email and display name, the Gmail mailbox, and the platform listing identifiers. Set confirmed listing dates with a time-zone offset. If a posting timestamp is unavailable, discovery searches current inbox mail and archived mail indexed under the active listing identifiers, then checks source evidence before accepting an application. Run the bootstrap script with the production environment loaded locally and open its one-time setup link. The Organizer screen generates links for other roommates and password recovery.

```sh
node --env-file=.env.production.local scripts/bootstrap.mjs
node --env-file=.env.production.local scripts/bootstrap.mjs --report
```

## Authorize Gmail and Run Intake

In Google Cloud, enable Gmail access and create a Desktop OAuth client. If the consent screen is in testing mode, add the dedicated mailbox as a test user. Put the client identifier, client secret, and mailbox in the ignored `.env.production.local`. Run the authorization script and open the URL it prints. It checks the selected mailbox and adds the refresh token to the same ignored local file. Add that token to Vercel through its secret settings. Google testing-mode refresh tokens for Gmail expire after seven days.

```sh
node --env-file=.env.production.local scripts/authorize-gmail.mjs
```

Load the exact local system prompt from `private/INTAKE_SYSTEM_PROMPT.md` into the intake agent. If the client has no custom remote MCP configuration, the command-line helper connects to the same endpoint and calls its tools. Start with `get`, reuse the returned run identifier while draining batches, and give `save` the tool arguments as JSON on standard input. A fresh `get` after completion checks for new mail and pending Gmail read updates. Report counts with the bootstrap command above.

```sh
node --env-file=.env.production.local scripts/intake-client.mjs get
node --env-file=.env.production.local scripts/intake-client.mjs get RUN_ID 10
node --env-file=.env.production.local scripts/intake-client.mjs save
```

The private system prompt, live mail, and deployment credentials belong in ignored local files or managed secrets. Hosted hourly agent provisioning is deferred.
