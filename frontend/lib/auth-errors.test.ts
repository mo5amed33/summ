import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  emailDomainSuggestion,
  friendlyAuthError,
  normalizeAuthEmail,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension.
} from "./auth-errors.ts";

describe("new-user auth helpers", () => {
  test("normalizes email case and spaces", () => {
    assert.equal(normalizeAuthEmail("  Student@Gmail.COM "), "student@gmail.com");
  });

  test("suggests common domain typos without changing valid mail", () => {
    assert.equal(emailDomainSuggestion("student@gamil.com"), "student@gmail.com");
    assert.equal(emailDomainSuggestion("student@gmail.com"), null);
  });

  test("network and timeout errors are Arabic and actionable", () => {
    assert.match(friendlyAuthError("Failed to fetch"), /الاتصال/);
    assert.match(friendlyAuthError("timeout"), /الاتصال/);
  });
});
