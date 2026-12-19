-- SUMM discovery audit fix (2026-12-19). Idempotent; discovery_sources
-- + directory dedupe only. Nothing published, no candidates created.
-- New balance sources start DISABLED: enable only after a named-source
-- dry-run passes robots (fetcher fails closed meanwhile).

-- 1) EPSF official domain is epsfeg.org (discovery had epsf.org.eg;
--    helpful-apps had a local-association domain epsf-eg.com).
update public.discovery_sources
set url = 'https://www.epsfeg.org/',
    allowed_domains = array['epsfeg.org'],
    disabled_reason = 'Official domain corrected to epsfeg.org in audit 2026-12-19; enable after successful dry-run.',
    updated_at = now()
where slug = 'epsf' and enabled = false;

update public.university_apps
set website_url = 'https://www.epsfeg.org/',
    registration_url = 'https://www.epsfeg.org/',
    source_url = 'https://www.epsfeg.org/',
    updated_at = now()
where slug = 'epsf-university'
  and website_url like '%epsf-eg.com%';

-- 2) Balance sources for undercovered faculties/stages (weekly).
insert into public.discovery_sources
  (slug, name_ar, name_en, provider, url, parser_type,
   allowed_domains, enabled, frequency_hours, disabled_reason)
values
  ('ebi-training-employment',
   'المعهد المصرفي المصري — التدريب من أجل التوظيف',
   'Egyptian Banking Institute — Training for Employment', 'EBI',
   'https://tfe.ebi.gov.eg/', 'html', array['ebi.gov.eg'], false, 168,
   'Balance source (commerce/economics/law) added audit 2026-12-19; enable after robots dry-run.'),
  ('fra-financial-literacy',
   'الهيئة العامة للرقابة المالية — التوعية المالية',
   'Financial Regulatory Authority — Financial Literacy', 'FRA',
   'https://fra.gov.eg/', 'html', array['fra.gov.eg'], false, 168,
   'Balance source (commerce/economics, secondary+university) added audit 2026-12-19; enable after robots dry-run and listing-page check.'),
  ('egtap-tourism-training',
   'منصة وزارة السياحة والآثار للتدريب — EGTAP',
   'EGTAP — Tourism & Antiquities Training Platform', 'MOTA',
   'https://egtap.com/', 'html', array['egtap.com'], false, 168,
   'Balance source (tourism/hotels, arts) added audit 2026-12-19; enable after robots dry-run.'),
  ('moa-agriculture',
   'وزارة الزراعة واستصلاح الأراضي',
   'Ministry of Agriculture and Land Reclamation', 'MOA',
   'https://www.moa.gov.eg/', 'html', array['moa.gov.eg'], false, 168,
   'Balance source (agriculture/veterinary) added audit 2026-12-19; enable after robots dry-run. Caution: staff-only trainings common; student-eligibility gate applies.'),
  ('unicef-egypt-adolescent',
   'يونيسف مصر — تنمية المراهقين (مشواري)',
   'UNICEF Egypt — Adolescent Development', 'UNICEF Egypt',
   'https://www.unicef.org/egypt/adolescent-development', 'html',
   array['unicef.org'], false, 168,
   'Balance source (youth/secondary life skills) added audit 2026-12-19; enable after robots dry-run.')
on conflict (slug) do nothing;

-- 3) Cross-directory duplicates: same app in ministry + helpful.
--    Keep helpful («تطبيقات هتساعدك»); archive ministry copies.
update public.ministry_apps
set status = 'archived', updated_at = now()
where slug in (
  'moe-elearning-youth', 'moe-elearning-secondary',
  'madrasetna-plus-youth', 'madrasetna-plus-secondary'
) and status = 'published';

-- 4) OpenStax youth row had no grade restriction (KG leak): restrict
--    to preparatory grades; secondary/university rows already exist.
update public.university_apps
set grades = array['preparatory_1', 'preparatory_2', 'preparatory_3'],
    updated_at = now()
where slug = 'openstax-youth'
  and coalesce(cardinality(grades), 0) = 0;

-- 5) Verification (read-only).
select slug, enabled, frequency_hours, url
from public.discovery_sources
where slug in ('epsf', 'ebi-training-employment', 'fra-financial-literacy',
               'egtap-tourism-training', 'moa-agriculture',
               'unicef-egypt-adolescent')
order by slug;

-- 6) JS-shell sources returned 0 server-side links in audit
--    (debi/iti/pvtd/depi): hourly checks only burn runs; daily is
--    enough to detect a server-rendered listing appearing.
update public.discovery_sources
set frequency_hours = 24, updated_at = now()
where slug in ('debi', 'iti', 'pvtd', 'depi')
  and enabled = true and frequency_hours = 1;
