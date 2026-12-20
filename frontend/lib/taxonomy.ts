export type Stage = "youth" | "secondary" | "university";

export type Option = {
  value: string;
  label: string;
  /** English label for the student-facing pickers; Arabic stays default. */
  labelEn?: string;
};

/** Options with labels swapped to English when the UI language is en. */
export function localizedOptions(
  options: Option[],
  language: "ar" | "en",
): Option[] {
  if (language !== "en") return options;
  return options.map((option) => ({
    ...option,
    label: option.labelEn ?? option.label,
  }));
}

export function localizedOptionLabel(
  options: Option[],
  value: string | null | undefined,
  language: "ar" | "en",
) {
  const option = options.find((entry) => entry.value === value);
  if (!option) return value ?? "";
  return language === "en" ? (option.labelEn ?? option.label) : option.label;
}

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
  { value: "youth", label: "النشء", labelEn: "Youth" },
  { value: "secondary", label: "الثانوي", labelEn: "Secondary school" },
  { value: "university", label: "الجامعة والخريجون", labelEn: "University & graduates" },
];

const youthGrades: Option[] = [
  { value: "primary_1", label: "الصف الأول الابتدائي", labelEn: "Primary 1" },
  { value: "primary_2", label: "الصف الثاني الابتدائي", labelEn: "Primary 2" },
  { value: "primary_3", label: "الصف الثالث الابتدائي", labelEn: "Primary 3" },
  { value: "primary_4", label: "الصف الرابع الابتدائي", labelEn: "Primary 4" },
  { value: "primary_5", label: "الصف الخامس الابتدائي", labelEn: "Primary 5" },
  { value: "primary_6", label: "الصف السادس الابتدائي", labelEn: "Primary 6" },
  { value: "preparatory_1", label: "الصف الأول الإعدادي", labelEn: "Preparatory 1" },
  { value: "preparatory_2", label: "الصف الثاني الإعدادي", labelEn: "Preparatory 2" },
  { value: "preparatory_3", label: "الصف الثالث الإعدادي", labelEn: "Preparatory 3" },
];

const secondaryGrades: Option[] = [
  { value: "secondary_1", label: "الصف الأول الثانوي", labelEn: "Secondary 1" },
  { value: "secondary_2", label: "الصف الثاني الثانوي", labelEn: "Secondary 2" },
  { value: "secondary_3", label: "الصف الثالث الثانوي", labelEn: "Secondary 3" },
];

const universityGrades: Option[] = [
  { value: "year_1", label: "السنة الأولى", labelEn: "Year 1" },
  { value: "year_2", label: "السنة الثانية", labelEn: "Year 2" },
  { value: "year_3", label: "السنة الثالثة", labelEn: "Year 3" },
  { value: "year_4", label: "السنة الرابعة", labelEn: "Year 4" },
  { value: "year_5", label: "السنة الخامسة", labelEn: "Year 5" },
  { value: "year_6", label: "السنة السادسة", labelEn: "Year 6" },
  { value: "graduate", label: "خريج", labelEn: "Graduate" },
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
  { value: "nile_schools", label: "مدارس النيل", labelEn: "Nile Schools" },
  { value: "government_international_ips", label: "حكومي دولي IPS" },
  { value: "government_international_eis", label: "حكومي دولي EIS" },
  { value: "azhari_ordinary", label: "أزهري عادي" },
  { value: "azhari_model", label: "أزهري نموذجي" },
  { value: "azhari_private", label: "أزهري خاص" },
  { value: "azhari_languages", label: "أزهري لغات" },
  { value: "quran_readings_institutes", label: "معاهد القراءات" },
  { value: "ig", label: "IG", labelEn: "IG" },
  { value: "american", label: "أمريكي" },
  { value: "ib", label: "IB", labelEn: "IB" },
  { value: "french", label: "فرنسي", labelEn: "French" },
  { value: "german", label: "ألماني", labelEn: "German" },
  { value: "italian", label: "إيطالي", labelEn: "Italian" },
  { value: "canadian_other_international", label: "كندي / دولي آخر", labelEn: "Canadian / other international" },
  { value: "special_education_inclusion", label: "تربية خاصة / دمج" },
];

