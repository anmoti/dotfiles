import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { builtinProviders } from "@earendil-works/pi-ai/providers/all";

export const CROWLLM_PROVIDER_ID = "crowllm";
export const CROWLLM_OPENAI_BASE_URL = "https://crowllm.com/v1";
export const CROWLLM_ANTHROPIC_BASE_URL = "https://crowllm.com";
export const CROWLLM_GEMINI_BASE_URL = "https://crowllm.com/v1beta";

const MODELS_URL = `${CROWLLM_OPENAI_BASE_URL}/models`;
const PRICING_URL = "https://crowllm.com/api/pricing";
const CACHE_VERSION = 1;
export const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export type CrowLLMApi =
  | "anthropic-messages"
  | "google-generative-ai"
  | "openai-completions";

export interface CrowLLMModel {
  type: "chat";
  id: string;
  name: string;
  api: CrowLLMApi;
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

interface RawModelEntry {
  id: string;
  owned_by?: string;
  supported_endpoint_types?: string[];
}

interface RawPricingEntry {
  model_name: string;
  vendor_name?: string;
  tags?: string | null;
  quota_type?: number;
  model_ratio?: number;
  completion_ratio?: number;
  cache_ratio?: number;
  enable_groups?: string[];
  supported_endpoint_types?: string[];
}

export interface CrowLLMCache {
  version: number;
  fetchedAt: number;
  models: CrowLLMModel[];
}

export function getAgentDir(): string {
  return process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), ".pi", "agent");
}

export function getCachePath(): string {
  return path.join(getAgentDir(), "crowllm-models-cache.json");
}

