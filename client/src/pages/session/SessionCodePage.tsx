import { useAuthContext } from "../../contexts/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { useParams, useNavigate } from "react-router-dom";
import { Code2, Copy, Download, Eye, FileCode2, FileText, Check, Maximize2, Minimize2, Terminal } from "lucide-react";
import { useState } from "react";
import api from "../../lib/api";
import { openInCodeLab } from "../../lib/codeLabBridge";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { cn } from "../../lib/utils";

function detectFileLang(filename: string, content: string): "python" | "cpp" {
  if (/\.(cpp|cc|cxx|c|h|hpp)$/i.test(filename)) return "cpp";
  if (/#include\s*</.test(content) || /\bint\s+main\s*\(/.test(content)) return "cpp";
  return "python";
}

function Action({
  icon,
  text,
  onClick,
}: {
  icon: React.ReactNode;
  text: string;
  onClick?: () => void;
}) {
  return (
    <Button variant="outline" size="sm" onClick={onClick} className="h-7 gap-1 px-2 text-xs">
      {icon} {text}
    </Button>
  );
}

export default function SessionCodePage() {
  const { courseId, lessonId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthContext();
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  const [wideCode, setWideCode] = useState(false);

  const { data, isLoading, isError } = useQuery<any>({
    queryKey: ["session-lesson", lessonId],
    queryFn: () => api.get(`/session-course/lesson/${lessonId}`).then((r) => r.data),
    enabled: !!lessonId,
  });

  if (isLoading || isError || !data) {
    return (
      <div className="mx-auto max-w-[1440px] py-16 text-center text-sm text-muted-foreground">
        Đang tải...
      </div>
    );
  }

  const { lesson, codeFiles, materials } = data;
  const file = codeFiles[Math.min(active, Math.max(0, codeFiles.length - 1))];

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  const downloadText = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <Card>
        <CardContent className="p-4 md:p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            Buổi {String(lesson.orderIndex).padStart(2, "0")}
          </p>
          <h1 className="mt-1.5 text-xl font-semibold tracking-tight text-foreground md:text-2xl">
            {lesson.title}
          </h1>
          <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground sm:text-sm">
            <Code2 className="h-4 w-4" />
            Xem, sao chép và chạy thử mã nguồn trong Code Lab
          </p>

          <div
            className={cn(
              "mt-5 grid gap-5 border-t border-border pt-5",
              codeFiles.length && !wideCode ? "lg:grid-cols-[260px_minmax(0,1fr)]" : "grid-cols-1",
            )}
          >
            {codeFiles.length > 0 && !wideCode ? (
              <div>
                <h2 className="text-lg font-semibold text-foreground">Danh sách file code</h2>
                <div className="mt-4 space-y-3">
                  {codeFiles.map((f: any, i: number) => (
                    <div
                      key={f.id}
                      className={cn(
                        "rounded-xl border border-border p-4",
                        i === active ? "bg-muted/60" : "bg-card",
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            "rounded-lg p-2",
                            i === active
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-foreground",
                          )}
                        >
                          <FileCode2 className="h-5 w-5" />
                        </div>
                        <button
                          className={cn(
                            "font-semibold text-left",
                            i === active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                          )}
                          onClick={() => setActive(i)}
                        >
                          {f.filename}
                        </button>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Action icon={<Eye className="h-4 w-4" />} text="Xem" onClick={() => setActive(i)} />
                        <Action
                          icon={
                            copied === f.id ? (
                              <Check className="h-4 w-4" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )
                          }
                          text={copied === f.id ? "Đã chép" : "Copy"}
                          onClick={() => copyText(f.id, f.content)}
                        />
                        <Action
                          icon={<Download className="h-4 w-4" />}
                          text="Download"
                          onClick={() => downloadText(f.filename, f.content)}
                        />
                        <Action
                          icon={<Terminal className="h-4 w-4" />}
                          text="Code Lab"
                          onClick={() =>
                            user && openInCodeLab(navigate, user.id, {
                              code: f.content,
                              language: detectFileLang(f.filename, f.content),
                              fileName: f.filename,
                              sourceLabel: `Buổi ${lesson.orderIndex}: ${lesson.title}`,
                            })
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-foreground">
                  {file ? file.filename : "Nội dung file"}
                </h2>
                {file ? (
                  <div className="flex flex-wrap gap-2">
                    {codeFiles.length > 0 && (
                      <Action
                        icon={wideCode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                        text={wideCode ? "Hiện danh sách file" : "Mở rộng"}
                        onClick={() => setWideCode((v) => !v)}
                      />
                    )}
                    <Action
                      icon={
                        copied === file.id ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )
                      }
                      text={copied === file.id ? "Đã chép" : "Copy code"}
                      onClick={() => copyText(file.id, file.content)}
                    />
                    <Action
                      icon={<Download className="h-4 w-4" />}
                      text="Download file"
                      onClick={() => downloadText(file.filename, file.content)}
                    />
                    <Action
                      icon={<Terminal className="h-4 w-4" />}
                      text="Mở Code Lab"
                      onClick={() =>
                        user && openInCodeLab(navigate, user.id, {
                          code: file.content,
                          language: detectFileLang(file.filename, file.content),
                          fileName: file.filename,
                          sourceLabel: `Buổi ${lesson.orderIndex}: ${lesson.title}`,
                        })
                      }
                    />
                  </div>
                ) : null}
              </div>
              {file ? (
                <pre className="mt-3 max-h-[70vh] overflow-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-6 text-zinc-100">
                  {file.content}
                </pre>
              ) : (
                <p className="mt-3 text-muted-foreground">Buổi này chưa có file code.</p>
              )}
            </div>
          </div>

          {materials.length > 0 ? (
            <div className="mt-6 border-t border-border pt-6">
              <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                <FileText className="h-5 w-5" />
                Tài liệu đính kèm
              </h2>
              <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {materials.map((m: any) => (
                  <a
                    key={m.id}
                    href={m.storageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 text-foreground transition hover:bg-muted/50"
                  >
                    <div className="rounded-lg bg-muted p-2 text-muted-foreground">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{m.name}</div>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Download className="h-3.5 w-3.5" />
                        Tải xuống
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