const secondarySystems: Option[] = [
  { value: "general", label: "ثانوي عام" },
  { value: "egyptian_baccalaureate", label: "البكالوريا المصرية" },
  { value: "stem", label: "STEM", labelEn: "STEM" },
  { value: "azhari", label: "أزهري" },
  { value: "technical", label: "فني" },
  { value: "applied_technology", label: "تكنولوجيا تطبيقية", labelEn: "Applied technology" },
  { value: "dual_education", label: "تعليم وتدريب مزدوج" },
  { value: "international", label: "دولي" },
  { value: "nile_schools", label: "مدارس النيل", labelEn: "Nile Schools" },
  { value: "military", label: "عسكري" },
  { value: "sports", label: "رياضي / متفوقون رياضيًا", labelEn: "Sports" },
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
    { value: "general_science", label: "علمي علوم", labelEn: "Science (Biology)" },
    { value: "general_math", label: "علمي رياضة", labelEn: "Science (Mathematics)" },
    { value: "general_literary", label: "أدبي", labelEn: "Literary" },
    { value: "general_not_yet_chosen", label: "لسه ما اخترتش الشعبة", labelEn: "Not chosen yet" },
  ],
  egyptian_baccalaureate: [
    { value: "baccalaureate_medicine_life_sciences", label: "الطب وعلوم الحياة", labelEn: "Medicine & life sciences" },
    { value: "baccalaureate_engineering_computer_science", label: "الهندسة وعلوم الحاسب", labelEn: "Engineering & computer science" },
    { value: "baccalaureate_business", label: "الأعمال", labelEn: "Business" },
    { value: "baccalaureate_arts_literature", label: "الآداب والفنون", labelEn: "Arts & literature" },
  ],
  stem: [{ value: "stem", label: "STEM", labelEn: "STEM" }],
  azhari: [
    { value: "azhari_science", label: "أزهري علمي", labelEn: "Azhari science" },
    { value: "azhari_literary", label: "أزهري أدبي", labelEn: "Azhari literary" },
  ],
  technical: [
    { value: "technical_industrial", label: "صناعي", labelEn: "Industrial" },
    { value: "technical_commercial", label: "تجاري", labelEn: "Commercial" },
    { value: "technical_agricultural", label: "زراعي", labelEn: "Agricultural" },
    { value: "technical_hotel", label: "فندقي", labelEn: "Hotel studies" },
    { value: "technical_nursing", label: "تمريض", labelEn: "Nursing" },
  ],
  applied_technology: [
    { value: "applied_technology", label: "تكنولوجيا تطبيقية", labelEn: "Applied technology" },
  ],
  dual_education: [
    { value: "dual_education_training", label: "تعليم وتدريب مزدوج", labelEn: "Dual education & training" },
  ],
  international: [
    { value: "ig", label: "IG", labelEn: "IG" },
    { value: "american_diploma", label: "الدبلومة الأمريكية", labelEn: "American diploma" },
    { value: "ib", label: "IB", labelEn: "IB" },
    { value: "french", label: "فرنسي", labelEn: "French" },
    { value: "german", label: "ألماني", labelEn: "German" },
    { value: "italian", label: "إيطالي", labelEn: "Italian" },
    { value: "canadian_other_international", label: "كندي / دولي آخر", labelEn: "Canadian / other international" },
  ],
  nile_schools: [{ value: "nile_schools", label: "مدارس النيل", labelEn: "Nile Schools" }],
  military: [
    { value: "military_aviation", label: "طيران عسكري", labelEn: "Military aviation" },
    { value: "military_nursing", label: "تمريض عسكري", labelEn: "Military nursing" },
  ],
  sports: [{ value: "sports_outstanding_athletes", label: "رياضي / متفوقون رياضيًا", labelEn: "Sports / outstanding athletes" }],
};

const universityTracks: Option[] = [
  { value: "medicine", label: "طب", labelEn: "Medicine" },
  { value: "dentistry", label: "طب أسنان", labelEn: "Dentistry" },
  { value: "pharmacy", label: "صيدلة", labelEn: "Pharmacy" },
  { value: "nursing", label: "تمريض", labelEn: "Nursing" },
  { value: "veterinary_medicine", label: "طب بيطري", labelEn: "Veterinary medicine" },
  { value: "engineering", label: "هندسة", labelEn: "Engineering" },
  { value: "computer_science", label: "حاسبات ومعلومات / ذكاء اصطناعي", labelEn: "Computer science / AI" },
  { value: "science", label: "علوم", labelEn: "Science" },
  { value: "agriculture", label: "زراعة", labelEn: "Agriculture" },
  { value: "commerce_business", label: "تجارة / إدارة أعمال", labelEn: "Commerce / business" },
  { value: "economics_political_science", label: "اقتصاد وعلوم سياسية", labelEn: "Economics & political science" },
  { value: "law", label: "حقوق", labelEn: "Law" },
  { value: "arts", label: "آداب", labelEn: "Arts" },
  { value: "education", label: "تربية", labelEn: "Education" },
  { value: "languages_translation", label: "لغات وترجمة / ألسن", labelEn: "Languages & translation" },
  { value: "media", label: "إعلام", labelEn: "Media" },
  { value: "fine_applied_arts", label: "فنون جميلة / تطبيقية", labelEn: "Fine / applied arts" },
  { value: "tourism_hotels", label: "سياحة وفنادق", labelEn: "Tourism & hotels" },
  { value: "physical_education", label: "تربية رياضية", labelEn: "Physical education" },
  { value: "other_college", label: "كلية أخرى", labelEn: "Other faculty" },
];

