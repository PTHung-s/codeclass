export function readGameRooms<T>(data: unknown): T[] {
  if (!Array.isArray(data) || data.some((room) => typeof room?.id !== "string" ||
    typeof room.title !== "string" || typeof room.status !== "string")) {
    throw new Error("Invalid game room list");
  }
  return data;
}

export function gameRoomOrder(status: string): number {
  if (["in_progress", "countdown", "judging", "reveal"].includes(status)) return 0;
  if (status === "lobby" || status === "generating") return 1;
  return 2;
}
