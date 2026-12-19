import fs from "fs";
import path from "path";
import { youtubeIdFromLink } from "./learningVideos";

export interface CourseCatalogVideo {
  id: string;
  source: "course";
  youtubeId: string | null;
  videoUrl: string | null;
  title: string;
  topic: string;
  chapter: string;
  description: string;
  objectives: string[];
  durationSeconds: number | null;
  courseSlug: string;
  courseLevel: string | null;
  lessonOrder: number;
  collectionId: string;
  sessionLink: null;
}

export interface CourseCatalogCollection {
  id: string;
  source: "course";
  title: string;
  topic: string;
  description: string;
  level: string | null;
  courseSlug: string;
  videoIds: string[];
  totalDurationSeconds: number;
}

export interface CourseVideoCatalog {
  videos: CourseCatalogVideo[];
  collections: CourseCatalogCollection[];
}

interface RawCourseContent {
  course?: {
    slug?: string;
    title?: string;
    description?: string;
    level?: string;
  };
  modules?: Array<{
    title?: string;
    lessons?: Array<{
      title?: string;
      objectives?: unknown;
      video?: {
        url?: string;
        youtubeId?: string;
        title?: string;
        durationSeconds?: number | null;
      };
    }>;
  }>;
}

const COURSE_ORDER = [
  "cpp-co-ban",
  "python-co-ban",
  "tu-duy-thuat-toan-co-ban",
  "lap-trinh-thi-dau-nhap-mon",
  "cau-truc-du-lieu-va-do-thi",
  "thuat-toan-nang-cao",
];

const COURSE_ORDER_MAP = new Map(COURSE_ORDER.map((slug, idx) => [slug, idx]));

