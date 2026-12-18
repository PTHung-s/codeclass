import prisma from "./prisma";

export interface CachedProblemMeta {
  updatedAtMs: number;
  testCount: number;
  hiddenTestCount: number;
  subtaskCount: number;
  hasSolution: boolean;
}

const problemMetaCache = new Map<string, CachedProblemMeta>();

export function summarizeProblemTests(rawTestCases?: string | null) {
  let testCount = 0;
  let hiddenTestCount = 0;
  const subtasks = new Set<number>();
  if (rawTestCases) {
    try {
      const parsed = JSON.parse(rawTestCases);
      if (Array.isArray(parsed)) {
        testCount = parsed.length;
        for (const t of parsed) {
          if (t && (t.hidden || t.isHidden)) hiddenTestCount++;
          if (t && typeof t.subtask === "number" && t.subtask > 0) subtasks.add(t.subtask);
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return { testCount, hiddenTestCount, subtaskCount: subtasks.size };
}

/**
 * Return cached test-suite metadata for a batch of problems, keyed by `updatedAt`.
 * Fetches missing/stale rows in tiny chunks so huge `testCases` JSON blobs never spike RAM.
 */
export async function getProblemMetaMap(
  refs: Iterable<{ id: string; updatedAt: Date }>,
): Promise<Map<string, CachedProblemMeta>> {
  const result = new Map<string, CachedProblemMeta>();
  const staleIds: string[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    if (seen.has(ref.id)) continue;
    seen.add(ref.id);
    const updatedAtMs = ref.updatedAt.getTime();
    const cached = problemMetaCache.get(ref.id);
    if (cached && cached.updatedAtMs === updatedAtMs) {
      result.set(ref.id, cached);
    } else {
      staleIds.push(ref.id);
    }
  }

  const CHUNK = 8;
  for (let i = 0; i < staleIds.length; i += CHUNK) {
    const batch = staleIds.slice(i, i + CHUNK);
    const rows = await prisma.problem.findMany({
      where: { id: { in: batch } },
      select: { id: true, updatedAt: true, testCases: true, teacherSolution: true },
    });
    for (const row of rows) {
      const entry: CachedProblemMeta = {
        updatedAtMs: row.updatedAt.getTime(),
        ...summarizeProblemTests(row.testCases),
        hasSolution: Boolean(row.teacherSolution && row.teacherSolution.trim()),
      };
      problemMetaCache.set(row.id, entry);
      result.set(row.id, entry);
    }
  }
  return result;
}

const UPPER_ACRONYMS = new Set([
  "dp", "bfs", "dfs", "dsu", "lca", "mst", "gcd", "lcm", "tloj", "hsg", "tht",
  "cp", "io", "dag", "scc", "kmp", "fft", "crt", "np", "sql", "2d", "3d",
  "ioi", "voi", "vnoj", "coci", "usaco", "cf", "ntfs", "lis", "lcs", "tsp", "rmq",
  "lcp", "stl", "oop", "ai", "html", "css", "json", "api", "hcn", "snt", "bcnn", "ucln",
]);

// Acronyms that are only capitalized when standing alone (e.g. "BIT" = Fenwick Tree,
// while "thao tác bit" = bit manipulation).
const STANDALONE_UPPER_ACRONYMS = new Set(["bit"]);

export function normalizeTagKey(raw: string): string {
  return raw.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}

function formatTagToken(token: string, isFirstWord: boolean): string {
  // Handle hyphen- and slash-separated compounds like "bfs-dfs" -> "BFS-DFS", "i/o" -> "I/O".
  if (token.includes("-") || token.includes("/")) {
    const parts = token.split(/([-/])/);
    let seenWord = false;
    return parts
      .map((part) => {
        if (part === "-" || part === "/") return part;
        const low = part.toLocaleLowerCase("vi");
        const first = isFirstWord && !seenWord;
        if (part) seenWord = true;
        if (UPPER_ACRONYMS.has(low)) return low.toUpperCase();
        if (first) return low.charAt(0).toLocaleUpperCase("vi") + low.slice(1);
        return low;
      })
      .join("");
  }
  const low = token.toLocaleLowerCase("vi");
  if (UPPER_ACRONYMS.has(low)) return low.toUpperCase();
  if (isFirstWord) return low.charAt(0).toLocaleUpperCase("vi") + low.slice(1);
  return low;
}

export function formatTagLabel(raw: string): string {
  const clean = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  if (!clean) return "";
  const low = clean.toLocaleLowerCase("vi");
  if (UPPER_ACRONYMS.has(low) || STANDALONE_UPPER_ACRONYMS.has(low)) return low.toUpperCase();
  // Normalize known acronym-only compounds even if input was mixed-case (e.g. "Bfs-dfs").
  if (clean !== low && clean !== clean.toLocaleUpperCase("vi")) {
    return clean
      .split(" ")
      .map((w, idx) => {
        const wLow = w.toLocaleLowerCase("vi");
        if (wLow.includes("-") || wLow.includes("/")) {
          const hasAcronym = wLow.split(/[-/]/).some((p) => UPPER_ACRONYMS.has(p));
          if (hasAcronym) return formatTagToken(w, idx === 0);
        }
        if (UPPER_ACRONYMS.has(wLow)) return wLow.toUpperCase();
        return w;
      })
      .join(" ");
  }
  return low
    .split(" ")
    .map((w, idx) => formatTagToken(w, idx === 0))
    .join(" ");
}
