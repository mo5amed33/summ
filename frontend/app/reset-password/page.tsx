"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useLanguage } from "@/lib/i18n";
import { friendlyAuthError, normalizeAuthEmail } from "@/lib/profile";
import {
  parseRecoveryEvidence,
  sessionAllowsPasswordReset,
} from "@/lib/reset-password";
import { supabase } from "@/lib/supabase";

/**
 * Setting a new password requires proof, not just any open session
 * (audit 2026-12-20): either a recovery flow (token_hash/code/hash
 * type=recovery, PASSWORD_RECOVERY event, or a recovery-amr session),
 * a fresh password login, or re-authenticating here with the current
 * password. An old signed-in session on an open device lands on the
 * re-auth form instead of the new-password form.
 */
type PageState = "checking" | "ready" | "reauth" | "invalid" | "done";

export default function ResetPasswordPage() {
  const { language, tr } = useLanguage();
  const [state, setState] = useState<PageState>("checking");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const recoveryProvenRef = useRef(false);
  // The mount effect runs before the language provider settles, so it
  // reads the latest tr through a ref instead of the first render's.
  const trRef = useRef(tr);
  trRef.current = tr;

  useEffect(() => {
    let active = true;

    async function prepareRecoverySession() {
      if (!supabase) {
        if (active) {
          setState("invalid");
          setMessage(
            trRef.current(
              "خدمة الحسابات غير مضبوطة بعد. حاول تاني بعد شوية.",
              "Accounts service is not configured yet. Try again later.",
            ),
          );
        }
        return;
      }

      const evidence = parseRecoveryEvidence(
        window.location.search,
        window.location.hash,
      );
      if (evidence.authError) {
        if (active) {
          setState("invalid");
          setMessage(trRef.current("رابط الاستعادة مش صالح أو انتهت صلاحيته. اطلب رابط جديد من صفحة نسيت كلمة المرور.", "The recovery link is invalid or expired. Request a new one from the forgot-password page."));
        }
        return;
      }

      let proven = evidence.hashRecovery;
      if (evidence.tokenHash) {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: evidence.tokenHash,
          type: "recovery",
        });
        if (error) {
          if (active) {
            setState("invalid");
            setMessage(trRef.current("رابط الاستعادة مش صالح أو انتهت صلاحيته. اطلب رابط جديد من صفحة نسيت كلمة المرور.", "The recovery link is invalid or expired. Request a new one from the forgot-password page."));
          }
          return;
        }
        proven = true;
      }

      if (evidence.code) {
        const { error } = await supabase.auth.exchangeCodeForSession(
          evidence.code,
        );
        if (error) {
          if (active) {
            setState("invalid");
            setMessage(trRef.current("رابط الاستعادة مش صالح أو انتهت صلاحيته. اطلب رابط جديد من صفحة نسيت كلمة المرور.", "The recovery link is invalid or expired. Request a new one from the forgot-password page."));
          }
          return;
        }
        // The code only reaches this page via the recovery redirect.
        proven = true;
      }

      // Tokens must not linger in the URL/history after use.
      if (evidence.tokenHash || evidence.code || evidence.hashRecovery) {
        window.history.replaceState(null, "", window.location.pathname);
      }

      // With the implicit flow, supabase-js consumes the recovery tokens
      // in the URL hash and establishes the session. getSession waits
      // for that initialization; the PASSWORD_RECOVERY listener below
      // covers the event arriving after this first check.
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!active) return;
      if (!session) {
        setState("invalid");
        setMessage(trRef.current("رابط الاستعادة مش صالح أو انتهت صلاحيته. اطلب رابط جديد من صفحة نسيت كلمة المرور.", "The recovery link is invalid or expired. Request a new one from the forgot-password page."));
        return;
      }
      setAccountEmail(session.user.email ?? "");
      if (
        proven ||
        recoveryProvenRef.current ||
        sessionAllowsPasswordReset(
          session.access_token,
          Math.floor(Date.now() / 1000),
        )
      ) {
        recoveryProvenRef.current = true;
        setState("ready");
      } else if (session.user.email) {
        // Signed in, but no recovery proof: ask for the current
        // password before allowing a change.
        setState("reauth");
        setMessage(
          trRef.current(
            "إنت مسجل دخولك، فعشان تغيّر كلمة المرور اكتب كلمة المرور الحالية الأول. أو اطلب رابط استعادة من صفحة نسيت كلمة المرور.",
            "You are signed in, so enter your current password first to change it. Or request a recovery link from the forgot-password page.",
          ),
        );
      } else {
        setState("invalid");
        setMessage(trRef.current("رابط الاستعادة مش صالح أو انتهت صلاحيته. اطلب رابط جديد من صفحة نسيت كلمة المرور.", "The recovery link is invalid or expired. Request a new one from the forgot-password page."));
      }
    }

    prepareRecoverySession().catch(() => {
      if (active) {
        setState("invalid");
        setMessage(
          trRef.current(
            "تعذر التأكد من رابط الاستعادة. اتأكد من النت وحدّث الصفحة، أو اطلب رابط جديد.",
            "We could not verify the recovery link. Check your connection and refresh, or request a new link.",
          ),
        );
      }
    });

    const subscription = supabase?.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" && session) {
        recoveryProvenRef.current = true;
        setAccountEmail(session.user.email ?? "");
        setMessage("");
        setState("ready");
      }
    }).data.subscription;

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
    // Runs once on mount; language reads go through trRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function reauthenticate(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    if (!supabase || loading || !accountEmail) return;
    setLoading(true);
    let error;
    try {
      ({ error } = await supabase.auth.signInWithPassword({
        email: normalizeAuthEmail(accountEmail),
        password: currentPassword,
      }));
    } catch (caught) {
      setLoading(false);
      setMessage(
        friendlyAuthError(
          caught instanceof Error ? caught.message : "network",
          undefined,
          language,
        ),
      );
      return;
    }
    setLoading(false);
    if (error) {
      setMessage(friendlyAuthError(error.message, error.code, language));
      return;
    }
    setCurrentPassword("");
    recoveryProvenRef.current = true;
    setState("ready");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    if (!supabase || loading || state !== "ready") return;
    if (password.length < 8) {
      setMessage(
        tr(
          "كلمة المرور لازم تكون 8 حروف أو أكتر.",
          "Password must be at least 8 characters.",
        ),
      );
      return;
    }
    if (password !== confirmation) {
      setMessage(
        tr(
          "كلمة المرور وتأكيدها مش متطابقين.",
          "The password and its confirmation do not match.",
        ),
      );
      return;
    }

    setLoading(true);
    let error;
    try {
      ({ error } = await supabase.auth.updateUser({ password }));
    } catch (caught) {
      setLoading(false);
      setMessage(
        friendlyAuthError(
          caught instanceof Error ? caught.message : "network",
          undefined,
          language,
        ),
      );
      return;
    }
    if (error) {
      setLoading(false);
      setMessage(friendlyAuthError(error.message, error.code, language));
      return;
    }

    // End the recovery session so the new password is proven through the
    // normal login flow. A sign-out failure must not hide the success.
    await supabase.auth.signOut().catch(() => undefined);
    setLoading(false);
    setPassword("");
    setConfirmation("");
    setState("done");
    setMessage(
      tr(
        "تم تعيين كلمة المرور الجديدة بنجاح. سجّل الدخول بيها دلوقتي.",
        "Your new password is set. Log in with it now.",
      ),
    );
  }

  return (
    <section className="mx-auto max-w-md py-10">
      <Link href="/" className="inline-flex min-h-11 items-center font-bold text-violet-800">
        {tr("رجوع للرئيسية", "Back to home")}
      </Link>
      <Card className="mt-5">
        <h1 className="summ-page-title">
          {tr("تعيين كلمة مرور جديدة", "Set a new password")}
        </h1>

        {state === "checking" && (
          <p className="mt-4 leading-7 text-slate-600">
            {tr(
              "جاري التأكد من رابط الاستعادة...",
              "Verifying the recovery link...",
            )}
          </p>
        )}

        {state === "reauth" && (
          <form onSubmit={reauthenticate}>
            <label className="mt-6 block font-bold">
              {tr("كلمة المرور الحالية", "Current password")}
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                type="password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                dir="ltr"
                required
              />
            </label>
            <Button className="mt-6 w-full" type="submit" disabled={loading}>
              {loading
                ? tr("جاري التأكد...", "Verifying...")
                : tr("تأكيد وكمل", "Verify and continue")}
            </Button>
          </form>
        )}

        {state === "ready" && (
          <form onSubmit={submit}>
            <label className="mt-6 block font-bold">
              {tr("كلمة المرور الجديدة", "New password")}
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                dir="ltr"
                minLength={8}
                required
              />
            </label>
            <label className="mt-4 block font-bold">
              {tr("تأكيد كلمة المرور الجديدة", "Confirm new password")}
              <input
                className="mt-2 w-full rounded-xl border border-slate-300 p-3"
                type="password"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="new-password"
                dir="ltr"
                minLength={8}
                required
              />
            </label>
            <Button className="mt-6 w-full" type="submit" disabled={loading}>
              {loading
                ? tr("جاري الحفظ...", "Saving...")
                : tr("حفظ كلمة المرور الجديدة", "Save new password")}
            </Button>
          </form>
        )}

        {message && (
          <p
            className={`mt-4 rounded-xl p-3 leading-7 ${
              state === "done"
                ? "bg-emerald-50 text-emerald-900"
                : "bg-amber-50 text-amber-900"
            }`}
          >
            {message}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-4 font-bold">
          <Link href="/login" className="inline-flex min-h-11 items-center text-violet-800">
            {tr("تسجيل الدخول", "Log in")}
          </Link>
          {(state === "invalid" || state === "reauth") && (
            <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-violet-800">
              {tr("طلب رابط استعادة جديد", "Request a new recovery link")}
            </Link>
          )}
        </div>
      </Card>
      <Link href="/" className="mt-2 inline-flex min-h-11 items-center font-bold text-violet-800">
        {tr("رجوع للرئيسية", "Back to home")}
      </Link>
    </section>
  );
}
