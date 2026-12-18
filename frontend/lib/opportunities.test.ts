import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  deadlineDaysFromToday,
  deadlineRisk,
  FAR_DEADLINE_DAYS,
  opportunityStatusLabel,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
} from "./opportunities.ts";

const today = new Date("2026-12-19T09:00:00");

describe("deadlineDaysFromToday", () => {
  test("counts whole days, today = 0, past is negative", () => {
    assert.equal(deadlineDaysFromToday("2026-12-19", today), 0);
    assert.equal(deadlineDaysFromToday("2026-12-20", today), 1);
    assert.equal(deadlineDaysFromToday("2026-12-18", today), -1);
    assert.equal(deadlineDaysFromToday("2027-01-19", today), 31);
  });

  test("invalid deadline returns null, never a guessed number", () => {
    assert.equal(deadlineDaysFromToday("not-a-date", today), null);
    assert.equal(deadlineDaysFromToday("", today), null);
  });
});

describe("deadlineRisk", () => {
  const verified = {
    verified: true,
    verification_confidence: 90,
    last_verified_at: "2026-12-18T00:00:00Z",
  };

  test("near verified deadline is not risky", () => {
    const risk = deadlineRisk({ deadline: "2027-01-15", ...verified });
    // deadlineRisk uses the real clock; only shape/flags that do not
    // depend on the run date are asserted for far/expired here.
    assert.equal(risk.unconfirmed, false);
    assert.equal(typeof risk.days, "number");
  });

  test("unverified / unconfirmed evidence is flagged", () => {
    assert.equal(
      deadlineRisk({
        deadline: "2027-01-15",
        verified: false,
        verification_confidence: 90,
        last_verified_at: "2026-12-18T00:00:00Z",
      }).unconfirmed,
      true,
    );
    assert.equal(
      deadlineRisk({
        deadline: "2027-01-15",
        verified: true,
        verification_confidence: null,
        last_verified_at: "2026-12-18T00:00:00Z",
      }).unconfirmed,
      true,
    );
    assert.equal(
      deadlineRisk({
        deadline: "2027-01-15",
        verified: true,
        verification_confidence: 90,
        last_verified_at: null,
      }).unconfirmed,
      true,
    );
  });

  test("far deadline threshold is one year", () => {
    assert.equal(FAR_DEADLINE_DAYS, 365);
    const far = deadlineRisk({ deadline: "2099-01-01", ...verified });
    assert.equal(far.far, true);
    assert.equal(far.expired, false);
    const past = deadlineRisk({ deadline: "2020-01-01", ...verified });
    assert.equal(past.expired, true);
    assert.equal(past.far, false);
  });
});

describe("opportunityStatusLabel", () => {
  test("known statuses have Arabic labels, unknown passes through", () => {
    assert.equal(opportunityStatusLabel("published"), "منشورة");
    assert.equal(opportunityStatusLabel("draft"), "مسودة");
    // @ts-expect-error -- deliberately unknown status at runtime.
    assert.equal(opportunityStatusLabel("mystery"), "mystery");
  });
});
