import { builtinProviders } from "@earendil-works/pi-ai/providers/all";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { SelectItem } from "@earendil-works/pi-tui";
import type { CloneEntry, ModelsJsonProvider } from "./storage.js";

export function getBuiltinProviderMap(): Map<string, any> {
  const map = new Map<string, any>();
  const list: any[] = (builtinProviders as () => any[])();
  for (const provider of list) {
    map.set(provider.id, provider);
  }
  return map;
}

function createApiKeyOnlyAuth(displayName: string) {
  return {
    name: `${displayName} API Key`,
    async login(interaction: any) {
      const key = await interaction.prompt({
        type: "secret",
        message: `${displayName} API key (or !command)`,
      });
      return { type: "api_key", key };
    },
    async resolve({ credential, signal }: any) {
      signal?.throwIfAborted?.();
      if (credential?.key) {
        return {
          auth: { apiKey: credential.key },
          env: credential.env,
          source: "stored credential",
        };
      }
      return undefined;
    },
  };
}

export function cloneNativeProvider(base: any, entry: CloneEntry): any {
  const newId = entry.id;
  const displayName = entry.name || `${base.name || base.id} (${newId})`;

  const remapModel = (model: any) => ({ ...model, provider: newId });
  const unmapModel = (model: any) => ({ ...model, provider: base.id });

  const clonedAuth: Record<string, any> = {};
  if (base.auth?.apiKey) {
    clonedAuth.apiKey = {
      ...base.auth.apiKey,
      name: `${displayName} API Key`,
      check: (args: any) => {
        if (!args?.credential?.key) {
          return false;
        }
        if (typeof base.auth.apiKey.check === "function") {
          const isolatedCtx = args?.ctx ? { ...args.ctx, env: () => undefined } : args?.ctx;
          return Boolean(base.auth.apiKey.check({ ...args, ctx: isolatedCtx }));
        }
        return true;
      },
      resolve: async (args: any) => {
        args?.signal?.throwIfAborted?.();
        // Require a credential stored specifically for this clone so it never
        // falls back to the base provider's env vars or models.json apiKey.
        if (!args?.credential?.key) {
          return undefined;
        }
        const isolatedCtx = args?.ctx ? { ...args.ctx, env: async () => undefined } : args?.ctx;
        const resolved = await base.auth.apiKey.resolve({ ...args, ctx: isolatedCtx });
        if (resolved) {
          return resolved;
        }
        return {
          auth: { apiKey: args.credential.key },
          env: args.credential.env,
          source: "stored credential",
        };
      },
    };
  } else {
    clonedAuth.apiKey = createApiKeyOnlyAuth(displayName);
  }
  if (base.auth?.oauth) {
    clonedAuth.oauth = base.auth.oauth;
  }

  const cloned: Record<string, any> = {
    ...base,
    id: newId,
    name: displayName,
    auth: clonedAuth,
    getModels: () => base.getModels().map(remapModel),
    stream: (model: any, context: any, options: any) => base.stream(model, context, options),
    streamSimple: (model: any, context: any, options: any) =>
      base.streamSimple(model, context, options),
  };

  if (typeof base.getAllModels === "function") {
    cloned.getAllModels = () => base.getAllModels().map(remapModel);
  }
  if (typeof base.filterModels === "function") {
    cloned.filterModels = (models: any[], ctx: any) =>
      base.filterModels(models.map(unmapModel), ctx).map(remapModel);
  }
  if (typeof base.filterAllModels === "function") {
    cloned.filterAllModels = (models: any[], ctx: any) =>
      base.filterAllModels(models.map(unmapModel), ctx).map(remapModel);
  }
  if (typeof base.generateImages === "function") {
    cloned.generateImages = (model: any, context: any, options: any) =>
      base.generateImages(model, context, options);
  }
  if (typeof base.classify === "function") {
    cloned.classify = (model: any, context: any, options: any) =>
      base.classify(model, context, options);
  }
  if (typeof base.refreshModels === "function") {
    cloned.refreshModels = async (context: any) => {
      const wrappedContext = context?.publish
        ? {
            ...context,
            publish: (payload: any) => {
              if (!payload?.update) {
                return context.publish(payload);
              }
              return context.publish({
                ...payload,
                update: (prev: any) => {
                  const next = payload.update(prev);
                  if (Array.isArray(next)) {
                    return next.map(remapModel);
                  }
                  return next;
                },
              });
            },
          }
        : context;
      return base.refreshModels(wrappedContext);
    };
  }

  return cloned;
}

