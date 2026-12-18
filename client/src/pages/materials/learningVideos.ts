import { useQuery } from "@tanstack/react-query";
import { useAuthContext } from "../../contexts/AuthContext";
import api from "../../lib/api";

export interface ViewingProgress {
  seconds: number;
  completed: boolean;
  updatedAt: string;
}

export interface LearningVideo {
  id: string;
  youtubeId: string;
  title: string;
  topic: string;
  description: string;
  progress: ViewingProgress | null;
}

export interface VideoCollection {
  id: string;
  title: string;
  topic: string;
  videoIds: string[];
}

export interface VideoLibraryData {
  videos: LearningVideo[];
  collections: VideoCollection[];
}

export const videoLibraryKey = ["learning-videos"] as const;
export const videoLibraryFor = (userId?: string) => [...videoLibraryKey, "browse", userId] as const;
export const videoManageFor = (userId?: string) => [...videoLibraryKey, "manage", userId] as const;

export function useVideoLibrary(enabled = true) {
  const { user } = useAuthContext();
  return useQuery({ queryKey: videoLibraryFor(user?.id), queryFn: () => api.get<VideoLibraryData>("/learning-videos").then(({ data }) => data), enabled: Boolean(user) && enabled });
}

export const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const youtubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
export const videoHref = (id: string, collection?: string) => `/materials/videos/${id}${collection ? `?bo=${collection}` : ""}`;

export function formatVideoPosition(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60).toString().padStart(2, "0")].join(":");
}

export function videoError(error: unknown) {
  return (error as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không thực hiện được. Thử lại.";
}
