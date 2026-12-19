// ADM-2: helpful-apps admin editing + optimistic concurrency.
// Pure logic lives in lib/admin-university-apps.ts; the component only
// wires it to Supabase (.eq guard + .maybeSingle()).
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  buildUniversityAppPayload,
  changeUniversityAppStage,
  changeUniversityAppSystems,
  emptyUniversityAppForm,
  formFromUniversityApp,
  isMissingStageColumns,
  isStaleUniversityAppWrite,
  slugifyUniversityApp,
  universityAppConcurrencyGuard,
  validateUniversityAppForm,
  type UniversityAppForm,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension.
} from "./admin-university-apps.ts";

type AnyApp = Parameters<typeof formFromUniversityApp>[0];

function app(overrides: Partial<AnyApp> = {}): AnyApp {
  return {
    id: "app-1",
    slug: "epsf-university",
    name: "EPSF",
    provider: "EPSF",
    summary: "Pharmacy students federation",
    description: null,
    category: "learning",
    logo_url: null,
    website_url: "https://www.epsfeg.org/",
    registration_url: null,
    android_url: null,
    ios_url: null,
    pricing_model: "free",
    price_note: null,
    university_years: [],
    faculties: ["pharmacy"],
    stage: "university",
    grades: [],
    tracks: ["pharmacy"],
    education_systems: [],
    registration_steps: [],
    requirements: [],
    source_url: "https://www.epsfeg.org/",
    verified: true,
    last_verified_at: "2026-12-18T12:00:00.000Z",
    status: "published",
    sort_order: 10,
    updated_at: "2026-12-19T00:00:00.000Z",
    ...overrides,
  } as AnyApp;
}

function form(overrides: Partial<UniversityAppForm> = {}): UniversityAppForm {
  return {
    ...emptyUniversityAppForm,
    slug: "example-app",
    name: "Example",
    summary: "Summary",
    websiteUrl: "https://example.edu/",
    ...overrides,
  };
}

describe("formFromUniversityApp (dual column pairs)", () => {
  test("unions university_years/grades and faculties/tracks without dupes", () => {
    const result = formFromUniversityApp(
      app({
        university_years: ["year_1"],
        grades: ["year_1", "year_2"],
        faculties: ["pharmacy"],
        tracks: ["pharmacy", "medicine"],
      }),
    );
    assert.deepEqual(result.grades, ["year_1", "year_2"]);
    assert.deepEqual(result.tracks, ["pharmacy", "medicine"]);
    assert.equal(result.stage, "university");
    assert.equal(result.lastVerifiedDate, "2026-12-18");
  });

  test("non-university rows ignore stale university columns", () => {
    const result = formFromUniversityApp(
      app({
        stage: "secondary",
        university_years: ["year_1"],
        faculties: ["engineering"],
        grades: ["secondary_3"],
        tracks: ["general_science"],
      }),
    );
    assert.deepEqual(result.grades, ["secondary_3"]);
    assert.deepEqual(result.tracks, ["general_science"]);
  });

  test("pre-migration row (no stage) defaults to university", () => {
    const result = formFromUniversityApp(
      app({ stage: undefined, grades: undefined, tracks: undefined }),
    );
    assert.equal(result.stage, "university");
    assert.deepEqual(result.tracks, ["pharmacy"]);
  });
});

describe("validateUniversityAppForm (stage isolation)", () => {
  test("valid published university form passes", () => {
    assert.deepEqual(
      validateUniversityAppForm(
        form({
          grades: ["year_1"],
          tracks: ["engineering"],
          educationSystems: ["public_university"],
          verified: true,
          sourceUrl: "https://example.edu/source",
          lastVerifiedDate: "2026-12-19",
          status: "published",
        }),
      ),
      [],
    );
  });

  test("cross-stage grade/system/track values are named and rejected", () => {
    const errors = validateUniversityAppForm(
      form({
        stage: "youth",
        grades: ["secondary_1"],
        educationSystems: ["public_university"],
        tracks: ["engineering"],
      }),
    );
    assert.ok(errors.some((e) => e.includes("secondary_1")));
    assert.ok(errors.some((e) => e.includes("public_university")));
    assert.ok(errors.some((e) => e.includes("النشء مالهاش مسار")));
  });

  test("secondary track must belong to the selected system", () => {
    const errors = validateUniversityAppForm(
      form({
        stage: "secondary",
        grades: ["secondary_3"],
        educationSystems: ["general"],
        tracks: ["technical_industrial"],
      }),
    );
    assert.ok(errors.some((e) => e.includes("technical_industrial")));
    // Empty systems = all systems in stage, so the track is allowed.
    assert.deepEqual(
      validateUniversityAppForm(
        form({
          stage: "secondary",
          grades: ["secondary_3"],
          educationSystems: [],
          tracks: ["technical_industrial"],
        }),
      ),
      [],
    );
  });

  test("published requires verified + source + date; unsafe URLs rejected", () => {
    const errors = validateUniversityAppForm(
      form({ status: "published", websiteUrl: "javascript:alert(1)" }),
    );
    assert.ok(errors.some((e) => e.includes("عشان تنشر")));
    assert.ok(errors.some((e) => e.includes("https://")));
  });
});

