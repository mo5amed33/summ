import {
  educationSystemOptions,
  gradeOptions,
  opportunityCategoryOptions,
  opportunityTrackOptions,
  type Stage,
  governorateOptions,
  // @ts-expect-error -- Node ESM tests need the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
} from "./taxonomy.ts";
// @ts-expect-error -- Node ESM tests need the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
import { cairoDateKey } from "./dates.ts";
import {
  candidateIsFree,
  candidateStatusBucket,
  classifyCandidateReviewPile,
  groupCandidateReviewPiles,
  isAcceptedOrPublishedCandidate,
  recomputeCandidateComputed,
  type CandidateComputedInput,
  type CandidatePileResult,
  type CandidateReviewPile,
// @ts-expect-error -- Node ESM tests need the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
} from "./discovery-computed.ts";

export {
  candidateAgeLabel,
  candidateReviewPileLabelsAr,
  candidateRowLabel,
  candidateStartDate,
  candidateStatusBucket,
  computeMissingFields,
  isAcceptedOrPublishedCandidate,
  recomputeCandidateComputed,
  visibleDiscoveryReviewCandidates,
  type CandidatePileResult,
  type CandidateReviewPile,
  type CandidateStatusBucket,
// @ts-expect-error -- Node ESM tests need the explicit .ts extension; tsconfig has no allowImportingTsExtensions.
} from "./discovery-computed.ts";

/**
 * Opportunity-discovery contract (admin review queue).
 *
 * Rows are produced by the backend discovery job into `discovery_sources`,
 * `discovery_runs`, and `opportunity_candidates`. Nothing here ever
 * publishes by itself: a candidate only becomes an opportunity when an
 * admin explicitly approves it in the review UI.
 */

export type DiscoveryParserType = "rss" | "atom" | "sitemap" | "html";

export type CandidateStatus =
  | "pending"
  | "needs_review"
  | "approved"
  | "rejected"
  | "duplicate"
  | "expired";

export type DiscoverySource = {
  id: string;
  slug: string;
  name_ar: string | null;
  name_en: string | null;
  provider: string | null;
  url: string;
  parser_type: DiscoveryParserType;
  allowed_domains: string[] | null;
  enabled: boolean;
  frequency_hours: number | null;
  disabled_reason: string | null;
  last_checked_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type DiscoveryRun = {
  id: string;
  trigger_type: string | null;
  dry_run: boolean | null;
  status: string | null;
  started_at: string | null;
  finished_at: string | null;
  sources_checked: number | null;
  pages_fetched: number | null;
  candidates_found: number | null;
  candidates_created: number | null;
  candidates_updated: number | null;
  duplicates: number | null;
  // The backend may store a count or a list of per-source errors.
  errors: unknown;
  error_summary: string | null;
  initiated_by: string | null;
  metadata: unknown;
};

export type OpportunityCandidate = {
  id: string;
  source_id: string | null;
  run_id: string | null;
  status: CandidateStatus;
  title: string | null;
  provider: string | null;
  description: string | null;
  category: string | null;
  stage: Stage | null;
  grades: string[] | null;
  education_systems: string[] | null;
  tracks: string[] | null;
  interests: string[] | null;
  governorates: string[] | null;
  deadline: string | null;
  application_url: string | null;
  source_url: string | null;
  // Stored either as free text or as a list of requirement lines.
  requirements: string | string[] | null;
  evidence: unknown;
  warnings: string[] | null;
  confidence: number | null;
  fingerprint: string | null;
  content_hash: string | null;
  first_seen_at: string | null;
  last_seen_at: string | null;
  review_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  approved_opportunity_id: string | null;
  extraction_method: string | null;
  raw_excerpt: string | null;
  created_at: string;
  updated_at: string;
};

export const discoverySourceColumns =
  "id,slug,name_ar,name_en,provider,url,parser_type,allowed_domains,enabled,frequency_hours,disabled_reason,last_checked_at,last_success_at,last_error,created_at,updated_at";

export const discoveryRunColumns =
  "id,trigger_type,dry_run,status,started_at,finished_at,sources_checked,pages_fetched,candidates_found,candidates_created,candidates_updated,duplicates,errors,error_summary,initiated_by,metadata";

export const opportunityCandidateColumns =
  "id,source_id,run_id,status,title,provider,description,category,stage,grades,education_systems,tracks,interests,governorates,deadline,application_url,source_url,requirements,evidence,warnings,confidence,fingerprint,content_hash,first_seen_at,last_seen_at,review_notes,reviewed_by,reviewed_at,approved_opportunity_id,extraction_method,raw_excerpt,created_at,updated_at";

export type BilingualLabel = { ar: string; en: string };

export function bilingualLabel(
  labels: Record<string, BilingualLabel>,
  value: string | null | undefined,
  language: "ar" | "en",
) {
  if (!value) return "";
  return labels[value]?.[language] ?? value;
}

export const candidateStatusOptions: Array<{
  value: CandidateStatus;
  labelAr: string;
  labelEn: string;
}> = [
  { value: "pending", labelAr: "جديدة", labelEn: "Pending" },
  { value: "needs_review", labelAr: "محتاجة مراجعة", labelEn: "Needs review" },
  { value: "approved", labelAr: "مقبولة", labelEn: "Approved" },
  { value: "rejected", labelAr: "مرفوضة", labelEn: "Rejected" },
  { value: "duplicate", labelAr: "مكررة", labelEn: "Duplicate" },
  { value: "expired", labelAr: "منتهية", labelEn: "Expired" },
];

export const candidateStatusLabels: Record<CandidateStatus, BilingualLabel> =
  Object.fromEntries(
    candidateStatusOptions.map((option) => [
      option.value,
      { ar: option.labelAr, en: option.labelEn },
    ]),
  ) as Record<CandidateStatus, BilingualLabel>;

export const parserTypeOptions: Array<{
  value: DiscoveryParserType;
  labelAr: string;
  labelEn: string;
}> = [
  { value: "rss", labelAr: "RSS", labelEn: "RSS" },
  { value: "atom", labelAr: "Atom", labelEn: "Atom" },
  { value: "sitemap", labelAr: "Sitemap", labelEn: "Sitemap" },
  { value: "html", labelAr: "صفحة HTML", labelEn: "HTML page" },
];

export const stageLabels: Record<Stage, BilingualLabel> = {
  youth: { ar: "النشء", en: "Youth" },
  secondary: { ar: "الثانوي", en: "Secondary" },
  university: { ar: "الجامعة والخريجون", en: "University & graduates" },
};

export type ConfidenceBand = "high" | "medium" | "low" | "unknown";

export const confidenceBandOptions: Array<{
  value: ConfidenceBand;
  labelAr: string;
  labelEn: string;
}> = [
  { value: "high", labelAr: "ثقة عالية 80+", labelEn: "High confidence 80+" },
  { value: "medium", labelAr: "ثقة متوسطة 50–79", labelEn: "Medium 50–79" },
  { value: "low", labelAr: "ثقة منخفضة أقل من 50", labelEn: "Low under 50" },
  { value: "unknown", labelAr: "بدون درجة ثقة", labelEn: "No confidence score" },
];

/**
 * Confidence is expected on a 0–100 scale (matching
 * opportunities.verification_confidence). A 0–1 fraction is tolerated and
 * scaled up so display, bands, and the approved opportunity stay consistent.
 */
export function normalizedConfidence(
  value: number | string | null | undefined,
) {
  if (value === null || value === undefined || value === "") return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  const scaled = numeric > 0 && numeric <= 1 ? numeric * 100 : numeric;
  return Math.min(100, Math.max(0, Math.round(scaled)));
}

export function confidenceBand(
  value: number | string | null | undefined,
): ConfidenceBand {
  const confidence = normalizedConfidence(value);
  if (confidence === null) return "unknown";
  if (confidence >= 80) return "high";
  if (confidence >= 50) return "medium";
  return "low";
}

export function isHttpUrl(value: string | null | undefined) {
  if (!value?.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Candidate source/application columns accept https URLs only in Postgres. */
export function isHttpsUrl(value: string | null | undefined) {
  if (!value?.trim()) return false;
  try {
    return new URL(value.trim()).protocol === "https:";
  } catch {
    return false;
  }
}

/** True when Supabase says a discovery table/column does not exist yet. */
export function isMissingDiscoveryTable(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; message?: unknown };
  const code = String(record.code ?? "");
  const message = String(record.message ?? "").toLowerCase();
  return (
    code === "42P01" || // undefined_table
    code === "42703" || // undefined_column
    code === "PGRST200" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("could not find the table") ||
    message.includes("could not find the") && message.includes("column")
  );
}

export function requirementsToText(
  requirements: OpportunityCandidate["requirements"],
) {
  if (!requirements) return "";
  if (Array.isArray(requirements)) {
    return requirements.filter(Boolean).join("\n");
  }
  return typeof requirements === "string"
    ? requirements
    : JSON.stringify(requirements);
}

/** Preserve the stored shape: list columns get lines, text columns get text. */
export function requirementsFromText(
  text: string,
  original: OpportunityCandidate["requirements"],
): string | string[] | null {
  const trimmed = text.trim();
  if (Array.isArray(original)) {
    return trimmed
      ? trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
      : [];
  }
  return trimmed;
}

const EVIDENCE_TEXT_KEYS = [
  "snippet",
  "text",
  "quote",
  "value",
  "excerpt",
  "evidence",
  "title",
  "deadline",
  "url",
  "source_url",
  "application_url",
];

/**
 * Flattens the evidence JSON into plain-text snippets. Evidence comes from
 * crawled pages, so it is only ever rendered as text — never as HTML and
 * never as a link the admin did not verify.
 */
export function evidenceSnippets(evidence: unknown, limit = 12): string[] {
  const snippets: string[] = [];
  const push = (value: string) => {
    const cleaned = value.trim().slice(0, 600);
    if (cleaned && !snippets.includes(cleaned)) snippets.push(cleaned);
  };
  const visit = (value: unknown, depth: number) => {
    if (snippets.length >= limit || depth > 3 || value === null || value === undefined) {
      return;
    }
    if (typeof value === "string") {
      push(value);
      return;
    }
    if (typeof value === "number" || typeof value === "boolean") return;
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1));
      return;
    }
    if (typeof value === "object") {
      const record = value as Record<string, unknown>;
      const field = typeof record.field === "string" ? record.field : "";
      let matched = false;
      for (const key of EVIDENCE_TEXT_KEYS) {
        const entry = record[key];
        if (typeof entry === "string" && entry.trim()) {
          push(field && key !== "field" ? `${field}: ${entry}` : entry);
          matched = true;
        }
      }
      if (!matched) {
        Object.values(record).forEach((entry) => visit(entry, depth + 1));
      }
    }
  };
  visit(evidence, 0);
  return snippets.slice(0, limit);
}

