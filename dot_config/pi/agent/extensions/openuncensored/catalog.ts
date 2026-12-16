import {
  DEFAULT_CACHE_TTL_MS,
  type ModelCache,
  buildBuiltinModelIndex,
  getAgentDir,
  getCachePath,
  isModelCacheStale,
  readModelCache,
  writeModelCache,
} from "../dynamic-provider/catalog-cache.js";

export const OPENUNCENSORED_PROVIDER_ID = "openuncensored";
export const OPENUNCENSORED_BASE_URL = "https://api.openuncensored.com/v1";
export const CACHE_FILE_NAME = "openuncensored-models-cache.json";
export const CACHE_VERSION = 1;
export const CACHE_TTL_MS = DEFAULT_CACHE_TTL_MS;

const MODELS_URL = `${OPENUNCENSORED_BASE_URL}/models`;

export type OpenUncensoredApi = "openai-completions";

export interface OpenUncensoredModel {
  type: "chat";
  id: string;
  name: string;
  api: OpenUncensoredApi;
  provider: string;
  baseUrl: string;
  reasoning: boolean;
  input: ("text" | "image")[];
  cost: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
  contextWindow: number;
  maxTokens: number;
  thinkingLevelMap?: Record<string, string | null>;
  promptCache?: { short?: number; long?: number };
  inputLimits?: Record<string, unknown>;
  compat?: Record<string, unknown>;
}

interface RawPricing {
  prompt?: string | number;
  completion?: string | number;
  cache_read?: string | number;
  cache_write?: string | number;
}

interface RawModelEntry {
  id: string;
  owned_by?: string;
  base_model?: string | null;
  modality?: string;
  input_modalities?: string[];
  context_length?: number;
  pricing?: RawPricing;
  tags?: string[];
  available?: boolean;
}

export type OpenUncensoredCache = ModelCache<OpenUncensoredModel>;

export { getAgentDir };

export function getOpenUncensoredCachePath(): string {
  return getCachePath(CACHE_FILE_NAME);
}

export function readCache(): OpenUncensoredCache | null {
  return readModelCache<OpenUncensoredModel>(CACHE_FILE_NAME, CACHE_VERSION);
}

export function writeCache(models: OpenUncensoredModel[]): OpenUncensoredCache {
  return writeModelCache(CACHE_FILE_NAME, CACHE_VERSION, models);
}

export function isCacheStale(cache: OpenUncensoredCache | null): boolean {
  return isModelCacheStale(cache, CACHE_TTL_MS);
}

function lookupBuiltin(index: Map<string, any>, raw: RawModelEntry): any {
  const candidates: string[] = [raw.id.toLowerCase()];
  if (raw.base_model && raw.base_model !== "unknown") {
    const lowerBase = raw.base_model.toLowerCase();
    candidates.push(lowerBase);
    const slashIdx = lowerBase.indexOf("/");
    if (slashIdx !== -1) {
      candidates.push(lowerBase.slice(slashIdx + 1));
    }
  }
  for (const key of candidates) {
    const hit = index.get(key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function roundCost(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 1_000_000) / 1_000_000;
}

function parsePerMillionCost(raw: string | number | undefined): number {
  if (raw === undefined || raw === null) return 0;
  const parsed = typeof raw === "number" ? raw : Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return roundCost(parsed * 1_000_000);
}

function computeCost(pricing: RawPricing | undefined): OpenUncensoredModel["cost"] {
  if (!pricing) {
    return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  }
  return {
    input: parsePerMillionCost(pricing.prompt),
    output: parsePerMillionCost(pricing.completion),
    cacheRead: parsePerMillionCost(pricing.cache_read),
    cacheWrite: parsePerMillionCost(pricing.cache_write),
  };
}

function parseInputModalities(raw: RawModelEntry): ("text" | "image")[] {
  const result = new Set<"text" | "image">();
  if (Array.isArray(raw.input_modalities)) {
    for (const mod of raw.input_modalities) {
      if (mod === "text" || mod === "image") {
        result.add(mod);
      }
    }
  }
  if (Array.isArray(raw.tags) && raw.tags.some((t) => t.toLowerCase() === "vision")) {
    result.add("image");
  }
  result.add("text");
  return Array.from(result);
}

function hasReasoningTag(tags: string[] | undefined): boolean {
  if (!Array.isArray(tags)) return false;
  return tags.some((t) => {
    const lower = t.trim().toLowerCase();
    return lower === "thinking" || lower === "reasoning";
  });
}

function computeMaxTokens(contextWindow: number, builtin: any): number {
  const candidate =
    typeof builtin?.maxTokens === "number" && builtin.maxTokens > 0 ? builtin.maxTokens : 16384;
  return Math.min(candidate, Math.max(1024, Math.floor(contextWindow / 2)));
}

export async function fetchOpenUncensoredCatalog(
  signal?: AbortSignal,
): Promise<OpenUncensoredModel[]> {
  const res = await fetch(MODELS_URL, { signal });
  if (!res.ok) {
    throw new Error(`OpenUncensored /v1/models returned HTTP ${res.status}`);
  }

  const payload = (await res.json()) as { data?: RawModelEntry[] };
  const rawModels = Array.isArray(payload.data) ? payload.data : [];

  const builtinIndex = buildBuiltinModelIndex([
    "openrouter",
    "openai",
    "deepseek",
    "google",
    "anthropic",
  ]);
  const models: OpenUncensoredModel[] = [];
  const seenIds = new Set<string>();

  for (const raw of rawModels) {
    if (!raw || typeof raw.id !== "string" || !raw.id || seenIds.has(raw.id)) {
      continue;
    }
    if (raw.available === false) {
      continue;
    }
    if (raw.modality && raw.modality !== "text") {
      continue;
    }
    seenIds.add(raw.id);

    const builtin = lookupBuiltin(builtinIndex, raw);
    const contextWindow =
      typeof raw.context_length === "number" && raw.context_length > 0
        ? raw.context_length
        : typeof builtin?.contextWindow === "number" && builtin.contextWindow > 0
          ? builtin.contextWindow
          : 128000;

    const reasoning = Boolean(
      hasReasoningTag(raw.tags) || /(^|[-_])(thinking|reasoner|r1)($|[-_:])/i.test(raw.id),
    );

    const model: OpenUncensoredModel = {
      type: "chat",
      id: raw.id,
      name: raw.id,
      api: "openai-completions",
      provider: OPENUNCENSORED_PROVIDER_ID,
      baseUrl: OPENUNCENSORED_BASE_URL,
      reasoning,
      input: parseInputModalities(raw),
      cost: computeCost(raw.pricing),
      contextWindow,
      maxTokens: computeMaxTokens(contextWindow, builtin),
    };

    if (reasoning && builtin?.thinkingLevelMap && typeof builtin.thinkingLevelMap === "object") {
      model.thinkingLevelMap = builtin.thinkingLevelMap;
    }
    if (builtin?.promptCache && typeof builtin.promptCache === "object") {
      model.promptCache = builtin.promptCache;
    }
    if (builtin?.inputLimits && typeof builtin.inputLimits === "object") {
      model.inputLimits = builtin.inputLimits;
    }
    if (
      builtin?.api === "openai-completions" &&
      builtin?.compat &&
      typeof builtin.compat === "object"
    ) {
      model.compat = builtin.compat;
    }

    models.push(model);
  }

  models.sort((a, b) => a.id.localeCompare(b.id));
  return models;
}
