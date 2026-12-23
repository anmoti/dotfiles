import {
  type DynamicProviderConfig,
  type DynamicProviderHandle,
  createDynamicProvider,
} from "../dynamic-provider/dynamic-provider.js";
import {
  CACHE_FILE_NAME,
  CACHE_TTL_MS,
  CACHE_VERSION,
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
  cacheFileName: CACHE_FILE_NAME,
  cacheVersion: CACHE_VERSION,
  cacheTtlMs: CACHE_TTL_MS,
  fetchCatalog: fetchOpenKodoCatalog,
};

export function createOpenKodoProvider(
  initialModels: OpenKodoModel[],
): OpenKodoProviderHandle {
  return createDynamicProvider(openKodoProviderConfig, initialModels);
}
