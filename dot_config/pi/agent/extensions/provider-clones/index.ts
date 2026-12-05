import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { type AutocompleteItem, fuzzyFilter, type SelectItem } from "@earendil-works/pi-tui";
import {
  collectAvailableBaseProviders,
  getBuiltinProviderMap,
  isProviderAuthenticated,
  registerClone,
} from "./clone.js";
import {
  type CloneEntry,
  getGroupProviderIds,
  readClonesConfig,
  readModelsJsonProviders,
  resolveCanonicalBase,
  VALID_SUFFIX,
  writeClonesConfig,
} from "./storage.js";
import { runLoginFlow, searchableSelect } from "./ui.js";

export default function (pi: ExtensionAPI) {
  const builtins = getBuiltinProviderMap();
  const initialModelsJson = readModelsJsonProviders();
  const initialConfig = readClonesConfig();

  // Register clones at startup so --list-models, --model, and session restore see them immediately.
  for (const entry of initialConfig.clones) {
    registerClone(pi, entry, builtins, initialModelsJson);
  }

  // Re-sync after all extensions and models.json overrides are loaded in modelRegistry.
  pi.on("session_start", async (_event, ctx) => {
    const config = readClonesConfig();
    const modelsJson = readModelsJsonProviders();
    for (const entry of config.clones) {
      registerClone(pi, entry, builtins, modelsJson, ctx);
    }
  });

  pi.registerCommand("provider-clone", {
    description: "Clone any built-in or custom provider to use multiple API keys (add|list|remove)",
    getArgumentCompletions: (prefix: string): AutocompleteItem[] | null => {
      const trimmedLeft = prefix.trimStart();
      const parts = trimmedLeft.split(/\s+/);
      const endsWithSpace = /\s$/.test(prefix);

      if (parts.length <= 1 && !endsWithSpace) {
        const subcommands: AutocompleteItem[] = [
          { value: "add", label: "add", description: "Clone a provider" },
          { value: "list", label: "list", description: "List cloned providers" },
          { value: "remove", label: "remove", description: "Remove a cloned provider" },
        ];
        const filtered = fuzzyFilter(subcommands, trimmedLeft, (item) => item.value);
        return filtered.length > 0 ? filtered : null;
      }

      const sub = parts[0]?.toLowerCase();
      const argPrefix = endsWithSpace ? "" : (parts[1] ?? "");

      if (
        (sub === "remove" || sub === "rm" || sub === "delete") &&
        (parts.length === 2 || (parts.length === 1 && endsWithSpace))
      ) {
        const clones = readClonesConfig().clones;
        const items: AutocompleteItem[] = clones.map((c) => ({
          value: `${sub} ${c.id}`,
          label: c.id,
          description: `<- ${c.from}`,
        }));
        const filtered = argPrefix
          ? fuzzyFilter(items, argPrefix, (item) => `${item.label} ${item.description ?? ""}`)
          : items;
        return filtered.length > 0 ? filtered : null;
      }

      if (sub === "add" && (parts.length === 2 || (parts.length === 1 && endsWithSpace))) {
        const modelsJson = readModelsJsonProviders();
        const ids = new Map<string, string>();
        for (const [id, cfg] of Object.entries(modelsJson)) {
          ids.set(id, cfg.name || id);
        }
        for (const [id, provider] of builtins.entries()) {
          if (!ids.has(id)) ids.set(id, provider.name || id);
        }
        const items: AutocompleteItem[] = [...ids.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([id, name]) => ({
            value: `add ${id}`,
            label: id,
            description: name,
          }));
        const filtered = argPrefix
          ? fuzzyFilter(items, argPrefix, (item) => `${item.label} ${item.description ?? ""}`)
          : items;
        return filtered.length > 0 ? filtered : null;
      }

      return null;
    },
    handler: async (args, ctx) => {
      const tokens = args.trim().split(/\s+/).filter(Boolean);
      const subcommand = tokens[0]?.toLowerCase();

      const config = readClonesConfig();
      const modelsJson = readModelsJsonProviders();

      if (subcommand === "list" || subcommand === "ls") {
        if (config.clones.length === 0) {
          ctx.ui.notify("No cloned providers configured. Run /provider-clone add", "info");
          return;
        }
        const lines = await Promise.all(
          config.clones.map(async (c) => {
            const authed = await isProviderAuthenticated(ctx, c.id);
            const status = authed ? "authenticated" : "not logged in";
            return `${c.id} <- ${c.from} (${status})`;
          }),
        );
        ctx.ui.notify(lines.join("\n"), "info");
        return;
      }

      if (subcommand === "remove" || subcommand === "rm" || subcommand === "delete") {
        if (config.clones.length === 0) {
          ctx.ui.notify("No cloned providers to remove.", "info");
          return;
        }
        let targetId = tokens[1];
        if (!targetId) {
          const removeItems: SelectItem[] = config.clones.map((c) => ({
            value: c.id,
            label: c.id,
            description: `<- ${c.from}`,
          }));
          targetId = await searchableSelect(ctx, "Remove cloned provider", removeItems);
          if (!targetId) return;
        }
        const nextClones = config.clones.filter((c) => c.id !== targetId);
        if (nextClones.length === config.clones.length) {
          ctx.ui.notify(`Cloned provider "${targetId}" not found.`, "warning");
          return;
        }
        writeClonesConfig({ clones: nextClones });
        pi.unregisterProvider(targetId);
        ctx.ui.notify(
          `Removed "${targetId}". If a key was saved in auth.json, run /logout ${targetId}.`,
          "info",
        );
        return;
      }

      // Default / "add" flow
      const addArgs = subcommand === "add" ? tokens.slice(1) : tokens;
      let fromId = addArgs[0];
      let rawSuffix = addArgs[1];
      let displayName = addArgs.slice(2).join(" ") || undefined;

      if (!fromId) {
        const candidates = collectAvailableBaseProviders(ctx, builtins, modelsJson, config.clones);
        fromId = await searchableSelect(ctx, "Select provider to clone", candidates);
        if (!fromId) return;
      }

      const hasSource =
        Boolean(ctx.modelRegistry.getProvider?.(fromId)) ||
        builtins.has(fromId) ||
        Boolean(modelsJson[fromId]);
      if (!hasSource) {
        ctx.ui.notify(`Provider "${fromId}" not found.`, "error");
        return;
      }

      const prefix = `${fromId}_`;
      if (!rawSuffix) {
        let num = 2;
        while (
          config.clones.some((c) => c.id === `${prefix}${num}`) ||
          builtins.has(`${prefix}${num}`) ||
          Boolean(modelsJson[`${prefix}${num}`])
        ) {
          num += 1;
        }
        const suggested = String(num);
        const input = await ctx.ui.input(
          `Suffix for clone ID (${prefix}<suffix>)`,
          suggested,
        );
        if (!input?.trim()) return;
        rawSuffix = input.trim();
      }

      const suffix = rawSuffix.startsWith(prefix) ? rawSuffix.slice(prefix.length) : rawSuffix;
      if (!suffix || !VALID_SUFFIX.test(suffix)) {
        ctx.ui.notify(
          `Invalid suffix "${rawSuffix}". Use letters, numbers, '.', '-', or '_'.`,
          "error",
        );
        return;
      }

      const newId = `${prefix}${suffix}`;
      if (
        newId === fromId ||
        builtins.has(newId) ||
        Boolean(modelsJson[newId]) ||
        config.clones.some((c) => c.id === newId)
      ) {
        ctx.ui.notify(`Provider ID "${newId}" already exists.`, "error");
        return;
      }

      const baseProvider = ctx.modelRegistry.getProvider?.(fromId) ?? builtins.get(fromId);
      const effectiveDisplayName =
        displayName || `${baseProvider?.name || modelsJson[fromId]?.name || fromId} (${suffix})`;

      const entry: CloneEntry = { id: newId, from: fromId, name: effectiveDisplayName };

      const ok = registerClone(pi, entry, builtins, modelsJson, ctx);
      if (!ok) {
        ctx.ui.notify(`Failed to clone provider "${fromId}".`, "error");
        return;
      }

      writeClonesConfig({ clones: [...config.clones, entry] });

      const loginResult = await runLoginFlow(ctx, newId, effectiveDisplayName);
      if (loginResult.ok) {
        ctx.ui.notify(
          `Cloned "${fromId}" as "${newId}" and saved credentials. Use /key or /model to switch.`,
          "info",
        );
      } else if (loginResult.cancelled) {
        ctx.ui.notify(
          `Cloned "${fromId}" as "${newId}" (login skipped). Run /login ${newId} anytime.`,
          "info",
        );
      } else {
        ctx.ui.notify(
          `Cloned "${fromId}" as "${newId}". ${loginResult.message || `Run /login ${newId} to set its API key.`}`,
          "warning",
        );
      }
    },
  });

  pi.registerCommand("key", {
    description: "Switch API key (cloned provider) while keeping the current model",
    getArgumentCompletions: (prefix: string): AutocompleteItem[] | null => {
      const clones = readClonesConfig().clones;
      const seen = new Set<string>();
      const items: AutocompleteItem[] = [];
      for (const c of clones) {
        if (!seen.has(c.from)) {
          seen.add(c.from);
          items.push({ value: c.from, label: c.from, description: "base provider" });
        }
        if (!seen.has(c.id)) {
          seen.add(c.id);
          items.push({ value: c.id, label: c.id, description: `<- ${c.from}` });
        }
      }
      const query = prefix.trim();
      const filtered = query
        ? fuzzyFilter(items, query, (item) => `${item.label} ${item.description ?? ""}`)
        : items;
      return filtered.length > 0 ? filtered : null;
    },
    handler: async (args, ctx) => {
      const currentModel = ctx.model;
      if (!currentModel) {
        ctx.ui.notify("No active model selected.", "warning");
        return;
      }

      const config = readClonesConfig();
      const baseId = resolveCanonicalBase(currentModel.provider, config.clones);
      const groupIds = getGroupProviderIds(baseId, config.clones);

      if (groupIds.length <= 1) {
        ctx.ui.notify(
          `No cloned keys for "${baseId}". Run /provider-clone add ${baseId} to create one.`,
          "info",
        );
        return;
      }

      const requested = args.trim();
      let targetProviderId: string | undefined;

      if (requested) {
        targetProviderId =
          groupIds.find((id) => id === requested) ||
          groupIds.find((id) => id === `${baseId}_${requested}`) ||
          groupIds.find((id) => id === `${baseId}-${requested}`);
        if (!targetProviderId) {
          ctx.ui.notify(
            `Unknown key "${requested}" for "${baseId}". Available: ${groupIds.join(", ")}`,
            "warning",
          );
          return;
        }
      } else {
        const keyItems: SelectItem[] = await Promise.all(
          groupIds.map(async (id) => {
            const authed = await isProviderAuthenticated(ctx, id);
            const flags: string[] = [];
            if (id === currentModel.provider) flags.push("current");
            flags.push(authed ? "authenticated" : "not logged in");
            return {
              value: id,
              label: id,
              description: flags.join(", "),
            };
          }),
        );
        targetProviderId = await searchableSelect(
          ctx,
          `Switch key for ${baseId}/${currentModel.id}`,
          keyItems,
        );
        if (!targetProviderId) return;
      }

      if (targetProviderId === currentModel.provider) {
        ctx.ui.notify(`Already using "${targetProviderId}".`, "info");
        return;
      }

      const authed = await isProviderAuthenticated(ctx, targetProviderId);
      if (!authed) {
        ctx.ui.notify(
          `Provider "${targetProviderId}" has no credentials yet. Run /login ${targetProviderId} first.`,
          "warning",
        );
        return;
      }

      const targetModel = ctx.modelRegistry.find(targetProviderId, currentModel.id);
      if (!targetModel) {
        ctx.ui.notify(
          `Model "${currentModel.id}" is not available on "${targetProviderId}". Use /model to choose one.`,
          "warning",
        );
        return;
      }

      const switched = await pi.setModel(targetModel);
      if (switched) {
        ctx.ui.notify(`Switched to ${targetProviderId}/${currentModel.id}`, "info");
      } else {
        ctx.ui.notify(`Failed to switch to ${targetProviderId}/${currentModel.id}`, "error");
      }
    },
  });
}
