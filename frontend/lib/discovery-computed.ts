/**
 * Recomputation of candidate fields that discovery derives at extraction
 * time and stores denormalized (evidence.missing_fields /
 * missing_fields_ar / quality_label_ar / priority_score and the
 * missing_* warnings).
 *
 * An admin edit must refresh these in the same write, otherwise the
 * review queue keeps showing e.g. «ناقصها موعد» after the admin filled
 * the deadline (audit 2026-12-19, "admin-edit merge staleness"). The
 * rules mirror backend/app/services/discovery.py
 * (compute_missing_fields / refresh_missing_fields / candidate_quality)
 * so frontend, backend, and the DB trigger in migration 202612190007
 * agree. Pure module (no imports) so it is unit-testable under Node.
 */

export type CandidateComputedInput = {
  title: string;
  provider: string;
  description: string;
  category: string;
  stage: string;
  grades: string[];
  deadline: string;
  applicationUrl: string;
  sourceUrl: string;
  requirements: string;
  /** Explicitly-free confirmation; null = not established. */
  isFree: boolean | null;
  confidence: number | null;
  warnings: string[];
  /** Title as extracted, to detect an admin fixing a generic title. */
  originalTitle?: string;
};

export const missingFieldLabelsAr: Record<string, string> = {
  title: "العنوان",
  provider: "الجهة المقدمة",
  description: "الوصف",
  category: "التصنيف",
  stage: "المرحلة",
  grades: "الصف/السنة",
  deadline: "الموعد النهائي",
  application_url: "رابط التقديم",
  source_url: "رابط المصدر",
  requirements: "شروط التقديم",
  free_confirmation: "تأكيد إنها مجانية",
};

/** Missing any of these keeps a candidate out of «جاهزة» (backend CORE). */
export const coreMissingFields = new Set([
  "title",
  "provider",
  "description",
  "category",
  "stage",
  "grades",
  "deadline",
  "source_url",
  "free_confirmation",
]);

/**
 * Warnings that must keep a candidate out of «جاهزة» (and out of the
 * bulk-approve-as-drafts pile) until a human reviews them. Mirrors the
 * backend BLOCKING_REVIEW_WARNINGS set, plus the AI verdicts. NOTE the
 * backend writes `ai_not_student_opportunity` — the frontend used to
 * look for `not_student_opportunity`, so "not a student opportunity"
 * candidates could land in the ready pile (audit 2026-12-20). The
 * legacy spelling stays listed so old rows are still caught.
 */
export const blockingReviewWarnings = new Set([
  "ai_not_student_opportunity",
  "not_student_opportunity",
  "paid_opportunity",
  "free_and_paid_conflict",
  "free_not_confirmed",
  "low_relevance",
  "old_or_report_content",
  "closed_event_announcement",
  "closed_registration",
  "possible_duplicate",
  "competing_deadlines",
  "ambiguous_stage",
  "stage_keyword_conflict",
  "competing_stage_evidence",
  "deadline_not_explicit",
  "stage_not_explicit",
  "grades_not_explicit",
  "category_not_explicit",
  "generic_title_unresolved",
  "targeting_inferred_unverified",
  "deadline_passed",
]);

export function blockingWarningsPresent(warnings: string[]): string[] {
  return warnings.filter((warning) => blockingReviewWarnings.has(warning));
}

/**
 * Subset that is disqualifying on its own (not a student opportunity,
 * paid, stale/closed, low relevance): always the weak pile, never
 * «ناقصها حاجة واحدة». The remaining blocking warnings only bar the
 * ready pile — an otherwise-complete candidate goes to one-missing
 * for a human decision instead of being buried as weak news.
 */
export const hardWeakWarnings = new Set([
  "ai_not_student_opportunity",
  "not_student_opportunity",
  "paid_opportunity",
  "free_and_paid_conflict",
  "low_relevance",
  "old_or_report_content",
  "closed_event_announcement",
  "closed_registration",
]);

