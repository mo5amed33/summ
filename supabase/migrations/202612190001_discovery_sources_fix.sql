-- SUMM discovery sources fix (2026-12-19, robots audited with SUMM fetcher)
-- Idempotent. Only discovery_sources touched; nothing published.
-- Audit: mohesr/emys/iti/mahara/nti/depi/debi/hireready/mehany/trmom/ibm/pvtd
--        fulbright/amideast/emro/injazegypt/isf = robots-safe.
--        moe = HTTP 403 on robots.txt. mcit/itida/tiec/epsf/daad =
--        connection protocol errors from audit env (may work on GitHub runner).
--        who.int/news-room = blocked by robots.txt -> replaced by WHO EMRO.

insert into public.discovery_sources
  (slug,name_ar,name_en,provider,url,parser_type,allowed_domains,enabled,frequency_hours,disabled_reason)
values
('fulbright-egypt','فولبرايت مصر','Fulbright Egypt','Fulbright','https://fulbright-egypt.org/','html',array['fulbright-egypt.org'],true,6,null),
('amideast-egypt','أميديست مصر','AMIDEAST Egypt','AMIDEAST','https://www.amideast.org/egypt','html',array['amideast.org'],true,6,null),
('injaz-egypt','إنجاز مصر','INJAZ Egypt','INJAZ','https://injazegypt.org/','html',array['injazegypt.org','injaz-egypt.org'],true,6,null),
('who-emro-fellowships','منظمة الصحة العالمية — زمالات إقليم شرق المتوسط','WHO EMRO Fellowships','WHO EMRO','https://www.emro.who.int/uhc-health-systems/fellowships/','html',array['emro.who.int'],true,24,null),
('epsf','الاتحاد المصري لطلاب الصيدلة','EPSF','EPSF','https://epsf.org.eg/','html',array['epsf.org.eg'],false,24,'robots.txt unreachable in audit (connection error); enable after successful dry-run'),
('daad-egypt','DAAD مصر','DAAD Egypt','DAAD','https://www.daad.eg/en/','html',array['daad.eg'],false,24,'robots.txt unreachable in audit (connection error); enable after successful dry-run')
on conflict (slug) do update set
  name_ar=excluded.name_ar, name_en=excluded.name_en, provider=excluded.provider,
  url=excluded.url, parser_type=excluded.parser_type,
  allowed_domains=excluded.allowed_domains, enabled=excluded.enabled,
  frequency_hours=excluded.frequency_hours, disabled_reason=excluded.disabled_reason,
  updated_at=now();

-- WHO global news-room is robots-blocked; superseded by who-emro-fellowships
update public.discovery_sources
set enabled=false, disabled_reason='Blocked by robots.txt; replaced by who-emro-fellowships', updated_at=now()
where slug='who-academy';

-- MOE returns HTTP 403 for robots.txt: stop hammering it hourly
update public.discovery_sources
set enabled=false, frequency_hours=24,
    disabled_reason='HTTP 403 on robots.txt in audit 2026-12-19; re-enable after successful dry-run',
    updated_at=now()
where slug='moe-news';

-- MCIT / ITIDA: connection errors in audit; keep enabled (GitHub runner may
-- reach them) but back off from hourly to every 6 hours to cut failed load
update public.discovery_sources
set frequency_hours=6, updated_at=now()
where slug in ('mcit-news','itida-summer-training');

-- ISF robots-safe in audit; enable at daily frequency
update public.discovery_sources
set enabled=true, frequency_hours=24, disabled_reason=null, updated_at=now()
where slug='isf';
