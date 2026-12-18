-- SUMM «تطبيقات هتساعدك» for every stage (2026-12-18).
-- Adds stage/grades/tracks to university_apps (existing rows stay
-- university), strict per-stage RLS visibility, and seeds verified
-- free helpful apps for youth + secondary. Idempotent; safe to re-run.

alter table public.university_apps
  add column if not exists stage text not null default 'university'
    check (stage in ('youth', 'secondary', 'university')),
  add column if not exists grades text[] not null default '{}',
  add column if not exists tracks text[] not null default '{}';

create or replace function public.university_app_visible_to_me(target public.university_apps)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target.status = 'published'
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('student', 'admin')
        and p.onboarding_completed
        and p.stage::text = target.stage
        and p.grade is not null
        and p.education_system is not null
        and (
          target.stage = 'youth'
          or p.track is not null
        )
        and (
          case
            when target.stage = 'university' then
              (cardinality(target.university_years) = 0 or p.grade = any(target.university_years))
              and (cardinality(target.faculties) = 0 or p.track = any(target.faculties))
            else
              (cardinality(target.grades) = 0 or p.grade = any(target.grades))
              and (
                target.stage = 'youth'
                or cardinality(target.tracks) = 0
                or p.track = any(target.tracks)
              )
          end
        )
        and (cardinality(target.education_systems) = 0 or p.education_system = any(target.education_systems))
    );
$$;

