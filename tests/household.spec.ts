import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const supabaseUrl = process.env.SUPABASE_URL ?? "";
const siteUrl = process.env.SITE_URL ?? "";
const key = process.env.SUPABASE_SERVICE_KEY ?? "";
test.skip(!key || !/^http:\/\/127\.0\.0\.1:\d+$/.test(supabaseUrl) || !/^http:\/\/127\.0\.0\.1:\d+$/.test(siteUrl),
  "Browser write tests require the local site and local Supabase.");

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
}

async function setPassword(page: Page, link: string, password: string) {
  await page.goto(link);
  await page.getByLabel("New Password").fill(password);
  await page.getByLabel("Confirm Password").fill(password);
  await page.getByRole("button", { name: "Set Password" }).click();
  await expect(page.getByRole("status")).toHaveText("Your password is set. You can sign in now.");
}

test("real Auth invite and recovery set working passwords, and revocation invalidates an open session", async ({ browser }) => {
  const admin = createClient(supabaseUrl,key,{auth:{persistSession:false}});
  const suffix = randomUUID().slice(0,8);
  const publicClient = createClient(supabaseUrl,process.env.SUPABASE_PUBLISHABLE_KEY!,{auth:{persistSession:false}});
  const uninvited = await publicClient.auth.signUp({email:`uninvited-${suffix}@example.com`,password:randomUUID()});
  expect(uninvited.error?.code).toBe("signup_disabled");
  expect(uninvited.data.user).toBeNull();
  const owner = `organizer-${suffix}@example.com`;
  const email = `roommate-${suffix}@example.com`;
  const ownerPassword = randomUUID();
  const firstPassword = randomUUID();
  const newPassword = randomUUID();
  const { data: seed, error } = await admin.auth.admin.createUser({
    email:owner,password:ownerPassword,email_confirm:true,
  });
  if (error) throw error;
  const home = await admin.rpc("bootstrap_roommate_search", {
    p_account:owner,p_owner:seed.user.id,p_owner_name:"Test Organizer",p_household_name:"Test Household",
    p_wg:"test-wg",p_flat:"test-flat",p_wg_date:null,p_flat_date:null,
  });
  if (home.error) throw home.error;
  const organizerContext = await browser.newContext({permissions:["clipboard-read","clipboard-write"]});
  const organizer = await organizerContext.newPage();
  const invited = await browser.newPage();
  await invited.goto("/dashboard");
  await expect(invited.getByRole("heading", { name: "Sign In" })).toBeVisible();
  await signIn(organizer,owner,ownerPassword);
  await organizer.getByRole("button",{name:"Account"}).click();
  await organizer.getByRole("link",{name:"Manage Household"}).click();
  const invite = organizer.locator("form").filter({has:organizer.getByRole("button",{name:"Generate Invitation"})});
  await invite.getByLabel("Display Name").fill("Test Roommate");
  await invite.getByLabel("Email").fill(email);
  await invite.getByRole("button",{name:"Generate Invitation"}).click();
  await invite.getByRole("button",{name:"Copy Link"}).click();
  await expect(invite.getByRole("button",{name:"Link Copied"})).toBeVisible();
  const invitation = await organizer.evaluate(() => navigator.clipboard.readText());
  expect(invitation).toMatch(/\/auth\/setup#/);
  await setPassword(invited,invitation,firstPassword);
  await signIn(invited,email,firstPassword);
  await expect(invited.getByRole("heading",{name:"Swipe"})).toBeVisible();
  await invited.getByRole("button",{name:"Account"}).click();
  await invited.getByRole("button",{name:"Sign Out"}).click();

  const recover = organizer.locator("form").filter({has:organizer.getByRole("button",{name:"Generate Recovery Link"})});
  await recover.getByLabel("Email").fill(email);
  await recover.getByRole("button",{name:"Generate Recovery Link"}).click();
  await recover.getByRole("button",{name:"Copy Link"}).click();
  await expect(recover.getByRole("button",{name:"Link Copied"})).toBeVisible();
  const recovery = await organizer.evaluate(() => navigator.clipboard.readText());
  expect(recovery).toMatch(/type=recovery/);
  await setPassword(invited,recovery,newPassword);
  await signIn(invited,email,firstPassword);
  await expect(invited.getByRole("alert")).toBeVisible();
  await signIn(invited,email,newPassword);
  await expect(invited.getByRole("heading",{name:"Swipe"})).toBeVisible();
  await expect(invited.getByRole("link",{name:"Organizer",exact:true})).toHaveCount(0);
  await invited.goto("/organizer");
  await expect(invited).toHaveURL("/swipe");
  await invited.getByRole("button",{name:"Account"}).click();
  await invited.getByRole("link",{name:"View Household"}).click();
  await expect(invited.getByRole("heading",{name:"Household Members"})).toBeVisible();
  await expect(invited.getByText("Test Organizer")).toBeVisible();
  await expect(invited.getByText("Test Roommate")).toBeVisible();
  await expect(invited.getByRole("button",{name:/^(Edit|Remove) /})).toHaveCount(0);
  await invited.goto("/manage-household");
  await expect(invited).toHaveURL("/swipe");
  await invited.getByRole("link",{name:"Dashboard"}).click();
  await expect(invited.getByRole("heading",{name:"Review Coverage"})).toBeVisible();
  await expect(invited.getByRole("link",{name:"Dashboard"})).toHaveAttribute("aria-current","page");

  await organizer.reload();
  await organizer.getByRole("button",{name:"Edit Test Roommate"}).click();
  await organizer.getByLabel("Display Name").last().fill("Renamed Roommate");
  await organizer.getByRole("button",{name:"Save",exact:true}).click();
  await expect(organizer.getByText("Renamed Roommate")).toBeVisible();
  await organizer.getByRole("button",{name:"Remove Renamed Roommate"}).click();
  await expect(organizer.getByRole("button",{name:"Cancel"})).toBeFocused();
  await organizer.getByRole("button",{name:"Cancel"}).click();
  await invited.getByRole("link",{name:"Swipe",exact:true}).click();
  await expect(invited.getByRole("heading",{name:"Dashboard"})).toBeVisible();
  await organizer.getByRole("button",{name:"Remove Renamed Roommate"}).click();
  await organizer.getByRole("button",{name:"Remove Member"}).click();
  await expect(organizer.getByText("Renamed Roommate")).toHaveCount(0);
  await invited.getByRole("link",{name:"Swipe",exact:true}).click();
  await expect(invited.getByRole("heading",{name:"Sign In"})).toBeVisible();
});

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
test(`an intake write and original messages work at ${viewport.width}px`, async ({ page }) => {
  await page.setViewportSize(viewport);
  const admin = createClient(supabaseUrl,key,{auth:{persistSession:false}});
  const email = `intake-${randomUUID().slice(0,8)}@example.com`;
  const password = randomUUID();
  const { data: seed, error } = await admin.auth.admin.createUser({email,password,email_confirm:true});
  if (error) throw error;
  async function rpc<T>(name:string,args:Record<string,unknown>) {
    const result = await admin.rpc(name,args);
    if (result.error) throw result.error;
    return result.data as T;
  }
  await rpc("bootstrap_roommate_search",{
    p_account:email,p_owner:seed.user.id,p_owner_name:"Test Organizer",p_household_name:"Test Household",
    p_wg:"test-wg",p_flat:"test-flat",p_wg_date:null,p_flat_date:null,
  });
  const m = await rpc<{mailbox_id:string;listings:{id:string;source:string}[]}>("intake_settings",{p_account:email});
  const p_mailbox = m.mailbox_id;
  const p_run = await rpc<string>("intake_run",{p_mailbox,p_run:null,p_status:"running"});
  const listing = m.listings.find((item)=>item.source==="flatfox")!.id;
  await rpc("intake_register",{p_mailbox,p_cursor:null,p_messages:[
    {id:"intro",received_at:"2026-11-30T23:30:00Z",listing_id:listing,conversation_key:"demo",has_attachment:false,unread:false},
    {id:"followup",received_at:"2026-12-01T01:00:00Z",listing_id:listing,conversation_key:"demo",has_attachment:true,unread:false},
  ]});
  await rpc("intake_save",{p_mailbox,p_run,p_message:"intro",p_result:{
    outcome:"accepted",is_application_email:true,display_name:"Sample Applicant",summary:"Studies optics.",
    body_text:"I study optics. https://example.com/portfolio\n" + "More about me.\n".repeat(100),age:24,work_or_studies:"Optics Student",
  }});
  await rpc("intake_save",{p_mailbox,p_run,p_message:"followup",p_result:{
    outcome:"accepted",is_application_email:true,body_text:"Here is my presentation.",
  }});
  await signIn(page,email,password);
  const card = page.getByRole("article");
  await expect(card.getByRole("heading",{name:"Sample Applicant"})).toBeVisible();
  await expect(card.locator(".received")).toHaveText("Dec 1");
  await card.getByRole("button",{name:/Open original messages/}).click({ position: { x: 15, y: 15 } });
  await expect(page.getByRole("dialog").getByText("Here is my presentation.")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Attachment included")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button",{name:"Like",exact:true}).click();
  await expect(page.getByRole("heading",{name:"You’re Caught Up"})).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name:"Undo last swipe"}).click();
  await expect(card.getByRole("heading",{name:"Sample Applicant"})).toBeVisible();
  await page.getByRole("button",{name:"Like",exact:true}).click();
  await expect(page.getByRole("heading",{name:"You’re Caught Up"})).toBeVisible();
  await page.getByRole("link",{name:"My Decisions",exact:true}).click();
  await expect(card.getByRole("heading",{name:"Sample Applicant"})).toBeVisible();
  const original = card.getByRole("button",{name:/Open original messages/});
  const originalHeight = await card.evaluate((element) => element.getBoundingClientRect().height);
  await original.click({ position: { x: 15, y: 15 } });
  const dialog = page.getByRole("dialog",{name:"Sample Applicant"});
  const content = dialog.locator(".message-dialog-content");
  expect(await content.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  const bounds = await dialog.boundingBox();
  expect(bounds!.width).toBeLessThan(viewport.width);
  expect(bounds!.height).toBeLessThan(viewport.height);
  await content.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await expect(dialog.getByText("Here is my presentation.")).toBeVisible();
  await expect(dialog.getByText("Attachment included")).toBeVisible();
  await expect(dialog.getByRole("link",{name:"https://example.com/portfolio"})).toHaveAttribute("href","https://example.com/portfolio");
  await expect(dialog).toBeFocused();
  expect(await card.evaluate((element) => element.getBoundingClientRect().height)).toBe(originalHeight);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(original).toBeFocused();
  await original.click({ position: { x: 15, y: 15 } });
  await page.mouse.click(1,1);
  await expect(dialog).not.toBeVisible();
  await original.click({ position: { x: 15, y: 15 } });
  await dialog.getByRole("button",{name:"Close original messages"}).click();
  await expect(original).toBeFocused();
  await card.getByRole("button",{name:"Dislike"}).click();
  await page.getByRole("link",{name:"Disliked",exact:true}).click();
  await card.getByRole("button",{name:/Open original messages/}).click({ position: { x: 15, y: 15 } });
  await expect(page.getByRole("dialog",{name:"Sample Applicant"}).getByText("Here is my presentation.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link",{name:"Dashboard"}).click();
  const volume = page.getByRole("region", { name: "Application Volume" });
  await expect(volume.getByText(/Last Updated: (1 Dec, )?00:30/)).toBeVisible();
  await expect(volume.locator('[aria-label="Dec 1: WGZimmer 0, Flatfox 1"]')).toBeVisible();
  await expect(page.locator('[aria-label="Reviewed by You: 1"]')).toBeVisible();
  await expect(page.locator('[aria-label="1 dislikes"]')).toBeVisible();
  await page.locator(".candidate > summary").click();
  await page.locator(".rank-card").getByRole("button",{name:/Open original messages/}).click({ position: { x: 15, y: 15 } });
  await expect(page.getByRole("dialog").getByText("Here is my presentation.")).toBeVisible();
});
}

