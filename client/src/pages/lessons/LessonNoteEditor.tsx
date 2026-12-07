import { useState } from "react";
import MDEditor, { commands } from "@uiw/react-md-editor";
import { Braces, Columns2, Eye, FilePenLine, Sigma } from "lucide-react";
import { Button } from "../../components/ui/button";
import LessonNoteMarkdown from "./LessonNoteMarkdown";
import "./lesson-note-editor.css";

const maxLength = 100_000;

function named(command: commands.ICommand, label: string): commands.ICommand {
  return { ...command, buttonProps: { ...command.buttonProps, "aria-label": label, title: label } };
}

function wrap(name: string, label: string, prefix: string, suffix: string, placeholder: string, block = false): commands.ICommand {
  return named({
    name,
    keyCommand: name,
    icon: <span className="whitespace-nowrap px-1 text-xs">{label}</span>,
    execute({ text, selection, selectedText }, api) {
      const content = selectedText || placeholder;
      const above = text.slice(0, selection.start);
      const below = text.slice(selection.end);
      const before = block && above ? (above.endsWith("\n\n") ? "" : above.endsWith("\n") ? "\n" : "\n\n") : "";
      const after = block && below ? (below.startsWith("\n\n") ? "" : below.startsWith("\n") ? "\n" : "\n\n") : "";
      const replacement = before + prefix + content + suffix + after;
      if (above.length + below.length + replacement.length > maxLength) return;
      api.replaceSelection(replacement);
      const start = selection.start + before.length + prefix.length;
      api.setSelectionRange({ start, end: start + content.length });
    },
  }, label);
}

const toolbar = [
  commands.group([
    named(commands.title1, "Tiêu đề cấp 1"),
    named(commands.title2, "Tiêu đề cấp 2"),
    named(commands.title3, "Tiêu đề cấp 3"),
  ], { name: "headings", groupName: "headings", icon: commands.title.icon, buttonProps: { "aria-label": "Tiêu đề", title: "Tiêu đề" } }),
  named(commands.bold, "In đậm (Ctrl+B)"),
  named(commands.italic, "In nghiêng (Ctrl+I)"),
  named(commands.strikethrough, "Gạch ngang"),
  commands.divider,
  named(commands.unorderedListCommand, "Danh sách dấu đầu dòng"),
  named(commands.orderedListCommand, "Danh sách đánh số"),
  named(commands.checkedListCommand, "Danh sách việc cần làm"),
  named(commands.quote, "Trích dẫn"),
  named(commands.hr, "Đường phân cách"),
  commands.divider,
  named(commands.link, "Chèn liên kết"),
  named(commands.image, "Chèn ảnh bằng URL"),
  named(commands.table, "Chèn bảng"),
  commands.divider,
  named(commands.code, "Code nội tuyến"),
  commands.group([
    wrap("code-cpp", "C++", "```cpp\n", "\n```", "cout << value;", true),
    wrap("code-python", "Python", "```python\n", "\n```", "print(value)", true),
    wrap("code-text", "Văn bản thuần", "```text\n", "\n```", "Nội dung", true),
  ], { name: "code-blocks", groupName: "code-blocks", icon: <Braces size={15} />, buttonProps: { "aria-label": "Khối code", title: "Khối code" } }),
  commands.group([
    wrap("math-inline", "Công thức nội tuyến", "$", "$", "O(\\log n)"),
    wrap("math-block", "Công thức riêng dòng", "$$\n", "\n$$", "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}", true),
  ], { name: "math", groupName: "math", icon: <Sigma size={15} />, buttonProps: { "aria-label": "Công thức LaTeX", title: "Công thức LaTeX" } }),
];

const modes = [
  ["edit", "Soạn", FilePenLine],
  ["live", "Song song", Columns2],
  ["preview", "Xem trước", Eye],
] as const;

export default function LessonNoteEditor({ markdown, onChange }: { markdown: string; onChange: (value: string) => void }) {
  const [mode, setMode] = useState<"edit" | "live" | "preview">("edit");
  const [atLimit, setAtLimit] = useState(false);
  return (
    <section aria-label="Soạn nội dung" className="lesson-note-editor min-w-0 rounded-lg border bg-background">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/35 px-2.5 py-2">
        <div className="flex gap-0.5" role="group" aria-label="Chế độ soạn">
          {modes.map(([value, label, Icon]) => <Button key={value} type="button" size="xs" variant={mode === value ? "secondary" : "ghost"} aria-pressed={mode === value} onClick={() => setMode(value)}><Icon /> {label}</Button>)}
        </div>
        <span className="px-1 text-xs text-muted-foreground">Markdown · LaTeX</span>
      </div>
      <MDEditor
        value={markdown}
        onChange={(next = "") => {
          setAtLimit(next.length > maxLength);
          if (next.length <= maxLength) onChange(next);
        }}
        preview={mode}
        hideToolbar={mode === "preview"}
        commands={toolbar}
        extraCommands={[]}
        components={{ preview: (source) => source.trim()
          ? <LessonNoteMarkdown markdown={source} />
          : <p className="text-sm text-muted-foreground">Chưa có nội dung để xem trước.</p> }}
        height={410}
        overflow={false}
        minHeight={280}
        maxHeight={900}
        textareaProps={{
          "aria-label": "Nội dung Markdown",
          placeholder: "Viết ghi chú buổi học…",
          spellCheck: false,
        }}
        highlightEnable={false}
        defaultTabEnable
      />
      {atLimit && <p role="status" className="border-t px-3 py-2 text-xs text-destructive">Ghi chú dài tối đa {maxLength.toLocaleString("vi-VN")} ký tự.</p>}
    </section>
  );
}
