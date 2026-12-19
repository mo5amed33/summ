-- SUMM discovery news sources (2026-12-19). Idempotent.
-- Egyptian news sites requested by Mohamed to surface trainings.
-- ALL start DISABLED pending named-source dry-run + admin review.
-- Robots fetch 2026-12-19: youm7/cairo24/masrawy HTTP 200;
-- almasryalyoum/elwatannews/shorouknews HTTP 403; ahram disconnected.
-- Never bypass robots/403/CAPTCHA/login. News is secondary evidence:
-- publish only after verifying official source, explicit free status,
-- deadline, application link, exact stage/grade/track eligibility.
insert into public.discovery_sources
  (slug, name_ar, name_en, provider, url, parser_type,
   allowed_domains, enabled, frequency_hours, disabled_reason)
values
  ('youm7-news','اليوم السابع','Youm7','Youm7','https://www.youm7.com/','html',array['youm7.com'],false,24,'News source added 2026-12-19; robots.txt HTTP 200 in audit, enable only after named dry-run and official-source verification gate.'),
  ('cairo24-news','القاهرة 24','Cairo24','Cairo24','https://www.cairo24.com/','html',array['cairo24.com'],false,24,'News source added 2026-12-19; robots.txt HTTP 200 in audit, enable only after named dry-run and official-source verification gate.'),
  ('masrawy-news','مصراوي','Masrawy','Masrawy','https://www.masrawy.com/','html',array['masrawy.com'],false,24,'News source added 2026-12-19; robots.txt HTTP 200 in audit, enable only after named dry-run and official-source verification gate.'),
  ('almasryalyoum-news','المصري اليوم','Al-Masry Al-Youm','Al-Masry Al-Youm','https://www.almasryalyoum.com/','html',array['almasryalyoum.com'],false,24,'News source added 2026-12-19; robots.txt HTTP 403 in audit - keep disabled unless dry-run from runner passes robots.'),
  ('elwatan-news','الوطن','El Watan News','El Watan','https://www.elwatannews.com/','html',array['elwatannews.com'],false,24,'News source added 2026-12-19; robots.txt HTTP 403 in audit - keep disabled unless dry-run from runner passes robots.'),
  ('shorouk-news','الشروق','Shorouk News','Shorouk','https://www.shorouknews.com/','html',array['shorouknews.com'],false,24,'News source added 2026-12-19; robots.txt HTTP 403 in audit - keep disabled unless dry-run from runner passes robots.'),
  ('ahram-news','الأهرام','Al-Ahram','Al-Ahram','https://www.ahram.org.eg/','html',array['ahram.org.eg'],false,24,'News source added 2026-12-19; robots.txt unreachable in audit - keep disabled unless dry-run from runner passes robots.')
on conflict (slug) do nothing;

select slug, enabled, frequency_hours, url
from public.discovery_sources
where slug in ('youm7-news','cairo24-news','masrawy-news','almasryalyoum-news','elwatan-news','shorouk-news','ahram-news')
order by slug;