test("the deployed intake route requires a credential and exposes only the two intake tools", async ({ request }) => {
  const url = new URL("/api/mcp",siteUrl);
  const unauthenticated = await request.post(url.href,{data:{jsonrpc:"2.0",id:1,method:"initialize"}});
  expect(unauthenticated.status()).toBe(401);
  const client = new Client({name:"Roommate Protocol Test",version:"1.0.0"});
  const transport = new StreamableHTTPClientTransport(url,{
    requestInit:{headers:{Authorization:"Bearer "+process.env.INTAKE_BEARER_TOKEN}},
  });
  try {
    await client.connect(transport);
    const {tools} = await client.listTools();
    expect(tools.map((tool)=>tool.name).sort()).toEqual(["get_unprocessed_emails","save_email_decision"]);
  } finally { await client.close(); }
});

async function openSwipeDeck(page: Page, names: string[], summaries: Record<string, string> = {}) {
  const admin = createClient(supabaseUrl, key, { auth: { persistSession: false } });
  const email = `swipe-${randomUUID()}@example.com`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  async function rpc<T>(name: string, args: Record<string, unknown>) {
    const result = await admin.rpc(name, args);
    if (result.error) throw result.error;
    return result.data as T;
  }
  await rpc("bootstrap_roommate_search", {
    p_account: email, p_owner: data.user.id, p_owner_name: "Deck Tester", p_household_name: "Deck Test",
    p_wg: "test-wg", p_flat: "test-flat", p_wg_date: null, p_flat_date: null,
  });
  const settings = await rpc<{ mailbox_id: string; listings: { id: string }[] }>("intake_settings", { p_account: email });
  const p_mailbox = settings.mailbox_id;
  const p_run = await rpc<string>("intake_run", { p_mailbox, p_run: null, p_status: "running" });
  await rpc("intake_register", {
    p_mailbox, p_cursor: null, p_messages: names.map((name, index) => ({
      id: name, conversation_key: name, listing_id: settings.listings[0].id,
      received_at: new Date(Date.UTC(2026, 10, 29 + index)).toISOString(), has_attachment: false, unread: false,
    })),
  });
  for (const name of names) {
    await rpc("intake_save", {
      p_mailbox, p_run, p_message: name, p_result: {
        outcome: "accepted", is_application_email: true, display_name: name, summary: summaries[name] ?? `About ${name}`,
        body_text: `Original text from ${name}. https://example.com/${name}`,
      },
    });
  }
  await signIn(page, email, password);
  await expect(page.getByRole("heading", { name: names[0] })).toBeVisible();
}

