// Regression tests: profile completeness, logo fallback helpers, and
// Arabic validation/auth messages. Node's built-in runner, no new deps.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  clampProfileCompleteness,
  profileCompleteness,
  type ProfileCompletenessInput,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension.
} from "./profile-completeness.ts";
import {
  logoCandidates,
  logoInitial,
  officialFaviconUrl,
  safeLogoUrl,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension.
} from "./logos.ts";
import {
  applyValidationMessage,
  clearValidationMessage,
  validationMessage,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension.
} from "./validation.ts";
// @ts-expect-error -- Node ESM needs the explicit .ts extension.
import { friendlyAuthError } from "./auth-errors.ts";

const fullProfile: ProfileCompletenessInput = {
  first_name: "محمد",
  last_name: "عوض الله",
  stage: "university",
  grade: "year_1",
  education_system: "national_university",
  track: "engineering",
  institution_name: "جامعة المنصورة الأهلية",
  governorate: "الدقهلية",
  city: "السنبلاوين",
  birth_year: 2007,
  interests: ["programming"],
  skills: ["البرمجة"],
  avatar_style: "teal",
  goal: "scholarship",
  bio: "طالب هندسة",
};

describe("profileCompleteness", () => {
  test("a genuinely full profile is 100, empty/null is 0", () => {
    assert.equal(profileCompleteness(fullProfile, 2026), 100);
    assert.equal(profileCompleteness(null, 2026), 0);
    assert.equal(profileCompleteness({}, 2026), 0);
  });

  test("segment without track/faculty does not count as complete", () => {
    const noTrack = profileCompleteness({ ...fullProfile, track: "" }, 2026);
    assert.ok(noTrack < 100, `expected <100, got ${noTrack}`);
    // Invalid stage value must not crash or count.
    assert.ok(profileCompleteness({ ...fullProfile, stage: "bogus" }, 2026) < 100);
    // Youth needs no track.
    assert.equal(
      profileCompleteness(
        {
          ...fullProfile,
          stage: "youth",
          grade: "preparatory_1",
          education_system: "government_arabic",
          track: "",
        },
        2026,
      ),
      100,
    );
  });

  test("whitespace/blank/invalid values do not inflate the percent", () => {
    const inflated: ProfileCompletenessInput = {
      first_name: "  ",
      last_name: "عوض الله",
      institution_name: "   ",
      governorate: "محافظة وهمية",
      city: " ",
      birth_year: 2999,
      interests: ["", "  "],
      skills: [],
      avatar_style: "not-a-color",
      goal: " , ",
      bio: "  ",
    };
    assert.equal(profileCompleteness(inflated, 2026), 0);
    assert.ok(
      profileCompleteness({ ...fullProfile, birth_year: 1949 }, 2026) < 100,
    );
    assert.ok(
      profileCompleteness({ ...fullProfile, birth_year: 2007.5 }, 2026) < 100,
    );
  });

  test("photo counts as avatar; clamp keeps display in 0–100", () => {
    assert.equal(
      profileCompleteness(
        { ...fullProfile, avatar_style: null, avatar_url: "https://x.test/a.jpg" },
        2026,
      ),
      100,
    );
    assert.equal(clampProfileCompleteness(140), 100);
    assert.equal(clampProfileCompleteness(-5), 0);
    assert.equal(clampProfileCompleteness(Number.NaN), 0);
    assert.equal(clampProfileCompleteness(72.6), 73);
  });
});

