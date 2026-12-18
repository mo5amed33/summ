/**
 * Single catalog for every SUMM navigation surface (desktop header, drawer,
 * and mobile bottom nav). The admin header editor stores an ordered list of
 * these stable ids in `site_settings` under the `header` key, so ids must
 * never be renamed once shipped — only labels/hrefs may change.
 */

export type NavigationItemId =
  | "profile"
  | "dashboard"
  | "assistant"
  | "search"
  | "calendar"
  | "notes"
  | "deadlines"
  | "courses"
  | "ministry-apps"
  | "university-apps"
  | "stories"
  | "settings"
  | "stage-change"
  | "admin";

export type NavigationItem = {
  id: NavigationItemId;
  href: string;
  labelAr: string;
  labelEn: string;
  /** Compact label for the mobile bottom nav, when it differs. */
  shortLabelAr?: string;
  shortLabelEn?: string;
  icon: string;
  /** Visible to signed-out visitors too. Dashboard/assistant are signed-in only. */
  guestVisible?: boolean;
  /** Only after onboarding is completed (stage is known). */
  onboardedOnly?: boolean;
  /** Only for university-stage students. */
  universityOnly?: boolean;
  /** Only for admins. */
  adminOnly?: boolean;
  /** Hidden from drawer/header menus (still reachable via bottom nav/routes). */
  menuHidden?: boolean;
};

export type NavigationContext = {
  signedIn: boolean;
  isAdmin: boolean;
  isUniversity: boolean;
  isOnboarded: boolean;
};

/** Drawer order. Keep this order stable; surfaces filter, they do not re-sort. */
export const navigationItems: readonly NavigationItem[] = [
  {
    // First in the drawer by design: the student's own profile leads the menu.
    id: "profile",
    href: "/profile",
    labelAr: "الملف الشخصي",
    labelEn: "My profile",
    shortLabelAr: "حسابي",
    shortLabelEn: "Profile",
    icon: "◉",
  },
  {
    id: "dashboard",
    href: "/dashboard",
    labelAr: "فرصي",
    labelEn: "My opportunities",
    icon: "◈",
  },
  {
    id: "assistant",
    href: "/assistant",
    labelAr: "مساعد SUMM",
    labelEn: "SUMM Assistant",
    shortLabelAr: "المساعد",
    shortLabelEn: "Assistant",
    icon: "✦",
    menuHidden: true,
  },
  {
    id: "search",
    href: "/search",
    labelAr: "بحث موحّد",
    labelEn: "Unified search",
    icon: "⌕",
    onboardedOnly: true,
  },
  {
    id: "calendar",
    href: "/calendar",
    labelAr: "تقويم إغلاق الفرص",
    labelEn: "Closing calendar",
    icon: "⊞",
    menuHidden: true,
    onboardedOnly: true,
  },
  {
    id: "notes",
    href: "/notes",
    labelAr: "ملاحظاتي",
    labelEn: "My notes",
    icon: "▤",
  },
  {
    id: "deadlines",
    href: "/deadlines",
    labelAr: "متابعة المواعيد",
    labelEn: "Deadlines",
    shortLabelAr: "مواعيدي",
    shortLabelEn: "Deadlines",
    icon: "◷",
  },
  {
    id: "courses",
    href: "/courses",
    labelAr: "كورساتي",
    labelEn: "My courses",
    icon: "▦",
  },
  {
    id: "university-apps",
    href: "/university-apps",
    labelAr: "تطبيقات هتساعدك",
    labelEn: "Apps that can help you",
    icon: "⌂",
    onboardedOnly: true,
  },
  {
    id: "ministry-apps",
    href: "/ministry-apps",
    labelAr: "تطبيقات الوزارات",
    labelEn: "Ministry apps",
    icon: "▣",
    onboardedOnly: true,
  },
  {
    id: "stories",
    href: "/stories",
    labelAr: "حكايات SUMM",
    labelEn: "SUMM Stories",
    icon: "★",
    guestVisible: true,
  },
  {
    id: "settings",
    href: "/settings",
    labelAr: "الإعدادات",
    labelEn: "Settings",
    icon: "⚙",
  },
  {
    id: "stage-change",
    href: "/stage-change-request",
    labelAr: "طلب تغيير المرحلة",
    labelEn: "Stage-change request",
    icon: "⇄",
  },
  {
    id: "admin",
    href: "/admin",
    labelAr: "الإدارة",
    labelEn: "Admin",
    icon: "◆",
    adminOnly: true,
  },
] as const;