for (const { key, action, direction } of [
  { key: "ArrowLeft", action: "dislike", direction: -1 },
  { key: "ArrowRight", action: "like", direction: 1 },
]) {
  test(`${key} saves ${action} and animates the card in that direction`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openSwipeDeck(page, ["Ada", "Bea"]);
    const requests: string[] = [];
    await page.route("**/api/review", async (route) => {
      requests.push(route.request().postDataJSON().action);
      await route.continue();
    });
    await page.getByRole("button", { name: "Open original messages for Ada" }).click();
    await page.keyboard.press(key);
    expect(requests).toEqual([]);
    await page.getByRole("button", { name: "Close original messages" }).click();
    await page.keyboard.press("ArrowUp");
    expect(requests).toEqual([]);
    const card = page.locator(".drag-card");
    await page.keyboard.press(key);
    await expect.poll(async () => (await card.evaluate((element) => {
      return new DOMMatrix(getComputedStyle(element).transform).m41;
    })) * direction > 20).toBe(true);
    await expect(page.getByRole("heading", { name: "Bea" })).toBeVisible();
    expect(requests).toEqual([action]);
  });
}

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test(`cards keep their height and long summaries scroll at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openSwipeDeck(page, ["Ada", "Bea"], { Bea: "A long summary with more detail. ".repeat(80) });
    await page.getByRole("button", { name: "Like", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Bea" })).toBeVisible();
    await page.getByRole("button", { name: "Like", exact: true }).click();
    await page.getByRole("link", { name: "My Decisions", exact: true }).click();
    const cards = page.locator(".card-grid .application-card");
    await expect(cards).toHaveCount(2);
    const first = await cards.nth(0).boundingBox();
    const second = await cards.nth(1).boundingBox();
    expect(first!.height).toBe(second!.height);
    const summary = cards.filter({ has: page.getByRole("heading", { name: "Bea" }) }).locator(".profile-summary");
    expect(await summary.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
    await summary.hover();
    await page.mouse.wheel(0, 100);
    await expect.poll(() => summary.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await summary.click();
    await expect(page.getByRole("dialog", { name: "Bea" })).toBeVisible();
  });
}

async function highlightWidth(locator: import("@playwright/test").Locator) {
  return locator.evaluate((element) =>
    getComputedStyle(element).borderTopColor === "rgb(90, 43, 104)" ? "2px" : "0px"
  );
}

test("card highlights follow hover, dialog state, and keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSwipeDeck(page, ["Ada", "Bea"]);
  await expect.poll(() => highlightWidth(page.locator(".drag-card > .application-card"))).toBe("0px");
  await expect.poll(() => highlightWidth(page.locator(".covered-card > .application-card").first())).toBe("0px");
  for (const name of ["Ada", "Bea"]) {
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await page.getByRole("button", { name: "Like", exact: true }).click();
  }
  await page.getByRole("link", { name: "My Decisions", exact: true }).click();
  const cards = page.locator(".card-grid .application-card");
  const card = cards.filter({ has: page.getByRole("heading", { name: "Bea" }) });
  const other = cards.filter({ has: page.getByRole("heading", { name: "Ada" }) });
  const trigger = card.getByRole("button", { name: /Open original messages/ });
  await page.mouse.move(1, 1);
  await expect.poll(() => highlightWidth(card)).toBe("0px");
  await card.locator(".profile-summary").hover();
  await expect.poll(() => highlightWidth(card)).toBe("2px");
  await expect.poll(() => highlightWidth(other)).toBe("0px");
  await card.locator(".profile-summary").click();
  const dialog = page.getByRole("dialog", { name: "Bea" });
  const close = dialog.getByRole("button", { name: "Close original messages" });
  await expect(dialog).toBeFocused();
  await expect.poll(() => highlightWidth(close)).toBe("0px");
  await close.hover();
  await expect.poll(() => highlightWidth(close)).toBe("2px");
  await page.mouse.move(1, 1);
  await expect.poll(() => highlightWidth(close)).toBe("0px");
  await expect.poll(() => highlightWidth(card)).toBe("2px");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect.poll(() => highlightWidth(card)).toBe("0px");
  await expect.poll(() => highlightWidth(trigger)).toBe("0px");
  await other.locator(".profile-summary").hover();
  await trigger.focus();
  await trigger.press("Enter");
  await expect.poll(() => highlightWidth(other)).toBe("0px");
  await expect(dialog).toBeFocused();
  await expect.poll(() => highlightWidth(close)).toBe("0px");
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await expect.poll(() => highlightWidth(close)).toBe("2px");
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("link")).toBeFocused();
  await expect.poll(() => highlightWidth(close)).toBe("0px");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect.poll(() => highlightWidth(card)).toBe("2px");
  await trigger.click({ position: { x: 15, y: 15 } });
  await page.mouse.click(1, 1);
  await expect(dialog).not.toBeVisible();
  await expect.poll(() => highlightWidth(card)).toBe("0px");
  await trigger.click({ position: { x: 15, y: 15 } });
  const bounds = (await card.boundingBox())!;
  await page.mouse.move(bounds.x + 15, bounds.y + 15);
  await page.keyboard.press("Escape");
  await expect.poll(() => highlightWidth(card)).toBe("2px");
  const summary = card.locator(".profile-summary");
  await summary.hover();
  await expect.poll(() => highlightWidth(card)).toBe("2px");
  await page.mouse.move(1, 1);
  await expect.poll(() => highlightWidth(card)).toBe("0px");
  await page.getByRole("link", { name: "Dashboard" }).click();
  const ranking = page.locator(".candidate").filter({ hasText: "Bea" });
  await ranking.locator(":scope > summary").click();
  const rankedCard = ranking.locator(".application-card");
  await rankedCard.locator(".profile-summary").hover();
  await expect.poll(() => highlightWidth(rankedCard)).toBe("2px");
  await rankedCard.locator(".profile-summary").click();
  await page.mouse.move(1, 1);
  await expect.poll(() => highlightWidth(rankedCard)).toBe("2px");
  await page.getByRole("dialog").getByRole("button", { name: "Close original messages" }).click();
  await page.mouse.move(1, 1);
  await expect.poll(() => highlightWidth(rankedCard)).toBe("0px");
});

test("touch highlights the selected decision card only while its dialog is open", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  try {
    await openSwipeDeck(page, ["Ada", "Bea"]);
    for (const name of ["Ada", "Bea"]) {
      await expect(page.getByRole("heading", { name })).toBeVisible();
      await page.getByRole("button", { name: "Like", exact: true }).tap();
    }
    await page.getByRole("link", { name: "My Decisions", exact: true }).tap();
    const card = page.locator(".card-grid .application-card").filter({ has: page.getByRole("heading", { name: "Bea" }) });
    const other = page.locator(".card-grid .application-card").filter({ has: page.getByRole("heading", { name: "Ada" }) });
    await expect.poll(() => highlightWidth(card)).toBe("0px");
    await card.locator(".profile-summary").tap();
    await expect.poll(() => highlightWidth(card)).toBe("2px");
    await expect.poll(() => highlightWidth(other)).toBe("0px");
    const close = page.getByRole("dialog").getByRole("button", { name: "Close original messages" });
    await expect.poll(() => highlightWidth(close)).toBe("0px");
    await close.tap();
    await expect.poll(() => highlightWidth(card)).toBe("0px");
  } finally {
    await context.close();
  }
});

function holdReview() {
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  return { held, release };
}

const swipeCases = [
  { action: "Like", drag: true, reducedMotion: "no-preference" },
  { action: "Dislike", drag: false, reducedMotion: "no-preference" },
  { action: "Superlike", drag: false, reducedMotion: "no-preference" },
  { action: "Skip", drag: false, reducedMotion: "no-preference" },
  { action: "Like", drag: false, reducedMotion: "reduce" },
] as const;

for (const { action, drag, reducedMotion } of swipeCases) {
  test(`${action} by ${drag ? "drag" : "button"} reveals the same card before confirmation (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    if (action === "Skip") await page.setViewportSize({ width: 390, height: 844 });
    await openSwipeDeck(page, ["Ada", "Bea", "Cleo"]);
    const gate = holdReview();
    let requests = 0;
    let started = 0;
    await page.route("**/api/review", async (route) => {
      if (++requests === 1) started = performance.now();
      const response = await route.fetch();
      await gate.held;
      await route.fulfill({ response });
    });
    const covered = page.locator(".covered-card");
    await expect(covered).toContainText("Bea");
    await expect(covered).toHaveAttribute("inert", "");
    await expect(page.getByRole("heading", { name: "Bea" })).toHaveCount(0);
    await covered.evaluate((node) => { node.setAttribute("data-tested-card", "true"); });
    const like = page.getByRole("button", { name: "Like", exact: true });
    const undo = page.getByRole("button", { name: "Undo last swipe" });
    try {
      if (drag) {
        const bounds = (await page.getByRole("heading", { name: "Ada" }).boundingBox())!;
        const x = bounds.x + bounds.width / 2;
        const y = bounds.y + bounds.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 125, y, { steps: 8 });
        await page.mouse.up();
      } else {
        await page.getByRole("button", { name: action, exact: true }).click();
      }
      const next = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Bea" }) });
      await expect(next).toBeVisible();
      const readable = performance.now();
      expect(requests).toBe(1);
      console.log(`${action} ${drag ? "drag" : reducedMotion}: readable ${Math.round(readable - started)} ms after the request began`);
      await expect(next.locator("..")).toHaveAttribute("data-tested-card", "true");
      await expect(page.getByRole("status").filter({ hasText: "Saving decision…" })).toHaveCount(0);
      await expect(like).toBeDisabled();
      await expect(undo).toBeDisabled();
      await next.getByRole("button", { name: /Open original messages/ }).click({ position: { x: 15, y: 15 } });
      await expect(page.getByRole("dialog").getByRole("link", { name: "https://example.com/Bea" })).toBeVisible();
      await page.keyboard.press("Escape");
      await like.dispatchEvent("click");
      await undo.dispatchEvent("click");
      const bounds = (await next.getByRole("heading").boundingBox())!;
      const x = bounds.x + bounds.width / 2;
      const y = bounds.y + bounds.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 125, y, { steps: 8 });
      await page.mouse.up();
      expect(requests).toBe(1);
      await expect(next.locator("..")).toHaveCSS("transform", "none");
    } finally {
      gate.release();
    }
    await expect(like).toBeEnabled();
    console.log(`${action} ${drag ? "drag" : reducedMotion}: next vote enabled ${Math.round(performance.now() - started)} ms after the request began`);
    await page.getByRole("button", { name: /Open original messages for Bea/ }).click({ position: { x: 15, y: 15 } });
    await expect(page.getByRole("dialog").getByRole("link", { name: "https://example.com/Bea" })).toBeVisible();
    await page.keyboard.press("Escape");
    await undo.click();
    await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
    expect(requests).toBe(2);
  });
}

