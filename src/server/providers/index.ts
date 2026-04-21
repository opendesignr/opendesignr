import { claudeProvider } from "./claude.js";
import { codexProvider } from "./codex.js";
import { nvidiaProvider } from "./nvidia.js";
import type { Provider, ProviderId } from "./types.js";

const REGISTRY: Record<ProviderId, Provider> = {
  claude: claudeProvider,
  codex: codexProvider,
  nvidia: nvidiaProvider,
};

export function selectProvider(id: ProviderId): Provider {
  return REGISTRY[id];
}

export function isProviderId(value: unknown): value is ProviderId {
  return value === "claude" || value === "codex" || value === "nvidia";
}

export type { Provider, ProviderId } from "./types.js";
export type {
  NormalizedEvent,
  PreflightResult,
  ProviderRun,
  ProviderTurnInput,
} from "./types.js";
