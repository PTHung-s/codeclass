import { useEffect, useRef, useState } from "react";
import Editor, { DiffEditor, type OnMount } from "@monaco-editor/react";
import { ChevronDown, Play, Plus, Square, Wrench } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import api from "../../../lib/api";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "../../../components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../components/ui/tabs";
import { cn } from "../../../lib/utils";
import { useDarkMode } from "../../../hooks/useDarkMode";
import { robotError, type Room } from "./RobotArena";

interface Block { id: string; name: string; code: string }
export interface RobotRun {
  id: string; blockId: string; status: "compiling" | "running" | "done" | "stopped" | "error";
  output: string; error: string | null; result: number | null;
}
interface Version extends Block {
  key: string; library: string; at: number; status: string; output?: string; result?: number | null; input?: number;
}
interface Project { blocks: Block[]; library: string; versions: Version[] }
interface ChainRun { blocks: Block[]; library: string; step: number; runId: string; input: number; startedAt: number }

const previousStarter = "// Xem ô ngay bên phải\ncout << map[row()][col() + 1] << endl;\nmove(RIGHT);";
const starter = "robotx++;";
const freshProject = (): Project => ({ blocks: [{ id: "start", name: "Khối đầu tiên", code: starter }], library: "", versions: [] });
const active = (run: RobotRun) => run.status === "compiling" || run.status === "running";
const editorOptions = { minimap: { enabled: false }, fontSize: 13, lineHeight: 20, padding: { top: 6, bottom: 6 }, scrollBeyondLastLine: false, automaticLayout: true };
const statusLabels: Record<string, string> = {
  compiling: "Đang biên dịch", running: "Đang chạy", done: "Hoàn tất", stopped: "Đã dừng", error: "Có lỗi", saved: "Đã lưu",
};

function loadProject(key: string): Project {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "null") as Project | null;
    if (data?.blocks?.length && Array.isArray(data.versions) && typeof data.library === "string") {
      return { ...data, blocks: data.blocks.map((block) => block.code === previousStarter ? { ...block, code: starter } : block) };
    }
  } catch { /* use a fresh workspace */ }
  return freshProject();
}

