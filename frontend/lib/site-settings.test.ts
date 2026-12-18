import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  defaultFooterSettings,
  defaultHeaderSettings,
  isSafeExternalUrl,
  isSafeFooterHref,
  normalizeFooterSettings,
  normalizeHeaderSettings,
  validateFooterSettings,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
} from "./site-settings.ts";

describe("normalizeHeaderSettings", () => {
  test("keeps known ids in order, drops duplicates/unknown, caps at 5", () => {
    assert.deepEqual(
      normalizeHeaderSettings({
        items: ["courses", "bogus", "dashboard", "courses", 42, "notes"],
      }),
      { items: ["courses", "dashboard", "notes"] },
    );
    const capped = normalizeHeaderSettings({
      items: [
        "dashboard",
        "notes",
        "deadlines",
        "courses",
        "stories",
        "settings",
      ],
    });
    assert.equal(capped.items.length, 5);
  });

  test("malformed value falls back to defaults; empty stays empty", () => {
    assert.deepEqual(normalizeHeaderSettings(null), defaultHeaderSettings);
    assert.deepEqual(
      normalizeHeaderSettings({ items: "dashboard" }),
      defaultHeaderSettings,
    );
    assert.deepEqual(
      normalizeHeaderSettings({ items: ["bogus"] }),
      defaultHeaderSettings,
    );
    assert.deepEqual(normalizeHeaderSettings({ items: [] }), { items: [] });
  });
});

describe("footer settings", () => {
  test("defaults validate cleanly and name the assistant مساعد SUMM", () => {
    assert.deepEqual(validateFooterSettings(defaultFooterSettings), []);
    const text = JSON.stringify(defaultFooterSettings);
    assert.ok(text.includes("مساعد SUMM"));
    assert.equal(text.includes("بوصلة"), false);
  });

  test("malformed stored footer falls back to defaults", () => {
    assert.deepEqual(normalizeFooterSettings(null), defaultFooterSettings);
    assert.deepEqual(normalizeFooterSettings("junk"), defaultFooterSettings);
  });

  test("partial stored footer keeps intentional empty arrays", () => {
    const normalized = normalizeFooterSettings({
      brandNameAr: "SUMM",
      addresses: [],
      columns: [],
    });
    assert.deepEqual(normalized.addresses, []);
    assert.deepEqual(normalized.columns, []);
  });

  test("unsafe hrefs are rejected", () => {
    assert.equal(isSafeFooterHref("/dashboard"), true);
    assert.equal(isSafeFooterHref("https://example.org"), true);
    assert.equal(isSafeFooterHref("mailto:a@example.org"), true);
    assert.equal(isSafeFooterHref("//evil.example.org"), false);
    assert.equal(isSafeFooterHref("javascript:alert(1)"), false);
    assert.equal(isSafeFooterHref(""), false);
    assert.equal(isSafeExternalUrl("https://example.org"), true);
    assert.equal(isSafeExternalUrl("/dashboard"), false);
  });
});
