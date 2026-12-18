"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import {
  defaultFooterSettings,
  isSafeExternalUrl,
  isSafeFooterHref,
  localizedFooterText,
  normalizeFooterSettings,
  type FooterLink,
  type FooterSettings,
} from "@/lib/site-settings";
import { supabase } from "@/lib/supabase";
import { SummLogo, SummPathStrip } from "@/components/summ-logo";

const socialGlyphs: Record<string, string> = {
  facebook: "f",
  instagram: "IG",
  x: "X",
  twitter: "X",
  youtube: "▶",
  linkedin: "in",
  tiktok: "♪",
  whatsapp: "☎",
  telegram: "➤",
  github: "GH",
  website: "↗",
};

function FooterAnchor({
  link,
  className,
}: {
  link: FooterLink;
  className: string;
}) {
  const { language } = useLanguage();
  const label = localizedFooterText(language, link.labelAr, link.labelEn);
  if (!label || !isSafeFooterHref(link.href)) return null;

  if (link.href.startsWith("/") && !link.href.startsWith("//")) {
    return (
      <Link href={link.href} className={className}>
        {label}
      </Link>
    );
  }

  const external = /^https?:\/\//i.test(link.href);
  return (
    <a
      href={link.href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className={className}
    >
      {label}
    </a>
  );
}

export function SiteFooter() {
  const pathname = usePathname();
  const { language, tr } = useLanguage();
  const [settings, setSettings] = useState<FooterSettings>(defaultFooterSettings);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [hasStage, setHasStage] = useState(false);
  const year = new Date().getFullYear();

  useEffect(() => {
    let active = true;
    async function loadSettings() {
      if (!supabase) return;
      const { data, error } = await supabase
        .from("site_settings")
        .select("value")
        .eq("key", "footer")
        .maybeSingle();
      // Before the migration is applied (or if the row is absent), the
      // bundled defaults keep the public footer complete and safe.
      if (!active || error || !data) return;
      setSettings(normalizeFooterSettings(data.value));
    }
    void loadSettings();
    if (!supabase) {
      setSignedIn(false);
      return () => {
        active = false;
      };
    }
    async function loadStage(userId: string | undefined) {
      if (!supabase || !userId) {
        if (active) setHasStage(false);
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("stage")
        .eq("id", userId)
        .maybeSingle();
      if (active) setHasStage(Boolean(data?.stage));
    }
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSignedIn(Boolean(data.session));
      void loadStage(data.session?.user.id);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setSignedIn(Boolean(session));
      void loadStage(session?.user.id);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Footer is for guests and the homepage; once a student is signed in
  // and inside their own pages, hide it so their workspace stays clean.
  // While auth is still resolving off the homepage, render nothing to
  // avoid a footer flash for signed-in students.
  if (pathname !== "/" && signedIn !== false) return null;

  const brandName =
    localizedFooterText(language, settings.brandNameAr, settings.brandNameEn) ||
    "SUMM";
  const description = localizedFooterText(
    language,
    settings.descriptionAr,
    settings.descriptionEn,
  );
  const copyright = (
    localizedFooterText(language, settings.copyrightAr, settings.copyrightEn) ||
    `© {year} ${brandName}.`
  ).replaceAll("{year}", String(year));
  const addresses = settings.addresses
    .map((address) => localizedFooterText(language, address.ar, address.en))
    .filter(Boolean);
  const hasContact = Boolean(settings.email || settings.phone || settings.whatsapp || addresses.length);
  const socialLinks = settings.socialLinks.filter(
    (link) =>
      isSafeExternalUrl(link.url) &&
      localizedFooterText(language, link.labelAr, link.labelEn),
  );
  const columns = settings.columns
    .map((column) => ({
      ...column,
      links: column.links.filter(
        (link) =>
          // University apps entry is university-stage only, even in footer.
          (link.href !== "/university-apps" || hasStage) &&
          (link.href !== "/stories" || signedIn) &&
          !(signedIn && ["/login", "/signup"].includes(link.href)) &&
          localizedFooterText(language, link.labelAr, link.labelEn) &&
          isSafeFooterHref(link.href),
      ),
    }))
    .filter(
      (column) =>
        localizedFooterText(language, column.titleAr, column.titleEn) &&
        column.links.length > 0,
    );

  return (
    <footer className="mt-10 overflow-hidden bg-[#0B1730] text-slate-200 [background-image:radial-gradient(circle_at_85%_0%,rgba(91,61,245,0.38),transparent_34%),radial-gradient(circle_at_0%_100%,rgba(0,169,157,0.20),transparent_30%)]">
      <div className="mx-auto w-full max-w-6xl px-4 pb-[calc(7.75rem+env(safe-area-inset-bottom))] pt-5 sm:px-5 sm:pt-7 lg:pb-8">
        <div className="flex min-w-0 flex-col gap-5 sm:gap-7 lg:flex-row lg:items-start lg:justify-between lg:gap-10">
          <div className="min-w-0 lg:max-w-sm lg:shrink-0">
            <Link
              href="/"
              aria-label={brandName}
              className="inline-flex min-h-11 items-center text-white"
            >
              <SummLogo
                wordmark={brandName}
                wordmarkClassName="text-base font-extrabold tracking-tight sm:text-xl"
              />
            </Link>
            {description && (
              <p className="mt-1.5 max-w-sm break-words text-[13px] leading-5 text-slate-300 sm:mt-2 sm:text-[15px] sm:leading-7">
                {description}
              </p>
            )}
            <SummPathStrip className="mt-3 h-5 w-36 max-w-full sm:mt-4 sm:h-7 sm:w-44" />
            <div className="mt-3 sm:mt-4">
            </div>

            {socialLinks.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5 sm:mt-4 sm:gap-2">
                {socialLinks.map((link, index) => {
                  const label = localizedFooterText(
                    language,
                    link.labelAr,
                    link.labelEn,
                  );
                  return (
                    <a
                      key={`${link.platform}-${link.url}-${index}`}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={label}
                      title={label}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-xs sm:h-10 sm:w-10 sm:rounded-xl sm:text-[13px] font-extrabold text-slate-200 transition hover:border-violet-300 hover:bg-white/10 hover:text-white"
                    >
                      <span aria-hidden="true">
                        {socialGlyphs[link.platform.toLowerCase()] ?? "↗"}
                      </span>
                    </a>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-5 sm:gap-x-5 sm:gap-y-7 lg:flex-1 lg:grid-cols-4 lg:gap-x-8">
            {[
              {
                title: localizedFooterText(language, settings.plusTitleAr, settings.plusTitleEn),
                text: localizedFooterText(language, settings.plusTextAr, settings.plusTextEn),
              },
              {
                title: localizedFooterText(language, settings.aboutTitleAr, settings.aboutTitleEn),
                text: localizedFooterText(language, settings.aboutTextAr, settings.aboutTextEn),
              },
            ]
              .filter((section) => section.title || section.text)
              .map((section) => (
                <div key={section.title} className="min-w-0">
                  <h2 className="break-words text-sm font-extrabold text-white sm:text-[15px]">
                    {section.title}
                  </h2>
                  {section.text && (
                    <p className="mt-1.5 break-words text-[13px] leading-5 text-slate-300 sm:mt-2.5 sm:text-sm sm:leading-6">
                      {section.text}
                    </p>
                  )}
                </div>
              ))}
            {columns.map((column, columnIndex) => {
              const title = localizedFooterText(
                language,
                column.titleAr,
                column.titleEn,
              );
              return (
                <nav
                  key={`${title}-${columnIndex}`}
                  aria-label={title}
                  className="min-w-0"
                >
                  <h2 className="break-words text-sm font-extrabold text-white sm:text-[15px]">
                    {title}
                  </h2>
                  <ul className="mt-1.5 grid gap-0 sm:mt-2.5 sm:gap-0.5">
                    {column.links.map((link, linkIndex) => (
                      <li key={`${link.href}-${linkIndex}`} className="min-w-0">
                        <FooterAnchor
                          link={link}
                          className="inline-flex min-h-9 items-center break-words py-0.5 text-[13px] leading-5 text-slate-300 transition hover:text-white sm:min-h-10 sm:py-1 sm:text-sm sm:leading-6"
                        />
                      </li>
                    ))}
                  </ul>
                </nav>
              );
            })}

            {hasContact && (
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-white sm:text-[15px]">
                  {tr("تواصل معنا", "Contact us")}
                </h2>
                <div className="mt-1.5 grid gap-0 text-[13px] leading-5 text-slate-300 sm:mt-2.5 sm:gap-1 sm:text-sm sm:leading-6">
                  {settings.whatsapp && isSafeExternalUrl(settings.whatsapp) && (
                    <a
                      href={settings.whatsapp}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-9 items-center break-words py-0.5 transition hover:text-white sm:min-h-10 sm:py-1"
                    >
                      {tr("واتساب", "WhatsApp")}
                    </a>
                  )}
                  {settings.email && (
                    <a
                      href={`mailto:${settings.email}`}
                      className="inline-flex min-h-9 items-center break-all py-0.5 transition hover:text-white sm:min-h-10 sm:py-1"
                      dir="ltr"
                    >
                      {settings.email}
                    </a>
                  )}
                  {settings.phone && (
                    <a
                      href={`tel:${settings.phone.replace(/[^\d+]/g, "")}`}
                      className="inline-flex min-h-9 items-center break-words py-0.5 transition hover:text-white sm:min-h-10 sm:py-1"
                      dir="ltr"
                    >
                      {settings.phone}
                    </a>
                  )}
                  {addresses.map((address, index) => (
                    <p key={`${address}-${index}`} className="break-words py-1">
                      {address}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-5 flex min-w-0 flex-col gap-1 border-t border-white/10 pt-3 text-[13px] leading-5 text-slate-400 sm:mt-7 sm:gap-2 sm:pt-4 sm:text-sm sm:leading-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="break-words">{copyright}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <FooterAnchor
              link={settings.privacy}
              className="inline-flex min-h-9 items-center transition hover:text-white sm:min-h-10"
            />
            <FooterAnchor
              link={settings.terms}
              className="inline-flex min-h-9 items-center transition hover:text-white sm:min-h-10"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
