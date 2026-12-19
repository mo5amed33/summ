# SUMM Coverage Gap Report — measurable from seed SQL (2026-12-19)

No invented content: every number below is a recount of seed SQL in
`supabase/migrations/` + `~/workspace/your_files/*.sql` (quote/array-aware
parser; duplicate slugs de-duplicated last-write-wins). Live DB may differ
(DB-1/DB-2 unresolved) — run `your_files/SUMM-phase2-diagnostics.sql`
before treating any count as live. Opportunities have **no seed inserts**
in migrations or your_files, so opportunity coverage per faculty/stage
cannot be measured from SQL and is excluded, not estimated.

## Seed inventory (published rows)

| Directory | Youth | Secondary | University | Total |
|---|---|---|---|---|
| Helpful apps (`university_apps`) | 8 | 15 | 34 | 57 |
| Ministry apps, before 202612190006 | 11 | 28 | 35 | 74 |
| Ministry apps, after 202612190006 archives 4 | 9 | 26 | 35 | 70 |

85 of these directory rows (44 ministry + 30 research helpful + 11 upload2
helpful) exist only in your_files seed files, not in migrations (DB-3).

## University faculties (helpful apps, 34 published)

27/34 rows are generic (empty `tracks`/`faculties` = every faculty);
only **7 rows are faculty-specific**, covering 8 of 20 faculties.
**12/20 faculties have zero faculty-specific rows.** Year restriction is
almost absent: 1/34 rows (`fulbright-egypt-university`, year_4+).
Categories: learning 15, scholarships 5, entrepreneurship 4, design 3,
productivity 3, research 2, student_service 1, career 1 — no
health/finance/transport/communication rows at university stage.

| Faculty | Faculty-specific rows | Visible to a year_1 student* |
|---|---|---|
| engineering | 4 | 30 |
| pharmacy | 3 | 29 |
| computer_science | 2 | 28 |
| science | 2 | 28 |
| medicine | 1 | 27 |
| dentistry | 1 | 27 |
| nursing | 1 | 27 |
| veterinary_medicine | 1 | 27 |
| agriculture | 0 | 26 |
| commerce_business | 0 | 26 |
| economics_political_science | 0 | 26 |
| law | 0 | 26 |
| arts | 0 | 26 |
| education | 0 | 26 |
| languages_translation | 0 | 26 |
| media | 0 | 26 |
| fine_applied_arts | 0 | 26 |
| tourism_hotels | 0 | 26 |
| physical_education | 0 | 26 |
| other_college | 0 | 26 |

\* Strict visibility (published, stage, year, faculty, system; empty =
all within stage). The 26-row floor is the generic set minus the
year-restricted row, so the *visible* gap looks small (26 vs 30) while
the *relevance* gap is the real one: a law/agriculture/media student
sees zero rows chosen for their faculty. The 7 specific rows are
`who-academy-university` (6 health/science faculties),
`epsf-university` + `ipsf-university` (pharmacy),
`siemens-sce-university`, `schneider-university-university`,
`ieee-university`, `matlab-onramp-university` (engineering/CS/science).

Discovery balance sources for the zero faculties exist but are all
**disabled pending dry-run** (migration 202612190006, weekly):
`fra-financial-literacy` (commerce/economics), `egtap-tourism-training`
(tourism/arts), `moa-agriculture` (agriculture/veterinary),
`unicef-egypt-adolescent` (youth/secondary). `ebi-training-employment`
must stay disabled (paid, 950 EGP per audit). No balance source exists
yet for law, education, languages_translation, media,
fine_applied_arts, physical_education, or other_college.

Measurable target: ≥1 verified faculty-specific helpful row for each of
the 12 zero faculties (12 rows), then ≥2 for the 4 single-row health
faculties. Each row needs a real source URL + verification date before
publishing (admin rule); this report names no candidate apps.

## Youth (helpful 8 + ministry 9 post-190006)

- Helpful: **8/8 category `learning`** — no student_service, health,
  sports, arts, or communication rows. 0 track-restricted (correct:
  youth has no track), 0 system-restricted.
- Grade visibility (helpful): nursery/pre_kg/kg1/kg2 see **1 row**
  (`openstax-youth`, only because its seed grades are empty — the
  pre-202612190006 leak; after that fix restricts it to preparatory,
  nursery–KG see **0**). primary_1–6 and preparatory_1–2 see 7
  (6 after the OpenStax fix), preparatory_3 sees 8.
- Ministry youth (9 post-190006): learning 4, government_service 2,
  other 3; **0/9 grade-, system-, or track-restricted**, so every
  youth grade including nursery sees all 9 — breadth without
  age targeting.
- Gap: early-years (nursery–KG) have no intentional coverage in either
  directory; youth non-learning categories are ministry-only.

## Secondary (helpful 15 + ministry 26 post-190006)

- Helpful: learning 12/15, design 1, scholarships 1, entrepreneurship 1.
  **0/15 track-restricted and 0/15 system-restricted**, and all 15 list
  all three grades — every secondary student (general/STEM/technical/
  azhari/international, any track) sees the identical 15 rows.
- Ministry secondary (26): government_service 11, learning 5, other 5,
  admissions 2, research 2, youth_programs 1; only 1 grade-restricted
  (`university-admissions-tansik-secondary`, secondary_3) and 2
  system-restricted rows, 0 track-restricted.
- Gap: no secondary row in either directory is targeted by track, so
  technical/STEM/azhari/baccalaureate students get no track-specific
  directory content; category coverage outside learning/government
  service is 3 helpful rows total.

## Priorities (measurable, in order)

1. Confirm live counts first (diagnostics SQL; DB-1 delta −12, DB-2
   38 vs 30) — seed coverage ≠ live coverage until then.
2. Dry-run the 4 disabled balance sources (named-source workflow
   dry-run) and enable only robots-passing ones; keep EBI disabled.
3. Add verified faculty-specific helpful rows for the 12 zero
   faculties (target above), sourced per row — none invented here.
4. Decide early-years youth scope explicitly: either seed verified
   nursery–KG rows or accept 0 and make sure no empty-grades row
   leaks there (202612190006 OpenStax fix is the current guard).
5. Add track/system targeting to at least the secondary rows where
   the provider itself restricts eligibility, instead of empty =
   everyone; measure as track-restricted count moving off 0/41
   (helpful + ministry secondary).

## Addendum 2026-12-19 — candidate sources for the zero faculties

Research only; nothing live/published. Migration
`202612190010_discovery_coverage_sources.sql` (copy:
`your_files/SUMM-discovery-coverage-sources.sql`) seeds 9 further
**disabled, weekly** sources with evidence in
`your_files/SUMM-coverage-sources-2026-12-19.md`:
`nct-translation` (languages_translation/arts),
`cdf-cultural-development` + `aoa-arts-academy`
(fine_applied_arts/arts/media), `gocp-competitions`
(arts/education/youth/secondary), `ckp-young-creator`
(youth/secondary 5–18 incl. technical), `bibalex-young-people`
(youth/secondary 12–16, Alexandria, membership gate),
`nchr-human-rights` (law/economics_political_science/education/media),
`maspero-media` (media; free unverified — keep disabled unless
explicitly free student calls appear), `stdf-open-grants`
(science/agriculture/other_college graduate research, PI gate).
Robots.txt contents were not directly verifiable in that session
(public fetch only, no bypass); enabling requires a named-source
dry-run passing the fail-closed robots check plus listing-page and
explicit-free/eligibility review. Still no verified free source for
education (PAT is paid/staff) or physical_education (EMYS remains
the sports source); EKB is a helpful-apps candidate, not discovery.