/** Editable copy of a candidate; the review form works on this shape. */
export type CandidateDraft = {
  title: string;
  provider: string;
  description: string;
  category: string;
  stage: Stage | "";
  grades: string[];
  educationSystems: string[];
  tracks: string[];
  interests: string[];
  governorates: string[];
  deadline: string;
  applicationUrl: string;
  sourceUrl: string;
  requirements: string;
  reviewNotes: string;
};

export function draftFromCandidate(candidate: OpportunityCandidate): CandidateDraft {
  return {
    title: candidate.title ?? "",
    provider: candidate.provider ?? "",
    description: candidate.description ?? "",
    category: candidate.category ?? "",
    stage: candidate.stage ?? "",
    grades: [...(candidate.grades ?? [])],
    educationSystems: [...(candidate.education_systems ?? [])],
    tracks: [...(candidate.tracks ?? [])],
    interests: [...(candidate.interests ?? [])],
    governorates: [...(candidate.governorates ?? [])],
    deadline: candidate.deadline ? candidate.deadline.slice(0, 10) : "",
    applicationUrl: candidate.application_url ?? "",
    sourceUrl: candidate.source_url ?? "",
    requirements: requirementsToText(candidate.requirements),
    reviewNotes: candidate.review_notes ?? "",
  };
}

/**
 * Drops taxonomy selections that do not belong to the draft's stage (and,
 * for secondary, to the selected education systems). Used whenever the
 * stage or systems change so another stage's choices can never leak in.
 */
export function pruneDraftTaxonomy(draft: CandidateDraft): CandidateDraft {
  // No stage yet: keep the extractor's guesses intact for the admin to
  // classify, instead of silently discarding them on an unrelated save.
  if (!draft.stage) return draft;
  const stage = draft.stage;
  const allowed = (values: string[], options: Array<{ value: string }>) => {
    const set = new Set(options.map((option) => option.value));
    return values.filter((value) => set.has(value));
  };
  const educationSystems = allowed(
    draft.educationSystems,
    educationSystemOptions[stage],
  );
  return {
    ...draft,
    category: opportunityCategoryOptions[stage].some(
      (option) => option.value === draft.category,
    )
      ? draft.category
      : "",
    grades: allowed(draft.grades, gradeOptions[stage]),
    educationSystems,
    tracks:
      stage === "youth"
        ? []
        : allowed(draft.tracks, opportunityTrackOptions(stage, educationSystems)),
    // Interests/governorates are not stage-scoped; unknown extracted values
    // are preserved and shown as removable chips in the review form.
    interests: draft.interests,
    governorates: draft.governorates,
  };
}