export function readCache(): CrowLLMCache | null {
  const filePath = getCachePath();
  if (!fs.existsSync(filePath)) {
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<CrowLLMCache>;
    if (
      raw.version !== CACHE_VERSION ||
      typeof raw.fetchedAt !== "number" ||
      !Array.isArray(raw.models)
    ) {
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

export function writeCache(models: CrowLLMModel[]): CrowLLMCache {
  const cache: CrowLLMCache = {
    version: CACHE_VERSION,
    fetchedAt: Date.now(),
    models,
  };
  const filePath = getCachePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(cache, null, 2)}\n`, "utf8");
  return cache;
}

export function isCacheStale(cache: CrowLLMCache | null): boolean {
  if (!cache || cache.models.length === 0) {
    return true;
  }
  return Date.now() - cache.fetchedAt > CACHE_TTL_MS;
}

export function selectEndpoint(supportedEndpointTypes?: string[]): {
  api: CrowLLMApi;
  baseUrl: string;
} {
  const types = Array.isArray(supportedEndpointTypes) ? supportedEndpointTypes : [];
  if (types.includes("anthropic")) {
    return { api: "anthropic-messages", baseUrl: CROWLLM_ANTHROPIC_BASE_URL };
  }
  if (types.includes("gemini")) {
    return { api: "google-generative-ai", baseUrl: CROWLLM_GEMINI_BASE_URL };
  }
  return { api: "openai-completions", baseUrl: CROWLLM_OPENAI_BASE_URL };
}

function stripVariantSuffixes(id: string): string[] {
  const candidates: string[] = [id];
  const noFree = id.replace(/:free$/, "");
  if (noFree !== id) candidates.push(noFree);
  const noThinking = noFree.replace(/-thinking$/, "");
  if (noThinking !== noFree) candidates.push(noThinking);
  return candidates;
}

function buildBuiltinModelIndex(): Map<string, any> {
  const index = new Map<string, any>();
  const preferredOrder = new Set(["anthropic", "google", "openai", "openrouter"]);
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
      const keys = [model.id];
      const slashIdx = model.id.indexOf("/");
      if (slashIdx !== -1) {
        keys.push(model.id.slice(slashIdx + 1));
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

function roundCost(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 1_000_000) / 1_000_000;
}

function computeCost(pricing: RawPricingEntry | undefined): CrowLLMModel["cost"] {
  if (!pricing || (pricing.quota_type !== undefined && pricing.quota_type !== 0)) {
    return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  }
  const modelRatio = typeof pricing.model_ratio === "number" ? pricing.model_ratio : 0;
  if (modelRatio <= 0) {
    return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  }
  const input = modelRatio * 2;
  const completionRatio =
    typeof pricing.completion_ratio === "number" ? pricing.completion_ratio : 1;
  const cacheRatio = typeof pricing.cache_ratio === "number" ? pricing.cache_ratio : 0;
  return {
    input: roundCost(input),
    output: roundCost(input * completionRatio),
    cacheRead: roundCost(input * cacheRatio),
    cacheWrite: 0,
  };
}

function inferImageInput(id: string, builtin: any): ("text" | "image")[] {
  if (Array.isArray(builtin?.input) && builtin.input.length > 0) {
    return builtin.input.filter((m: unknown): m is "text" | "image" => m === "text" || m === "image");
  }
  if (/(^claude-|^gemini-|^gpt-|vision|-vl\b|-vl-|omni)/i.test(id)) {
    return ["text", "image"];
  }
  return ["text"];
}

function hasThinkingTag(pricing: RawPricingEntry | undefined): boolean {
  if (!pricing?.tags) return false;
  return pricing.tags
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .includes("thinking");
}

function lookupByCandidates<T>(map: Map<string, T>, id: string): T | undefined {
  for (const key of stripVariantSuffixes(id)) {
    const hit = map.get(key);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

export async function fetchCrowLLMCatalog(signal?: AbortSignal): Promise<CrowLLMModel[]> {
  const [modelsRes, pricingRes] = await Promise.all([
    fetch(MODELS_URL, { signal }),
    fetch(PRICING_URL, { signal }).catch(() => null),
  ]);

  if (!modelsRes.ok) {
    throw new Error(`CrowLLM /v1/models returned HTTP ${modelsRes.status}`);
  }

  const modelsPayload = (await modelsRes.json()) as { data?: RawModelEntry[] };
  const rawModels = Array.isArray(modelsPayload.data) ? modelsPayload.data : [];

  const pricingMap = new Map<string, RawPricingEntry>();
  if (pricingRes && pricingRes.ok) {
    try {
      const pricingPayload = (await pricingRes.json()) as { data?: RawPricingEntry[] };
      if (Array.isArray(pricingPayload.data)) {
        for (const entry of pricingPayload.data) {
          if (entry && typeof entry.model_name === "string") {
            pricingMap.set(entry.model_name, entry);
          }
        }
      }
    } catch {
      // Pricing metadata is optional; continue with zeroed cost fallback.
    }
  }

  const builtinIndex = buildBuiltinModelIndex();
  const models: CrowLLMModel[] = [];
  const seenIds = new Set<string>();

  for (const raw of rawModels) {
    if (!raw || typeof raw.id !== "string" || !raw.id || seenIds.has(raw.id)) {
      continue;
    }
    seenIds.add(raw.id);

    const exactPricing = pricingMap.get(raw.id);
    const fallbackPricing = exactPricing ?? lookupByCandidates(pricingMap, raw.id);
    const builtin = lookupByCandidates(builtinIndex, raw.id);

    const endpointTypes =
      raw.supported_endpoint_types ?? fallbackPricing?.supported_endpoint_types;
    const { api, baseUrl } = selectEndpoint(endpointTypes);

    const reasoning = Boolean(
      builtin?.reasoning ||
        hasThinkingTag(exactPricing) ||
        hasThinkingTag(fallbackPricing) ||
        /(^|[-_])(thinking|reasoner|r1)($|[-_:])/i.test(raw.id),
    );

    const model: CrowLLMModel = {
      type: "chat",
      id: raw.id,
      name: raw.id,
      api,
      provider: CROWLLM_PROVIDER_ID,
      baseUrl,
      reasoning,
      input: inferImageInput(raw.id, builtin),
      cost: computeCost(fallbackPricing),
      contextWindow:
        typeof builtin?.contextWindow === "number" && builtin.contextWindow > 0
          ? builtin.contextWindow
          : 128000,
      maxTokens:
        typeof builtin?.maxTokens === "number" && builtin.maxTokens > 0
          ? builtin.maxTokens
          : 16384,
    };

    if (builtin?.thinkingLevelMap && typeof builtin.thinkingLevelMap === "object") {
      model.thinkingLevelMap = builtin.thinkingLevelMap;
    }
    if (builtin?.promptCache && typeof builtin.promptCache === "object") {
      model.promptCache = builtin.promptCache;
    }
    if (builtin?.inputLimits && typeof builtin.inputLimits === "object") {
      model.inputLimits = builtin.inputLimits;
    }
    if (builtin?.api === api && builtin?.compat && typeof builtin.compat === "object") {
      model.compat = builtin.compat;
    }

    models.push(model);
  }

  models.sort((a, b) => a.id.localeCompare(b.id));
  return models;
}
