export type FooterLink = {
  labelAr: string;
  labelEn: string;
  href: string;
};

export type FooterColumn = {
  titleAr: string;
  titleEn: string;
  links: FooterLink[];
};

export type FooterSocialLink = {
  platform: string;
  labelAr: string;
  labelEn: string;
  url: string;
};

export type FooterAddress = {
  ar: string;
  en: string;
};

export type FooterSettings = {
  brandNameAr: string;
  brandNameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  email: string;
  phone: string;
  addresses: FooterAddress[];
  socialLinks: FooterSocialLink[];
  columns: FooterColumn[];
  privacy: FooterLink;
  terms: FooterLink;
  copyrightAr: string;
  copyrightEn: string;
};

export const defaultFooterSettings: FooterSettings = {
  brandNameAr: "SUMM",
  brandNameEn: "SUMM",
  descriptionAr:
    "فرص ومنح وتدريبات مناسبة لمرحلتك وصفك، مع مساعد SUMM ومتابعة مواعيد تساعدك ما تضيعش فرصتك الجاية.",
  descriptionEn:
    "Opportunities, scholarships, and training matched to your stage and grade, with SUMM Assistant and deadline tracking so you do not miss what is next.",
  email: "",
  phone: "",
  addresses: [],
  socialLinks: [],
  columns: [
    {
      titleAr: "المنصة",
      titleEn: "Platform",
      links: [
        { labelAr: "فرصي", labelEn: "My opportunities", href: "/dashboard" },
        { labelAr: "مساعد SUMM", labelEn: "SUMM Assistant", href: "/assistant" },
        { labelAr: "متابعة المواعيد", labelEn: "Deadlines", href: "/deadlines" },
        { labelAr: "كورساتي", labelEn: "My courses", href: "/courses" },
      ],
    },
    {
      titleAr: "مساحتك",
      titleEn: "Your space",
      links: [
        { labelAr: "ملاحظاتي", labelEn: "My notes", href: "/notes" },
        {
          labelAr: "تطبيقات هتساعدك",
          labelEn: "Apps that can help you",
          href: "/university-apps",
        },
        {
          labelAr: "تطبيقات الوزارات",
          labelEn: "Ministry apps",
          href: "/ministry-apps",
        },
        { labelAr: "الإعدادات", labelEn: "Settings", href: "/settings" },
        {
          labelAr: "طلب تغيير المرحلة",
          labelEn: "Stage-change request",
          href: "/stage-change-request",
        },
      ],
    },
    {
      titleAr: "SUMM",
      titleEn: "SUMM",
      links: [
        { labelAr: "الرئيسية", labelEn: "Home", href: "/" },
        { labelAr: "إنشاء حساب", labelEn: "Create account", href: "/signup" },
        { labelAr: "تسجيل الدخول", labelEn: "Log in", href: "/login" },
      ],
    },
  ],
  privacy: {
    labelAr: "سياسة الخصوصية",
    labelEn: "Privacy policy",
    href: "/privacy",
  },
  terms: {
    labelAr: "شروط الخدمة",
    labelEn: "Terms of service",
    href: "/terms",
  },
  copyrightAr: "© {year} SUMM. جميع الحقوق محفوظة.",
  copyrightEn: "© {year} SUMM. All rights reserved.",
};

/** Navigation ids that may appear in the admin-configured top header.
 * Must stay in sync with the catalog in `@/lib/navigation`. */
export const HEADER_NAV_IDS = [
  "dashboard",
  "assistant",
  "notes",
  "deadlines",
  "courses",
  "university-apps",
  "ministry-apps",
  "settings",
  "stage-change",
  "admin",
] as const;

export type HeaderNavId = (typeof HEADER_NAV_IDS)[number];

export const MAX_HEADER_ITEMS = 5;

export type HeaderSettings = {
  items: string[];
};

export const defaultHeaderSettings: HeaderSettings = {
  items: ["dashboard", "assistant", "deadlines", "courses"],
};

export function cloneHeaderSettings(settings: HeaderSettings): HeaderSettings {
  return { items: [...settings.items] };
}

/**
 * Keeps only known navigation ids, in their stored order, without
 * duplicates, capped at MAX_HEADER_ITEMS. A missing/malformed value (or a
 * non-empty list with no known ids) falls back to the defaults, while an
 * intentionally empty list stays empty.
 */
export function normalizeHeaderSettings(value: unknown): HeaderSettings {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    return cloneHeaderSettings(defaultHeaderSettings);
  }
  const known = new Set<string>(HEADER_NAV_IDS);
  const seen = new Set<string>();
  const items: string[] = [];
  for (const item of value.items) {
    if (typeof item !== "string" || !known.has(item) || seen.has(item)) continue;
    seen.add(item);
    items.push(item);
    if (items.length >= MAX_HEADER_ITEMS) break;
  }
  if (items.length === 0 && value.items.length > 0) {
    return cloneHeaderSettings(defaultHeaderSettings);
  }
  return { items };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function text(value: unknown, fallback = "", maxLength = 1000) {
  return typeof value === "string" ? value.slice(0, maxLength) : fallback;
}

function normalizeLink(value: unknown, fallback: FooterLink): FooterLink {
  if (!isRecord(value)) return { ...fallback };
  return {
    labelAr: text(value.labelAr, fallback.labelAr, 120),
    labelEn: text(value.labelEn, fallback.labelEn, 120),
    href: text(value.href, fallback.href, 1000).trim(),
  };
}

export function cloneFooterSettings(settings: FooterSettings): FooterSettings {
  return JSON.parse(JSON.stringify(settings)) as FooterSettings;
}

/**
 * Database JSON is admin-authored but still untrusted at render time. This
 * keeps the footer resilient to an older/partial row while preserving
 * intentional empty arrays and blank optional contact fields.
 */
