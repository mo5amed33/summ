// Frontend unit tests: Node's built-in runner + type stripping, no
// new dependencies. Run with `npm test` (Node >= 22.6).
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  educationSystemOptions,
  governorateOptions,
  gradeOptions,
  isSegmentComplete,
  normalizeGovernorate,
  validBirthYearForSegment,
  defaultEducationSystem,
  opportunityTrackOptions,
  stageAgeHints,
  trackOptions,
  trackRequired,
  type Segment,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
} from "./taxonomy.ts";

const youth: Segment = {
  stage: "youth",
  grade: "preparatory_1",
  educationSystem: "government_arabic",
  track: "",
};
const secondary: Segment = {
  stage: "secondary",
  grade: "secondary_1",
  educationSystem: "general",
  track: "general_science",
};
const university: Segment = {
  stage: "university",
  grade: "year_1",
  educationSystem: "public_university",
  track: "engineering",
};

describe("isSegmentComplete", () => {
  test("accepts one exact segment per stage", () => {
    assert.equal(isSegmentComplete(youth), true);
    assert.equal(isSegmentComplete(secondary), true);
    assert.equal(isSegmentComplete(university), true);
    assert.equal(
      isSegmentComplete({ ...university, grade: "graduate" }),
      true,
    );
  });

  test("rejects missing stage/grade; system is no longer asked", () => {
    assert.equal(isSegmentComplete({ ...secondary, stage: "" }), false);
    assert.equal(isSegmentComplete({ ...secondary, grade: "" }), false);
    assert.equal(
      isSegmentComplete({ ...secondary, educationSystem: "" }),
      true,
    );
    assert.equal(stageAgeHints.youth, "من 6 لـ15 سنة");
    assert.equal(
      defaultEducationSystem({ ...secondary, educationSystem: "", track: "azhari_science" }),
      "azhari",
    );
  });

  test("rejects values from another stage (no cross-stage leakage)", () => {
    assert.equal(
      isSegmentComplete({ ...secondary, grade: "year_1" }),
      false,
    );
    assert.equal(
      isSegmentComplete({ ...university, grade: "secondary_3" }),
      false,
    );
    assert.equal(
      isSegmentComplete({ ...youth, educationSystem: "general" }),
      false,
    );
    assert.equal(
      isSegmentComplete({ ...university, track: "general_science" }),
      false,
    );
  });

  test("track is required for secondary/university and forbidden for youth", () => {
    assert.equal(trackRequired("youth"), false);
    assert.equal(trackRequired("secondary"), true);
    assert.equal(trackRequired("university"), true);
    assert.equal(isSegmentComplete({ ...secondary, track: "" }), false);
    assert.equal(isSegmentComplete({ ...university, track: "" }), false);
    assert.equal(
      isSegmentComplete({ ...youth, track: "general_science" }),
      false,
    );
  });

  test("secondary track must belong to the chosen system", () => {
    assert.equal(
      isSegmentComplete({ ...secondary, track: "azhari_science" }),
      false,
    );
    assert.equal(
      isSegmentComplete({
        stage: "secondary",
        grade: "secondary_2",
        educationSystem: "azhari",
        track: "azhari_science",
      }),
      true,
    );
  });
});

describe("taxonomy option lists", () => {
  test("grades/systems are disjoint across stages except shared names", () => {
    const youthGrades = new Set(gradeOptions.youth.map((o) => o.value));
    for (const option of gradeOptions.secondary) {
      assert.equal(youthGrades.has(option.value), false, option.value);
    }
    for (const option of gradeOptions.university) {
      assert.equal(youthGrades.has(option.value), false, option.value);
    }
    // No duplicate values inside any single list.
    for (const options of [
      ...Object.values(gradeOptions),
      ...Object.values(educationSystemOptions),
    ]) {
      const values = options.map((o) => o.value);
      assert.equal(new Set(values).size, values.length);
    }
  });

  test("governorates are exactly the 27 Egyptian governorates, unique", () => {
    assert.equal(governorateOptions.length, 27);
    const values = governorateOptions.map((o) => o.value);
    assert.equal(new Set(values).size, 27);
    assert.ok(values.includes("القاهرة"));
    assert.ok(values.includes("الدقهلية"));
    assert.ok(values.includes("جنوب سيناء"));
  });

  test("trackOptions: youth none, university faculties, secondary by system", () => {
    assert.deepEqual(trackOptions(youth), []);
    assert.ok(
      trackOptions(university).some((o) => o.value === "pharmacy"),
    );
    assert.deepEqual(
      trackOptions({ ...secondary, educationSystem: "stem" }).map(
        (o) => o.value,
      ),
      ["stem"],
    );
    assert.deepEqual(
      trackOptions({ ...secondary, educationSystem: "unknown" }),
      [],
    );
  });

  test("opportunityTrackOptions unions selected secondary systems only", () => {
    const general = opportunityTrackOptions("secondary", ["general"]);
    assert.ok(general.some((o) => o.value === "general_science"));
    assert.equal(
      general.some((o) => o.value === "azhari_science"),
      false,
    );
    const all = opportunityTrackOptions("secondary", []);
    assert.ok(all.some((o) => o.value === "azhari_science"));
    assert.deepEqual(opportunityTrackOptions("youth", []), []);
    assert.ok(
      opportunityTrackOptions("university", []).some(
        (o) => o.value === "engineering",
      ),
    );
  });
});


test("governorate free text is spelling-corrected to canonical name", () => {
  assert.equal(normalizeGovernorate("الدقهليه"), "الدقهلية");
  assert.equal(normalizeGovernorate("اسكندرية"), "الإسكندرية");
  assert.equal(normalizeGovernorate("  القاهرة "), "القاهرة");
  assert.equal(normalizeGovernorate("كفرالشيخ"), "كفر الشيخ");
  assert.equal(normalizeGovernorate("لندن"), null);
  assert.equal(normalizeGovernorate(""), null);
});

test("birth date must fit stage/grade with one year slack", () => {
  const sec1 = { stage: "secondary" as const, grade: "secondary_1", educationSystem: "general", track: "general_science" };
  assert.equal(validBirthYearForSegment("2010-05-01", sec1, 2026), 2010); // age 16
  assert.equal(validBirthYearForSegment("2009-05-01", sec1, 2026), 2009); // +1 slack
  assert.equal(validBirthYearForSegment("2008-05-01", sec1, 2026), null); // too old
  assert.equal(validBirthYearForSegment("2013-05-01", sec1, 2026), null); // too young
  assert.equal(validBirthYearForSegment("2010-02-30", sec1, 2026), null); // invalid day
  const uni1 = { stage: "university" as const, grade: "year_1", educationSystem: "public_university", track: "engineering" };
  assert.equal(validBirthYearForSegment("2008-01-01", uni1, 2026), 2008);
  assert.equal(validBirthYearForSegment("2012-01-01", uni1, 2026), null);
});