export type CandidateValidationError =
  | "title_required"
  | "provider_required"
  | "description_required"
  | "category_required"
  | "category_stage_mismatch"
  | "stage_required"
  | "grade_required"
  | "grade_stage_mismatch"
  | "system_stage_mismatch"
  | "track_stage_mismatch"
  | "deadline_required"
  | "deadline_invalid"
  | "deadline_expired_unconfirmed"
  | "source_url_required"
  | "source_url_invalid"
  | "application_url_required"
  | "application_url_invalid"
  | "governorate_unknown";

export const candidateValidationLabels: Record<
  CandidateValidationError,
  BilingualLabel
> = {
  title_required: { ar: "اكتب عنوان الفرصة.", en: "Add the opportunity title." },
  provider_required: { ar: "اكتب الجهة المقدمة.", en: "Add the provider." },
  description_required: { ar: "اكتب وصف الفرصة.", en: "Add a description." },
  category_required: { ar: "اختار تصنيف الفرصة.", en: "Choose a category." },
  category_stage_mismatch: {
    ar: "التصنيف المختار مش تابع للمرحلة دي؛ اختار تصنيفًا من المرحلة نفسها.",
    en: "The category does not belong to this stage; pick one from the same stage.",
  },
  stage_required: { ar: "اختار مرحلة الفرصة.", en: "Choose the stage." },
  grade_required: {
    ar: "اختار صفًا/سنة واحدة على الأقل؛ الفرصة لازم تستهدف صفوف محددة.",
    en: "Choose at least one grade/year; an opportunity must target specific grades.",
  },
  grade_stage_mismatch: {
    ar: "في صف مختار مش تابع للمرحلة دي.",
    en: "A selected grade does not belong to this stage.",
  },
  system_stage_mismatch: {
    ar: "في اختيار استهداف مش تابع للمرحلة دي.",
    en: "A targeting selection does not belong to this stage.",
  },
  track_stage_mismatch: {
    ar: "في مسار مختار مش تابع للمرحلة دي.",
    en: "A selected track does not belong to this stage.",
  },
  deadline_required: {
    ar: "الموعد النهائي مطلوب قبل الاعتماد (جدول الفرص لا يقبل موعدًا فارغًا).",
    en: "A deadline is required before approval (opportunities.deadline is NOT NULL).",
  },
  deadline_invalid: { ar: "راجع صيغة الموعد النهائي.", en: "Check the deadline format." },
  deadline_expired_unconfirmed: {
    ar: "الموعد النهائي عدى؛ علّم خانة التأكيد لو عاوز تعتمدها رغم كده.",
    en: "The deadline has passed; tick the confirmation box to approve anyway.",
  },
  source_url_required: { ar: "رابط المصدر مطلوب.", en: "A source URL is required." },
  source_url_invalid: {
    ar: "رابط المصدر لازم يكون رابطًا صحيحًا يبدأ بـ https://.",
    en: "The source URL must be a valid https:// link.",
  },
  application_url_required: {
    ar: "رابط التقديم مطلوب قبل الاعتماد.",
    en: "An application URL is required before approval.",
  },
  application_url_invalid: {
    ar: "رابط التقديم لازم يكون رابطًا صحيحًا يبدأ بـ https://.",
    en: "The application URL must be a valid https:// link.",
  },
  governorate_unknown: {
    ar: "في محافظة مش معروفة في القائمة؛ امسحها واختار من القائمة عشان الفرصة توصل لطلابها.",
    en: "An unknown governorate is selected; remove it and pick from the list so the opportunity reaches its students.",
  },
};

/** YYYY-MM-DD shape AND a real calendar date (2026-02-31 is invalid). */
export function isRealDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export function isExpiredDeadline(deadline: string, today = new Date()) {
  if (!deadline) return false;
  // Egyptian calendar day, not UTC.
  return deadline.slice(0, 10) < cairoDateKey(today);
}

/**
 * Saving edits tolerates an incomplete candidate (that is the point of the
 * review queue) but never an invalid URL or cross-stage taxonomy.
 * Approval is strict: every field an opportunity needs must be present.
 */
export function validateCandidateDraft(
  draft: CandidateDraft,
  options: { forApproval: boolean; confirmExpired?: boolean },
): CandidateValidationError[] {
  const errors: CandidateValidationError[] = [];
  const { forApproval } = options;

  // title/source_url are NOT NULL in opportunity_candidates, so they are
  // required even for a non-approval save. Other missing facts are fine.
  if (!draft.title.trim()) errors.push("title_required");
  if (forApproval && !draft.provider.trim()) errors.push("provider_required");
  if (forApproval && !draft.description.trim()) errors.push("description_required");
  if (forApproval && !draft.stage) errors.push("stage_required");
  if (forApproval && draft.stage && !draft.category) errors.push("category_required");
  if (forApproval && draft.grades.length === 0) errors.push("grade_required");

  if (draft.stage) {
    const stage = draft.stage;
    if (
      draft.category &&
      !opportunityCategoryOptions[stage].some((option) => option.value === draft.category)
    ) {
      errors.push("category_stage_mismatch");
    }
    const gradeValues = new Set(gradeOptions[stage].map((option) => option.value));
    if (draft.grades.some((grade) => !gradeValues.has(grade))) {
      errors.push("grade_stage_mismatch");
    }
    const systemValues = new Set(
      educationSystemOptions[stage].map((option) => option.value),
    );
    if (draft.educationSystems.some((system) => !systemValues.has(system))) {
      errors.push("system_stage_mismatch");
    }
    const trackValues = new Set(
      opportunityTrackOptions(stage, draft.educationSystems).map(
        (option) => option.value,
      ),
    );
    if (draft.tracks.some((track) => !trackValues.has(track))) {
      errors.push("track_stage_mismatch");
    }
  }

  if (forApproval && !draft.deadline) errors.push("deadline_required");
  if (draft.deadline && !isRealDateKey(draft.deadline)) {
    errors.push("deadline_invalid");
  } else if (
    forApproval &&
    draft.deadline &&
    isExpiredDeadline(draft.deadline) &&
    !options.confirmExpired
  ) {
    errors.push("deadline_expired_unconfirmed");
  }

  const governorateValues = new Set(governorateOptions.map((option) => option.value));
  if (draft.governorates.some((governorate) => !governorateValues.has(governorate))) {
    errors.push("governorate_unknown");
  }

  if (!draft.sourceUrl.trim()) errors.push("source_url_required");
  else if (draft.sourceUrl.trim() && !isHttpsUrl(draft.sourceUrl)) {
    errors.push("source_url_invalid");
  }
  if (forApproval && !draft.applicationUrl.trim()) {
    errors.push("application_url_required");
  } else if (draft.applicationUrl.trim() && !isHttpsUrl(draft.applicationUrl)) {
    errors.push("application_url_invalid");
  }

  return errors;
}

