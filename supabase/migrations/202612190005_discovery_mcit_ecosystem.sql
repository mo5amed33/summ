-- SUMM discovery: MCIT ecosystem sources (2026-12-19)
-- Requested by Mohamed: NTI / ITIDA / TIEC / DEPI / DEBI and everything
-- MCIT-related, checked daily by AI discovery. DEPI, DEBI, ITI,
-- Mahara-Tech, NTI, NTI HireReady, MCIT news and ITIDA summer training
-- already exist as enabled sources and are NOT touched here.
--
-- Robots audit 2026-12-19 with SUMM's own DiscoveryFetcher
-- (User-Agent SUMM-Discovery/1.0, fail-closed):
--   robots OK + page fetch OK: deci.gov.eg, egyptinnovate.com,
--     www.nti.sci.eg (Career Launch / Summer Training / ETA pages)
--     -> inserted/updated ENABLED, daily (frequency_hours=24).
--   robots.txt unreachable from audit environment
--     (RemoteProtocolError; mcit/itida/tiec/secc/digilians/basicict/
--      academy.iti.gov.eg), HTTP 418 (demi.gov.eg robots.txt),
--     HTTP 403 (creativa.gov.eg robots.txt)
--     -> inserted DISABLED pending a successful dry-run from the
--        scheduled runner (Admin > Discovery can dry-run a named
--        disabled source; the fetcher fails closed, so nothing is
--        fetched against a site's rules in the meantime).
-- Excluded on purpose: Wazeefa-Tech (repayable "learn now, pay later"
-- loan, not free), Qodwa-Tech (women business owners 18-60, not a
-- student stage), ITI Creative Shift (academic staff), NTRA auctions.
-- ELCC / AIC / NAID / Silicon Waha / EME have no standalone student
-- listing; their calls surface via MCIT announcements + ITIDA.
--
-- Idempotent: new slugs use ON CONFLICT DO NOTHING so re-running never
-- overrides an admin enable/edit. Only discovery_sources is touched;
-- nothing is published and no candidate is created by this file.

-- 1) Verified robots-safe: enable daily -------------------------------
insert into public.discovery_sources
  (slug, name_ar, name_en, provider, url, parser_type,
   allowed_domains, enabled, frequency_hours, disabled_reason)
values
  ('egyptinnovate-challenges',
   'EgyptInnovate — مركز التحديات',
   'EgyptInnovate — Challenge Center', 'MCIT / ITIDA TIEC',
   'https://egyptinnovate.com/en/challenge-center', 'html',
   array['egyptinnovate.com'], true, 24, null),
  ('egyptinnovate-events',
   'EgyptInnovate — الفعاليات',
   'EgyptInnovate — Events', 'MCIT / ITIDA TIEC',
   'https://egyptinnovate.com/en/events', 'html',
   array['egyptinnovate.com'], true, 24, null),
  ('nti-career-launch',
   'المعهد القومي للاتصالات — Career Launch',
   'NTI — Digital Egypt Youth Career Launch', 'NTI',
   'https://www.nti.sci.eg/dey/CareerLaunch.html', 'html',
   array['nti.sci.eg'], true, 24, null),
  ('nti-summer-training',
   'المعهد القومي للاتصالات — التدريب الصيفي',
   'NTI — Summer Training', 'NTI / ITIDA',
   'https://www.nti.sci.eg/summertraining/', 'html',
   array['nti.sci.eg'], true, 24, null),
  ('nti-eta',
   'المعهد القومي للاتصالات — أكاديمية المواهب المصرية',
   'NTI — Egyptian Talents Academy', 'NTI',
   'https://www.nti.sci.eg/eta/', 'html',
   array['nti.sci.eg'], true, 24, null)
on conflict (slug) do nothing;

-- DECI already exists (disabled); robots + fetch verified 2026-12-19.
update public.discovery_sources
set enabled = true, frequency_hours = 24, disabled_reason = null,
    updated_at = now()
where slug = 'deci';

-- 2) Official but robots unverified from audit env: disabled pending
--    dry-run. Announcements/press listings at 6h once enabled,
--    program pages daily.
insert into public.discovery_sources
  (slug, name_ar, name_en, provider, url, parser_type,
   allowed_domains, enabled, frequency_hours, disabled_reason)
