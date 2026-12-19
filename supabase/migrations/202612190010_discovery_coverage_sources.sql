-- SUMM discovery coverage sources (2026-12-19). Idempotent.
-- Research only: every source below starts DISABLED (enabled=false),
-- weekly (168h). Nothing is published, no candidates are created, and
-- no live SQL was run by preparing this file.
-- Enable a source only after ALL of: (1) admin opens the page and
-- confirms it is a real announcements listing (not a homepage/about/
-- single-article page), (2) robots.txt passes in a named-source
-- dry-run (fetcher is fail-closed; never bypass robots/CAPTCHA/login),
-- (3) dry-run candidates are reviewed for explicit free + exact
-- stage/grade/track/faculty eligibility. Paid, staff-only, members-only
-- or PI-only items must be rejected at review (is_free gate).
-- Evidence for each provider/free claim is in docs/SUMM-COVERAGE-GAP.md
-- (addendum 2026-12-19) and your_files/SUMM-coverage-sources-2026-12-19.md.

insert into public.discovery_sources
  (slug, name_ar, name_en, provider, url, parser_type,
   allowed_domains, enabled, frequency_hours, disabled_reason)
values
  -- languages_translation / arts: free translation workshops for
  -- language-faculty graduates & postgrads (verified Dec 2026 calls).
  -- SIS lists the official site as http://nct.gov.eg/ ; https and the
  -- listing page are NOT yet verified, hence disabled.
  ('nct-translation',
   'المركز القومي للترجمة',
   'National Center for Translation', 'NCT',
   'https://nct.gov.eg/', 'html', array['nct.gov.eg'], false, 168,
   'Coverage source (languages_translation/arts) added 2026-12-19; official site listed as http by SIS - verify https, listing page and robots in named dry-run before enabling. Free-workshop eligibility (graduates/postgrads, age caps) gate applies.'),
  -- fine_applied_arts / arts / youth / secondary: free calligraphy
  -- grant + competitions (verified Dec 2026, deadline 2026-12-31).
  ('cdf-cultural-development',
   'صندوق التنمية الثقافية',
   'Cultural Development Fund', 'CDF',
   'https://www.cdf.gov.eg/', 'html', array['cdf.gov.eg'], false, 168,
   'Coverage source (fine_applied_arts/arts/youth/secondary) added 2026-12-19; enable only after listing-page + robots dry-run. Some CDF events are ticketed - explicit-free gate applies.'),
  -- arts / education / youth / secondary: competitions listing with
  -- related-topics (Misr Taqra/Tarsum age bands 6-12/13-18/19-27,
  -- free theatre workshop). Seed URL is a competition page whose
  -- related list acts as the listing; confirm canonical listing URL.
  ('gocp-competitions',
   'الهيئة العامة لقصور الثقافة — المسابقات',
   'General Organization of Cultural Palaces — Competitions', 'GOCP',
   'https://www.gocp.gov.eg/Comptations.aspx?ComptationID=3235',
   'html', array['gocp.gov.eg'], false, 168,
   'Coverage source (arts/education/youth/secondary) added 2026-12-19; confirm canonical competitions listing URL + robots in named dry-run before enabling. Age-band eligibility gate applies.'),
  -- youth / secondary (all tracks incl. technical, ages 5-18):
  -- State Award for the Young Creator, annual, free online entry,
  -- current cycle deadline 2026-12-31 (official FAQ verified).
  ('ckp-young-creator',
   'جائزة الدولة للمبدع الصغير',
   'State Award for the Young Creator', 'Supreme Council of Culture',
   'https://www.ckp.eg/', 'html', array['ckp.eg'], false, 168,
   'Coverage source (youth/secondary, ages 5-18, Egyptian nationals) added 2026-12-19; seasonal annual award - enable only after robots dry-run; age/nationality gate applies.'),
  -- youth / secondary (ages 12-16, Alexandria): Young People''s
  -- Library activities. Membership/entrance ticket may apply.
  ('bibalex-young-people',
   'مكتبة الإسكندرية — مكتبة النشء',
   'Bibliotheca Alexandrina — Young People''s Library', 'Bibliotheca Alexandrina',
   'https://www.bibalex.org/Libraries/Presentation/Static/16410.aspx?dummy=0',
   'html', array['bibalex.org'], false, 168,
   'Coverage source (youth/secondary 12-16, Alexandria governorate only) added 2026-12-19; enable only after listing + robots dry-run. Membership/ticket cost gate: publish only explicitly free activities.'),
  -- law / economics_political_science / education / media:
  -- human-rights training/awareness for university students.
  ('nchr-human-rights',
   'المجلس القومي لحقوق الإنسان',
   'National Council for Human Rights', 'NCHR',
   'https://nchr.eg/', 'html', array['nchr.eg'], false, 168,
   'Coverage source (law/economics_political_science/education/media) added 2026-12-19; confirm news listing URL + robots in named dry-run before enabling. Many items are reports/closed meetings - open-call + student-eligibility gate applies.'),
  -- fine_applied_arts / media / arts (ages 18-40 competitions).
  ('aoa-arts-academy',
   'أكاديمية الفنون',
   'Academy of Arts', 'Academy of Arts',
   'https://aoa.edu.eg/', 'html', array['aoa.edu.eg'], false, 168,
   'Coverage source (fine_applied_arts/media/arts, 18-40) added 2026-12-19; confirm news listing URL + robots in named dry-run before enabling.'),
  -- media: Maspero Academy / Radio & TV Institute. Free status NOT
  -- verified; diplomas may be paid/staff-only - strictest gate.
  ('maspero-media',
   'الهيئة الوطنية للإعلام — أكاديمية ماسبيرو',
   'National Media Authority — Maspero Academy', 'NMA',
   'https://www.maspero.eg/', 'html', array['maspero.eg'], false, 168,
   'Coverage source (media) added 2026-12-19; free status unverified and diplomas may be paid/staff-only - keep disabled unless a named dry-run shows explicitly free, student-eligible open calls and robots passes.'),
  -- science / agriculture / other_college (graduate research):
  -- open grant calls. PI is usually PhD-only; student roles vary.
  ('stdf-open-grants',
   'هيئة تمويل العلوم والتكنولوجيا والابتكار — النداءات المفتوحة',
   'STDF — Open Grant Calls', 'STDF',
   'https://stdf.eg/web/grants/open', 'html', array['stdf.eg'], false, 168,
   'Coverage source (science/agriculture/other_college, graduate research) added 2026-12-19; enable only after robots dry-run. PI-PhD eligibility gate: publish only calls with an explicit student/postgrad role.')
on conflict (slug) do nothing;

-- Verification (read-only): all nine must show enabled=false.
select slug, enabled, frequency_hours, url
from public.discovery_sources
where slug in ('nct-translation', 'cdf-cultural-development',
               'gocp-competitions', 'ckp-young-creator',
               'bibalex-young-people', 'nchr-human-rights',
               'aoa-arts-academy', 'maspero-media', 'stdf-open-grants')
order by slug;