function computedInputFromDraft(
  draft: CandidateDraft,
  candidate: OpportunityCandidate,
): CandidateComputedInput {
  return {
    title: draft.title,
    provider: draft.provider,
    description: draft.description,
    category: draft.category,
    stage: draft.stage,
    grades: draft.grades,
    deadline: draft.deadline,
    applicationUrl: draft.applicationUrl,
    sourceUrl: draft.sourceUrl,
    requirements: draft.requirements,
    isFree: candidateIsFree(candidate.evidence),
    confidence: normalizedConfidence(candidate.confidence),
    warnings: candidate.warnings ?? [],
    originalTitle: candidate.title ?? "",
  };
}

/**
 * Candidate-row payload for the edited fields (status handled by caller).
 * Derived review fields (evidence.missing_fields/_ar, quality_label_ar,
 * priority_score, missing_* warnings) are recomputed from the edited
 * draft in the same write so they can never go stale after an admin
 * edit; the rest of the extraction evidence is preserved untouched.
 * Migration 202612190007 adds the same recomputation as a DB trigger
 * for writes that bypass this UI.
 */
export function candidateDraftPayload(
  draft: CandidateDraft,
  candidate: OpportunityCandidate,
) {
  const pruned = draft;
  const optionalText = (value: string) => value.trim() || null;
  const requirements = requirementsFromText(
    pruned.requirements,
    candidate.requirements,
  );
  const computed = recomputeCandidateComputed(
    computedInputFromDraft(pruned, candidate),
    cairoDateKey(new Date()),
  );
  const evidence =
    candidate.evidence && typeof candidate.evidence === "object"
      ? { ...(candidate.evidence as Record<string, unknown>) }
      : {};
  evidence.missing_fields = computed.missingFields;
  evidence.missing_fields_ar = computed.missingFieldsAr;
  evidence.quality_label_ar = computed.qualityLabelAr;
  evidence.priority_score = computed.priorityScore;
  evidence.admin_edited_at = new Date().toISOString();
  const unique = (values: string[]) => [...new Set(values)];
  return {
    title: pruned.title.trim(),
    provider: optionalText(pruned.provider),
    description: optionalText(pruned.description),
    category: pruned.category || null,
    stage: pruned.stage || null,
    grades: unique(pruned.grades),
    education_systems: unique(pruned.educationSystems),
    tracks: pruned.stage === "youth" ? [] : unique(pruned.tracks),
    interests: unique(pruned.interests),
    governorates: unique(pruned.governorates),
    warnings: computed.warnings,
    evidence,
    deadline: pruned.deadline || null,
    // opportunity_candidates.application_url is nullable, but its check
    // constraint rejects an empty string because it is not an https URL.
    // Incomplete candidates therefore must send null, not "", or even a
    // rejection/save that carries the draft fails at the database.
    application_url: optionalText(pruned.applicationUrl),
    source_url: pruned.sourceUrl.trim(),
    requirements: requirements === "" ? null : requirements,
    review_notes: optionalText(pruned.reviewNotes),
    updated_at: new Date().toISOString(),
  };
}

/**
 * Opportunity row created on explicit approval. `verified` is true only
 * because an admin reviewed and approved this candidate — discovery alone
 * never verifies or publishes anything. The opportunities table has no
 * requirements column, so requirements are appended to the description
 * instead of being silently dropped.
 */
export function candidateOpportunityPayload(
  draft: CandidateDraft,
  candidate: OpportunityCandidate,
  adminId: string,
  status: "draft" | "published",
) {
  const pruned = draft;
  const now = new Date().toISOString();
  const description = pruned.description.trim();
  const requirements = pruned.requirements.trim();
  return {
    organization_id: null,
    title: pruned.title.trim(),
    provider: pruned.provider.trim(),
    description:
      requirements && !description.includes(requirements)
        ? `${description}\n\nالمتطلبات:\n${requirements}`
        : description,
    category: pruned.category,
    stage: pruned.stage as Stage,
    grades: [...new Set(pruned.grades)],
    education_systems: [...new Set(pruned.educationSystems)],
    tracks: pruned.stage === "youth" ? [] : [...new Set(pruned.tracks)],
    governorates: [...new Set(pruned.governorates)],
    deadline: pruned.deadline,
    application_url: pruned.applicationUrl.trim(),
    source_url: pruned.sourceUrl.trim(),
    verified: true,
    verification_confidence: normalizedConfidence(candidate.confidence),
    last_verified_at: now,
    status,
    created_by: adminId,
    updated_at: now,
  };
}

export type DiscoverySourceDraft = {
  slug: string;
  nameAr: string;
  nameEn: string;
  provider: string;
  url: string;
  parserType: DiscoveryParserType;
  allowedDomains: string;
  frequencyHours: string;
  enabled: boolean;
  disabledReason: string;
};

export function slugifySource(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

const DOMAIN_PATTERN =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** Accepts one domain per line/comma; strips scheme, path, and `*.` prefixes. */
export function parseAllowedDomains(input: string): string[] {
  const domains = input
    .split(/[\s,;]+/)
    .map((entry) =>
      entry
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/^\*\./, "")
        .split("/")[0]
        .split(":")[0],
    )
    .filter(Boolean);
  return [...new Set(domains)];
}

export function isValidDomain(domain: string) {
  return DOMAIN_PATTERN.test(domain);
}

export type SourceValidationError =
  | "slug_invalid"
  | "name_required"
  | "provider_required"
  | "url_invalid"
  | "domain_invalid"
  | "frequency_invalid"
  | "domain_excludes_source";

