import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Editor, { type OnMount } from "@monaco-editor/react";
import { ArrowRight, CheckCircle2, ChevronDown, Copy, Loader2, Maximize2, Minimize2, Power, RotateCcw, Save, Sparkles, X, XCircle } from "lucide-react";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import { registerProjectStudioCompletions } from "./codeHelper";
import type { GridThemePack } from "./themePacks";
import type { IslandBundle, MachineId, MachinesBundle, StudioLanguage } from "./types";

const PIPELINE_ORDER: MachineId[] = ["scanner", "harvester", "planter", "sprinkler", "mill"];

export function MachinesModal({
  projectId,
  theme,
  initialLang = "python",
  onBundleUpdate,
  onToast,
  onClose,
}: {
  projectId: string;
  theme: GridThemePack;
  initialLang?: StudioLanguage;
  onBundleUpdate: (bundle: IslandBundle) => void;
  onToast: (text: string, tone?: "ok" | "warn") => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<MachineId>("scanner");
  const [lang, setLang] = useState<StudioLanguage>(initialLang);
  const [editorWide, setEditorWide] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [hintOpen, setHintOpen] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    upgraded?: boolean;
    passed: number;
    total: number;
    error: string | null;
    details: Array<{ label: string; ok: boolean }>;
  } | null>(null);

  const q = useQuery({
    queryKey: ["project-machines", projectId],
    queryFn: () => api.get<MachinesBundle>(`/projects/${projectId}/island/machines`).then((r) => r.data),
  });

  const data = q.data;
  const catItem = data?.catalog.find((c) => c.id === selectedId) ?? null;
  const mod = data?.modules[selectedId] ?? null;
  const draftKey = `${selectedId}:${lang}`;
  const currentCode =
    drafts[draftKey] !== undefined
      ? drafts[draftKey]
      : mod
        ? lang === "cpp"
          ? mod.codeCpp
          : mod.codePython
        : "";

  const curLevel = mod?.level ?? 1;

  useEffect(() => {
    setTestResult(null);
  }, [selectedId, lang]);

  useEffect(() => {
    setHintOpen(false);
  }, [selectedId, curLevel]);

  const handleEditorMount: OnMount = (_editor, monaco) => {
    registerProjectStudioCompletions(monaco, lang, true);
  };

  const setDraft = (code: string) => setDrafts((p) => ({ ...p, [draftKey]: code }));

  const saveMut = useMutation({
    mutationFn: () =>
      api
        .put<IslandBundle & { ok: boolean; passed: number; total: number; details: Array<{ label: string; ok: boolean }> }>(
          `/projects/${projectId}/island/machines/${selectedId}`,
          { language: lang, code: currentCode },
        )
        .then((r) => r.data),
    onSuccess: (res) => {
      onBundleUpdate(res);
      setTestResult({ ok: true, passed: res.passed, total: res.total, error: null, details: res.details });
      void qc.invalidateQueries({ queryKey: ["project-machines", projectId] });
      onToast("Đã lưu module! Hàm đã gắn tự động vào Bot.", "ok");
    },
    onError: (err: unknown) => {
      const d = (err as { response?: { data?: { error?: string; details?: Array<{ label: string; ok: boolean }> } } })?.response?.data;
      setTestResult({ ok: false, passed: 0, total: d?.details?.length ?? 1, error: d?.error || "Lỗi cú pháp module.", details: d?.details ?? [] });
    },
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, enabled }: { id: MachineId; enabled: boolean }) =>
      api.post<IslandBundle>(`/projects/${projectId}/island/machines/${id}/toggle`, { enabled }).then((r) => r.data),
    onSuccess: (res) => {
      onBundleUpdate(res);
      void qc.invalidateQueries({ queryKey: ["project-machines", projectId] });
    },
  });

  const upgradeMut = useMutation({
    mutationFn: (targetLevel: 2 | 3) =>
      api
        .post<
          Partial<IslandBundle> & {
            ok: boolean;
            upgraded: boolean;
            passed: number;
            total: number;
            error: string | null;
            details: Array<{ label: string; ok: boolean }>;
            reward?: { coins: number; xp: number };
          }
        >(`/projects/${projectId}/island/machines/${selectedId}/upgrade`, { language: lang, code: currentCode, targetLevel })
        .then((r) => r.data),
    onSuccess: (res) => {
      setTestResult({ ok: res.ok, upgraded: res.upgraded, passed: res.passed, total: res.total, error: res.error, details: res.details });
      if (res.upgraded && res.island) {
        onBundleUpdate(res as IslandBundle);
        void qc.invalidateQueries({ queryKey: ["project-machines", projectId] });
        onToast(`Nâng cấp ${catItem?.shortName ?? ""} thành công! +${res.reward?.coins ?? 0} Xu · +${res.reward?.xp ?? 0} XP`, "ok");
      } else {
        onToast(`Chưa đạt (${res.passed}/${res.total} test) — xem chi tiết bên dưới!`, "warn");
      }
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không nâng cấp được.";
      onToast(msg, "warn");
    },
  });

  const millMut = useMutation({
    mutationFn: ({ speciesId, batches }: { speciesId: number; batches: number }) =>
      api
        .post<IslandBundle & { recipeName: string; coinsEarned: number; bonusFertilizer: number }>(
          `/projects/${projectId}/island/machines/mill`,
          { speciesId, batches },
        )
        .then((r) => r.data),
    onSuccess: (res) => {
      onBundleUpdate(res);
      void qc.invalidateQueries({ queryKey: ["project-machines", projectId] });
      onToast(
        `Xay ${res.recipeName}: +${res.coinsEarned} Xu${res.bonusFertilizer > 0 ? ` · +${res.bonusFertilizer} Phân bón!` : ""}`,
        "ok",
      );
    },
    onError: (err: unknown) => {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Không xay được.";
      onToast(msg, "warn");
    },
  });

  const millLv = data?.modules.mill.level ?? 1;
  const millMult = millLv >= 3 ? 1.7 : millLv === 2 ? 1.45 : 1.25;
  const nextLv = mod && mod.level < 3 ? ((mod.level + 1) as 2 | 3) : null;
  const busy = saveMut.isPending || upgradeMut.isPending;
  const hintSource = catItem as (typeof catItem & { lv2Hint?: string; lv3Hint?: string }) | null;
  const activeHint =
    nextLv === 2
      ? hintSource?.lv2Hint?.trim() || "Đọc kỹ từng điều kiện trong đề và kiểm tra giá trị return ở mỗi nhánh if/else nhé!"
      : nextLv === 3
        ? hintSource?.lv3Hint?.trim() || "Giữ nguyên hàm Lv.2 ở phía trên, rồi viết thêm hàm mới đúng tên và kiểu tham số như khung gợi ý!"
        : null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#180f07]/65 p-2.5 backdrop-blur-sm sm:p-4">
      <div
        data-machines-modal
        className="proj-pop-in flex max-h-[92vh] w-full max-w-[min(96vw,1400px)] flex-col overflow-hidden rounded-[26px] border-[3px] border-[#3a2110] bg-gradient-to-b from-[#2b1e14] to-[#1e140d] text-[#fff6e2] shadow-[0_22px_52px_rgba(18,10,4,0.6),inset_0_0_0_3px_#7e4f28,inset_0_0_0_4px_#c89b54]"
      >
        {/* Header */}
        <div className="sb-header flex shrink-0 items-center justify-between gap-3 px-5 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-[#3a2110] bg-gradient-to-b from-[#fff5dc] to-[#ead19e] p-1 shadow-[0_2px_0_#3a2110]">
              <img src="/projects/sunlit-harvest/world/bot-station.webp" alt="" draggable={false} className="size-full object-contain drop-shadow-sm" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-black tracking-tight text-[#fff8e7] drop-shadow-[0_1px_0_#3a2110]">
                Xưởng Máy &amp; Lắp Ráp Module Bằng Code
              </h2>
              <p className="truncate text-[11px] font-semibold text-[#f3dfb8]">
                Sửa hàm từng máy — vượt unit-test để mở khóa Lv.2 &amp; Lv.3, tự động ghép vào Bot!
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng xưởng máy"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-xl border-2 border-[#3a2110] bg-gradient-to-b from-[#b25840] to-[#873626] text-[#fff6e5] shadow-[0_2px_0_#3a2110] transition-transform hover:brightness-105 active:translate-y-[1px]"
          >
            <X className="size-4 stroke-[2.6]" />
          </button>
        </div>

        {/* Pipeline Strip */}
        {data && (
          <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b-2 border-[#3a2110] bg-[#23170e] px-4 py-2 [scrollbar-width:none]">
            {PIPELINE_ORDER.map((mid, idx) => {
              const info = data.catalog.find((c) => c.id === mid)!;
              const m = data.modules[mid];
              const active = selectedId === mid;
              return (
                <div key={mid} className="flex shrink-0 items-center gap-1.5">
                  <div
                    className={cn(
                      "flex items-center gap-1.5 rounded-xl border-2 px-2.5 py-1.5 transition-all",
                      active
                        ? "border-[#ffd466] bg-gradient-to-b from-[#5c3b1e] to-[#422811] shadow-[0_2px_0_#1a0f08]"
                        : "border-[#5d3f26] bg-[#312115] hover:bg-[#3d2a1b]",
                      !m.enabled && "opacity-55",
                    )}
                  >
                    <button
                      type="button"
                      data-machine-tab={mid}
                      onClick={() => setSelectedId(mid)}
                      className="flex items-center gap-1.5 text-left"
                    >
                      <span className="text-base leading-none">{info.emoji}</span>
                      <div>
                        <div className="text-[11px] font-black leading-none text-[#fff6e2]">{info.shortName}</div>
                        <div className="mt-0.5 font-mono text-[9.5px] font-bold text-[#ffd466]">Lv.{m.level}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      title={m.enabled ? "Đang gắn vào Bot (bấm để tắt)" : "Đang tắt (bấm để gắn vào Bot)"}
                      onClick={() => toggleMut.mutate({ id: mid, enabled: !m.enabled })}
                      className={cn(
                        "ml-1 grid size-5 place-items-center rounded-md border",
                        m.enabled ? "border-emerald-400/60 bg-emerald-600/30 text-emerald-200" : "border-[#6b4d32] bg-black/25 text-[#b89b78]",
                      )}
                    >
                      <Power className="size-3" />
                    </button>
                  </div>
                  {idx < PIPELINE_ORDER.length - 1 && <ArrowRight className="size-3.5 shrink-0 text-[#c89b54]" />}
                </div>
              );
            })}
          </div>
        )}

        {/* Body */}
        {q.isPending || !data || !catItem || !mod ? (
          <div className="flex items-center justify-center py-16 text-xs text-slate-300">
            <Loader2 className="mr-2 size-4 animate-spin" /> Đang mở Xưởng Máy...
          </div>
        ) : (
          <div className={cn("grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:overflow-hidden", editorWide ? "lg:grid-cols-1" : "lg:grid-cols-[340px_minmax(0,1fr)]")}>
            {/* Left Info & Upgrade Spec / Mill Recipes */}
            <div className={cn("min-h-0 min-w-0 space-y-3 border-b border-[#5b3d24] bg-[#291c12] p-4 lg:overflow-y-auto lg:border-b-0 lg:border-r-2 lg:border-r-[#3a2110]", editorWide && "hidden lg:hidden")}>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-black text-white">
                    <span>{catItem.emoji}</span> {catItem.name}
                  </h3>
                  <span className="rounded-full border border-amber-300/50 bg-amber-400/15 px-2 py-0.5 font-mono text-[10px] font-black text-amber-200">
                    Lv.{mod.level}/3
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-300">{catItem.role}</p>
              </div>

              <div className="space-y-1">
                {catItem.perks.map((pk, idx) => {
                  const unlocked = mod.level >= idx + 1;
                  return (
                    <div
                      key={pk}
                      className={cn(
                        "flex items-start gap-1.5 rounded-lg border px-2 py-1 text-[10.5px]",
                        unlocked ? "border-emerald-300/35 bg-emerald-500/10 text-emerald-100" : "border-white/10 bg-white/5 text-slate-400",
                      )}
                    >
                      <CheckCircle2 className={cn("mt-0.5 size-3 shrink-0", unlocked ? "text-emerald-300" : "text-slate-500")} />
                      <span>{pk}</span>
                    </div>
                  );
                })}
              </div>

              {nextLv && (
                <div className="rounded-2xl border border-amber-300/35 bg-amber-400/10 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-amber-200">
                      <Sparkles className="mr-1 inline size-3.5" />
                      Thử thách lên Lv.{nextLv}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-amber-300">
                      +{data.rewards[nextLv].coins} Xu · +{data.rewards[nextLv].xp} XP
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-amber-50/90">
                    {nextLv === 2 ? catItem.lv2Prompt : catItem.lv3Prompt}
                  </p>
                  <code className="mt-1.5 block rounded bg-black/45 px-2 py-1 font-mono text-[10px] text-sky-200">
                    {nextLv === 2
                      ? lang === "cpp"
                        ? catItem.lv2SignatureCpp
                        : catItem.lv2SignaturePy
                      : lang === "cpp"
                        ? catItem.lv3SignatureCpp
                        : catItem.lv3SignaturePy}
                  </code>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft(
                          nextLv === 2
                            ? lang === "cpp"
                              ? catItem.lv2StubCpp
                              : catItem.lv2StubPy
                            : lang === "cpp"
                              ? catItem.lv3StubCpp
                              : catItem.lv3StubPy,
                        )
                      }
                      className="rounded-lg border border-amber-300/40 bg-black/30 px-2.5 py-1 text-[10.5px] font-bold text-amber-200 hover:bg-black/50"
                    >
                      Chèn khung Lv.{nextLv}
                    </button>
                    {activeHint && (
                      <button
                        type="button"
                        data-machine-hint-toggle
                        aria-expanded={hintOpen}
                        onClick={() => setHintOpen((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300/35 bg-amber-300/15 px-2.5 py-1 text-[10.5px] font-bold text-amber-100 transition-colors hover:bg-amber-300/25"
                      >
                        <span>💡 Gợi ý từ Cô Mây</span>
                        <ChevronDown className={cn("size-3 transition-transform", hintOpen && "rotate-180")} />
                      </button>
                    )}
                  </div>
                  {hintOpen && activeHint && (
                    <div
                      data-machine-hint-box
                      className="mt-2 rounded-xl border border-amber-300/30 bg-[#1c120b]/85 px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-100/95"
                    >
                      <span className="font-black text-amber-300">Cô Mây gợi ý: </span>
                      {activeHint}
                    </div>
                  )}
                </div>
              )}

              {/* Quick copy main snippet (non-mill; mill renders dedicated data-mill-code-card below) */}
              {selectedId !== "mill" && (
                <div className="rounded-xl border border-white/10 bg-black/30 p-2.5">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    <span>Cách gọi trong Bot</span>
                    <button
                      type="button"
                      onClick={() => {
                        const snip = lang === "cpp" ? catItem.mainSnippetCpp : catItem.mainSnippetPy;
                        void navigator.clipboard?.writeText(snip).catch(() => {});
                        onToast("Đã copy đoạn gọi hàm!", "ok");
                      }}
                      className="inline-flex items-center gap-1 text-sky-300 hover:underline"
                    >
                      <Copy className="size-3" /> Copy
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-[10px] leading-snug text-slate-200">
                    {lang === "cpp" ? catItem.mainSnippetCpp : catItem.mainSnippetPy}
                  </pre>
                </div>
              )}

              {/* Mill Recipes + Programmable Bot Mill Snippet */}
              {selectedId === "mill" && (
                <div className="space-y-2.5">
                  <div
                    data-mill-code-card
                    className="rounded-2xl border border-amber-300/35 bg-amber-400/10 p-3"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-black text-amber-200">
                      <span>⚡ Gọi Máy Xay trực tiếp trong Bot</span>
                      <button
                        type="button"
                        onClick={() => {
                          const snip =
                            lang === "cpp"
                              ? 'if (inv_count(1) >= 3 && get_energy() > 0) {\n    may_xay(1);\n}'
                              : 'if inv_count(1) >= 3 and get_energy() > 0:\n    may_xay(1)';
                          void navigator.clipboard?.writeText(snip).catch(() => {});
                          onToast("Đã copy đoạn gọi may_xay()!", "ok");
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-300 hover:underline"
                      >
                        <Copy className="size-3" /> Copy
                      </button>
                    </div>
                    <p className="mb-1.5 text-[10px] leading-snug text-amber-100/85">
                      Dùng <code className="font-mono text-sky-200">inv_count(t)</code> để xem kho sống và{" "}
                      <code className="font-mono text-sky-200">may_xay(t)</code> để xay ngay thành Xu ×{millMult.toFixed(2)}!
                    </p>
                    <pre className="whitespace-pre-wrap rounded-lg bg-black/45 p-2 font-mono text-[10px] leading-snug text-emerald-200">
                      {lang === "cpp"
                        ? 'if (inv_count(1) >= 3 && get_energy() > 0) {\n    may_xay(1); // Xay Banh mi nang!\n}'
                        : 'if inv_count(1) >= 3 and get_energy() > 0:\n    may_xay(1)  # Xay Bánh mì nắng!'}
                    </pre>
                  </div>

                  <div className="rounded-2xl border border-violet-300/35 bg-violet-500/10 p-3">
                    <div className="mb-2 flex items-center justify-between text-xs font-black text-violet-200">
                      <span>Chế biến nông sản</span>
                      <span className="font-mono text-[10px] text-amber-300">×{millMult.toFixed(2)}</span>
                    </div>
                  <div className="space-y-1.5">
                    {data.millRecipes.map((rec) => {
                      const stock = data.inventory[String(rec.speciesId)] ?? 0;
                      const maxBatch = Math.floor(stock / rec.inputQty);
                      const oneGain = Math.round(rec.baseCoins * millMult);
                      const sp = theme.species[rec.speciesId];
                      return (
                        <div key={rec.speciesId} className="flex items-center justify-between gap-2 rounded-lg bg-black/35 px-2 py-1.5 text-[10.5px]">
                          <div className="min-w-0">
                            <div className="truncate font-bold text-white">
                              {rec.emoji} {rec.name}
                            </div>
                            <div className="text-[9.5px] text-slate-400">
                              ×{rec.inputQty} {sp?.name} (có {stock}) → +{oneGain} Xu
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              data-mill-btn={rec.speciesId}
                              disabled={millMut.isPending || maxBatch < 1}
                              onClick={() => millMut.mutate({ speciesId: rec.speciesId, batches: 1 })}
                              className="rounded-md bg-violet-400 px-2 py-1 text-[10px] font-black text-slate-950 hover:bg-violet-300 disabled:opacity-35"
                            >
                              ×1
                            </button>
                            {maxBatch >= 2 && (
                              <button
                                type="button"
                                disabled={millMut.isPending}
                                onClick={() => millMut.mutate({ speciesId: rec.speciesId, batches: Math.min(50, maxBatch) })}
                                className="rounded-md border border-violet-300/40 bg-violet-500/20 px-1.5 py-1 text-[10px] font-bold text-violet-100 hover:bg-violet-500/35"
                              >
                                ×{Math.min(50, maxBatch)}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Editor & Test Results */}
            <div className="flex min-h-[320px] min-w-0 flex-col overflow-hidden lg:min-h-0">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b-2 border-[#3a2110] bg-[#23170e] px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <div className="flex rounded-lg border border-white/15 bg-black/40 p-0.5 text-[11px] font-extrabold">
                    {(["python", "cpp"] as const).map((l) => (
                      <button
                        key={l}
                        type="button"
                        data-machine-lang={l}
                        onClick={() => setLang(l)}
                        className={cn(
                          "rounded-md px-2.5 py-0.5 transition-colors",
                          lang === l ? "bg-white/20 text-white" : "text-slate-400 hover:text-white",
                        )}
                      >
                        {l === "python" ? "PY" : "C++"}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    title="Khôi phục code mặc định"
                    onClick={() => setDraft(lang === "cpp" ? catItem.starterCpp : catItem.starterPython)}
                    className="grid size-7 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="size-3.5" />
                  </button>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-mono text-[10.5px] text-slate-400">
                    mod_{selectedId}.{lang === "cpp" ? "cpp" : "py"}
                  </span>
                  <button
                    type="button"
                    data-machines-expand-btn
                    title={editorWide ? "Hiện cột hướng dẫn" : "Mở rộng khung code"}
                    aria-label={editorWide ? "Hiện cột hướng dẫn" : "Mở rộng khung code"}
                    onClick={() => setEditorWide((v) => !v)}
                    className="hidden h-7 items-center gap-1 rounded-lg border border-white/15 bg-black/35 px-2 text-[10.5px] font-bold text-slate-200 transition-colors hover:bg-white/10 hover:text-white lg:inline-flex"
                  >
                    {editorWide ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                    <span>{editorWide ? "Thu gọn" : "Mở rộng"}</span>
                  </button>
                </div>
              </div>

              <div className="min-h-[220px] min-w-0 flex-1 overflow-hidden lg:min-h-0">
                <Editor
                  height="100%"
                  theme="vs-dark"
                  language={lang === "cpp" ? "cpp" : "python"}
                  value={currentCode}
                  onChange={(v) => setDraft(v ?? "")}
                  onMount={handleEditorMount}
                  options={{
                    minimap: { enabled: false },
                    fontSize: 13,
                    lineNumbersMinChars: 3,
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    padding: { top: 10, bottom: 10 },
                    wordWrap: "on",
                  }}
                />
              </div>

              {testResult && (
                <div className="max-h-32 shrink-0 overflow-y-auto border-t border-white/10 bg-black/45 px-3 py-2 text-[11px]">
                  <div className={cn("mb-1 font-black", testResult.ok ? "text-emerald-300" : "text-rose-300")}>
                    {testResult.ok
                      ? testResult.upgraded
                        ? `Nâng cấp thành công! (${testResult.passed}/${testResult.total} test)`
                        : `Lưu thành công (${testResult.passed}/${testResult.total} test)`
                      : testResult.error || `Chưa đạt (${testResult.passed}/${testResult.total} test)`}
                  </div>
                  {testResult.details.length > 0 && (
                    <div className="grid gap-1 sm:grid-cols-2">
                      {testResult.details.map((d, i) => (
                        <div key={i} className="flex items-center gap-1.5 text-[10px]">
                          {d.ok ? <CheckCircle2 className="size-3 shrink-0 text-emerald-400" /> : <XCircle className="size-3 shrink-0 text-rose-400" />}
                          <span className={d.ok ? "text-emerald-100" : "text-rose-200"}>{d.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t-2 border-[#3a2110] bg-[#23170e] px-4 py-2.5">
                <button
                  type="button"
                  data-machine-save-btn
                  disabled={busy}
                  onClick={() => saveMut.mutate()}
                  className="sb-btn sb-btn-wood h-9 px-3.5 text-xs"
                >
                  {saveMut.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                  Lưu & Kiểm tra
                </button>
                {nextLv && (
                  <button
                    type="button"
                    data-machine-upgrade-btn
                    disabled={busy}
                    onClick={() => upgradeMut.mutate(nextLv)}
                    className="sb-btn sb-btn-gold h-9 px-4 text-xs"
                  >
                    {upgradeMut.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                    Nâng cấp Lv.{nextLv} bằng Code
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
