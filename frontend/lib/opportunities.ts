import type { Stage } from "@/lib/taxonomy";

export type OpportunityStatus =
  | "draft"
  | "pending_review"
  | "published"
  | "closed"
  | "rejected";

export type Opportunity = {
  id: string;
  organization_id: string | null;
  title: string;
  provider: string;
  description: string;
  category: string;
  stage: Stage;
  grades: string[];
  education_systems: string[];
  tracks: string[];
  governorates: string[];
  deadline: string;
  application_url: string;
  source_url: string;
  verified: boolean;
  verification_confidence: number | null;
  last_verified_at: string | null;
  status: OpportunityStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export const opportunityColumns =
  "id,organization_id,title,provider,description,category,stage,grades,education_systems,tracks,governorates,deadline,application_url,source_url,verified,verification_confidence,last_verified_at,status,created_by,created_at,updated_at";

export const opportunityStatusOptions: {
  value: OpportunityStatus;
  label: string;
  hint: string;
}[] = [
  { value: "draft", label: "مسودة", hint: "مش ظاهرة للطلاب" },
  {
    value: "pending_review",
    label: "قيد المراجعة",
    hint: "محفوظة للمراجعة ومش ظاهرة للطلاب",
  },
  { value: "published", label: "منشورة", hint: "ظاهرة للطلاب المطابقين فقط" },
  { value: "closed", label: "مغلقة", hint: "مش ظاهرة للطلاب" },
  { value: "rejected", label: "مرفوضة", hint: "مش ظاهرة للطلاب" },
];

export function opportunityStatusLabel(status: OpportunityStatus) {
  return (
    opportunityStatusOptions.find((option) => option.value === status)?.label ??
    status
  );
}

/** A deadline further out than this needs explicit evidence, not a guess. */
export const FAR_DEADLINE_DAYS = 365;

export function deadlineDaysFromToday(deadline: string, today = new Date()) {
  const target = new Date(`${deadline.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const start = new Date(today);
  start.setHours(12, 0, 0, 0);
  return Math.round((target.getTime() - start.getTime()) / 86_400_000);
}

export type DeadlineRisk = {
  far: boolean;
  unconfirmed: boolean;
  expired: boolean;
  days: number | null;
};

/**
 * Far/unconfirmed deadline check for opportunity management: a deadline
 * more than a year out, or one with no verification evidence (not
 * verified / never verified / no confidence), must be flagged for the
 * admin instead of silently looking trustworthy.
 */
export function deadlineRisk(opportunity: {
  deadline: string;
  verified: boolean;
  verification_confidence: number | null;
  last_verified_at: string | null;
}): DeadlineRisk {
  const days = deadlineDaysFromToday(opportunity.deadline);
  return {
    days,
    far: days !== null && days > FAR_DEADLINE_DAYS,
    expired: days !== null && days < 0,
    unconfirmed:
      !opportunity.verified ||
      !opportunity.last_verified_at ||
      opportunity.verification_confidence === null,
  };
}
