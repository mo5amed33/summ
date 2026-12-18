"use client";

import { useEffect, useRef } from "react";
import { useLanguage } from "@/lib/i18n";

/**
 * Locally generated SUMM identity loop (no external footage):
 * public/summ-intro.webm + .mp4 (6s, muted) with a poster fallback.
 * The poster carries the current direction-A «مسار SUMM» identity and is
 * what reduced-motion / blocked-autoplay visitors see.
 * Autoplays only when the visitor has not asked for reduced motion.
 */
export function HeroVideo() {
  const { tr } = useLanguage();
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      if (reduced.matches) {
        video.pause();
        video.removeAttribute("autoplay");
      } else {
        video.play().catch(() => {
          /* Poster stays visible if autoplay is blocked. */
        });
      }
    };
    apply();
    reduced.addEventListener("change", apply);
    return () => reduced.removeEventListener("change", apply);
  }, []);

  return (
    <figure data-summ-hero-video className="min-w-0">
      <div className="overflow-hidden rounded-[20px] border border-slate-200 bg-slate-950 shadow-sm">
        <video
          ref={videoRef}
          className="aspect-[4/3] w-full object-cover"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/summ-intro-poster.png"
          aria-label={tr(
            "فيديو تعريفي قصير بهوية منصة SUMM",
            "Short video introducing the SUMM platform",
          )}
        >
          <source src="/summ-intro.webm" type="video/webm" />
          <source src="/summ-intro.mp4" type="video/mp4" />
        </video>
      </div>
      <figcaption className="mt-2 text-center text-[13px] font-bold text-slate-600">
        {tr(
          "SUMM — فرصتك الجاية مش هتضيع منك",
          "SUMM — your next opportunity won't pass you by",
        )}
      </figcaption>
    </figure>
  );
}
