import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  candidateAgeLabel,
  candidateRowLabel,
  candidateStartDate,
  candidateStatusBucket,
  isAcceptedOrPublishedCandidate,
  recomputeCandidateComputed,
  visibleDiscoveryReviewCandidates,
  type CandidateComputedInput,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension.
} from "./discovery-computed.ts";

const TODAY = "2026-12-19";

function input(
  overrides: Partial<CandidateComputedInput> = {},
): CandidateComputedInput {
  return {
    title: "منحة كاملة",
    provider: "جهة رسمية",
    description: "وصف واضح للفرصة",
    category: "scholarship",
    stage: "university",
    grades: ["year_1"],
    deadline: "2026-12-29",
    applicationUrl: "https://example.edu/apply",
    sourceUrl: "https://example.edu/news",
    requirements: "إيميل جامعي",
    isFree: true,
    confidence: 80,
    warnings: [],
    originalTitle: "منحة كاملة",
    ...overrides,
  };
}

describe("recomputeCandidateComputed (admin-edit staleness)", () => {
  test("complete candidate is ready with deadline-proximity priority", () => {
    const result = recomputeCandidateComputed(input(), TODAY);
    assert.deepEqual(result.missingFields, []);
    assert.equal(result.qualityLabelAr, "جاهزة");
    // 80 confidence + 20 proximity (10 days) + 50 ready bonus.
    assert.equal(result.priorityScore, 150);
    assert.deepEqual(result.warnings, []);
  });

  test("filling the deadline clears missing_* and deadline_not_explicit", () => {
    const before = recomputeCandidateComputed(
      input({ deadline: "", warnings: ["deadline_not_explicit"] }),
      TODAY,
    );
    assert.equal(before.qualityLabelAr, "موعد لم يحدد");
    assert.ok(before.warnings.includes("missing_deadline"));

    const after = recomputeCandidateComputed(
      input({ warnings: before.warnings }),
      TODAY,
    );
    assert.ok(!after.missingFields.includes("deadline"));
    assert.ok(!after.warnings.includes("missing_deadline"));
    assert.ok(!after.warnings.includes("deadline_not_explicit"));
    assert.equal(after.qualityLabelAr, "جاهزة");
  });

  test("extraction-judgement warnings survive an edit", () => {
    const result = recomputeCandidateComputed(
      input({
        warnings: ["low_relevance", "possible_duplicate", "ambiguous_stage"],
      }),
      TODAY,
    );
    assert.deepEqual(result.warnings, [
      "ambiguous_stage",
      "low_relevance",
      "possible_duplicate",
    ]);
  });

  test("deadline_passed is re-synced with the edited deadline", () => {
    const expired = recomputeCandidateComputed(
      input({ deadline: "2026-12-01" }),
      TODAY,
    );
    assert.ok(expired.warnings.includes("deadline_passed"));
    const fixed = recomputeCandidateComputed(
      input({ warnings: expired.warnings }),
      TODAY,
    );
    assert.ok(!fixed.warnings.includes("deadline_passed"));
  });

  test("unconfirmed free status blocks ready and is reported missing", () => {
    const result = recomputeCandidateComputed(input({ isFree: null }), TODAY);
    assert.deepEqual(result.missingFields, ["free_confirmation"]);
    assert.deepEqual(result.missingFieldsAr, ["تأكيد إنها مجانية"]);
    assert.notEqual(result.qualityLabelAr, "جاهزة");
  });

  test("old/report content stays lowest priority", () => {
    const result = recomputeCandidateComputed(
      input({ warnings: ["old_or_report_content"] }),
      TODAY,
    );
    assert.equal(result.qualityLabelAr, "قديمة محتملة");
    assert.equal(result.priorityScore, -100);
  });

  test("fixing a generic title clears generic_title_unresolved", () => {
    const result = recomputeCandidateComputed(
      input({
        title: "تدريب صيفي للمهندسين",
        originalTitle: "سجل الآن",
        warnings: ["generic_title_unresolved"],
      }),
      TODAY,
    );
    assert.ok(!result.warnings.includes("generic_title_unresolved"));
  });
});

