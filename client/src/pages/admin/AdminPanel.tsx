// Admin Panel — cấu hình hệ thống (AI model, API keys) + liên kết công cụ quản trị.
// Chỉ role admin truy cập được (route + API đều chặn).
import { useState, useEffect, useCallback } from "react";
import api from "../../lib/api";
import { Card, CardContent } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { Badge } from "../../components/ui/badge";
import { PageHeader } from "../../components/ui/page-header";
import { useConfirmContext } from "../../hooks/useConfirm";
import { usePersistedState } from "../../hooks/usePersistedState";
import {
  useSeasonalTheme,
  type SeasonalThemeConfig,
  type SavedSeasonalPreset,
} from "../../contexts/SeasonalThemeContext";
import { cn } from "../../lib/utils";
import {
  Settings, Sparkles, Database, Activity, Tag, Wand2, Terminal,
  Save, RefreshCw, PlugZap, RotateCcw, Check, X, ListChecks, Server, Megaphone, Snowflake,
  BookmarkPlus, Trash2, Play,
} from "lucide-react";

interface LlmConfigResponse {
  primary: "vilao" | "deepseek";
  vilao: { baseUrl: string; model: string; apiKeyMasked: string; hasKey: boolean; source: "db" | "env" | "default" };
  deepseek: { baseUrl: string; model: string; apiKeyMasked: string; hasKey: boolean; source: "db" | "env" | "default" };
  overrides: { key: string; value: string; updatedAt: string; updatedBy: string | null }[];
}

interface MascotAiConfigResponse {
  enabled: boolean;
  baseUrl: string;
  model: string;
  fallbackToMain: boolean;
  dailyLimit: number;
  apiKeyMasked: string;
  hasKey: boolean;
  source: "db" | "env" | "default";
}

interface DecisionAiConfigResponse {
  enabled: boolean;
  baseUrl: string;
  model: string;
  apiKeyMasked: string;
  hasKey: boolean;
  keySource: "decision_db" | "mascot_db" | "env" | "none";
  source: "db" | "env" | "default";
}

interface TestResult {
  ok: boolean;
  provider?: string;
  model?: string;
  latencyMs?: number;
  preview?: string;
  error?: string;
}

type Tab = "ai" | "seasonal" | "links" | "announcement";

type AnnouncementMode = "never" | "once" | "daily" | "always";

interface AnnouncementConfig {
  enabled: boolean;
  mode: AnnouncementMode;
  timesPerDay: number;
  title: string;
  body: string;
  updatedBy?: string | null;
}