export const navigationItemById: ReadonlyMap<NavigationItemId, NavigationItem> =
  new Map(navigationItems.map((item) => [item.id, item]));

/** Desktop header fallback until an admin saves `site_settings.header`. */
export const defaultHeaderItemIds: readonly NavigationItemId[] = [
  "dashboard",
  "deadlines",
  "courses",
];

export const maxHeaderItems = 5;

/** Mobile bottom nav, in display order. */
export const bottomNavigationItemIds: readonly NavigationItemId[] = [
  "dashboard",
  "assistant",
  "deadlines",
  "courses",
  "profile",
];

export function isNavigationItemId(value: unknown): value is NavigationItemId {
  return typeof value === "string" && navigationItemById.has(value as NavigationItemId);
}

export function getNavigationItem(id: NavigationItemId): NavigationItem {
  // The map is built from the catalog above, so every id resolves.
  return navigationItemById.get(id) as NavigationItem;
}

export function isNavigationItemVisible(
  item: NavigationItem,
  context: NavigationContext,
): boolean {
  if (!context.signedIn) return Boolean(item.guestVisible);
  if (item.adminOnly && !context.isAdmin) return false;
  if (item.universityOnly && !context.isUniversity) return false;
  if (item.onboardedOnly && !context.isOnboarded) return false;
  return true;
}

/**
 * Items allowed for this user. Without `ids`, returns the full catalog in
 * drawer order; with `ids` (e.g. the saved header order), preserves that
 * order, drops unknown/duplicate ids, and still applies the user's
 * restrictions so a saved header can never leak a forbidden section.
 */
export function filterNavigationItems(
  context: NavigationContext,
  ids?: readonly string[] | null,
  options?: { includeMenuHidden?: boolean },
): NavigationItem[] {
  if (!ids) {
    return navigationItems.filter(
      (item) =>
        isNavigationItemVisible(item, context) &&
        (options?.includeMenuHidden || !item.menuHidden),
    );
  }
  const seen = new Set<string>();
  const result: NavigationItem[] = [];
  for (const id of ids) {
    if (seen.has(id) || !isNavigationItemId(id)) continue;
    seen.add(id);
    const item = getNavigationItem(id);
    if (
      isNavigationItemVisible(item, context) &&
      (options?.includeMenuHidden || !item.menuHidden)
    )
      result.push(item);
  }
  return result;
}

/**
 * Normalizes the untrusted `site_settings` value for key `header`
 * (`{ items: string[] }`) into a safe, ordered id list capped at
 * {@link maxHeaderItems}. Returns null when there is nothing usable, so
 * callers fall back to {@link defaultHeaderItemIds} (pre-migration, missing
 * row, or malformed value). An intentionally empty saved list stays empty.
 */
export function normalizeHeaderItemIds(value: unknown): NavigationItemId[] | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const items = (value as { items?: unknown }).items;
  if (!Array.isArray(items)) return null;
  const seen = new Set<string>();
  const result: NavigationItemId[] = [];
  for (const entry of items) {
    if (!isNavigationItemId(entry) || seen.has(entry)) continue;
    seen.add(entry);
    result.push(entry);
    if (result.length >= maxHeaderItems) break;
  }
  // A non-empty saved list whose ids are all unknown is treated as corrupt
  // rather than as "show nothing", so the header never silently empties.
  if (result.length === 0 && items.length > 0) return null;
  return result;
}
