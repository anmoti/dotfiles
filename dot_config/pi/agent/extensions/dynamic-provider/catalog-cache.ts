import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";

export const DEFAULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export interface BaseModelEntry {
  id: string;
  api: string;
}

export interface ModelCache<TModel extends BaseModelEntry> {
  version: number;
  fetchedAt: number;
  models: TModel[];
}

export function getAgentDir(): string {
  return process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), ".pi", "agent");
}

export function getCachePath(fileName: string): string {
  return path.join(getAgentDir(), fileName);
}

export function readModelCache<TModel extends BaseModelEntry>(
  fileName: string,
  version: number,
): ModelCache<TModel> | null {
  const filePath = getCachePath(fileName);
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<ModelCache<TModel>>;
    if (
      raw.version !== version ||
      typeof raw.fetchedAt !== "number" ||
      !Array.isArray(raw.models)
    ) {
      return null;
    }
    const validModels = raw.models.every(
      (m) =>
        m !== null &&
        typeof m === "object" &&
        typeof (m as Partial<BaseModelEntry>).id === "string" &&
        typeof (m as Partial<BaseModelEntry>).api === "string",
    );
    if (!validModels) {
      return null;
    }
    return {
      version: raw.version,
      fetchedAt: raw.fetchedAt,
      models: raw.models,
    };
  } catch {
    return null;
  }
}

export function writeModelCache<TModel extends BaseModelEntry>(
  fileName: string,
  version: number,
  models: TModel[],
): ModelCache<TModel> {
  const cache: ModelCache<TModel> = {
    version,
    fetchedAt: Date.now(),
    models,
  };
  const filePath = getCachePath(fileName);
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(cache, null, 2)}\n`, "utf8");
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup failure.
    }
    throw err;
  }
  return cache;
}

export function tryWriteModelCache<TModel extends BaseModelEntry>(
  fileName: string,
  version: number,
  models: TModel[],
): ModelCache<TModel> | null {
  try {
    return writeModelCache(fileName, version, models);
  } catch {
    // Ignore cache write errors in read-only environments.
    return null;
  }
}

export function isModelCacheStale<TModel extends BaseModelEntry>(
  cache: ModelCache<TModel> | null,
  ttlMs: number = DEFAULT_CACHE_TTL_MS,
): boolean {
  if (!cache || cache.models.length === 0) {
    return true;
  }
  return Date.now() - cache.fetchedAt > ttlMs;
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
