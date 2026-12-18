import type { NavigateFunction } from "react-router-dom";
import type { SupportedLanguage } from "./codeRunner";

const handoffKey = (userId: string) => `codelab.handoff.v2.${userId}`;

export interface CodeLabHandoff {
  code: string;
  language: SupportedLanguage;
  fileName?: string;
  inputText?: string;
  runMode?: "interactive" | "file";
  sourceLabel?: string;
}

export function openInCodeLab(navigate: NavigateFunction, userId: string, payload: CodeLabHandoff) {
  try {
    sessionStorage.setItem(handoffKey(userId), JSON.stringify(payload));
  } catch {
    // fallback silently
  }
  navigate("/code-lab");
}

export function consumeCodeLabHandoff(userId: string): CodeLabHandoff | null {
  try {
    const raw = sessionStorage.getItem(handoffKey(userId));
    if (!raw) return null;
    sessionStorage.removeItem(handoffKey(userId));
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.code !== "string") return null;
    const language: SupportedLanguage = parsed.language === "cpp" ? "cpp" : "python";
    return {
      code: parsed.code,
      language,
      fileName: typeof parsed.fileName === "string" ? parsed.fileName : undefined,
      inputText: typeof parsed.inputText === "string" ? parsed.inputText : undefined,
      runMode: parsed.runMode === "file" || parsed.runMode === "interactive" ? parsed.runMode : undefined,
      sourceLabel: typeof parsed.sourceLabel === "string" ? parsed.sourceLabel : undefined,
    };
  } catch {
    return null;
  }
}