export function trackOptions(segment: Segment): Option[] {
  if (segment.stage === "secondary") {
    if (segment.educationSystem) {
      return secondaryTracks[segment.educationSystem] ?? [];
    }
    // No education-system step anymore: offer every secondary track.
    const byValue = new Map<string, Option>();
    for (const tracks of Object.values(secondaryTracks)) {
      for (const track of tracks) byValue.set(track.value, track);
    }
    return [...byValue.values()];
  }
  if (segment.stage === "university") return universityTracks;
  return [];
}

/**
 * Education system / university type is no longer asked. The DB still
 * requires a value, so derive it: for secondary from the chosen track,
 * otherwise a neutral default for the stage.
 */
export function defaultEducationSystem(segment: Segment): string {
  if (segment.educationSystem) return segment.educationSystem;
  if (segment.stage === "secondary") {
    for (const [system, tracks] of Object.entries(secondaryTracks)) {
      if (tracks.some((track) => track.value === segment.track)) return system;
    }
    return "general";
  }
  if (segment.stage === "university") return "public_university";
  return "government_arabic";
}

export function trackRequired(stage: Stage | "") {
  return stage === "secondary" || stage === "university";
}

export function isSegmentComplete(segment: Segment) {
  if (!segment.stage || !segment.grade) {
    return false;
  }
  // Study/university data is mandatory and must be a real option for the
  // chosen stage — a stale or hand-edited value never counts as complete.
  const gradeValid = gradeOptions[segment.stage].some(
    (option) => option.value === segment.grade,
  );
  const systemValid =
    !segment.educationSystem ||
    educationSystemOptions[segment.stage].some(
      (option) => option.value === segment.educationSystem,
    );
  if (!gradeValid || !systemValid) return false;
  if (!trackRequired(segment.stage)) return segment.track === "";
  return trackOptions(segment).some((option) => option.value === segment.track);
}

export const interestOptions: Option[] = [
  { value: "programming", label: "البرمجة", labelEn: "Programming" },
  { value: "robotics", label: "الروبوتات", labelEn: "Robotics" },
  { value: "sports", label: "الرياضة", labelEn: "Sports" },
  { value: "arts", label: "الفنون", labelEn: "Arts" },
  { value: "reading", label: "القراءة", labelEn: "Reading" },
  { value: "science", label: "العلوم", labelEn: "Science" },
  { value: "languages", label: "اللغات", labelEn: "Languages" },
  { value: "volunteering", label: "التطوع", labelEn: "Volunteering" },
  { value: "entrepreneurship", label: "ريادة الأعمال", labelEn: "Entrepreneurship" },
  { value: "ai", label: "الذكاء الاصطناعي", labelEn: "Artificial intelligence" },
  { value: "design", label: "التصميم", labelEn: "Design" },
  { value: "business", label: "الأعمال", labelEn: "Business" },
  { value: "other", label: "اهتمامات أخرى", labelEn: "Other interests" },
];

