import assert from "node:assert/strict";
import test from "node:test";
import { taipeiToday } from "../src/lib/activity.ts";

test("F-09: taipeiToday converts UTC timestamps across Asia/Taipei midnight boundary", () => {
  assert.equal(taipeiToday(new Date("2026-12-20T15:59:59Z")), "2026-12-20");
  assert.equal(taipeiToday(new Date("2026-12-20T16:00:00Z")), "2026-12-21");
  assert.equal(taipeiToday(new Date("2026-12-20T16:30:00Z")), "2026-12-21");
});
