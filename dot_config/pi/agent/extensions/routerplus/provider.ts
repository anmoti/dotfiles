import { readBundledModels } from "../dynamic-provider/catalog-cache.js";
import {
  type DynamicProviderConfig,
  type DynamicProviderHandle,
  createDynamicProvider,
} from "../dynamic-provider/dynamic-provider.js";
import {
  CACHE_TTL_MS,
  ROUTERPLUS_OPENAI_BASE_URL,
  ROUTERPLUS_PROVIDER_ID,
  type RouterPlusModel,
  fetchRouterPlusCatalog,
} from "./catalog.js";

export type RouterPlusProviderHandle = DynamicProviderHandle<RouterPlusModel>;

export const routerPlusProviderConfig: DynamicProviderConfig<RouterPlusModel> = {
  id: ROUTERPLUS_PROVIDER_ID,
  name: "RouterPlus",
  baseUrl: ROUTERPLUS_OPENAI_BASE_URL,
  apiKeyEnv: ["ROUTERPLUS_API_KEY", "TM_API_KEY"],
  cacheTtlMs: CACHE_TTL_MS,
  defaultModels: readBundledModels<RouterPlusModel>(import.meta.url),
  fetchCatalog: fetchRouterPlusCatalog,
};

export function createRouterPlusProvider(
  initialModels: RouterPlusModel[],
): RouterPlusProviderHandle {
  return createDynamicProvider(routerPlusProviderConfig, initialModels);
}
