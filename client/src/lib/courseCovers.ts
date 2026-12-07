import { getStructuredCourseKind, normalizeText } from "./courseExperience";

const covers = {
  "dsa-graph": "/course-covers/dsa-graphs.webp",
  "advanced-algo": "/course-covers/advanced-algorithms.webp",
  competitive: "/course-covers/competitive-intro.webp",
  "python-basic": "/course-covers/python-foundations.webp",
  "cpp-basic": "/course-covers/cpp-foundations.webp",
  algorithm: "/course-covers/algorithm-thinking.webp",
  default: null,
};

const legacyCovers = new Set([
  "/course-covers/python-co-ban.png",
  "/course-covers/thuat-toan-co-ban.png",
  "/course-covers/cpp-co-ban.svg",
  "/course-covers/lap-trinh-thi-dau-cover.webp",
]);

export function getCourseCoverUrl(course?: {
  coverImageUrl?: string | null;
  title?: string | null;
  description?: string | null;
  kind?: string | null;
} | null) {
  if (!course) return null;
  const customCover = course.coverImageUrl?.trim();
  if (customCover && !legacyCovers.has(customCover)) return customCover;

  const title = normalizeText(course.title).replaceAll("đ", "d");
  const competitiveIntro = title.trim() === "lap trinh thi dau nhap mon";
  if (competitiveIntro && course.kind === "session") return "/course-covers/competitive-class.webp";
  if (competitiveIntro) return covers.competitive;
  return covers[getStructuredCourseKind({ ...course, title })] ?? customCover ?? null;
}