export const sourceValidationLabels: Record<SourceValidationError, BilingualLabel> = {
  slug_invalid: {
    ar: "الـSlug لازم يكون حروفًا إنجليزية صغيرة وأرقامًا وشرطات فقط.",
    en: "The slug must use lowercase English letters, numbers, and hyphens only.",
  },
  name_required: {
    ar: "اكتب اسم المصدر بالعربي (الإنجليزية اختيارية).",
    en: "Add the source name in Arabic (English is optional).",
  },
  provider_required: { ar: "اكتب الجهة الرسمية صاحبة المصدر.", en: "Add the official provider." },
  url_invalid: {
    ar: "رابط المصدر لازم يكون رابطًا صحيحًا يبدأ بـ http:// أو https://.",
    en: "The source URL must be a valid http:// or https:// link.",
  },
  domain_invalid: {
    ar: "في نطاق (domain) غير صالح في قائمة النطاقات المسموحة.",
    en: "An allowed domain is not a valid domain name.",
  },
  frequency_invalid: {
    ar: "تكرار الفحص لازم يكون عدد ساعات صحيحًا من 1 إلى 720.",
    en: "Check frequency must be a whole number of hours from 1 to 720.",
  },
  domain_excludes_source: {
    ar: "النطاقات المسموحة مش شاملة نطاق رابط المصدر نفسه؛ المصدر كده مش هيتفحص أبدًا. ضيف نطاق الرابط أو سيب القائمة فاضية.",
    en: "The allowed domains do not include the source URL's own host, so it could never be checked. Add the URL host or leave the list empty.",
  },
};

export function validateSourceDraft(draft: DiscoverySourceDraft) {
  const errors: SourceValidationError[] = [];
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug.trim())) {
    errors.push("slug_invalid");
  }
  if (!draft.nameAr.trim()) errors.push("name_required");
  if (!draft.provider.trim()) errors.push("provider_required");
  if (!isHttpUrl(draft.url)) errors.push("url_invalid");
  const domains = parseAllowedDomains(draft.allowedDomains);
  if (domains.some((domain) => !isValidDomain(domain))) {
    errors.push("domain_invalid");
  }
  const frequency = /^\d{1,3}$/.test(draft.frequencyHours.trim())
    ? Number(draft.frequencyHours)
    : NaN;
  if (!Number.isInteger(frequency) || frequency < 1 || frequency > 720) {
    errors.push("frequency_invalid");
  }
  if (domains.length > 0 && isHttpUrl(draft.url)) {
    const host = new URL(draft.url.trim()).hostname.toLowerCase();
    const covered = domains.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
    if (!covered) errors.push("domain_excludes_source");
  }
  return errors;
}

/** Source-row payload; empty allowed domains default to the URL's host. */
export function sourceDraftPayload(draft: DiscoverySourceDraft) {
  const domains = parseAllowedDomains(draft.allowedDomains);
  let fallbackDomain = "";
  try {
    fallbackDomain = new URL(draft.url.trim()).hostname.toLowerCase();
  } catch {
    fallbackDomain = "";
  }
  return {
    slug: draft.slug.trim(),
    name_ar: draft.nameAr.trim(),
    name_en: draft.nameEn.trim() || null,
    provider: draft.provider.trim(),
    url: draft.url.trim(),
    parser_type: draft.parserType,
    allowed_domains: domains.length > 0 ? domains : fallbackDomain ? [fallbackDomain] : [],
    enabled: draft.enabled,
    frequency_hours: Number(draft.frequencyHours),
    disabled_reason: draft.enabled ? null : draft.disabledReason.trim() || null,
    updated_at: new Date().toISOString(),
  };
}

export function sourceDisplayName(
  source: DiscoverySource | null | undefined,
  language: "ar" | "en",
) {
  if (!source) return "";
  return (
    (language === "ar" ? source.name_ar || source.name_en : source.name_en || source.name_ar) ||
    source.provider ||
    source.slug
  );
}

/** Short plain-text rendering of a run's errors/metadata JSON. */
export function discoveryJsonSummary(value: unknown, maxLength = 400) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.slice(0, maxLength);
  if (Array.isArray(value)) {
    if (value.length === 0) return "";
    const parts = value
      .slice(0, 5)
      .map((item) =>
        typeof item === "string"
          ? item
          : item && typeof item === "object" && "message" in item
            ? String((item as { message?: unknown }).message ?? "")
            : JSON.stringify(item),
      )
      .filter(Boolean);
    const suffix = value.length > 5 ? ` (+${value.length - 5})` : "";
    return `${parts.join(" • ")}${suffix}`.slice(0, maxLength);
  }
  try {
    const text = JSON.stringify(value);
    return text === "{}" ? "" : text.slice(0, maxLength);
  } catch {
    return "";
  }
}

/** Run lifecycle states written by the backend discovery job. */
export const runStatusLabels: Record<string, BilingualLabel> = {
  running: { ar: "شغالة دلوقتي", en: "Running" },
  completed: { ar: "اكتملت", en: "Completed" },
  partial: { ar: "جزئية — مصادر اتجاوزت أو فشلت", en: "Partial" },
  failed: { ar: "فشلت", en: "Failed" },
  scheduled: { ar: "مجدولة", en: "Scheduled" },
  needs_review: { ar: "محتاجة مراجعة", en: "Needs review" },
};

/** How a discovery run was started (backend trigger_type). */
export const triggerTypeLabels: Record<string, BilingualLabel> = {
  manual: { ar: "تشغيل يدوي من الإدارة", en: "Manual (admin)" },
  scheduled: { ar: "تشغيل مجدول تلقائيًا", en: "Scheduled" },
  cli: { ar: "تشغيل من سطر الأوامر", en: "Command line (CLI)" },
};

/** Per-candidate outcome inside a run preview (backend preview action). */
export const candidateActionLabels: Record<string, BilingualLabel> = {
  created: { ar: "جديدة اتحفظت", en: "Created" },
  updated: { ar: "اتحدّثت", en: "Updated" },
  duplicate: { ar: "مكررة", en: "Duplicate" },
  preserved: { ar: "محفوظة كما هي", en: "Preserved" },
  save_failed: { ar: "تعذر حفظها", en: "Save failed" },
  would_create: { ar: "كانت هتتحفظ جديدة (تجربة جافة)", en: "Would create (dry run)" },
  would_update: { ar: "كانت هتتحدّث (تجربة جافة)", en: "Would update (dry run)" },
};

export const extractionMethodLabels: Record<string, BilingualLabel> = {
  deterministic: { ar: "استخراج آلي بقواعد", en: "Rule-based extraction" },
  gemini: { ar: "استخراج بمساعدة Gemini", en: "Gemini-assisted extraction" },
  manual: { ar: "إدخال يدوي", en: "Manual entry" },
};

