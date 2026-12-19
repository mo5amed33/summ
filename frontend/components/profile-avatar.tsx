"use client";

import { useState } from "react";
import { safeLogoUrl } from "@/lib/logos";

/**
 * Profile photo with an initials fallback: the initials show while the
 * photo loads and stay if it fails (dead Storage URL, offline, …),
 * instead of a broken-image circle. Keyed by URL at call sites via the
 * internal state reset below, so a changed photo retries cleanly.
 */
export function ProfileAvatar({
  photoUrl,
  initials,
  colorClass,
  className = "h-11 w-11 text-[15px]",
}: {
  photoUrl: string | null | undefined;
  initials: string;
  colorClass: string;
  /** Size + font-size classes, e.g. "h-16 w-16 text-xl". */
  className?: string;
}) {
  const src =
    photoUrl && photoUrl.startsWith("blob:") ? photoUrl : safeLogoUrl(photoUrl);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const showPhoto = Boolean(src) && failedSrc !== src;

  return (
    <span
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-black text-white ${colorClass} ${className}`}
    >
      {initials || "S"}
      {showPhoto && (
        // eslint-disable-next-line @next/next/no-img-element -- user photo / data URL
        <img
          key={src as string}
          src={src as string}
          alt=""
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity ${
            loadedSrc === src ? "opacity-100" : "opacity-0"
          }`}
          decoding="async"
          referrerPolicy="no-referrer"
        />
      )}
    </span>
  );
}