describe("logo helpers", () => {
  test("officialFaviconUrl uses the official domain only", () => {
    assert.equal(
      officialFaviconUrl("https://mcit.gov.eg/ar/Whats_New"),
      "https://mcit.gov.eg/favicon.ico",
    );
    // Store/social links never become a generic platform logo; the next
    // official URL is used instead.
    assert.equal(
      officialFaviconUrl(
        "https://play.google.com/store/apps/details?id=x",
        "https://www.facebook.com/page",
        "https://di.gov.eg/",
      ),
      "https://di.gov.eg/favicon.ico",
    );
    assert.equal(officialFaviconUrl("http://example.com"), null);
    assert.equal(officialFaviconUrl("", null, "not a url"), null);
    assert.equal(officialFaviconUrl("https://m.facebook.com/page"), null);
  });

  test("safeLogoUrl rejects blank and non-image schemes", () => {
    assert.equal(safeLogoUrl("  https://example.com/logo.png "), "https://example.com/logo.png");
    assert.equal(safeLogoUrl("data:image/png;base64,AAAA"), "data:image/png;base64,AAAA");
    assert.equal(safeLogoUrl("javascript:alert(1)"), null);
    assert.equal(safeLogoUrl("data:text/html,<b>x</b>"), null);
    assert.equal(safeLogoUrl("   "), null);
    assert.equal(safeLogoUrl(null), null);
  });

  test("logoCandidates: stored logo, then favicon, de-duplicated", () => {
    assert.deepEqual(
      logoCandidates("https://a.test/logo.png", "https://a.test/favicon.ico"),
      ["https://a.test/logo.png", "https://a.test/favicon.ico"],
    );
    assert.deepEqual(logoCandidates(null, "https://a.test/favicon.ico"), [
      "https://a.test/favicon.ico",
    ]);
    assert.deepEqual(
      logoCandidates("https://a.test/favicon.ico", "https://a.test/favicon.ico"),
      ["https://a.test/favicon.ico"],
    );
    assert.deepEqual(logoCandidates("junk", null), []);
  });

  test("logoInitial handles Arabic, spaces, emoji and empty names", () => {
    assert.equal(logoInitial("الهوية الرقمية"), "ا");
    assert.equal(logoInitial("  coursera"), "C");
    assert.equal(logoInitial(""), "S");
    assert.equal(logoInitial(null), "S");
    assert.ok(logoInitial("🎓 منحة").length >= 2); // whole grapheme, no lone surrogate
  });
});

describe("Arabic validation messages", () => {
  test("required/email/password/code messages are Arabic by default", () => {
    assert.match(
      validationMessage({ valueMissing: true }, { type: "email", label: "البريد الإلكتروني" }),
      /اكتب البريد الإلكتروني/,
    );
    assert.match(
      validationMessage({ typeMismatch: true }, { type: "email" }),
      /بريد إلكتروني صحيح/,
    );
    assert.match(
      validationMessage({ tooShort: true }, { type: "password", minLength: 8 }),
      /8 أحرف على الأقل/,
    );
    assert.match(
      validationMessage(
        { patternMismatch: true },
        { pattern: "[0-9]{6,8}", autoComplete: "one-time-code" },
      ),
      /6 لـ8 أرقام/,
    );
    assert.match(
      validationMessage({ rangeOverflow: true }, { type: "number", max: "2026" }),
      /2026 أو أقل/,
    );
    assert.match(
      validationMessage({ valueMissing: true }, { type: "checkbox" }),
      /لازم توافق/,
    );
    assert.equal(validationMessage({}, { type: "email" }), "");
  });

  test("English UI gets English messages", () => {
    assert.match(
      validationMessage({ valueMissing: true }, { label: "Email" }, "en"),
      /Enter Email/,
    );
  });

  test("apply/clear round-trip on a fake element", () => {
    let applied = "";
    const element = {
      validity: { valueMissing: true, customError: false },
      type: "email",
      getAttribute: () => "البريد الإلكتروني",
      setCustomValidity(message: string) {
        applied = message;
        this.validity.customError = Boolean(message);
      },
    };
    const message = applyValidationMessage(element, "ar");
    assert.match(message, /اكتب البريد الإلكتروني/);
    assert.equal(applied, message);
    clearValidationMessage(element);
    assert.equal(applied, "");
    // Non-form targets are ignored safely.
    assert.equal(applyValidationMessage(null), "");
    assert.equal(applyValidationMessage({}), "");
  });
});

describe("friendlyAuthError", () => {
  test("provider English errors become specific Arabic", () => {
    assert.match(friendlyAuthError("Unable to validate email address: invalid format"), /بريد إلكتروني صحيح/);
    assert.match(friendlyAuthError("Password should be at least 8 characters"), /8 أحرف/);
    assert.match(friendlyAuthError("New password should be different from the old password"), /مختلفة عن القديمة/);
    assert.match(friendlyAuthError("Invalid login credentials"), /غير صحيحة/);
    assert.match(friendlyAuthError("User already registered"), /مسجل بالبريد/);
    // Unknown errors still never leak English.
    assert.doesNotMatch(
      friendlyAuthError("Some brand new provider error").replace("SUMM", ""),
      /[A-Za-z]{4,}/,
    );
  });
});
