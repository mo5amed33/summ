// Pure logo helpers (no React imports) so they can be unit-tested.
// Directory cards render the first candidate that actually loads and fall
// back to the app's initial letter while loading / on error.

/** Hosts whose favicon is a generic platform logo, never the app's own. */
const GENERIC_LOGO_HOSTS = [
  "play.google.com",
  "apps.apple.com",
  "apple.co",
  "facebook.com",
  "instagram.com",
  "twitter.com",
  "x.com",
  "youtube.com",
  "youtu.be",
  "linkedin.com",
  "tiktok.com",
  "whatsapp.com",
  "t.me",
  "telegram.org",
];

function isGenericHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return GENERIC_LOGO_HOSTS.some(
    (generic) => host === generic || host.endsWith(`.${generic}`),
  );
}

/**
 * Real app icon from the app's own official domain (its /favicon.ico).
 * Store/social/source-only links are skipped so a generic platform logo
 * is never shown as the app's logo; the card falls back to the initial
 * letter if the icon fails to load. https only: an http icon would be
 * blocked as mixed content on the https site anyway.
 */
export function officialFaviconUrl(
  ...urls: Array<string | null | undefined>
): string | null {
  for (const url of urls) {
    if (!url?.trim()) continue;
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== "https:") continue;
      if (isGenericHost(parsed.hostname)) continue;
      return `${parsed.origin}/favicon.ico`;
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * A logo URL safe to put in <img src>, or null. Rejects blank values and
 * non-image schemes (javascript:, text/html data URLs, …) that would
 * otherwise render as a broken-image box.
 */
export function safeLogoUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  if (/^data:image\/(png|jpe?g|webp|gif|svg\+xml)[;,]/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? trimmed
      : null;
  } catch {
    return null;
  }
}

/**
 * Ordered, de-duplicated logo candidates: the stored logo first, then the
 * official-domain favicon, so a dead stored logo still gets a real icon
 * before giving up to the initial letter.
 */
export function logoCandidates(
  ...values: Array<string | null | undefined>
): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];
  for (const value of values) {
    const safe = safeLogoUrl(value);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      candidates.push(safe);
    }
  }
  return candidates;
}

/** Fallback initial: first grapheme of the trimmed name, never a lone surrogate. */
export function logoInitial(name: string | null | undefined): string {
  const trimmed = name?.trim() ?? "";
  if (!trimmed) return "S";
  const Segmenter = (
    Intl as unknown as {
      Segmenter?: new (
        locales?: string,
        options?: { granularity: string },
      ) => { segment: (input: string) => Iterable<{ segment: string }> };
    }
  ).Segmenter;
  const first = Segmenter
    ? [...new Segmenter(undefined, { granularity: "grapheme" }).segment(trimmed)][0]
        ?.segment
    : Array.from(trimmed)[0];
  return (first ?? "S").toLocaleUpperCase("ar-EG");
}