describe("stage/system changes clear or narrow targeting", () => {
  test("changeStage clears grades, tracks, and systems", () => {
    const result = changeUniversityAppStage(
      form({
        grades: ["year_1"],
        tracks: ["engineering"],
        educationSystems: ["public_university"],
      }),
      "secondary",
    );
    assert.equal(result.stage, "secondary");
    assert.deepEqual(result.grades, []);
    assert.deepEqual(result.tracks, []);
    assert.deepEqual(result.educationSystems, []);
  });

  test("changeSystems drops tracks of removed systems only", () => {
    const result = changeUniversityAppSystems(
      form({
        stage: "secondary",
        educationSystems: ["general", "technical"],
        tracks: ["general_science", "technical_industrial"],
      }),
      ["general"],
    );
    assert.deepEqual(result.tracks, ["general_science"]);
  });
});

describe("buildUniversityAppPayload (mirroring)", () => {
  test("university selection is written to both column pairs", () => {
    const payload = buildUniversityAppPayload(
      form({ grades: ["year_1"], tracks: ["engineering"] }),
      true,
    );
    assert.deepEqual(payload.university_years, ["year_1"]);
    assert.deepEqual(payload.faculties, ["engineering"]);
    assert.equal(payload.stage, "university");
    assert.deepEqual(payload.grades, ["year_1"]);
    assert.deepEqual(payload.tracks, ["engineering"]);
  });

  test("non-university rows clear university columns; youth tracks forced empty", () => {
    const payload = buildUniversityAppPayload(
      form({ stage: "youth", grades: ["primary_1"], tracks: ["engineering"] }),
      true,
    );
    assert.deepEqual(payload.university_years, []);
    assert.deepEqual(payload.faculties, []);
    assert.deepEqual(payload.tracks, []);
    assert.deepEqual(payload.grades, ["primary_1"]);
  });

  test("pre-202612180006 database: stage columns omitted, not faked", () => {
    const payload = buildUniversityAppPayload(form(), false);
    assert.equal("stage" in payload, false);
    assert.equal("grades" in payload, false);
    assert.equal("tracks" in payload, false);
  });
});

describe("optimistic concurrency", () => {
  test("guard pins id + the updated_at that was opened", () => {
    assert.deepEqual(universityAppConcurrencyGuard(app()), {
      id: "app-1",
      updated_at: "2026-12-19T00:00:00.000Z",
    });
  });

  test("missing updated_at fails closed (guards on empty, never matches)", () => {
    assert.equal(
      universityAppConcurrencyGuard(app({ updated_at: undefined }))
        .updated_at,
      "",
    );
  });

  test("no error + no row = stale write; error or row is not stale", () => {
    assert.equal(isStaleUniversityAppWrite(null, null), true);
    assert.equal(isStaleUniversityAppWrite({ message: "boom" }, null), false);
    assert.equal(isStaleUniversityAppWrite(null, { id: "app-1" }), false);
  });
});

describe("missing stage columns fallback detection", () => {
  test("PostgREST/schema-cache errors trigger the base-column fallback", () => {
    assert.equal(isMissingStageColumns({ code: "42703" }), true);
    assert.equal(isMissingStageColumns({ code: "PGRST204" }), true);
    assert.equal(
      isMissingStageColumns({ message: "Could not find the 'stage' column" }),
      true,
    );
    assert.equal(isMissingStageColumns({ message: "permission denied" }), false);
    assert.equal(isMissingStageColumns(null), false);
  });

  test("slugify keeps only [a-z0-9-]", () => {
    assert.equal(slugifyUniversityApp("Example App! 2026"), "example-app-2026");
  });
});
