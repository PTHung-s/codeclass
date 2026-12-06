import { useState } from"react";
import { Link } from"react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ListOrdered, Plus, Swords, Trash2, Eye, XCircle, Loader2, FilePenLine } from"lucide-react";
import api from"../../lib/api";
import { useAuthContext } from"../../contexts/AuthContext";
import { useToast } from"../../hooks/useToast";
import { useConfirmContext } from"../../hooks/useConfirm";
import { CodeDuelMatchSummary } from"../../lib/codeDuelTypes";
import { ErrorState } from "../../components/ui/StateViews";
import { gameRoomOrder, readGameRooms } from "../../lib/gameRooms";

const statusLabel: Record<string, string> = {
 draft:"Nháp",
 lobby:"Đang chờ",
 countdown:"Đếm ngược",
 in_progress:"Đang diễn ra",
 judging:"Đang chấm",
 reveal:"Công bố",
 podium:"Vinh danh",
 finished:"Đã kết thúc",
};

const statusColor: Record<string, string> = {
 lobby: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
 in_progress: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
 judging: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
};

export default function CodeDuelList() {
 const { user } = useAuthContext();
 const toast = useToast();
 const confirm = useConfirmContext();
 const isStaff = ["teacher","admin","teaching_assistant"].includes(user?.role ||"");
 const { data: items = [], isLoading: loading, isError, refetch } = useQuery({
   queryKey: ["code-duel-rooms"],
   queryFn: () => api.get("/code-duel").then(({ data }) => readGameRooms<CodeDuelMatchSummary>(data)),
 });
 const [busy, setBusy] = useState<string | null>(null);

 const act = async (id: string, endpoint: string, msg: { ok: string; fail: string }) => {
 setBusy(id);
 try {
 await api.post(`/code-duel/${id}/${endpoint}`);
 toast.success({ title: msg.ok });
 await refetch();
 } catch (err: any) {
 toast.error({ title:"Thất bại", message: err?.response?.data?.error || msg.fail });
 } finally {
 setBusy(null);
 }
 };

 const remove = async (m: CodeDuelMatchSummary) => {
 const ok = await confirm({
 title: "Xóa trận đấu",
 message: `Xóa trận "${m.title}"? Hành động này không thể hoàn tác.`,
 confirmLabel: "Xóa",
 variant: "danger",
 });
 if (!ok) return;
 // No delete route yet → 404 path; flag so user knows it's not wired.
 try {
 await api.delete(`/code-duel/${m.id}`);
 toast.success({ title:"Đã xóa trận đấu" });
 await refetch();
 } catch (err: any) {
 toast.error({ title:"Xóa thất bại", message: err?.response?.data?.error ||"Không có route xóa trận đấu." });
 }
 };

 return (
 <div className="mx-auto max-w-5xl space-y-6">
 <div className="flex flex-wrap items-center justify-between gap-4">
 <div>
 <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
 <Swords className="h-6 w-6 text-primary" />
 Code Duel
 </h1>
 </div>
 {isStaff && (
 <div className="flex items-center gap-2">
 <Link
 to="/code-duel/dashboard"
 className="inline-flex items-center gap-2 rounded-lg border border-input px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted"
 >
 <Swords className="h-4 w-4" /> Bảng điều khiển
 </Link>
 <Link
 to="/code-duel/new"
 className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90"
 >
 <Plus className="h-4 w-4" /> Tạo trận đấu
 </Link>
 </div>
 )}
 </div>

 {loading ? (
 <div className="py-16 text-center text-muted-foreground">Đang tải...</div>
 ) : isError && items.length === 0 ? (
 <ErrorState title="Không tải được trận đấu" onRetry={() => void refetch()} />
 ) : items.length === 0 ? (
 <div className="rounded-xl border border-dashed border-border bg-card p-16 text-center text-muted-foreground">
 {isStaff
 ?"Chưa có trận đấu nào. Tạo một trận để bắt đầu!"
 :"Chưa có trận đấu nào dành cho bạn."}
 </div>
 ) : (
 <div className="grid gap-4 sm:grid-cols-2">
 {[...items].sort((a, b) => gameRoomOrder(a.status) - gameRoomOrder(b.status)).map((m) => {
 const joined = m.players?.some((player) => player.userId === user?.id);
 const action = m.status === "draft" ? "Soạn đề" : m.status === "finished" || m.status === "podium"
   ? "Xem lại" : isStaff ? "Vào phòng" : joined ? "Tiếp tục" : "Tham gia";
 return (
 <article
 key={m.id}
 className="group rounded-xl border border-border bg-card transition-colors hover:border-primary/30 hover:shadow-md"
 >
 <Link to={`/code-duel/${m.id}${m.status === "finished" ? "/history" : ""}`} className="block p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
 <div className="flex items-center justify-between gap-2">
 <h3 className="font-semibold text-foreground group-hover:text-primary">
 {m.title}
 </h3>
 <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusColor[m.status] ||"bg-muted text-muted-foreground"}`}>
 {statusLabel[m.status] || m.status}
 </span>
 </div>
 <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
 <span className="flex items-center gap-1">
 <ListOrdered className="h-3.5 w-3.5" />
 {m._count?.rounds ?? 0} câu hỏi
 </span>
 <span className="uppercase">{m.language ==="cpp" ?"C++" : m.language ==="both" ?"Python + C++" :"Python"}</span>
 <span className="ml-auto flex items-center gap-1 font-semibold text-primary">
 {action} <ArrowRight className="size-3.5" />
 </span>
 </div>

 </Link>
 {isStaff && (
 <div className="flex flex-wrap items-center gap-1.5 border-t border-border px-3 py-2">
 <Link
 to={`/code-duel/${m.id}/leaderboard`}
 className="inline-flex items-center gap-1 rounded-md border border-input px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
 >
 <Eye className="h-3.5 w-3.5" /> Bảng xếp hạng
 </Link>
 {m.status ==="draft" || m.status ==="lobby" ? (
 <Link
 to={`/code-duel/${m.id}/authoring`}
 className="inline-flex items-center gap-1 rounded-md border border-primary px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
 >
 <FilePenLine className="h-3.5 w-3.5" /> Soạn đề
 </Link>
 ) : m.status ==="podium" ? (
 <button
 onClick={() => act(m.id,"reset", { ok:"Đã chơi lại (nháp)", fail:"Không chơi lại được" })}
 disabled={busy === m.id}
 className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-semibold hover:bg-amber-500/10 disabled:opacity-50"
 >
 {busy === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />}
 Chơi lại
 </button>
 ) : (
 <button
 onClick={() => act(m.id,"end", { ok:"Đã kết thúc trận đấu", fail:"Không kết thúc được" })}
 disabled={busy === m.id}
 className="inline-flex items-center gap-1 rounded-md border border-destructive/60 px-2 py-1 text-xs font-semibold text-destructive hover:bg-red-500/10 disabled:opacity-50"
 >
 {busy === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />}
 Kết thúc
 </button>
 )}
 <button
 onClick={() => remove(m)}
 disabled={busy === m.id}
 title="Xóa trận"
 className="inline-flex items-center gap-1 rounded-md border border-input px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-red-500/10 disabled:opacity-50"
 >
 {busy === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
 Xóa
 </button>
 </div>
 )}
 </article>
 );
 })}
 </div>
 )}
 </div>
 );
}
