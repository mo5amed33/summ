import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  bottomNavigationItemIds,
  filterNavigationItems,
  getNavigationItem,
  isNavigationItemId,
  navigationItems,
  normalizeHeaderItemIds,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
} from "./navigation.ts";

const student = {
  signedIn: true,
  isAdmin: false,
  isUniversity: false,
  isOnboarded: true,
};
const guest = {
  signedIn: false,
  isAdmin: false,
  isUniversity: false,
  isOnboarded: false,
};

describe("navigation catalog", () => {
  test("ids are unique and assistant is مساعد SUMM, never بوصلة", () => {
    const ids = navigationItems.map((item) => item.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(getNavigationItem("assistant").labelAr, "مساعد SUMM");
    assert.equal(
      navigationItems.some((item) => item.labelAr.includes("بوصلة")),
      false,
    );
  });

  test("bottom nav order is stable", () => {
    assert.deepEqual(bottomNavigationItemIds, [
      "dashboard",
      "assistant",
      "deadlines",
      "courses",
      "profile",
    ]);
  });

  test("admin section never leaks to students or guests", () => {
    assert.equal(
      filterNavigationItems(student).some((item) => item.id === "admin"),
      false,
    );
    assert.equal(
      filterNavigationItems(guest).some((item) => item.id === "admin"),
      false,
    );
    assert.equal(
      filterNavigationItems({ ...student, isAdmin: true }).some(
        (item) => item.id === "admin",
      ),
      true,
    );
  });

  test("onboarded-only sections hidden before onboarding", () => {
    const beforeOnboarding = filterNavigationItems({
      ...student,
      isOnboarded: false,
    }).map((item) => item.id);
    assert.equal(beforeOnboarding.includes("university-apps"), false);
    assert.equal(beforeOnboarding.includes("ministry-apps"), false);
    const after = filterNavigationItems(student).map((item) => item.id);
    assert.ok(after.includes("university-apps"));
    assert.ok(after.includes("ministry-apps"));
  });

  test("saved header ids: order kept, unknown/duplicate/forbidden dropped", () => {
    const items = filterNavigationItems(student, [
      "courses",
      "admin",
      "bogus",
      "dashboard",
      "courses",
    ]).map((item) => item.id);
    assert.deepEqual(items, ["courses", "dashboard"]);
  });

  test("normalizeHeaderItemIds caps, dedupes, corrupt list -> null", () => {
    assert.deepEqual(normalizeHeaderItemIds({ items: ["notes", "notes"] }), [
      "notes",
    ]);
    assert.equal(normalizeHeaderItemIds({ items: ["bogus"] }), null);
    assert.equal(normalizeHeaderItemIds(null), null);
    assert.deepEqual(normalizeHeaderItemIds({ items: [] }), []);
    assert.equal(isNavigationItemId("dashboard"), true);
    assert.equal(isNavigationItemId("bogus"), false);
  });
});
