export function stripCourseMetaMarkers(description?: string | null): string {
  if (!description) return "";
  return description
    .replace(/\bcourse-type:[a-z0-9-]+\b/gi, "")
    .replace(/\s*[·•|]\s*(?=[·•|]|$)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[·•|\s-]+|[·•|\s]+$/g, "")
    .trim();
}

export function normalizeText(value?: string | null) {
  return (value || "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function isDsaGraphCourse(course?: { title?: string | null; description?: string | null } | null) {
  if (!course) return false;
  const title = normalizeText(course.title);
  const marker = `${title} ${normalizeText(course.description)}`;
  return (
    marker.includes("course-type:dsa-graph") ||
    (title.includes("cau truc du lieu") && title.includes("do thi"))
  );
}

export function isAdvancedAlgoCourse(course?: { title?: string | null; description?: string | null } | null) {
  if (!course) return false;
  const title = normalizeText(course.title);
  const marker = `${title} ${normalizeText(course.description)}`;
  return (
    marker.includes("course-type:advanced-algo") ||
    title.includes("thuat toan nang cao")
  );
}

export function isAlgorithmCourse(course?: { title?: string | null; description?: string | null } | null) {
  if (!course) return false;
  if (isAdvancedAlgoCourse(course) || isDsaGraphCourse(course)) return false;
  // Title is the primary signal; a course whose description merely mentions
  // algorithms (or python) must not be misclassified.
  const title = normalizeText(course.title);
  const marker = `${title} ${normalizeText(course.description)}`;
  return title.includes("thuat toan") || marker.includes("course-type:algorithm");
}

export function isPythonBasicCourse(course?: { title?: string | null; description?: string | null } | null) {
  if (!course) return false;
  const title = normalizeText(course.title);
  const marker = `${title} ${normalizeText(course.description)}`;
  return title.includes("python") || marker.includes("course-type:python-basic");
}

export function isCppBasicCourse(course?: { title?: string | null; description?: string | null } | null) {
  if (!course) return false;
  const title = normalizeText(course.title);
  const marker = `${title} ${normalizeText(course.description)}`;
  return title.includes("c++") || title.includes("cpp") || marker.includes("course-type:cpp-basic");
}

/** Khóa lập trình thi đấu (C++): render bằng AlgorithmLessonView với structured JSON riêng. */
export function isCompetitiveCourse(course?: { title?: string | null; description?: string | null } | null) {
  if (!course) return false;
  const title = normalizeText(course.title);
  const marker = `${title} ${normalizeText(course.description)}`;
  return marker.includes("course-type:competitive");
}

export function isStructuredCourse(course?: { title?: string | null; description?: string | null } | null) {
  return (
    isDsaGraphCourse(course) ||
    isAdvancedAlgoCourse(course) ||
    isAlgorithmCourse(course) ||
    isPythonBasicCourse(course) ||
    isCppBasicCourse(course) ||
    isCompetitiveCourse(course)
  );
}

export function getStructuredCourseSlug(course?: { title?: string | null; description?: string | null } | null) {
  if (isDsaGraphCourse(course)) return "cau-truc-du-lieu-va-do-thi";
  if (isAdvancedAlgoCourse(course)) return "thuat-toan-nang-cao";
  if (isPythonBasicCourse(course)) return "python-co-ban";
  if (isCppBasicCourse(course)) return "cpp-co-ban";
  if (isAlgorithmCourse(course)) return "tu-duy-thuat-toan-co-ban";
  if (isCompetitiveCourse(course)) return "lap-trinh-thi-dau-nhap-mon";
  return null;
}

export function getStructuredCourseKind(course?: { title?: string | null; description?: string | null } | null) {
  if (isDsaGraphCourse(course)) return "dsa-graph";
  if (isAdvancedAlgoCourse(course)) return "advanced-algo";
  if (isPythonBasicCourse(course)) return "python-basic";
  if (isCppBasicCourse(course)) return "cpp-basic";
  if (isAlgorithmCourse(course)) return "algorithm";
  if (isCompetitiveCourse(course)) return "competitive";
  return "default";
}

/**
 * Which programming language a course is taught in, or null when the course
 * doesn't imply one (algorithm/thinking courses, ad-hoc courses).
 *
 * Arena forms use this to follow the teacher's course choice: picking a chapter
 * of the C++ course while the language toggle still says Python produced
 * questions whose focus was C++ loops but whose code was Python.
 */
export function languageForCourse(course?: { title?: string | null; description?: string | null } | null) {
  if (
    isCppBasicCourse(course) ||
    isCompetitiveCourse(course) ||
    isDsaGraphCourse(course) ||
    isAdvancedAlgoCourse(course)
  ) {
    return "cpp";
  }
  if (isPythonBasicCourse(course) || isAlgorithmCourse(course)) return "python";
  return null;
}

export interface CourseTrackMeta {
  slug: string | null;
  order: number;
  track: "python" | "cpp-cp" | "other";
  trackLabel: string;
  languageLabel: string | null;
  levelLabel: string | null;
  levelTone: "emerald" | "sky" | "amber" | "violet" | "slate";
  prerequisiteLabel: string;
  nextCourseSlug: string | null;
  nextCourseTitle: string | null;
}

export const COURSE_TRACK_META_LIST: Array<CourseTrackMeta & { slug: string }> = [
  {
    slug: "python-co-ban",
    order: 1,
    track: "python",
    trackLabel: "Nhánh Python",
    languageLabel: "Python",
    levelLabel: "Cơ bản",
    levelTone: "emerald",
    prerequisiteLabel: "Người mới bắt đầu",
    nextCourseSlug: "tu-duy-thuat-toan-co-ban",
    nextCourseTitle: "Tư Duy Thuật Toán Cơ Bản",
  },
  {
    slug: "tu-duy-thuat-toan-co-ban",
    order: 2,
    track: "python",
    trackLabel: "Nhánh Python",
    languageLabel: "Python",
    levelLabel: "Nền tảng thuật toán",
    levelTone: "sky",
    prerequisiteLabel: "Sau: Python Cơ Bản",
    nextCourseSlug: "cpp-co-ban",
    nextCourseTitle: "C++ Cơ Bản (chuyển sang thi đấu)",
  },
  {
    slug: "cpp-co-ban",
    order: 3,
    track: "cpp-cp",
    trackLabel: "Nhánh C++ Thi Đấu",
    languageLabel: "C++17",
    levelLabel: "Cơ bản",
    levelTone: "emerald",
    prerequisiteLabel: "Người mới bắt đầu",
    nextCourseSlug: "lap-trinh-thi-dau-nhap-mon",
    nextCourseTitle: "Lập trình thi đấu nhập môn",
  },
  {
    slug: "lap-trinh-thi-dau-nhap-mon",
    order: 4,
    track: "cpp-cp",
    trackLabel: "Nhánh C++ Thi Đấu",
    languageLabel: "C++17",
    levelLabel: "Nhập môn thi đấu",
    levelTone: "sky",
    prerequisiteLabel: "Sau: C++ Cơ Bản",
    nextCourseSlug: "cau-truc-du-lieu-va-do-thi",
    nextCourseTitle: "Cấu Trúc Dữ Liệu & Đồ Thị",
  },
  {
    slug: "cau-truc-du-lieu-va-do-thi",
    order: 5,
    track: "cpp-cp",
    trackLabel: "Nhánh C++ Thi Đấu",
    languageLabel: "C++17",
    levelLabel: "Trung cấp",
    levelTone: "amber",
    prerequisiteLabel: "Sau: LTTĐ Nhập Môn",
    nextCourseSlug: "thuat-toan-nang-cao",
    nextCourseTitle: "Thuật Toán Nâng Cao",
  },
  {
    slug: "thuat-toan-nang-cao",
    order: 6,
    track: "cpp-cp",
    trackLabel: "Nhánh C++ Thi Đấu",
    languageLabel: "C++17",
    levelLabel: "Nâng cao",
    levelTone: "violet",
    prerequisiteLabel: "Sau: CTDL & Đồ Thị",
    nextCourseSlug: null,
    nextCourseTitle: null,
  },
];

const TRACK_META_BY_SLUG = new Map(COURSE_TRACK_META_LIST.map((m) => [m.slug, m]));

export function getCourseTrackMeta(
  course?: { title?: string | null; description?: string | null } | null,
): CourseTrackMeta {
  const slug = getStructuredCourseSlug(course);
  const found = slug ? TRACK_META_BY_SLUG.get(slug) : undefined;
  if (found) return found;
  return {
    slug: null,
    order: 99,
    track: "other",
    trackLabel: "Khóa học lớp",
    languageLabel: null,
    levelLabel: null,
    levelTone: "slate",
    prerequisiteLabel: "Theo hướng dẫn giáo viên",
    nextCourseSlug: null,
    nextCourseTitle: null,
  };
}

export function getAlgorithmVisualizationKind(title?: string | null) {
  const text = normalizeText(title);
  if (text.includes("sang eratosthenes")) return "sieve";
  if (text.includes("nguyen to trong doan")) return "prime-prefix";
  if (text.includes("tien xu ly")) return "preprocessing";
  if (text.includes("danh dau")) return "marker-array";
  if (text.includes("tan suat")) return "frequency-array";
  if (text.includes("prefix")) return "prefix-sum";
  return "algorithm-flow";
}

export const exerciseLevels = [
  {
    key: "support",
    label: "Support",
    tone: "emerald",
    description: "Củng cố nền, phù hợp học sinh cần thêm bước đệm.",
  },
  {
    key: "core",
    label: "Core",
    tone: "blue",
    description: "Bài bắt buộc để xác nhận đã hiểu trọng tâm.",
  },
  {
    key: "challenge",
    label: "Challenge",
    tone: "amber",
    description: "Mở rộng cho học sinh khá giỏi hoặc muốn tăng tốc.",
  },
] as const;

export type ExerciseLevelKey = (typeof exerciseLevels)[number]["key"];
