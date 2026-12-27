import {
  type FetchCatalogContext,
} from "../dynamic-provider/dynamic-provider.js";
import {
  DEFAULT_CACHE_TTL_MS,
  buildBuiltinModelIndex,
  pickPositiveNumber,
} from "../dynamic-provider/catalog-cache.js";

export const ROUTERPLUS_PROVIDER_ID = "routerplus";
export const ROUTERPLUS_OPENAI_BASE_URL = "https://api.routerplus.com/v1";
export const ROUTERPLUS_ANTHROPIC_BASE_URL = "https://api.routerplus.com";
export const CACHE_TTL_MS = DEFAULT_CACHE_TTL_MS;

// api.routerplus.com/v1/models は API キー必須のため、公開カタログ JSON を基にする。
// API キーがある場合は /v1/models の architecture.input_modalities もマージする。
const CATALOG_URL = "https://app.routerplus.com/api/models.json";
const MODELS_URL = `${ROUTERPLUS_OPENAI_BASE_URL}/models`;

export type RouterPlusApi = "anthropic-messages" | "openai-completions";

export interface RouterPlusCost {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface RouterPlusModel {
  type: "chat";
  id: string;
  name: string;
  api: RouterPlusApi;
  provider: string;
  baseUrl: string;
  reasoning: boolean;
  input: ("text" | "image")[];
  cost: RouterPlusCost;
  contextWindow: number;
  maxTokens: number;
  thinkingLevelMap?: Record<string, string | null>;
  promptCache?: { short?: number; long?: number };
  inputLimits?: Record<string, unknown>;
  compat?: Record<string, unknown>;
}

interface RawPricing {
  prompt?: string | number;
  cached_prompt?: string | number;
  cache_write?: string | number;
  completion?: string | number;
}

interface RawProviderEntry {
  id?: string;
  dialect?: string;
  pricing_usd_per_million?: RawPricing;
}

interface RawModelEntry {
  id: string;
  display_name?: string;
  input_modalities?: string[];
  output_modalities?: string[];
  context_length?: number;
  max_output_tokens?: number;
  pricing_usd_per_million?: RawPricing;
  free_until?: string | null;
  providers?: RawProviderEntry[];
  tool_calls_only?: boolean;
}

interface RawV1ModelEntry {
  id: string;
  architecture?: {
    input_modalities?: string[];
    output_modalities?: string[];
  };
}

const ZERO_COST: RouterPlusCost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

function parseUsdPerMillion(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : 0;
  }
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  return 0;
}

function isFreeUntil(freeUntil: unknown): boolean {
  if (typeof freeUntil !== "string") return false;
  const until = Date.parse(freeUntil);
  return Number.isFinite(until) && until > Date.now();
}

export function computeCost(raw: RawModelEntry): RouterPlusCost {
  if (isFreeUntil(raw.free_until)) {
    return { ...ZERO_COST };
  }
  const pricing = raw.pricing_usd_per_million;
  if (!pricing) {
    return { ...ZERO_COST };
  }
  const prompt = parseUsdPerMillion(pricing.prompt);
  const completion = parseUsdPerMillion(pricing.completion);
  // docs/pricing.md: cached_prompt と cache_write が省略された場合は prompt 単価が適用される。
  // "0" が明示されている場合はそのまま 0 として扱う。
  const hasCachedPrompt = pricing.cached_prompt !== undefined && pricing.cached_prompt !== null;
  const hasCacheWrite = pricing.cache_write !== undefined && pricing.cache_write !== null;
  return {
    input: prompt,
    output: completion,
    cacheRead: hasCachedPrompt ? parseUsdPerMillion(pricing.cached_prompt) : prompt,
    cacheWrite: hasCacheWrite ? parseUsdPerMillion(pricing.cache_write) : prompt,
  };
}

async function fetchV1InputModalitiesIndex(
  apiKey: string | undefined,
  signal?: AbortSignal,
): Promise<Map<string, string[]>> {
  const index = new Map<string, string[]>();
  if (!apiKey) {
    return index;
  }
  try {
    const res = await fetch(MODELS_URL, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal,
    });
    if (!res.ok) {
      return index;
    }
    const payload = (await res.json()) as { data?: RawV1ModelEntry[] };
    const entries = Array.isArray(payload.data) ? payload.data : [];
    for (const entry of entries) {
      const mods = entry?.architecture?.input_modalities;
      if (entry && typeof entry.id === "string" && entry.id && Array.isArray(mods)) {
        index.set(entry.id, mods);
      }
    }
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    // /v1/models が取れなくても公開カタログ単体で続行する。
  }
  return index;
}

