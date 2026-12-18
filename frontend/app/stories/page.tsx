"use client";

import { SuccessStoriesSection } from "@/components/success-stories";

/** «قصص نجاح» page — same section as the homepage, reachable by guests. */
export default function StoriesPage() {
  return (
    <section className="mx-auto max-w-5xl py-4 sm:py-6">
      <SuccessStoriesSection />
    </section>
  );
}
