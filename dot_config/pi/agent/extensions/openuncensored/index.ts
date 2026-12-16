import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerDynamicProviderExtension } from "../dynamic-provider/dynamic-provider.js";
import { openUncensoredProviderConfig } from "./provider.js";

export default async function (pi: ExtensionAPI) {
  await registerDynamicProviderExtension(pi, openUncensoredProviderConfig);
}
