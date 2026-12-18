export type Stage = "youth" | "secondary" | "university";

export type Option = {
  value: string;
  label: string;
};

export type Segment = {
  stage: Stage | "";
  grade: string;
  educationSystem: string;
  track: string;
};

export const emptySegment: Segment = {
  stage: "",
  grade: "",
  educationSystem: "",
  track: "",
};

export const stageOptions: Option[] = [
  { value: "youth", label: "النشء" },
  { value: "secondary", label: "الثانوي" },
  { value: "university", label: "الجامعة والخريجون" },
];

const youthGrades: Option[] = [
  { value: "nursery", label: "حضانة" },
  { value: "pre_kg", label: "تمهيدي / Pre-KG" },
  { value: "kg1", label: "KG1" },
  { value: "kg2", label: "KG2" },
  { value: "primary_1", label: "الصف الأول الابتدائي" },
  { value: "primary_2", label: "الصف الثاني الابتدائي" },
  { value: "primary_3", label: "الصف الثالث الابتدائي" },
  { value: "primary_4", label: "الصف الرابع الابتدائي" },
  { value: "primary_5", label: "الصف الخامس الابتدائي" },
  { value: "primary_6", label: "الصف السادس الابتدائي" },
  { value: "preparatory_1", label: "الصف الأول الإعدادي" },
  { value: "preparatory_2", label: "الصف الثاني الإعدادي" },
  { value: "preparatory_3", label: "الصف الثالث الإعدادي" },
];

const secondaryGrades: Option[] = [
  { value: "secondary_1", label: "الصف الأول الثانوي" },
  { value: "secondary_2", label: "الصف الثاني الثانوي" },
  { value: "secondary_3", label: "الصف الثالث الثانوي" },
];

const universityGrades: Option[] = [
  { value: "year_1", label: "السنة الأولى" },
  { value: "year_2", label: "السنة الثانية" },
  { value: "year_3", label: "السنة الثالثة" },
  { value: "year_4", label: "السنة الرابعة" },
  { value: "year_5", label: "السنة الخامسة" },
  { value: "year_6", label: "السنة السادسة" },
  { value: "graduate", label: "خريج" },
];

export const gradeOptions: Record<Stage, Option[]> = {
  youth: youthGrades,
  secondary: secondaryGrades,
  university: universityGrades,
};

const youthSystems: Option[] = [
  { value: "government_arabic", label: "حكومي عربي" },
  { value: "official_languages", label: "رسمي لغات" },
  { value: "distinguished_official_languages", label: "رسمي متميز لغات" },
  { value: "private_arabic", label: "خاص عربي" },
  { value: "private_languages", label: "خاص لغات / قومي" },
  { value: "national_arabic", label: "قومي عربي" },
  { value: "national_languages", label: "قومي لغات" },
  { value: "egyptian_japanese", label: "المدرسة المصرية اليابانية" },
  { value: "nile_schools", label: "مدارس النيل" },
  { value: "government_international_ips", label: "حكومي دولي IPS" },
  { value: "government_international_eis", label: "حكومي دولي EIS" },
  { value: "azhari_ordinary", label: "أزهري عادي" },
  { value: "azhari_model", label: "أزهري نموذجي" },
  { value: "azhari_private", label: "أزهري خاص" },
  { value: "azhari_languages", label: "أزهري لغات" },
  { value: "quran_readings_institutes", label: "معاهد القراءات" },
  { value: "ig", label: "IG" },
  { value: "american", label: "أمريكي" },
  { value: "ib", label: "IB" },
  { value: "french", label: "فرنسي" },
  { value: "german", label: "ألماني" },
  { value: "italian", label: "إيطالي" },
  { value: "canadian_other_international", label: "كندي / دولي آخر" },
  { value: "special_education_inclusion", label: "تربية خاصة / دمج" },
];

const secondarySystems: Option[] = [
  { value: "general", label: "ثانوي عام" },
  { value: "egyptian_baccalaureate", label: "البكالوريا المصرية" },
  { value: "stem", label: "STEM" },
  { value: "azhari", label: "أزهري" },
  { value: "technical", label: "فني" },
  { value: "applied_technology", label: "تكنولوجيا تطبيقية" },
  { value: "dual_education", label: "تعليم وتدريب مزدوج" },
  { value: "international", label: "دولي" },
  { value: "nile_schools", label: "مدارس النيل" },
  { value: "military", label: "عسكري" },
  { value: "sports", label: "رياضي / متفوقون رياضيًا" },
];

const universitySystems: Option[] = [
  { value: "public_university", label: "جامعة حكومية" },
  { value: "private_university", label: "جامعة خاصة" },
  { value: "national_university", label: "جامعة أهلية" },
  { value: "technological_university", label: "جامعة تكنولوجية" },
  { value: "azhar_university", label: "جامعة الأزهر" },
  { value: "foreign_branch", label: "فرع جامعة أجنبية" },
  { value: "higher_institute", label: "معهد عالٍ" },
  { value: "academy", label: "أكاديمية" },
];