test("a lone skip keeps the card visible and voting waits for confirmed empty", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSwipeDeck(page, ["Ada"]);
  let gate = holdReview();
  await page.route("**/api/review", async (route) => {
    const response = await route.fetch();
    await gate.held;
    await route.fulfill({ response });
  });
  const like = page.getByRole("button", { name: "Like", exact: true });
  try {
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(like).toBeDisabled();
    await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
  } finally {
    gate.release();
  }
  await expect(like).toBeEnabled();
  gate = holdReview();
  try {
    await like.click();
    await expect(page.getByRole("status").filter({ hasText: "Saving decision…" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "You’re Caught Up" })).toHaveCount(0);
  } finally {
    gate.release();
  }
  await expect(page.getByRole("heading", { name: "You’re Caught Up" })).toBeVisible();
});

test("a stale vote reconciles with the queue and a rejected vote rolls back", async ({ page }) => {
  await openSwipeDeck(page, ["Ada", "Bea", "Cleo"]);
  let requestCount = 0;
  await page.route("**/api/review", async (route) => {
    if (++requestCount === 1) {
      await route.fulfill({ status: 400, json: { status: "failed" } });
      return;
    }
    const input = route.request().postDataJSON();
    const other = await route.fetch({ postData: { ...input, action: "skip", operation: randomUUID() } });
    expect((await other.json()).status).toBe("saved");
    const next = (await other.json()).state.cards[0];
    await route.fetch({ postData: { ...input, applicant: next.id, expected: next.last_event_id, operation: randomUUID() } });
    await route.fulfill({ response: await route.fetch() });
  });
  const like = page.getByRole("button", { name: "Like", exact: true });
  await like.click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn’t save" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
  await like.click();
  await expect(page.getByRole("alert").filter({ hasText: "changed in another tab" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cleo" })).toBeVisible();
  await expect(like).toBeEnabled();
  expect(requestCount).toBe(2);
});

test("lost responses keep voting locked and retry uses the committed operation", async ({ page }) => {
  await openSwipeDeck(page, ["Ada", "Bea"]);
  const operations: string[] = [];
  await page.route("**/api/review", async (route) => {
    operations.push(route.request().postDataJSON().operation);
    const response = await route.fetch();
    if (operations.length <= 2) await route.abort("failed");
    else await route.fulfill({ response });
  });
  const undo = page.getByRole("button", { name: "Undo last swipe" });
  const like = page.getByRole("button", { name: "Like", exact: true });
  await like.click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn’t confirm" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bea" })).toBeVisible();
  await expect(like).toBeDisabled();
  await expect(undo).toBeDisabled();
  await page.getByRole("button", { name: "Retry Save" }).click();
  await expect(like).toBeEnabled();
  expect(operations).toEqual([operations[0], operations[0], operations[0]]);
  await undo.click();
  await expect(page.getByRole("heading", { name: "Ada" })).toBeVisible();
});