function normalizeModelsJsonModel(model: Record<string, unknown>): Record<string, unknown> {
  const id = typeof model.id === "string" ? model.id : "";
  return {
    name: id,
    reasoning: false,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128000,
    maxTokens: 16384,
    ...model,
  };
}

function registerFromModelsJson(
  pi: ExtensionAPI,
  sourceCfg: ModelsJsonProvider,
  entry: CloneEntry,
): boolean {
  if (!sourceCfg.baseUrl && !sourceCfg.models?.length) {
    return false;
  }
  // Omit apiKey so the clone uses its own credential stored via /login <cloneId>.
  const { apiKey: _ignoredApiKey, modelOverrides: _ignoredOverrides, models, ...rest } = sourceCfg;
  const displayName = entry.name || `${sourceCfg.name || entry.from} (${entry.id})`;
  pi.registerProvider(entry.id, {
    ...rest,
    ...(models ? { models: models.map(normalizeModelsJsonModel) } : {}),
    name: displayName,
  } as any);
  return true;
}

export function registerClone(
  pi: ExtensionAPI,
  entry: CloneEntry,
  builtins: Map<string, any>,
  modelsJsonProviders: Record<string, ModelsJsonProvider>,
  ctx?: ExtensionContext,
): boolean {
  // Prefer live effective provider from modelRegistry when available (covers built-in + models.json + other extensions).
  const registryProvider = ctx?.modelRegistry?.getProvider?.(entry.from);
  if (registryProvider) {
    pi.registerProvider(cloneNativeProvider(registryProvider, entry));
    return true;
  }

  const builtin = builtins.get(entry.from);
  if (builtin) {
    pi.registerProvider(cloneNativeProvider(builtin, entry));
    return true;
  }

  const customCfg = modelsJsonProviders[entry.from];
  if (customCfg) {
    return registerFromModelsJson(pi, customCfg, entry);
  }

  return false;
}

export function collectAvailableBaseProviders(
  ctx: ExtensionCommandContext,
  builtins: Map<string, any>,
  modelsJsonProviders: Record<string, ModelsJsonProvider>,
  clones: CloneEntry[],
): SelectItem[] {
  const cloneIds = new Set(clones.map((c) => c.id));
  const seen = new Map<string, SelectItem>();

  // 1. Providers currently present in modelRegistry (includes custom providers from extensions & models.json)
  for (const model of ctx.modelRegistry.getAll()) {
    if (cloneIds.has(model.provider) || seen.has(model.provider)) continue;
    const provider = ctx.modelRegistry.getProvider?.(model.provider);
    const displayName = provider?.name || model.provider;
    const description = builtins.has(model.provider) ? displayName : `${displayName} [custom]`;
    seen.set(model.provider, {
      value: model.provider,
      label: model.provider,
      description,
    });
  }

  // 2. Custom providers declared in models.json (even if not yet authenticated)
  for (const [id, cfg] of Object.entries(modelsJsonProviders)) {
    if (cloneIds.has(id) || seen.has(id)) continue;
    const displayName = cfg.name || id;
    const description = builtins.has(id) ? displayName : `${displayName} [models.json]`;
    seen.set(id, {
      value: id,
      label: id,
      description,
    });
  }

  // 3. All built-in providers
  for (const [id, provider] of builtins.entries()) {
    if (cloneIds.has(id) || seen.has(id)) continue;
    seen.set(id, {
      value: id,
      label: id,
      description: provider.name || id,
    });
  }

  return [...seen.values()].sort((a, b) => a.value.localeCompare(b.value));
}

export async function isProviderAuthenticated(
  ctx: ExtensionCommandContext,
  providerId: string,
): Promise<boolean> {
  try {
    const resolved = await ctx.modelRegistry.getProviderAuth?.(providerId);
    return Boolean(resolved);
  } catch {
    return false;
  }
}
