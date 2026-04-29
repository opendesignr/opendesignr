import { claudeProvider } from "./claude.js";
import { codexProvider } from "./codex.js";
import { nvidiaProvider } from "./nvidia.js";
import { opencodeProvider } from "./opencode.js";
import type { Provider, ProviderId } from "./types.js";
import { readSettings } from "../../settings.js";
import { readEnv } from "../../env-alias.js";

const REGISTRY: Record<ProviderId, Provider> = {
  claude: claudeProvider,
  codex: codexProvider,
  nvidia: nvidiaProvider,
  opencode: opencodeProvider,
};

export function selectProvider(id: ProviderId): Provider {
  return REGISTRY[id];
}

export function isProviderId(value: unknown): value is ProviderId {
  return (
    value === "claude" ||
    value === "codex" ||
    value === "nvidia" ||
    value === "opencode"
  );
}

export function resolveProviderId(flag?: string): ProviderId {
  const raw = flag ?? readEnv("OPENDESIGNR_PROVIDER", "BOARDWRIGHT_PROVIDER") ?? readSettings().defaultProvider;
  if (!isProviderId(raw)) {
    throw new Error(
      `unknown provider "${raw}" — expected "claude", "codex", "nvidia", or "opencode"`,
    );
  }
  return raw;
}

export type { Provider, ProviderId } from "./types.js";
export type {
  AskUserBatchFn,
  AskUserBatchInvocation,
  AskUserBatchQuestion,
  AskUserBatchResult,
  AskUserFn,
  AskUserInvocation,
  AskUserOption,
  AskUserResult,
  AttachedFile,
  NormalizedEvent,
  PreflightResult,
  ProviderRun,
  ProviderTurnInput,
  TurnUsage,
} from "./types.js";
