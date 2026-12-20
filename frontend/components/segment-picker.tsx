"use client";

import { useLanguage } from "@/lib/i18n";
import {
  localizedOptions,
  stageAgeHints,
  stageAgeHintsEn,
  gradeOptions,
  stageOptions,
  trackOptions,
  trackRequired,
  type Option,
  type Segment,
  type Stage,
} from "@/lib/taxonomy";

function ChoiceCards({
  title,
  options,
  value,
  onChange,
  compact = false,
  hints,
}: {
  title: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
  hints?: Record<string, string>;
}) {
  return (
    <fieldset className={compact ? "mt-5" : "mt-8"} aria-required="true">
      <legend className={compact ? "text-base font-black" : "text-xl font-black"}>
        {title}{" "}
        <span aria-hidden="true" className="text-violet-700">
          *
        </span>
        <span className="sr-only">(required)</span>
      </legend>
      <div className={compact ? "mt-2 grid grid-cols-3 gap-2" : "mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
              className={`${compact ? "min-h-11 rounded-xl px-2 py-2 text-center text-sm" : "rounded-2xl p-4 text-start"} border font-bold transition ${
                selected
                  ? "border-violet-700 bg-violet-700 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-800 hover:border-violet-400 hover:bg-violet-50"
              }`}
            >
              {option.label}
              {hints?.[option.value] && (
                <span className={`block text-[11px] font-light ${selected ? "text-violet-100" : "text-slate-500"}`}>
                  {hints[option.value]}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SegmentPicker({
  value,
  onChange,
  stageTitle,
  stageTitleEn,
  compact = false,
}: {
  value: Segment;
  onChange: (segment: Segment) => void;
  stageTitle?: string;
  stageTitleEn?: string;
  compact?: boolean;
}) {
  const { language, tr } = useLanguage();
  const tracks = localizedOptions(trackOptions(value), language);

  return (
    <div>
      <ChoiceCards
        compact={compact}
        hints={
          compact
            ? language === "en"
              ? stageAgeHintsEn
              : stageAgeHints
            : undefined
        }
        title={
          language === "en"
            ? (stageTitleEn ?? "What stage are you in?")
            : (stageTitle ?? "إنت في مرحلة إيه؟")
        }
        options={localizedOptions(stageOptions, language)}
        value={value.stage}
        onChange={(stage) =>
          onChange({ stage: stage as Stage, grade: "", educationSystem: "", track: "" })
        }
      />

      {value.stage && (
        <ChoiceCards
          compact={compact}
          title={
            value.stage === "university"
              ? tr("إنت في سنة كام؟", "What year are you in?")
              : tr("إنت في صف كام؟", "What grade are you in?")
          }
          options={localizedOptions(gradeOptions[value.stage], language)}
          value={value.grade}
          onChange={(grade) => onChange({ ...value, grade })}
        />
      )}


      {value.stage && value.grade && trackRequired(value.stage) && (
          <ChoiceCards
            compact={compact}
            title={
              value.stage === "university"
                ? tr("كليتك أو مجالك إيه؟", "What is your faculty or field?")
                : tr("المسار أو الشعبة إيه؟", "What is your track or division?")
            }
            options={tracks}
            value={value.track}
            onChange={(track) => onChange({ ...value, track })}
          />
        )}
    </div>
  );
}
