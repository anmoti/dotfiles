import { readBundledModels } from "../dynamic-provider/catalog-cache.js";
import {
  type DynamicProviderConfig,
  type DynamicProviderHandle,
  createDynamicProvider,
} from "../dynamic-provider/dynamic-provider.js";
import {
  CACHE_TTL_MS,
  OPENUNCENSORED_BASE_URL,
  OPENUNCENSORED_PROVIDER_ID,
  type OpenUncensoredModel,
  fetchOpenUncensoredCatalog,
} from "./catalog.js";

export type OpenUncensoredProviderHandle = DynamicProviderHandle<OpenUncensoredModel>;

export const openUncensoredProviderConfig: DynamicProviderConfig<OpenUncensoredModel> = {
  id: OPENUNCENSORED_PROVIDER_ID,
  name: "OpenUncensored",
  baseUrl: OPENUNCENSORED_BASE_URL,
  apiKeyEnv: "OPENUNCENSORED_API_KEY",
  cacheTtlMs: CACHE_TTL_MS,
  defaultModels: readBundledModels<OpenUncensoredModel>(import.meta.url),
  fetchCatalog: fetchOpenUncensoredCatalog,
};

export function createOpenUncensoredProvider(
  initialModels: OpenUncensoredModel[],
): OpenUncensoredProviderHandle {
  return createDynamicProvider(openUncensoredProviderConfig, initialModels);
}
