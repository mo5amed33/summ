-- SUMM discovery source URL refresh (2026-12-18).
--
-- The student-workspace migration has already run live, so source URL
-- improvements ship as this small follow-up instead of editing it alone.
-- Each UPDATE only touches a row still carrying the original seeded URL,
-- preserving any URL an admin changed manually. No candidate/opportunity
-- data is touched and nothing is published.
--
-- Official listing pages verified 2026-12-18:
--   MCIT:        https://mcit.gov.eg/ar/Whats_New
--   EMYS:        https://www.emys.gov.eg/en/news?section=news_en
--   Mahara-Tech: https://maharatech.gov.eg/course/index.php?categoryid=254&lang=ar
-- MOE keeps its existing official news listing. Robots.txt is still
-- enforced at fetch time (fail-closed); these URLs do not bypass it, and
-- a source that returns 403/robots-blocked stays an explicit partial error.

update public.discovery_sources
set url = 'https://mcit.gov.eg/ar/Whats_New',
    updated_at = now()
where slug = 'mcit-news'
  and url = 'https://mcit.gov.eg/';

update public.discovery_sources
set url = 'https://www.emys.gov.eg/en/news?section=news_en',
    updated_at = now()
where slug = 'emys'
  and url = 'https://www.emys.gov.eg/';

update public.discovery_sources
set url = 'https://maharatech.gov.eg/course/index.php?categoryid=254&lang=ar',
    updated_at = now()
where slug = 'mahara-tech-courses'
  and url = 'https://maharatech.gov.eg/course/index.php?categoryid=1';
