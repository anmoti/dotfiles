import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  anthropicMessagesApi,
  googleGenerativeAIApi,
  openAICompletionsApi,
  openAIResponsesApi,
} from "@earendil-works/pi-ai/compat";
import {
  type BaseModelEntry,
  DEFAULT_CACHE_TTL_MS,
  type ModelCache,
  isModelCacheStale,
  readModelCache,
  tryWriteModelCache,
} from "./catalog-cache.js";

const DEFAULT_STARTUP_FETCH_TIMEOUT_MS = 5000;
const DEFAULT_REFRESH_TIMEOUT_MS = 15000;

function getApiImpl(api: string) {
  switch (api) {
    case "anthropic-messages":
      return anthropicMessagesApi();
    case "google-generative-ai":
      return googleGenerativeAIApi();
    case "openai-responses":
      return openAIResponsesApi();
    case "openai-completions":
    default:
      return openAICompletionsApi();
  }
}

export interface DynamicProviderConfig<TModel extends BaseModelEntry> {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyEnv: string;
  apiKeyLabel?: string;
  apiKeyPrompt?: string;
  cacheFileName: string;
  cacheVersion: number;
  cacheTtlMs?: number;
  startupFetchTimeoutMs?: number;
  refreshTimeoutMs?: number;
  fetchCatalog: (signal?: AbortSignal) => Promise<TModel[]>;
}

export interface DynamicProviderHandle<TModel extends BaseModelEntry> {
  provider: Record<string, any>;
  setModels: (next: TModel[]) => void;
  getModels: () => TModel[];
}

export function createDynamicProvider<TModel extends BaseModelEntry>(
  config: DynamicProviderConfig<TModel>,
  initialModels: TModel[],
): DynamicProviderHandle<TModel> {
  let models: TModel[] = [...initialModels];

  const resolveEnvKey = async (ctx?: { env?: (name: string) => unknown }) => {
    if (typeof ctx?.env === "function") {
      const fromCtx = await Promise.resolve(ctx.env(config.apiKeyEnv));
      return typeof fromCtx === "string" && fromCtx.length > 0 ? fromCtx : undefined;
    }
    const fromProcess = process.env[config.apiKeyEnv];
    return typeof fromProcess === "string" && fromProcess.length > 0 ? fromProcess : undefined;
  };

  const provider: Record<string, any> = {
    id: config.id,
    name: config.name,
    baseUrl: config.baseUrl,
    auth: {
      apiKey: {
        name: config.apiKeyLabel ?? `${config.name} API Key`,
        async login(interaction: any) {
          const key = await interaction.prompt({
            type: "secret",
            message: config.apiKeyPrompt ?? `${config.name} API key`,
          });
          return { type: "api_key", key };
        },
        async resolve(args: any) {
          args?.signal?.throwIfAborted?.();
          if (args?.credential?.key) {
            return {
              auth: { apiKey: args.credential.key },
              env: args.credential.env,
              source: "stored credential",
            };
          }
          const envKey = await resolveEnvKey(args?.ctx);
          if (envKey) {
            return {
              auth: { apiKey: envKey },
              source: config.apiKeyEnv,
            };
          }
          return undefined;
        },
      },
    },
    getModels: () => models,
    async refreshModels(context: any) {
      const fetched = await config.fetchCatalog(context?.signal);
      models = fetched;
      tryWriteModelCache(config.cacheFileName, config.cacheVersion, fetched);
      if (typeof context?.publish === "function") {
        context.publish({
          update: () => fetched,
        });
      }
    },
    stream(model: any, context: any, options: any) {
      return getApiImpl(model.api).stream(model, context, options);
    },
    streamSimple(model: any, context: any, options: any) {
      return getApiImpl(model.api).streamSimple(model, context, options);
    },
  };

  return {
    provider,
    setModels(next: TModel[]) {
      models = [...next];
    },
    getModels() {
      return models;
    },
  };
}

async function fetchWithTimeout<TModel extends BaseModelEntry>(
  fetchCatalog: (signal?: AbortSignal) => Promise<TModel[]>,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<TModel[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await fetchCatalog(controller.signal);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onAbort);
  }
}

export async function registerDynamicProviderExtension<TModel extends BaseModelEntry>(
  pi: ExtensionAPI,
  config: DynamicProviderConfig<TModel>,
): Promise<void> {
  const ttlMs = config.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const startupTimeoutMs = config.startupFetchTimeoutMs ?? DEFAULT_STARTUP_FETCH_TIMEOUT_MS;
  const refreshTimeoutMs = config.refreshTimeoutMs ?? DEFAULT_REFRESH_TIMEOUT_MS;

  let cache: ModelCache<TModel> | null = readModelCache<TModel>(
    config.cacheFileName,
    config.cacheVersion,
  );
  let initialModels: TModel[] = cache?.models ?? [];

  if (initialModels.length === 0) {
    try {
      const fetched = await fetchWithTimeout(config.fetchCatalog, startupTimeoutMs);
      if (fetched.length > 0) {
        initialModels = fetched;
        cache = tryWriteModelCache(config.cacheFileName, config.cacheVersion, fetched) ?? {
          version: config.cacheVersion,
          fetchedAt: Date.now(),
          models: fetched,
        };
      }
    } catch {
      // Allow Pi to start even if offline; background refresh will retry on session_start.
    }
  }

  const handle = createDynamicProvider(config, initialModels);
  pi.registerProvider(handle.provider as any);

  let backgroundRefreshController: AbortController | null = null;

  pi.on("session_start", () => {
    const diskCache = readModelCache<TModel>(config.cacheFileName, config.cacheVersion);
    if (diskCache && (!cache || diskCache.fetchedAt >= cache.fetchedAt)) {
      cache = diskCache;
    }
    if (!isModelCacheStale(cache, ttlMs)) {
      return;
    }
    backgroundRefreshController?.abort();
    backgroundRefreshController = new AbortController();
    const signal = backgroundRefreshController.signal;

    void fetchWithTimeout(config.fetchCatalog, refreshTimeoutMs, signal)
      .then((fetched) => {
        if (signal.aborted || fetched.length === 0) return;
        handle.setModels(fetched);
        cache = tryWriteModelCache(config.cacheFileName, config.cacheVersion, fetched) ?? {
          version: config.cacheVersion,
          fetchedAt: Date.now(),
          models: fetched,
        };
        pi.registerProvider(handle.provider as any);
      })
      .catch(() => {
        // Silent background refresh failure.
      });
  });

  pi.on("session_shutdown", () => {
    backgroundRefreshController?.abort();
    backgroundRefreshController = null;
  });
}