export default function RobotEditor({ room, userId, canRun }: { room: Room; userId: string; canRun: boolean }) {
  const { dark } = useDarkMode();
  const storageKey = `codeclass:robot:${userId}`;
  const [project, setProject] = useState(() => loadProject(storageKey));
  const [selected, setSelected] = useState(project.blocks[0].id);
  const [mode, setMode] = useState<"blocks" | "console">("blocks");
  const [line, setLine] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [outputOverride, setOutputOverride] = useState<{ key: string; open: boolean } | null>(null);
  const [compare, setCompare] = useState<Version | null>(null);
  const [view, setView] = useState<Version | null>(null);
  const [chain, setChain] = useState<string[]>([]);
  const [appendId, setAppendId] = useState(project.blocks[0].id);
  const [chainRun, setChainRun] = useState<ChainRun | null>(null);
  const [chainBusy, setChainBusy] = useState(false);
  const chainGeneration = useRef(0);
  const seenChainRunId = useRef<string | null>(null);
  const client = useQueryClient();
  const editor = useRef<Parameters<OnMount>[0] | null>(null);
  const monaco = useRef<Parameters<OnMount>[1] | null>(null);
  const block = project.blocks.find(({ id }) => id === selected) ?? project.blocks[0];
  const activeBlock = (mode === "console" ? "_console" : block.id);
  const currentRuns = room.runs.filter(({ blockId }) => blockId === activeBlock);
  const otherRuns = room.runs.filter((run) => run.blockId !== activeBlock && active(run));
  const running = currentRuns.find((run) => run.status === "running");
  const latest = currentRuns[currentRuns.length - 1];
  const activeVersion = project.versions.find(({ key }) => key === running?.id);
  const latestVersion = project.versions.find(({ key }) => key === latest?.id);
  const outputKey = error ? `error:${error}` : latest?.id ?? activeBlock;
  const outputOpen = outputOverride?.key === outputKey ? outputOverride.open
    : Boolean(error || latest?.error || latest?.output || (latest?.result ?? 0) !== 0);
  const draftError = mode === "blocks" && latestVersion?.code === block.code ? latest?.error : null;
  const consoleCommand = mode === "console" && latest?.status === "done" ? latestVersion?.code : undefined;
  const endpoint = `/robot-arena/${room.id}`;
  const refresh = () => client.invalidateQueries({ queryKey: ["robot-room", room.id] });

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(project)); } catch { /* workspace remains usable */ }
  }, [project, storageKey]);

  useEffect(() => {
    if (consoleCommand) setLine((value) => value.trim() === consoleCommand.trim() ? "" : value);
  }, [consoleCommand, latest?.id]);

  useEffect(() => {
    const runById = new Map(room.runs.map((run) => [run.id, run]));
    setProject((previous) => {
      const versions = previous.versions.map((version) => {
        const run = runById.get(version.key);
        if (!run || version.status === run.status) return version;
        return { ...version, status: run.status, output: run.error || run.output, result: run.result };
      });
      return versions.some((value, index) => value !== previous.versions[index]) ? { ...previous, versions } : previous;
    });
  }, [room.runs]);

  useEffect(() => {
    const model = editor.current?.getModel();
    if (!model || !monaco.current) return;
    const syntax = typeof draftError === "string" ? /block\.cpp:(\d+):(\d+): error: ([^\n]+)/.exec(draftError) : null;
    monaco.current.editor.setModelMarkers(model, "robot-cpp", syntax ? [{
      severity: monaco.current.MarkerSeverity.Error,
      startLineNumber: Number(syntax[1]), endLineNumber: Number(syntax[1]),
      startColumn: Number(syntax[2]), endColumn: Number(syntax[2]) + 1, message: syntax[3],
    }] : []);
  }, [draftError, block.id, mode]);

  const updateBlock = (patch: Partial<Pick<Block, "name" | "code">>) =>
    setProject((state) => ({ ...state, blocks: state.blocks.map((item) => item.id === block.id ? { ...item, ...patch } : item) }));

  function addBlock(code = starter, name = "Khối mới") {
    const newBlock = { id: crypto.randomUUID(), name, code };
    setProject((state) => ({ ...state, blocks: [...state.blocks, newBlock] }));
    setSelected(newBlock.id);
    setMode("blocks");
  }

  function remember(value: Block, key: string, library: string, status: string, input?: number) {
    setProject((state) => ({
      ...state, versions: [{ ...value, key, library, at: Date.now(), status, input }, ...state.versions].slice(0, 32),
    }));
  }

  async function launch(value: Block, library = project.library, input = 0) {
    const response = await api.post<{ id: string }>(`${endpoint}/runs`, { blockId: value.id, code: value.code, library, input });
    remember(value, response.data.id, library, "compiling", input);
    void refresh();
    return response.data.id;
  }

  async function run(value: Block, library = project.library, input = 0) {
    if (!canRun || !value.code.trim() || submitting) return;
    setSubmitting(true);
    setError("");
    setOutputOverride(null);
    try { await launch(value, library, input); }
    catch (cause) { setError(robotError(cause)); }
    finally { setSubmitting(false); }
  }

  async function stop(runId: string) {
    await api.delete(`${endpoint}/runs/${runId}`);
    void refresh();
  }

  async function advance(blocks: Block[], library: string, step: number, input: number) {
    const next = blocks[step];
    if (!next || !canRun) { setChainRun(null); return; }
    const generation = ++chainGeneration.current;
    setChainBusy(true);
    try {
      const runId = await launch(next, library, input);
      if (generation !== chainGeneration.current) { await stop(runId); return; }
      seenChainRunId.current = null;
      setChainRun({ blocks, library, step, input, runId, startedAt: Date.now() });
    } catch (cause) {
      setError(robotError(cause));
      setChainRun(null);
    } finally { setChainBusy(false); }
  }

  useEffect(() => {
    if (!chainRun || chainBusy) return;
    if (!canRun) {
      setChainRun(null);
      return;
    }
    const actual = room.runs.find(({ id }) => id === chainRun.runId);
    if (!actual) {
      if (seenChainRunId.current === chainRun.runId || Date.now() - chainRun.startedAt > 5_000) {
        setChainRun(null);
      }
      return;
    }
    seenChainRunId.current = chainRun.runId;
    if (actual.status === "done") void advance(chainRun.blocks, chainRun.library, chainRun.step + 1, actual.result ?? 0);
    else if (!active(actual)) setChainRun(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chainRun, chainBusy, room.runs, canRun]);

  async function controlChain(skip: boolean) {
    if (!chainRun || chainBusy) return;
    setChainBusy(true);
    try {
      await stop(chainRun.runId);
      setChainRun(null);
      if (skip) await advance(chainRun.blocks, chainRun.library, chainRun.step + 1, chainRun.input);
    } catch (cause) { setError(robotError(cause)); }
    finally { setChainBusy(false); }
  }

  const consoleMode = mode === "console";
  const canLaunch = canRun && !submitting && (consoleMode ? line.trim() && !currentRuns.some(active) : block.code.trim() && latest?.status !== "compiling");
  const output = error || latest?.error || latest?.output || (latest?.result != null ? `Giá trị trả về: ${latest.result}` : "");
  const versionOpen = Boolean(view || compare);

  function clearVersion() {
    setView(null);
    setCompare(null);
  }

  return (
    <aside id="robot-code" aria-label="Soạn code C++" className="robot-editor flex min-h-0 min-w-0 flex-col bg-card">
      <Dialog open={toolsOpen || versionOpen} onOpenChange={(open) => { setToolsOpen(open); if (!open) clearVersion(); }}>
        <form className="flex shrink-0 flex-wrap items-center gap-1 border-b px-1.5 py-1" onSubmit={(event) => {
          event.preventDefault();
          if (canLaunch) void run(consoleMode ? { id: "_console", name: "Bàn lệnh", code: line } : block);
        }}>
          <div className="flex shrink-0 items-center gap-0.5 border-r pr-1" role="group" aria-label="Chế độ viết code">
            <Button type="button" size="sm" variant={consoleMode ? "ghost" : "secondary"} aria-pressed={!consoleMode} onClick={() => setMode("blocks")}>Khối code</Button>
            <Button type="button" size="sm" variant={consoleMode ? "secondary" : "ghost"} aria-pressed={consoleMode} onClick={() => setMode("console")}>Bàn lệnh</Button>
          </div>
          <div className="flex min-w-32 flex-1 items-center gap-1">
            {consoleMode ? <Input className="h-8 min-w-0 flex-1 font-mono" aria-label="Nhập một dòng C++" placeholder="robotx++" value={line} maxLength={1000} onChange={(event) => setLine(event.target.value)} /> : <>
              <select aria-label="Chọn khối" className="h-8 min-w-0 flex-1 rounded-md border bg-card px-2 text-sm" value={block.id} onChange={(event) => setSelected(event.target.value)}>
                {project.blocks.map(({ id, name }) => <option key={id} value={id}>{name || "Khối chưa đặt tên"}{room.runs.some((run) => run.blockId === id && active(run)) ? " •" : ""}</option>)}
              </select>
              <Button type="button" size="icon-sm" variant="ghost" aria-label="Thêm khối" title="Thêm khối" onClick={() => addBlock()}><Plus /></Button>
            </>}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <Button type="submit" size="sm" disabled={!canLaunch} title={running && !consoleMode ? "Chạy bản nháp" : undefined}><Play /> Chạy</Button>
            <Button type="button" size="sm" variant="outline" disabled={!currentRuns.some(active)} onClick={() => {
              void Promise.all(currentRuns.filter(active).map((item) => stop(item.id))).catch((cause) => setError(robotError(cause)));
            }}><Square /> Dừng</Button>
            <DialogTrigger render={<Button type="button" size="icon-sm" variant="ghost" aria-label="Công cụ" title="Công cụ" />}><Wrench /></DialogTrigger>
          </div>
        </form>
        {consoleMode ? <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words px-2.5 py-1.5 text-sm">{room.consoleLines.join("\n")}</pre> :
          <div className="min-h-0 flex-1 overflow-hidden">
            <Editor height="100%" language="cpp" theme={dark ? "vs-dark" : "vs"} value={block.code} path={`robot-${block.id}.cpp`} options={editorOptions}
              onChange={(code) => updateBlock({ code: code ?? "" })}
              onMount={(instance, library) => { editor.current = instance; monaco.current = library; }} />
          </div>}
        {otherRuns.length > 0 && <ul className="max-h-16 shrink-0 divide-y overflow-auto border-t px-2">
          {otherRuns.map((run) => <li key={run.id} className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate">{run.blockId === "_console" ? "Bàn lệnh" : project.blocks.find(({ id }) => id === run.blockId)?.name} · {statusLabels[run.status]}</span>
            <Button size="xs" variant="ghost" onClick={() => void stop(run.id).catch((cause) => setError(robotError(cause)))}>Dừng</Button>
          </li>)}
        </ul>}
        <section aria-label="Kết quả chạy" className="shrink-0 border-t bg-muted/30 text-xs">
          <div className="flex items-center gap-1 px-1.5">
            <button type="button" className="flex min-h-8 min-w-0 items-center gap-1.5 rounded px-1 hover:bg-muted disabled:hover:bg-transparent" disabled={!output}
              aria-expanded={outputOpen && Boolean(output)} aria-controls="robot-run-output" onClick={() => setOutputOverride({ key: outputKey, open: !outputOpen })}>
              <ChevronDown className={cn("size-3.5 shrink-0", outputOpen && "rotate-180")} />
              <span className="shrink-0 font-medium">Kết quả</span>
              <span role="status" className={cn("truncate", error || latest?.error ? "text-destructive" : "text-muted-foreground")}>
                {error ? "Có lỗi" : latest ? statusLabels[latest.status] : ""}
              </span>
            </button>
            {activeVersion && <Button size="xs" variant="ghost" onClick={() => setView(activeVersion)}>Xem bản đang chạy</Button>}
          </div>
          <pre id="robot-run-output" hidden={!outputOpen || !output} role={error || latest?.error ? "alert" : undefined}
            className="robot-run-output overflow-auto whitespace-pre-wrap break-words border-t bg-card px-2.5 py-1.5">{output}</pre>
        </section>

        <DialogContent className={cn("max-h-[90dvh] gap-2.5 overflow-auto p-3 sm:max-w-lg", compare && "sm:max-w-4xl")}>
          <DialogHeader className="min-h-7 pr-8"><DialogTitle>{compare ? "So sánh với bản nháp" : view ? view.name : "Công cụ"}</DialogTitle></DialogHeader>
          {toolsOpen && versionOpen && <Button className="justify-self-start" variant="ghost" size="xs" onClick={clearVersion}>Về công cụ</Button>}
          {compare && <DiffEditor height="min(360px, 50dvh)" language="cpp" theme={dark ? "vs-dark" : "vs"} original={compare.code} modified={block.code}
            options={{ ...editorOptions, readOnly: true }} />}
          {view && <div className="max-h-[60dvh] space-y-2 overflow-auto text-xs">
            <pre className="overflow-auto rounded-md bg-muted p-2">{view.code}</pre>
            {view.library && <details><summary>Thư viện phiên bản</summary><pre className="mt-1 overflow-auto bg-muted p-2">{view.library}</pre></details>}
            {(view.output || view.result != null) && <pre className="whitespace-pre-wrap">{view.output}{view.result != null && `\nGiá trị trả về: ${view.result}`}</pre>}
          </div>}
          {toolsOpen && <div hidden={versionOpen} className="space-y-2">
            {consoleMode ? <div className="flex flex-wrap gap-1">
              <Button size="xs" variant="outline" disabled={!room.consoleLines.length} onClick={() => {
                const code = room.consoleLines.map((item) => /[;{}]$/.test(item.trim()) ? item : `cout << (${item}) << endl;`).join("\n");
                addBlock(code, "Lệnh đã thử");
                setToolsOpen(false);
              }}>Lưu thành khối</Button>
              <Button size="xs" variant="ghost" onClick={() => {
                setToolsOpen(false);
                void api.delete(`${endpoint}/console`).then(refresh).catch((cause) => setError(robotError(cause)));
              }}>Đặt lại bàn lệnh</Button>
            </div> : <div className="flex items-center gap-1.5">
              <label htmlFor="robot-block-name" className="shrink-0 text-xs text-muted-foreground">Tên khối</label>
              <Input id="robot-block-name" className="h-8 min-w-0 flex-1" value={block.name} onChange={(event) => updateBlock({ name: event.target.value })} maxLength={80} />
              <Button size="sm" variant="outline" onClick={() => { remember(block, crypto.randomUUID(), project.library, "saved"); setToolsOpen(false); }}>Lưu bản</Button>
            </div>}
            <Tabs defaultValue="library" className="gap-1.5">
              <TabsList className="h-auto max-w-full flex-wrap" aria-label="Công cụ C++">
                <TabsTrigger value="library" className="px-2 text-xs">Thư viện</TabsTrigger>
                <TabsTrigger value="history" className="px-2 text-xs">Lịch sử</TabsTrigger>
                <TabsTrigger value="chain" className="px-2 text-xs">Ghép khối</TabsTrigger>
                <TabsTrigger value="reference" className="px-2 text-xs">Lệnh C++</TabsTrigger>
              </TabsList>
              <TabsContent value="library">
                <textarea aria-label="Thư viện hàm C++" className="min-h-32 w-full rounded-md border bg-background p-2 font-mono text-xs" value={project.library}
                  maxLength={12000} onChange={(event) => setProject((state) => ({ ...state, library: event.target.value }))} />
              </TabsContent>
              <TabsContent value="history" className="max-h-[45dvh] divide-y overflow-auto">
                {!project.versions.length && <p className="py-1 text-xs text-muted-foreground">Chưa có bản lưu.</p>}
                {project.versions.map((version) => <div className="py-1" key={version.key}>
                  <p className="text-xs">{version.name} · {new Date(version.at).toLocaleTimeString("vi-VN")} · {statusLabels[version.status]}</p>
                  <div className="flex flex-wrap gap-1">
                    <Button variant="ghost" size="xs" onClick={() => setView(version)}>Xem</Button>
                    <Button variant="ghost" size="xs" onClick={() => setCompare(version)}>So với nháp</Button>
                    {version.id !== "_console" && <Button variant="ghost" size="xs" disabled={!canRun || submitting} onClick={() => { setToolsOpen(false); void run(version, version.library, version.input); }}>Chạy lại</Button>}
                    <Button variant="ghost" size="xs" onClick={() => { addBlock(version.code, `${version.name} (bản sao)`); setToolsOpen(false); }}>Sao chép</Button>
                  </div>
                </div>)}
              </TabsContent>
              <TabsContent value="chain" className="space-y-1.5">
                <div className="flex gap-1.5">
                  <select aria-label="Khối để ghép" className="min-w-0 flex-1 rounded-md border bg-card px-2 text-xs" value={appendId} onChange={(event) => setAppendId(event.target.value)}>
                    {project.blocks.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
                  </select>
                  <Button variant="outline" size="xs" onClick={() => setChain((ids) => [...ids, appendId])} disabled={!!chainRun || chainBusy || chain.length >= 12}>Thêm bước</Button>
                </div>
                {chain.length > 0 && <ol className="max-h-[35dvh] divide-y overflow-auto">
                  {chain.map((id, index) => <li key={index} className="flex items-center justify-between gap-1 text-xs">
                    <span>{index + 1}. {project.blocks.find((item) => item.id === id)?.name}{chainRun?.step === index && " · Đang chạy"}</span>
                    <Button variant="ghost" size="xs" disabled={!!chainRun || chainBusy} onClick={() => setChain((ids) => ids.filter((_, item) => item !== index))}>Bỏ</Button>
                  </li>)}
                </ol>}
                <div className="flex flex-wrap gap-1">
                  <Button size="xs" disabled={!canRun || !chain.length || !!chainRun || chainBusy} onClick={() => {
                    const blocks = chain.flatMap((id) => project.blocks.filter((item) => item.id === id));
                    setToolsOpen(false);
                    void advance(blocks, project.library, 0, 0);
                  }}>Chạy chuỗi</Button>
                  <Button size="xs" variant="outline" disabled={!chainRun || chainBusy} onClick={() => void controlChain(true)}>Bỏ qua bước</Button>
                  <Button size="xs" variant="outline" disabled={!chainRun || chainBusy} onClick={() => void controlChain(false)}>Dừng chuỗi</Button>
                </div>
              </TabsContent>
              <TabsContent value="reference" className="space-y-1.5 text-xs text-muted-foreground">
                <p><code>robotid</code> là số robot. <code>robotx</code> là cột, <code>roboty</code> là hàng.</p>
                <p><code>robotx++;</code> đi phải một ô. <code>roboty--;</code> đi lên một ô. Bước vào ô đối thủ để hạ robot đó.</p>
                <p><code>map[roboty][robotx]</code> đọc ô hiện tại. Ô trống là 0, tường là -1, ngoài tầm nhìn là <code>UNKNOWN</code>.</p>
                <p>Đặt hàm dùng chung trong thư viện. Dùng <code>return</code> và <code>input</code> để truyền số nguyên giữa các khối.</p>
              </TabsContent>
            </Tabs>
          </div>}
        </DialogContent>
      </Dialog>
    </aside>
  );
}
