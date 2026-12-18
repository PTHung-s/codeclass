import { useQuery } from "@tanstack/react-query";
import { useAuthContext } from "../../contexts/AuthContext";
import type { ProblemStatusMap } from "../../hooks/useProblemStatuses";
import api from "../../lib/api";
import { normalizeText } from "../../lib/courseExperience";

export type Material = {
  id: string;
  title: string;
  description: string | null;
  type: string;
  linkUrl: string | null;
  fileUrl: string | null;
  createdBy?: { fullName: string };
};

export type CollectionProblem = {
  id: string;
  title: string;
  difficulty: string;
  estimatedTime: number | null;
  shortDescription: string | null;
  status: string;
  checkerType?: string;
  timeLimitMs?: number;
  testCount?: number;
  hiddenTestCount?: number;
  subtaskCount?: number;
  hasSolution?: boolean;
  studentStats?: { solved: number; attempted: number };
  tags: { tag: string }[];
};

type CollectionItem = {
  id: string;
  title: string;
  description: string | null;
  type: string;
  metadata: string | null;
  sourceUrl: string | null;
  material: Material | null;
  problem: CollectionProblem | null;
};

type Collection = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  coverUrl: string | null;
  type: string;
  createdBy: { fullName: string };
  items: CollectionItem[];
};

type Library = { collections: Collection[]; materials: Material[] };

export function useMaterialLibrary(enabled = true) {
  const { user } = useAuthContext();
  return useQuery({
    queryKey: ["material-library", user?.id, user?.role],
    queryFn: () => api.get<Library>("/materials/library").then(({ data }) => data),
    enabled: Boolean(user) && enabled,
  });
}

export type MaterialCategoryId = "chuyen-tin" | "tin-hoc-tre" | "hsg" | "olympic" | "khac";

export interface MaterialCategoryMeta {
  id: MaterialCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  barClass: string;
}

export const MATERIAL_CATEGORIES: MaterialCategoryMeta[] = [
  {
    id: "chuyen-tin",
    label: "Tuyển sinh Chuyên Tin",
    shortLabel: "Chuyên Tin",
    description: "Đề thi vào lớp 10 chuyên Tin học các năm.",
    badgeClass: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20",
    barClass: "bg-indigo-500",
  },
  {
    id: "tin-hoc-tre",
    label: "Tin học trẻ",
    shortLabel: "Tin học trẻ",
    description: "Đề thi Tin học trẻ Bảng A, B, C1, C2 theo năm.",
    badgeClass: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20",
    barClass: "bg-sky-500",
  },
  {
    id: "hsg",
    label: "Học sinh giỏi",
    shortLabel: "HSG",
    description: "Đề chọn học sinh giỏi cấp tỉnh lớp 10, 11, 12.",
    badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
    barClass: "bg-emerald-500",
  },
  {
    id: "olympic",
    label: "Olympic & Đề luyện",
    shortLabel: "Olympic",
    description: "Đề thi Olympic 23/3, 30/4 và tuyển tập đề đề nghị luyện tập.",
    badgeClass: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/20",
    barClass: "bg-amber-500",
  },
  {
    id: "khac",
    label: "Tài liệu khác",
    shortLabel: "Khác",
    description: "Bộ tài liệu và chuyên đề bổ trợ.",
    badgeClass: "bg-muted text-muted-foreground border-border",
    barClass: "bg-muted-foreground",
  },
];

export const CATEGORY_MAP: Record<MaterialCategoryId, MaterialCategoryMeta> = Object.fromEntries(
  MATERIAL_CATEGORIES.map((c) => [c.id, c]),
) as Record<MaterialCategoryId, MaterialCategoryMeta>;

export function classifyPack(slug: string, title: string): MaterialCategoryId {
  const s = `${slug} ${normalizeText(title)}`.toLowerCase();
  if (/chuyen|tuyen-sinh|tuyen sinh|thang-long|thang long/.test(s)) return "chuyen-tin";
  if (/\btht\b|tht-|tin-hoc-tre|tin hoc tre/.test(s)) return "tin-hoc-tre";
  if (/\bhsg\b|hsg-|hoc-sinh-gioi|hoc sinh gioi/.test(s)) return "hsg";
  if (/olympic|de-de-nghi|de de nghi|de luyen/.test(s)) return "olympic";
  return "khac";
}

export const typeLabels: Record<string, string> = {
  collection: "Bộ tài liệu", problem_set: "Bộ đề", problem: "Bài chấm code",
  file: "Tệp", link: "Liên kết", video: "Video", code: "Mã nguồn",
  slide: "Slide", pdf: "Đề PDF", markdown: "Bài đọc", article: "Bài đọc",
  note: "Ghi chú", pack: "Bộ tài liệu",
};

export const difficultyLabels: Record<string, string> = {
  easy: "Dễ", medium: "Vừa", hard: "Khó",
};

export function searchText(value: string) {
  return normalizeText(value).replace(/đ/g, "d").trim();
}

export type PaperQuestion = { number: number; title?: string; page?: number; note?: string };