/** Warning codes the extractor stamps on candidates. */
export const candidateWarningLabels: Record<string, BilingualLabel> = {
  category_not_explicit: {
    ar: "التصنيف مش مذكور صراحة في المصدر؛ اختاره بنفسك.",
    en: "Category is not explicit in the source; choose it yourself.",
  },
  ambiguous_stage: {
    ar: "المرحلة ملتبسة في نص المصدر؛ اتأكد منها قبل الاعتماد.",
    en: "Stage is ambiguous in the source text; verify before approving.",
  },
  stage_not_explicit: {
    ar: "المرحلة مش مذكورة صراحة في المصدر؛ حدّدها بنفسك.",
    en: "Stage is not explicit in the source; set it yourself.",
  },
  grade_stage_mismatch: {
    ar: "في صف مستخرج مش تابع للمرحلة المختارة.",
    en: "An extracted grade does not belong to the chosen stage.",
  },
  grades_not_explicit: {
    ar: "الصفوف المستهدفة مش مذكورة صراحة في المصدر.",
    en: "Target grades are not explicit in the source.",
  },
  deadline_not_explicit: {
    ar: "الموعد النهائي مش مذكور صراحة في المصدر؛ ما تعتمدش موعدًا متخمنًا.",
    en: "Deadline is not explicit in the source; do not approve a guessed date.",
  },
  description_missing: {
    ar: "الوصف ناقص أو مش مستخرج من المصدر.",
    en: "Description is missing or was not extracted.",
  },
  low_relevance: {
    ar: "صلة المحتوى بفرص الطلاب ضعيفة؛ راجعه كويس قبل الاعتماد.",
    en: "Relevance to student opportunities is low; review carefully.",
  },
  generic_title_unresolved: {
    ar: "العنوان عام ومش محسوم؛ اكتب عنوانًا واضحًا من المصدر.",
    en: "Title is generic/unresolved; write a clear title from the source.",
  },
  closed_event_announcement: {
    ar: "ده إعلان عن فعالية خلصت، مش فرصة مفتوحة غالبًا.",
    en: "This looks like a closed-event announcement, not an open opportunity.",
  },
  deadline_passed: {
    ar: "الموعد النهائي المستخرج عدى خلاص.",
    en: "The extracted deadline has already passed.",
  },
  invalid_stage_stripped: {
    ar: "اتشالت مرحلة غير صالحة أثناء التنظيف؛ حدّد المرحلة بنفسك.",
    en: "An invalid stage was stripped during cleanup; set the stage yourself.",
  },
  invalid_category_stripped: {
    ar: "اتشال تصنيف غير صالح أثناء التنظيف؛ اختار التصنيف بنفسك.",
    en: "An invalid category was stripped during cleanup; choose it yourself.",
  },
  segment_values_without_stage_stripped: {
    ar: "اتشالت قيم استهداف عشان المرحلة مكانتش محددة.",
    en: "Targeting values were stripped because no stage was set.",
  },
  possible_duplicate: {
    ar: "ممكن تكون مكررة لفرصة أو مرشحة موجودة؛ قارن قبل الاعتماد.",
    en: "Possible duplicate of an existing opportunity/candidate; compare first.",
  },
  // The backend writes ai_not_student_opportunity (not
  // not_student_opportunity); both spellings are labelled so old and
  // new rows explain themselves instead of falling back to generic.
  ai_not_student_opportunity: {
    ar: "الذكاء الاصطناعي شايف إنها مش فرصة طلاب أصلًا؛ راجعها قبل أي اعتماد.",
    en: "AI judged this is not a student opportunity; review before approving.",
  },
  not_student_opportunity: {
    ar: "مش فرصة طلاب أصلًا؛ راجعها قبل أي اعتماد.",
    en: "Not a student opportunity; review before approving.",
  },
  paid_opportunity: {
    ar: "في رسوم أو مقابل مادي؛ SUMM بيعرض الفرص المجانية بس.",
    en: "There is a fee; SUMM only lists free opportunities.",
  },
  free_and_paid_conflict: {
    ar: "المصدر بيقول مجانية ومدفوعة في نفس الوقت؛ اتأكد قبل الاعتماد.",
    en: "The source says both free and paid; verify before approving.",
  },
  free_not_confirmed: {
    ar: "المجانية مش مؤكدة صراحة في المصدر.",
    en: "Free status is not explicitly confirmed in the source.",
  },
  old_or_report_content: {
    ar: "محتوى قديم أو تقرير عن فعالية خلصت، مش فرصة مفتوحة غالبًا.",
    en: "Old/report content about a finished event, likely not open.",
  },
  competing_deadlines: {
    ar: "في أكتر من موعد نهائي متضارب في المصدر؛ حدّد الصح بنفسك.",
    en: "The source has competing deadlines; pick the correct one yourself.",
  },
  stage_keyword_conflict: {
    ar: "كلمات المرحلة في المصدر متضاربة؛ اتأكد من المرحلة قبل الاعتماد.",
    en: "Stage keywords conflict in the source; verify the stage first.",
  },
  competing_stage_evidence: {
    ar: "أدلة المرحلة متضاربة في المصدر؛ اتأكد منها قبل الاعتماد.",
    en: "Stage evidence conflicts in the source; verify it first.",
  },
  targeting_inferred_unverified: {
    ar: "الاستهداف مستنتج من العنوان/السياق ومش متحقق منه؛ راجعه.",
    en: "Targeting was inferred from title/context and is unverified; review it.",
  },
  closed_registration: {
    ar: "التسجيل مقفول حسب المصدر.",
    en: "Registration is closed according to the source.",
  },
};

export function candidateWarningLabel(
  warning: string,
  language: "ar" | "en",
): string {
  const known = candidateWarningLabels[warning];
  if (known) return known[language];
  const stripped = warning.match(/^invalid_(.+)_stripped$/);
  if (stripped) {
    return language === "ar"
      ? `اتشالت قيمة غير صالحة (${stripped[1]}) أثناء التنظيف؛ راجع الاستهداف.`
      : `An invalid ${stripped[1]} value was stripped during cleanup; check targeting.`;
  }
  // Unknown code: never show the raw code as if it were an explanation.
  return language === "ar"
    ? "تحذير استخراج إضافي؛ راجع المرشحة مقابل المصدر قبل الاعتماد (الكود الخام في التفاصيل التقنية)."
    : "Additional extraction warning; check the candidate against the source before approving (raw code in technical details).";
}

