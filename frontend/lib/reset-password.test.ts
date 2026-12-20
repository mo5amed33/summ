import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  parseRecoveryEvidence,
  sessionAllowsPasswordReset,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension.
} from "./reset-password.ts";

function fakeJwt(payload: Record<string, unknown>): string {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none" })}.${encode(payload)}.signature`;
}

const NOW = 1_800_000_000;

describe("reset-password gate", () => {
  test("recovery evidence is parsed from query and hash", () => {
    assert.deepEqual(parseRecoveryEvidence("?token_hash=abc&type=recovery", ""), {
      tokenHash: "abc",
      code: null,
      hashRecovery: false,
      authError: null,
    });
    assert.equal(
      parseRecoveryEvidence("", "#access_token=x&type=recovery").hashRecovery,
      true,
    );
    // A signup/magic hash is not recovery evidence.
    assert.equal(
      parseRecoveryEvidence("", "#access_token=x&type=signup").hashRecovery,
      false,
    );
    assert.equal(parseRecoveryEvidence("?code=pkce", "").code, "pkce");
    assert.equal(
      parseRecoveryEvidence("?error=access_denied", "").authError,
      "access_denied",
    );
    assert.deepEqual(parseRecoveryEvidence("", ""), {
      tokenHash: null,
      code: null,
      hashRecovery: false,
      authError: null,
    });
  });

  test("a plain old session does not open the form", () => {
    assert.equal(sessionAllowsPasswordReset(null, NOW), false);
    assert.equal(sessionAllowsPasswordReset("not-a-jwt", NOW), false);
    assert.equal(sessionAllowsPasswordReset(fakeJwt({ iat: NOW }), NOW), false);
    assert.equal(
      sessionAllowsPasswordReset(
        fakeJwt({ amr: [{ method: "password", timestamp: NOW - 3600 }] }),
        NOW,
      ),
      false,
    );
    assert.equal(
      sessionAllowsPasswordReset(
        fakeJwt({ amr: [{ method: "otp", timestamp: NOW }] }),
        NOW,
      ),
      false,
    );
  });

  test("recovery sessions and fresh password logins pass", () => {
    assert.equal(
      sessionAllowsPasswordReset(
        fakeJwt({ amr: [{ method: "recovery", timestamp: NOW - 3600 }] }),
        NOW,
      ),
      true,
    );
    assert.equal(
      sessionAllowsPasswordReset(
        fakeJwt({ amr: [{ method: "password", timestamp: NOW - 60 }] }),
        NOW,
      ),
      true,
    );
  });
});
