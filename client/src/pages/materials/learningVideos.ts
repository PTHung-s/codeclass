import { useQuery } from "@tanstack/react-query";
import { useAuthContext } from "../../contexts/AuthContext";
import api from "../../lib/api";

export type VideoSource = "library" | "course" | "session";

export interface ViewingProgress {
  seconds: number;
  completed: boolean;
  updatedAt: string;
}

export interface LearningVideo {
  id: string;
  source?: VideoSource;
  youtubeId: string | null;
  videoUrl?: string | null;
  title: string;
  topic: string;
  chapter?: string | null;
  description: string;
  objectives?: string[];
  durationSeconds?: number | null;
  courseSlug?: string | null;
  courseLevel?: string | null;
  lessonOrder?: number | null;
  sessionLink?: string | null;
  courseLink?: string | null;
  progress: ViewingProgress | null;
}

export interface VideoCollection {
  id: string;
  source?: VideoSource;
  title: string;
  topic: string;
  description?: string;
  level?: string | null;
  courseSlug?: string | null;
  courseLink?: string | null;
  videoIds: string[];
  totalDurationSeconds?: number;
}

export interface VideoLibraryData {
  videos: LearningVideo[];
  collections: VideoCollection[];
}

export const videoLibraryKey = ["learning-videos"] as const;
export const videoLibraryFor = (userId?: string) => [...videoLibraryKey, "browse", userId] as const;
export const videoManageFor = (userId?: string) => [...videoLibraryKey, "manage", userId] as const;

export function normalizeVi(value: string) {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

function progressStorageKey(userId?: string) {
  return `codeclass.videoProgress.${userId || "anon"}`;
}

export function readLocalVideoProgress(userId?: string): Record<string, ViewingProgress> {
  try {
    const raw = localStorage.getItem(progressStorageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, ViewingProgress>) : {};
  } catch {
    return {};
  }
}

export function saveLocalVideoProgress(userId: string | undefined, videoId: string, entry: ViewingProgress) {
  try {
    const map = readLocalVideoProgress(userId);
    const prev = map[videoId];
    map[videoId] = {
      seconds: entry.seconds,
      completed: entry.completed || Boolean(prev?.completed),
      updatedAt: entry.updatedAt,
    };
    localStorage.setItem(progressStorageKey(userId), JSON.stringify(map));
  } catch {
    /* ignore storage quota errors */
  }
}

export function useVideoLibrary(enabled = true) {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: videoLibraryFor(user?.id),
    queryFn: async () => {
      const { data } = await api.get<VideoLibraryData>("/learning-videos");
      const localMap = readLocalVideoProgress(user?.id);
      return {
        ...data,
        videos: data.videos.map((video) => {
          if (video.source === "library") return video;
          const local = localMap[video.id];
          if (!local) return video;
          if (!video.progress) return { ...video, progress: local };
          const localTs = Date.parse(local.updatedAt || "");
          const serverTs = Date.parse(video.progress.updatedAt || "");
          if (Number.isFinite(localTs) && Number.isFinite(serverTs) && localTs > serverTs) {
            return {
              ...video,
              progress: {
                seconds: local.seconds,
                completed: local.completed || video.progress.completed,
                updatedAt: local.updatedAt,
              },
            };
          }
          return video;
        }),
      };
    },
    enabled: Boolean(user) && enabled,
  });
}

export const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const youtubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
export function videoThumbnailUrl(video: Pick<LearningVideo, "id" | "source" | "youtubeId">): string | null {
  if (video.youtubeId) return youtubeThumbnail(video.youtubeId);
  if (video.source === "course" || video.id.startsWith("course--")) {
    return `/video-thumbs/${video.id}.webp`;
  }
  return null;
}
export const videoHref = (id: string, collection?: string) => `/materials/videos/${id}${collection ? `?bo=${collection}` : ""}`;

export function formatVideoPosition(seconds: number) {
  return formatDuration(seconds);
}

export function formatDuration(seconds?: number | null): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatTotalHours(seconds?: number | null): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return "";
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} phút`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m > 0 ? `${h}g ${m}p` : `${h} giờ`;
}

export function videoError(error: unknown) {
  return (error as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không thực hiện được. Thử lại.";
}
