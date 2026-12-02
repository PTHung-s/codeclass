import { useEffect, useRef, useState } from "react";
import Editor, { DiffEditor, type OnMount } from "@monaco-editor/react";
import { Play, Plus, Square } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import api from "../../../lib/api";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../../components/ui/dialog";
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
interface ChainRun { blocks: Block[]; library: string; step: number; runId: string; input: number }

const starter = "// Xem ô ngay bên phải\ncout << map[row()][col() + 1] << endl;\nmove(RIGHT);";
const freshProject = (): Project => ({ blocks: [{ id: "start", name: "Khối đầu tiên", code: starter }], library: "", versions: [] });
const active = (run: RobotRun) => run.status === "compiling" || run.status === "running";
const editorOptions = { minimap: { enabled: false }, fontSize: 13, scrollBeyondLastLine: false, automaticLayout: true };
const statusLabels: Record<string, string> = {
  compiling: "Đang biên dịch", running: "Đang chạy", done: "Hoàn tất", stopped: "Đã dừng", error: "Có lỗi", saved: "Đã lưu",
};

function loadProject(key: string): Project {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "null") as Project | null;
    if (data?.blocks?.length && Array.isArray(data.versions) && typeof data.library === "string") return data;
  } catch { /* use a fresh workspace */ }
  return freshProject();
}

