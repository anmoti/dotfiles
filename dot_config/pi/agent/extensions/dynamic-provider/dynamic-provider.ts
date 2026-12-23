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
  extractStoredModels,
  isStoredCatalogFresh,
} from "./catalog-cache.js";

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

export interface DynamicProviderConfig<TModel extends BaseModelEntry> {
  id: string;
  name: string;
  baseUrl: string;
  apiKeyEnv: string;
  apiKeyLabel?: string;
  apiKeyPrompt?: string;
  cacheTtlMs?: number;
  refreshTimeoutMs?: number;
  defaultModels?: TModel[];
  fetchCatalog: (signal?: AbortSignal) => Promise<TModel[]>;
}

export interface DynamicProviderHandle<TModel extends BaseModelEntry> {
  provider: Record<string, any>;
  setModels: (next: TModel[]) => void;
  getModels: () => TModel[];
}

export function createDynamicProvider<TModel extends BaseModelEntry>(
  config: DynamicProviderConfig<TModel>,
  initialModels: TModel[] = config.defaultModels ?? [],
): DynamicProviderHandle<TModel> {
  let models: TModel[] = [...initialModels];
  const ttlMs = config.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  const refreshTimeoutMs = config.refreshTimeoutMs ?? DEFAULT_REFRESH_TIMEOUT_MS;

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
      const restored = extractStoredModels<TModel>(context?.stored);
      if (restored && typeof context?.publish === "function") {
        const applied = await context.publish({
          update: () => {
            models = restored;
          },
        });
        if (applied === false) {
          return;
        }
      }

      if (!context?.allowNetwork) {
        return;
      }

      if (!context?.force && isStoredCatalogFresh(context?.stored, ttlMs)) {
        return;
      }

      const fetched = await fetchWithTimeout(
        config.fetchCatalog,
        refreshTimeoutMs,
        context?.signal,
      );
      if (context?.signal?.aborted || fetched.length === 0) {
        return;
      }

      if (typeof context?.publish === "function") {
        await context.publish({
          persist: { models: fetched, checkedAt: Date.now() },
          update: () => {
            models = fetched;
          },
        });
      } else {
        models = fetched;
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

export async function registerDynamicProviderExtension<TModel extends BaseModelEntry>(
  pi: ExtensionAPI,
  config: DynamicProviderConfig<TModel>,
): Promise<void> {
  const handle = createDynamicProvider(config);
  pi.registerProvider(handle.provider as any);
}