const DISCOVERY_ERROR_PATTERNS: Array<{
  pattern: RegExp;
  ar: string;
  en: string;
}> = [
  {
    pattern: /blocked by robots\.txt|robots\.txt unavailable|robots/i,
    ar: "المصدر مانع الفحص الآلي بقواعد robots.txt؛ ومش هنتجاوز الحظر — راجع رابط المصدر أو سيبه موقوف.",
    en: "Blocked by the source's robots.txt; the block is not bypassed — check the source URL or leave it disabled.",
  },
  {
    pattern: /HTTP 403/i,
    ar: "المصدر رفض الوصول (403)؛ غالبًا حماية ضد الفحص الآلي. جرّب رابط قائمة رسمي تاني أو سيبه موقوف.",
    en: "The source refused access (403), likely bot protection. Try another official listing URL or leave it disabled.",
  },
  {
    pattern: /HTTP 404|HTTP 410/i,
    ar: "صفحة المصدر مش موجودة (404)؛ الرابط غالبًا اتغيّر ومحتاج تحديث.",
    en: "Source page not found (404); the URL probably changed and needs updating.",
  },
  {
    pattern: /HTTP 429/i,
    ar: "المصدر قيّد عدد الطلبات (429)؛ استنى وقلّل تكرار الفحص.",
    en: "The source rate-limited requests (429); wait and lower check frequency.",
  },
  {
    pattern: /HTTP 5\d\d/i,
    ar: "خطأ مؤقت في خادم المصدر (5xx)؛ جرّب تاني في التشغيل الجاي.",
    en: "Temporary source server error (5xx); retry on the next run.",
  },
  {
    pattern: /timed out|timeout/i,
    ar: "المصدر بطيء والفحص عدّى المهلة؛ اتجاوز في النتيجة الجزئية.",
    en: "The source is slow and the fetch timed out; it was skipped in the partial result.",
  },
  {
    pattern: /not https on an allowed domain/i,
    ar: "الرابط مش https أو خارج النطاقات المسموحة للمصدر؛ راجع الرابط والنطاقات.",
    en: "URL is not https on an allowed domain; check the URL and allowed domains.",
  },
  {
    pattern: /could not be parsed/i,
    ar: "محتوى المصدر ما اتقرأش بالصيغة المتوقعة؛ راجع نوع المصدر (RSS/خريطة/HTML).",
    en: "Source content could not be parsed as expected; check the parser type.",
  },
  {
    pattern: /exceeded .* byte cap/i,
    ar: "صفحة المصدر أكبر من حد الحجم المسموح للفحص.",
    en: "Source page exceeds the fetch size cap.",
  },
  {
    pattern: /too many redirects|redirect without location/i,
    ar: "رابط المصدر بيحوّل كتير أو تحويله ناقص؛ حدّث الرابط للوجهة النهائية.",
    en: "Source URL redirects too much or incompletely; update it to the final destination.",
  },
  {
    pattern: /fetch failed/i,
    ar: "تعذر الوصول للمصدر (مشكلة اتصال)؛ جرّب تاني وراجع الرابط.",
    en: "Could not reach the source (connection problem); retry and check the URL.",
  },
  {
    pattern: /unexpected/i,
    ar: "خطأ غير متوقع أثناء فحص المصدر؛ التفاصيل الخام في «تفاصيل تقنية».",
    en: "Unexpected error while checking the source; raw detail is in technical details.",
  },
];

/**
 * Human explanation for a raw backend discovery error. The raw text stays
 * available behind «تفاصيل تقنية»; this is what the admin reads first.
 */
export function discoveryErrorExplanation(
  raw: string | null | undefined,
  language: "ar" | "en",
): string {
  const text = (raw ?? "").trim();
  if (!text) return "";
  for (const entry of DISCOVERY_ERROR_PATTERNS) {
    if (entry.pattern.test(text)) return entry[language];
  }
  if (/[\u0600-\u06FF]/.test(text)) return text;
  return language === "ar"
    ? "حصل خطأ أثناء فحص المصدر؛ النص الخام موجود في «تفاصيل تقنية»."
    : "An error occurred while checking the source; the raw text is in technical details.";
}

/**
 * Arabic rendering of a source's disabled reason. Known seeded/patterned
 * English reasons are translated; an Arabic reason passes through; any
 * other free text is summarized honestly (original in technical details).
 */
export function disabledReasonExplanation(
  raw: string | null | undefined,
  language: "ar" | "en",
): string {
  const text = (raw ?? "").trim();
  if (!text) {
    return language === "ar"
      ? "موقوف من غير سبب مسجل."
      : "Disabled with no recorded reason.";
  }
  if (/[\u0600-\u06FF]/.test(text)) return text;
  if (language === "en") return text;
  if (/domain transition/i.test(text)) {
    return "النطاق اتغيّر (isf.org.eg ← isf.gov.eg)؛ لازم التحقق يدويًا من صفحة القائمة الحية وrobots.txt قبل التفعيل.";
  }
  if (/robots/i.test(text)) {
    return "موقوف عشان قواعد robots.txt في المصدر بتمنع الفحص الآلي.";
  }
  if (/403|forbidden|blocked/i.test(text)) {
    return "موقوف عشان المصدر بيمنع الوصول الآلي (403/حظر).";
  }
  if (/verify|check|review/i.test(text)) {
    return "موقوف لحد ما يتحقق يدويًا من المصدر قبل التفعيل (النص الأصلي في التفاصيل التقنية).";
  }
  return "سبب الإيقاف مسجل بالإنجليزية؛ النص الأصلي في «تفاصيل تقنية».";
}

export type ApprovalChecklistItem = {
  key: string;
  labelAr: string;
  labelEn: string;
  ok: boolean;
  /** Why it blocks approval / what to fix, shown when not ok. */
  fixAr: string;
  fixEn: string;
};

/**
 * Pre-approval checklist mirroring validateCandidateDraft(forApproval):
 * every essential field with a clear done/missing state, so the admin sees
 * exactly what blocks approval instead of a paragraph of errors.
 */
