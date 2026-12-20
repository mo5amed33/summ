/**
 * Who may set a new password on /reset-password (pure, unit-testable).
 *
 * Audit finding: the page accepted ANY existing session, so an open,
 * signed-in device could change the password without knowing the old
 * one. Now the form opens only with evidence of a recovery flow
 * (recovery token/code/hash, PASSWORD_RECOVERY event, or a JWT whose
 * amr says "recovery") or after re-authenticating with the current
 * password. A recent password login (amr "password" within the window)
 * also counts as re-authentication. This is a UI gate; Supabase still
 * enforces the actual update server-side.
 */

export const REAUTH_WINDOW_SECONDS = 15 * 60;

export type RecoveryEvidence = {
  /** token_hash to verify with type=recovery, if present. */
  tokenHash: string | null;
  /** PKCE code to exchange, if present. */
  code: string | null;
  /** Implicit-flow hash carried type=recovery + an access token. */
  hashRecovery: boolean;
  authError: string | null;
};

export function parseRecoveryEvidence(
  search: string,
  hash: string,
): RecoveryEvidence {
  const query = new URLSearchParams(search.replace(/^\?/, ""));
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  const authError =
    query.get("error_description") ??
    query.get("error") ??
    fragment.get("error_description") ??
    fragment.get("error");
  const otpType = query.get("type") ?? fragment.get("type");
  return {
    tokenHash:
      otpType === "recovery"
        ? (query.get("token_hash") ?? fragment.get("token_hash"))
        : null,
    code: query.get("code"),
    hashRecovery:
      fragment.get("type") === "recovery" &&
      Boolean(fragment.get("access_token")),
    authError,
  };
}

type JwtPayload = {
  iat?: unknown;
  amr?: unknown;
};

function decodeJwtPayload(accessToken: string): JwtPayload | null {
  const parts = accessToken.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const json =
      typeof atob === "function"
        ? decodeURIComponent(
            [...atob(padded)]
              .map(
                (char) =>
                  `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`,
              )
              .join(""),
          )
        : Buffer.from(padded, "base64").toString("utf8");
    const payload = JSON.parse(json) as unknown;
    return payload && typeof payload === "object"
      ? (payload as JwtPayload)
      : null;
  } catch {
    return null;
  }
}

/**
 * True when the session token itself proves a recovery flow or a
 * password re-authentication inside the window. Old/plain sessions
 * (the open-device case) return false and must re-authenticate.
 */
export function sessionAllowsPasswordReset(
  accessToken: string | null | undefined,
  nowSeconds: number,
): boolean {
  if (!accessToken) return false;
  const payload = decodeJwtPayload(accessToken);
  if (!payload || !Array.isArray(payload.amr)) return false;
  for (const entry of payload.amr) {
    if (!entry || typeof entry !== "object") continue;
    const { method, timestamp } = entry as {
      method?: unknown;
      timestamp?: unknown;
    };
    if (method === "recovery") return true;
    if (method === "password") {
      const at =
        typeof timestamp === "number"
          ? timestamp
          : typeof payload.iat === "number"
            ? payload.iat
            : null;
      if (at !== null && nowSeconds - at >= 0 && nowSeconds - at <= REAUTH_WINDOW_SECONDS) {
        return true;
      }
    }
  }
  return false;
}