test("a saved vote without queue state reloads the swipe page", async ({ page }) => {
  await openSwipeDeck(page, ["Ada"]);
  await page.route("**/api/review", async (route) => {
    const response = await route.fetch();
    expect((await response.json()).status).toBe("saved");
    await route.fulfill({ json: { status: "saved", state: null } });
  });
  const reloaded = page.waitForEvent("framenavigated", (frame) => frame === page.mainFrame());
  await page.getByRole("button", { name: "Like", exact: true }).click();
  await reloaded;
  await expect(page.getByRole("heading", { name: "You’re Caught Up" })).toBeVisible();
});

test("an unauthorized vote opens sign-in", async ({ page }) => {
  await openSwipeDeck(page, ["Ada", "Bea"]);
  await page.route("**/api/review", (route) => route.fulfill({ status: 401, json: { status: "unauthorized" } }));
  await page.getByRole("button", { name: "Like", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sign In" })).toBeVisible();
});

test("a fast confirmation preserves the running swipe exit", async ({ page }) => {
  await openSwipeDeck(page, ["Ada", "Bea"]);
  const response = page.waitForResponse("**/api/review");
  const like = page.getByRole("button", { name: "Like", exact: true });
  await like.click();
  expect((await response).ok()).toBe(true);
  await expect(page.locator(".drag-card[inert]")).toContainText("Ada", { timeout: 150 });
  await expect(like).toBeDisabled();
  await expect(page.getByRole("heading", { name: "Bea" })).toBeVisible();
  await expect(like).toBeEnabled();
});

for (const status of [200, 401]) {
  test(`a late review response (${status}) leaves the destination page in place`, async ({ page }) => {
    await openSwipeDeck(page, ["Ada", "Bea"]);
    const gate = holdReview();
    const sent = page.waitForRequest("**/api/review");
    await page.route("**/api/review", async (route) => {
      await gate.held;
      await route.fulfill({
        status, json: status === 200 ? { status: "saved", state: null } : { status: "unauthorized" },
      });
    });
    try {
      await page.getByRole("button", { name: "Like", exact: true }).click();
      await sent;
      await page.getByRole("link", { name: "Dashboard" }).click();
      await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
      const lateNavigation = page.waitForEvent("framenavigated", {
        predicate: (frame) => frame === page.mainFrame(), timeout: 500,
      });
      const delivered = page.waitForResponse("**/api/review");
      gate.release();
      expect((await delivered).status()).toBe(status);
      await expect(lateNavigation).rejects.toThrow(/Timeout/);
      await expect(page).toHaveURL(/\/dashboard$/);
    } finally {
      gate.release();
    }
  });
}
