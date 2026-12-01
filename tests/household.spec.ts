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
  const organizer = await browser.newPage();
  const invited = await browser.newPage();
  await invited.goto("/dashboard");
  await expect(invited.getByRole("heading", { name: "Sign In" })).toBeVisible();
  await signIn(organizer,owner,ownerPassword);
  await organizer.getByRole("link",{name:"Organizer"}).click();
  const invite = organizer.locator("form").filter({has:organizer.getByRole("button",{name:"Generate Invitation"})});
  await invite.getByLabel("Display Name").fill("Test Roommate");
  await invite.getByLabel("Email").fill(email);
  await invite.getByRole("button",{name:"Generate Invitation"}).click();
  const invitation = invite.getByLabel("Share This One-Time Link");
  await expect(invitation).toHaveValue(/\/auth\/setup#/);
  await setPassword(invited,await invitation.inputValue(),firstPassword);
  await signIn(invited,email,firstPassword);
  await expect(invited.getByRole("heading",{name:"Swipe"})).toBeVisible();
  await invited.getByRole("button",{name:"Sign Out"}).click();

  const recover = organizer.locator("form").filter({has:organizer.getByRole("button",{name:"Generate Recovery Link"})});
  await recover.getByLabel("Email").fill(email);
  await recover.getByRole("button",{name:"Generate Recovery Link"}).click();
  const recovery = recover.getByLabel("Share This One-Time Link");
  await expect(recovery).toHaveValue(/type=recovery/);
  await setPassword(invited,await recovery.inputValue(),newPassword);
  await signIn(invited,email,firstPassword);
  await expect(invited.getByRole("alert")).toBeVisible();
  await signIn(invited,email,newPassword);
  await expect(invited.getByRole("heading",{name:"Swipe"})).toBeVisible();
  await expect(invited.getByRole("link",{name:"Organizer",exact:true})).toHaveCount(0);
  await invited.goto("/organizer");
  await expect(invited).toHaveURL("/swipe");
  await invited.getByRole("link",{name:"Dashboard"}).click();
  await expect(invited.getByRole("heading",{name:"Review Coverage"})).toBeVisible();
  await expect(invited.getByRole("link",{name:"Dashboard"})).toHaveAttribute("aria-current","page");

  await organizer.reload();
  await organizer.getByRole("button",{name:"Revoke Access"}).click();
  await expect(organizer.getByText("Access Revoked")).toBeVisible();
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
  await card.getByText("Original Messages").click();
  await expect(card.getByText("Here is my presentation.")).toBeVisible();
  await expect(card.getByText("Attachment included")).toBeVisible();
  await page.getByRole("button",{name:"Like",exact:true}).click();
  await expect(page.getByRole("heading",{name:"You’re Caught Up"})).toBeVisible();
  await page.reload();
  await page.getByRole("button",{name:"Undo last swipe"}).click();
  await expect(card.getByRole("heading",{name:"Sample Applicant"})).toBeVisible();
  await page.getByRole("button",{name:"Like",exact:true}).click();
  await expect(page.getByRole("heading",{name:"You’re Caught Up"})).toBeVisible();
  await page.getByRole("link",{name:"My Decisions",exact:true}).click();
  await expect(card.getByRole("heading",{name:"Sample Applicant"})).toBeVisible();
  const original = card.getByRole("button",{name:/Original Messages/});
  const originalHeight = await card.evaluate((element) => element.getBoundingClientRect().height);
  await original.click();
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
  await expect(dialog.getByRole("button",{name:"Close original messages"})).toBeFocused();
  expect(await card.evaluate((element) => element.getBoundingClientRect().height)).toBe(originalHeight);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(original).toBeFocused();
  await original.click();
  await page.mouse.click(1,1);
  await expect(dialog).not.toBeVisible();
  await original.click();
  await dialog.getByRole("button",{name:"Close original messages"}).click();
  await expect(original).toBeFocused();
  await card.getByRole("button",{name:"Dislike"}).click();
  await page.getByRole("link",{name:"Disliked",exact:true}).click();
  await card.getByRole("button",{name:/Original Messages/}).click();
  await expect(page.getByRole("dialog",{name:"Sample Applicant"}).getByText("Here is my presentation.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link",{name:"Dashboard"}).click();
  const volume = page.getByRole("region", { name: "Application Volume" });
  await expect(volume.getByText(/Last Updated: (1 Dec, )?00:30/)).toBeVisible();
  await expect(volume.locator('[aria-label="Dec 1: WGZimmer 0, Flatfox 1"]')).toBeVisible();
  await expect(page.locator('[aria-label="Reviewed by You: 1"]')).toBeVisible();
  await expect(page.locator('[aria-label="1 dislikes"]')).toBeVisible();
  await page.locator(".candidate > summary").click();
  await page.locator(".rank-card summary").click();
  await expect(page.locator(".rank-card").getByText("Here is my presentation.")).toBeVisible();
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

test("tab navigation responds while a destination is held and honors interruption and history", async ({ page }) => {
  const admin = createClient(supabaseUrl, key, { auth: { persistSession: false } });
  const email = `navigation-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const home = await admin.rpc("bootstrap_roommate_search", {
    p_account: email, p_owner: data.user.id, p_owner_name: "Test Organizer", p_household_name: "Test Household",
    p_wg: "test-wg", p_flat: "test-flat", p_wg_date: null, p_flat_date: null,
  });
  if (home.error) throw home.error;

  let releaseDashboard!: () => void;
  const dashboardResponse = new Promise<void>((resolve) => { releaseDashboard = resolve; });
  await page.route((url) => url.pathname === "/dashboard", async (route) => {
    await dashboardResponse;
    await route.continue();
  });

  await signIn(page, email, password);
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const dashboard = nav.getByRole("link", { name: "Dashboard", exact: true });
  const decisions = nav.getByRole("link", { name: "My Decisions", exact: true });
  await expect(page.getByRole("heading", { name: "You’re Caught Up" })).toBeVisible();
  await dashboard.evaluate((node) => {
    node.addEventListener("click", () => performance.mark("dashboard-click"), { once: true });
  });
  try {
    await dashboard.click();
    await expect(dashboard.getByRole("status")).toHaveText("Loading Dashboard");
    await expect(dashboard.locator("[data-pending]")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Review Coverage" })).toHaveCount(0);
    const feedbackMs = await page.evaluate(() => performance.measure("dashboard-feedback", "dashboard-click").duration);
    test.info().annotations.push({ type: "click-to-feedback", description: `${Math.round(feedbackMs)} ms with dashboard held` });

    await decisions.click();
    await expect(page.getByRole("heading", { name: "No Liked Applications" })).toBeVisible();
    await expect(decisions).toHaveAttribute("aria-current", "page");
    await expect(dashboard.getByRole("status")).toHaveText("");
  } finally {
    releaseDashboard();
  }
  await page.unrouteAll({ behavior: "wait" });
  await expect(page).toHaveURL("/my-decisions");
  await page.goBack();
  await expect(nav.getByRole("link", { name: "Swipe" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "You’re Caught Up" })).toBeVisible();
  await page.goForward();
  await expect(decisions).toHaveAttribute("aria-current", "page");

  await dashboard.evaluate((node) => {
    node.addEventListener("click", () => performance.mark("dashboard-content-click"), { once: true });
  });
  await dashboard.click();
  await expect(page.getByRole("heading", { name: "Review Coverage" })).toBeVisible();
  const contentMs = await page.evaluate(() => performance.measure("dashboard-content", "dashboard-content-click").duration);
  test.info().annotations.push({ type: "click-to-content", description: `${Math.round(contentMs)} ms for dashboard` });
  await expect(dashboard).toHaveAttribute("aria-current", "page");

  await page.goto("/my-decisions?show=disliked");
  await expect(decisions).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "No Disliked Applications" })).toBeVisible();
});