export default function AdminPanelPage() {
  const confirm = useConfirmContext();
  const { applyServerConfig } = useSeasonalTheme();
  const [tab, setTab] = usePersistedState<Tab>("admin-panel:tab", "ai");
  const [config, setConfig] = useState<LlmConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState("");
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  // announcement config state
  const [ann, setAnn] = useState<AnnouncementConfig | null>(null);
  const [annSaving, setAnnSaving] = useState(false);

  // seasonal theme config state
  const [seasonal, setSeasonal] = useState<SeasonalThemeConfig | null>(null);
  const [seasonalSaving, setSeasonalSaving] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");

  // Mascot AI (OpenRouter) config state
  const [mascotAi, setMascotAi] = useState<MascotAiConfigResponse | null>(null);
  const [mascotAiEnabled, setMascotAiEnabled] = useState(true);
  const [mascotAiFallback, setMascotAiFallback] = useState(false);
  const [mascotAiBaseUrl, setMascotAiBaseUrl] = useState("https://openrouter.ai/api/v1/chat/completions");
  const [mascotAiModel, setMascotAiModel] = useState("openai/gpt-oss-20b");
  const [mascotAiKey, setMascotAiKey] = useState("");
  const [mascotAiLimit, setMascotAiLimit] = useState("60");
  const [mascotAiSaving, setMascotAiSaving] = useState(false);
  const [mascotAiTesting, setMascotAiTesting] = useState(false);
  const [mascotAiTestRes, setMascotAiTestRes] = useState<TestResult | null>(null);
  const [mascotAiMsg, setMascotAiMsg] = useState("");

  // Decision AI (TypeSafe Jev 1.16 · OpenRouter) config state
  const [decisionAi, setDecisionAi] = useState<DecisionAiConfigResponse | null>(null);
  const [decisionAiEnabled, setDecisionAiEnabled] = useState(true);
  const [decisionAiBaseUrl, setDecisionAiBaseUrl] = useState("https://openrouter.ai/api/v1/decisions");
  const [decisionAiModel, setDecisionAiModel] = useState("typesafe/jev-1.16");
  const [decisionAiKey, setDecisionAiKey] = useState("");
  const [decisionAiSaving, setDecisionAiSaving] = useState(false);
  const [decisionAiTesting, setDecisionAiTesting] = useState(false);
  const [decisionAiTestRes, setDecisionAiTestRes] = useState<TestResult | null>(null);
  const [decisionAiMsg, setDecisionAiMsg] = useState("");

  // form state (empty = giữ nguyên)
  const [primary, setPrimary] = useState<"vilao" | "deepseek">("vilao");
  const [vilaoBaseUrl, setVilaoBaseUrl] = useState("");
  const [vilaoModel, setVilaoModel] = useState("");
  const [vilaoApiKey, setVilaoApiKey] = useState("");
  const [deepseekModel, setDeepseekModel] = useState("");
  const [deepseekApiKey, setDeepseekApiKey] = useState("");
  const [deepseekBaseUrl, setDeepseekBaseUrl] = useState("");

  const load = useCallback(async () => {
    const [c, mc, dc] = await Promise.all([
      api.get("/admin-settings").then((r) => r.data).catch(() => null),
      api.get("/admin-settings/mascot-ai").then((r) => r.data).catch(() => null),
      api.get("/admin-settings/decision-ai").then((r) => r.data).catch(() => null),
    ]);
    setConfig(c);
    if (c) {
      setPrimary(c.primary);
      setVilaoBaseUrl(c.vilao.baseUrl);
      setVilaoModel(c.vilao.model);
      setDeepseekBaseUrl(c.deepseek.baseUrl);
      setDeepseekModel(c.deepseek.model);
    }
    setMascotAi(mc);
    if (mc) {
      setMascotAiEnabled(Boolean(mc.enabled));
      setMascotAiFallback(Boolean(mc.fallbackToMain));
      setMascotAiBaseUrl(mc.baseUrl || "https://openrouter.ai/api/v1/chat/completions");
      setMascotAiModel(mc.model || "openai/gpt-oss-20b");
      setMascotAiLimit(String(mc.dailyLimit ?? 60));
    }
    setDecisionAi(dc);
    if (dc) {
      setDecisionAiEnabled(Boolean(dc.enabled));
      setDecisionAiBaseUrl(dc.baseUrl || "https://openrouter.ai/api/v1/decisions");
      setDecisionAiModel(dc.model || "typesafe/jev-1.16");
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const loadAnn = useCallback(async () => {
    const c = await api.get("/admin-settings/announcement").then((r) => r.data).catch(() => null);
    setAnn(c);
  }, []);

  useEffect(() => {
    if (tab === "announcement") loadAnn();
    if (tab === "seasonal") {
      api.get("/admin-settings/seasonal-theme").then((r) => setSeasonal(r.data)).catch(() => null);
    }
  }, [tab, loadAnn]);

  const persistSeasonal = async (payload: SeasonalThemeConfig, okText: string) => {
    setSeasonalSaving(true);
    setMsg("");
    try {
      const r = await api.put("/admin-settings/seasonal-theme", payload);
      const next = r.data.config as SeasonalThemeConfig;
      setSeasonal(next);
      applyServerConfig(next);
      setMsg(okText);
    } catch (err: any) {
      setMsg(err.response?.data?.error || "Không lưu được cấu hình lễ hội.");
    } finally {
      setSeasonalSaving(false);
    }
  };

  const saveSeasonal = async () => {
    if (!seasonal) return;
    await persistSeasonal(seasonal, "Đã lưu giao diện lễ hội — áp dụng ngay lập tức!");
  };

  const applySavedPreset = async (preset: SavedSeasonalPreset) => {
    if (!seasonal) return;
    const next: SeasonalThemeConfig = {
      ...preset.config,
      savedPresets: seasonal.savedPresets,
    };
    await persistSeasonal(next, `Đã bật preset "${preset.name}" trên toàn hệ thống!`);
  };

  const saveAsPreset = async () => {
    if (!seasonal) return;
    const name = newPresetName.trim();
    if (!name) return;
    const slug = name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32);
    const id = `${slug || "preset"}_${Date.now().toString(36).slice(-4)}`;
    const newPreset: SavedSeasonalPreset = {
      id,
      name: name.slice(0, 80),
      savedAt: new Date().toISOString(),
      config: {
        activeTheme: seasonal.activeTheme,
        intensity: seasonal.intensity,
        snowEnabled: seasonal.snowEnabled,
        decorationsEnabled: seasonal.decorationsEnabled,
        headerDecorEnabled: seasonal.headerDecorEnabled,
        cornerDecorEnabled: seasonal.cornerDecorEnabled,
        santaSleighEnabled: seasonal.santaSleighEnabled,
        mochiSantaHat: seasonal.mochiSantaHat,
        bannerGreeting: seasonal.bannerGreeting,
      },
    };
    const next: SeasonalThemeConfig = {
      ...seasonal,
      savedPresets: [...seasonal.savedPresets, newPreset],
    };
    await persistSeasonal(next, `Đã lưu preset "${newPreset.name}" để bật lại bất kỳ lúc nào!`);
    setNewPresetName("");
  };

  const deleteSavedPreset = async (presetId: string, presetName: string) => {
    if (!seasonal) return;
    const next: SeasonalThemeConfig = {
      ...seasonal,
      savedPresets: seasonal.savedPresets.filter((p) => p.id !== presetId),
    };
    await persistSeasonal(next, `Đã xóa preset "${presetName}".`);
  };

  const disableSeasonalNow = async () => {
    if (!seasonal) return;
    const next: SeasonalThemeConfig = {
      ...seasonal,
      activeTheme: "none",
    };
    await persistSeasonal(next, "Đã tắt theme lễ hội — preset Mùa đông vẫn được lưu để bật lại 1 chạm.");
  };

  const handleSaveMascotAi = async () => {
    setMascotAiSaving(true);
    setMascotAiMsg("");
    try {
      const body: Record<string, unknown> = {
        enabled: mascotAiEnabled,
        fallbackToMain: mascotAiFallback,
        baseUrl: mascotAiBaseUrl.trim(),
        model: mascotAiModel.trim(),
        dailyLimit: Number.parseInt(mascotAiLimit, 10) || 60,
      };
      if (mascotAiKey.trim()) body.apiKey = mascotAiKey.trim();
      const r = await api.put("/admin-settings/mascot-ai", body);
      setMascotAi(r.data.config);
      setMascotAiKey("");
      setMascotAiMsg("Đã lưu cấu hình Mascot AI.");
    } catch (err: any) {
      setMascotAiMsg(err?.response?.data?.error || "Không lưu được cấu hình Mascot AI.");
    } finally {
      setMascotAiSaving(false);
    }
  };

  const handleTestMascotAi = async () => {
    setMascotAiTesting(true);
    setMascotAiTestRes(null);
    try {
      const r = await api.post("/admin-settings/test-mascot-ai");
      setMascotAiTestRes(r.data);
    } catch (err: any) {
      setMascotAiTestRes({ ok: false, error: err?.response?.data?.error || err?.message || "Lỗi kết nối" });
    } finally {
      setMascotAiTesting(false);
    }
  };

  const handleSaveDecisionAi = async () => {
    setDecisionAiSaving(true);
    setDecisionAiMsg("");
    try {
      const body: Record<string, unknown> = {
        enabled: decisionAiEnabled,
        baseUrl: decisionAiBaseUrl.trim(),
        model: decisionAiModel.trim(),
      };
      if (decisionAiKey.trim()) body.apiKey = decisionAiKey.trim();
      const r = await api.put("/admin-settings/decision-ai", body);
      setDecisionAi(r.data.config);
      setDecisionAiKey("");
      setDecisionAiMsg("Đã lưu cấu hình Decision AI (Jev 1.16).");
    } catch (err: any) {
      setDecisionAiMsg(err?.response?.data?.error || "Không lưu được cấu hình Decision AI.");
    } finally {
      setDecisionAiSaving(false);
    }
  };

  const handleTestDecisionAi = async () => {
    setDecisionAiTesting(true);
    setDecisionAiTestRes(null);
    try {
      const r = await api.post("/admin-settings/test-decision-ai");
      setDecisionAiTestRes(r.data);
    } catch (err: any) {
      setDecisionAiTestRes({ ok: false, error: err?.response?.data?.error || err?.message || "Lỗi kết nối" });
    } finally {
      setDecisionAiTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setMsg("");
    try {
      const body: Record<string, string> = { primary };
      if (vilaoBaseUrl.trim()) body.vilaoBaseUrl = vilaoBaseUrl.trim();
      if (vilaoModel.trim()) body.vilaoModel = vilaoModel.trim();
      if (vilaoApiKey.trim()) body.vilaoApiKey = vilaoApiKey.trim();
      if (deepseekBaseUrl.trim()) body.deepseekBaseUrl = deepseekBaseUrl.trim();
      if (deepseekModel.trim()) body.deepseekModel = deepseekModel.trim();
      if (deepseekApiKey.trim()) body.deepseekApiKey = deepseekApiKey.trim();
      const r = await api.put("/admin-settings/llm", body);
      setMsg(`Đã lưu (${r.data.updated} thay đổi). Cấu hình mới có hiệu lực trong ~30 giây.`);
      setVilaoApiKey("");
      setDeepseekApiKey("");
      load();
    } catch (err: any) {
      setMsg(err.response?.data?.error || "Không lưu được cấu hình.");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const r = await api.post("/admin-settings/test-llm");
      setTestResult(r.data);
    } catch (err: any) {
      setTestResult({ ok: false, error: err.response?.data?.error || err.message });
    } finally {
      setTesting(false);
    }
  };

  const handleClearOverride = async () => {
    const ok = await confirm({
      title: "Xóa override trong DB",
      message: "Xóa toàn bộ cấu hình LLM đã lưu trong database, quay về dùng biến .env trên server. Tiếp tục?",
      confirmLabel: "Xóa override",
      variant: "danger",
    });
    if (!ok) return;
    try {
      const r = await api.delete("/admin-settings/llm/override");
      setMsg(`Đã xóa ${r.data.removed} override. Đang dùng cấu hình từ .env.`);
      load();
    } catch {
      setMsg("Không xóa được override.");
    }
  };

  const saveAnn = async () => {
    if (!ann) return;
    setAnnSaving(true);
    try {
      const r = await api.put("/admin-settings/announcement", ann);
      setMsg("Đã lưu cấu hình thông báo. Popup sẽ áp dụng ngay từ lần tải trang sau của học viên.");
      setAnn(r.data.config);
    } catch (err: any) {
      setMsg(err.response?.data?.error || "Không lưu được cấu hình thông báo.");
    } finally {
      setAnnSaving(false);
    }
  };

  const sourceBadge = (source: "db" | "env" | "default", hasKey: boolean) => {
    if (!hasKey) return <Badge variant="outline" className="text-[10px] border-red-300 text-red-600">Chưa có key</Badge>;
    if (source === "db") return <Badge className="bg-blue-100 text-blue-700 dark:bg-blue-950/40 text-[10px]">DB override</Badge>;
    if (source === "env") return <Badge variant="outline" className="text-[10px]">từ .env</Badge>;
    return <Badge variant="outline" className="text-[10px]">mặc định</Badge>;
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader
        title="Quản trị hệ thống"
        description="Cấu hình AI model, API keys và các công cụ quản trị. Thay đổi có hiệu lực sau ~30 giây, không cần restart."
      />

      <div className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1">
        {([["ai", "AI Model & Keys"], ["seasonal", "Lễ hội & Theme"], ["announcement", "Thông báo"], ["links", "Công cụ & liên kết"]] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={cn("rounded-md px-4 py-1.5 text-xs font-medium transition-colors", tab === key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {label}
          </button>
        ))}
      </div>

      {msg && <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-primary dark:border-primary/30 dark:bg-primary/15 dark:text-primary">{msg}</div>}

      {tab === "ai" && (
        loading ? (
          <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/20 border-t-primary" /></div>
        ) : (
          <div className="space-y-4">
            {/* Primary provider */}
            <Card><CardContent className="space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-bold"><Sparkles className="size-4 text-primary" /> Provider chính (primary)</h2>
                {config && sourceBadge(config.vilao.source === "db" || config.deepseek.source === "db" ? "db" : "env",
                  config.primary === "vilao" ? config.vilao.hasKey : config.deepseek.hasKey)}
              </div>
              <div className="flex gap-2">
                {(["vilao", "deepseek"] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPrimary(p)}
                    className={cn("flex-1 rounded-lg border p-3 text-left transition-colors",
                      primary === p ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40")}
                  >
                    <div className="flex items-center gap-2">
                      {primary === p
                        ? <Check className="size-4 text-primary" />
                        : <span className="size-4 rounded-full border" />}
                      <span className="text-sm font-semibold">{p === "vilao" ? "Vilao.ai" : "DeepSeek"}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {p === "vilao" ? config?.vilao.model : config?.deepseek.model}
                    </p>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Provider chính được thử trước; nếu lỗi sẽ tự động fallback sang provider còn lại.
              </p>
            </CardContent></Card>

            {/* Vilao config */}
            <Card><CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-bold">Vilao.ai {config?.primary === "vilao" && <Badge className="ml-1 bg-primary/10 text-primary text-[10px]">PRIMARY</Badge>}</h2>
                {config && sourceBadge(config.vilao.source, config.vilao.hasKey)}
              </div>
              <Field label="Base URL" value={vilaoBaseUrl} onChange={setVilaoBaseUrl} placeholder="https://api.vilao.ai/v1/chat/completions" />
              <Field label="Model" value={vilaoModel} onChange={setVilaoModel} placeholder="hpx/Qwen3.8-Max-agent" />
              <Field
                label={`API Key ${config?.vilao.apiKeyMasked ? `(hiện tại: ${config.vilao.apiKeyMasked})` : "(chưa có)"}`}
                value={vilaoApiKey}
                onChange={setVilaoApiKey}
                placeholder="Để trống = giữ key hiện tại"
                type="password"
              />
            </CardContent></Card>

            {/* Deepseek config */}
            <Card><CardContent className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-bold">DeepSeek {config?.primary === "deepseek" && <Badge className="ml-1 bg-primary/10 text-primary text-[10px]">PRIMARY</Badge>}</h2>
                {config && sourceBadge(config.deepseek.source, config.deepseek.hasKey)}
              </div>
              <Field label="Base URL" value={deepseekBaseUrl} onChange={setDeepseekBaseUrl} placeholder="https://api.deepseek.com/v1/chat/completions" />
              <Field label="Model" value={deepseekModel} onChange={setDeepseekModel} placeholder="deepseek-chat" />
              <Field
                label={`API Key ${config?.deepseek.apiKeyMasked ? `(hiện tại: ${config.deepseek.apiKeyMasked})` : "(chưa có)"}`}
                value={deepseekApiKey}
                onChange={setDeepseekApiKey}
                placeholder="Để trống = giữ key hiện tại"
                type="password"
              />
            </CardContent></Card>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={handleSave} disabled={saving} className="gap-1.5">
                {saving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Lưu cấu hình
              </Button>
              <Button variant="outline" onClick={handleTest} disabled={testing} className="gap-1.5">
                {testing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <PlugZap className="h-4 w-4" />}
                Test kết nối LLM
              </Button>
              {config && config.overrides.length > 0 && (
                <Button variant="outline" onClick={handleClearOverride} className="gap-1.5 text-muted-foreground">
                  <RotateCcw className="h-4 w-4" /> Xóa override DB (dùng .env)
                </Button>
              )}
            </div>

            {testResult && (
              <div className={cn("rounded-lg border p-4 text-sm",
                testResult.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
                  : "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200")}>
                {testResult.ok ? (
                  <>
                    <p className="font-bold flex items-center gap-1.5"><Check className="size-4" /> Kết nối thành công</p>
                    <p className="mt-1 text-xs">Provider: <b>{testResult.provider}</b> · Model: <b>{testResult.model}</b> · Latency: <b>{testResult.latencyMs}ms</b></p>
                    {testResult.preview && <p className="mt-1 text-xs opacity-80">Phản hồi: {testResult.preview}</p>}
                  </>
                ) : (
                  <>
                    <p className="font-bold flex items-center gap-1.5"><X className="size-4" /> Kết nối thất bại</p>
                    <p className="mt-1 text-xs">{testResult.error}</p>
                  </>
                )}
              </div>
            )}

            {config && config.overrides.length > 0 && (
              <Card><CardContent className="p-4">
                <p className="mb-2 text-xs font-bold text-muted-foreground">OVERRIDE ĐANG LƯU TRONG DB</p>
                <div className="space-y-1 font-mono text-[11px]">
                  {config.overrides.map((o) => (
                    <div key={o.key} className="flex justify-between gap-3">
                      <span className="text-muted-foreground">{o.key}</span>
                      <span className="truncate">{o.value}</span>
                    </div>
                  ))}
                </div>
              </CardContent></Card>
            )}

            {/* Mascot AI (OpenRouter) config */}
            <Card><CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold">Mascot AI (OpenRouter)</h2>
                  <p className="text-xs text-muted-foreground">
                    Cho phép bé Mochi thỉnh thoảng đọc nội dung màn hình/code, bay đến chỉ duy nhất 1 lỗi nhỏ hoặc châm biếm nhẹ. Tự khóa ở trang thi/quiz/arena và chặn prompt injection.
                  </p>
                </div>
                {mascotAi && sourceBadge(mascotAi.source, mascotAi.hasKey)}
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={mascotAiEnabled}
                    onChange={(e) => setMascotAiEnabled(e.target.checked)}
                    className="size-3.5 rounded border-border"
                  />
                  Bật Mascot AI
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={mascotAiFallback}
                    onChange={(e) => setMascotAiFallback(e.target.checked)}
                    className="size-3.5 rounded border-border"
                  />
                  Dùng LLM chính nếu chưa có key OpenRouter
                </label>
              </div>
              <Field label="Base URL" value={mascotAiBaseUrl} onChange={setMascotAiBaseUrl} placeholder="https://openrouter.ai/api/v1/chat/completions" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Model" value={mascotAiModel} onChange={setMascotAiModel} placeholder="openai/gpt-oss-20b" />
                <Field label="Giới hạn lượt / ngày / học sinh" value={mascotAiLimit} onChange={setMascotAiLimit} placeholder="60" />
              </div>
              <Field
                label={`OpenRouter API Key ${mascotAi?.apiKeyMasked ? `(hiện tại: ${mascotAi.apiKeyMasked})` : "(chưa có — có thể dùng biến OPENROUTER_API_KEY)"}`}
                value={mascotAiKey}
                onChange={setMascotAiKey}
                placeholder="sk-or-v1-... (để trống = giữ key hiện tại)"
                type="password"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button size="sm" onClick={handleSaveMascotAi} disabled={mascotAiSaving} className="gap-1.5">
                  {mascotAiSaving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Lưu Mascot AI
                </Button>
                <Button size="sm" variant="outline" onClick={handleTestMascotAi} disabled={mascotAiTesting} className="gap-1.5">
                  {mascotAiTesting ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
                  Test Mascot AI
                </Button>
                {mascotAiMsg && <span className="text-xs text-muted-foreground">{mascotAiMsg}</span>}
              </div>
              {mascotAiTestRes && (
                <div className={cn("rounded-lg border p-3 text-xs",
                  mascotAiTestRes.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
                    : "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200")}>
                  {mascotAiTestRes.ok ? (
                    <>
                      <p className="font-bold flex items-center gap-1"><Check className="size-3.5" /> Thành công ({mascotAiTestRes.latencyMs}ms · {mascotAiTestRes.model})</p>
                      {mascotAiTestRes.preview && <p className="mt-0.5 opacity-90">{mascotAiTestRes.preview}</p>}
                    </>
                  ) : (
                    <p className="font-bold flex items-center gap-1"><X className="size-3.5" /> {mascotAiTestRes.error}</p>
                  )}
                </div>
              )}
            </CardContent></Card>

            {/* Decision AI (TypeSafe Jev 1.16 · OpenRouter) config */}
            <Card><CardContent className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold">Decision AI (TypeSafe Jev 1.16 · OpenRouter)</h2>
                  <p className="text-xs text-muted-foreground">
                    Mô hình quyết định siêu rẻ ($0.021 / 1M token input, $0 output) qua endpoint <code>/api/v1/decisions</code>. Tự dùng để thẩm định nghi chép bài/AI, phân loại kỹ năng và chọn phương án lộ trình ngày.
                  </p>
                </div>
                {decisionAi && sourceBadge(decisionAi.source, decisionAi.hasKey)}
              </div>
              {decisionAi?.keySource === "mascot_db" && (
                <p className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] leading-normal text-emerald-700 dark:text-emerald-300">
                  Đang dùng chung OpenRouter API Key của Mascot AI ({decisionAi.apiKeyMasked}). Có thể để trống ô key bên dưới.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={decisionAiEnabled}
                    onChange={(e) => setDecisionAiEnabled(e.target.checked)}
                    className="size-3.5 rounded border-border"
                  />
                  Bật Decision AI (Jev 1.16)
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Decisions Endpoint URL" value={decisionAiBaseUrl} onChange={setDecisionAiBaseUrl} placeholder="https://openrouter.ai/api/v1/decisions" />
                <Field label="Model" value={decisionAiModel} onChange={setDecisionAiModel} placeholder="typesafe/jev-1.16" />
              </div>
              <Field
                label={`OpenRouter API Key riêng (tùy chọn) ${decisionAi?.keySource === "decision_db" && decisionAi.apiKeyMasked ? `(hiện tại: ${decisionAi.apiKeyMasked})` : "(để trống = dùng chung key Mascot AI / OPENROUTER_API_KEY)"}`}
                value={decisionAiKey}
                onChange={setDecisionAiKey}
                placeholder="sk-or-v1-... (tùy chọn)"
                type="password"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button size="sm" onClick={handleSaveDecisionAi} disabled={decisionAiSaving} className="gap-1.5">
                  {decisionAiSaving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Lưu Decision AI
                </Button>
                <Button size="sm" variant="outline" onClick={handleTestDecisionAi} disabled={decisionAiTesting} className="gap-1.5">
                  {decisionAiTesting ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
                  Test Jev 1.16
                </Button>
                {decisionAiMsg && <span className="text-xs text-muted-foreground">{decisionAiMsg}</span>}
              </div>
              {decisionAiTestRes && (
                <div className={cn("rounded-lg border p-3 text-xs",
                  decisionAiTestRes.ok ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
                    : "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200")}>
                  {decisionAiTestRes.ok ? (
                    <>
                      <p className="font-bold flex items-center gap-1"><Check className="size-3.5" /> Thành công ({decisionAiTestRes.latencyMs}ms · {decisionAiTestRes.model})</p>
                      {decisionAiTestRes.preview && <p className="mt-0.5 opacity-90">{decisionAiTestRes.preview}</p>}
                    </>
                  ) : (
                    <p className="font-bold flex items-center gap-1"><X className="size-3.5" /> {decisionAiTestRes.error}</p>
                  )}
                </div>
              )}
            </CardContent></Card>
          </div>
        )
      )}

      {tab === "seasonal" && (
        !seasonal ? (
          <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/20 border-t-primary" /></div>
        ) : (
          <div className="space-y-4">
            {/* Saved Theme Presets Library */}
            <Card><CardContent className="space-y-3.5 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-4 text-amber-500" />
                  <h2 className="font-bold">Thư viện Theme đã lưu</h2>
                </div>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium leading-normal text-muted-foreground">
                  {seasonal.savedPresets.length} preset · luôn khôi phục được
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Sau mùa lễ hội, admin có thể tắt theme về mặc định bất kỳ lúc nào — preset <strong>Mùa đông &amp; Giáng sinh 2026</strong> luôn được giữ lại để năm sau bật lại bằng 1 cú bấm.
              </p>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {/* Default non-festive option */}
                <div
                  className={cn(
                    "flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 transition-colors",
                    seasonal.activeTheme === "none"
                      ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                      : "border-border bg-card",
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">Mặc định CodeClass</p>
                      {seasonal.activeTheme === "none" && (
                        <Badge className="bg-primary text-primary-foreground text-[10px]">Đang dùng</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-normal text-muted-foreground">
                      Tắt toàn bộ dây đèn, tuyết rơi, góc thông và mũ Noel; giữ giao diện học tập chuẩn.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="xs"
                      variant={seasonal.activeTheme === "none" ? "secondary" : "outline"}
                      disabled={seasonalSaving || seasonal.activeTheme === "none"}
                      onClick={() => void disableSeasonalNow()}
                      className="gap-1"
                    >
                      <RotateCcw className="size-3" />
                      {seasonal.activeTheme === "none" ? "Đang hoạt động" : "Tắt lễ hội"}
                    </Button>
                  </div>
                </div>

                {/* Built-in + Custom saved presets */}
                {seasonal.savedPresets.map((preset) => {
                  const isActivePreset =
                    seasonal.activeTheme === preset.config.activeTheme &&
                    seasonal.intensity === preset.config.intensity &&
                    seasonal.snowEnabled === preset.config.snowEnabled &&
                    seasonal.headerDecorEnabled === preset.config.headerDecorEnabled &&
                    seasonal.cornerDecorEnabled === preset.config.cornerDecorEnabled &&
                    seasonal.santaSleighEnabled === preset.config.santaSleighEnabled &&
                    seasonal.mochiSantaHat === preset.config.mochiSantaHat;
                  return (
                    <div
                      key={preset.id}
                      className={cn(
                        "flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 transition-colors",
                        isActivePreset
                          ? "border-emerald-600/50 bg-emerald-500/10 ring-1 ring-emerald-500/30"
                          : "border-border bg-card",
                      )}
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <p className="text-sm font-semibold">{preset.name}</p>
                          <div className="flex items-center gap-1">
                            {preset.builtIn && (
                              <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold leading-normal text-sky-700 dark:text-sky-300">
                                Có sẵn
                              </span>
                            )}
                            {isActivePreset && (
                              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold leading-normal text-white">
                                Đang bật
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-1 text-[11px] leading-normal text-muted-foreground">
                          {preset.description ||
                            `Chế độ ${preset.config.intensity === "full" ? "Tràn ngập" : "Ấm cúng"} · Lời chúc: "${preset.config.bannerGreeting}"`}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="xs"
                          variant={isActivePreset ? "secondary" : "default"}
                          disabled={seasonalSaving || isActivePreset}
                          onClick={() => void applySavedPreset(preset)}
                          className="gap-1"
                        >
                          <Play className="size-3" />
                          {isActivePreset ? "Đang bật" : "Bật preset này"}
                        </Button>
                        {!preset.builtIn && (
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={seasonalSaving}
                            onClick={() => void deleteSavedPreset(preset.id, preset.name)}
                            className="gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="size-3" />
                            Xóa
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Save current config as a new preset */}
              <div className="flex flex-col gap-2 rounded-xl border border-dashed border-border bg-muted/25 p-3 sm:flex-row sm:items-center">
                <input
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="Tên preset mới (vd: Giáng sinh dịu nhẹ cho mùa thi)..."
                  className="h-8 flex-1 rounded-lg border border-input bg-background px-3 text-xs outline-none focus:border-primary"
                />
                <Button
                  size="xs"
                  variant="outline"
                  disabled={seasonalSaving || !newPresetName.trim()}
                  onClick={() => void saveAsPreset()}
                  className="gap-1.5"
                >
                  <BookmarkPlus className="size-3.5" />
                  Lưu cấu hình hiện tại thành Preset
                </Button>
              </div>
            </CardContent></Card>

            {/* Detailed Live Controls */}
            <Card><CardContent className="space-y-4 p-5">
              <div className="flex items-center gap-2">
                <Snowflake className="size-4 text-sky-500" />
                <h2 className="font-bold">Tinh chỉnh giao diện Mùa đông &amp; Giáng sinh</h2>
              </div>
              <p className="text-xs text-muted-foreground">
                Điều khiển chi tiết hiệu ứng trên toàn hệ thống (Header dây đèn &amp; băng tuyết, 4 góc thông, xe tuần lộc bay, Sidebar làng tuyết, thẻ card phủ sương, Login, Dashboard, Cây Đậu Thần và mũ Noel cho bé Mochi). Học sinh vẫn có nút tự tắt tuyết trên Topbar.
              </p>

              {/* Intensity selector */}
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    {
                      id: "full",
                      title: "Tràn ngập lễ hội (Full)",
                      desc: "Đủ băng tuyết header, 4 góc thông + đồi tuyết, quả châu đung đưa, xe tuần lộc bay qua màn hình.",
                    },
                    {
                      id: "cozy",
                      title: "Ấm cúng nhẹ nhàng (Cozy)",
                      desc: "Dây đèn lấp lánh dịu, vật phẩm nhỏ gọn 2 bên góc, ẩn xe tuần lộc bay để tập trung học.",
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setSeasonal({ ...seasonal, activeTheme: "winter_christmas", intensity: opt.id })
                    }
                    className={cn(
                      "rounded-xl border p-3 text-left transition-colors",
                      seasonal.activeTheme === "winter_christmas" && seasonal.intensity === opt.id
                        ? "border-primary bg-primary/10 ring-1 ring-primary/40"
                        : "border-border hover:bg-muted/40",
                    )}
                  >
                    <p className="text-sm font-semibold">{opt.title}</p>
                    <p className="mt-0.5 text-[11px] leading-normal text-muted-foreground">{opt.desc}</p>
                  </button>
                ))}
              </div>

              <div className="grid gap-2.5 pt-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
                {(
                  [
                    ["snowEnabled", "Hiệu ứng tuyết rơi nền"],
                    ["decorationsEnabled", "Bật toàn bộ vật phẩm lễ hội"],
                    ["headerDecorEnabled", "Trang trí Header (dây đèn & băng tuyết)"],
                    ["cornerDecorEnabled", "Trang trí 4 góc & đồi tuyết toàn web"],
                    ["santaSleighEnabled", "Xe tuần lộc bay ngang định kỳ"],
                    ["mochiSantaHat", "Đội mũ Noel cho bé Mochi"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2 font-medium"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(seasonal[key])}
                      onChange={(e) => setSeasonal({ ...seasonal, [key]: e.target.checked })}
                      className="size-3.5 rounded border-border accent-primary"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <Field
                label="Lời chúc banner lễ hội"
                value={seasonal.bannerGreeting}
                onChange={(v) => setSeasonal({ ...seasonal, bannerGreeting: v })}
                placeholder="Giáng sinh ấm áp cùng CodeClass!"
              />

              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={saveSeasonal} disabled={seasonalSaving} className="gap-1.5">
                  {seasonalSaving ? <RefreshCw className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                  Lưu &amp; áp dụng ngay
                </Button>
                {seasonal.activeTheme === "winter_christmas" && (
                  <Button size="sm" variant="outline" onClick={() => void disableSeasonalNow()} disabled={seasonalSaving} className="gap-1.5">
                    <RotateCcw className="size-3.5" />
                    Tắt tạm sau mùa lễ
                  </Button>
                )}
              </div>
            </CardContent></Card>

            {/* Complete 21-sprite preview gallery */}
            <Card><CardContent className="space-y-3 p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Bộ đồ họa Mùa đông &amp; Giáng sinh vẽ tay (21 sprite + 1 backdrop)
              </p>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-7">
                {[
                  "christmas-tree",
                  "snowman-mochi",
                  "gift-pile",
                  "cozy-cocoa-lantern",
                  "wreath-holly",
                  "bauble-red",
                  "bauble-gold",
                  "santa-hat",
                  "holly-sprig",
                  "bell-ribbon",
                  "winter-garland",
                  "reindeer-cute",
                  "santa-sleigh",
                  "stocking-fireplace",
                  "gingerbread-house",
                  "snow-globe",
                  "icicle-snow-trim",
                  "corner-pine-left",
                  "corner-pine-right",
                  "snowbank-left",
                  "snowbank-right",
                ].map((name) => (
                  <div
                    key={name}
                    className="flex flex-col items-center gap-1 rounded-xl border border-border bg-muted/30 p-2"
                  >
                    <img
                      src={`/winter/sprites/${name}.webp`}
                      alt={name}
                      loading="lazy"
                      className="h-14 w-auto object-contain"
                    />
                    <span className="max-w-full truncate text-[10px] text-muted-foreground">{name}</span>
                  </div>
                ))}
              </div>
            </CardContent></Card>
          </div>
        )
      )}

      {tab === "announcement" && (
        !ann ? (
          <div className="flex justify-center py-20"><div className="h-8 w-8 animate-spin rounded-full border-4 border-primary/20 border-t-primary" /></div>
        ) : (
          <div className="space-y-4">
            <Card><CardContent className="space-y-4 p-5">
              <div className="flex items-center gap-2">
                <Megaphone className="size-4 text-primary" />
                <h2 className="font-bold">Thông báo toàn cục (popup)</h2>
              </div>
              <p className="text-xs text-muted-foreground">
                Popup hiện cho mọi tài khoản đăng nhập. Admin có thể bật/tắt, chọn tần suất hiển thị và sửa toàn bộ nội dung.
              </p>

              {/* On/off */}
              <label className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <p className="text-sm font-medium">Bật popup</p>
                  <p className="text-xs text-muted-foreground">Tắt = không ai thấy popup này.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ann.enabled}
                  onClick={() => setAnn({ ...ann, enabled: !ann.enabled })}
                  className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", ann.enabled ? "bg-primary" : "bg-muted-foreground/30")}
                >
                  <span className={cn("absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform", ann.enabled && "translate-x-5")} />
                </button>
              </label>

              {/* Mode */}
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Cách hiển thị</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    ["never", "Không bao giờ", "Không hiện popup (dù vẫn bật 'Bật popup')"],
                    ["once", "Một lần", "Hiện đúng 1 lần duy nhất trên mỗi trình duyệt"],
                    ["daily", "Theo ngày", "Hiện nhiều lần nhất mỗi ngày (đặt số lần bên dưới)"],
                    ["always", "Liên tục", "Hiện mỗi lần vào / quay lại web"],
                  ] as const).map(([val, label, desc]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAnn({ ...ann, mode: val })}
                      className={cn("rounded-lg border p-3 text-left transition-colors", ann.mode === val ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/40")}
                    >
                      <div className="flex items-center gap-2">
                        {ann.mode === val ? <Check className="size-4 text-primary" /> : <span className="size-4 rounded-full border" />}
                        <span className="text-sm font-semibold">{label}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">{desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* timesPerDay only for daily */}
              {ann.mode === "daily" && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">Số lần hiện mỗi ngày</span>
                  <input
                    type="number" min={1} max={99}
                    value={ann.timesPerDay}
                    onChange={(e) => setAnn({ ...ann, timesPerDay: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-32 rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                  />
                </label>
              )}
            </CardContent></Card>

            {/* Content editing */}
            <Card><CardContent className="space-y-3 p-5">
              <h2 className="font-bold">Nội dung</h2>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">Tiêu đề</span>
                <input
                  value={ann.title}
                  onChange={(e) => setAnn({ ...ann, title: e.target.value })}
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                  placeholder="Thông báo hệ thống"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">
                  Nội dung (mỗi đoạn cách nhau một dòng trống; bắt đầu đoạn bằng <code className="rounded bg-muted px-1">!callout</code> để làm nổi bật)
                </span>
                <textarea
                  value={ann.body}
                  onChange={(e) => setAnn({ ...ann, body: e.target.value })}
                  rows={8}
                  className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                />
              </label>
            </CardContent></Card>

            <div className="flex items-center gap-2">
              <Button onClick={saveAnn} disabled={annSaving} className="gap-1.5">
                {annSaving ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Lưu thông báo
              </Button>
              {ann.updatedBy && <span className="text-xs text-muted-foreground">Cập nhật bởi: {ann.updatedBy}</span>}
            </div>
          </div>
        )
      )}

      {tab === "links" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <LinkCard to="/admin/ai-tools" icon={<Wand2 className="h-5 w-5" />} title="AI Playground" desc="Chat với AI để tạo/sửa nội dung khóa học (preview + execute)." />
          <LinkCard to="/admin/quiz-bank" icon={<Database className="h-5 w-5" />} title="Quiz Bank" desc="Duyệt, lọc và phân loại câu hỏi trắc nghiệm bằng AI." />
          <LinkCard to="/admin/skill-tags" icon={<Tag className="h-5 w-5" />} title="Duyệt tag kỹ năng" desc="Xem đề xuất skill của AI cho quiz/problem trước khi duyệt." />
          <LinkCard to="/admin/engine-config" icon={<ListChecks className="h-5 w-5" />} title="Mastery Engine" desc="Chọn engine tính mastery (EWMA/BKT) và các thông số." />
          <LinkCard to="/admin/server" icon={<Activity className="h-5 w-5" />} title="Hiệu năng server" desc="Giám sát CPU, RAM, độ trễ API theo thời gian thực." />
          <LinkCard to="/admin/rec-logs" icon={<Server className="h-5 w-5" />} title="Recommendation Logs" desc="Audit trail các khuyến nghị học tập đã sinh." />
        </div>
      )}
    </div>
  );
}

function Field({ label, value, onChange, placeholder, type = "text" }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
        autoComplete="off"
      />
    </label>
  );
}

function LinkCard({ to, icon, title, desc }: { to: string; icon: React.ReactNode; title: string; desc: string }) {
  return (
    <a href={to} className="group rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:border-primary/40 hover:shadow-md">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{icon}</div>
        <div>
          <p className="font-semibold group-hover:text-primary">{title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>
        </div>
      </div>
    </a>
  );
}