export function candidateApprovalChecklist(
  draft: CandidateDraft,
  options: { confirmExpired?: boolean } = {},
): ApprovalChecklistItem[] {
  const errors = new Set(
    validateCandidateDraft(draft, {
      forApproval: true,
      confirmExpired: options.confirmExpired,
    }),
  );
  const item = (
    key: string,
    labelAr: string,
    labelEn: string,
    blocking: CandidateValidationError[],
    fixAr: string,
    fixEn: string,
  ): ApprovalChecklistItem => ({
    key,
    labelAr,
    labelEn,
    ok: !blocking.some((error) => errors.has(error)),
    fixAr,
    fixEn,
  });
  return [
    item("title", "عنوان الفرصة", "Title", ["title_required"],
      "اكتب عنوانًا واضحًا من المصدر.", "Write a clear title from the source."),
    item("provider", "الجهة المقدمة", "Provider", ["provider_required"],
      "اكتب الجهة الرسمية المقدمة.", "Add the official provider."),
    item("description", "الوصف", "Description", ["description_required"],
      "اكتب وصفًا مختصرًا من المصدر.", "Add a short description from the source."),
    item("stage", "المرحلة", "Stage", ["stage_required"],
      "اختار مرحلة واحدة؛ الاستهداف كله بيتبني عليها.", "Choose one stage; all targeting builds on it."),
    item("category", "التصنيف داخل المرحلة", "Category within the stage",
      ["category_required", "category_stage_mismatch"],
      draft.stage
        ? "اختار تصنيفًا من مرحلة الفرصة نفسها."
        : "اختار المرحلة الأول عشان تظهر تصنيفاتها.",
      draft.stage
        ? "Pick a category from the opportunity's own stage."
        : "Choose the stage first to see its categories."),
    item("grades", "صف/سنة مستهدفة على الأقل", "At least one target grade/year",
      ["grade_required", "grade_stage_mismatch"],
      "الفرصة لازم تستهدف صفوفًا محددة من مرحلتها بس.",
      "An opportunity must target specific grades from its own stage only."),
    item("targeting", "استهداف من نفس المرحلة", "Targeting from the same stage",
      ["system_stage_mismatch", "track_stage_mismatch"],
      "في اختيار من مرحلة تانية؛ شيله أو صحّحه (الفاضي = الكل داخل المرحلة).",
      "A selection belongs to another stage; remove or fix it (empty = all within the stage)."),
    item("deadline", "موعد نهائي صالح", "Valid deadline",
      ["deadline_required", "deadline_invalid", "deadline_expired_unconfirmed"],
      errors.has("deadline_expired_unconfirmed")
        ? "الموعد عدى؛ حدّثه من المصدر أو علّم خانة التأكيد تحت."
        : "الموعد مطلوب للاعتماد ولازم يكون من المصدر مش متخمنًا.",
      errors.has("deadline_expired_unconfirmed")
        ? "Deadline passed; update it from the source or tick the confirmation below."
        : "A deadline is required and must come from the source, not a guess."),
    item("source_url", "رابط مصدر صحيح", "Valid source URL",
      ["source_url_required", "source_url_invalid"],
      "رابط المصدر الرسمي مطلوب ويبدأ بـ https://.",
      "The official source URL is required (https://)."),
    item("application_url", "رابط تقديم صحيح", "Valid application URL",
      ["application_url_required", "application_url_invalid"],
      "رابط التقديم المباشر مطلوب ويبدأ بـ https://.",
      "The direct application URL is required (https://)."),
  ];
}

/** Count of essential fields still blocking approval for a saved candidate. */
export function candidateMissingEssentials(
  candidate: OpportunityCandidate,
): number {
  return candidateApprovalChecklist(draftFromCandidate(candidate)).filter(
    (entry) => !entry.ok,
  ).length;
}

/**
 * How often each source slug appears in recent runs' per-source errors
 * (metadata.source_errors, falling back to the error_summary text), so a
 * repeatedly failing source can be flagged instead of looking like a
 * one-off. Counts only the runs handed in (the UI loads the latest 20).
 */
export function sourceFailureCounts(
  runs: DiscoveryRun[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const run of runs) {
    const slugs = new Set<string>();
    const metadata = run.metadata as
      | { source_errors?: Array<{ source?: unknown }> }
      | null
      | undefined;
    if (Array.isArray(metadata?.source_errors)) {
      for (const entry of metadata.source_errors) {
        if (typeof entry?.source === "string" && entry.source) {
          slugs.add(entry.source);
        }
      }
    }
    if (slugs.size === 0 && run.error_summary) {
      for (const part of run.error_summary.split(";")) {
        const slug = part.split(":")[0]?.trim();
        if (slug && /^[a-z0-9-]+$/.test(slug)) slugs.add(slug);
      }
    }
    for (const slug of slugs) {
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Quality label / priority are computed live from the candidate's
 * current fields, never read back from evidence: rows edited before
 * the recompute-on-edit fix (or whose deadline has since approached)
 * would otherwise keep a stale «ناقصها موعد»/score in the queue.
 */
function liveComputed(candidate: OpportunityCandidate) {
  return recomputeCandidateComputed(
    computedInputFromDraft(draftFromCandidate(candidate), candidate),
    cairoDateKey(new Date()),
  );
}

export function candidateQualityLabel(candidate: OpportunityCandidate) {
  if (isAcceptedOrPublishedCandidate(candidate)) return "مقبولة";
  const bucket = candidateStatusBucket(
    candidate.status,
    candidate.deadline,
    cairoDateKey(new Date()),
  );
  if (bucket === "rejected") return "مرفوضة";
  if (bucket === "expired") return "منتهية";
  return liveComputed(candidate).qualityLabelAr;
}

export function candidatePriority(candidate: OpportunityCandidate) {
  return liveComputed(candidate).priorityScore;
}


function evidenceRecord(evidence: unknown): Record<string, unknown> {
  return evidence && typeof evidence === "object"
    ? (evidence as Record<string, unknown>)
    : {};
}

function evidenceNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Pile for batch review; display/grouping only, never an action by itself. */
export function candidateReviewPile(
  candidate: OpportunityCandidate,
): CandidatePileResult | null {
  const draft = draftFromCandidate(candidate);
  const evidence = evidenceRecord(candidate.evidence);
  const inferred = evidenceRecord(evidence.inferred_targeting);
  const verifiedUrl =
    typeof evidence.verified_application_url === "string"
      ? evidence.verified_application_url
      : "";
  return classifyCandidateReviewPile(
    {
      ...computedInputFromDraft(draft, candidate),
      status: candidate.status,
      educationSystems: draft.educationSystems,
      tracks: draft.tracks,
      governorates: draft.governorates,
      targetingScore: evidenceNumber(evidence.targeting_score),
      inferredTargetingScore: evidenceNumber(inferred.targeting_score),
      hasInferredTargeting: Object.keys(inferred).length > 0,
      applicationLinkVerified:
        evidence.application_link_verified === true &&
        Boolean(draft.applicationUrl.trim()) &&
        (!verifiedUrl || verifiedUrl === draft.applicationUrl.trim()),
    },
    cairoDateKey(new Date()),
  );
}

export function groupCandidatesByReviewPile(
  candidates: OpportunityCandidate[],
): Record<CandidateReviewPile, OpportunityCandidate[]> & {
  outside: OpportunityCandidate[];
} {
  return groupCandidateReviewPiles(candidates, candidateReviewPile);
}