export function computeMissingFields(input: CandidateComputedInput): string[] {
  const checks: Array<[string, boolean]> = [
    // A generic extracted title («سجل الآن») counts as missing until
    // the admin actually rewrites it (backend compute_missing_fields).
    [
      "title",
      Boolean(input.title.trim()) &&
        !(
          input.warnings.includes("generic_title_unresolved") &&
          input.originalTitle !== undefined &&
          input.title.trim() === input.originalTitle.trim()
        ),
    ],
    ["provider", Boolean(input.provider.trim())],
    ["description", Boolean(input.description.trim())],
    ["category", Boolean(input.category)],
    ["stage", Boolean(input.stage)],
    ["grades", input.grades.length > 0],
    ["deadline", Boolean(input.deadline)],
    ["application_url", Boolean(input.applicationUrl.trim())],
    ["source_url", Boolean(input.sourceUrl.trim())],
    ["requirements", Boolean(input.requirements.trim())],
    ["free_confirmation", input.isFree === true],
  ];
  return checks.filter(([, present]) => !present).map(([name]) => name);
}

/**
 * Warnings after an edit: missing_* are rebuilt from scratch, presence
 * warnings the edit resolved are dropped, deadline_passed is re-synced
 * with the (possibly new) deadline, and extraction-judgement warnings
 * (low_relevance, closed_event_announcement, old_or_report_content,
 * possible_duplicate, ambiguous_stage, …) are preserved — an edit does
 * not prove them wrong.
 */
export function recomputeWarnings(
  input: CandidateComputedInput,
  missing: string[],
  todayKey: string,
): string[] {
  const resolved = new Set<string>();
  if (input.deadline) resolved.add("deadline_not_explicit");
  if (input.stage) resolved.add("stage_not_explicit");
  if (input.grades.length > 0) resolved.add("grades_not_explicit");
  if (input.category) resolved.add("category_not_explicit");
  if (input.description.trim()) resolved.add("description_missing");
  if (
    input.originalTitle !== undefined &&
    input.title.trim() !== input.originalTitle.trim()
  ) {
    resolved.add("generic_title_unresolved");
  }
  const warnings = input.warnings.filter(
    (warning) =>
      !warning.startsWith("missing_") &&
      warning !== "deadline_passed" &&
      !resolved.has(warning),
  );
  warnings.push(...missing.map((field) => `missing_${field}`));
  if (input.deadline && input.deadline.slice(0, 10) < todayKey) {
    warnings.push("deadline_passed");
  }
  return [...new Set(warnings)].sort();
}

export function candidateQuality(
  input: CandidateComputedInput,
  missing: string[],
  todayKey: string,
): { labelAr: string; priorityScore: number } {
  if (input.warnings.includes("old_or_report_content")) {
    return { labelAr: "قديمة محتملة", priorityScore: -100 };
  }
  const confidence = Math.min(100, Math.max(0, input.confidence ?? 0));
  let score = confidence;
  if (input.deadline && input.deadline.slice(0, 10) >= todayKey) {
    const days = Math.round(
      (Date.parse(`${input.deadline.slice(0, 10)}T12:00:00Z`) -
        Date.parse(`${todayKey}T12:00:00Z`)) /
        86_400_000,
    );
    if (Number.isFinite(days) && days >= 0) {
      score += Math.max(0, 30 - Math.min(days, 30));
    }
  }
  const missingSet = new Set(missing);
  const coreMissing = [...coreMissingFields].some((field) =>
    missingSet.has(field),
  );
  // A complete-looking candidate with a dangerous warning (paid,
  // not-a-student-opportunity, possible duplicate, competing
  // deadlines, ambiguous stage…) is never «جاهزة».
  const blocked = blockingWarningsPresent(input.warnings).length > 0;
  if (!coreMissing && !blocked && confidence >= 60) {
    return { labelAr: "جاهزة", priorityScore: score + 50 };
  }
  const labels: Array<[string, string]> = [
    ["deadline", "موعد لم يحدد"],
    ["stage", "ناقصها مرحلة"],
    ["application_url", "ناقصها رابط تقديم"],
    ["description", "ناقصها وصف"],
  ];
  for (const [field, labelAr] of labels) {
    if (missingSet.has(field)) return { labelAr, priorityScore: score };
  }
  return { labelAr: "محتاجة مراجعة", priorityScore: score };
}

export type CandidateComputed = {
  missingFields: string[];
  missingFieldsAr: string[];
  warnings: string[];
  qualityLabelAr: string;
  priorityScore: number;
};

