import { createClient } from "@supabase/supabase-js";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}
const account = required("GMAIL_ACCOUNT").toLowerCase();
const admin = createClient(required("SUPABASE_URL"), required("SUPABASE_SERVICE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
if (process.argv.includes("--report")) {
  const result = await admin.rpc("intake_report", { p_account: account });
  if (result.error) throw result.error;
  console.log(JSON.stringify(result.data));
} else {
  const email = required("ORGANIZER_EMAIL").toLowerCase();
  let user;
  for (let page = 1; !user; page++) {
    const users = await admin.auth.admin.listUsers({ page, perPage: 100 });
    if (users.error) throw users.error;
    user = users.data.users.find((item) => item.email?.toLowerCase() === email);
    if (users.data.users.length < 100) break;
  }
  const link = await admin.auth.admin.generateLink({ type: user ? "recovery" : "invite", email });
  if (link.error) throw link.error;
  const setup = new URL("/auth/setup", required("SITE_URL"));
  setup.hash = new URLSearchParams({ token: link.data.properties.hashed_token, type: user ? "recovery" : "invite" }).toString();
  const result = await admin.rpc("bootstrap_roommate_search", {
    p_account: account, p_owner: link.data.user.id, p_owner_name: required("ORGANIZER_DISPLAY_NAME"),
    p_household_name: process.env.HOUSEHOLD_NAME ?? "Roommate Review",
    p_wg: required("WGZIMMER_LISTING_ID"), p_flat: required("FLATFOX_LISTING_ID"),
    p_wg_date: process.env.WGZIMMER_POSTED_AT || null, p_flat_date: process.env.FLATFOX_POSTED_AT || null,
  });
  if (result.error) throw result.error;
  // The operator runs this in a private terminal and opens the link directly.
  console.log(setup.href);
}
