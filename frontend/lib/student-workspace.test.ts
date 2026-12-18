import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  isUniversityProfile,
  universityAppMatchesProfile,
  validOptionalUrl,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
} from "./student-workspace.ts";

// Minimal profile/app shapes: only the fields the matcher reads.
// Casts keep the fixtures honest about being partial.
type AnyProfile = Parameters<typeof universityAppMatchesProfile>[1];
type AnyApp = Parameters<typeof universityAppMatchesProfile>[0];

function profile(overrides: Record<string, unknown>): AnyProfile {
  return {
    onboarding_completed: true,
    stage: "university",
    grade: "year_1",
    education_system: "public_university",
    track: "engineering",
    ...overrides,
  } as unknown as AnyProfile;
}

function app(overrides: Record<string, unknown>): AnyApp {
  return {
    status: "published",
    stage: "university",
    grades: [],
    tracks: [],
    university_years: [],
    faculties: [],
    education_systems: [],
    ...overrides,
  } as unknown as AnyApp;
}

const engineering = profile({});
const pharmacy = profile({ track: "pharmacy" });

describe("universityAppMatchesProfile isolation", () => {
  test("tracks-only pharmacy row never leaks to engineering (EPSF case)", () => {
    const tracksOnly = app({ tracks: ["pharmacy"], faculties: [] });
    assert.equal(universityAppMatchesProfile(tracksOnly, engineering), false);
    assert.equal(universityAppMatchesProfile(tracksOnly, pharmacy), true);
  });

  test("faculties-restricted row matches only that faculty", () => {
    const facultiesOnly = app({ faculties: ["pharmacy"], tracks: [] });
    assert.equal(
      universityAppMatchesProfile(facultiesOnly, engineering),
      false,
    );
    assert.equal(universityAppMatchesProfile(facultiesOnly, pharmacy), true);
  });

  test("year and system restrictions are exact", () => {
    assert.equal(
      universityAppMatchesProfile(
        app({ university_years: ["year_2"] }),
        engineering,
      ),
      false,
    );
    assert.equal(
      universityAppMatchesProfile(
        app({ university_years: ["year_1", "year_2"] }),
        engineering,
      ),
      true,
    );
    assert.equal(
      universityAppMatchesProfile(
        app({ education_systems: ["private_university"] }),
        engineering,
      ),
      false,
    );
  });

  test("empty eligibility means all values within the stage only", () => {
    assert.equal(universityAppMatchesProfile(app({}), engineering), true);
    const secondary = profile({
      stage: "secondary",
      grade: "secondary_1",
      education_system: "general",
      track: "general_science",
    });
    assert.equal(universityAppMatchesProfile(app({}), secondary), false);
    const youth = profile({
      stage: "youth",
      grade: "preparatory_1",
      education_system: "government_arabic",
      track: null,
    });
    assert.equal(universityAppMatchesProfile(app({}), youth), false);
  });

  test("stage rows: youth/secondary apps stay in their stage", () => {
    const youthApp = app({ stage: "youth", grades: ["preparatory_1"] });
    const youth = profile({
      stage: "youth",
      grade: "preparatory_1",
      education_system: "government_arabic",
      track: null,
    });
    assert.equal(universityAppMatchesProfile(youthApp, youth), true);
    assert.equal(universityAppMatchesProfile(youthApp, engineering), false);

    const secondaryApp = app({
      stage: "secondary",
      grades: ["secondary_1"],
      tracks: ["general_science"],
    });
    const science = profile({
      stage: "secondary",
      grade: "secondary_1",
      education_system: "general",
      track: "general_science",
    });
    const literary = profile({
      stage: "secondary",
      grade: "secondary_1",
      education_system: "general",
      track: "general_literary",
    });
    assert.equal(universityAppMatchesProfile(secondaryApp, science), true);
    assert.equal(universityAppMatchesProfile(secondaryApp, literary), false);
  });

  test("draft/archived and not-onboarded never match", () => {
    assert.equal(
      universityAppMatchesProfile(app({ status: "draft" }), engineering),
      false,
    );
    assert.equal(
      universityAppMatchesProfile(
        app({}),
        profile({ onboarding_completed: false }),
      ),
      false,
    );
    assert.equal(universityAppMatchesProfile(app({}), null), false);
  });
});

describe("isUniversityProfile / validOptionalUrl", () => {
  test("requires onboarded university segment with faculty", () => {
    assert.equal(isUniversityProfile(engineering), true);
    assert.equal(isUniversityProfile(profile({ track: null })), false);
    assert.equal(
      isUniversityProfile(profile({ stage: "secondary" })),
      false,
    );
    assert.equal(isUniversityProfile(null), false);
  });

  test("optional URL: empty ok, http(s) ok, anything else rejected", () => {
    assert.equal(validOptionalUrl(""), true);
    assert.equal(validOptionalUrl("https://example.org/x"), true);
    assert.equal(validOptionalUrl("http://example.org"), true);
    assert.equal(validOptionalUrl("javascript:alert(1)"), false);
    assert.equal(validOptionalUrl("example.org"), false);
  });
});
