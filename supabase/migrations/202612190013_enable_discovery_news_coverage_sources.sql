-- Enable only the news/coverage sources whose named dry-run succeeded
-- (robots/fetch passed) on 2026-12-19 via the Opportunity discovery
-- workflow with dry_run=true (runs #26-#41 on bd7f090).
--
-- Enabled (14):
--   News:     youm7-news (#26), cairo24-news (#27), masrawy-news (#28),
--             almasryalyoum-news (#29), shorouk-news (#31)
--   Coverage: nct-translation (#33), cdf-cultural-development (#34),
--             gocp-competitions (#35), ckp-young-creator (#36),
--             bibalex-young-people (#37), nchr-human-rights (#38),
--             aoa-arts-academy (#39), maspero-media (#40),
--             stdf-open-grants (#41)
--
-- Kept disabled (dry-run failed, do not bypass):
--   elwatan-news (#30, robots_unavailable: HTTP 403 on robots.txt),
--   ahram-news (#32, http_403 fetching www.ahram.org.eg).
--
-- Enabling a source only lets scheduled discovery create draft
-- candidates for admin review; nothing is published by this migration.

update public.discovery_sources
set enabled = true,
    disabled_reason = null,
    updated_at = now()
where slug in (
  'youm7-news',
  'cairo24-news',
  'masrawy-news',
  'almasryalyoum-news',
  'shorouk-news',
  'nct-translation',
  'cdf-cultural-development',
  'gocp-competitions',
  'ckp-young-creator',
  'bibalex-young-people',
  'nchr-human-rights',
  'aoa-arts-academy',
  'maspero-media',
  'stdf-open-grants'
);
