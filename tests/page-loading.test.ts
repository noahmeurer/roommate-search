import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageLoading } from "../src/components/page-loading";

test("manage household loading shows the member list before invite and recovery", () => {
  const html = renderToStaticMarkup(createElement(PageLoading, { page: "household" }));
  const members = html.indexOf("loading-roster");
  const invite = html.indexOf("loading-invite");
  const recovery = html.indexOf("loading-recovery");
  assert.ok(members !== -1 && invite !== -1 && recovery !== -1);
  assert.ok(members < invite && invite < recovery);
});
