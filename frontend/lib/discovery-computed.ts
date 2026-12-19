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
  if (!coreMissing && confidence >= 60) {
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
  const { labelAr, priorityScore } = candidateQuality(
    input,
    missingFields,
    todayKey,
  );
  return {
    missingFields,
    missingFieldsAr: missingFields.map(
      (field) => missingFieldLabelsAr[field] ?? field,
    ),
    warnings: recomputeWarnings(input, missingFields, todayKey),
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
