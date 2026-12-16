import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerDynamicProviderExtension } from "../dynamic-provider/dynamic-provider.js";
import { crowLLMProviderConfig } from "./provider.js";

export default async function (pi: ExtensionAPI) {
  await registerDynamicProviderExtension(pi, crowLLMProviderConfig);
}
