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
