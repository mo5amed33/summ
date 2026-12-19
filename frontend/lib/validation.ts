// Arabic (and English) messages for native form validation.
//
// Browsers render constraint-validation bubbles ("Please fill out this
// field") in the *browser's* language, not the page's, so an Arabic
// student on an English browser got English validation. The language
// provider installs one delegated `invalid` listener that replaces the
// bubble text via setCustomValidity; an `input`/`change` listener clears
// it again so a fixed field is never stuck invalid.

export type ValidationLanguage = "ar" | "en";

export type ValidityLike = {
  valueMissing?: boolean;
  typeMismatch?: boolean;
  patternMismatch?: boolean;
  tooShort?: boolean;
  tooLong?: boolean;
  rangeUnderflow?: boolean;
  rangeOverflow?: boolean;
  stepMismatch?: boolean;
  badInput?: boolean;
};

export type ValidationField = {
  /** input type, or "select" / "textarea". */
  type?: string;
  /** Human label of the field, already localized by the page. */
  label?: string;
  minLength?: number;
  maxLength?: number;
  min?: string;
  max?: string;
  pattern?: string;
  inputMode?: string;
  autoComplete?: string;
};

function cleanLabel(label: string | undefined): string {
  return (label ?? "").replace(/\s*\*\s*$/, "").trim();
}

/** Localized validation message for one field, or "" when it is valid. */
export function validationMessage(
  validity: ValidityLike,
  field: ValidationField = {},
  language: ValidationLanguage = "ar",
): string {
  const ar = language === "ar";
  const label = cleanLabel(field.label);
  const type = (field.type ?? "text").toLowerCase();
  const isCode =
    field.autoComplete === "one-time-code" ||
    (field.pattern ?? "").includes("{6,8}");

  if (validity.valueMissing) {
    if (type === "checkbox") {
      return ar
        ? "لازم توافق على الاختيار ده عشان تكمل."
        : "Please tick this box to continue.";
    }
    if (type === "radio" || type === "select") {
      return ar
        ? label
          ? `اختار ${label}.`
          : "اختار قيمة من القائمة."
        : label
          ? `Choose ${label}.`
          : "Choose a value.";
    }
    if (type === "file") {
      return ar ? "اختار ملف الأول." : "Choose a file first.";
    }
    if (isCode) {
      return ar
        ? "اكتب كود التأكيد اللي وصلك في الإيميل."
        : "Enter the confirmation code from your email.";
    }
    return ar
      ? label
        ? `اكتب ${label}.`
        : "الحقل ده مطلوب، اكتبه الأول."
      : label
        ? `Enter ${label}.`
        : "This field is required.";
  }
  if (validity.badInput || validity.typeMismatch) {
    if (type === "email") {
      return ar
        ? "اكتب بريد إلكتروني صحيح، مثال: name@example.com"
        : "Enter a valid email address, e.g. name@example.com";
    }
    if (type === "url") {
      return ar
        ? "اكتب رابط صحيح يبدأ بـ https://"
        : "Enter a valid link starting with https://";
    }
    if (type === "number" || field.inputMode === "numeric") {
      return ar ? "اكتب رقم صحيح." : "Enter a valid number.";
    }
    if (type === "date" || type === "time" || type === "datetime-local") {
      return ar ? "اختار تاريخ ووقت صحيحين." : "Choose a valid date and time.";
    }
    return ar
      ? label
        ? `راجع ${label} واكتبه بالشكل الصحيح.`
        : "راجع القيمة واكتبها بالشكل الصحيح."
      : label
        ? `Check ${label} and enter it in the correct format.`
        : "Check the value and enter it in the correct format.";
  }
  if (validity.patternMismatch) {
    if (isCode) {
      return ar
        ? "اكتب كود التأكيد من 6 لـ8 أرقام زي ما وصلك."
        : "Enter the 6–8 digit confirmation code exactly as received.";
    }
    return ar
      ? label
        ? `اكتب ${label} بالشكل المطلوب.`
        : "اكتب القيمة بالشكل المطلوب."
      : label
        ? `Enter ${label} in the requested format.`
        : "Enter the value in the requested format.";
  }
  if (validity.tooShort) {
    const min = field.minLength && field.minLength > 0 ? field.minLength : null;
    if (type === "password") {
      return ar
        ? `كلمة المرور لازم تكون ${min ?? 8} أحرف على الأقل.`
        : `Password must be at least ${min ?? 8} characters.`;
    }
    return ar
      ? min
        ? `اكتب ${min} أحرف على الأقل.`
        : "النص قصير، اكتب أكتر شوية."
      : min
        ? `Enter at least ${min} characters.`
        : "This is too short.";
  }
  if (validity.tooLong) {
    const max = field.maxLength && field.maxLength > 0 ? field.maxLength : null;
    return ar
      ? max
        ? `اكتب ${max} حرف كحد أقصى.`
        : "النص طويل، قصّره شوية."
      : max
        ? `Enter at most ${max} characters.`
        : "This is too long.";
  }
  if (validity.rangeUnderflow) {
    return ar
      ? field.min
        ? `القيمة لازم تكون ${field.min} أو أكبر.`
        : "القيمة صغيرة عن الحد المسموح."
      : field.min
        ? `Value must be ${field.min} or more.`
        : "Value is below the allowed minimum.";
  }
  if (validity.rangeOverflow) {
    return ar
      ? field.max
        ? `القيمة لازم تكون ${field.max} أو أقل.`
        : "القيمة كبيرة عن الحد المسموح."
      : field.max
        ? `Value must be ${field.max} or less.`
        : "Value is above the allowed maximum.";
  }
  if (validity.stepMismatch) {
    return ar ? "اكتب قيمة صحيحة من غير كسور." : "Enter a whole value.";
  }
  return "";
}

