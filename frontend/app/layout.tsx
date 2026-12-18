import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AuthNav } from "@/components/auth-nav";
import { LanguageProvider } from "@/lib/i18n";
import { SiteFooter } from "@/components/site-footer";
import "./globals.css";

export const metadata: Metadata = {
  title: "SUMM | فرصتك الجاية مش هتضيع منك",
  description: "منح وتدريبات ومسابقات مجانية مناسبة لصفك وقسمك، مع تنبيه قبل ما تقفل.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <LanguageProvider>
        <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-[#f7f8fc]/95 backdrop-blur [padding-top:env(safe-area-inset-top)]">
          <div className="mx-auto flex min-h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 py-1 sm:px-5">
            <Link
              href="/"
              className="inline-flex min-h-11 shrink-0 items-center text-xl font-extrabold text-violet-800"
            >
              SUMM
            </Link>
            <AuthNav />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-5 lg:pb-12">
          {children}
        </main>
        <SiteFooter />
        </LanguageProvider>
      </body>
    </html>
  );
}
