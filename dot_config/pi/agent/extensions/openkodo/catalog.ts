import {
  DEFAULT_CACHE_TTL_MS,
  buildBuiltinModelIndex,
  pickPositiveNumber,
} from "../dynamic-provider/catalog-cache.js";

export const OPENKODO_PROVIDER_ID = "openkodo";
export const OPENKODO_OPENAI_BASE_URL = "https://api.openkodo.ai/v1";
export const OPENKODO_ANTHROPIC_BASE_URL = "https://api.openkodo.ai";
export const CACHE_TTL_MS = DEFAULT_CACHE_TTL_MS;

const MODELS_URL = `${OPENKODO_OPENAI_BASE_URL}/models`;
// /v1/models は価格を返さないため、公開サイトが使う pricing API から補う。
const PRICING_URL = "https://openkodo.ai/api/public/models";

export type OpenKodoApi = "anthropic-messages" | "openai-completions";

export interface OpenKodoCost {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  tiers?: (OpenKodoCost & { inputTokensAbove: number })[];
}

export interface OpenKodoModel {
  type: "chat";
  id: string;
  name: string;
  api: OpenKodoApi;
  provider: string;
  baseUrl: string;
  reasoning: boolean;
  input: ("text" | "image")[];
  cost: OpenKodoCost;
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

interface RawPricingEntry {
  code: string;
  kind?: string;
  input_price_micros_per_mtok?: number;
  output_price_micros_per_mtok?: number;
  cached_input_price_micros_per_mtok?: number;
  cache_write_price_micros_per_mtok?: number;
  high_rate_threshold_tokens?: number;
  high_input_price_micros_per_mtok?: number;
  high_output_price_micros_per_mtok?: number;
  high_cached_input_price_micros_per_mtok?: number;
  high_cache_write_price_micros_per_mtok?: number;
  free_until?: string | null;
}

const ZERO_COST: OpenKodoCost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

function microsToUsdPerMillion(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value / 1_000_000
    : 0;
}

function isFreeUntil(freeUntil: unknown): boolean {
  if (typeof freeUntil !== "string") return false;
  const until = Date.parse(freeUntil);
  return Number.isFinite(until) && until > Date.now();
}

export function computeCost(pricing: RawPricingEntry | undefined): OpenKodoCost {
  if (!pricing || isFreeUntil(pricing.free_until)) {
    return { ...ZERO_COST };
  }
  const cost: OpenKodoCost = {
    input: microsToUsdPerMillion(pricing.input_price_micros_per_mtok),
    output: microsToUsdPerMillion(pricing.output_price_micros_per_mtok),
    cacheRead: microsToUsdPerMillion(pricing.cached_input_price_micros_per_mtok),
    cacheWrite: microsToUsdPerMillion(pricing.cache_write_price_micros_per_mtok),
  };
  const threshold = pricing.high_rate_threshold_tokens ?? 0;
  const high: OpenKodoCost = {
    input: microsToUsdPerMillion(pricing.high_input_price_micros_per_mtok),
    output: microsToUsdPerMillion(pricing.high_output_price_micros_per_mtok),
    cacheRead: microsToUsdPerMillion(pricing.high_cached_input_price_micros_per_mtok),
    cacheWrite: microsToUsdPerMillion(pricing.high_cache_write_price_micros_per_mtok),
  };
  if (threshold > 0 && (high.input > 0 || high.output > 0 || high.cacheRead > 0 || high.cacheWrite > 0)) {
    cost.tiers = [{ inputTokensAbove: threshold, ...high }];
  }
  return cost;
}

async function fetchPricingIndex(
  signal?: AbortSignal,
): Promise<Map<string, RawPricingEntry>> {
  const index = new Map<string, RawPricingEntry>();
  try {
    const res = await fetch(PRICING_URL, { signal });
    if (!res.ok) {
      return index;
    }
    const payload = (await res.json()) as { models?: RawPricingEntry[] };
    const entries = Array.isArray(payload.models) ? payload.models : [];
    for (const entry of entries) {
      if (entry && typeof entry.code === "string" && entry.code) {
        index.set(entry.code, entry);
      }
    }
  } catch (error) {
    // abort は価格なしの結果をキャッシュさせないよう呼び出し元へ返す。
    if (signal?.aborted) {
      throw error;
    }
    // 価格が取れなくてもカタログ自体は使えるようにする。
  }
  return index;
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
  const [res, pricingIndex] = await Promise.all([
    fetch(MODELS_URL, { signal }),
    fetchPricingIndex(signal),
  ]);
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
      cost: computeCost(pricingIndex.get(raw.id)),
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
