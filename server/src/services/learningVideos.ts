import type { Prisma } from "@prisma/client";
import { isStaff } from "../utils/routeHelpers";

const youtubeHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com", "youtu.be"]);

export function youtubeIdFromLink(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password || !youtubeHosts.has(url.hostname)) return null;
    const [, section, id] = url.pathname.split("/");
    const candidate = url.hostname === "youtu.be" ? section
      : url.pathname === "/watch" ? url.searchParams.get("v")
        : ["embed", "shorts", "live"].includes(section) ? id : null;
    return candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

export const learningVideoCard = {
  id: true, youtubeId: true, title: true, description: true, topic: true,
} satisfies Prisma.LearningVideoSelect;

export function visibleLearningVideos(userId: string, role: string): Prisma.LearningVideoWhereInput {
  if (isStaff(role)) return { status: "published" };
  return {
    status: "published",
    OR: [
      { allStudents: true },
      { courses: { some: { members: { some: { userId, status: "active" } } } } },
    ],
  };
}
