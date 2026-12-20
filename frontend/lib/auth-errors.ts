// Bilingual messages for Supabase Auth errors (pure, unit-testable).
// Raw provider messages are English; students must never see them.
// Arabic is the default so existing callers keep their behaviour.

export type AuthErrorLanguage = "ar" | "en";

export function friendlyAuthError(
  message: string,
  code?: string,
  language: AuthErrorLanguage = "ar",
) {
  const pick = (arabic: string, english: string) =>
    language === "en" ? english : arabic;
  const normalized = (message ?? "").toLowerCase();
  const cooldown = normalized.match(/after (\d+) seconds?/);
  if (
    code === "over_email_send_rate_limit" ||
    normalized.includes("for security purposes") ||
    normalized.includes("only request this after")
  ) {
    return cooldown
      ? pick(
          `لأسباب أمنية، استنى ${cooldown[1]} ثانية قبل ما تطلب رسالة تأكيد تانية. راجع البريد الوارد والرسائل غير المرغوبة (Spam) والعروض الترويجية الأول.`,
          `For security, wait ${cooldown[1]} seconds before requesting another confirmation email. Check your inbox, Spam, and Promotions first.`,
        )
      : pick(
          "لأسباب أمنية، استنى دقيقة قبل ما تطلب رسالة تأكيد تانية. راجع البريد الوارد والرسائل غير المرغوبة (Spam) والعروض الترويجية الأول.",
          "For security, wait a minute before requesting another confirmation email. Check your inbox, Spam, and Promotions first.",
        );
  }
  if (
    normalized.includes("token has expired") ||
    normalized.includes("otp expired") ||
    code === "otp_expired"
  ) {
    return pick(
      "كود التأكيد انتهت صلاحيته. اطلب كود جديد واستخدم أحدث رسالة وصلتك.",
      "The confirmation code has expired. Request a new code and use the latest email.",
    );
  }
  if (
    normalized.includes("invalid token") ||
    normalized.includes("token is invalid") ||
    normalized.includes("invalid otp") ||
    code === "otp_invalid"
  ) {
    return pick(
      "كود التأكيد غير صحيح. راجع الـ8 أرقام من أحدث رسالة وحاول تاني، أو اضغط رابط التأكيد في الرسالة.",
      "That confirmation code is not correct. Check the 8 digits in the latest email and try again, or use the confirmation link in the email.",
    );
  }
  if (normalized.includes("invalid login credentials")) {
    return pick(
      "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
      "The email or password is incorrect.",
    );
  }
  if (normalized.includes("email not confirmed")) {
    return pick(
      "لازم تأكد بريدك الإلكتروني الأول من الرسالة اللي وصلتك.",
      "Confirm your email first using the message we sent you.",
    );
  }
  if (
    normalized.includes("user already registered") ||
    normalized.includes("already been registered") ||
    code === "user_already_exists"
  ) {
    return pick(
      "في حساب مسجل بالبريد ده. جرّب تسجيل الدخول.",
      "An account already exists for this email. Try logging in.",
    );
  }
  if (
    normalized.includes("unable to validate email") ||
    normalized.includes("invalid email") ||
    normalized.includes("email address is invalid") ||
    code === "validation_failed"
  ) {
    return pick(
      "اكتب بريد إلكتروني صحيح، مثال: name@example.com",
      "Enter a valid email address, for example name@example.com",
    );
  }
  if (
    normalized.includes("same as the old password") ||
    normalized.includes("should be different from the old password") ||
    code === "same_password"
  ) {
    return pick(
      "كلمة المرور الجديدة لازم تكون مختلفة عن القديمة.",
      "The new password must be different from the old one.",
    );
  }
  if (
    normalized.includes("weak password") ||
    normalized.includes("password is too weak") ||
    normalized.includes("password should be at least") ||
    normalized.includes("signup requires a valid password") ||
    code === "weak_password"
  ) {
    return pick(
      "كلمة المرور ضعيفة. اختر كلمة مرور 8 أحرف على الأقل فيها حروف وأرقام.",
      "That password is too weak. Choose at least 8 characters with letters and numbers.",
    );
  }
  if (normalized.includes("password")) {
    return pick(
      "كلمة المرور مش مطابقة لشروط الأمان. اختر كلمة مرور أقوى.",
      "That password does not meet the security requirements. Choose a stronger one.",
    );
  }
  if (normalized.includes("user not found") || code === "user_not_found") {
    return pick(
      "مش لاقيين حساب بالبيانات دي. راجع البريد الإلكتروني أو اعمل حساب جديد.",
      "We could not find an account with those details. Check the email or create a new account.",
    );
  }
  if (normalized.includes("rate limit") || code === "over_request_rate_limit") {
    return pick(
      "حصلت محاولات كتير في وقت قصير. استنى دقيقة على الأقل وحاول مرة واحدة بس، وراجع Spam والعروض الترويجية.",
      "Too many attempts in a short time. Wait at least a minute, try once, and check Spam and Promotions.",
    );
  }
  if (
    normalized.includes("timeout") ||
    normalized.includes("failed to fetch") ||
    normalized.includes("network") ||
    normalized.includes("load failed")
  ) {
    return pick(
      "الاتصال بطيء أو انقطع. اتأكد من النت وحاول مرة واحدة تاني.",
      "The connection is slow or dropped. Check your internet and try once more.",
    );
  }
  if (normalized.includes("error sending") || normalized.includes("smtp")) {
    return pick(
      "تعذر إرسال رسالة التأكيد دلوقتي. جرّب إعادة الإرسال بعد دقيقة، ولو استمرت المشكلة كلّم إدارة SUMM.",
      "We could not send the confirmation email right now. Try resending after a minute; if it persists, contact SUMM admin.",
    );
  }
  return pick(
    "حصلت مشكلة غير متوقعة. حدّث الصفحة وحاول تاني، ولو استمرت المشكلة كلّم إدارة SUMM.",
    "Something unexpected happened. Refresh the page and try again; if it persists, contact SUMM admin.",
  );
}


/** Canonical email used for every Auth call (case/space-insensitive). */
export function normalizeAuthEmail(email: string): string {
  return (email ?? "").trim().toLowerCase();
}

const COMMON_EMAIL_DOMAIN_TYPOS: Record<string, string> = {
  "gamil.com": "gmail.com",
  "gmal.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gmail.co": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "yahooo.com": "yahoo.com",
  "outlok.com": "outlook.com",
};

/** Suggested correction for a very common email-domain typo, if any. */
export function emailDomainSuggestion(email: string): string | null {
  const normalized = normalizeAuthEmail(email);
  const at = normalized.lastIndexOf("@");
  if (at <= 0) return null;
  const corrected = COMMON_EMAIL_DOMAIN_TYPOS[normalized.slice(at + 1)];
  return corrected ? `${normalized.slice(0, at + 1)}${corrected}` : null;
}