export const educationSystemOptions: Record<Stage, Option[]> = {
  youth: youthSystems,
  secondary: secondarySystems,
  university: universitySystems,
};

const secondaryTracks: Record<string, Option[]> = {
  general: [
    { value: "general_science", label: "علمي علوم" },
    { value: "general_math", label: "علمي رياضة" },
    { value: "general_literary", label: "أدبي" },
    { value: "general_not_yet_chosen", label: "لسه ما اخترتش الشعبة" },
  ],
  egyptian_baccalaureate: [
    { value: "baccalaureate_medicine_life_sciences", label: "الطب وعلوم الحياة" },
    { value: "baccalaureate_engineering_computer_science", label: "الهندسة وعلوم الحاسب" },
    { value: "baccalaureate_business", label: "الأعمال" },
    { value: "baccalaureate_arts_literature", label: "الآداب والفنون" },
  ],
  stem: [{ value: "stem", label: "STEM" }],
  azhari: [
    { value: "azhari_science", label: "أزهري علمي" },
    { value: "azhari_literary", label: "أزهري أدبي" },
  ],
  technical: [
    { value: "technical_industrial", label: "صناعي" },
    { value: "technical_commercial", label: "تجاري" },
    { value: "technical_agricultural", label: "زراعي" },
    { value: "technical_hotel", label: "فندقي" },
    { value: "technical_nursing", label: "تمريض" },
  ],
  applied_technology: [
    { value: "applied_technology", label: "تكنولوجيا تطبيقية" },
  ],
  dual_education: [
    { value: "dual_education_training", label: "تعليم وتدريب مزدوج" },
  ],
  international: [
    { value: "ig", label: "IG" },
    { value: "american_diploma", label: "الدبلومة الأمريكية" },
    { value: "ib", label: "IB" },
    { value: "french", label: "فرنسي" },
    { value: "german", label: "ألماني" },
    { value: "italian", label: "إيطالي" },
    { value: "canadian_other_international", label: "كندي / دولي آخر" },
  ],
  nile_schools: [{ value: "nile_schools", label: "مدارس النيل" }],
  military: [
    { value: "military_aviation", label: "طيران عسكري" },
    { value: "military_nursing", label: "تمريض عسكري" },
  ],
  sports: [{ value: "sports_outstanding_athletes", label: "رياضي / متفوقون رياضيًا" }],
};

const universityTracks: Option[] = [
  { value: "medicine", label: "طب" },
  { value: "dentistry", label: "طب أسنان" },
  { value: "pharmacy", label: "صيدلة" },
  { value: "nursing", label: "تمريض" },
  { value: "veterinary_medicine", label: "طب بيطري" },
  { value: "engineering", label: "هندسة" },
  { value: "computer_science", label: "حاسبات ومعلومات / ذكاء اصطناعي" },
  { value: "science", label: "علوم" },
  { value: "agriculture", label: "زراعة" },
  { value: "commerce_business", label: "تجارة / إدارة أعمال" },
  { value: "economics_political_science", label: "اقتصاد وعلوم سياسية" },
  { value: "law", label: "حقوق" },
  { value: "arts", label: "آداب" },
  { value: "education", label: "تربية" },
  { value: "languages_translation", label: "لغات وترجمة / ألسن" },
  { value: "media", label: "إعلام" },
  { value: "fine_applied_arts", label: "فنون جميلة / تطبيقية" },
  { value: "tourism_hotels", label: "سياحة وفنادق" },
  { value: "physical_education", label: "تربية رياضية" },
  { value: "other_college", label: "كلية أخرى" },
];

export function trackOptions(segment: Segment): Option[] {
  if (segment.stage === "secondary") {
    return secondaryTracks[segment.educationSystem] ?? [];
  }
  if (segment.stage === "university") return universityTracks;
  return [];
}

export function trackRequired(stage: Stage | "") {
  return stage === "secondary" || stage === "university";
}

export function isSegmentComplete(segment: Segment) {
  if (!segment.stage || !segment.grade || !segment.educationSystem) {
    return false;
  }
  // Study/university data is mandatory and must be a real option for the
  // chosen stage — a stale or hand-edited value never counts as complete.
  const gradeValid = gradeOptions[segment.stage].some(
    (option) => option.value === segment.grade,
  );
  const systemValid = educationSystemOptions[segment.stage].some(
    (option) => option.value === segment.educationSystem,
  );
  if (!gradeValid || !systemValid) return false;
  if (!trackRequired(segment.stage)) return segment.track === "";
  return trackOptions(segment).some((option) => option.value === segment.track);
}

