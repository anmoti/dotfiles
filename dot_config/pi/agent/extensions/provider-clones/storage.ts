import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface CloneEntry {
  id: string;
  from: string;
  name?: string;
}

export interface ClonesConfig {
  clones: CloneEntry[];
}

export interface ModelsJsonProvider {
  name?: string;
  baseUrl?: string;
  apiKey?: string;
  api?: string;
  headers?: Record<string, string>;
  compat?: Record<string, unknown>;
  authHeader?: boolean;
  models?: Array<Record<string, unknown>>;
  modelOverrides?: Record<string, unknown>;
}

export const VALID_SUFFIX = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export function getAgentDir(): string {
  return process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), ".pi", "agent");
}

export function getClonesConfigPath(): string {
  return path.join(getAgentDir(), "provider-clones.json");
}

export function getModelsJsonPath(): string {
  return path.join(getAgentDir(), "models.json");
}

export function readClonesConfig(): ClonesConfig {
  const filePath = getClonesConfigPath();
  if (!fs.existsSync(filePath)) {
    return { clones: [] };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<ClonesConfig>;
    const clones = Array.isArray(raw.clones)
      ? raw.clones.filter(
          (entry): entry is CloneEntry =>
            typeof entry === "object" &&
            entry !== null &&
            typeof entry.id === "string" &&
            typeof entry.from === "string" &&
            entry.id.length > 0 &&
            entry.from.length > 0 &&
            entry.id !== entry.from,
        )
      : [];
    return { clones };
  } catch {
    return { clones: [] };
  }
}

export function writeClonesConfig(config: ClonesConfig): void {
  const filePath = getClonesConfigPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

export function readModelsJsonProviders(): Record<string, ModelsJsonProvider> {
  const filePath = getModelsJsonPath();
  if (!fs.existsSync(filePath)) {
    return {};
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
      providers?: Record<string, ModelsJsonProvider>;
    };
    return raw.providers && typeof raw.providers === "object" ? raw.providers : {};
  } catch {
    return {};
  }
}

export function resolveCanonicalBase(providerId: string, clones: CloneEntry[]): string {
  const byId = new Map(clones.map((c) => [c.id, c.from]));
  let current = providerId;
  const visited = new Set<string>();
  while (byId.has(current) && !visited.has(current)) {
    visited.add(current);
    current = byId.get(current)!;
  }
  return current;
}

export function getGroupProviderIds(baseId: string, clones: CloneEntry[]): string[] {
  const members = [baseId];
  for (const clone of clones) {
    if (resolveCanonicalBase(clone.id, clones) === baseId && !members.includes(clone.id)) {
      members.push(clone.id);
    }
  }
  return members;
}