export default function RobotEditor({ room, userId, canRun }: { room: Room; userId: string; canRun: boolean }) {
  const storageKey = `codeclass:robot:${userId}`;
  const [project, setProject] = useState(() => loadProject(storageKey));
  const [selected, setSelected] = useState(project.blocks[0].id);
  const [mode, setMode] = useState<"blocks" | "console">("blocks");
  const [line, setLine] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [compare, setCompare] = useState<Version | null>(null);
  const [view, setView] = useState<Version | null>(null);
  const [chain, setChain] = useState<string[]>([]);
  const [appendId, setAppendId] = useState(project.blocks[0].id);
  const [chainRun, setChainRun] = useState<ChainRun | null>(null);
  const [chainBusy, setChainBusy] = useState(false);
  const chainGeneration = useRef(0);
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
  const draftError = mode === "blocks" && latest?.error && latestVersion?.code === block.code;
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
      setChainRun({ blocks, library, step, input, runId });
    } catch (cause) {
      setError(robotError(cause));
      setChainRun(null);
    } finally { setChainBusy(false); }
  }

  useEffect(() => {
    if (!chainRun || chainBusy) return;
    const actual = room.runs.find(({ id }) => id === chainRun.runId);
    if (actual?.status === "done") void advance(chainRun.blocks, chainRun.library, chainRun.step + 1, actual.result ?? 0);
    if (actual?.status === "error" || actual?.status === "stopped") setChainRun(null);
  });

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

  return (
    <aside className="min-w-0 space-y-3 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap gap-1 border-b pb-2">
        <Button size="sm" variant={mode === "blocks" ? "secondary" : "ghost"} onClick={() => setMode("blocks")}>Khối code</Button>
        <Button size="sm" variant={mode === "console" ? "secondary" : "ghost"} onClick={() => setMode("console")}>Bàn lệnh</Button>
      </div>
      {mode === "blocks" ? <>
        <div className="flex items-center gap-2">
          <select aria-label="Chọn khối" className="h-8 min-w-0 flex-1 rounded-md border bg-card px-2 text-sm" value={block.id}
            onChange={(event) => setSelected(event.target.value)}>
            {project.blocks.map(({ id, name }) => <option key={id} value={id}>{name || "Khối chưa đặt tên"}{room.runs.some((run) => run.blockId === id && active(run)) ? " •" : ""}</option>)}
          </select>
          <Button size="icon-sm" variant="outline" aria-label="Thêm khối" onClick={() => addBlock()}><Plus /></Button>
        </div>
        <Input aria-label="Tên khối" value={block.name} onChange={(event) => updateBlock({ name: event.target.value })} maxLength={80} />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Bản nháp · C++</span>
          {activeVersion && <button type="button" className="text-primary" onClick={() => setView(activeVersion)}>Xem bản đang chạy</button>}
        </div>
        <div className="overflow-hidden rounded-md border">
          <Editor height="245px" language="cpp" value={block.code} path={`robot-${block.id}.cpp`} options={editorOptions}
            onChange={(code) => updateBlock({ code: code ?? "" })}
            onMount={(instance, library) => { editor.current = instance; monaco.current = library; }} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!canRun || !block.code.trim() || submitting || latest?.status === "compiling"} onClick={() => void run(block)}><Play />{running ? "Chạy bản nháp" : "Chạy"}</Button>
          <Button size="sm" variant="outline" disabled={!currentRuns.some(active)} onClick={() => {
            void Promise.all(currentRuns.filter(active).map((item) => stop(item.id))).catch((cause) => setError(robotError(cause)));
          }}><Square /> Dừng</Button>
          <Button size="sm" variant="ghost" onClick={() => remember(block, crypto.randomUUID(), project.library, "saved")}>Lưu bản</Button>
        </div>
      </> : <>
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void run({ id: "_console", name: "Bàn lệnh", code: line }); }}>
          <Input className="min-w-0 flex-1 font-mono" aria-label="Nhập một dòng C++" placeholder="map[row()][col() + 1]" value={line} maxLength={1000} onChange={(event) => setLine(event.target.value)} />
          <Button type="submit" size="sm" disabled={!canRun || !line.trim() || submitting || currentRuns.some(active)}>Chạy</Button>
        </form>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!latest || !active(latest)} onClick={() => {
            if (latest) void stop(latest.id).catch((cause) => setError(robotError(cause)));
          }}>Dừng</Button>
          <Button size="sm" variant="ghost" disabled={!room.consoleLines.length} onClick={() => {
            const code = room.consoleLines.map((item) => /[;{}]$/.test(item.trim()) ? item : `cout << (${item}) << endl;`).join("\n");
            addBlock(code, "Lệnh đã thử");
          }}>Lưu thành khối</Button>
          <Button size="sm" variant="ghost" onClick={() => {
            void api.delete(`${endpoint}/console`).then(refresh).catch((cause) => setError(robotError(cause)));
          }}>Đặt lại</Button>
        </div>
        {room.consoleLines.length > 0 && <pre className="max-h-28 overflow-auto rounded-md bg-muted/40 p-2 text-xs">{room.consoleLines.join("\n")}</pre>}
      </>}
      {otherRuns.length > 0 && <ul className="divide-y rounded-md border px-2">
        {otherRuns.map((run) => <li key={run.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
          <span className="truncate">{run.blockId === "_console" ? "Bàn lệnh" : project.blocks.find(({ id }) => id === run.blockId)?.name} · {statusLabels[run.status]}</span>
          <Button size="xs" variant="ghost" onClick={() => void stop(run.id).catch((cause) => setError(robotError(cause)))}>Dừng</Button>
        </li>)}
      </ul>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="rounded-md border bg-muted/30 p-2 text-xs" aria-live="polite">
        <p className="font-medium">{latest ? statusLabels[latest.status] : "Kết quả"}</p>
        {latest && <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words">
          {latest.error || latest.output || (latest.result !== null ? `Giá trị trả về: ${latest.result}` : "")}
        </pre>}
      </div>
      <details className="border-t pt-2 text-sm">
        <summary className="cursor-pointer">Thư viện hàm</summary>
        <textarea aria-label="Thư viện hàm C++" className="mt-2 min-h-28 w-full rounded-md border bg-background p-2 font-mono text-xs" value={project.library}
          maxLength={12000} onChange={(event) => setProject((state) => ({ ...state, library: event.target.value }))} />
      </details>
      <details className="border-t pt-2 text-sm">
        <summary className="cursor-pointer">Lịch sử</summary>
        <div className="mt-2 max-h-56 space-y-2 overflow-auto">
          {project.versions.map((version) => <div className="border-b pb-1" key={version.key}>
            <p className="text-xs">{version.name} · {new Date(version.at).toLocaleTimeString("vi-VN")} · {statusLabels[version.status]}</p>
            <div className="flex flex-wrap gap-1">
              <Button variant="ghost" size="xs" onClick={() => setView(version)}>Xem</Button>
              <Button variant="ghost" size="xs" onClick={() => setCompare(version)}>So với nháp</Button>
              {version.id !== "_console" && <Button variant="ghost" size="xs" disabled={!canRun || submitting} onClick={() => void run(version, version.library, version.input)}>Chạy lại</Button>}
              <Button variant="ghost" size="xs" onClick={() => addBlock(version.code, `${version.name} (bản sao)`)}>Sao chép</Button>
            </div>
          </div>)}
        </div>
      </details>
      <details className="border-t pt-2 text-sm">
        <summary className="cursor-pointer">Ghép khối</summary>
        <div className="mt-2 flex gap-2">
          <select aria-label="Khối để ghép" className="min-w-0 flex-1 rounded-md border bg-card px-2 text-xs" value={appendId} onChange={(event) => setAppendId(event.target.value)}>
            {project.blocks.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
          </select>
          <Button variant="outline" size="xs" onClick={() => setChain((ids) => [...ids, appendId])} disabled={!!chainRun || chainBusy || chain.length >= 12}>Thêm bước</Button>
        </div>
        <ol className="my-2 space-y-1">
          {chain.map((id, index) => <li key={index} className="flex items-center justify-between gap-1 text-xs">
            <span>{index + 1}. {project.blocks.find((item) => item.id === id)?.name}{chainRun?.step === index && " · Đang chạy"}</span>
            <Button variant="ghost" size="xs" disabled={!!chainRun || chainBusy} onClick={() => setChain((ids) => ids.filter((_, item) => item !== index))}>Bỏ</Button>
          </li>)}
        </ol>
        <div className="flex flex-wrap gap-2">
          <Button size="xs" disabled={!canRun || !chain.length || !!chainRun || chainBusy} onClick={() => {
            const blocks = chain.flatMap((id) => project.blocks.filter((item) => item.id === id));
            void advance(blocks, project.library, 0, 0);
          }}>Chạy chuỗi</Button>
          <Button size="xs" variant="outline" disabled={!chainRun || chainBusy} onClick={() => void controlChain(true)}>Bỏ qua bước</Button>
          <Button size="xs" variant="outline" disabled={!chainRun || chainBusy} onClick={() => void controlChain(false)}>Dừng chuỗi</Button>
        </div>
      </details>
      <details className="border-t pt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Lệnh C++</summary>
        <div className="mt-2 space-y-2">
          <p><code>row(), col(), id(), map[r][c]</code> · Ô trống 0, tường -1, ngoài tầm nhìn <code>UNKNOWN</code>.</p>
          <p><code>move(UP)</code> · Mỗi bước 0,5 giây. Sau khi chạm đối thủ, <code>map[r][c] = 0</code> để hạ robot.</p>
          <p>Dùng dấu <code>;</code> cho câu lệnh. Bỏ dấu <code>;</code> để in một biểu thức trong bàn lệnh.</p>
          <p>Đặt hàm dùng chung trong thư viện. Dùng <code>return</code> và <code>input</code> để truyền số nguyên giữa các khối.</p>
        </div>
      </details>
      <Dialog open={Boolean(view || compare)} onOpenChange={(open) => { if (!open) { setView(null); setCompare(null); } }}>
        <DialogContent className="max-w-4xl">
          <DialogHeader><DialogTitle>{compare ? "So sánh với bản nháp" : view?.name}</DialogTitle></DialogHeader>
          {compare && <DiffEditor height="360px" language="cpp" original={compare.code} modified={block.code}
            options={{ ...editorOptions, readOnly: true }} />}
          {view && <div className="max-h-[60vh] space-y-3 overflow-auto text-xs">
            <pre className="overflow-auto rounded-md bg-muted p-2">{view.code}</pre>
            {view.library && <details><summary>Thư viện phiên bản</summary><pre className="mt-2 overflow-auto bg-muted p-2">{view.library}</pre></details>}
            {(view.output || view.result !== undefined) && <pre className="whitespace-pre-wrap">{view.output}{view.result != null && `\nGiá trị trả về: ${view.result}`}</pre>}
          </div>}
        </DialogContent>
      </Dialog>
    </aside>
  );
}
