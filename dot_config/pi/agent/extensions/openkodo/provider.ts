import { readBundledModels } from "../dynamic-provider/catalog-cache.js";
import {
  type DynamicProviderConfig,
  type DynamicProviderHandle,
  createDynamicProvider,
} from "../dynamic-provider/dynamic-provider.js";
import {
  CACHE_TTL_MS,
  OPENKODO_OPENAI_BASE_URL,
  OPENKODO_PROVIDER_ID,
  type OpenKodoModel,
  fetchOpenKodoCatalog,
} from "./catalog.js";

export type OpenKodoProviderHandle = DynamicProviderHandle<OpenKodoModel>;

export const openKodoProviderConfig: DynamicProviderConfig<OpenKodoModel> = {
  id: OPENKODO_PROVIDER_ID,
  name: "OpenKodo",
  baseUrl: OPENKODO_OPENAI_BASE_URL,
  apiKeyEnv: "OPENKODO_API_KEY",
  cacheTtlMs: CACHE_TTL_MS,
  defaultModels: readBundledModels<OpenKodoModel>(import.meta.url),
  fetchCatalog: fetchOpenKodoCatalog,
};

export function createOpenKodoProvider(
  initialModels: OpenKodoModel[],
): OpenKodoProviderHandle {
  return createDynamicProvider(openKodoProviderConfig, initialModels);
}
