import { strict as assert } from "node:assert";
import { test } from "node:test";
import { formatApplicationTime } from "../src/lib/application-time";

test("shows only the time for applications received today in Zurich", () => {
  assert.equal(formatApplicationTime("2026-12-01T23:30:59Z", new Date("2026-12-02T12:00:00Z")), "00:30");
});

test("shows the date and time when the Zurich calendar date differs, including across years", () => {
  assert.equal(formatApplicationTime("2026-12-01T22:30:59Z", new Date("2026-12-01T23:30:00Z")), "1 Dec, 23:30");
  assert.equal(formatApplicationTime("2025-12-01T12:54:00Z", new Date("2026-12-01T12:00:00Z")), "1 Dec, 13:54");
});