export function recomputeCandidateComputed(
  input: CandidateComputedInput,
  todayKey: string,
): CandidateComputed {
  const missingFields = computeMissingFields(input);
  const warnings = recomputeWarnings(input, missingFields, todayKey);
  // Quality is judged on the post-edit warnings: an admin filling the
  // deadline resolves deadline_not_explicit in the same write, so the
  // label must not stay blocked by the pre-edit warning list.
  const { labelAr, priorityScore } = candidateQuality(
    { ...input, warnings },
    missingFields,
    todayKey,
  );
  return {
    missingFields,
    missingFieldsAr: missingFields.map(
      (field) => missingFieldLabelsAr[field] ?? field,
    ),
    warnings,
    qualityLabelAr: labelAr,
    priorityScore,
  };
}

/** is_free as stored by discovery: evidence.constraints.is_free. */
export function candidateIsFree(evidence: unknown): boolean | null {
  if (!evidence || typeof evidence !== "object") return null;
  const constraints = (evidence as Record<string, unknown>).constraints;
  if (!constraints || typeof constraints !== "object") return null;
  const value = (constraints as Record<string, unknown>).is_free;
  return typeof value === "boolean" ? value : null;
}

/** Batch-review piles shown to the admin; grouping never publishes/deletes. */
export type CandidateReviewPile = "ready" | "one_missing" | "weak";

export type CandidatePileInput = CandidateComputedInput & {
  status: string;
  educationSystems?: string[];
  tracks?: string[];
  governorates?: string[];
  /** Backend evidence.targeting_score; recomputed from explicit fields if absent. */
  targetingScore?: number | null;
  inferredTargetingScore?: number | null;
  hasInferredTargeting?: boolean;
  applicationLinkVerified?: boolean;
};

export type CandidatePileResult = {
  pile: CandidateReviewPile;
  targetingScore: number;
  gaps: string[];
  reasonsAr: string[];
};

export const candidateReviewPileLabelsAr: Record<CandidateReviewPile, string> = {
  ready: "جاهزة تقريبًا",
  one_missing: "ناقصها حاجة واحدة",
  weak: "أخبار ضعيفة",
};

const pileGapLabelsAr: Record<string, string> = {
  deadline: "موعد لم يحدد",
  targeting: "الاستهداف محتاج تأكيد",
  inferred_targeting: "الاستهداف مستنتج من العنوان",
  application_link: "رابط التقديم مش متحقق منه",
  free_confirmation: "المجانية مش مؤكدة",
  confidence: "الثقة محتاجة مراجعة",
  completeness: "بيانات أساسية ناقصة",
};

export function explicitTargetingScore(input: CandidatePileInput): number {
  if (typeof input.targetingScore === "number" && Number.isFinite(input.targetingScore)) {
    return Math.min(100, Math.max(0, input.targetingScore));
  }
  const grades = new Set(input.grades).size;
  return (
    (input.stage ? 30 : 0) +
    (grades === 0 ? 0 : grades <= 2 ? 25 : grades <= 4 ? 20 : 12) +
    ((input.educationSystems?.length ?? 0) > 0 ? 15 : 0) +
    ((input.tracks?.length ?? 0) > 0 ? 20 : 0) +
    ((input.governorates?.length ?? 0) > 0 ? 10 : 0)
  );
}