function metadataOf(value: string | null) {
  try {
    const metadata = JSON.parse(value || "{}");
    const questions = Array.isArray(metadata?.questions)
      ? metadata.questions.flatMap((question: Partial<PaperQuestion> | null) => {
          if (!question || typeof question.number !== "number" || !Number.isSafeInteger(question.number) || question.number < 1) return [];
          return [{
            number: question.number,
            title: typeof question.title === "string" ? question.title.trim() : undefined,
            page: typeof question.page === "number" && Number.isSafeInteger(question.page) && question.page > 0 ? question.page : undefined,
            note: typeof question.note === "string" && question.note.trim() ? question.note.trim() : undefined,
          }];
        }) as PaperQuestion[]
      : [];
    return {
      year: String(metadata?.year ?? "").match(/^\d{4}$/)?.[0] ?? "",
      slug: String(metadata?.slug ?? ""),
      paperSlug: String(metadata?.paperSlug ?? ""),
      questionNumber: typeof metadata?.questionNumber === "number" && Number.isSafeInteger(metadata.questionNumber) && metadata.questionNumber > 0
        ? metadata.questionNumber as number : undefined,
      questionPage: typeof metadata?.questionPage === "number" && Number.isSafeInteger(metadata.questionPage) && metadata.questionPage > 0
        ? metadata.questionPage as number : undefined,
      questions,
    };
  } catch {
    return { year: "", slug: "", paperSlug: "", questionNumber: undefined, questionPage: undefined, questions: [] as PaperQuestion[] };
  }
}

function resourceUrl(value?: string | null) {
  if (!value) return "";
  try {
    const url = new URL(value, window.location.origin);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function materialUrl(material?: Material | null) {
  return resourceUrl(material?.linkUrl) || resourceUrl(material?.fileUrl);
}

// Old imports stored one extra material per contest and one for its parent.
function packSlug(material: Material) {
  return material.description?.match(/\[pack(?:-root)?:([^\]]+)\]/i)?.[1];
}

function materialYear(material: Material) {
  return material.title.match(/\b\d{4}\b/)?.[0] ?? "";
}

function cleanDescription(value?: string | null) {
  return value?.replace(/\[pack(?:-root)?:[^\]]+\]/gi, "").trim() ?? "";
}

function makeEntry(item: CollectionItem, index: number) {
  const { year, slug, paperSlug, questionNumber, questionPage, questions } = metadataOf(item.metadata);
  const { problem } = item;
  const source = materialUrl(item.material) || resourceUrl(item.sourceUrl);
  const title = year ? item.title.replace(new RegExp("^" + year + "\\s*[-–—:]\\s*"), "") : item.title;
  const prefix = item.type === "problem" && title.match(/^Bài\s+(\d+)\s*[:.-]\s*/i);
  const description = cleanDescription(item.description || item.material?.description);
  return {
    id: item.id,
    type: item.type,
    fullTitle: item.title,
    title: prefix ? title.slice(prefix[0].length) : title,
    number: prefix ? prefix[1] : String(index + 1),
    description,
    source,
    problem,
    year,
    slug,
    paperSlug,
    questionNumber: questionNumber ?? (prefix ? Number(prefix[1]) : undefined),
    questionPage,
    questions,
    search: searchText([
      item.title, description, year, slug, item.material?.title, problem?.title,
      problem?.shortDescription, problem?.tags.map(({ tag }) => tag).join(" "),
    ].join(" ")),
  };
}

export type Entry = ReturnType<typeof makeEntry>;

