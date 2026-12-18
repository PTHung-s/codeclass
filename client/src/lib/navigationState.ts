const PREFIX = "codeclass:nav:";
const STATE_PREFIX = "codeclass:state:";
const MAX_SCROLL_ENTRIES = 120;
const MAX_ROUTE_ENTRIES = 120;

let activeUserId: string | null = null;
const memoryRoutes = new Map<string, string>();
const memoryScrollByKey = new Map<string, number>();
const memoryScrollByPath = new Map<string, number>();

function scopeSegment(userId?: string | null): string {
  const id = userId ?? activeUserId;
  return id ? id : "anon";
}

function routesStorageKey(userId?: string | null): string {
  return `${PREFIX}${scopeSegment(userId)}:routes`;
}

function scrollStorageKey(userId?: string | null): string {
  return `${PREFIX}${scopeSegment(userId)}:scroll`;
}

export function buildStateKey(userId: string | null | undefined, key: string): string {
  return `${STATE_PREFIX}${scopeSegment(userId)}:${key}`;
}

export function setNavigationStateUser(userId?: string | null): void {
  const next = userId ?? null;
  if (activeUserId === next) return;
  activeUserId = next;
  memoryRoutes.clear();
  memoryScrollByKey.clear();
  memoryScrollByPath.clear();
}

function readJsonMap<T>(storageKey: string): Record<string, T> {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeJsonMap<T>(storageKey: string, map: Record<string, T>, maxEntries: number): void {
  try {
    const entries = Object.entries(map);
    const trimmed =
      entries.length > maxEntries
        ? Object.fromEntries(entries.slice(entries.length - maxEntries))
        : map;
    sessionStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

function sanitizeRouteSearch(pathname: string, search: string): string | null {
  if (!search) return "";
  const params = new URLSearchParams(search);

  if (pathname === "/lesson-notes") {
    params.delete("note");
    params.delete("mode");
  } else if (pathname === "/assignments") {
    params.delete("quickType");
    params.delete("quickId");
    params.delete("quickTitle");
    params.delete("remedialSkill");
    params.delete("remedialStudent");
  } else if (pathname === "/materials/videos/manage") {
    params.delete("lesson");
  }

  const next = params.toString();
  return next ? `?${next}` : "";
}

export function recordRouteVisit(pathname: string, search: string, userId?: string | null): void {
  const sanitized = sanitizeRouteSearch(pathname, search);
  if (sanitized === null) return;
  const fullUrl = `${pathname}${sanitized}`;
  const cacheKey = `${scopeSegment(userId)}:${pathname}`;
  memoryRoutes.set(cacheKey, fullUrl);

  const storageKey = routesStorageKey(userId);
  const stored = readJsonMap<string>(storageKey);
  stored[pathname] = fullUrl;
  writeJsonMap(storageKey, stored, MAX_ROUTE_ENTRIES);
}

export function getRememberedRouteUrl(pathname: string, userId?: string | null): string {
  const cacheKey = `${scopeSegment(userId)}:${pathname}`;
  const cached = memoryRoutes.get(cacheKey);
  if (cached) return cached;

  const stored = readJsonMap<string>(routesStorageKey(userId));
  const found = stored[pathname];
  if (typeof found === "string" && found.startsWith(pathname)) {
    memoryRoutes.set(cacheKey, found);
    return found;
  }
  return pathname;
}

export function saveScrollPosition(
  locationKey: string,
  pathname: string,
  scrollTop: number,
  userId?: string | null,
): void {
  const offset = Math.max(0, Math.round(scrollTop));
  const scope = scopeSegment(userId);
  memoryScrollByKey.set(`${scope}:${locationKey}`, offset);
  memoryScrollByPath.set(`${scope}:${pathname}`, offset);

  const storageKey = scrollStorageKey(userId);
  const stored = readJsonMap<number>(storageKey);
  stored[`k:${locationKey}`] = offset;
  stored[`p:${pathname}`] = offset;
  writeJsonMap(storageKey, stored, MAX_SCROLL_ENTRIES * 2);
}

export function getSavedScrollPosition(
  locationKey: string,
  pathname: string,
  preference: "key" | "path",
  userId?: string | null,
): number | null {
  const scope = scopeSegment(userId);

  if (preference === "key") {
    const byKeyMem = memoryScrollByKey.get(`${scope}:${locationKey}`);
    if (typeof byKeyMem === "number") return byKeyMem;
  }

  const byPathMem = memoryScrollByPath.get(`${scope}:${pathname}`);
  if (preference === "path" && typeof byPathMem === "number") return byPathMem;

  const stored = readJsonMap<number>(scrollStorageKey(userId));
  if (preference === "key") {
    const byKey = stored[`k:${locationKey}`];
    if (typeof byKey === "number") return byKey;
  }
  if (typeof byPathMem === "number") return byPathMem;
  const byPath = stored[`p:${pathname}`];
  return typeof byPath === "number" ? byPath : null;
}

export function clearNavigationState(userId?: string | null): void {
  memoryRoutes.clear();
  memoryScrollByKey.clear();
  memoryScrollByPath.clear();
  if (!userId) {
    activeUserId = null;
  }
  try {
    const targetPrefix = userId ? `${STATE_PREFIX}${userId}:` : STATE_PREFIX;
    const navPrefix = userId ? `${PREFIX}${userId}:` : PREFIX;
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith(targetPrefix) || k.startsWith(navPrefix))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      sessionStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}
