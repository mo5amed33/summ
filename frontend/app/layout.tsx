import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AuthNav } from "@/components/auth-nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "SUMM | فرصتك الجاية مش هتضيع منك",
  description: "منح وتدريبات ومسابقات مجانية مناسبة لصفك وقسمك، مع تنبيه قبل ما تقفل.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
          <Link href="/" className="text-2xl font-black text-violet-800">
            SUMM
          </Link>
          <AuthNav />
        </header>
        <main className="mx-auto max-w-6xl px-5 pb-16">{children}</main>
      </body>
    </html>
  );
}
