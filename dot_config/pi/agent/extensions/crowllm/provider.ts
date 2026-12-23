import { readBundledModels } from "../dynamic-provider/catalog-cache.js";
import {
  type DynamicProviderConfig,
  type DynamicProviderHandle,
  createDynamicProvider,
} from "../dynamic-provider/dynamic-provider.js";
import {
  CACHE_TTL_MS,
  CROWLLM_OPENAI_BASE_URL,
  CROWLLM_PROVIDER_ID,
  type CrowLLMModel,
  fetchCrowLLMCatalog,
} from "./catalog.js";

export type CrowLLMProviderHandle = DynamicProviderHandle<CrowLLMModel>;

export const crowLLMProviderConfig: DynamicProviderConfig<CrowLLMModel> = {
  id: CROWLLM_PROVIDER_ID,
  name: "CrowLLM",
  baseUrl: CROWLLM_OPENAI_BASE_URL,
  apiKeyEnv: "CROWLLM_API_KEY",
  cacheTtlMs: CACHE_TTL_MS,
  defaultModels: readBundledModels<CrowLLMModel>(import.meta.url),
  fetchCatalog: fetchCrowLLMCatalog,
};

export function createCrowLLMProvider(initialModels: CrowLLMModel[]): CrowLLMProviderHandle {
  return createDynamicProvider(crowLLMProviderConfig, initialModels);
}