import {
  classifyCandidateReviewPile,
  groupCandidateReviewPiles,
  type CandidatePileInput,
  // @ts-expect-error -- Node ESM needs the explicit .ts extension.
} from "./discovery-computed.ts";

function pileInput(overrides: Partial<CandidatePileInput> = {}): CandidatePileInput {
  return {
    ...input(),
    status: "needs_review",
    educationSystems: ["general"],
    tracks: ["engineering"],
    governorates: [],
    targetingScore: 90,
    applicationLinkVerified: true,
    ...overrides,
  };
}

describe("candidate batch-review piles", () => {
  test("complete precise candidate is ready", () => {
    const result = classifyCandidateReviewPile(pileInput(), TODAY);
    assert.equal(result?.pile, "ready");
    assert.deepEqual(result?.gaps, []);
  });

  test("undated otherwise-complete candidate is one-missing", () => {
    const result = classifyCandidateReviewPile(pileInput({ deadline: "" }), TODAY);
    assert.equal(result?.pile, "one_missing");
    assert.deepEqual(result?.gaps, ["deadline"]);
    assert.deepEqual(result?.reasonsAr, ["موعد لم يحدد"]);
  });

  test("inferred teacher targeting is one-missing, never ready", () => {
    const result = classifyCandidateReviewPile(
      pileInput({
        stage: "",
        grades: [],
        targetingScore: 0,
        hasInferredTargeting: true,
        inferredTargetingScore: 85,
        warnings: ["targeting_inferred_unverified"],
      }),
      TODAY,
    );
    assert.equal(result?.pile, "one_missing");
    assert.deepEqual(result?.gaps, ["inferred_targeting"]);
  });

  test("general news with several gaps is weak", () => {
    const result = classifyCandidateReviewPile(
      pileInput({
        stage: "",
        grades: [],
        deadline: "",
        applicationUrl: "",
        applicationLinkVerified: false,
        isFree: null,
        confidence: 35,
        targetingScore: 0,
        warnings: ["low_relevance"],
      }),
      TODAY,
    );
    assert.equal(result?.pile, "weak");
    assert.ok((result?.gaps.length ?? 0) > 1);
  });

  test("paid and expired candidates never enter ready/one-missing", () => {
    assert.equal(
      classifyCandidateReviewPile(pileInput({ isFree: false }), TODAY)?.pile,
      "weak",
    );
    assert.equal(
      classifyCandidateReviewPile(pileInput({ deadline: "2026-12-01" }), TODAY)?.pile,
      "weak",
    );
  });

  test("ai_not_student_opportunity (backend spelling) is never ready", () => {
    // Regression: the frontend used to look for not_student_opportunity
    // while the backend writes ai_not_student_opportunity, so these
    // could enter the ready/bulk-approve pile.
    for (const warning of ["ai_not_student_opportunity", "paid_opportunity", "low_relevance"]) {
      const result = classifyCandidateReviewPile(
        pileInput({ warnings: [warning] }),
        TODAY,
      );
      assert.equal(result?.pile, "weak", warning);
    }
    assert.equal(
      recomputeCandidateComputed(
        input({ warnings: ["ai_not_student_opportunity"] }),
        TODAY,
      ).qualityLabelAr,
      "محتاجة مراجعة",
    );
  });

  test("dangerous review warnings bar ready but keep one-missing review", () => {
    for (const warning of [
      "possible_duplicate",
      "competing_deadlines",
      "ambiguous_stage",
      "deadline_not_explicit",
    ]) {
      const result = classifyCandidateReviewPile(
        pileInput({ warnings: [warning] }),
        TODAY,
      );
      assert.equal(result?.pile, "one_missing", warning);
      // deadline_not_explicit is resolved by the recompute itself when
      // a deadline is present (admin filled it); the pile above still
      // bars ready on the raw stored warning.
      if (warning !== "deadline_not_explicit") {
        assert.notEqual(
          recomputeCandidateComputed(input({ warnings: [warning] }), TODAY)
            .qualityLabelAr,
          "جاهزة",
          warning,
        );
      }
    }
    // Warning + a real gap is two problems: weak, not one-missing.
    assert.equal(
      classifyCandidateReviewPile(
        pileInput({ deadline: "", warnings: ["possible_duplicate"] }),
        TODAY,
      )?.pile,
      "weak",
    );
  });

  test("approved candidates stay outside piles and grouping preserves order", () => {
    const items = [
      { id: "weak", value: pileInput({ confidence: 20, deadline: "" }) },
      { id: "ready", value: pileInput() },
      { id: "approved", value: pileInput({ status: "approved" }) },
      { id: "missing", value: pileInput({ deadline: "" }) },
    ];
    const grouped = groupCandidateReviewPiles(items, (item) =>
      classifyCandidateReviewPile(item.value, TODAY),
    );
    assert.deepEqual(grouped.ready.map((item) => item.id), ["ready"]);
    assert.deepEqual(grouped.one_missing.map((item) => item.id), ["missing"]);
    assert.deepEqual(grouped.weak.map((item) => item.id), ["weak"]);
    assert.deepEqual(grouped.outside.map((item) => item.id), ["approved"]);
  });
});


