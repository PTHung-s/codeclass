import { lazy, Suspense, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { CheckCircle2, CircleHelp, XCircle } from "lucide-react";
import api from "../../lib/api";
import { cn } from "../../lib/utils";
import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";

const LazyArenaMarkdown = lazy(() =>
  import("../../components/arena/ArenaMarkdown").then((m) => ({ default: m.ArenaMarkdown })),
);

function QuizMd({ content, className }: { content: string; className?: string }) {
  return (
    <Suspense fallback={<span className="text-sm text-foreground">{content}</span>}>
      <LazyArenaMarkdown content={content} className={className} />
    </Suspense>
  );
}

interface Question {
  id: string;
  stem: string;
  options: string[];
  ticket: string;
  introductory?: boolean;
}

interface Result {
  isCorrect: boolean;
  correctOption: string;
  explanation: string;
  next: Question | null;
}

export function DashboardQuizCard({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const queryKey = ["dashboard-quiz", userId];
  const [selected, setSelected] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [showExplanation, setShowExplanation] = useState(false);
  const [expired, setExpired] = useState(false);
  const questionQuery = useQuery({
    queryKey,
    queryFn: () => api.get<{ question: Question | null }>("/dashboard/quiz").then((r) => r.data),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const submit = useMutation({
    mutationFn: ({ question, option }: { question: Question; option: number }) =>
      api.post<Result>("/dashboard/quiz/answer", { id: question.id, ticket: question.ticket, option }).then((r) => r.data),
    onSuccess: (data) => {
      setResult(data);
      window.dispatchEvent(new CustomEvent("codeclass:mascot", { detail: { type: "quick_quiz", correct: data.isCorrect } }));
      setShowExplanation(false);
      setSelected(null);
      queryClient.setQueryData(queryKey, { question: data.next });
    },
    onError: (err) => {
      if (isAxiosError(err) && err.response?.status === 409) setExpired(true);
    },
  });
  const question = questionQuery.data?.question;
  const refresh = async () => {
    submit.reset();
    setSelected(null);
    setExpired(false);
    await questionQuery.refetch();
  };

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <CircleHelp className="size-4 text-primary" aria-hidden /> Câu hỏi nhanh
          </h2>
          {question?.introductory && <span className="text-xs text-muted-foreground">Khởi động · Đọc đề</span>}
        </div>
        {questionQuery.isPending || questionQuery.isFetching ? (
          <p className="text-sm text-muted-foreground" role="status">Đang tải câu hỏi…</p>
        ) : questionQuery.isError || expired ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{expired ? "Câu hỏi đã thay đổi." : "Chưa tải được câu hỏi."}</p>
            <Button variant="outline" size="sm" onClick={refresh}>Tải lại</Button>
          </div>
        ) : question ? (
          <form onSubmit={(event) => {
            event.preventDefault();
            if (selected !== null && !submit.isPending) submit.mutate({ question, option: selected });
          }}>
            <fieldset disabled={submit.isPending} className="min-w-0 space-y-2">
              <legend className="sr-only">Chọn một đáp án</legend>
              <QuizMd content={question.stem} className="[&_div.my-6]:my-2" />
              {question.options.map((option, index) => (
                <label key={index} className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-md border px-2.5 py-2 hover:bg-muted/60",
                  selected === index ? "border-primary bg-primary/5" : "border-border",
                )}>
                  <input
                    type="radio"
                    name="dashboard-answer"
                    checked={selected === index}
                    onChange={() => setSelected(index)}
                    className="mt-1 size-4 shrink-0 accent-primary"
                  />
                  <QuizMd content={option} className="[&_div.my-6]:my-2" />
                </label>
              ))}
            </fieldset>
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
              {submit.isError && <p role="alert" className="text-xs text-destructive">Chưa nhận được kết quả. Hãy thử lại.</p>}
              <Button size="sm" type="submit" disabled={selected === null || submit.isPending}>
                {submit.isPending ? "Đang chấm…" : "Chốt đáp án"}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">Chưa có câu hỏi phù hợp để ôn lúc này.</p>
        )}
        {result && (
          <div className="border-t border-border pt-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span role="status" className={cn("flex items-center gap-1.5 font-medium",
                result.isCorrect ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
                {result.isCorrect ? <CheckCircle2 className="size-4" aria-hidden /> : <XCircle className="size-4" aria-hidden />}
                Câu trước {result.isCorrect ? "đúng" : "sai"}
              </span>
              <Button variant="ghost" size="sm" aria-expanded={showExplanation} onClick={() => setShowExplanation(!showExplanation)}>
                {showExplanation ? "Đóng" : "Xem lời giải"}
              </Button>
            </div>
            {showExplanation && (
              <div className="space-y-1 rounded-md bg-muted/60 p-2.5">
                <QuizMd content={`**Đáp án đúng**  \n${result.correctOption}`} />
                {result.explanation && <QuizMd content={result.explanation} />}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
