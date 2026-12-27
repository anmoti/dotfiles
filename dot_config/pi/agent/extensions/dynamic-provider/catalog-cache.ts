import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";

export const DEFAULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export interface BaseModelEntry {
  id: string;
  api: string;
}

export interface StoredCatalog<TModel extends BaseModelEntry> {
  models?: TModel[];
  checkedAt?: number;
}

export function readBundledModels<TModel extends BaseModelEntry>(
  moduleUrl: string,
  relativePath = "./models.json",
): TModel[] {
  try {
    const filePath = fileURLToPath(new URL(relativePath, moduleUrl));
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
    if (!Array.isArray(raw)) {
      return [];
    }
    const valid = raw.every(
      (m) =>
        m !== null &&
        typeof m === "object" &&
        typeof (m as Partial<BaseModelEntry>).id === "string" &&
        typeof (m as Partial<BaseModelEntry>).api === "string",
    );
    return valid ? (raw as TModel[]) : [];
  } catch {
    return [];
  }
}

export function extractStoredModels<TModel extends BaseModelEntry>(
  stored: unknown,
): TModel[] | null {
  if (!stored || typeof stored !== "object") {
    return null;
  }
  const models = (stored as StoredCatalog<TModel>).models;
  if (!Array.isArray(models) || models.length === 0) {
    return null;
  }
  const valid = models.every(
    (m) =>
      m !== null &&
      typeof m === "object" &&
      typeof (m as Partial<BaseModelEntry>).id === "string" &&
      typeof (m as Partial<BaseModelEntry>).api === "string",
  );
  return valid ? models : null;
}

export function isStoredCatalogFresh(
  stored: unknown,
  ttlMs: number = DEFAULT_CACHE_TTL_MS,
): boolean {
  if (!stored || typeof stored !== "object") {
    return false;
  }
  const checkedAt = (stored as StoredCatalog<BaseModelEntry>).checkedAt;
  if (typeof checkedAt !== "number" || !Number.isFinite(checkedAt)) {
    return false;
  }
  if (!extractStoredModels(stored)) {
    return false;
  }
  return Date.now() - checkedAt <= ttlMs;
}

export function buildBuiltinModelIndex(preferredProviderIds: string[]): Map<string, any> {
  const index = new Map<string, any>();
  const preferredOrder = new Set(preferredProviderIds);
  const providers: any[] = (builtinProviders as () => any[])();

  const sorted = [...providers].sort((a, b) => {
    const aPref = preferredOrder.has(a.id) ? 0 : 1;
    const bPref = preferredOrder.has(b.id) ? 0 : 1;
    return aPref - bPref;
  });

  for (const provider of sorted) {
    let models: any[] = [];
    try {
      models = typeof provider.getModels === "function" ? provider.getModels() : [];
    } catch {
      continue;
    }
    for (const model of models) {
      if (!model || typeof model.id !== "string") continue;
      if (model.type && model.type !== "chat") continue;
      const lower = model.id.toLowerCase();
      const keys = [lower];
      const slashIdx = lower.indexOf("/");
      if (slashIdx !== -1) {
        keys.push(lower.slice(slashIdx + 1));
      }
      for (const key of keys) {
        if (!index.has(key)) {
          index.set(key, model);
        }
      }
    }
  }
  return index;
}

export function pickPositiveNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return undefined;
}

const DATE_SUFFIX_RE = /-(?:\d{4}|\d{8}|\d{4}-\d{2}-\d{2})$/;
const VARIANT_SUFFIX_RE = /(?::free|-(?:thinking|uncensored|heretic|cyber))$/i;

function addNormalizedCandidates(
  candidates: string[],
  seen: Set<string>,
  base: string,
): void {
  const push = (value: string) => {
    if (value && !seen.has(value)) {
      seen.add(value);
      candidates.push(value);
    }
  };
  push(base);
  // RouterPlus 等は claude-opus-4-6 のようにドットをハイフンで表現する場合がある。
  push(base.replace(/-(\d+)-(\d+)(?=-|$)/g, "-$1.$2"));
}

export function lookupBuiltinModel(
  index: Map<string, any>,
  idOrIds: string | readonly (string | null | undefined)[],
): any {
  const inputs = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
  const exactCandidates: string[] = [];
  const exactSeen = new Set<string>();

  for (const rawId of inputs) {
    if (typeof rawId !== "string" || !rawId) continue;
    const lower = rawId.toLowerCase();
    addNormalizedCandidates(exactCandidates, exactSeen, lower);
    const slashIdx = lower.indexOf("/");
    if (slashIdx !== -1) {
      addNormalizedCandidates(exactCandidates, exactSeen, lower.slice(slashIdx + 1));
    }
  }

  for (const key of exactCandidates) {
    const hit = index.get(key);
    if (hit !== undefined) return hit;
  }

  // 完全一致が見つからない場合、末尾のバリアント (:free, -thinking, -uncensored 等) と
  // 日付スナップショット (-1214, -20261214, -2026-12-14) を順に剥がしてフォールバックする。
  const fallbackCandidates: string[] = [];
  const fallbackSeen = new Set<string>(exactSeen);
  for (const key of exactCandidates) {
    let current = key;
    for (let i = 0; i < 4; i++) {
      const next = current.replace(VARIANT_SUFFIX_RE, "").replace(DATE_SUFFIX_RE, "");
      if (next === current || !next) break;
      current = next;
      if (!fallbackSeen.has(current)) {
        fallbackSeen.add(current);
        fallbackCandidates.push(current);
      }
    }
  }

  for (const key of fallbackCandidates) {
    const hit = index.get(key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

export function sanitizeBuiltinCompat(
  api: string,
  builtin: any,
): Record<string, unknown> | undefined {
  if (builtin?.api !== api || !builtin?.compat || typeof builtin.compat !== "object") {
    return undefined;
  }
  const compat: Record<string, unknown> = { ...builtin.compat };
  if (api === "openai-completions") {
    if (compat.thinkingFormat === "openrouter") {
      delete compat.thinkingFormat;
    }
    delete compat.sendSessionAffinityHeaders;
  } else if (api === "anthropic-messages") {
    delete compat.allowedFallbackModels;
  }
  return Object.keys(compat).length > 0 ? compat : undefined;
}
