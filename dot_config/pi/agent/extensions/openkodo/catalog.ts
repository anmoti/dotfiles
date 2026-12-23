import {
  DEFAULT_CACHE_TTL_MS,
  type ModelCache,
  buildBuiltinModelIndex,
  getAgentDir,
  getCachePath,
  isModelCacheStale,
  pickPositiveNumber,
  readModelCache,
  writeModelCache,
} from "../dynamic-provider/catalog-cache.js";

export const OPENKODO_PROVIDER_ID = "openkodo";
export const OPENKODO_OPENAI_BASE_URL = "https://api.openkodo.ai/v1";
export const OPENKODO_ANTHROPIC_BASE_URL = "https://api.openkodo.ai";
export const CACHE_FILE_NAME = "openkodo-models-cache.json";
export const CACHE_VERSION = 1;
export const CACHE_TTL_MS = DEFAULT_CACHE_TTL_MS;

const MODELS_URL = `${OPENKODO_OPENAI_BASE_URL}/models`;

export type OpenKodoApi = "anthropic-messages" | "openai-completions";

export interface OpenKodoModel {
  type: "chat";
  id: string;
  name: string;
  api: OpenKodoApi;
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

interface RawArchitecture {
  input_modalities?: string[];
  output_modalities?: string[];
  modality?: string;
}

interface RawReasoning {
  supported?: boolean;
  efforts?: string[];
}

interface RawTopProvider {
  context_length?: number;
  max_completion_tokens?: number;
}

interface RawModelEntry {
  id: string;
  name?: string;
  owned_by?: string;
  architecture?: RawArchitecture;
  context_length?: number;
  max_output_tokens?: number;
  max_completion_tokens?: number;
  top_provider?: RawTopProvider;
  reasoning?: RawReasoning;
  reasoning_efforts?: string[];
  supported_parameters?: string[];
}

export type OpenKodoCache = ModelCache<OpenKodoModel>;

export { getAgentDir };

export function getOpenKodoCachePath(): string {
  return getCachePath(CACHE_FILE_NAME);
}

export function readCache(): OpenKodoCache | null {
  return readModelCache<OpenKodoModel>(CACHE_FILE_NAME, CACHE_VERSION);
}

export function writeCache(models: OpenKodoModel[]): OpenKodoCache {
  return writeModelCache(CACHE_FILE_NAME, CACHE_VERSION, models);
}

export function isCacheStale(cache: OpenKodoCache | null): boolean {
  return isModelCacheStale(cache, CACHE_TTL_MS);
}

export function selectEndpoint(id: string): {
  api: OpenKodoApi;
  baseUrl: string;
} {
  if (id.toLowerCase().startsWith("claude-")) {
    return { api: "anthropic-messages", baseUrl: OPENKODO_ANTHROPIC_BASE_URL };
  }
  return { api: "openai-completions", baseUrl: OPENKODO_OPENAI_BASE_URL };
}

function lookupBuiltin(index: Map<string, any>, id: string): any {
  const lower = id.toLowerCase();
  const candidates = [lower];
  const slashIdx = lower.indexOf("/");
  if (slashIdx !== -1) {
    candidates.push(lower.slice(slashIdx + 1));
  }
  for (const key of candidates) {
    const hit = index.get(key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function parseInputModalities(raw: RawModelEntry): ("text" | "image")[] {
  const result = new Set<"text" | "image">();
  const inputModalities = raw.architecture?.input_modalities;
  if (Array.isArray(inputModalities)) {
    for (const mod of inputModalities) {
      if (mod === "text" || mod === "image") {
        result.add(mod);
      }
    }
  }
  result.add("text");
  return Array.from(result);
}

function isSupportedChatModel(raw: RawModelEntry): boolean {
  const outputModalities = raw.architecture?.output_modalities;
  if (Array.isArray(outputModalities) && !outputModalities.includes("text")) {
    return false;
  }
  const params = raw.supported_parameters;
  if (Array.isArray(params) && !params.includes("tools")) {
    return false;
  }
  return true;
}

const THINKING_LEVELS = ["minimal", "low", "medium", "high", "xhigh", "max"] as const;

function buildThinkingLevelMap(
  raw: RawModelEntry,
  builtin: any,
): Record<string, string | null> | undefined {
  const efforts = Array.isArray(raw.reasoning?.efforts)
    ? raw.reasoning.efforts
    : Array.isArray(raw.reasoning_efforts)
      ? raw.reasoning_efforts
      : undefined;

  if (efforts && efforts.length > 0) {
    const allowed = new Set(efforts.map((e) => e.toLowerCase()));
    const map: Record<string, string | null> = {
      off: allowed.has("none") ? "none" : null,
    };
    for (const level of THINKING_LEVELS) {
      map[level] = allowed.has(level) ? level : null;
    }
    return map;
  }

  if (builtin?.thinkingLevelMap && typeof builtin.thinkingLevelMap === "object") {
    return builtin.thinkingLevelMap;
  }
  return undefined;
}

function sanitizeCompat(
  api: OpenKodoApi,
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

export async function fetchOpenKodoCatalog(
  signal?: AbortSignal,
): Promise<OpenKodoModel[]> {
  const res = await fetch(MODELS_URL, { signal });
  if (!res.ok) {
    throw new Error(`OpenKodo /v1/models returned HTTP ${res.status}`);
  }

  const payload = (await res.json()) as { data?: RawModelEntry[] };
  const rawModels = Array.isArray(payload.data) ? payload.data : [];

  const builtinIndex = buildBuiltinModelIndex(["anthropic", "openai", "deepseek", "openrouter"]);
  const models: OpenKodoModel[] = [];
  const seenIds = new Set<string>();

  for (const raw of rawModels) {
    if (!raw || typeof raw.id !== "string" || !raw.id || seenIds.has(raw.id)) {
      continue;
    }
    if (!isSupportedChatModel(raw)) {
      continue;
    }
    seenIds.add(raw.id);

    const builtin = lookupBuiltin(builtinIndex, raw.id);
    const { api, baseUrl } = selectEndpoint(raw.id);

    const contextWindow =
      pickPositiveNumber(
        raw.context_length,
        raw.top_provider?.context_length,
        builtin?.contextWindow,
      ) ?? 128000;

    const rawMaxTokens =
      pickPositiveNumber(
        raw.max_output_tokens,
        raw.max_completion_tokens,
        raw.top_provider?.max_completion_tokens,
        builtin?.maxTokens,
      ) ?? 16384;

    const reasoning = Boolean(
      raw.reasoning?.supported ||
        (Array.isArray(raw.reasoning_efforts) && raw.reasoning_efforts.length > 0),
    );

    const displayName =
      typeof raw.name === "string" && raw.name.trim().length > 0 ? raw.name.trim() : raw.id;

    const model: OpenKodoModel = {
      type: "chat",
      id: raw.id,
      name: displayName,
      api,
      provider: OPENKODO_PROVIDER_ID,
      baseUrl,
      reasoning,
      input: parseInputModalities(raw),
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow,
      maxTokens: Math.min(rawMaxTokens, contextWindow),
    };

    if (reasoning) {
      const thinkingLevelMap = buildThinkingLevelMap(raw, builtin);
      if (thinkingLevelMap) {
        model.thinkingLevelMap = thinkingLevelMap;
      }
    }
    if (builtin?.promptCache && typeof builtin.promptCache === "object") {
      model.promptCache = builtin.promptCache;
    }
    if (builtin?.inputLimits && typeof builtin.inputLimits === "object") {
      model.inputLimits = builtin.inputLimits;
    }
    const compat = sanitizeCompat(api, builtin);
    if (compat) {
      model.compat = compat;
    }

    models.push(model);
  }

  models.sort((a, b) => a.id.localeCompare(b.id));
  return models;
}