export const goalOptions: Option[] = [
  { value: "scholarship", label: "منحة", labelEn: "Scholarship" },
  { value: "training", label: "تدريب", labelEn: "Training" },
  { value: "competition", label: "مسابقة", labelEn: "Competition" },
  { value: "exchange", label: "تبادل ثقافي / سفر", labelEn: "Exchange / travel" },
  { value: "certificate", label: "شهادة معتمدة", labelEn: "Accredited certificate" },
  { value: "discover_interests", label: "اكتشاف اهتماماتي", labelEn: "Discover my interests" },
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
    { value: "scholarship", label: "منحة", labelEn: "Scholarship" },
    { value: "training", label: "تدريب", labelEn: "Training" },
    { value: "competition", label: "مسابقة", labelEn: "Competition" },
    { value: "camp", label: "معسكر" },
    { value: "exchange", label: "تبادل ثقافي", labelEn: "Exchange / travel" },
    { value: "science_technology", label: "علوم وتكنولوجيا" },
    { value: "arts_culture", label: "فنون وثقافة" },
    { value: "sports", label: "رياضة", labelEn: "Sports" },
    { value: "languages", label: "لغات", labelEn: "Languages" },
    { value: "volunteering", label: "تطوع", labelEn: "Volunteering" },
  ],
  secondary: [
    { value: "scholarship", label: "منحة", labelEn: "Scholarship" },
    { value: "training", label: "تدريب", labelEn: "Training" },
    { value: "competition", label: "مسابقة", labelEn: "Competition" },
    { value: "exchange", label: "تبادل ثقافي / سفر", labelEn: "Exchange / travel" },
    { value: "certificate", label: "شهادة معتمدة", labelEn: "Accredited certificate" },
    { value: "science_technology", label: "علوم وتكنولوجيا" },
    { value: "entrepreneurship", label: "ريادة أعمال", labelEn: "Entrepreneurship" },
    { value: "arts_culture", label: "فنون وثقافة" },
    { value: "sports", label: "رياضة", labelEn: "Sports" },
    { value: "volunteering", label: "تطوع", labelEn: "Volunteering" },
  ],
  university: [
    { value: "scholarship", label: "منحة", labelEn: "Scholarship" },
    { value: "internship", label: "تدريب عملي" },
    { value: "training", label: "تدريب", labelEn: "Training" },
    { value: "competition", label: "مسابقة", labelEn: "Competition" },
    { value: "exchange", label: "تبادل / سفر", labelEn: "Exchange / travel" },
    { value: "research", label: "بحث علمي" },
    { value: "certificate", label: "شهادة معتمدة", labelEn: "Accredited certificate" },
    { value: "entrepreneurship", label: "ريادة أعمال", labelEn: "Entrepreneurship" },
    { value: "career_preparation", label: "تأهيل لسوق العمل" },
    { value: "volunteering", label: "تطوع", labelEn: "Volunteering" },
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

/** Thin age hint shown under each stage card in onboarding. */
export const stageAgeHints: Record<Stage, string> = {
  youth: "من 6 لـ15 سنة",
  secondary: "تقريبًا 15–18 سنة",
  university: "18 سنة فأكثر",
};

export const stageAgeHintsEn: Record<Stage, string> = {
  youth: "Ages 6–15",
  secondary: "About 15–18 years",
  university: "18 years and over",
};

function normalizeArabicPlace(value: string) {
  return value
    .trim()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/^ال/, "")
    .replace(/\s+/g, " ");
}

const governorateAliases: Record<string, string> = {
  اسكندريه: "الإسكندرية",
  قاهره: "القاهرة",
  جيزه: "الجيزة",
  دقهليه: "الدقهلية",
  شرقيه: "الشرقية",
  غربيه: "الغربية",
  منوفيه: "المنوفية",
  بحيره: "البحيرة",
  كفرالشيخ: "كفر الشيخ",
  اسماعيليه: "الإسماعيلية",
  سويس: "السويس",
  فيوم: "الفيوم",
  "بني سويف": "بني سويف",
  منيا: "المنيا",
  اسيوط: "أسيوط",
  اقصر: "الأقصر",
  اسوان: "أسوان",
  "بحر الاحمر": "البحر الأحمر",
  "وادي الجديد": "الوادي الجديد",
  قليوبيه: "القليوبية",
};

/**
 * Free-typed governorate -> canonical governorate name, fixing common
 * spelling variants so opportunity filtering by governorate still works.
 * Returns null when the text is not a known governorate.
 */
export function normalizeGovernorate(input: string): string | null {
  const key = normalizeArabicPlace(input);
  if (!key) return null;
  if (governorateAliases[key]) return governorateAliases[key];
  const match = governorateOptions.find(
    (option) => normalizeArabicPlace(option.value) === key,
  );
  return match?.value ?? null;
}

/** Typical age range [min, max] for each grade/year. */
const gradeAgeRanges: Record<string, [number, number]> = {
  nursery: [2, 4],
  pre_kg: [3, 5],
  kg1: [4, 5],
  kg2: [5, 6],
  primary_1: [6, 7],
  primary_2: [7, 8],
  primary_3: [8, 9],
  primary_4: [9, 10],
  primary_5: [10, 11],
  primary_6: [11, 12],
  preparatory_1: [12, 13],
  preparatory_2: [13, 14],
  preparatory_3: [14, 15],
  secondary_1: [15, 16],
  secondary_2: [16, 17],
  secondary_3: [17, 18],
  year_1: [18, 19],
  year_2: [19, 20],
  year_3: [20, 21],
  year_4: [21, 22],
  year_5: [22, 23],
  year_6: [23, 24],
  graduate: [21, 70],
};

const stageAgeRanges: Record<Stage, [number, number]> = {
  youth: [6, 15],
  secondary: [15, 18],
  university: [18, 70],
};

/**
 * Full birth date (YYYY-MM-DD) must fit the chosen stage/grade age,
 * allowing one year of slack on either side. Returns the birth year
 * when valid, otherwise null.
 */
export function validBirthYearForSegment(
  birthDate: string,
  segment: Segment,
  currentYear: number,
): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!match || !segment.stage) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    year > currentYear
  ) {
    return null;
  }
  const [minAge, maxAge] =
    gradeAgeRanges[segment.grade] ?? stageAgeRanges[segment.stage];
  const age = currentYear - year;
  if (age < minAge - 1 || age > maxAge + 1) return null;
  return year;
}