export function classifyCandidateReviewPile(
  input: CandidatePileInput,
  todayKey: string,
): CandidatePileResult | null {
  if (input.status !== "pending" && input.status !== "needs_review") return null;
  const targetingScore = explicitTargetingScore(input);
  const missing = computeMissingFields(input);
  const confidence = input.confidence ?? 0;
  const expired = Boolean(input.deadline && input.deadline.slice(0, 10) < todayKey);
  const blockingWarnings = blockingWarningsPresent(input.warnings);
  const weakWarnings = blockingWarnings.filter((warning) =>
    hardWeakWarnings.has(warning),
  );

  const gaps: string[] = [];
  if (!input.deadline) gaps.push("deadline");
  if (!input.stage || input.grades.length === 0 || targetingScore < 55) {
    gaps.push(input.hasInferredTargeting && !input.stage ? "inferred_targeting" : "targeting");
  }
  if (!input.applicationUrl.trim() || !input.applicationLinkVerified) {
    gaps.push("application_link");
  }
  if (input.isFree !== true) gaps.push("free_confirmation");
  if (confidence < 60) gaps.push("confidence");
  const otherCoreMissing = missing.filter(
    (field) => !["deadline", "stage", "grades", "application_url", "free_confirmation"].includes(field),
  );
  if (otherCoreMissing.length > 0) gaps.push("completeness");

  const ready =
    gaps.length === 0 && !expired && blockingWarnings.length === 0;
  if (ready) {
    return {
      pile: "ready",
      targetingScore,
      gaps,
      reasonsAr: ["استهداف دقيق", "موعد ورابط تقديم ومجانية مؤكدة"],
    };
  }

  const blockingReasonAr: Record<string, string> = {
    ai_not_student_opportunity: "مش فرصة طلاب",
    not_student_opportunity: "مش فرصة طلاب",
    paid_opportunity: "مدفوعة أو فيها رسوم",
    free_and_paid_conflict: "المجانية متضاربة",
    free_not_confirmed: "المجانية مش مؤكدة",
    old_or_report_content: "قديمة أو تقرير",
    closed_event_announcement: "إعلان مغلق",
    closed_registration: "التسجيل مقفول",
    possible_duplicate: "ممكن تكون مكررة",
    competing_deadlines: "مواعيد متضاربة",
    ambiguous_stage: "المرحلة ملتبسة",
    stage_keyword_conflict: "المرحلة متضاربة",
    competing_stage_evidence: "أدلة مرحلة متضاربة",
    deadline_not_explicit: "الموعد مش صريح في المصدر",
    stage_not_explicit: "المرحلة مش صريحة في المصدر",
    grades_not_explicit: "الصفوف مش صريحة في المصدر",
    category_not_explicit: "التصنيف مش صريح في المصدر",
    generic_title_unresolved: "العنوان عام ومش محسوم",
    targeting_inferred_unverified: "الاستهداف مستنتج ومش متحقق منه",
    deadline_passed: "الموعد فات",
  };
  const inferredScore = input.inferredTargetingScore ?? 0;
  const targetingPlausible =
    targetingScore >= 30 || (input.hasInferredTargeting && inferredScore >= 30);
  // A review-blocking warning counts as the one missing thing when
  // everything else is complete; combined with a real gap it is two
  // problems, so the candidate stays weak. Inferred targeting already
  // surfaces as its own gap, so it is not counted twice.
  const reviewWarnings = blockingWarnings.filter(
    (warning) =>
      !hardWeakWarnings.has(warning) &&
      !(
        warning === "targeting_inferred_unverified" &&
        gaps.includes("inferred_targeting")
      ),
  );
  const oneMissing =
    ((gaps.length === 1 && reviewWarnings.length === 0) ||
      (gaps.length === 0 && reviewWarnings.length > 0)) &&
    !expired &&
    input.isFree !== false &&
    weakWarnings.length === 0 &&
    confidence >= 40 &&
    targetingPlausible &&
    Boolean(input.applicationUrl.trim() || input.sourceUrl.trim());
  if (oneMissing) {
    return {
      pile: "one_missing",
      targetingScore,
      gaps,
      reasonsAr:
        gaps.length === 1
          ? [pileGapLabelsAr[gaps[0]] ?? gaps[0]]
          : reviewWarnings.map(
              (warning) => blockingReasonAr[warning] ?? "محتاجة مراجعة",
            ),
    };
  }

  const reasonsAr = [
    ...blockingWarnings.map(
      (warning) => blockingReasonAr[warning] ?? "صلة ضعيفة بالطلاب",
    ),
    ...(expired ? ["الموعد فات"] : []),
    ...gaps.map((gap) => pileGapLabelsAr[gap] ?? gap),
  ];
  return {
    pile: "weak",
    targetingScore,
    gaps,
    reasonsAr: [...new Set(reasonsAr)].slice(0, 4),
  };
}

