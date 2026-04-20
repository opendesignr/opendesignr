import { claudeProvider } from "./claude.js";
import { codexProvider } from "./codex.js";
import type { Provider, ProviderId } from "./types.js";

const REGISTRY: Record<ProviderId, Provider> = {
  claude: claudeProvider,
  codex: codexProvider,
};

export function selectProvider(id: ProviderId): Provider {
  return REGISTRY[id];
}

export function isProviderId(value: unknown): value is ProviderId {
  return value === "claude" || value === "codex";
}

export type { Provider, ProviderId } from "./types.js";
export type {
  NormalizedEvent,
  PreflightResult,
  ProviderRun,
  ProviderTurnInput,
} from "./types.js";