export function normalizeViSearch(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

function cleanCourseDescription(description?: string | null): string {
  if (!description) return "";
  return description
    .replace(/\bcourse-type:[a-z0-9-]+\b/gi, "")
    .replace(/\s*[·•|]\s*(?=[·•|]|$)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[·•|\s-]+|[·•|\s]+$/g, "")
    .trim();
}

function resolveCourseContentDir(): string | null {
  const candidates = [
    path.resolve(__dirname, "../../../client/dist/course-content"),
    path.resolve(__dirname, "../../../client/public/course-content"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

let cachedSignature = "";
let cachedCatalog: CourseVideoCatalog = { videos: [], collections: [] };

export function getCourseVideoCatalog(): CourseVideoCatalog {
  const dir = resolveCourseContentDir();
  if (!dir) return { videos: [], collections: [] };

  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  } catch {
    return { videos: [], collections: [] };
  }

  const sigParts: string[] = [];
  for (const name of files) {
    try {
      const stat = fs.statSync(path.join(dir, name));
      sigParts.push(`${name}:${stat.mtimeMs}:${stat.size}`);
    } catch {
      /* ignore unreadable file */
    }
  }
  const signature = `${dir}|${sigParts.join(";")}`;
  if (signature === cachedSignature) return cachedCatalog;

  const parsedCourses: Array<{
    slug: string;
    videos: CourseCatalogVideo[];
    collection: CourseCatalogCollection;
  }> = [];

  for (const name of files) {
    const filePath = path.join(dir, name);
    let raw: RawCourseContent;
    try {
      raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as RawCourseContent;
    } catch {
      continue;
    }

    const courseSlug = (raw.course?.slug || name.replace(/\.json$/i, "")).trim();
    const courseTitle = (raw.course?.title || courseSlug).trim();
    const courseDescription = cleanCourseDescription(raw.course?.description);
    const courseLevel = typeof raw.course?.level === "string" && raw.course.level.trim() ? raw.course.level.trim() : null;
    const collectionId = `course-col--${courseSlug}`;

    const courseVideos: CourseCatalogVideo[] = [];
    let lessonOrder = 0;
    let totalDurationSeconds = 0;

    for (const mod of raw.modules || []) {
      const chapter = (mod.title || "").trim();
      for (const lesson of mod.lessons || []) {
        const video = lesson.video;
        if (!video) continue;
        const rawUrl = typeof video.url === "string" ? video.url.trim() : "";
        const rawYt = typeof video.youtubeId === "string" ? video.youtubeId.trim() : "";
        const ytId = (rawYt ? youtubeIdFromLink(rawYt) || (/^[A-Za-z0-9_-]{11}$/.test(rawYt) ? rawYt : null) : null)
          || (rawUrl ? youtubeIdFromLink(rawUrl) : null);
        if (!rawUrl && !ytId) continue;

        lessonOrder += 1;
        const objectives = Array.isArray(lesson.objectives)
          ? lesson.objectives
              .filter((o): o is string => typeof o === "string")
              .map((o) => o.trim())
              .filter(Boolean)
          : [];
        const description = objectives.join(" · ").slice(0, 500);
        const duration =
          typeof video.durationSeconds === "number" && Number.isFinite(video.durationSeconds) && video.durationSeconds > 0
            ? Math.round(video.durationSeconds)
            : null;
        if (duration) totalDurationSeconds += duration;

        const id = `course--${courseSlug}--${String(lessonOrder).padStart(2, "0")}`;
        courseVideos.push({
          id,
          source: "course",
          youtubeId: ytId,
          videoUrl: rawUrl || null,
          title: (video.title || lesson.title || `Bài ${lessonOrder}`).trim(),
          topic: courseTitle,
          chapter,
          description,
          objectives,
          durationSeconds: duration,
          courseSlug,
          courseLevel,
          lessonOrder,
          collectionId,
          sessionLink: null,
        });
      }
    }

    if (courseVideos.length > 0) {
      parsedCourses.push({
        slug: courseSlug,
        videos: courseVideos,
        collection: {
          id: collectionId,
          source: "course",
          title: courseTitle,
          topic: courseTitle,
          description: courseDescription,
          level: courseLevel,
          courseSlug,
          videoIds: courseVideos.map((v) => v.id),
          totalDurationSeconds,
        },
      });
    }
  }

  parsedCourses.sort((a, b) => {
    const orderA = COURSE_ORDER_MAP.get(a.slug);
    const orderB = COURSE_ORDER_MAP.get(b.slug);
    if (orderA !== undefined && orderB !== undefined) return orderA - orderB;
    if (orderA !== undefined) return -1;
    if (orderB !== undefined) return 1;
    return a.slug.localeCompare(b.slug, "vi");
  });

  cachedCatalog = {
    videos: parsedCourses.flatMap((c) => c.videos),
    collections: parsedCourses.map((c) => c.collection),
  };
  cachedSignature = signature;
  return cachedCatalog;
}

export function searchCourseCatalogVideos(query: string, limit = 5): CourseCatalogVideo[] {
  const normalized = normalizeViSearch(query);
  if (!normalized) return [];
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];

  const { videos } = getCourseVideoCatalog();
  const scored: Array<{ video: CourseCatalogVideo; score: number }> = [];

  for (const video of videos) {
    const titleNorm = normalizeViSearch(video.title);
    const chapterNorm = normalizeViSearch(video.chapter);
    const topicNorm = normalizeViSearch(video.topic);
    const descNorm = normalizeViSearch(video.description);
    const combined = `${titleNorm} ${chapterNorm} ${topicNorm} ${descNorm}`;

    if (!tokens.every((tok) => combined.includes(tok))) continue;

    let score = 0;
    if (titleNorm.includes(normalized)) score += 120;
    for (const tok of tokens) {
      if (titleNorm.includes(tok)) score += 40;
      else if (chapterNorm.includes(tok)) score += 20;
      else if (topicNorm.includes(tok)) score += 12;
      else if (descNorm.includes(tok)) score += 6;
    }
    scored.push({ video, score });
  }

  scored.sort((a, b) => b.score - a.score || a.video.lessonOrder - b.video.lessonOrder);
  return scored.slice(0, limit).map((item) => item.video);
}
