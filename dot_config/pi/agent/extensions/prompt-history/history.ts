// 現在の作業ディレクトリの過去セッションからユーザーのプロンプトを読み込む。
// SessionManager.list() は全メッセージを走査して重いため、セッションファイルを直接読む。
import { readdir, readFile, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { SessionEntry } from "@earendil-works/pi-coding-agent";

export const MAX_PROMPTS = 100;

export interface SessionFile {
  path: string;
  modifiedMs: number;
}

export interface PromptCandidate {
  text: string;
  timestamp: number;
  sessionIndex: number;
  entryIndex: number;
}

function extractTextContent(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (!Array.isArray(content)) {
    return "";
  }
  return content
    .map((part) => {
      const text = (part as { text?: unknown } | undefined)?.text;
      return typeof text === "string" ? text : "";
    })
    .filter(Boolean)
    .join("\n");
}

export function isRecallablePrompt(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) return false;
  if (trimmed.startsWith("/")) return false;
  if (trimmed.startsWith("!")) return false;
  if (trimmed.startsWith('<skill name="')) return false;
  return true;
}

function parseEntryTimestamp(entry: SessionEntry): number | undefined {
  const parsed = new Date(entry.timestamp).getTime();
  return Number.isNaN(parsed) ? undefined : parsed;
}

function getPromptTimestamp(entry: SessionEntry, fallback: number): number {
  if (entry.type !== "message") {
    return fallback;
  }
  const timestamp = (entry.message as { timestamp?: unknown }).timestamp;
  return typeof timestamp === "number" ? timestamp : (parseEntryTimestamp(entry) ?? fallback);
}

export function extractUserPromptText(entry: SessionEntry): string | undefined {
  if (entry.type !== "message" || entry.message.role !== "user") {
    return undefined;
  }
  const text = extractTextContent(entry.message.content).trim();
  return text || undefined;
}

function toPromptCandidate(
  entry: SessionEntry,
  fallbackTimestamp: number,
  sessionIndex: number,
  entryIndex: number,
): PromptCandidate | undefined {
  const text = extractUserPromptText(entry);
  if (!text || !isRecallablePrompt(text)) {
    return undefined;
  }
  return {
    text,
    timestamp: getPromptTimestamp(entry, fallbackTimestamp),
    sessionIndex,
    entryIndex,
  };
}

function comparePromptCandidates(a: PromptCandidate, b: PromptCandidate): number {
  return b.timestamp - a.timestamp || a.sessionIndex - b.sessionIndex || b.entryIndex - a.entryIndex;
}

export function selectRecentPromptTexts(
  candidates: PromptCandidate[],
  maxPrompts = MAX_PROMPTS,
): string[] {
  const seen = new Set<string>();
  const prompts: string[] = [];
  for (const candidate of [...candidates].sort(comparePromptCandidates)) {
    if (seen.has(candidate.text)) continue;
    seen.add(candidate.text);
    prompts.push(candidate.text);
    if (prompts.length >= maxPrompts) break;
  }
  return prompts;
}

async function yieldToTui(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

async function listSessionFiles(sessionDir: string): Promise<SessionFile[]> {
  try {
    const entries = await readdir(sessionDir, { withFileTypes: true });
    const files: SessionFile[] = [];
    for (const [index, entry] of entries.entries()) {
      if (entry.isFile() && entry.name.endsWith(".jsonl")) {
        const path = join(sessionDir, entry.name);
        const fileStat = await stat(path);
        files.push({ path, modifiedMs: fileStat.mtime.getTime() });
      }
      if (index % 50 === 0) {
        await yieldToTui();
      }
    }
    return files.sort((a, b) => b.modifiedMs - a.modifiedMs || b.path.localeCompare(a.path));
  } catch {
    return [];
  }
}

function parseJsonLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

async function parseSessionPromptCandidates(
  content: string,
  file: SessionFile,
  sessionIndex: number,
  cwd: string,
): Promise<PromptCandidate[]> {
  const lines = content.trim().split("\n");
  const header = lines[0]
    ? (parseJsonLine(lines[0]) as { type?: unknown; cwd?: unknown } | undefined)
    : undefined;
  if (header?.type !== "session") {
    return [];
  }
  if (typeof header.cwd === "string" && header.cwd.length > 0 && resolve(header.cwd) !== resolve(cwd)) {
    return [];
  }

  const candidates: PromptCandidate[] = [];
  for (const [lineIndex, line] of lines.slice(1).entries()) {
    const entryIndex = lineIndex + 1;
    const entry = line.trim() ? (parseJsonLine(line) as SessionEntry | undefined) : undefined;
    if (entry) {
      const candidate = toPromptCandidate(entry, file.modifiedMs, sessionIndex, entryIndex);
      if (candidate) {
        candidates.push(candidate);
      }
    }
    if (entryIndex % 200 === 0) {
      await yieldToTui();
    }
  }
  return candidates;
}

async function readSessionPromptCandidates(
  file: SessionFile,
  sessionIndex: number,
  cwd: string,
): Promise<PromptCandidate[]> {
  try {
    return await parseSessionPromptCandidates(
      await readFile(file.path, "utf8"),
      file,
      sessionIndex,
      cwd,
    );
  } catch {
    return [];
  }
}

export async function loadRecentPrompts(
  sessionDir: string,
  cwd: string,
  maxPrompts = MAX_PROMPTS,
): Promise<string[]> {
  const files = await listSessionFiles(sessionDir);
  const candidates: PromptCandidate[] = [];
  let prompts: string[] = [];

  for (const [sessionIndex, file] of files.entries()) {
    if (prompts.length >= maxPrompts) {
      break;
    }
    candidates.push(...(await readSessionPromptCandidates(file, sessionIndex, cwd)));
    prompts = selectRecentPromptTexts(candidates, maxPrompts);
    await yieldToTui();
  }

  return prompts;
}
