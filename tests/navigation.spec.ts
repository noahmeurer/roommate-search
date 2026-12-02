import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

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
