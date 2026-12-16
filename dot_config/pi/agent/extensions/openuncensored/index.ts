import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  type OpenUncensoredModel,
  fetchOpenUncensoredCatalog,
  isCacheStale,
  readCache,
  writeCache,
} from "./catalog.js";
import { createOpenUncensoredProvider } from "./provider.js";

const STARTUP_FETCH_TIMEOUT_MS = 5000;
const REFRESH_TIMEOUT_MS = 15000;

async function fetchWithTimeout(
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<OpenUncensoredModel[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await fetchOpenUncensoredCatalog(controller.signal);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onAbort);
  }
}

export default async function (pi: ExtensionAPI) {
  let cache = readCache();
  let initialModels: OpenUncensoredModel[] = cache?.models ?? [];

  if (initialModels.length === 0) {
    try {
      const fetched = await fetchWithTimeout(STARTUP_FETCH_TIMEOUT_MS);
      if (fetched.length > 0) {
        initialModels = fetched;
        cache = writeCache(fetched);
      }
    } catch {
      // Allow Pi to start even if offline; background refresh will retry on session_start.
    }
  }

  const handle = createOpenUncensoredProvider(initialModels);
  pi.registerProvider(handle.provider as any);

  let backgroundRefreshController: AbortController | null = null;

  pi.on("session_start", () => {
    if (!isCacheStale(cache)) {
      return;
    }
    backgroundRefreshController?.abort();
    backgroundRefreshController = new AbortController();
    const signal = backgroundRefreshController.signal;

    void fetchWithTimeout(REFRESH_TIMEOUT_MS, signal)
      .then((fetched) => {
        if (signal.aborted || fetched.length === 0) return;
        handle.setModels(fetched);
        cache = writeCache(fetched);
        pi.registerProvider(handle.provider as any);
      })
      .catch(() => {
        // Silent background refresh failure.
      });
  });

  pi.on("session_shutdown", () => {
    backgroundRefreshController?.abort();
    backgroundRefreshController = null;
  });
}