describe("simplified admin discovery statuses and summary", () => {
  test("only needs-review/rejected/expired buckets are shown in review", () => {
    assert.equal(candidateStatusBucket("pending", null, TODAY), "needs_review");
    assert.equal(candidateStatusBucket("needs_review", "2026-12-20", TODAY), "needs_review");
    assert.equal(candidateStatusBucket("duplicate", null, TODAY), "rejected");
    assert.equal(candidateStatusBucket("needs_review", "2026-12-01", TODAY), "expired");
    assert.equal(candidateStatusBucket("approved", "2026-12-01", TODAY), "approved");
  });

  test("accepted or linked candidates are hidden from discovery review entirely", () => {
    const candidates = [
      { id: "review", status: "needs_review", approved_opportunity_id: null },
      { id: "approved", status: "approved", approved_opportunity_id: null },
      // A linked opportunity means accepted/published even if a stale row
      // still carries a review status.
      { id: "linked", status: "needs_review", approved_opportunity_id: "opp-1" },
      { id: "rejected", status: "rejected", approved_opportunity_id: null },
      { id: "expired", status: "expired", approved_opportunity_id: null },
    ];
    assert.equal(isAcceptedOrPublishedCandidate(candidates[1]), true);
    assert.equal(isAcceptedOrPublishedCandidate(candidates[2]), true);
    assert.deepEqual(
      visibleDiscoveryReviewCandidates(candidates).map((candidate) => candidate.id),
      ["review", "rejected", "expired"],
    );
  });

  test("row label never says needs-review beside approved/rejected/expired", () => {
    assert.equal(
      candidateRowLabel(
        "محتاجة مراجعة",
        { status: "approved", approved_opportunity_id: "opp-1", deadline: "2027-07-31" },
        TODAY,
      ),
      "مقبولة",
    );
    assert.equal(
      candidateRowLabel("محتاجة مراجعة", { status: "rejected" }, TODAY),
      "مرفوضة",
    );
    assert.equal(
      candidateRowLabel(
        "محتاجة مراجعة",
        { status: "needs_review", deadline: "2026-12-01" },
        TODAY,
      ),
      "منتهية",
    );
    assert.equal(
      candidateRowLabel(
        "محتاجة مراجعة",
        { status: "needs_review", deadline: "2026-12-20" },
        TODAY,
      ),
      "محتاجة مراجعة",
    );
    assert.equal(
      candidateRowLabel(
        "موعد لم يحدد",
        { status: "needs_review", deadline: null },
        TODAY,
      ),
      "محتاجة مراجعة",
    );
    assert.equal(
      candidateRowLabel(
        "ناقصها مرحلة",
        { status: "needs_review", deadline: "2026-12-20" },
        TODAY,
      ),
      "ناقصها مرحلة • محتاجة مراجعة",
    );
  });

  test("start date and age come only from explicit evidence", () => {
    const evidence = {
      start_date: "2027-01-05T00:00:00Z",
      constraints: { age_min: 18, age_max: 25 },
    };
    assert.equal(candidateStartDate(evidence), "2027-01-05");
    assert.equal(candidateAgeLabel(evidence), "من 18 لـ25 سنة");
    assert.equal(candidateStartDate({}), null);
    assert.equal(candidateAgeLabel({}), null);
  });
});
