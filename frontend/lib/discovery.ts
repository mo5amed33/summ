import {
  educationSystemOptions,
  gradeOptions,
  opportunityCategoryOptions,
  opportunityTrackOptions,
  type Stage,
} from "@/lib/taxonomy";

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
  | "application_url_invalid";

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
    ar: "في نظام تعليم مختار مش تابع للمرحلة دي.",
    en: "A selected education system does not belong to this stage.",
  },
  track_stage_mismatch: {
    ar: "في مسار مختار مش تابع للمرحلة/الأنظمة المختارة.",
    en: "A selected track does not belong to this stage/systems.",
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
  source_url_required: { ar: "رابط المصدر مطلوب قبل الاعتماد.", en: "A source URL is required before approval." },
  source_url_invalid: {
    ar: "رابط المصدر لازم يكون رابطًا صحيحًا يبدأ بـ http:// أو https://.",
    en: "The source URL must be a valid http:// or https:// link.",
  },
  application_url_required: {
    ar: "رابط التقديم مطلوب قبل الاعتماد.",
    en: "An application URL is required before approval.",
  },
  application_url_invalid: {
    ar: "رابط التقديم لازم يكون رابطًا صحيحًا يبدأ بـ http:// أو https://.",
    en: "The application URL must be a valid http:// or https:// link.",
  },
};

export function isExpiredDeadline(deadline: string, today = new Date()) {
  if (!deadline) return false;
  const todayKey = today.toISOString().slice(0, 10);
  return deadline.slice(0, 10) < todayKey;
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

  if (forApproval && !draft.title.trim()) errors.push("title_required");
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
  if (draft.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(draft.deadline)) {
    errors.push("deadline_invalid");
  } else if (
    forApproval &&
    draft.deadline &&
    isExpiredDeadline(draft.deadline) &&
    !options.confirmExpired
  ) {
    errors.push("deadline_expired_unconfirmed");
  }

  if (forApproval && !draft.sourceUrl.trim()) errors.push("source_url_required");
  else if (draft.sourceUrl.trim() && !isHttpUrl(draft.sourceUrl)) {
    errors.push("source_url_invalid");
  }
  if (forApproval && !draft.applicationUrl.trim()) {
    errors.push("application_url_required");
  } else if (draft.applicationUrl.trim() && !isHttpUrl(draft.applicationUrl)) {
    errors.push("application_url_invalid");
  }

  return errors;
}

/** Candidate-row payload for the edited fields (status handled by caller). */
export function candidateDraftPayload(
  draft: CandidateDraft,
  candidate: OpportunityCandidate,
) {
  const pruned = draft;
  return {
    title: pruned.title.trim(),
    provider: pruned.provider.trim(),
    description: pruned.description.trim(),
    category: pruned.category || null,
    stage: pruned.stage || null,
    grades: pruned.grades,
    education_systems: pruned.educationSystems,
    tracks: pruned.stage === "youth" ? [] : pruned.tracks,
    interests: pruned.interests,
    governorates: pruned.governorates,
    deadline: pruned.deadline || null,
    application_url: pruned.applicationUrl.trim(),
    source_url: pruned.sourceUrl.trim(),
    requirements: requirementsFromText(pruned.requirements, candidate.requirements),
    review_notes: pruned.reviewNotes.trim(),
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
    grades: pruned.grades,
    education_systems: pruned.educationSystems,
    tracks: pruned.stage === "youth" ? [] : pruned.tracks,
    governorates: pruned.governorates,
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
    .slice(0, 80);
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
  | "frequency_invalid";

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
  const frequency = Number(draft.frequencyHours);
  if (!Number.isInteger(frequency) || frequency < 1 || frequency > 720) {
    errors.push("frequency_invalid");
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
