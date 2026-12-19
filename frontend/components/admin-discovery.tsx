"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  dangerButtonClass,
  inputClass,
  labelClass,
  MessageBanner,
  secondaryButtonClass,
} from "@/components/workspace-ui";
import { apiUrl, backendAuthHeaders } from "@/lib/api";
import {
  bilingualLabel,
  candidateActionLabels,
  candidateApprovalChecklist,
  candidateDraftPayload,
  candidateMissingEssentials,
  candidateWarningLabel,
  disabledReasonExplanation,
  discoveryErrorExplanation,
  extractionMethodLabels,
  runStatusLabels,
  sourceFailureCounts,
  triggerTypeLabels,
  candidateOpportunityPayload,
  candidateStatusLabels,
  candidateStatusOptions,
  candidateValidationLabels,
  confidenceBand,
  candidatePriority,
  candidateQualityLabel,
  candidateReviewPile,
  candidateReviewPileLabelsAr,
  groupCandidatesByReviewPile,
  confidenceBandOptions,
  discoveryJsonSummary,
  discoveryRunColumns,
  discoverySourceColumns,
  draftFromCandidate,
  evidenceSnippets,
  isExpiredDeadline,
  isHttpUrl,
  isMissingDiscoveryTable,
  normalizedConfidence,
  opportunityCandidateColumns,
  parserTypeOptions,
  pruneDraftTaxonomy,
  slugifySource,
  sourceDisplayName,
  sourceDraftPayload,
  sourceValidationLabels,
  stageLabels,
  validateCandidateDraft,
  validateSourceDraft,
  type CandidateDraft,
  type CandidateStatus,
  type ConfidenceBand,
  type DiscoveryParserType,
  type DiscoveryRun,
  type DiscoverySource,
  type DiscoverySourceDraft,
  type CandidateReviewPile,
  type OpportunityCandidate,
} from "@/lib/discovery";
import { useLanguage } from "@/lib/i18n";
import { opportunityColumns, type Opportunity } from "@/lib/opportunities";
import { supabase } from "@/lib/supabase";
import { cairoDaysLeft } from "@/lib/dates";
import {
  categoryLabel,
  educationSystemOptions,
  governorateOptions,
  gradeOptions,
  interestOptions,
  opportunityCategoryOptions,
  opportunityTrackOptions,
  optionLabels,
  type Option,
  type Stage,
} from "@/lib/taxonomy";

type View = "candidates" | "sources" | "runs";

type RunCandidatePreview = {
  title: string;
  provider?: string;
  source_url?: string;
  application_url?: string;
  action?: string;
  status?: string;
  deadline?: string;
};
type ConfirmAction = "publish" | "rejected" | "duplicate" | null;
type BatchConfirm = "ready-drafts" | "weak-delete" | null;

const chipClass = (selected: boolean) =>
  `min-h-11 shrink-0 rounded-full border px-2.5 py-1 text-xs font-bold leading-4 transition ${
    selected
      ? "border-violet-700 bg-violet-700 text-white"
      : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
  }`;

/** Expand/collapse arrow for the compact candidate/source/run rows. */
function RowChevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
    >
      <path
        d="m5 7.5 5 5 5-5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Raw identifiers/JSON (hashes, UUIDs, run metadata, raw error text) live
 * behind this collapsed disclosure so the review surface stays readable.
 */
function TechnicalDetails({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <details className="mt-2 min-w-0 rounded-xl bg-slate-50 p-2">
      <summary className="min-h-11 cursor-pointer py-1 text-xs font-extrabold text-slate-600">
        {label}
      </summary>
      <div className="mt-1 grid min-w-0 gap-1 break-all text-xs leading-5 text-slate-500">
        {children}
      </div>
    </details>
  );
}

const EVIDENCE_FIELD_LABELS: Record<string, { ar: string; en: string }> = {
  title: { ar: "العنوان", en: "Title" },
  deadline: { ar: "الموعد النهائي", en: "Deadline" },
  url: { ar: "الرابط", en: "URL" },
  source_url: { ar: "رابط المصدر", en: "Source URL" },
  application_url: { ar: "رابط التقديم", en: "Application URL" },
  provider: { ar: "الجهة", en: "Provider" },
  description: { ar: "الوصف", en: "Description" },
  category: { ar: "التصنيف", en: "Category" },
  stage: { ar: "المرحلة", en: "Stage" },
  grades: { ar: "الصفوف", en: "Grades" },
};

function evidenceLabel(snippet: string, language: "ar" | "en") {
  const match = snippet.match(/^([a-z_]+):\s*(.*)$/s);
  if (!match) return snippet;
  const label = EVIDENCE_FIELD_LABELS[match[1]];
  return label ? `${label[language]}: ${match[2]}` : snippet;
}

function FilterRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  if (options.length <= 1) return null;
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-extrabold text-slate-700">{label}</p>
      <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={chipClass(value === option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SingleChips({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  const allOptions =
    value && !options.some((option) => option.value === value)
      ? [...options, { value, label: value }]
      : options;
  return (
    <fieldset className="min-w-0 rounded-xl bg-slate-50 p-2">
      <legend className="px-1 text-[13px] font-extrabold text-slate-800">{label}</legend>
      {hint && <p className="mt-0.5 text-xs leading-5 text-slate-500">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {allOptions.map((option) => (
          <button
            key={option.value || "none"}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={chipClass(value === option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function MultiChips({
  label,
  hint,
  options,
  values,
  onChange,
  emptyLabel,
}: {
  label: string;
  hint?: string;
  options: Option[];
  values: string[];
  onChange: (values: string[]) => void;
  emptyLabel: string;
}) {
  // Extracted values outside the taxonomy stay visible/removable instead
  // of being silently dropped when the admin saves.
  const extras = values
    .filter((value) => !options.some((option) => option.value === value))
    .map((value) => ({ value, label: value }));
  return (
    <fieldset className="min-w-0 rounded-xl bg-slate-50 p-2">
      <legend className="px-1 text-[13px] font-extrabold text-slate-800">{label}</legend>
      {hint && <p className="mt-0.5 text-xs leading-5 text-slate-500">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {[...options, ...extras].map((option) => {
          const selected = values.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() =>
                onChange(
                  selected
                    ? values.filter((item) => item !== option.value)
                    : [...values, option.value],
                )
              }
              className={chipClass(selected)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs font-bold text-slate-600">
        {values.length === 0 ? emptyLabel : `${values.length}`}
        {values.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            aria-label="مسح الاختيار / Clear selection"
            title="مسح الاختيار / Clear selection"
            className="ms-2 min-h-11 px-1 font-bold text-violet-800 underline"
          >
            ×
          </button>
        )}
      </p>
    </fieldset>
  );
}

const emptySourceDraft: DiscoverySourceDraft = {
  slug: "",
  nameAr: "",
  nameEn: "",
  provider: "",
  url: "",
  parserType: "rss",
  allowedDomains: "",
  frequencyHours: "24",
  enabled: true,
  disabledReason: "",
};

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) =>
      typeof item === "string"
        ? item
        : item && typeof item === "object" && "message" in item
          ? String((item as { message?: unknown }).message ?? "")
          : "",
    )
    .filter(Boolean);
}

function normalizeCandidate(candidate: OpportunityCandidate): OpportunityCandidate {
  return {
    ...candidate,
    grades: stringArray(candidate.grades),
    education_systems: stringArray(candidate.education_systems),
    tracks: stringArray(candidate.tracks),
    interests: stringArray(candidate.interests),
    governorates: stringArray(candidate.governorates),
    warnings: stringArray(candidate.warnings),
  };
}

export function AdminDiscovery({
  adminId,
  onOpportunityCreated,
}: {
  adminId: string;
  onOpportunityCreated?: (opportunity: Opportunity) => void;
}) {
  const { language, locale, tr } = useLanguage();
  const [candidates, setCandidates] = useState<OpportunityCandidate[]>([]);
  const [sources, setSources] = useState<DiscoverySource[]>([]);
  const [runs, setRuns] = useState<DiscoveryRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTables, setMissingTables] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");
  const [view, setView] = useState<View>("candidates");

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | CandidateStatus>("all");
  const [stageFilter, setStageFilter] = useState<"all" | Stage | "none">("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [confidenceFilter, setConfidenceFilter] = useState<"all" | ConfidenceBand>("all");
  const [sourceFilter, setSourceFilter] = useState("all");

  const [openId, setOpenId] = useState<string | null>(null);
  const [openSourceId, setOpenSourceId] = useState<string | null>(null);
  const [openRunId, setOpenRunId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CandidateDraft | null>(null);
  const [confirmExpired, setConfirmExpired] = useState(false);
  const [freeConfirmed, setFreeConfirmed] = useState(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [batchConfirm, setBatchConfirm] = useState<BatchConfirm>(null);
  const [batchBusy, setBatchBusy] = useState(false);

  const [runBusy, setRunBusy] = useState<string | null>(null);
  const [runResult, setRunResult] = useState("");
  const [runElapsed, setRunElapsed] = useState(0);
  const [runCandidates, setRunCandidates] = useState<RunCandidatePreview[]>([]);

  const [sourceForm, setSourceForm] = useState<DiscoverySourceDraft>(emptySourceDraft);
  const [editingSource, setEditingSource] = useState<DiscoverySource | null>(null);
  const [showSourceForm, setShowSourceForm] = useState(false);
  const [slugManual, setSlugManual] = useState(false);

  const showMessage = useCallback(
    (text: string, tone: "info" | "error" | "success" = "info") => {
      setMessage(text);
      setMessageTone(tone);
    },
    [],
  );

  const load = useCallback(
    async (showSpinner = true) => {
      if (!supabase) {
        setLoading(false);
        showMessage(
          tr("Supabase غير مضبوط بعد.", "Supabase is not configured yet."),
          "error",
        );
        return;
      }
      if (showSpinner) setLoading(true);
      const loadController = new AbortController();
      const loadTimer = window.setTimeout(() => loadController.abort(), 15_000);
      const [candidatesResult, sourcesResult, runsResult] = await Promise.all([
        supabase
          .from("opportunity_candidates")
          .select(opportunityCandidateColumns)
          .order("last_seen_at", { ascending: false, nullsFirst: false })
          .limit(200)
          .abortSignal(loadController.signal),
        supabase
          .from("discovery_sources")
          .select(discoverySourceColumns)
          .order("name_ar", { ascending: true, nullsFirst: false })
          .abortSignal(loadController.signal),
        supabase
          .from("discovery_runs")
          .select(discoveryRunColumns)
          .order("started_at", { ascending: false, nullsFirst: false })
          .limit(20)
          .abortSignal(loadController.signal),
      ]);
      window.clearTimeout(loadTimer);
      const errors = [candidatesResult.error, sourcesResult.error, runsResult.error].filter(
        Boolean,
      );
      setMissingTables(errors.some((error) => isMissingDiscoveryTable(error)));
      if (!candidatesResult.error) {
        setCandidates(
          ((candidatesResult.data ?? []) as OpportunityCandidate[]).map(normalizeCandidate),
        );
      }
      if (!sourcesResult.error) {
        setSources((sourcesResult.data ?? []) as DiscoverySource[]);
      }
      if (!runsResult.error) {
        setRuns((runsResult.data ?? []) as DiscoveryRun[]);
      }
      if (errors.length > 0 && !errors.some((error) => isMissingDiscoveryTable(error))) {
        showMessage(
          tr(
            "تعذر تحميل بيانات اكتشاف الفرص. حدّث الصفحة وحاول تاني.",
            "Could not load discovery data. Refresh and try again.",
          ),
          "error",
        );
      }
      setLoading(false);
    },
    [showMessage, tr],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const sourceById = useMemo(
    () => new Map(sources.map((source) => [source.id, source])),
    [sources],
  );

  const categoryFilterOptions = useMemo(() => {
    const values = [...new Set(candidates.map((c) => c.category).filter(Boolean))] as string[];
    return [
      { value: "all", label: tr("كل التصنيفات", "All categories") },
      ...values.sort().map((value) => ({ value, label: categoryLabel("", value) })),
    ];
  }, [candidates, tr]);

  const visibleCandidates = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return [...candidates].sort((a,b)=>candidatePriority(b)-candidatePriority(a)).filter((candidate) => {
      if (statusFilter === "all" && (candidate.status === "rejected" || candidate.status === "duplicate")) return false;
      if (statusFilter !== "all" && candidate.status !== statusFilter) return false;
      if (stageFilter === "none" && candidate.stage) return false;
      if (stageFilter !== "all" && stageFilter !== "none" && candidate.stage !== stageFilter) {
        return false;
      }
      if (categoryFilter !== "all" && candidate.category !== categoryFilter) return false;
      if (
        confidenceFilter !== "all" &&
        confidenceBand(candidate.confidence) !== confidenceFilter
      ) {
        return false;
      }
      if (sourceFilter === "none" && candidate.source_id) return false;
      if (
        sourceFilter !== "all" &&
        sourceFilter !== "none" &&
        candidate.source_id !== sourceFilter
      ) {
        return false;
      }
      if (!normalized) return true;
      const source = candidate.source_id ? sourceById.get(candidate.source_id) : undefined;
      return [
        candidate.title,
        candidate.provider,
        candidate.description,
        candidate.category,
        candidate.source_url,
        candidate.application_url,
        source?.name_ar,
        source?.name_en,
        source?.provider,
        source?.slug,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalized);
    });
  }, [
    candidates,
    categoryFilter,
    confidenceFilter,
    query,
    sourceById,
    sourceFilter,
    stageFilter,
    statusFilter,
  ]);

  const candidatePiles = useMemo(
    () => groupCandidatesByReviewPile(visibleCandidates),
    [visibleCandidates],
  );

  function replaceCandidate(saved: OpportunityCandidate) {
    const normalized = normalizeCandidate(saved);
    setCandidates((current) =>
      current.map((item) => (item.id === normalized.id ? normalized : item)),
    );
    return normalized;
  }

  function openCandidate(candidate: OpportunityCandidate) {
    if (openId === candidate.id) {
      setOpenId(null);
      setDraft(null);
      return;
    }
    setOpenId(candidate.id);
    setDraft(draftFromCandidate(candidate));
    setConfirmExpired(false);
    setConfirmAction(null);
    setMessage("");
  }

  function patchDraft(patch: Partial<CandidateDraft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    setConfirmAction(null);
  }

  async function runDiscovery(dryRun: boolean, sourceSlugs?: string[]) {
    if (runBusy || missingTables) return;
    const busyKey = sourceSlugs?.length ? `source:${sourceSlugs[0]}` : dryRun ? "dry" : "run";
    setRunBusy(busyKey);
    setRunResult("");
    setRunCandidates([]);
    setMessage("");
    setRunElapsed(0);
    const startedAt = Date.now();
    const progressTimer = window.setInterval(() => {
      setRunElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    const controller = new AbortController();
    // Backend interactive deadline is 75s; allow a small response margin,
    // but never leave the admin staring at a spinner for minutes.
    const abortTimer = window.setTimeout(() => controller.abort(), 85_000);
    try {
      const response = await fetch(`${apiUrl}/api/v1/admin/discovery/run`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...(await backendAuthHeaders()),
        },
        body: JSON.stringify({
          dry_run: dryRun,
          max_sources: sourceSlugs?.length ? sourceSlugs.length : 7,
          max_pages: 24,
          ...(sourceSlugs?.length ? { source_slugs: sourceSlugs } : {}),
        }),
      });
      const text = await response.text();
      let payload: Record<string, unknown> = {};
      try {
        payload = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        payload = {};
      }
      if (!response.ok) {
        const detail =
          typeof payload.detail === "string"
            ? payload.detail
            : typeof payload.message === "string"
              ? payload.message
              : typeof payload.error === "string"
                ? payload.error
                : "";
        showMessage(
          response.status === 404
            ? tr(
                "نقطة تشغيل الاكتشاف في الباك إند لسه مش منشورة (404). انشر الباك إند الأول وبعدين جرّب تاني.",
                "The backend discovery endpoint is not deployed yet (404). Deploy the backend, then try again.",
              )
            : `${tr("تعذر تشغيل الاكتشاف", "Discovery run failed")} (${response.status})${detail ? `: ${detail}` : ""}`,
          "error",
        );
        return;
      }
      const summarySource: Record<string, unknown> = {
        ...payload,
        ...(payload.run && typeof payload.run === "object"
          ? (payload.run as Record<string, unknown>)
          : {}),
        ...(payload.summary && typeof payload.summary === "object"
          ? (payload.summary as Record<string, unknown>)
          : {}),
        ...(payload.result && typeof payload.result === "object"
          ? (payload.result as Record<string, unknown>)
          : {}),
      };
      const summaryParts: string[] = [];
      const summaryFields: Array<[string, string, string]> = [
        ["sources_checked", "مصادر اتفحصت", "sources checked"],
        ["pages_fetched", "صفحات اتجابت", "pages fetched"],
        ["candidates_found", "مرشحات اتلقت", "candidates found"],
        ["candidates_created", "جديدة", "created"],
        ["candidates_updated", "اتحدّثت", "updated"],
        ["duplicates", "مكررة", "duplicates"],
        ["filtered_within_run", "تكرارات داخل التشغيل اتفلترت", "within-run repeats filtered"],
        ["filtered_closed", "أخبار منتهية اتفلترت", "closed-event news filtered"],
        ["filtered_generic_title", "عناوين عامة اتفلترت", "generic titles filtered"],
        ["sources_timed_out", "مصادر بطيئة اتجاوزت", "slow sources skipped"],
        ["elapsed_seconds", "المدة بالثواني", "elapsed seconds"],
      ];
      for (const [key, ar, en] of summaryFields) {
        if (typeof summarySource[key] === "number") {
          summaryParts.push(`${tr(ar, en)}: ${summarySource[key] as number}`);
        }
      }
      const status = typeof summarySource.status === "string" ? summarySource.status : "";
      const previews = Array.isArray(summarySource.candidates)
        ? summarySource.candidates
            .filter(
              (item): item is Record<string, unknown> =>
                Boolean(item) && typeof item === "object",
            )
            .map((item) => ({
              title: typeof item.title === "string" ? item.title : "",
              provider: typeof item.provider === "string" ? item.provider : undefined,
              source_url:
                typeof item.source_url === "string" ? item.source_url : undefined,
              application_url:
                typeof item.application_url === "string"
                  ? item.application_url
                  : undefined,
              action: typeof item.action === "string" ? item.action : undefined,
              status: typeof item.status === "string" ? item.status : undefined,
              deadline:
                typeof item.deadline === "string" ? item.deadline : undefined,
            }))
            .filter((item) => item.title)
        : [];
      setRunCandidates(previews);
      setRunResult(
        [
          dryRun
            ? tr("التجربة الجافة خلصت من غير حفظ مرشحات جديدة.", "Dry run finished; no new candidates were saved.")
            : tr("خلص البحث. الفرص الجديدة مستنية قرارك قبل أي نشر.", "Search finished. New finds await your decision."),
          status
            ? `${tr("الحالة", "Status")}: ${bilingualLabel(runStatusLabels, status, language)}`
            : "",
          summarySource.timed_out === true
            ? tr(
                "النتيجة جزئية: مصادر بطيئة اتجاوزت بعد المهلة، ومرشحات المصادر الناجحة محفوظة/معروضة.",
                "Partial result: slow sources were skipped at the deadline; successful-source candidates were kept.",
              )
            : "",
          summaryParts.join(" • "),
          typeof summarySource.error_summary === "string" &&
          summarySource.error_summary
            ? discoveryErrorExplanation(summarySource.error_summary, language)
            : discoveryJsonSummary(summarySource.errors)
              ? discoveryErrorExplanation(
                  discoveryJsonSummary(summarySource.errors),
                  language,
                )
              : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      showMessage(
        tr("اتحدّثت القائمة.", "List refreshed."),
        "success",
      );
    } catch (error) {
      const timedOut =
        error instanceof DOMException && error.name === "AbortError";
      showMessage(
        timedOut
          ? tr(
              "الاكتشاف أخد أكتر من 85 ثانية واتوقف من الواجهة. حدّثنا القوائم؛ أي مرشحات اتحفظت من مصادر ناجحة هتظهر هنا، وجرّب مصدرًا واحدًا أو أعد المحاولة.",
              "Discovery exceeded 85 seconds and was stopped in the UI. Lists were refreshed; any candidates saved from successful sources will appear here. Try one source or retry.",
            )
          : tr(
              "تعذر الوصول للباك إند لتشغيل الاكتشاف. اتأكد إنه شغال وحاول تاني.",
              "Could not reach the backend to run discovery. Check it is running and try again.",
            ),
        "error",
      );
    } finally {
      window.clearInterval(progressTimer);
      window.clearTimeout(abortTimer);
      setRunBusy(null);
      setRunElapsed(0);
      // Refresh in background: the run result (including dry-run previews)
      // is already visible and must not wait on Supabase list queries.
      void load(false);
    }
  }

  function validationMessage(errors: ReturnType<typeof validateCandidateDraft>) {
    return errors
      .map((error) => candidateValidationLabels[error][language])
      .join(" ");
  }

  async function saveEdits(candidate: OpportunityCandidate) {
    if (!supabase || !draft || busyId) return;
    const errors = validateCandidateDraft(draft, { forApproval: false });
    if (errors.length > 0) {
      showMessage(validationMessage(errors), "error");
      return;
    }
    setBusyId(candidate.id);
    setMessage("");
    // Optimistic concurrency: only save over the exact row version the
    // admin opened. A discovery run or another tab touching the row
    // first must surface as a conflict, not a silent overwrite.
    const { data, error } = await supabase
      .from("opportunity_candidates")
      .update(candidateDraftPayload(draft, candidate))
      .eq("id", candidate.id)
      .eq("updated_at", candidate.updated_at)
      .select(opportunityCandidateColumns)
      .maybeSingle();
    setBusyId(null);
    if (error || !data) {
      showMessage(
        isMissingDiscoveryTable(error)
          ? tr("جداول الاكتشاف لسه مش موجودة في قاعدة البيانات.", "Discovery tables are not in the database yet.")
          : !error
            ? tr("المرشحة اتغيّرت من مكان تاني (تشغيل اكتشاف أو تبويب تاني) وانت بتعدّل؛ ما حفظناش فوق التغيير. حدّث القائمة وراجعها قبل الحفظ.", "This candidate changed elsewhere (a discovery run or another tab) while you edited; your save did not overwrite it. Refresh and review before saving.")
            : tr("تعذر حفظ التعديلات. حاول تاني.", "Could not save edits. Try again."),
        "error",
      );
      if (!error) void load(false);
      return;
    }
    const saved = replaceCandidate(data as OpportunityCandidate);
    setDraft(draftFromCandidate(saved));
    showMessage(tr("اتحفظت التعديلات. المرشحة لسه مش منشورة.", "Edits saved. The candidate is still not published."), "success");
  }

  async function setCandidateStatus(
    candidate: OpportunityCandidate,
    status: Exclude<CandidateStatus, "approved" | "expired">,
  ) {
    if (!supabase || !draft || busyId) return;
    if (candidate.approved_opportunity_id) {
      showMessage(
        tr("المرشحة دي اتقبلت قبل كده واتعملت منها فرصة؛ مش هنغيّر حالتها من هنا.", "This candidate was already approved into an opportunity; its status will not be changed here."),
        "error",
      );
      return;
    }
    const errors = validateCandidateDraft(draft, { forApproval: false });
    const reviewed = {
      status,
      reviewed_by: adminId,
      reviewed_at: new Date().toISOString(),
    };
    // A status decision is never blocked by an unfinished draft: if the
    // edits are not saveable yet, persist only status + review notes and
    // keep the edits in the form.
    const payload =
      errors.length === 0
        ? { ...candidateDraftPayload(draft, candidate), ...reviewed }
        : {
            ...reviewed,
            review_notes: draft.reviewNotes.trim(),
            updated_at: new Date().toISOString(),
          };
    setBusyId(candidate.id);
    setMessage("");
    const { data, error } = await supabase
      .from("opportunity_candidates")
      .update(payload)
      .eq("id", candidate.id)
      .eq("updated_at", candidate.updated_at)
      .is("approved_opportunity_id", null)
      .select(opportunityCandidateColumns)
      .maybeSingle();
    setBusyId(null);
    setConfirmAction(null);
    if (error || !data) {
      showMessage(
        !error
          ? tr("المرشحة اتغيّرت من مكان تاني وانت بتراجعها؛ ما غيّرناش حالتها. حدّث القائمة وراجعها تاني.", "This candidate changed elsewhere while you reviewed it; its status was not changed. Refresh and review again.")
          : tr("تعذر تحديث حالة المرشحة. حدّث الصفحة وحاول تاني.", "Could not update the candidate status. Refresh and try again."),
        "error",
      );
      if (!error) void load(false);
      return;
    }
    replaceCandidate(data as OpportunityCandidate);
    const statusLabel = candidateStatusLabels[status][language];
    showMessage(
      errors.length === 0
        ? tr(`بقت حالة المرشحة: ${statusLabel}.`, `Candidate status is now: ${statusLabel}.`)
        : tr(
            `بقت حالة المرشحة: ${statusLabel}. تعديلاتك لسه في النموذج وماتحفظتش عشان: ${validationMessage(errors)}`,
            `Candidate status is now: ${statusLabel}. Your edits are still in the form and were not saved because: ${validationMessage(errors)}`,
          ),
      errors.length === 0 ? "success" : "info",
    );
  }

  async function deleteCandidate(candidate: OpportunityCandidate) {
    if (!supabase || busyId) return;
    setBusyId(candidate.id); setMessage("");
    const { data: deleted, error } = await supabase.from("opportunity_candidates").delete().eq("id", candidate.id).eq("updated_at", candidate.updated_at).is("approved_opportunity_id", null).select("id").maybeSingle();
    setBusyId(null); setConfirmAction(null);
    if (error || !deleted) {
      showMessage(!error ? tr("المرشحة اتغيّرت من مكان تاني؛ ما حذفناهاش. حدّث القائمة وراجعها تاني.", "This candidate changed elsewhere; it was not deleted. Refresh and review again.") : tr("تعذر حذف الفرصة. حاول تاني.", "Could not delete. Try again."), "error");
      if (!error) void load(false);
      return;
    }
    setCandidates((c) => c.filter((i) => i.id !== candidate.id));
    setOpenId(null); setDraft(null);
    showMessage(tr("اترفضت واتحذفت نهائيًا.", "Rejected and permanently deleted."), "success");
  }


  async function approveReadyPileAsDrafts() {
    if (!supabase || batchBusy || busyId) return;
    const pile = candidatePiles.ready;
    if (pile.length === 0) return;
    setBatchBusy(true);
    setMessage("");
    let approved = 0;
    let skipped = 0;
    for (const candidate of pile) {
      const candidateDraft = draftFromCandidate(candidate);
      if (
        candidate.approved_opportunity_id ||
        validateCandidateDraft(candidateDraft, { forApproval: true }).length > 0
      ) {
        skipped += 1;
        continue;
      }
      const { data: fresh, error: freshError } = await supabase
        .from("opportunity_candidates")
        .select("id,status,approved_opportunity_id,updated_at")
        .eq("id", candidate.id)
        .maybeSingle();
      if (
        freshError || !fresh || fresh.updated_at !== candidate.updated_at ||
        fresh.approved_opportunity_id || fresh.status === "approved"
      ) {
        skipped += 1;
        continue;
      }
      const { data: opportunity, error: insertError } = await supabase
        .from("opportunities")
        .insert(candidateOpportunityPayload(candidateDraft, candidate, adminId, "draft"))
        .select(opportunityColumns)
        .single();
      if (insertError || !opportunity) {
        skipped += 1;
        continue;
      }
      const { data: updated, error: updateError } = await supabase
        .from("opportunity_candidates")
        .update({
          ...candidateDraftPayload(candidateDraft, candidate),
          status: "approved",
          approved_opportunity_id: opportunity.id,
          reviewed_by: adminId,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", candidate.id)
        .eq("updated_at", candidate.updated_at)
        .is("approved_opportunity_id", null)
        .select(opportunityCandidateColumns)
        .maybeSingle();
      if (updateError || !updated) {
        await supabase.from("opportunities").delete().eq("id", opportunity.id);
        skipped += 1;
        continue;
      }
      onOpportunityCreated?.(opportunity as Opportunity);
      approved += 1;
    }
    setBatchBusy(false);
    setBatchConfirm(null);
    await load(false);
    showMessage(
      tr(
        `اتعتمدت ${approved} كمسودات (مش منشورة)${skipped ? `، واتخطينا ${skipped} اتغيّرت أو ناقصة` : ""}.`,
        `${approved} approved as drafts (not published)${skipped ? `; ${skipped} skipped as changed/incomplete` : ""}.`,
      ),
      skipped ? "info" : "success",
    );
  }

  async function deleteWeakPile() {
    if (!supabase || batchBusy || busyId) return;
    const pile = candidatePiles.weak;
    if (pile.length === 0) return;
    setBatchBusy(true);
    setMessage("");
    let deleted = 0;
    let skipped = 0;
    for (const candidate of pile) {
      const { data, error } = await supabase
        .from("opportunity_candidates")
        .delete()
        .eq("id", candidate.id)
        .eq("updated_at", candidate.updated_at)
        .is("approved_opportunity_id", null)
        .select("id")
        .maybeSingle();
      if (error || !data) skipped += 1;
      else deleted += 1;
    }
    setBatchBusy(false);
    setBatchConfirm(null);
    setOpenId(null);
    setDraft(null);
    await load(false);
    showMessage(
      tr(
        `اترفضت واتحذفت ${deleted} نهائيًا${skipped ? `، واتخطينا ${skipped} اتغيّرت` : ""}.`,
        `${deleted} rejected and permanently deleted${skipped ? `; ${skipped} skipped as changed` : ""}.`,
      ),
      skipped ? "info" : "success",
    );
  }

  async function approveCandidate(
    candidate: OpportunityCandidate,
    status: "draft" | "published",
  ) {
    if (!supabase || !draft || busyId) return;
    if (status === "published" && !freeConfirmed) {
      showMessage(
        tr("النشر مقفول: أكّد الأول إن الفرصة مجانية بالكامل للطالب.", "Publishing is locked: first confirm the opportunity is completely free for the student."),
        "error",
      );
      return;
    }
    if (candidate.approved_opportunity_id || candidate.status === "approved") {
      showMessage(
        tr("المرشحة دي اتقبلت قبل كده؛ مش هنعمل فرصة تانية منها.", "This candidate was already approved; no second opportunity will be created from it."),
        "error",
      );
      return;
    }
    const errors = validateCandidateDraft(draft, {
      forApproval: true,
      confirmExpired,
    });
    if (errors.length > 0) {
      showMessage(validationMessage(errors), "error");
      return;
    }
    setBusyId(candidate.id);
    setMessage("");
    try {
      // Re-check the row so a second admin/tab cannot double-approve.
      const { data: fresh, error: freshError } = await supabase
        .from("opportunity_candidates")
        .select("id,status,approved_opportunity_id,updated_at")
        .eq("id", candidate.id)
        .maybeSingle();
      if (freshError || !fresh) throw freshError ?? new Error("candidate missing");
      if (fresh.updated_at !== candidate.updated_at) {
        // Row changed under the open form: approving the stale draft
        // could publish superseded targeting/deadline values.
        showMessage(
          tr("المرشحة اتغيّرت من مكان تاني وانت بتراجعها؛ ما اعتمدناش النسخة القديمة. حدّث القائمة وراجعها تاني قبل الاعتماد.", "This candidate changed elsewhere while you reviewed it; the stale draft was not approved. Refresh and review again before approving."),
          "error",
        );
        await load(false);
        return;
      }
      if (fresh.approved_opportunity_id || fresh.status === "approved") {
        showMessage(
          tr("المرشحة دي اتقبلت قبل كده؛ حدّث الصفحة عشان تشوف حالتها الحالية.", "This candidate was already approved; refresh to see its current state."),
          "error",
        );
        await load(false);
        return;
      }

      const { data: opportunity, error: insertError } = await supabase
        .from("opportunities")
        .insert(candidateOpportunityPayload(draft, candidate, adminId, status))
        .select(opportunityColumns)
        .single();
      if (insertError || !opportunity) throw insertError ?? new Error("insert failed");

      const { data: updated, error: updateError } = await supabase
        .from("opportunity_candidates")
        .update({
          ...candidateDraftPayload(draft, candidate),
          status: "approved",
          approved_opportunity_id: opportunity.id,
          reviewed_by: adminId,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", candidate.id)
        .eq("updated_at", candidate.updated_at)
        .is("approved_opportunity_id", null)
        .select(opportunityCandidateColumns)
        .maybeSingle();

      if (updateError || !updated) {
        // Roll the new opportunity back so a retry cannot duplicate it.
        const { error: rollbackError } = await supabase
          .from("opportunities")
          .delete()
          .eq("id", opportunity.id);
        showMessage(
          rollbackError
            ? tr(
                `تنبيه مهم: اتعملت فرصة برقم ${opportunity.id} لكن تعذر ربطها بالمرشحة وتعذر حذفها تلقائيًا. راجعها يدويًا في قائمة الفرص قبل أي محاولة تانية.`,
                `Important: opportunity ${opportunity.id} was created but could not be linked to the candidate or rolled back. Check it manually in the opportunities list before retrying.`,
              )
            : tr(
                "تعذر ربط الفرصة بالمرشحة، فحذفنا الفرصة اللي اتعملت عشان ما تتكررش. حاول تاني.",
                "Could not link the opportunity to the candidate, so the new opportunity was removed to avoid a duplicate. Try again.",
              ),
          "error",
        );
        await load(false);
        return;
      }

      onOpportunityCreated?.(opportunity as Opportunity);
      const saved = replaceCandidate(updated as OpportunityCandidate);
      setDraft(draftFromCandidate(saved));
      setConfirmAction(null);
      showMessage(
        status === "published"
          ? tr("اتقبلت المرشحة واتنشرت كفرصة للطلاب المطابقين لاستهدافها فقط، وظهرت في قائمة الفرص فوق.", "Candidate approved and published for matching students only; it now appears in the opportunities list above.")
          : tr("اتقبلت المرشحة كمسودة فرصة، ولسه مش ظاهرة للطلاب، وظهرت في قائمة الفرص فوق.", "Candidate approved as a draft opportunity; it is not visible to students yet and now appears in the opportunities list above."),
        "success",
      );
    } catch (error) {
      showMessage(
        isMissingDiscoveryTable(error)
          ? tr("جداول الاكتشاف لسه مش موجودة في قاعدة البيانات.", "Discovery tables are not in the database yet.")
          : tr("تعذر اعتماد المرشحة. اتأكد من البيانات وصلاحية الأدمن وحاول تاني.", "Could not approve the candidate. Check the data and admin access, then try again."),
        "error",
      );
    } finally {
      setBusyId(null);
    }
  }

  function formatDateTime(value: string | null) {
    if (!value) return tr("غير مسجل", "Not recorded");
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale);
  }

  function formatDeadline(value: string | null) {
    if (!value) return tr("غير محدد", "Not set");
    const date = new Date(`${value.slice(0, 10)}T12:00:00`);
    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString(locale);
  }

  function candidateTargetSummary(candidate: OpportunityCandidate) {
    if (!candidate.stage) return tr("المرحلة غير محددة", "Stage not set");
    const stage = candidate.stage;
    const grades =
      (candidate.grades ?? []).length > 0
        ? optionLabels(gradeOptions[stage], candidate.grades).join("، ")
        : tr("بدون صفوف", "No grades");
    const systems =
      (candidate.education_systems ?? []).length > 0
        ? optionLabels(educationSystemOptions[stage], candidate.education_systems).join("، ")
        : tr("كل أنظمة المرحلة", "All systems in stage");
    const tracks =
      stage === "youth"
        ? tr("بدون مسار", "No track")
        : (candidate.tracks ?? []).length > 0
          ? optionLabels(
              opportunityTrackOptions(stage, candidate.education_systems ?? []),
              candidate.tracks,
            ).join("، ")
          : tr("كل مسارات المرحلة/الأنظمة", "All tracks in stage/systems");
    return `${stageLabels[stage][language]} • ${grades} • ${systems} • ${tracks}`;
  }

  function renderCandidateEditor(candidate: OpportunityCandidate) {
    if (!draft) return null;
    const busy = busyId === candidate.id;
    const alreadyApproved = Boolean(
      candidate.approved_opportunity_id || candidate.status === "approved",
    );
    const expired = isExpiredDeadline(draft.deadline);
    const trackOptionsForDraft = draft.stage
      ? opportunityTrackOptions(draft.stage, draft.educationSystems)
      : [];
    const approvalErrors = validateCandidateDraft(draft, {
      forApproval: true,
      confirmExpired,
    });
    const checklist = candidateApprovalChecklist(draft, { confirmExpired });
    const missingCount = checklist.filter((entry) => !entry.ok).length;
    const candidateConfidence = normalizedConfidence(candidate.confidence);
    const deadlineDays = draft.deadline ? cairoDaysLeft(draft.deadline) : null;
    const farDeadline = deadlineDays !== null && deadlineDays > 365;

    return (
      <div className="mt-2 grid min-w-0 gap-2 border-t border-slate-100 pt-3">
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <label className={labelClass}>
            {tr("عنوان الفرصة", "Opportunity title")}
            <input
              className={inputClass}
              value={draft.title}
              onChange={(event) => patchDraft({ title: event.target.value })}
            />
          </label>
          <label className={labelClass}>
            {tr("الجهة المقدمة", "Provider")}
            <input
              className={inputClass}
              value={draft.provider}
              onChange={(event) => patchDraft({ provider: event.target.value })}
            />
          </label>
        </div>
        <label className={labelClass}>
          {tr("الوصف", "Description")}
          <textarea
            className={`${inputClass} min-h-16 resize-y`}
            value={draft.description}
            onChange={(event) => patchDraft({ description: event.target.value })}
          />
        </label>

        <SingleChips
          label={tr("المرحلة — تغييرها يمسح اختيارات المرحلة القديمة", "Stage — changing it clears the old stage's choices")}
          options={[
            { value: "", label: tr("غير محددة", "Not set") },
            ...(Object.keys(stageLabels) as Stage[]).map((stage) => ({
              value: stage,
              label: stageLabels[stage][language],
            })),
          ]}
          value={draft.stage}
          onChange={(value) => {
            const stage = value as Stage | "";
            if (stage === draft.stage) return;
            patchDraft({
              stage,
              category: "",
              grades: [],
              educationSystems: [],
              tracks: [],
            });
          }}
        />

        {draft.stage ? (
          <>
            <SingleChips
              label={tr("التصنيف", "Category")}
              options={opportunityCategoryOptions[draft.stage]}
              value={draft.category}
              onChange={(category) => patchDraft({ category })}
            />
            <MultiChips
              label={tr("الصفوف / السنوات المستهدفة", "Target grades / years")}
              hint={tr("لازم صف واحد على الأقل قبل الاعتماد.", "At least one grade is required before approval.")}
              options={gradeOptions[draft.stage]}
              values={draft.grades}
              onChange={(grades) => patchDraft({ grades })}
              emptyLabel={tr("لسه ما اخترتش صفوف", "No grades selected yet")}
            />
            <MultiChips
              label={tr("أنظمة التعليم", "Education systems")}
              hint={tr("الفاضي يعني كل أنظمة المرحلة دي بس.", "Empty means all systems in this stage only.")}
              options={educationSystemOptions[draft.stage]}
              values={draft.educationSystems}
              onChange={(educationSystems) =>
                setDraft((current) =>
                  current
                    ? pruneDraftTaxonomy({ ...current, educationSystems })
                    : current,
                )
              }
              emptyLabel={tr("الكل داخل المرحلة", "All within the stage")}
            />
            {draft.stage === "youth" && draft.tracks.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-2.5 text-[13px] leading-6 text-slate-600">
                {tr("مرحلة النشء مالهاش مسار/شعبة في نموذج الاستهداف.", "The youth stage has no track in the targeting model.")}
              </p>
            ) : (
              <MultiChips
                label={
                  draft.stage === "university"
                    ? tr("الكليات / المجالات", "Faculties / fields")
                    : tr("المسارات / الشعب", "Tracks")
                }
                hint={tr("الفاضي يعني كل مسارات المرحلة والأنظمة المختارة.", "Empty means all tracks in the stage/selected systems.")}
                options={trackOptionsForDraft}
                values={draft.tracks}
                onChange={(tracks) => patchDraft({ tracks })}
                emptyLabel={tr("الكل داخل المرحلة/الأنظمة", "All within stage/systems")}
              />
            )}
          </>
        ) : (
          <p className="rounded-xl bg-amber-50 p-2.5 text-[13px] leading-6 text-amber-900">
            {tr(
              "اختار المرحلة الأول عشان تظهر تصنيفاتها وصفوفها وأنظمتها ومساراتها بس.",
              "Choose the stage first to see only its categories, grades, systems, and tracks.",
            )}
            {draft.category
              ? ` ${tr("التصنيف المستخرج حاليًا", "Extracted category")}: ${categoryLabel("", draft.category)}`
              : ""}
          </p>
        )}

        <MultiChips
          label={tr("الاهتمامات", "Interests")}
          options={interestOptions}
          values={draft.interests}
          onChange={(interests) => patchDraft({ interests })}
          emptyLabel={tr("بدون اهتمامات محددة", "No specific interests")}
        />
        <MultiChips
          label={tr("المحافظات", "Governorates")}
          hint={tr("الفاضي يعني كل المحافظات.", "Empty means all governorates.")}
          options={governorateOptions}
          values={draft.governorates}
          onChange={(governorates) => patchDraft({ governorates })}
          emptyLabel={tr("كل المحافظات", "All governorates")}
        />

        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          <label className={labelClass}>
            {tr("الموعد النهائي (مطلوب للاعتماد)", "Deadline (required for approval)")}
            <input
              className={inputClass}
              type="date"
              value={draft.deadline}
              onChange={(event) => patchDraft({ deadline: event.target.value })}
            />
          </label>
          <label className={labelClass}>
            {tr("رابط المصدر", "Source URL")}
            <input
              className={inputClass}
              type="url"
              dir="ltr"
              placeholder="https://..."
              value={draft.sourceUrl}
              onChange={(event) => patchDraft({ sourceUrl: event.target.value })}
            />
          </label>
          <label className={labelClass}>
            {tr("رابط التقديم المباشر", "Direct application URL")}
            <input
              className={inputClass}
              type="url"
              dir="ltr"
              placeholder="https://..."
              value={draft.applicationUrl}
              onChange={(event) => patchDraft({ applicationUrl: event.target.value })}
            />
          </label>
        </div>

        <label className={labelClass}>
          {tr("المتطلبات — كل متطلب في سطر", "Requirements — one per line")}
          <textarea
            className={`${inputClass} min-h-14 resize-y`}
            value={draft.requirements}
            onChange={(event) => patchDraft({ requirements: event.target.value })}
          />
        </label>
        <label className={labelClass}>
          {tr("ملاحظات المراجعة", "Review notes")}
          <textarea
            className={`${inputClass} min-h-12 resize-y`}
            value={draft.reviewNotes}
            onChange={(event) => patchDraft({ reviewNotes: event.target.value })}
          />
        </label>

        {expired && (
          <label className="flex min-h-11 items-start gap-1.5 rounded-xl bg-red-50 p-2.5 font-bold leading-6 text-red-900">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 shrink-0 accent-red-700"
              checked={confirmExpired}
              onChange={(event) => setConfirmExpired(event.target.checked)}
            />
            {tr(
              "الموعد النهائي عدى. أنا متأكد وعاوز أعتمد المرشحة رغم كده.",
              "The deadline has passed. I am sure and want to approve this candidate anyway.",
            )}
          </label>
        )}

        {(candidateConfidence === null || candidateConfidence < 50) &&
          !alreadyApproved && (
            <p className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-[13px] font-bold leading-6 text-red-900">
              {candidateConfidence === null
                ? tr(
                    "مفيش درجة ثقة للمرشحة دي؛ راجع كل حقل مقابل المصدر قبل الاعتماد.",
                    "This candidate has no confidence score; check every field against the source before approving.",
                  )
                : tr(
                    `ثقة الاستخراج منخفضة (${candidateConfidence}/100)؛ راجع العنوان والاستهداف والموعد والروابط مقابل المصدر قبل الاعتماد.`,
                    `Extraction confidence is low (${candidateConfidence}/100); check title, targeting, deadline, and links against the source before approving.`,
                  )}
            </p>
          )}
        {farDeadline && !alreadyApproved && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[13px] font-bold leading-6 text-amber-900">
            {tr(
              "الموعد النهائي بعيد (أكتر من سنة)؛ اتأكد إنه مذكور صراحة في المصدر ومش تاريخ متخمن أو تاريخ فعالية قديمة قبل الاعتماد.",
              "The deadline is far away (over a year); make sure it is stated explicitly in the source and is not a guessed or old event date before approving.",
            )}
          </p>
        )}

        {alreadyApproved ? (
          <p className="rounded-xl bg-emerald-50 p-2.5 font-bold leading-6 text-emerald-900">
            {tr(
              "المرشحة دي اتقبلت قبل كده واتعملت منها فرصة موجودة في قائمة الفرص فوق؛ الاعتماد التاني مقفول عشان ما تتكررش الفرصة.",
              "This candidate was already approved into an opportunity in the list above; approving again is locked so the opportunity is not duplicated.",
            )}
          </p>
        ) : (
          <div
            id={`approval-checklist-${candidate.id}`}
            className={`rounded-xl p-2.5 ${
              missingCount > 0 ? "bg-amber-50" : "bg-emerald-50"
            }`}
          >
            <p
              className={`text-[13px] font-extrabold leading-6 ${
                missingCount > 0 ? "text-amber-900" : "text-emerald-900"
              }`}
            >
              {missingCount > 0
                ? tr(
                    `قائمة التحقق قبل الاعتماد: ناقص ${missingCount} من الحقول الأساسية، والاعتماد مقفول لحد ما تكملها.`,
                    `Pre-approval checklist: ${missingCount} essential field(s) missing; approval is locked until they are complete.`,
                  )
                : tr(
                    "قائمة التحقق قبل الاعتماد: كل الحقول الأساسية كاملة. الاعتماد كمسودة مش بينشرها؛ النشر بيحصل بس بزر «اعتماد ونشر».",
                    "Pre-approval checklist: all essential fields are complete. Approving as a draft does not publish it; publishing only happens with the explicit approve-and-publish button.",
                  )}
            </p>
            <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {checklist.map((entry) => (
                <li
                  key={entry.key}
                  className={`flex min-w-0 items-start gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] leading-6 ${
                    entry.ok
                      ? "bg-white text-slate-700"
                      : "bg-white font-bold text-amber-900"
                  }`}
                >
                  <span aria-hidden="true" className="shrink-0 font-extrabold">
                    {entry.ok ? "✓" : "✗"}
                  </span>
                  <span className="min-w-0 break-words">
                    {language === "ar" ? entry.labelAr : entry.labelEn}
                    {!entry.ok && (
                      <span className="block font-normal">
                        {language === "ar" ? entry.fixAr : entry.fixEn}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {confirmAction && (
          <div className="rounded-xl bg-red-50 p-2.5">
            <p className="font-bold leading-6 text-red-900">
              {confirmAction === "publish"
                ? tr("متأكد إنك عاوز تعتمد وتنشر الفرصة دي دلوقتي للطلاب المطابقين؟", "Are you sure you want to approve and publish this opportunity now for matching students?")
                : confirmAction === "rejected"
                  ? tr("متأكد؟ هتترفض وتتحذف نهائيًا ومش هتظهر تاني.", "Sure? It will be rejected and permanently deleted.")
                  : tr("متأكد إنك عاوز تعلّم المرشحة دي كمكررة؟", "Are you sure you want to mark this candidate as a duplicate?")}
            </p>
            {confirmAction === "publish" && (
              <label className="mt-2 flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-[14px] font-bold leading-6 text-emerald-950">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 shrink-0 accent-emerald-700"
                  checked={freeConfirmed}
                  onChange={(event) => setFreeConfirmed(event.target.checked)}
                />
                <span>
                  {tr(
                    "أؤكد إني راجعت المصدر الرسمي وإن الفرصة دي مجانية بالكامل للطالب: مفيش رسوم تقديم ولا اشتراك ولا دفع مطلوب. (SUMM بينشر فرص مجانية بس.)",
                    "I confirm I checked the official source and this opportunity is completely free for the student: no application fee, subscription, or payment required. (SUMM only publishes free opportunities.)",
                  )}
                </span>
              </label>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={
                  busy ||
                  (confirmAction === "publish" &&
                    (approvalErrors.length > 0 || !freeConfirmed))
                }
                title={
                  confirmAction === "publish" && approvalErrors.length > 0
                    ? tr(
                        "النشر مقفول: كمّل الحقول الأساسية الناقصة في قائمة التحقق فوق الأول.",
                        "Publishing is locked: complete the missing essential fields in the checklist above first.",
                      )
                    : confirmAction === "publish" && !freeConfirmed
                      ? tr(
                          "النشر مقفول لحد ما تأكد إن الفرصة مجانية بالكامل",
                          "Publishing is locked until you confirm the opportunity is completely free",
                        )
                      : undefined
                }
                onClick={() => {
                  if (confirmAction === "publish") {
                    void approveCandidate(candidate, "published");
                  } else if (confirmAction === "rejected") {
                    void deleteCandidate(candidate);
                  } else {
                    void setCandidateStatus(candidate, confirmAction);
                  }
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-red-700 px-4 py-1.5 font-bold text-white disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-700"
              >
                {busy ? tr("جاري التنفيذ...", "Working...") : tr("أيوه، نفّذ", "Yes, do it")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setFreeConfirmed(false);
                  setConfirmAction(null);
                }}
                className={secondaryButtonClass}
              >
                {tr("إلغاء", "Cancel")}
              </button>
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-wrap gap-1.5">
          <Button disabled={busy} onClick={() => void saveEdits(candidate)}>
            {busy ? tr("جاري الحفظ...", "Saving...") : tr("حفظ التعديلات", "Save edits")}
          </Button>
          <button
            type="button"
            disabled={busy || alreadyApproved || approvalErrors.length > 0}
            aria-describedby={
              approvalErrors.length > 0
                ? `approval-checklist-${candidate.id}`
                : undefined
            }
            title={
              approvalErrors.length > 0
                ? tr(
                    "الاعتماد مقفول: كمّل الحقول الناقصة في قائمة التحقق فوق الأول.",
                    "Approval is locked: complete the missing fields in the checklist above first.",
                  )
                : undefined
            }
            onClick={() => void approveCandidate(candidate, "draft")}
            className={secondaryButtonClass}
          >
            {tr("اعتماد كمسودة فرصة", "Approve as draft")}
          </button>
          <button
            type="button"
            disabled={busy || alreadyApproved || approvalErrors.length > 0}
            aria-describedby={
              approvalErrors.length > 0
                ? `approval-checklist-${candidate.id}`
                : undefined
            }
            title={
              approvalErrors.length > 0
                ? tr(
                    "الاعتماد والنشر مقفول: كمّل الحقول الناقصة في قائمة التحقق فوق الأول.",
                    "Approve & publish is locked: complete the missing fields in the checklist above first.",
                  )
                : undefined
            }
            onClick={() => {
              setFreeConfirmed(false);
              setConfirmAction("publish");
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-emerald-700 px-4 py-1.5 text-center font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700 disabled:hover:bg-slate-200"
          >
            {tr("اعتماد ونشر", "Approve & publish")}
          </button>
          <button
            type="button"
            disabled={busy || alreadyApproved}
            onClick={() => setConfirmAction("rejected")}
            className={dangerButtonClass}
          >
            {tr("رفض وحذف نهائي", "Reject & delete")}
          </button>
        </div>
      </div>
    );
  }

  function renderCandidate(candidate: OpportunityCandidate) {
    const source = candidate.source_id ? sourceById.get(candidate.source_id) : undefined;
    const confidence = normalizedConfidence(candidate.confidence);
    const snippets = evidenceSnippets(candidate.evidence);
    const open = openId === candidate.id;
    const requirementsText = Array.isArray(candidate.requirements)
      ? candidate.requirements.join("\n")
      : candidate.requirements ?? "";
    const lowConfidence = confidence !== null && confidence < 50;
    const missingEssentials =
      candidate.status === "approved" || candidate.approved_opportunity_id
        ? 0
        : candidateMissingEssentials(candidate);
    const pile = candidateReviewPile(candidate);
    return (
      <article
        key={candidate.id}
        className={`min-w-0 overflow-hidden rounded-xl border ${
          lowConfidence
            ? "border-red-300 bg-red-50"
            : confidence === null
              ? "border-amber-300 bg-amber-50"
              : "border-slate-200"
        }`}
      >
        <button
          type="button"
          aria-expanded={open}
          aria-label={tr(
            open ? "طيّ تفاصيل المرشحة" : "فتح تفاصيل المرشحة ومراجعتها",
            open ? "Collapse candidate details" : "Expand candidate details and review",
          )}
          onClick={() => openCandidate(candidate)}
          className="flex w-full min-w-0 items-center gap-1.5 px-2.5 py-1.5 text-start"
        >
          <h3 className="min-w-0 flex-1 break-words text-[13px] font-extrabold leading-5 sm:text-sm">
            {candidate.title || tr("مرشحة بدون عنوان", "Untitled candidate")}
          </h3>
          <span className="shrink-0 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold leading-4 text-violet-900">
            {candidateQualityLabel(candidate)} • {candidateStatusLabels[candidate.status]?.[language] ?? candidate.status}
          </span>
          {pile && (
            <span className="hidden shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold leading-4 text-slate-700 sm:inline">
              {tr("استهداف", "Targeting")} {pile.targetingScore}/100
              {pile.reasonsAr.length > 0 ? ` • ${pile.reasonsAr[0]}` : ""}
            </span>
          )}
          <RowChevron open={open} />
        </button>
        {open && (
        <div className="min-w-0 px-2.5 pb-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
            <p className="min-w-0 break-words text-xs font-bold text-violet-700">
              {candidate.provider || tr("جهة غير محددة", "Provider not set")}
              {candidate.category
                ? ` • ${categoryLabel(candidate.stage ?? "", candidate.category)}`
                : ""}
            </p>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold leading-4 ${
                confidence === null
                  ? "bg-amber-100 text-amber-900 ring-1 ring-amber-300"
                  : confidence >= 80
                    ? "bg-emerald-50 text-emerald-900"
                    : confidence >= 50
                      ? "bg-amber-50 text-amber-900"
                      : "bg-red-600 text-white"
              }`}
            >
              {confidence === null
                ? tr("بدون درجة ثقة — راجع يدويًا", "No confidence — review manually")
                : lowConfidence
                  ? `${tr("ثقة منخفضة", "Low confidence")} ${confidence}/100`
                  : `${tr("الثقة", "Confidence")} ${confidence}/100`}
            </span>
            {missingEssentials > 0 && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold leading-4 text-amber-900 ring-1 ring-amber-300">
                {tr(
                  `ناقص ${missingEssentials} حقل أساسي قبل الاعتماد`,
                  `${missingEssentials} essential field(s) missing before approval`,
                )}
              </span>
            )}
          </div>

        {candidate.description && (
          <p className="mt-2 break-words text-[13px] leading-6 text-slate-600">
            {candidate.description}
          </p>
        )}

        <dl className="mt-2 grid gap-1.5 text-[13px] leading-6 text-slate-600">
          <div>
            <dt className="inline font-extrabold text-slate-800">{tr("الاستهداف: ", "Targeting: ")}</dt>
            <dd className="inline">{candidateTargetSummary(candidate)}</dd>
          </div>
          <div>
            <dt className="inline font-extrabold text-slate-800">{tr("الاهتمامات: ", "Interests: ")}</dt>
            <dd className="inline">
              {(candidate.interests ?? []).length > 0
                ? optionLabels(interestOptions, candidate.interests).join("، ")
                : tr("غير محددة", "Not set")}
              {" • "}
              {(candidate.governorates ?? []).length > 0
                ? (candidate.governorates ?? []).join("، ")
                : tr("كل المحافظات", "All governorates")}
            </dd>
          </div>
          <div>
            <dt className="inline font-extrabold text-slate-800">{tr("الموعد النهائي: ", "Deadline: ")}</dt>
            <dd className="inline">
              {formatDeadline(candidate.deadline)}
              {candidate.deadline && isExpiredDeadline(candidate.deadline)
                ? ` (${tr("عدى", "passed")})`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="inline font-extrabold text-slate-800">{tr("المصدر: ", "Source: ")}</dt>
            <dd className="inline">
              {source
                ? sourceDisplayName(source, language)
                : tr("بدون مصدر مسجل", "No registered source")}
              {candidate.extraction_method
                ? ` • ${bilingualLabel(extractionMethodLabels, candidate.extraction_method, language)}`
                : ""}
            </dd>
          </div>
          <div>
            <dt className="inline font-extrabold text-slate-800">{tr("أول ظهور / آخر ظهور: ", "First / last seen: ")}</dt>
            <dd className="inline">
              {formatDateTime(candidate.first_seen_at)} / {formatDateTime(candidate.last_seen_at)}
            </dd>
          </div>
          {requirementsText && (
            <div>
              <dt className="inline font-extrabold text-slate-800">{tr("المتطلبات: ", "Requirements: ")}</dt>
              <dd className="inline whitespace-pre-wrap break-words">{requirementsText}</dd>
            </div>
          )}
          {candidate.review_notes && (
            <div>
              <dt className="inline font-extrabold text-slate-800">{tr("ملاحظات المراجعة: ", "Review notes: ")}</dt>
              <dd className="inline whitespace-pre-wrap break-words">{candidate.review_notes}</dd>
            </div>
          )}
          {candidate.reviewed_at && (
            <div>
              <dt className="inline font-extrabold text-slate-800">{tr("آخر مراجعة: ", "Last review: ")}</dt>
              <dd className="inline">{formatDateTime(candidate.reviewed_at)}</dd>
            </div>
          )}
          {candidate.approved_opportunity_id && (
            <div>
              <dt className="inline font-extrabold text-slate-800">{tr("الفرصة المعتمدة: ", "Approved opportunity: ")}</dt>
              <dd className="inline">
                {tr("موجودة في قائمة الفرص فوق", "In the opportunities list above")}
              </dd>
            </div>
          )}
          <div>
            <dt className="inline font-extrabold text-slate-800">{tr("اتعملت / آخر تحديث: ", "Created / updated: ")}</dt>
            <dd className="inline">
              {formatDateTime(candidate.created_at)} / {formatDateTime(candidate.updated_at)}
            </dd>
          </div>
        </dl>

        <TechnicalDetails label={tr("تفاصيل تقنية", "Technical details")}>
          <p>{tr("رقم المرشحة", "Candidate ID")}: {candidate.id}</p>
          {candidate.source_id && (
            <p>{tr("رقم المصدر", "Source ID")}: {candidate.source_id}</p>
          )}
          {candidate.run_id && (
            <p>{tr("رقم التشغيل", "Run ID")}: {candidate.run_id}</p>
          )}
          {candidate.fingerprint && <p>fingerprint: {candidate.fingerprint}</p>}
          {candidate.content_hash && <p>content hash: {candidate.content_hash}</p>}
          {candidate.reviewed_by && (
            <p>{tr("راجعها (رقم الحساب)", "Reviewed by (account ID)")}: {candidate.reviewed_by}</p>
          )}
          {candidate.approved_opportunity_id && (
            <p>
              {tr("رقم الفرصة المعتمدة", "Approved opportunity ID")}:{" "}
              {candidate.approved_opportunity_id}
            </p>
          )}
          {(candidate.warnings ?? []).length > 0 && (
            <p>
              {tr("أكواد التحذيرات الخام", "Raw warning codes")}:{" "}
              {(candidate.warnings ?? []).join("، ")}
            </p>
          )}
          {candidate.evidence != null && (
            <p>
              {tr("أدلة الاستخراج الخام (JSON)", "Raw extraction evidence (JSON)")}:{" "}
              {discoveryJsonSummary(candidate.evidence, 800)}
            </p>
          )}
          {snippets.length > 0 && (
            <div>
              <p className="font-bold">
                {tr("دليل الاستخراج الخام من المصدر", "Raw extraction evidence from the source")}
              </p>
              <ul className="mt-1 grid gap-1">
                {snippets.map((snippet, index) => (
                  <li key={`${snippet}-${index}`} className="whitespace-pre-wrap">
                    • {evidenceLabel(snippet, language)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {candidate.raw_excerpt && (
            <p className="whitespace-pre-wrap">
              {tr("مقتطف خام من المصدر", "Raw source excerpt")}:{" "}
              {candidate.raw_excerpt}
            </p>
          )}
          {candidate.source_url && (
            <p>
              {tr("رابط المصدر الكامل", "Full source URL")}: {candidate.source_url}
            </p>
          )}
          {candidate.application_url && (
            <p>
              {tr("رابط التقديم الكامل", "Full application URL")}:{" "}
              {candidate.application_url}
            </p>
          )}
        </TechnicalDetails>

        {(snippets.length > 0 || candidate.raw_excerpt) && (
          <p className="mt-2 rounded-xl bg-slate-50 p-2.5 text-[13px] leading-6 text-slate-600">
            {tr(
              "فيه دليل استخراج من المصدر محفوظ للمراجعة؛ النص الخام والروابط الكاملة موجودة مطوية في «تفاصيل تقنية» فوق، وراجع المصدر الرسمي قبل الاعتماد.",
              "Extraction evidence from the source is saved for review; the raw text and full URLs are folded under Technical details above. Check the official source before approving.",
            )}
          </p>
        )}

        {(candidate.warnings ?? []).length > 0 && (
          <ul className="mt-2 grid gap-1.5 rounded-xl bg-amber-50 p-2.5 text-[13px] font-bold leading-6 text-amber-900">
            {(candidate.warnings ?? []).map((warning, index) => (
              <li key={`${warning}-${index}`} className="break-words">
                ⚠ {candidateWarningLabel(warning, language)}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-bold">
          {candidate.source_url &&
            (isHttpUrl(candidate.source_url) ? (
              <a
                href={candidate.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center break-all text-violet-800"
              >
                {tr("رابط المصدر", "Source link")}
              </a>
            ) : (
              <span className="inline-flex min-h-11 items-center break-all text-red-700">
                {tr("رابط مصدر غير صالح — النص الكامل في تفاصيل تقنية", "Invalid source URL — full text in Technical details")}
              </span>
            ))}
          {candidate.application_url &&
            (isHttpUrl(candidate.application_url) ? (
              <a
                href={candidate.application_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center break-all text-violet-800"
              >
                {tr("رابط التقديم", "Application link")}
              </a>
            ) : (
              <span className="inline-flex min-h-11 items-center break-all text-red-700">
                {tr("رابط تقديم غير صالح — النص الكامل في تفاصيل تقنية", "Invalid application URL — full text in Technical details")}
              </span>
            ))}
        </div>

        {renderCandidateEditor(candidate)}
        </div>
        )}
      </article>
    );
  }

  function patchSourceForm(patch: Partial<DiscoverySourceDraft>) {
    setSourceForm((current) => ({ ...current, ...patch }));
  }

  function startCreateSource() {
    setEditingSource(null);
    setSourceForm({ ...emptySourceDraft });
    setSlugManual(false);
    setShowSourceForm(true);
    setMessage("");
  }

  function startEditSource(source: DiscoverySource) {
    setEditingSource(source);
    setSourceForm({
      slug: source.slug,
      nameAr: source.name_ar ?? "",
      nameEn: source.name_en ?? "",
      provider: source.provider ?? "",
      url: source.url,
      parserType: source.parser_type,
      allowedDomains: (source.allowed_domains ?? []).join("\n"),
      frequencyHours: String(source.frequency_hours ?? 24),
      enabled: source.enabled,
      disabledReason: source.disabled_reason ?? "",
    });
    setSlugManual(true);
    setShowSourceForm(true);
    setMessage("");
  }

  async function saveSource() {
    if (!supabase || busyId) return;
    const errors = validateSourceDraft(sourceForm);
    if (errors.length > 0) {
      showMessage(
        errors.map((error) => sourceValidationLabels[error][language]).join(" "),
        "error",
      );
      return;
    }
    setBusyId(editingSource?.id ?? "new-source");
    setMessage("");
    const payload = sourceDraftPayload(sourceForm);
    const result = editingSource
      ? await supabase
          .from("discovery_sources")
          .update(payload)
          .eq("id", editingSource.id)
          .select(discoverySourceColumns)
          .single()
      : await supabase
          .from("discovery_sources")
          .insert(payload)
          .select(discoverySourceColumns)
          .single();
    setBusyId(null);
    if (result.error || !result.data) {
      const duplicate = result.error?.message.toLowerCase().includes("duplicate");
      showMessage(
        duplicate
          ? tr("الـSlug ده مستخدم لمصدر تاني. غيّره وحاول تاني.", "That slug is used by another source. Change it and try again.")
          : isMissingDiscoveryTable(result.error)
            ? tr("جداول الاكتشاف لسه مش موجودة في قاعدة البيانات.", "Discovery tables are not in the database yet.")
            : tr("تعذر حفظ المصدر. حاول تاني.", "Could not save the source. Try again."),
        "error",
      );
      return;
    }
    const saved = result.data as DiscoverySource;
    setSources((current) =>
      editingSource
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [...current, saved],
    );
    setEditingSource(null);
    setSourceForm({ ...emptySourceDraft });
    setShowSourceForm(false);
    showMessage(
      saved.enabled
        ? tr("اتحفظ المصدر وهو مفعّل. هيتفحص في التشغيل الجاي أو شغّله دلوقتي من زرار المصدر.", "Source saved and enabled. It will be checked on the next run, or run it now from its button.")
        : tr("اتحفظ المصدر وهو موقوف، ومش هيتفحص لحد ما تفعّله.", "Source saved disabled; it will not be checked until you enable it."),
      "success",
    );
  }

  async function toggleSource(source: DiscoverySource) {
    if (!supabase || busyId) return;
    setBusyId(source.id);
    setMessage("");
    const { data, error } = await supabase
      .from("discovery_sources")
      .update({
        enabled: !source.enabled,
        disabled_reason: source.enabled ? source.disabled_reason : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", source.id)
      .select(discoverySourceColumns)
      .single();
    setBusyId(null);
    if (error || !data) {
      showMessage(tr("تعذر تغيير حالة المصدر. حاول تاني.", "Could not change the source state. Try again."), "error");
      return;
    }
    const saved = data as DiscoverySource;
    setSources((current) => current.map((item) => (item.id === saved.id ? saved : item)));
    showMessage(
      saved.enabled
        ? tr(`اتفعّل مصدر «${sourceDisplayName(saved, language)}».`, `Source “${sourceDisplayName(saved, language)}” enabled.`)
        : tr(`اتوقف مصدر «${sourceDisplayName(saved, language)}» ومش هيتفحص.`, `Source “${sourceDisplayName(saved, language)}” disabled and will not be checked.`),
      "success",
    );
  }

  function renderSources() {
    const failureCounts = sourceFailureCounts(runs);
    const repeatedFailures = sources
      .map((source) => ({ source, count: failureCounts.get(source.slug) ?? 0 }))
      .filter((entry) => entry.count >= 2)
      .sort((a, b) => b.count - a.count);
    return (
      <div className="mt-3 grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <p className="text-[13px] font-bold text-slate-600">
            {sources.length} {tr("مصدر", "sources")} •{" "}
            {sources.filter((source) => source.enabled).length} {tr("مفعّل", "enabled")}
          </p>
          {!showSourceForm && (
            <Button disabled={missingTables} onClick={startCreateSource}>
              {tr("إضافة مصدر رسمي", "Add official source")}
            </Button>
          )}
        </div>

        {showSourceForm && (
          <div className="grid min-w-0 gap-2 rounded-xl border border-violet-200 bg-violet-50/50 p-2.5">
            <h3 className="text-[13px] font-extrabold sm:text-base">
              {editingSource
                ? `${tr("تعديل مصدر", "Edit source")}: ${sourceDisplayName(editingSource, language)}`
                : tr("مصدر رسمي جديد", "New official source")}
            </h3>
            <div className="grid min-w-0 gap-2 sm:grid-cols-2">
              <label className={labelClass}>
                {tr("الاسم بالعربي", "Name in Arabic")}
                <input
                  className={inputClass}
                  value={sourceForm.nameAr}
                  onChange={(event) => patchSourceForm({ nameAr: event.target.value })}
                />
              </label>
              <label className={labelClass}>
                {tr("الاسم بالإنجليزية", "Name in English")}
                <input
                  className={inputClass}
                  dir="ltr"
                  value={sourceForm.nameEn}
                  onChange={(event) => {
                    const nameEn = event.target.value;
                    patchSourceForm({
                      nameEn,
                      slug: slugManual ? sourceForm.slug : slugifySource(nameEn),
                    });
                  }}
                />
              </label>
              <label className={labelClass}>
                Slug
                <input
                  className={inputClass}
                  dir="ltr"
                  placeholder="official-source"
                  value={sourceForm.slug}
                  onChange={(event) => {
                    setSlugManual(true);
                    patchSourceForm({ slug: event.target.value });
                  }}
                />
              </label>
              <label className={labelClass}>
                {tr("الجهة الرسمية", "Official provider")}
                <input
                  className={inputClass}
                  value={sourceForm.provider}
                  onChange={(event) => patchSourceForm({ provider: event.target.value })}
                />
              </label>
              <label className={`${labelClass} sm:col-span-2`}>
                {tr("رابط الخلاصة / الخريطة / الصفحة", "Feed / sitemap / page URL")}
                <input
                  className={inputClass}
                  type="url"
                  dir="ltr"
                  placeholder="https://..."
                  value={sourceForm.url}
                  onChange={(event) => patchSourceForm({ url: event.target.value })}
                />
              </label>
            </div>
            <SingleChips
              label={tr("نوع المصدر", "Parser type")}
              options={parserTypeOptions.map((option) => ({
                value: option.value,
                label: language === "ar" ? option.labelAr : option.labelEn,
              }))}
              value={sourceForm.parserType}
              onChange={(value) =>
                patchSourceForm({ parserType: value as DiscoveryParserType })
              }
            />
            <label className={labelClass}>
              {tr("النطاقات المسموحة — كل نطاق في سطر (فاضي = نطاق الرابط بس)", "Allowed domains — one per line (empty = the URL host only)")}
              <textarea
                className={`${inputClass} min-h-12 resize-y`}
                dir="ltr"
                placeholder={"example.gov.eg\napply.example.gov.eg"}
                value={sourceForm.allowedDomains}
                onChange={(event) => patchSourceForm({ allowedDomains: event.target.value })}
              />
            </label>
            <div className="grid min-w-0 gap-2 sm:grid-cols-2">
              <SingleChips
                label={tr("تكرار الفحص", "Check frequency")}
                options={[
                  { value: "6", label: tr("كل 6 ساعات", "Every 6 hours") },
                  { value: "12", label: tr("كل 12 ساعة", "Every 12 hours") },
                  { value: "24", label: tr("يوميًا", "Daily") },
                  { value: "72", label: tr("كل 3 أيام", "Every 3 days") },
                  { value: "168", label: tr("أسبوعيًا", "Weekly") },
                ]}
                value={sourceForm.frequencyHours}
                onChange={(frequencyHours) => patchSourceForm({ frequencyHours })}
              />
              <label className={labelClass}>
                {tr("أو عدد ساعات مخصص (1–720)", "Or custom hours (1–720)")}
                <input
                  className={inputClass}
                  type="number"
                  min={1}
                  max={720}
                  step={1}
                  dir="ltr"
                  value={sourceForm.frequencyHours}
                  onChange={(event) => patchSourceForm({ frequencyHours: event.target.value })}
                />
              </label>
            </div>
            <SingleChips
              label={tr("حالة المصدر", "Source state")}
              options={[
                { value: "enabled", label: tr("مفعّل", "Enabled") },
                { value: "disabled", label: tr("موقوف", "Disabled") },
              ]}
              value={sourceForm.enabled ? "enabled" : "disabled"}
              onChange={(value) => patchSourceForm({ enabled: value === "enabled" })}
            />
            {!sourceForm.enabled && (
              <label className={labelClass}>
                {tr("سبب الإيقاف", "Disabled reason")}
                <input
                  className={inputClass}
                  value={sourceForm.disabledReason}
                  onChange={(event) => patchSourceForm({ disabledReason: event.target.value })}
                />
              </label>
            )}
            <div className="flex flex-wrap gap-1.5">
              <Button disabled={Boolean(busyId)} onClick={() => void saveSource()}>
                {busyId ? tr("جاري الحفظ...", "Saving...") : tr("حفظ المصدر", "Save source")}
              </Button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => {
                  setEditingSource(null);
                  setSourceForm({ ...emptySourceDraft });
                  setShowSourceForm(false);
                }}
                className={secondaryButtonClass}
              >
                {tr("إلغاء", "Cancel")}
              </button>
            </div>
          </div>
        )}

        {repeatedFailures.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-[13px] leading-6 text-red-900"
          >
            <p className="font-extrabold">
              {tr(
                "تنبيه: مصادر فشل فحصها بيتكرر في آخر التشغيلات المحملة",
                "Warning: sources failing repeatedly in the loaded recent runs",
              )}
            </p>
            <ul className="mt-1 grid gap-1">
              {repeatedFailures.map(({ source, count }) => (
                <li key={source.id} className="break-words">
                  {tr(
                    `«${sourceDisplayName(source, language)}» ظهر في أخطاء ${count} تشغيلات. راجع رابطه ونوعه، أو أوقفه لحد ما يتصلح بدل ما يفضل يفشل كل مرة.`,
                    `“${sourceDisplayName(source, language)}” appeared in errors in ${count} runs. Check its URL/parser, or disable it until fixed instead of failing every run.`,
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {sources.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-3 leading-6 text-slate-600">
            {tr("مفيش مصادر لسه. ضيف مصادر رسمية بس (وزارات، جامعات، جهات مانحة) وخلّي النطاقات المسموحة ضيقة.", "No sources yet. Add official sources only (ministries, universities, funders) and keep allowed domains narrow.")}
          </p>
        ) : (
          sources.map((source) => {
            const failureCount = failureCounts.get(source.slug) ?? 0;
            const sourceOpen = openSourceId === source.id;
            return (
            <article
              key={source.id}
              className={`min-w-0 overflow-hidden rounded-xl border ${
                failureCount >= 2
                  ? "border-red-300 bg-red-50"
                  : "border-slate-200"
              }`}
            >
              <button
                type="button"
                aria-expanded={sourceOpen}
                aria-label={tr(
                  sourceOpen ? "طيّ تفاصيل المصدر" : "فتح تفاصيل المصدر وإجراءاته",
                  sourceOpen ? "Collapse source details" : "Expand source details and actions",
                )}
                onClick={() => setOpenSourceId(sourceOpen ? null : source.id)}
                className="flex w-full min-w-0 items-center gap-1.5 px-2.5 py-1.5 text-start"
              >
                <h3 className="min-w-0 flex-1 break-words text-[13px] font-extrabold leading-5 sm:text-sm">
                  {sourceDisplayName(source, language)}
                </h3>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold leading-4 ${
                    source.enabled
                      ? "bg-emerald-50 text-emerald-900"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {source.enabled ? tr("مفعّل", "Enabled") : tr("موقوف", "Disabled")}
                </span>
                <RowChevron open={sourceOpen} />
              </button>
              {sourceOpen && (
              <div className="min-w-0 px-2.5 pb-2.5">
              <p className="break-words border-t border-slate-100 pt-2 text-xs font-bold text-violet-700">
                {source.provider || ""} • {source.parser_type.toUpperCase()} •{" "}
                {tr("كل", "every")} {source.frequency_hours ?? "—"} {tr("ساعة", "hours")}
              </p>
              <dl className="mt-2 grid gap-1.5 text-[13px] leading-6 text-slate-600">
                <div className="break-all">
                  <dt className="inline font-extrabold text-slate-800">Slug: </dt>
                  <dd className="inline">{source.slug}</dd>
                </div>
                <div className="break-all">
                  <dt className="inline font-extrabold text-slate-800">{tr("الرابط: ", "URL: ")}</dt>
                  <dd className="inline">
                    {isHttpUrl(source.url) ? (
                      <a href={source.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-bold text-violet-800">
                        {source.url}
                      </a>
                    ) : (
                      source.url
                    )}
                  </dd>
                </div>
                <div className="break-all">
                  <dt className="inline font-extrabold text-slate-800">{tr("النطاقات المسموحة: ", "Allowed domains: ")}</dt>
                  <dd className="inline">
                    {(source.allowed_domains ?? []).join("، ") || tr("غير مسجلة", "Not recorded")}
                  </dd>
                </div>
                <div>
                  <dt className="inline font-extrabold text-slate-800">{tr("آخر فحص / آخر نجاح: ", "Last checked / success: ")}</dt>
                  <dd className="inline">
                    {formatDateTime(source.last_checked_at)} / {formatDateTime(source.last_success_at)}
                  </dd>
                </div>
                {!source.enabled && (
                  <div>
                    <dt className="inline font-extrabold text-slate-800">{tr("سبب الإيقاف: ", "Disabled reason: ")}</dt>
                    <dd className="inline break-words">
                      {disabledReasonExplanation(source.disabled_reason, language)}
                    </dd>
                  </div>
                )}
                {failureCount >= 2 && (
                  <div className="rounded-xl bg-red-100 p-2.5 font-bold text-red-900">
                    {tr(
                      `فشل الفحص بيتكرر: ظهر المصدر ده في أخطاء ${failureCount} من آخر التشغيلات المحملة.`,
                      `Repeated check failure: this source appeared in errors in ${failureCount} of the loaded recent runs.`,
                    )}
                    {source.last_success_at
                      ? ` ${tr("آخر نجاح كان", "Last success was")} ${formatDateTime(source.last_success_at)}.`
                      : ` ${tr("ومفيش نجاح مسجل ليه لسه.", "And it has no recorded success yet.")}`}
                  </div>
                )}
                {source.last_error && (
                  <div className="rounded-xl bg-red-50 p-2.5 font-bold text-red-900">
                    {tr("آخر خطأ: ", "Last error: ")}
                    <span className="break-words font-normal">
                      {discoveryErrorExplanation(source.last_error, language)}
                    </span>
                  </div>
                )}
              </dl>
              <TechnicalDetails label={tr("تفاصيل تقنية", "Technical details")}>
                <p>{tr("رقم المصدر", "Source ID")}: {source.id}</p>
                {source.disabled_reason && (
                  <p>
                    {tr("سبب الإيقاف الخام", "Raw disabled reason")}:{" "}
                    {source.disabled_reason}
                  </p>
                )}
                {source.last_error && (
                  <p>
                    {tr("آخر خطأ خام", "Raw last error")}: {source.last_error}
                  </p>
                )}
              </TechnicalDetails>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => void toggleSource(source)}
                  className={secondaryButtonClass}
                >
                  {source.enabled ? tr("إيقاف المصدر", "Disable source") : tr("تفعيل المصدر", "Enable source")}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyId)}
                  onClick={() => startEditSource(source)}
                  className={secondaryButtonClass}
                >
                  {tr("تعديل", "Edit")}
                </button>
                <button
                  type="button"
                  disabled={Boolean(runBusy) || missingTables}
                  onClick={() => void runDiscovery(false, [source.slug])}
                  className={secondaryButtonClass}
                >
                  {runBusy === `source:${source.slug}`
                    ? tr("جاري التشغيل...", "Running...")
                    : tr("تشغيل المصدر ده", "Run this source")}
                </button>
              </div>
              </div>
              )}
            </article>
            );
          })
        )}
      </div>
    );
  }

  function renderRuns() {
    if (runs.length === 0) {
      return (
        <p className="mt-3 rounded-xl bg-slate-50 p-3 leading-6 text-slate-600">
          {tr("لسه ما دورناش. اضغط «دور على فرص جديدة».", "No searches yet.")}
        </p>
      );
    }
    return (
      <div className="mt-3 grid min-w-0 gap-2">
        {runs.map((run) => {
          const errorsText =
            run.errors === 0 || run.errors === "0"
              ? ""
              : discoveryJsonSummary(run.errors);
          const metadataText = discoveryJsonSummary(run.metadata, 240);
          const counts: Array<[string, number | null]> = [
            [tr("مصادر", "Sources"), run.sources_checked],
            [tr("صفحات", "Pages"), run.pages_fetched],
            [tr("اتلقت", "Found"), run.candidates_found],
            [tr("جديدة", "Created"), run.candidates_created],
            [tr("اتحدّثت", "Updated"), run.candidates_updated],
            [tr("مكررة", "Duplicates"), run.duplicates],
          ];
          const runOpen = openRunId === run.id;
          return (
            <article
              key={run.id}
              className="min-w-0 overflow-hidden rounded-xl border border-slate-200"
            >
              <button
                type="button"
                aria-expanded={runOpen}
                aria-label={tr(
                  runOpen ? "طيّ تفاصيل التشغيل" : "فتح تفاصيل التشغيل",
                  runOpen ? "Collapse run details" : "Expand run details",
                )}
                onClick={() => setOpenRunId(runOpen ? null : run.id)}
                className="flex w-full min-w-0 items-center gap-1.5 px-2.5 py-1.5 text-start"
              >
                <h3 className="min-w-0 flex-1 break-words text-[13px] font-extrabold leading-5 sm:text-sm">
                  {formatDateTime(run.started_at)}
                </h3>
                <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold leading-4 ${
                      run.status === "failed"
                        ? "bg-red-600 text-white"
                        : run.status === "partial"
                          ? "bg-amber-100 text-amber-900 ring-1 ring-amber-300"
                          : "bg-violet-50 text-violet-900"
                    }`}
                  >
                    {run.status
                      ? bilingualLabel(runStatusLabels, run.status, language)
                      : tr("بدون حالة", "No status")}
                </span>
                <RowChevron open={runOpen} />
              </button>
              {runOpen && (
              <div className="min-w-0 px-2.5 pb-2.5">
              <p className="border-t border-slate-100 pt-2 text-xs font-bold text-slate-500">
                {run.trigger_type
                  ? bilingualLabel(triggerTypeLabels, run.trigger_type, language)
                  : tr("تشغيل", "Run")}
                {run.dry_run ? ` • ${tr("بحث تجريبي", "Preview")}` : ""}
                {run.finished_at
                  ? ` • ${tr("خلص", "finished")} ${formatDateTime(run.finished_at)}`
                  : ""}
              </p>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center sm:grid-cols-6">
                {counts.map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 px-1 py-1.5">
                    <p className="text-base font-extrabold text-slate-800">{value ?? "—"}</p>
                    <p className="text-xs font-bold text-slate-500">{label}</p>
                  </div>
                ))}
              </div>
              {(run.error_summary || errorsText) && (
                <div className="mt-2 break-words rounded-xl bg-red-50 p-2.5 text-[13px] leading-6 text-red-900">
                  <span className="font-extrabold">{tr("الأخطاء: ", "Errors: ")}</span>
                  <ul className="mt-1 grid gap-1">
                    {(run.error_summary
                      ? run.error_summary.split(";").map((part) => part.trim()).filter(Boolean)
                      : [errorsText]
                    ).map((part, index) => {
                      const slugMatch = part.match(/^([a-z0-9-]+):\s*(.*)$/);
                      const sourceName = slugMatch
                        ? sourceDisplayName(
                            sources.find((item) => item.slug === slugMatch[1]),
                            language,
                          ) || slugMatch[1]
                        : "";
                      return (
                        <li key={`${part}-${index}`}>
                          {sourceName ? `${sourceName}: ` : ""}
                          {discoveryErrorExplanation(
                            slugMatch ? slugMatch[2] : part,
                            language,
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              <TechnicalDetails label={tr("تفاصيل تقنية", "Technical details")}>
                <p>{tr("رقم التشغيل", "Run ID")}: {run.id}</p>
                {run.trigger_type && (
                  <p>{tr("نوع التشغيل الخام", "Raw trigger type")}: {run.trigger_type}</p>
                )}
                {run.status && (
                  <p>{tr("الحالة الخام", "Raw status")}: {run.status}</p>
                )}
                {run.initiated_by && (
                  <p>
                    {tr("بدأه (رقم الحساب)", "Initiated by (account ID)")}:{" "}
                    {run.initiated_by}
                  </p>
                )}
                {run.error_summary && (
                  <p>{tr("ملخص الأخطاء الخام", "Raw error summary")}: {run.error_summary}</p>
                )}
                {errorsText && (
                  <p>{tr("الأخطاء الخام", "Raw errors")}: {errorsText}</p>
                )}
                {metadataText && (
                  <p>{tr("بيانات التشغيل الخام (JSON)", "Raw run metadata (JSON)")}: {metadataText}</p>
                )}
              </TechnicalDetails>
              </div>
              )}
            </article>
          );
        })}
      </div>
    );
  }

  const pendingCount = candidates.filter(
    (candidate) => candidate.status === "pending" || candidate.status === "needs_review",
  ).length;

  return (
    <Card
      id="discovery-admin"
      className="mt-3 scroll-mt-20 p-2.5 sm:p-4 [&_a]:min-h-11 [&_button]:min-h-11 [&_button]:px-3 [&_button]:py-1 [&_button]:text-[13px] [&_button]:leading-5 [&_input:not([type='checkbox'])]:min-h-11 [&_input:not([type='checkbox'])]:rounded-xl [&_input:not([type='checkbox'])]:px-2.5 [&_input:not([type='checkbox'])]:py-1.5 [&_input:not([type='checkbox'])]:text-sm [&_label]:gap-1 [&_label]:text-[13px] [&_textarea]:rounded-xl [&_textarea]:px-2.5 [&_textarea]:py-1.5 [&_textarea]:text-sm"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold leading-6 sm:text-xl">
            {tr("فرص جديدة للمراجعة", "New opportunities to review")}
          </h2>
          <p className="mt-0.5 text-xs font-bold text-slate-500">
            {pendingCount} {tr("فرصة مستنية قرارك — مش هتتنشر غير لما توافق", "awaiting your decision — nothing publishes without you")}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button
            disabled={Boolean(runBusy) || missingTables || loading}
            onClick={() => void runDiscovery(false)}
          >
            {runBusy === "run" ? tr("جاري البحث...", "Searching...") : tr("دور على فرص جديدة", "Find new opportunities")}
          </Button>
        </div>
      </div>

      {missingTables && (
        <div className="mt-3 rounded-xl bg-amber-50 p-3 leading-6 text-amber-900">
          <p className="font-extrabold">
            {tr("جداول اكتشاف الفرص لسه مش موجودة في قاعدة البيانات.", "The discovery tables are not in the database yet.")}
          </p>
          <p className="mt-1 text-[13px]">
            {tr(
              "شغّل ملف SQL الخاص بالاكتشاف (discovery_sources وdiscovery_runs وopportunity_candidates) في Supabase SQL Editor، وانشر الباك إند اللي فيه نقطة التشغيل، وبعدين اضغط «تحديث». لحد وقتها أزرار التشغيل والإضافة مقفولة ومفيش حاجة هتتنشر.",
              "Run the discovery SQL (discovery_sources, discovery_runs, opportunity_candidates) in the Supabase SQL Editor, deploy the backend with the run endpoint, then press Refresh. Until then, run/add actions stay disabled and nothing can be published from here.",
            )}
          </p>
        </div>
      )}

      <MessageBanner message={message} tone={messageTone} />
      {runBusy && (
        <p role="status" aria-live="polite" className="mt-2 rounded-xl bg-sky-50 p-2.5 text-[13px] font-bold leading-6 text-sky-950">
          {tr(
            `جاري فحص المصادر الرسمية بالتوازي... ${runElapsed} ثانية. الحد التفاعلي 75 ثانية، والمصادر البطيئة هتتجاوز وتظهر كنتيجة جزئية.`,
            `Checking official sources in parallel... ${runElapsed}s. Interactive limit is 75s; slow sources will be skipped as a partial result.`,
          )}
        </p>
      )}
      {runResult && (
        <p role="status" className="mt-2 break-words rounded-xl bg-violet-50 p-2.5 text-[13px] leading-6 text-violet-950">
          {runResult}
        </p>
      )}
      {runCandidates.length > 0 && (
        <section className="mt-2 rounded-xl border border-violet-200 bg-white p-2.5">
          <h3 className="text-[13px] font-extrabold leading-5 text-slate-900 sm:text-sm">
            {tr(
              `مرشحات ظهرت في التشغيل (${runCandidates.length}) — راجع العنوان والرابط قبل أي حفظ أو نشر`,
              `Candidates found in this run (${runCandidates.length}) — review title and link before saving or publishing`,
            )}
          </h3>
          <ul className="mt-2 grid gap-1.5">
            {runCandidates.map((candidate, index) => (
              <li
                key={`${candidate.source_url ?? candidate.title}-${index}`}
                className="rounded-xl bg-slate-50 p-2.5 text-[13px] leading-6"
              >
                <p className="font-bold text-slate-900">{candidate.title}</p>
                <p className="text-slate-600">
                  {[
                    candidate.provider,
                    candidate.action
                      ? bilingualLabel(candidateActionLabels, candidate.action, language)
                      : "",
                    candidate.status
                      ? (candidateStatusLabels[candidate.status as CandidateStatus]?.[language] ??
                        bilingualLabel(runStatusLabels, candidate.status, language))
                      : "",
                    candidate.deadline
                      ? `${tr("الموعد النهائي", "Deadline")}: ${candidate.deadline}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
                <p className="flex flex-wrap gap-x-3 gap-y-1">
                  {candidate.source_url && (
                    <a
                      className="inline-flex min-h-11 items-center break-all font-bold text-violet-700 underline"
                      href={candidate.source_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {tr("رابط المصدر", "Source link")}
                    </a>
                  )}
                  {candidate.application_url &&
                    candidate.application_url !== candidate.source_url && (
                      <a
                        className="inline-flex min-h-11 items-center break-all font-bold text-violet-700 underline"
                        href={candidate.application_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {tr("رابط التقديم", "Application link")}
                      </a>
                    )}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-3 flex min-w-0 gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(
          [
            ["candidates", `${tr("الفرص الجديدة", "New")} (${pendingCount})`],
            ["sources", `${tr("المواقع اللي بندور فيها", "Sites we check")} (${sources.length})`],
            ["runs", `${tr("مرات البحث", "Search history")} (${runs.length})`],
          ] as Array<[View, string]>
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => setView(value)}
            className={chipClass(view === value)}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="mt-3 rounded-xl bg-slate-50 p-3 font-bold text-slate-600">
          {tr("جاري تحميل بيانات الاكتشاف...", "Loading discovery data...")}
        </p>
      ) : view === "sources" ? (
        renderSources()
      ) : view === "runs" ? (
        renderRuns()
      ) : (
        <div className="mt-3 grid min-w-0 gap-2">
          <label className={labelClass}>
            {tr("ابحث", "Search")}
            <input
              className={inputClass}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr("العنوان أو الجهة أو المصدر", "Title, provider, or source")}
            />
          </label>
          <FilterRow
            label={tr("الحالة", "Status")}
            value={statusFilter}
            onChange={(value) => setStatusFilter(value as "all" | CandidateStatus)}
            options={[
              { value: "all", label: tr("كل الحالات", "All statuses") },
              ...candidateStatusOptions.map((option) => ({
                value: option.value,
                label: `${language === "ar" ? option.labelAr : option.labelEn} (${candidates.filter((c) => c.status === option.value).length})`,
              })),
            ]}
          />

          {visibleCandidates.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-3 leading-6 text-slate-600">
              {candidates.length === 0
                ? tr("طابور المراجعة فاضي. فعّل مصدرًا رسميًا وشغّل الاكتشاف، والمرشحات هتظهر هنا لمراجعتك قبل أي نشر.", "The review queue is empty. Enable an official source and run discovery; candidates will appear here for your review before anything is published.")
                : tr("مفيش مرشحات مطابقة للبحث أو الفلاتر دي.", "No candidates match this search or these filters.")}
            </p>
          ) : (
            <>
              {(
                [
                  ["ready", tr("استهداف دقيق + موعد + رابط تقديم متحقق منه + مجانية مؤكدة. الاعتماد الجماعي كمسودات بس، مش نشر.", "Precise targeting + deadline + verified application link + confirmed free. Batch approval creates drafts only, never publishes.")],
                  ["one_missing", tr("غالبًا موعد لم يحدد أو استهداف مستنتج. افتح الرابط وكمل الناقص واحدة واحدة.", "Usually an unset deadline or inferred targeting. Open the link and complete the one gap.")],
                  ["weak", tr("خبر عام أو استهداف ضعيف أو بيانات ناقصة كتير. راجع العناوين قبل أي حذف جماعي.", "General news, weak targeting, or several gaps. Review titles before any batch deletion.")],
                ] as Array<[CandidateReviewPile, string]>
              ).map(([pileKey, description]) => {
                const pileCandidates = candidatePiles[pileKey];
                const confirming =
                  (pileKey === "ready" && batchConfirm === "ready-drafts") ||
                  (pileKey === "weak" && batchConfirm === "weak-delete");
                return (
                  <section key={pileKey} className="grid min-w-0 gap-2 rounded-2xl border border-slate-200 bg-slate-50/60 p-2.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <h3 className="min-w-0 flex-1 text-sm font-extrabold text-slate-900">
                        {candidateReviewPileLabelsAr[pileKey]} ({pileCandidates.length})
                      </h3>
                      {pileKey === "ready" && pileCandidates.length > 0 && (
                        <button type="button" disabled={batchBusy || Boolean(busyId)} onClick={() => setBatchConfirm("ready-drafts")} className={secondaryButtonClass}>
                          {tr("اعتماد الكل كمسودات", "Approve all as drafts")}
                        </button>
                      )}
                      {pileKey === "one_missing" && pileCandidates.length > 0 && (
                        <button type="button" disabled={batchBusy || Boolean(busyId)} onClick={() => { if (openId !== pileCandidates[0].id) openCandidate(pileCandidates[0]); }} className={secondaryButtonClass}>
                          {tr("افتح أول واحدة", "Open first")}
                        </button>
                      )}
                      {pileKey === "weak" && pileCandidates.length > 0 && (
                        <button type="button" disabled={batchBusy || Boolean(busyId)} onClick={() => setBatchConfirm("weak-delete")} className={dangerButtonClass}>
                          {tr("رفض وحذف الكل", "Reject & delete all")}
                        </button>
                      )}
                    </div>
                    <p className="text-[13px] leading-6 text-slate-600">{description}</p>
                    {confirming && (
                      <div className="rounded-xl bg-red-50 p-2.5">
                        <p className="font-bold leading-6 text-red-900">
                          {pileKey === "ready"
                            ? tr(`متأكد؟ هيتعتمدوا ${pileCandidates.length} كمسودات فرص، ومفيش أي نشر للطلاب.`, `Sure? ${pileCandidates.length} will become draft opportunities; nothing will be published.`)
                            : tr(`متأكد؟ هيترفضوا ويتحذفوا نهائيًا ${pileCandidates.length} مرشحة.`, `Sure? ${pileCandidates.length} candidates will be rejected and permanently deleted.`)}
                        </p>
                        <ul className="mt-1.5 grid max-h-44 gap-1 overflow-y-auto text-[13px] leading-6 text-slate-700">
                          {pileCandidates.map((candidate) => (
                            <li key={candidate.id} className="break-words">• {candidate.title || tr("مرشحة بدون عنوان", "Untitled candidate")}</li>
                          ))}
                        </ul>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <button type="button" disabled={batchBusy} onClick={() => void (pileKey === "ready" ? approveReadyPileAsDrafts() : deleteWeakPile())} className="inline-flex min-h-11 items-center justify-center rounded-full bg-red-700 px-4 py-1.5 font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700">
                            {batchBusy ? tr("جاري التنفيذ...", "Working...") : tr("أيوه، نفّذ", "Yes, do it")}
                          </button>
                          <button type="button" disabled={batchBusy} onClick={() => setBatchConfirm(null)} className={secondaryButtonClass}>
                            {tr("إلغاء", "Cancel")}
                          </button>
                        </div>
                      </div>
                    )}
                    {pileCandidates.length === 0 ? (
                      <p className="rounded-xl bg-white p-2.5 text-[13px] leading-6 text-slate-500">{tr("مفيش مرشحات في الكومة دي.", "No candidates in this pile.")}</p>
                    ) : (
                      pileCandidates.map((candidate) => renderCandidate(candidate))
                    )}
                  </section>
                );
              })}
              {candidatePiles.outside.length > 0 && (
                <section className="grid min-w-0 gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900">{tr("خارج أكوام المراجعة", "Outside review piles")} ({candidatePiles.outside.length})</h3>
                  {candidatePiles.outside.map((candidate) => renderCandidate(candidate))}
                </section>
              )}
            </>
          )}
          {candidates.length >= 200 && (
            <p className="text-[13px] font-bold text-slate-500">
              {tr("بيتعرض أحدث 200 مرشحة بس؛ استخدم الفلاتر والبحث للوصول للي محتاجه.", "Showing the latest 200 candidates only; use filters and search to narrow down.")}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