export function groupCandidateReviewPiles<T>(
  items: T[],
  classify: (item: T) => CandidatePileResult | null,
): Record<CandidateReviewPile, T[]> & { outside: T[] } {
  const grouped: Record<CandidateReviewPile, T[]> & { outside: T[] } = {
    ready: [],
    one_missing: [],
    weak: [],
    outside: [],
  };
  for (const item of items) {
    const result = classify(item);
    if (result) grouped[result.pile].push(item);
    else grouped.outside.push(item);
  }
  return grouped;
}


/** The only candidate status buckets Mohamed wants in admin discovery. */
export type CandidateStatusBucket =
  | "needs_review"
  | "approved"
  | "rejected"
  | "expired";

export function candidateStatusBucket(
  status: string,
  deadline?: string | null,
  todayKey?: string,
): CandidateStatusBucket {
  if (status === "approved") return "approved";
  if (status === "rejected" || status === "duplicate") return "rejected";
  if (
    status === "expired" ||
    (deadline && todayKey && deadline.slice(0, 10) < todayKey)
  ) {
    return "expired";
  }
  return "needs_review";
}

export type CandidateReviewVisibilityInput = {
  status: string;
  approved_opportunity_id?: string | null;
  approvedOpportunityId?: string | null;
};

/**
 * Once a candidate has been accepted into an opportunity (draft or
 * published), it no longer belongs in discovery review at all. The
 * linked opportunity is managed from the opportunities admin instead.
 */
export function isAcceptedOrPublishedCandidate(
  candidate: CandidateReviewVisibilityInput,
): boolean {
  return (
    candidate.status === "approved" ||
    Boolean(candidate.approved_opportunity_id) ||
    Boolean(candidate.approvedOpportunityId)
  );
}

export function visibleDiscoveryReviewCandidates<
  T extends CandidateReviewVisibilityInput,
>(candidates: T[]): T[] {
  return candidates.filter(
    (candidate) => !isAcceptedOrPublishedCandidate(candidate),
  );
}

/**
 * One non-contradictory row label. Terminal/accepted candidates never
 * inherit a stale extraction-quality label such as «محتاجة مراجعة»,
 * and a needs-review candidate does not repeat that exact label twice.
 */
export function candidateRowLabel(
  qualityLabelAr: string,
  candidate: CandidateReviewVisibilityInput & { deadline?: string | null },
  todayKey: string,
  language: "ar" | "en" = "ar",
): string {
  if (isAcceptedOrPublishedCandidate(candidate)) {
    return language === "ar" ? "مقبولة" : "Approved";
  }
  const bucket = candidateStatusBucket(
    candidate.status,
    candidate.deadline,
    todayKey,
  );
  if (bucket === "rejected") return language === "ar" ? "مرفوضة" : "Rejected";
  if (bucket === "expired") return language === "ar" ? "منتهية" : "Expired";
  const needsReview = language === "ar" ? "محتاجة مراجعة" : "Needs review";
  // The end-date box already says «موعد لم يحدد»; don't repeat it in the
  // row badge above the same card.
  return qualityLabelAr === "محتاجة مراجعة" || qualityLabelAr === "موعد لم يحدد"
    ? needsReview
    : `${qualityLabelAr} • ${needsReview}`;
}

function evidenceRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Explicit opportunity start date from evidence; never invent one. */
export function candidateStartDate(evidence: unknown): string | null {
  const record = evidenceRecord(evidence);
  for (const key of [
    "start_date",
    "starts_on",
    "start_at",
    "application_start_date",
    "event_start_date",
  ]) {
    const value = record[key];
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
      return value.slice(0, 10);
    }
  }
  return null;
}

/** Age range extracted into evidence.constraints, if present. */
export function candidateAgeLabel(
  evidence: unknown,
  language: "ar" | "en" = "ar",
): string | null {
  const constraints = evidenceRecord(evidenceRecord(evidence).constraints);
  const min = constraints.age_min;
  const max = constraints.age_max;
  const hasMin = typeof min === "number" && Number.isFinite(min);
  const hasMax = typeof max === "number" && Number.isFinite(max);
  if (hasMin && hasMax) {
    return language === "ar" ? `من ${min} لـ${max} سنة` : `${min}–${max} years`;
  }
  if (hasMin) return language === "ar" ? `${min} سنة أو أكبر` : `${min}+ years`;
  if (hasMax) return language === "ar" ? `لحد ${max} سنة` : `up to ${max} years`;
  return null;
}
