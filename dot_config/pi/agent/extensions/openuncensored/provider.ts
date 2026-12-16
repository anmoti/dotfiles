import {
  anthropicMessagesApi,
  googleGenerativeAIApi,
  openAICompletionsApi,
  openAIResponsesApi,
} from "@earendil-works/pi-ai/compat";
import {
  OPENUNCENSORED_BASE_URL,
  OPENUNCENSORED_PROVIDER_ID,
  type OpenUncensoredModel,
  fetchOpenUncensoredCatalog,
  writeCache,
} from "./catalog.js";

const API_KEY_ENV = "OPENUNCENSORED_API_KEY";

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

export interface OpenUncensoredProviderHandle {
  provider: Record<string, any>;
  setModels: (next: OpenUncensoredModel[]) => void;
  getModels: () => OpenUncensoredModel[];
}

export function createOpenUncensoredProvider(
  initialModels: OpenUncensoredModel[],
): OpenUncensoredProviderHandle {
  let models: OpenUncensoredModel[] = [...initialModels];

  const resolveEnvKey = async (ctx?: { env?: (name: string) => unknown }) => {
    if (typeof ctx?.env === "function") {
      const fromCtx = await Promise.resolve(ctx.env(API_KEY_ENV));
      return typeof fromCtx === "string" && fromCtx.length > 0 ? fromCtx : undefined;
    }
    const fromProcess = process.env[API_KEY_ENV];
    return typeof fromProcess === "string" && fromProcess.length > 0 ? fromProcess : undefined;
  };

  const provider: Record<string, any> = {
    id: OPENUNCENSORED_PROVIDER_ID,
    name: "OpenUncensored",
    baseUrl: OPENUNCENSORED_BASE_URL,
    auth: {
      apiKey: {
        name: "OpenUncensored API Key",
        async login(interaction: any) {
          const key = await interaction.prompt({
            type: "secret",
            message: "OpenUncensored API key (or !command)",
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
              source: API_KEY_ENV,
            };
          }
          return undefined;
        },
      },
    },
    getModels: () => models,
    async refreshModels(context: any) {
      const fetched = await fetchOpenUncensoredCatalog(context?.signal);
      models = fetched;
      try {
        writeCache(fetched);
      } catch {
        // Ignore cache write errors in read-only environments.
      }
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
    setModels(next: OpenUncensoredModel[]) {
      models = [...next];
    },
    getModels() {
      return models;
    },
  };
}
