"use client";

import { SuccessStoriesSection } from "@/components/success-stories";

/**
 * «حكايات SUMM» page — public, consistent with the homepage section
 * and the drawer/footer entries (stories are admin-published content,
 * so gating this page while the homepage showed them was incoherent).
 */
export default function StoriesPage() {
  return (
    <section className="mx-auto max-w-5xl py-4 sm:py-6">
      <SuccessStoriesSection headingLevel="h1" />
    </section>
  );
}