export function selectEndpoint(
  providers?: RawProviderEntry[],
): { api: RouterPlusApi; baseUrl: string } {
  if (Array.isArray(providers) && providers.some((p) => p?.dialect === "anthropic")) {
    return { api: "anthropic-messages", baseUrl: ROUTERPLUS_ANTHROPIC_BASE_URL };
  }
  return { api: "openai-completions", baseUrl: ROUTERPLUS_OPENAI_BASE_URL };
}

function lookupBuiltin(index: Map<string, any>, id: string): any {
  const lower = id.toLowerCase();
  const candidates = [lower];
  const slashIdx = lower.indexOf("/");
  if (slashIdx !== -1) {
    candidates.push(lower.slice(slashIdx + 1));
  }
  // RouterPlus は claude-opus-4-6 のようにドットをハイフンで表現する場合がある。
  const normalizedDots = lower.replace(/-(\d+)-(\d+)(?=-|$)/g, "-$1.$2");
  if (normalizedDots !== lower) {
    candidates.push(normalizedDots);
  }
  for (const key of candidates) {
    const hit = index.get(key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function parseInputModalities(
  raw: RawModelEntry,
  builtin: any,
  v1InputModalities?: string[],
): ("text" | "image")[] {
  const result = new Set<"text" | "image">();
  const source = Array.isArray(v1InputModalities)
    ? v1InputModalities
    : Array.isArray(raw.input_modalities)
      ? raw.input_modalities
      : Array.isArray(builtin?.input)
        ? builtin.input
        : undefined;
  if (source) {
    for (const mod of source) {
      if (mod === "text" || mod === "image") {
        result.add(mod);
      }
    }
  }
  result.add("text");
  return Array.from(result);
}

function isSupportedChatModel(raw: RawModelEntry): boolean {
  const outputModalities = raw.output_modalities;
  if (Array.isArray(outputModalities) && !outputModalities.includes("text")) {
    return false;
  }
  if (raw.tool_calls_only === true) {
    return false;
  }
  return true;
}

function sanitizeCompat(
  api: RouterPlusApi,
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

export async function fetchRouterPlusCatalog(
  signal?: AbortSignal,
  catalogCtx?: FetchCatalogContext,
): Promise<RouterPlusModel[]> {
  const [res, v1InputIndex] = await Promise.all([
    fetch(CATALOG_URL, { signal }),
    fetchV1InputModalitiesIndex(catalogCtx?.apiKey, signal),
  ]);
  if (!res.ok) {
    throw new Error(`RouterPlus /api/models.json returned HTTP ${res.status}`);
  }

  const payload = (await res.json()) as { models?: RawModelEntry[] };
  const rawModels = Array.isArray(payload.models) ? payload.models : [];

  const builtinIndex = buildBuiltinModelIndex([
    "anthropic",
    "openai",
    "deepseek",
    "google",
    "openrouter",
  ]);
  const models: RouterPlusModel[] = [];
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
    const { api, baseUrl } = selectEndpoint(raw.providers);

    const contextWindow =
      pickPositiveNumber(raw.context_length, builtin?.contextWindow) ?? 128000;

    const rawMaxTokens =
      pickPositiveNumber(raw.max_output_tokens, builtin?.maxTokens) ?? 16384;

    // RouterPlus の api/models.json は reasoning フラグを返さないため、
    // builtin カタログに無い最新モデルも含めて既知の推論モデルファミリーで補う。
    const reasoning = Boolean(
      builtin?.reasoning ||
        /(^|[-_/])(thinking|reasoner|r1)($|[-_:])/i.test(raw.id) ||
        /^claude-(opus|sonnet|fable|haiku)-(4-[5-9]|5)(\b|-)/i.test(raw.id) ||
        /deepseek\/deepseek-v4/i.test(raw.id) ||
        /google\/gemini-(2\.5|3)/i.test(raw.id),
    );

    const displayName =
      typeof raw.display_name === "string" && raw.display_name.trim().length > 0
        ? raw.display_name.trim()
        : raw.id;

    const model: RouterPlusModel = {
      type: "chat",
      id: raw.id,
      name: displayName,
      api,
      provider: ROUTERPLUS_PROVIDER_ID,
      baseUrl,
      reasoning,
      input: parseInputModalities(raw, builtin, v1InputIndex.get(raw.id)),
      cost: computeCost(raw),
      contextWindow,
      maxTokens: Math.min(rawMaxTokens, contextWindow),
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
    const compat = sanitizeCompat(api, builtin);
    if (compat) {
      model.compat = compat;
    }

    models.push(model);
  }

  models.sort((a, b) => a.id.localeCompare(b.id));
  return models;
}
