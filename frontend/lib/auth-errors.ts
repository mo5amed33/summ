// Arabic messages for Supabase Auth errors (pure, unit-testable).
// Raw provider messages are English; students must never see them.

export function friendlyAuthError(message: string, code?: string) {
  const normalized = (message ?? "").toLowerCase();
  const cooldown = normalized.match(/after (\d+) seconds?/);
  if (
    code === "over_email_send_rate_limit" ||
    normalized.includes("for security purposes") ||
    normalized.includes("only request this after")
  ) {
    return cooldown
      ? `لأسباب أمنية، استنى ${cooldown[1]} ثانية قبل ما تطلب رسالة تأكيد تانية. راجع البريد الوارد والرسائل غير المرغوبة (Spam) والعروض الترويجية الأول.`
      : "لأسباب أمنية، استنى دقيقة قبل ما تطلب رسالة تأكيد تانية. راجع البريد الوارد والرسائل غير المرغوبة (Spam) والعروض الترويجية الأول.";
  }
  if (
    normalized.includes("token has expired") ||
    normalized.includes("otp expired") ||
    code === "otp_expired"
  ) {
    return "كود التأكيد انتهت صلاحيته. اطلب كود جديد واستخدم أحدث رسالة وصلتك.";
  }
  if (
    normalized.includes("invalid token") ||
    normalized.includes("token is invalid") ||
    normalized.includes("invalid otp") ||
    code === "otp_invalid"
  ) {
    return "كود التأكيد غير صحيح. راجع الـ8 أرقام من أحدث رسالة وحاول تاني، أو اضغط رابط التأكيد في الرسالة.";
  }
  if (normalized.includes("invalid login credentials")) {
    return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
  }
  if (normalized.includes("email not confirmed")) {
    return "لازم تأكد بريدك الإلكتروني الأول من الرسالة اللي وصلتك.";
  }
  if (
    normalized.includes("user already registered") ||
    normalized.includes("already been registered") ||
    code === "user_already_exists"
  ) {
    return "في حساب مسجل بالبريد ده. جرّب تسجيل الدخول.";
  }
  if (
    normalized.includes("unable to validate email") ||
    normalized.includes("invalid email") ||
    normalized.includes("email address is invalid") ||
    code === "validation_failed"
  ) {
    return "اكتب بريد إلكتروني صحيح، مثال: name@example.com";
  }
  if (
    normalized.includes("same as the old password") ||
    normalized.includes("should be different from the old password") ||
    code === "same_password"
  ) {
    return "كلمة المرور الجديدة لازم تكون مختلفة عن القديمة.";
  }
  if (
    normalized.includes("weak password") ||
    normalized.includes("password is too weak") ||
    normalized.includes("password should be at least") ||
    normalized.includes("signup requires a valid password") ||
    code === "weak_password"
  ) {
    return "كلمة المرور ضعيفة. اختر كلمة مرور 8 أحرف على الأقل فيها حروف وأرقام.";
  }
  if (normalized.includes("password")) {
    return "كلمة المرور مش مطابقة لشروط الأمان. اختر كلمة مرور أقوى.";
  }
  if (normalized.includes("user not found") || code === "user_not_found") {
    return "مش لاقيين حساب بالبيانات دي. راجع البريد الإلكتروني أو اعمل حساب جديد.";
  }
  if (normalized.includes("rate limit") || code === "over_request_rate_limit") {
    return "حصلت محاولات كتير في وقت قصير. استنى دقيقة على الأقل وحاول مرة واحدة بس، وراجع Spam والعروض الترويجية.";
  }
  if (
    normalized.includes("timeout") ||
    normalized.includes("failed to fetch") ||
    normalized.includes("network") ||
    normalized.includes("load failed")
  ) {
    return "الاتصال بطيء أو انقطع. اتأكد من النت وحاول مرة واحدة تاني.";
  }
  if (normalized.includes("error sending") || normalized.includes("smtp")) {
    return "تعذر إرسال رسالة التأكيد دلوقتي. جرّب إعادة الإرسال بعد دقيقة، ولو استمرت المشكلة كلّم إدارة SUMM.";
  }
  return "حصلت مشكلة غير متوقعة. حدّث الصفحة وحاول تاني، ولو استمرت المشكلة كلّم إدارة SUMM.";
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