export function prepareLibrary(data: Library, id?: string) {
  const direct = data.materials.find((material) => material.id === id);
  const slug = direct && packSlug(direct);
  const collections = data.collections.filter((collection) =>
    !id || collection.id === id || collection.slug === id || collection.slug === slug,
  );
  const nested = new Set<string>();
  const packs = collections.map((collection) => {
    const sources = new Map<string, string>();
    const entries = collection.items.map((item, index) => {
      if (item.material) nested.add(item.material.id);
      return makeEntry(item, index);
    });
    const years = [...new Set(entries.map((entry) => entry.year).filter(Boolean))].sort().reverse();
    for (const material of data.materials) {
      if (packSlug(material) !== collection.slug) continue;
      const year = materialYear(material);
      const url = materialUrl(material);
      if (years.includes(year) && url && !sources.has(year)) {
        sources.set(year, url);
        nested.add(material.id);
      } else if (material.type === "pack" || /\[pack-root:/i.test(material.description || "")) {
        nested.add(material.id);
      }
    }
    const category = classifyPack(collection.slug, collection.title);
    const problemCount = new Set(entries.flatMap((e) => (e.problem ? [e.problem.id] : []))).size;
    return {
      ...collection,
      category,
      problemCount,
      entries,
      years,
      sources,
      search: searchText([collection.title, collection.description, CATEGORY_MAP[category].label, collection.createdBy.fullName].join(" ")),
    };
  });

  // Sort packs nicely: interactive judged packs first, then newest year, then title.
  packs.sort((a, b) => {
    const aJudged = a.problemCount > 0 ? 1 : 0;
    const bJudged = b.problemCount > 0 ? 1 : 0;
    if (aJudged !== bJudged) return bJudged - aJudged;
    const aYear = Number(a.years[0] || 0);
    const bYear = Number(b.years[0] || 0);
    if (aYear !== bYear) return bYear - aYear;
    if (a.problemCount !== b.problemCount) return b.problemCount - a.problemCount;
    return a.title.localeCompare(b.title, "vi");
  });

  const materials = data.materials
    .filter((material) => (!id || material === direct) && !nested.has(material.id))
    .map((material) => {
      const description = cleanDescription(material.description);
      return {
        ...material, description, url: materialUrl(material),
        search: searchText([material.title, description, material.createdBy?.fullName].join(" ")),
      };
    });

  const requestedYear = direct && materialYear(direct);
  const initialYear = requestedYear && packs.some((pack) => pack.years.includes(requestedYear)) ? requestedYear : "";
  return { packs, materials, initialYear };
}

export type Pack = ReturnType<typeof prepareLibrary>["packs"][number];
export type LibraryFile = ReturnType<typeof prepareLibrary>["materials"][number];

export interface PackProgressStats {
  total: number;
  solved: number;
  attempted: number;
  judging: number;
  unattempted: number;
  pdfCount: number;
  openedPdfCount: number;
  totalTests: number;
  avgTests: number;
  studentSolvedAny: number;
  state: "completed" | "in_progress" | "not_started" | "read_only";
}

export function computePackStats(
  pack: Pack,
  statuses: ProblemStatusMap,
  openedPapers?: Set<string>,
): PackProgressStats {
  const seen = new Map<string, CollectionProblem>();
  let pdfCount = 0;
  let openedPdfCount = 0;
  for (const entry of pack.entries) {
    if (entry.problem && !seen.has(entry.problem.id)) {
      seen.set(entry.problem.id, entry.problem);
    } else if (entry.type === "pdf") {
      pdfCount += 1;
      if (openedPapers?.has(`${pack.slug || pack.id}:${entry.id}`)) openedPdfCount += 1;
    }
  }
  const problems = [...seen.values()];
  let solved = 0;
  let attempted = 0;
  let judging = 0;
  let totalTests = 0;
  let studentSolvedAny = 0;
  for (const p of problems) {
    totalTests += p.testCount ?? 0;
    if ((p.studentStats?.solved ?? 0) > 0) studentSolvedAny += 1;
    const st = statuses[p.id];
    if (!st) continue;
    if (st.status === "solved") solved += 1;
    else if (st.status === "judging") judging += 1;
    else attempted += 1;
  }
  const total = problems.length;
  const unattempted = Math.max(0, total - solved - attempted - judging);
  const state =
    total === 0
      ? "read_only"
      : solved === total
        ? "completed"
        : solved + attempted + judging > 0
          ? "in_progress"
          : "not_started";
  return {
    total,
    solved,
    attempted,
    judging,
    unattempted,
    pdfCount,
    openedPdfCount,
    totalTests,
    avgTests: total > 0 ? Math.round(totalTests / total) : 0,
    studentSolvedAny,
    state,
  };
}

export function getPaperLinkedProblems(pack: Pack, paperEntry: Entry): CollectionProblem[] {
  if (paperEntry.type !== "pdf" || !paperEntry.slug) return [];
  const seen = new Map<string, CollectionProblem>();
  for (const item of pack.entries) {
    if (item.type === "problem" && item.paperSlug === paperEntry.slug && item.problem) {
      seen.set(item.problem.id, item.problem);
    }
  }
  return [...seen.values()];
}

export function formatYearSpan(years: string[]): string {
  if (!years.length) return "";
  if (years.length === 1) return years[0];
  return `${years[years.length - 1]} – ${years[0]}`;
}

export function paperPath(pack: Pack, paperId: string) {
  return `/materials/${encodeURIComponent(pack.slug || pack.id)}/papers/${encodeURIComponent(paperId)}`;
}

export function getPaper(pack: Pack, paperId: string) {
  if (pack.type !== "problem_set") return undefined;
  const entry = pack.entries.find((item) => item.id === paperId && item.type === "pdf");
  const year = /^year-(\d{4})$/.exec(paperId)?.[1];
  const source = entry?.source || (year ? pack.sources.get(year) : undefined);
  if (!source) return undefined;
  const url = new URL(source);
  url.hash = "";
  const questions = new Map<number, PaperQuestion & { problemId?: string }>();
  for (const question of entry?.questions ?? []) questions.set(question.number, question);
  for (const item of pack.entries) {
    if (item.type !== "problem" || item.questionNumber === undefined) continue;
    const matches = item.paperSlug
      ? Boolean(entry && item.paperSlug === entry.slug)
      : item.source.split("#")[0] === url.href;
    if (!matches) continue;
    const current = questions.get(item.questionNumber);
    questions.set(item.questionNumber, {
      number: item.questionNumber,
      title: current?.title || item.title,
      page: current?.page ?? item.questionPage,
      problemId: item.problem?.status === "published" ? item.problem.id : current?.problemId,
    });
  }
  return {
    title: entry?.fullTitle || `${year} · Đề gốc`,
    source: url.href,
    questions: [...questions.values()],
  };
}