type ValidatableElement = {
  validity: ValidityLike & { customError?: boolean };
  setCustomValidity: (message: string) => void;
  type?: string;
  minLength?: number;
  maxLength?: number;
  min?: string;
  max?: string;
  pattern?: string;
  inputMode?: string;
  autocomplete?: string;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => { textContent?: string | null } | null;
  labels?: ArrayLike<{ textContent?: string | null }> | null;
  tagName?: string;
};

function fieldOf(element: ValidatableElement): ValidationField {
  const ariaLabel = element.getAttribute?.("aria-label")?.trim();
  const labelText =
    ariaLabel ??
    element.labels?.[0]?.textContent ??
    element.closest?.("label")?.textContent ??
    "";
  // A wrapping <label> can also contain hint text or (for <select>) every
  // option; only trust it when it is short enough to be a field name.
  const firstLine = labelText.split("\n")[0]?.trim() ?? "";
  const label =
    ariaLabel || (firstLine.length <= 40 ? firstLine : undefined);
  return {
    type:
      element.tagName === "SELECT"
        ? "select"
        : element.tagName === "TEXTAREA"
          ? "textarea"
          : element.type,
    label: label || undefined,
    minLength: element.minLength,
    maxLength: element.maxLength,
    min: element.min || undefined,
    max: element.max || undefined,
    pattern: element.pattern || undefined,
    inputMode: element.inputMode || undefined,
    autoComplete: element.autocomplete || undefined,
  };
}

/**
 * Set (or clear) the localized custom-validity message on one element.
 * Returns the message applied. Safe to call on any event target.
 */
export function applyValidationMessage(
  target: unknown,
  language: ValidationLanguage = "ar",
): string {
  const element = target as ValidatableElement | null;
  if (!element || typeof element.setCustomValidity !== "function" || !element.validity) {
    return "";
  }
  const message = validationMessage(element.validity, fieldOf(element), language);
  element.setCustomValidity(message);
  return message;
}

/** Clear a previously applied custom message once the student edits. */
export function clearValidationMessage(target: unknown): void {
  const element = target as ValidatableElement | null;
  if (
    element &&
    typeof element.setCustomValidity === "function" &&
    element.validity?.customError
  ) {
    element.setCustomValidity("");
  }
}