export const interestOptions: Option[] = [
  { value: "programming", label: "البرمجة" },
  { value: "robotics", label: "الروبوتات" },
  { value: "sports", label: "الرياضة" },
  { value: "arts", label: "الفنون" },
  { value: "reading", label: "القراءة" },
  { value: "science", label: "العلوم" },
  { value: "languages", label: "اللغات" },
  { value: "volunteering", label: "التطوع" },
  { value: "entrepreneurship", label: "ريادة الأعمال" },
  { value: "ai", label: "الذكاء الاصطناعي" },
  { value: "design", label: "التصميم" },
  { value: "business", label: "الأعمال" },
  { value: "other", label: "اهتمامات أخرى" },
];

export const goalOptions: Option[] = [
  { value: "scholarship", label: "منحة" },
  { value: "training", label: "تدريب" },
  { value: "competition", label: "مسابقة" },
  { value: "exchange", label: "تبادل ثقافي / سفر" },
  { value: "certificate", label: "شهادة معتمدة" },
  { value: "discover_interests", label: "اكتشاف اهتماماتي" },
];

export const governorateOptions: Option[] = [
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "القليوبية",
  "الدقهلية",
  "الشرقية",
  "الغربية",
  "المنوفية",
  "البحيرة",
  "كفر الشيخ",
  "دمياط",
  "بورسعيد",
  "الإسماعيلية",
  "السويس",
  "الفيوم",
  "بني سويف",
  "المنيا",
  "أسيوط",
  "سوهاج",
  "قنا",
  "الأقصر",
  "أسوان",
  "البحر الأحمر",
  "الوادي الجديد",
  "مطروح",
  "شمال سيناء",
  "جنوب سيناء",
].map((label) => ({ value: label, label }));

export const opportunityCategoryOptions: Record<Stage, Option[]> = {
  youth: [
    { value: "scholarship", label: "منحة" },
    { value: "training", label: "تدريب" },
    { value: "competition", label: "مسابقة" },
    { value: "camp", label: "معسكر" },
    { value: "exchange", label: "تبادل ثقافي" },
    { value: "science_technology", label: "علوم وتكنولوجيا" },
    { value: "arts_culture", label: "فنون وثقافة" },
    { value: "sports", label: "رياضة" },
    { value: "languages", label: "لغات" },
    { value: "volunteering", label: "تطوع" },
  ],
  secondary: [
    { value: "scholarship", label: "منحة" },
    { value: "training", label: "تدريب" },
    { value: "competition", label: "مسابقة" },
    { value: "exchange", label: "تبادل ثقافي / سفر" },
    { value: "certificate", label: "شهادة معتمدة" },
    { value: "science_technology", label: "علوم وتكنولوجيا" },
    { value: "entrepreneurship", label: "ريادة أعمال" },
    { value: "arts_culture", label: "فنون وثقافة" },
    { value: "sports", label: "رياضة" },
    { value: "volunteering", label: "تطوع" },
  ],
  university: [
    { value: "scholarship", label: "منحة" },
    { value: "internship", label: "تدريب عملي" },
    { value: "training", label: "تدريب" },
    { value: "competition", label: "مسابقة" },
    { value: "exchange", label: "تبادل / سفر" },
    { value: "research", label: "بحث علمي" },
    { value: "certificate", label: "شهادة معتمدة" },
    { value: "entrepreneurship", label: "ريادة أعمال" },
    { value: "career_preparation", label: "تأهيل لسوق العمل" },
    { value: "volunteering", label: "تطوع" },
  ],
};

/**
 * Tracks an admin may target for an opportunity. For secondary, an empty
 * education-system selection means every system in the stage, so every
 * secondary track is available; selected systems narrow the track cards to
 * the union of those systems' tracks.
 */
export function opportunityTrackOptions(
  stage: Stage | "",
  educationSystems: string[],
): Option[] {
  if (stage === "university") return universityTracks;
  if (stage !== "secondary") return [];

  const systems =
    educationSystems.length > 0
      ? educationSystems
      : Object.keys(secondaryTracks);
  const byValue = new Map<string, Option>();
  for (const system of systems) {
    for (const track of secondaryTracks[system] ?? []) {
      byValue.set(track.value, track);
    }
  }
  return [...byValue.values()];
}

export function optionLabel(options: Option[], value: string | null | undefined) {
  return options.find((option) => option.value === value)?.label ?? value ?? "";
}

export function segmentLabels(segment: Segment) {
  if (!segment.stage) return [];
  return [
    optionLabel(stageOptions, segment.stage),
    optionLabel(gradeOptions[segment.stage], segment.grade),
    optionLabel(educationSystemOptions[segment.stage], segment.educationSystem),
    optionLabel(trackOptions(segment), segment.track),
  ].filter(Boolean);
}

export function optionLabels(options: Option[], values: string[] | null | undefined) {
  return (values ?? []).map((value) => optionLabel(options, value)).filter(Boolean);
}

export function categoryLabel(stage: Stage | "", value: string | null | undefined) {
  if (!value) return "";
  const options = stage
    ? opportunityCategoryOptions[stage]
    : Object.values(opportunityCategoryOptions).flat();
  return optionLabel(options, value);
}
