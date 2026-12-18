import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Inter } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import { AssistantFab } from "@/components/assistant-fab";
import { AuthNav } from "@/components/auth-nav";
import { LanguageProvider } from "@/lib/i18n";
import { SiteFooter } from "@/components/site-footer";
import { SummLogo } from "@/components/summ-logo";
import "./globals.css";

// Arabic UI font. Latin glyphs/digits intentionally come from Inter first
// (see the font stack in globals.css), so this only needs to cover Arabic.
const ibmPlexSansArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-latin",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SUMM | فرصتك الجاية مش هتضيع منك",
  description: "منح وتدريبات ومسابقات مجانية مناسبة لصفك وقسمك، مع تنبيه قبل ما تقفل.",
  applicationName: "SUMM",
  icons: {
    icon: [{ url: "/summ-icon.svg", type: "image/svg+xml" }],
    shortcut: "/summ-icon.svg",
    apple: "/summ-icon.svg",
  },
  openGraph: {
    title: "SUMM | فرصتك الجاية مش هتضيع منك",
    description: "منح وتدريبات ومسابقات مجانية مناسبة لصفك وقسمك، مع تنبيه قبل ما تقفل.",
    siteName: "SUMM",
    locale: "ar_EG",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "SUMM | فرصتك الجاية مش هتضيع منك",
    description: "منح وتدريبات ومسابقات مجانية مناسبة لصفك وقسمك، مع تنبيه قبل ما تقفل.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#5B3DF5" },
    { media: "(prefers-color-scheme: dark)", color: "#0B1730" },
  ],
};

// Runs before first paint so a saved/system dark theme never flashes light.
// Keep the storage key in sync with components/theme-toggle.tsx.
const themeInitScript = `(function(){try{var t=window.localStorage.getItem("summ-theme");var dark=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(dark){document.documentElement.classList.add("dark");}document.documentElement.style.colorScheme=dark?"dark":"light";}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${ibmPlexSansArabic.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <LanguageProvider>
        <header className="summ-site-header sticky top-0 z-30 border-b backdrop-blur [padding-top:env(safe-area-inset-top)]">
          <div className="mx-auto flex min-h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 py-1 sm:px-5">
            <Link
              href="/"
              aria-label="SUMM"
              className="inline-flex min-h-11 shrink-0 items-center text-violet-800"
            >
              <SummLogo />
            </Link>
            <AuthNav />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-5 lg:pb-12">
          {children}
        </main>
        <SiteFooter />
        <AssistantFab />
        </LanguageProvider>
      </body>
    </html>
  );
}
