import {
  type DynamicProviderConfig,
  type DynamicProviderHandle,
  createDynamicProvider,
} from "../dynamic-provider/dynamic-provider.js";
import {
  CACHE_FILE_NAME,
  CACHE_TTL_MS,
  CACHE_VERSION,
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
  cacheFileName: CACHE_FILE_NAME,
  cacheVersion: CACHE_VERSION,
  cacheTtlMs: CACHE_TTL_MS,
  fetchCatalog: fetchCrowLLMCatalog,
};

export function createCrowLLMProvider(initialModels: CrowLLMModel[]): CrowLLMProviderHandle {
  return createDynamicProvider(crowLLMProviderConfig, initialModels);
}