export function normalizeFooterSettings(value: unknown): FooterSettings {
  const fallback = defaultFooterSettings;
  if (!isRecord(value)) return cloneFooterSettings(fallback);

  const addresses = Array.isArray(value.addresses)
    ? value.addresses
        .slice(0, 6)
        .filter(isRecord)
        .map((address) => ({
          ar: text(address.ar, "", 300),
          en: text(address.en, "", 300),
        }))
    : [];

  const socialLinks = Array.isArray(value.socialLinks)
    ? value.socialLinks
        .slice(0, 12)
        .filter(isRecord)
        .map((link) => ({
          platform: text(link.platform, "website", 40),
          labelAr: text(link.labelAr, "", 80),
          labelEn: text(link.labelEn, "", 80),
          url: text(link.url, "", 1000).trim(),
        }))
    : [];

  const columns = Array.isArray(value.columns)
    ? value.columns
        .slice(0, 6)
        .filter(isRecord)
        .map((column) => ({
          titleAr: text(column.titleAr, "", 120),
          titleEn: text(column.titleEn, "", 120),
          links: Array.isArray(column.links)
            ? column.links
                .slice(0, 12)
                .filter(isRecord)
                .map((link) =>
                  normalizeLink(link, { labelAr: "", labelEn: "", href: "" }),
                )
            : [],
        }))
    : cloneFooterSettings(fallback).columns;

  return {
    brandNameAr: text(value.brandNameAr, fallback.brandNameAr, 80),
    brandNameEn: text(value.brandNameEn, fallback.brandNameEn, 80),
    descriptionAr: text(value.descriptionAr, fallback.descriptionAr, 600),
    descriptionEn: text(value.descriptionEn, fallback.descriptionEn, 600),
    email: text(value.email, "", 200).trim(),
    phone: text(value.phone, "", 60).trim(),
    addresses,
    socialLinks,
    columns,
    privacy: normalizeLink(value.privacy, fallback.privacy),
    terms: normalizeLink(value.terms, fallback.terms),
    copyrightAr: text(value.copyrightAr, fallback.copyrightAr, 300),
    copyrightEn: text(value.copyrightEn, fallback.copyrightEn, 300),
  };
}

export function isSafeFooterHref(value: string) {
  const href = value.trim();
  if (!href) return false;
  if (href.startsWith("/") && !href.startsWith("//")) return true;
  if (/^(mailto|tel):/i.test(href)) return true;
  try {
    const url = new URL(href);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function isSafeExternalUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function validateFooterSettings(settings: FooterSettings) {
  const errors: string[] = [];

  if (!settings.brandNameAr.trim() && !settings.brandNameEn.trim()) {
    errors.push("اكتب اسم المنصة بالعربي أو الإنجليزي على الأقل.");
  }
  if (
    settings.email.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email.trim())
  ) {
    errors.push("راجع صيغة البريد الإلكتروني.");
  }
  if (
    settings.phone.trim() &&
    !/^[+()\d\s-]{5,30}$/.test(settings.phone.trim())
  ) {
    errors.push("راجع رقم الهاتف؛ استخدم أرقامًا ومسافات و+ أو - فقط.");
  }

  settings.addresses.forEach((address, index) => {
    if (!address.ar.trim() && !address.en.trim()) {
      errors.push(`العنوان رقم ${index + 1} فاضي؛ اكتبه أو احذفه.`);
    }
  });

  settings.socialLinks.forEach((link, index) => {
    if (!link.labelAr.trim() && !link.labelEn.trim()) {
      errors.push(`رابط السوشيال رقم ${index + 1} محتاج اسمًا ظاهرًا.`);
    }
    if (!isSafeExternalUrl(link.url)) {
      errors.push(`رابط السوشيال رقم ${index + 1} لازم يبدأ بـ https:// أو http://.`);
    }
  });

  if (settings.columns.length > 6) errors.push("الحد الأقصى 6 أعمدة في الفوتر.");
  settings.columns.forEach((column, columnIndex) => {
    if (!column.titleAr.trim() && !column.titleEn.trim()) {
      errors.push(`عمود الروابط رقم ${columnIndex + 1} محتاج عنوانًا.`);
    }
    if (column.links.length > 12) {
      errors.push(`عمود الروابط رقم ${columnIndex + 1} فيه أكثر من 12 رابطًا.`);
    }
    column.links.forEach((link, linkIndex) => {
      if (!link.labelAr.trim() && !link.labelEn.trim()) {
        errors.push(
          `الرابط رقم ${linkIndex + 1} في العمود رقم ${columnIndex + 1} محتاج اسمًا ظاهرًا.`,
        );
      }
      if (!isSafeFooterHref(link.href)) {
        errors.push(
          `رابط «${link.labelAr || link.labelEn || linkIndex + 1}» غير صالح؛ استخدم مسارًا داخليًا يبدأ بـ / أو رابط https://.`,
        );
      }
    });
  });

  for (const [name, link] of [
    ["سياسة الخصوصية", settings.privacy],
    ["شروط الخدمة", settings.terms],
  ] as const) {
    if (!link.labelAr.trim() && !link.labelEn.trim()) {
      errors.push(`رابط ${name} محتاج اسمًا ظاهرًا.`);
    }
    if (!isSafeFooterHref(link.href)) {
      errors.push(`رابط ${name} غير صالح.`);
    }
  }

  if (!settings.copyrightAr.trim() && !settings.copyrightEn.trim()) {
    errors.push("اكتب نص حقوق النشر بالعربي أو الإنجليزي على الأقل.");
  }

  return errors;
}

export function localizedFooterText(
  language: "ar" | "en",
  arabic: string,
  english: string,
) {
  return language === "ar" ? arabic || english : english || arabic;
}