values
  ('mcit-announcements',
   'وزارة الاتصالات — الإعلانات',
   'MCIT — Announcements', 'MCIT',
   'https://mcit.gov.eg/en/Media_Center/Announcements', 'html',
   array['mcit.gov.eg'], false, 6,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run. mcit-news already enabled every 6h.'),
  ('mcit-ai-capacity',
   'وزارة الاتصالات — بناء القدرات في الذكاء الاصطناعي',
   'MCIT — AI Capacity Building Initiative', 'MCIT',
   'https://mcit.gov.eg/en/Human_Capacity/MCIT/AI_Capacity_Building_Initiative', 'html',
   array['mcit.gov.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run.'),
  ('mcit-graduation-projects',
   'وزارة الاتصالات — دعم مشروعات التخرج (ITAC)',
   'MCIT / ITIDA — Graduation Projects Support (ITAC)', 'MCIT / ITIDA',
   'https://mcit.gov.eg/en/ICT_Industry_Development/Skills_Development_Programs/Graduation_Projects_Support', 'html',
   array['mcit.gov.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run.'),
  ('digilians',
   'مبادرة رواد مصر الرقمية — Digilians',
   'Digilians Initiative', 'MCIT',
   'https://www.digilians.gov.eg/', 'html',
   array['digilians.gov.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run.'),
  ('itida-press-releases',
   'إيتيدا — البيانات الصحفية',
   'ITIDA — Press Releases', 'ITIDA',
   'https://itida.gov.eg/English/PressReleases/Pages/default.aspx', 'html',
   array['itida.gov.eg'], false, 6,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run. itida-summer-training already enabled every 6h.'),
  ('itida-gigs',
   'إيتيدا — برنامج Gigs للعمل الحر',
   'ITIDA — Gigs Freelancing Program', 'ITIDA',
   'https://itida.gov.eg/English/Programs/itida-gigs-freelancing-program/Pages/default.aspx', 'html',
   array['itida.gov.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run.'),
  ('itida-eme',
   'إيتيدا — مصر تصنع الإلكترونيات (EME)',
   'ITIDA — Egypt Makes Electronics Capacity Building', 'ITIDA',
   'https://itida.gov.eg/English/Programs/Capacity-Building-EME-Program/Pages/default.aspx', 'html',
   array['itida.gov.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run.'),
  ('tiec-announcements',
   'مركز الإبداع التكنولوجي — الإعلانات',
   'TIEC — Announcements', 'TIEC',
   'https://tiec.gov.eg/English/Announcements/Pages/default.aspx', 'html',
   array['tiec.gov.eg'], false, 6,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run.'),
  ('tiec-open-programs',
   'مركز الإبداع التكنولوجي — البرامج المفتوحة',
   'TIEC — Open Programs', 'TIEC',
   'https://tiec.gov.eg/English/Events/Pages/Openprogs.aspx', 'html',
   array['tiec.gov.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run.'),
  ('tiec-start-it',
   'مركز الإبداع التكنولوجي — Start IT',
   'TIEC — Start IT Incubation', 'TIEC',
   'https://tiec.gov.eg/English/Programs/Start-IT/Pages/default.aspx', 'html',
   array['tiec.gov.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run.'),
  ('secc-announcements',
   'مركز تقييم واعتماد هندسة البرمجيات — الإعلانات',
   'SECC — Announcements', 'SECC / ITIDA',
   'https://secc.org.eg/english/MediaCenter/Announcements/Pages/default.aspx', 'html',
   array['secc.org.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run. Caution: many SECC trainings are paid/professional; free-confirmation gate applies.'),
  ('iti-academy',
   'معهد تكنولوجيا المعلومات — ITI Academy',
   'ITI Academy', 'ITI',
   'https://academy.iti.gov.eg/', 'html',
   array['academy.iti.gov.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run. Main iti.gov.eg source already enabled.'),
  ('creativa-training',
   'مراكز إبداع مصر الرقمية — التدريب',
   'Creativa Innovation Hubs — Training', 'MCIT / TIEC',
   'https://creativa.gov.eg/offerings-category/training/', 'html',
   array['creativa.gov.eg'], false, 24,
   'HTTP 403 on robots.txt in audit 2026-12-19 and listing looked stale; enable only after successful dry-run.')
on conflict (slug) do nothing;

-- MCIT builders page (migration 202612190004): insert if that file was
-- never run live; DO NOTHING keeps any admin state if it already exists.
insert into public.discovery_sources
  (slug, name_ar, name_en, provider, url, parser_type,
   allowed_domains, enabled, frequency_hours, disabled_reason)
values
  ('mcit-digital-egypt-builders',
   'وزارة الاتصالات — بُناة مصر الرقمية (بناء الإنسان المصري)',
   'MCIT Digital Egypt Builders Initiative', 'MCIT',
   'https://mcit.gov.eg/ar/Human_Capacity/MCIT/Digital_Egypt_Builders_Initiative', 'html',
   array['mcit.gov.eg'], false, 24,
   'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run. DEBI site debi.gov.eg already enabled hourly.')
on conflict (slug) do nothing;

-- 3) Refresh reasons/frequency on still-disabled existing sources.
--    Guarded by enabled=false so an admin enable is never overridden.
update public.discovery_sources
set frequency_hours = 24,
    disabled_reason = 'HTTP 418 on robots.txt in audit 2026-12-19; enable after successful dry-run.',
    updated_at = now()
where slug = 'demi' and enabled = false;

update public.discovery_sources
set frequency_hours = 24,
    disabled_reason = 'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); registration-form page, enable only after successful dry-run.',
    updated_at = now()
where slug = 'basic-ict' and enabled = false;

update public.discovery_sources
set frequency_hours = 24,
    disabled_reason = 'robots.txt unreachable in audit 2026-12-19 (RemoteProtocolError); enable after successful dry-run.',
    updated_at = now()
where slug in ('safe-digital-community', 'tiec-innovegypt')
  and enabled = false;

-- 4) Verification (read-only): MCIT-ecosystem sources and their state.
select slug, provider, enabled, frequency_hours, url
from public.discovery_sources
where slug in (
  'mcit-news', 'mcit-announcements', 'mcit-ai-capacity',
  'mcit-graduation-projects', 'mcit-digital-egypt-builders',
  'digilians', 'depi', 'debi', 'deci', 'demi', 'basic-ict',
  'safe-digital-community', 'iti', 'iti-academy', 'mahara-tech-courses',
  'nti', 'nti-hireready', 'nti-career-launch', 'nti-summer-training',
  'nti-eta', 'itida-summer-training', 'itida-press-releases',
  'itida-gigs', 'itida-eme', 'tiec-innovegypt', 'tiec-announcements',
  'tiec-open-programs', 'tiec-start-it', 'secc-announcements',
  'creativa-training', 'egyptinnovate-challenges', 'egyptinnovate-events'
)
order by enabled desc, slug;
