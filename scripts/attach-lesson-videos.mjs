#!/usr/bin/env node
/**
 * Attach YouTube (or direct .mp4) lesson videos in bulk to CodeClass course-content JSONs.
 *
 * Usage:
 *   node scripts/attach-lesson-videos.mjs exports/cpp-lessons-for-video/youtube-links.csv
 *   node scripts/attach-lesson-videos.mjs exports/cpp-lessons-for-video/youtube-links.csv --dry-run
 *   node scripts/attach-lesson-videos.mjs path/to/mapping.json
 *
 * Supported CSV columns:
 *   courseSlug,order,slug,title,youtubeUrl[,durationSeconds]
 *
 * Supported JSON formats:
 *   - Array of { courseSlug?, slug, youtubeUrl (or url), durationSeconds?, chapters? }
 *   - Object map { "<slug>": "<youtubeUrl>" }
 */
import fs from "node:fs";
import path from "node:path";

const COURSE_DIR = path.resolve("client/public/course-content");
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

function extractYouTubeId(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (!YOUTUBE_HOSTS.has(u.hostname.toLowerCase())) return null;
    const parts = u.pathname.split("/").filter(Boolean);
    let id = null;
    if (u.hostname.toLowerCase() === "youtu.be") id = parts[0] || null;
    else if (parts[0] === "watch") id = u.searchParams.get("v");
    else if (["embed", "shorts", "live", "v"].includes(parts[0] || "")) id = parts[1] || null;
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function parseCsvLine(line) {
  const cols = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      cols.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols.map((c) => c.trim());
}

function loadEntries(inputPath) {
  const raw = fs.readFileSync(inputPath, "utf-8").replace(/^\uFEFF/, "");
  if (inputPath.toLowerCase().endsWith(".json")) {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === "object") {
      return Object.entries(parsed).map(([slug, val]) =>
        typeof val === "string" ? { slug, youtubeUrl: val } : { slug, ...val },
      );
    }
    throw new Error("Unsupported JSON structure");
  }

  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0 && !l.trim().startsWith("#"));
  if (lines.length < 2) return [];
  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idxCourse = header.findIndex((h) => h === "courseslug" || h === "course");
  const idxSlug = header.findIndex((h) => h === "slug" || h === "lessonslug");
  const idxUrl = header.findIndex((h) => h === "youtubeurl" || h === "url" || h === "videourl" || h === "link");
  const idxDur = header.findIndex((h) => h === "durationseconds" || h === "duration");
  if (idxSlug < 0 || idxUrl < 0) {
    throw new Error("CSV must have at least 'slug' and 'youtubeUrl' (or 'url') columns");
  }

  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const url = (cols[idxUrl] || "").trim();
    if (!url) continue;
    out.push({
      courseSlug: idxCourse >= 0 ? cols[idxCourse] : "",
      slug: cols[idxSlug],
      youtubeUrl: url,
      durationSeconds: idxDur >= 0 && cols[idxDur] ? Number(cols[idxDur]) : undefined,
    });
  }
  return out;
}

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const inputFile = args.find((a) => !a.startsWith("--"));
  if (!inputFile) {
    console.error("Usage: node scripts/attach-lesson-videos.mjs <mapping.csv|mapping.json> [--dry-run]");
    process.exit(1);
  }

  const entries = loadEntries(path.resolve(inputFile));
  const courseFiles = fs.readdirSync(COURSE_DIR).filter((f) => f.endsWith(".json"));
  const courses = new Map();
  for (const fname of courseFiles) {
    const fp = path.join(COURSE_DIR, fname);
    const data = JSON.parse(fs.readFileSync(fp, "utf-8"));
    const slug = data.course?.slug || fname.replace(/\.json$/, "");
    courses.set(slug, { fname, fp, data, updated: 0 });
  }

  let attached = 0;
  const errors = [];

  for (const entry of entries) {
    const rawUrl = String(entry.youtubeUrl || entry.url || "").trim();
    if (!rawUrl) continue;

    const ytId = extractYouTubeId(rawUrl);
    const isDirect = /\.(mp4|webm|ogg|m4v)(\?.*)?$/i.test(rawUrl) || rawUrl.startsWith("/uploads/");
    if (!ytId && !isDirect) {
      errors.push(`Invalid video URL for slug="${entry.slug}": ${rawUrl}`);
      continue;
    }

    const candidates = entry.courseSlug
      ? [courses.get(entry.courseSlug)].filter(Boolean)
      : [...courses.values()];

    let matched = false;
    for (const c of candidates) {
      for (const mod of c.data.modules || []) {
        for (const lesson of mod.lessons || []) {
          if (lesson.slug === entry.slug) {
            lesson.video = {
              ...(lesson.video || {}),
              url: ytId ? `https://www.youtube-nocookie.com/embed/${ytId}?rel=0` : rawUrl,
              ...(ytId ? { youtubeId: ytId } : {}),
              ...(Number.isFinite(entry.durationSeconds) && entry.durationSeconds > 0
                ? { durationSeconds: Math.round(entry.durationSeconds) }
                : {}),
              ...(Array.isArray(entry.chapters) && entry.chapters.length ? { chapters: entry.chapters } : {}),
            };
            c.updated++;
            attached++;
            matched = true;
            break;
          }
        }
        if (matched) break;
      }
      if (matched) break;
    }

    if (!matched) {
      errors.push(`Lesson slug not found: course="${entry.courseSlug || "*"}" slug="${entry.slug}"`);
    }
  }

  if (errors.length) {
    console.error("ERRORS:");
    for (const e of errors) console.error("  -", e);
    process.exit(1);
  }

  for (const [slug, c] of courses.entries()) {
    if (c.updated > 0) {
      const totalLessons = (c.data.modules || []).reduce((s, m) => s + (m.lessons || []).length, 0);
      const withVideo = (c.data.modules || []).reduce(
        (s, m) => s + (m.lessons || []).filter((l) => l.video?.url || l.video?.youtubeId).length,
        0,
      );
      if (!dryRun) {
        fs.writeFileSync(c.fp, JSON.stringify(c.data, null, 2), "utf-8");
      }
      console.log(
        `${dryRun ? "[DRY-RUN] " : ""}${slug}: updated=${c.updated}, totalWithVideo=${withVideo}/${totalLessons}`,
      );
    }
  }

  console.log(`${dryRun ? "[DRY-RUN] " : ""}DONE: attached=${attached} video(s) from ${entries.length} filled row(s).`);
}

main();
