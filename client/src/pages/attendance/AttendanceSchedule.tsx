import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { Input } from "../../components/ui/input";
import { StudentName } from "../../components/ui/StudentName";
import { useToast } from "../../hooks/useToast";
import api from "../../lib/api";

const weekdays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

interface ScheduleStudent {
  id: string;
  fullName: string;
  nickname: string | null;
  weekdays: number[];
}

export default function AttendanceSchedule() {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<ScheduleStudent | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const queryClient = useQueryClient();
  const toast = useToast();
  const schedule = useQuery({
    queryKey: ["attendance-schedule"],
    queryFn: () => api.get<{ students: ScheduleStudent[] }>("/attendance/schedule").then(({ data }) => data.students),
  });
  const update = useMutation({
    mutationFn: (payload: { studentId: string; weekdays: number[] }) => api.put("/attendance/schedule", payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["attendance-schedule"] });
      void queryClient.invalidateQueries({ queryKey: ["attendance-active-session"] });
      setEditing(null);
      toast.success({ title: "Đã lưu lịch học" });
    },
    onError: () => toast.error({ title: "Không lưu được lịch học" }),
  });
  const searchKey = search.trim().toLocaleLowerCase("vi");
  const students = (schedule.data ?? []).filter((student) =>
    `${student.fullName} ${student.nickname ?? ""}`.toLocaleLowerCase("vi").includes(searchKey),
  );

  return (
    <section aria-label="Lịch học theo tuần" className="space-y-3">
      <Input aria-label="Tìm học sinh" placeholder="Tìm học sinh…" value={search} onChange={(event) => setSearch(event.target.value)} className="max-w-xs" />
      {schedule.isPending ? <p className="p-4 text-sm text-muted-foreground">Đang tải lịch học…</p> : schedule.isError ? (
        <Button variant="outline" onClick={() => void schedule.refetch()}>Tải lại lịch học</Button>
      ) : students.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Không tìm thấy học sinh.</p> : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-medium">Học sinh</th>
                <th scope="col" className="px-2 py-2.5 font-medium">Ngày học</th>
                <th scope="col" className="w-12"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {students.map((student) => (
                <tr key={student.id}>
                  <td className="px-3 py-2.5"><StudentName fullName={student.fullName} nickname={student.nickname} /></td>
                  <td className="px-2 py-2.5 text-muted-foreground">
                    {weekdays.filter((_, index) => student.weekdays.includes(index + 1)).join(" · ") || "Chưa xếp lịch"}
                  </td>
                  <td className="px-2">
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Sửa lịch của ${student.fullName}`}
                      onClick={() => { setSelected(student.weekdays); setEditing(student); }}>
                      <Pencil />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(open) => { if (!open && !update.isPending) setEditing(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Lịch học của {editing?.fullName}</DialogTitle></DialogHeader>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">Ngày học hằng tuần</legend>
            {weekdays.map((label, index) => (
              <label key={label} className="flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-2 text-sm">
                <input type="checkbox" className="accent-primary" checked={selected.includes(index + 1)} onChange={(event) => {
                  const checked = event.target.checked;
                  setSelected((days) => checked ? [...days, index + 1] : days.filter((day) => day !== index + 1));
                }} />
                {label}
              </label>
            ))}
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={update.isPending} onClick={() => setEditing(null)}>Hủy</Button>
            <Button type="button" disabled={!editing || update.isPending} onClick={() => {
              if (editing) update.mutate({ studentId: editing.id, weekdays: selected });
            }}>{update.isPending ? "Đang lưu…" : "Lưu lịch"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