insert into public.university_apps (
  slug, name, provider, summary, description, category,
  website_url, registration_url, android_url, pricing_model,
  grades, stage, registration_steps, requirements,
  source_url, verified, last_verified_at, status, sort_order
) values
  ('ekb-students-youth', 'بنك المعرفة المصري EKB', 'بنك المعرفة المصري', 'مكتبة رقمية ضخمة: مناهج وموسوعات وفيديوهات ومصادر علمية مجانًا للمصريين.', 'مكتبة رقمية ضخمة: مناهج وموسوعات وفيديوهات ومصادر علمية مجانًا للمصريين.',
   'learning', 'https://www.ekb.eg/ar/home', 'https://www.ekb.eg/ar/home', null, 'free', array['primary_1','primary_2','primary_3','primary_4','primary_5','primary_6','preparatory_1','preparatory_2','preparatory_3']::text[], 'youth',
   '["افتح بنك المعرفة واختار إنشاء حساب", "اختار بوابة الطلاب والمعلمين", "ادخل بياناتك وفعّل الحساب"]'::jsonb, array['الاسم والبريد الإلكتروني','رقم موبايل','الرقم القومي وتاريخ الميلاد']::text[], 'https://www.cairo.gov.eg/ar/more/knowledge-bank/', true, now(), 'published', 20),
  ('ekb-students-secondary', 'بنك المعرفة المصري EKB', 'بنك المعرفة المصري', 'مكتبة رقمية ضخمة: مناهج وموسوعات وفيديوهات ومصادر علمية مجانًا للمصريين.', 'مكتبة رقمية ضخمة: مناهج وموسوعات وفيديوهات ومصادر علمية مجانًا للمصريين.',
   'learning', 'https://www.ekb.eg/ar/home', 'https://www.ekb.eg/ar/home', null, 'free', array['secondary_1','secondary_2','secondary_3']::text[], 'secondary',
   '["افتح بنك المعرفة واختار إنشاء حساب", "اختار بوابة الطلاب والمعلمين", "ادخل بياناتك وفعّل الحساب"]'::jsonb, array['الاسم والبريد الإلكتروني','رقم موبايل','الرقم القومي وتاريخ الميلاد']::text[], 'https://www.cairo.gov.eg/ar/more/knowledge-bank/', true, now(), 'published', 30),
  ('madrasetna-plus-youth', 'تطبيق مدرستنا بلس', 'وزارة التربية والتعليم', 'محتوى قنوات مدرستنا وشرح المناهج والمراجعات والنماذج الاسترشادية في تطبيق واحد.', 'محتوى قنوات مدرستنا وشرح المناهج والمراجعات والنماذج الاسترشادية في تطبيق واحد.',
   'learning', null, null, 'https://play.google.com/store/apps/details?id=com.appenza.VOD&hl=en_US&gl=US', 'free', array['primary_1','primary_2','primary_3','primary_4','primary_5','primary_6','preparatory_1','preparatory_2','preparatory_3']::text[], 'youth',
   '["نزّل التطبيق من متجر جوجل بلاي", "سجّل برقم التليفون وادخل كود التفعيل", "اختار اللغة والصف الدراسي"]'::jsonb, array['رقم موبايل','موبايل أندرويد']::text[], 'https://moe.gov.eg/what-s-on/news/cairo-ict/', true, now(), 'published', 40),
  ('madrasetna-plus-secondary', 'تطبيق مدرستنا بلس', 'وزارة التربية والتعليم', 'محتوى قنوات مدرستنا وشرح المناهج والمراجعات والنماذج الاسترشادية في تطبيق واحد.', 'محتوى قنوات مدرستنا وشرح المناهج والمراجعات والنماذج الاسترشادية في تطبيق واحد.',
   'learning', null, null, 'https://play.google.com/store/apps/details?id=com.appenza.VOD&hl=en_US&gl=US', 'free', array['secondary_1','secondary_2','secondary_3']::text[], 'secondary',
   '["نزّل التطبيق من متجر جوجل بلاي", "سجّل برقم التليفون وادخل كود التفعيل", "اختار اللغة والصف الدراسي"]'::jsonb, array['رقم موبايل','موبايل أندرويد']::text[], 'https://moe.gov.eg/what-s-on/news/cairo-ict/', true, now(), 'published', 50),
  ('moe-elearning-youth', 'منصة التعليم الإلكتروني', 'وزارة التربية والتعليم', 'مواد تعليمية وتقييمات أسبوعية وأداءات صفية ومنزلية حسب الصف والمادة.', 'مواد تعليمية وتقييمات أسبوعية وأداءات صفية ومنزلية حسب الصف والمادة.',
   'learning', 'https://moe.gov.eg/elearningenterypage/e-learning/', 'https://moe.gov.eg/elearningenterypage/e-learning/', null, 'free', array['primary_1','primary_2','primary_3','primary_4','primary_5','primary_6','preparatory_1','preparatory_2','preparatory_3']::text[], 'youth',
   '["افتح رابط المنصة", "اختار المرحلة ثم الصف ثم الفصل الدراسي", "اختار المادة وقسم التقييمات"]'::jsonb, array['بدون حساب للتصفح والتحميل']::text[], 'https://www.almasryalyoum.com/news/details/4377810', true, now(), 'published', 60),
  ('moe-elearning-secondary', 'منصة التعليم الإلكتروني', 'وزارة التربية والتعليم', 'مواد تعليمية وتقييمات أسبوعية وأداءات صفية ومنزلية حسب الصف والمادة.', 'مواد تعليمية وتقييمات أسبوعية وأداءات صفية ومنزلية حسب الصف والمادة.',
   'learning', 'https://moe.gov.eg/elearningenterypage/e-learning/', 'https://moe.gov.eg/elearningenterypage/e-learning/', null, 'free', array['secondary_1','secondary_2','secondary_3']::text[], 'secondary',
   '["افتح رابط المنصة", "اختار المرحلة ثم الصف ثم الفصل الدراسي", "اختار المادة وقسم التقييمات"]'::jsonb, array['بدون حساب للتصفح والتحميل']::text[], 'https://www.almasryalyoum.com/news/details/4377810', true, now(), 'published', 70),
  ('zaker-ekb-youth', 'المكتبة الرقمية «ذاكر»', 'بنك المعرفة المصري', 'شرح المناهج بفيديو وصور ووسائط متعددة وقواميس، من رياض أطفال حتى الثانوية.', 'شرح المناهج بفيديو وصور ووسائط متعددة وقواميس، من رياض أطفال حتى الثانوية.',
   'learning', 'https://study.ekb.eg/', 'https://study.ekb.eg/', null, 'free', array['primary_1','primary_2','primary_3','primary_4','primary_5','primary_6','preparatory_1','preparatory_2','preparatory_3']::text[], 'youth',
   '["افتح منصة ذاكر", "اضغط «ذاكر الآن»", "اختار المادة والصف والدرس"]'::jsonb, array['بدون حساب أو كلمة سر','موبايل أو كمبيوتر']::text[], 'https://www.alwafd.news/print.aspx?id=5104647', true, now(), 'published', 80),
  ('zaker-ekb-secondary', 'المكتبة الرقمية «ذاكر»', 'بنك المعرفة المصري', 'شرح المناهج بفيديو وصور ووسائط متعددة وقواميس، من رياض أطفال حتى الثانوية.', 'شرح المناهج بفيديو وصور ووسائط متعددة وقواميس، من رياض أطفال حتى الثانوية.',
   'learning', 'https://study.ekb.eg/', 'https://study.ekb.eg/', null, 'free', array['secondary_1','secondary_2','secondary_3']::text[], 'secondary',
   '["افتح منصة ذاكر", "اضغط «ذاكر الآن»", "اختار المادة والصف والدرس"]'::jsonb, array['بدون حساب أو كلمة سر','موبايل أو كمبيوتر']::text[], 'https://www.alwafd.news/print.aspx?id=5104647', true, now(), 'published', 90),
  ('moe-stream-youth', 'منصة البث المباشر للحصص الافتراضية', 'وزارة التربية والتعليم', 'حصص بث مباشر ومراجعات نهائية تفاعلية مع معلمين خبراء.', 'حصص بث مباشر ومراجعات نهائية تفاعلية مع معلمين خبراء.',
   'learning', 'https://stream.moe.gov.eg/', 'https://stream.moe.gov.eg/', null, 'free', array['preparatory_3']::text[], 'youth',
   '["افتح منصة البث المباشر", "اختار المرحلة والصف", "شوف جدول البث واحضر الحصة في معادها"]'::jsonb, array['بدون تسجيل','الالتزام بمواعيد الجدول المعلن']::text[], 'https://www.almasryalyoum.com/news/details/2342216', true, now(), 'published', 100),
  ('moe-stream-secondary', 'منصة البث المباشر للحصص الافتراضية', 'وزارة التربية والتعليم', 'حصص بث مباشر ومراجعات نهائية تفاعلية مع معلمين خبراء.', 'حصص بث مباشر ومراجعات نهائية تفاعلية مع معلمين خبراء.',
   'learning', 'https://stream.moe.gov.eg/', 'https://stream.moe.gov.eg/', null, 'free', array['secondary_1','secondary_2','secondary_3']::text[], 'secondary',
   '["افتح منصة البث المباشر", "اختار المرحلة والصف", "شوف جدول البث واحضر الحصة في معادها"]'::jsonb, array['بدون تسجيل','الالتزام بمواعيد الجدول المعلن']::text[], 'https://www.almasryalyoum.com/news/details/2342216', true, now(), 'published', 110),
  ('edraak-k12-youth', 'إدراك — التعلم المدرسي', 'مؤسسة الملكة رانيا', 'دروس فيديو وتمارين بالعربية حسب الصف والمادة، مجانًا بالكامل.', 'دروس فيديو وتمارين بالعربية حسب الصف والمادة، مجانًا بالكامل.',
   'learning', 'https://edraak.org/k12/', 'https://edraak.org/k12/', null, 'free', array['primary_1','primary_2','primary_3','primary_4','primary_5','primary_6','preparatory_1','preparatory_2','preparatory_3']::text[], 'youth',
   '["اعمل حساب مجاني على إدراك", "فعّل بريدك الإلكتروني", "اختار الصف والمادة وابدأ"]'::jsonb, array['بريد إلكتروني','جهاز متصل بالإنترنت']::text[], 'https://edraak.org/k12/', true, now(), 'published', 120),
  ('edraak-k12-secondary', 'إدراك — التعلم المدرسي', 'مؤسسة الملكة رانيا', 'دروس فيديو وتمارين بالعربية حسب الصف والمادة، مجانًا بالكامل.', 'دروس فيديو وتمارين بالعربية حسب الصف والمادة، مجانًا بالكامل.',
   'learning', 'https://edraak.org/k12/', 'https://edraak.org/k12/', null, 'free', array['secondary_1','secondary_2','secondary_3']::text[], 'secondary',
   '["اعمل حساب مجاني على إدراك", "فعّل بريدك الإلكتروني", "اختار الصف والمادة وابدأ"]'::jsonb, array['بريد إلكتروني','جهاز متصل بالإنترنت']::text[], 'https://edraak.org/k12/', true, now(), 'published', 130),
  ('khan-academy-youth', 'Khan Academy — خان أكاديمي', 'Khan Academy', 'فيديوهات قصيرة وتمارين تفاعلية متدرجة في الرياضيات والعلوم وغيرها، مجانًا.', 'فيديوهات قصيرة وتمارين تفاعلية متدرجة في الرياضيات والعلوم وغيرها، مجانًا.',
   'learning', 'https://www.khanacademy.org/?hl=en', 'https://www.khanacademy.org/?hl=en', null, 'free', array['primary_1','primary_2','primary_3','primary_4','primary_5','primary_6','preparatory_1','preparatory_2','preparatory_3']::text[], 'youth',
   '["افتح خان أكاديمي وابدأ من غير حساب", "أو اعمل حساب مجاني لحفظ تقدمك", "اختار المادة أو المهارة"]'::jsonb, array['بدون متطلبات','النسخة العربية تغطيتها جزئية والإنجليزية أكمل']::text[], 'https://mokhames.com/en/articles/khan-academy/', true, now(), 'published', 140),
  ('khan-academy-secondary', 'Khan Academy — خان أكاديمي', 'Khan Academy', 'فيديوهات قصيرة وتمارين تفاعلية متدرجة في الرياضيات والعلوم وغيرها، مجانًا.', 'فيديوهات قصيرة وتمارين تفاعلية متدرجة في الرياضيات والعلوم وغيرها، مجانًا.',
   'learning', 'https://www.khanacademy.org/?hl=en', 'https://www.khanacademy.org/?hl=en', null, 'free', array['secondary_1','secondary_2','secondary_3']::text[], 'secondary',
   '["افتح خان أكاديمي وابدأ من غير حساب", "أو اعمل حساب مجاني لحفظ تقدمك", "اختار المادة أو المهارة"]'::jsonb, array['بدون متطلبات','النسخة العربية تغطيتها جزئية والإنجليزية أكمل']::text[], 'https://mokhames.com/en/articles/khan-academy/', true, now(), 'published', 150),
  ('ekb-lms-secondary', 'منصة إدارة التعلم LMS', 'وزارة التربية والتعليم / بنك المعرفة', 'محتوى رقمي تفاعلي مرتبط بالمنهج: نصوص وفيديو وتمارين بتصحيح فوري.', 'محتوى رقمي تفاعلي مرتبط بالمنهج: نصوص وفيديو وتمارين بتصحيح فوري.',
   'learning', 'https://lms.ekb.eg/', 'https://lms.ekb.eg/', null, 'free', array['secondary_1','secondary_2','secondary_3']::text[], 'secondary',
   '["سجّل دخولك بحساب بنك المعرفة المصري", "افتح منصة LMS", "اختار المادة والدرس"]'::jsonb, array['حساب طالب ببنك المعرفة المصري']::text[], 'https://www.elbalad.news/News/NewsPrint/5020988', true, now(), 'published', 160),
  ('rwaq-secondary', 'رواق', 'منصة رواق', 'مواد أكاديمية عربية مفتوحة بمحاضرات قصيرة وتمارين، مجانًا — إثراء ومهارات.', 'مواد أكاديمية عربية مفتوحة بمحاضرات قصيرة وتمارين، مجانًا — إثراء ومهارات.',
   'learning', 'https://rwaq.org/about/', 'https://rwaq.org/about/', null, 'free', array['secondary_1','secondary_2','secondary_3']::text[], 'secondary',
   '["اعمل حساب مجاني على رواق", "تصفح المواد", "انضم للدورة اللي تعجبك"]'::jsonb, array['بريد إلكتروني','محتوى إثرائي مش مناهج مدرسية مصرية']::text[], 'https://rwaq.org/about/', true, now(), 'published', 170)
on conflict (slug) do update set
  name = excluded.name,
  provider = excluded.provider,
  summary = excluded.summary,
  description = excluded.description,
  category = excluded.category,
  website_url = excluded.website_url,
  registration_url = excluded.registration_url,
  android_url = excluded.android_url,
  pricing_model = excluded.pricing_model,
  grades = excluded.grades,
  stage = excluded.stage,
  registration_steps = excluded.registration_steps,
  requirements = excluded.requirements,
  source_url = excluded.source_url,
  verified = excluded.verified,
  last_verified_at = excluded.last_verified_at,
  status = excluded.status,
  sort_order = excluded.sort_order,
  updated_at = now();
