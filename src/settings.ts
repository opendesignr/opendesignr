import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ProviderId } from "./server/providers/types.js";
import { readEnv, readEnvFlag } from "./env-alias.js";
import { WORKSPACE_DIR } from "./workspace.js";

export const SETTINGS_DIR = WORKSPACE_DIR;
export const SETTINGS_FILE = resolve(SETTINGS_DIR, "settings.json");

export interface BoardwrightSettings {
  version: 1;
  defaultProvider: ProviderId;
  providers: {
    claude: {
      model: string;
    };
    codex: {
      model: string;
      useApiKey: boolean;
    };
    nvidia: {
      model: string;
      baseUrl: string;
    };
    opencode: {
      model: string;
      baseUrl: string;
    };
  };
  home: {
    theme: "system" | "light" | "dark";
    showArchived: boolean;
    previewAutoload: boolean;
    skipSkillsByDefault: boolean;
  };
}

export type SettingsPatch = Partial<{
  defaultProvider: ProviderId;
  providers: Partial<{
    claude: Partial<BoardwrightSettings["providers"]["claude"]>;
    codex: Partial<BoardwrightSettings["providers"]["codex"]>;
    nvidia: Partial<BoardwrightSettings["providers"]["nvidia"]>;
    opencode: Partial<BoardwrightSettings["providers"]["opencode"]>;
  }>;
  home: Partial<BoardwrightSettings["home"]>;
}>;

export const DEFAULT_SETTINGS: BoardwrightSettings = {
  version: 1,
  defaultProvider: "claude",
  providers: {
    claude: {
      model: "claude-sonnet-4-6",
    },
    codex: {
      model: "auto",
      useApiKey: false,
    },
    nvidia: {
      model: "z-ai/glm-5.1",
      baseUrl: "https://integrate.api.nvidia.com/v1",
    },
    opencode: {
      model: "kimi-k2.6",
      baseUrl: "https://opencode.ai/zen/go/v1",
    },
  },
  home: {
    theme: "system",
    showArchived: false,
    previewAutoload: true,
    skipSkillsByDefault: false,
  },
};

export const PROVIDER_MODEL_OPTIONS: Record<
  ProviderId,
  Array<{ value: string; label: string }>
> = {
  claude: [
    { value: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
    { value: "sonnet", label: "Sonnet alias" },
    { value: "opus", label: "Opus alias" },
    { value: "haiku", label: "Haiku alias" },
  ],
  codex: [
    { value: "auto", label: "Auto (Codex default)" },
    { value: "gpt-5.4", label: "GPT-5.4" },
    { value: "gpt-5.3-codex", label: "GPT-5.3 Codex" },
  ],
  nvidia: [
    { value: "z-ai/glm-5.1", label: "Z.ai GLM 5.1" },
  ],
  opencode: [
    { value: "kimi-k2.6", label: "Kimi K2.6" },
  ],
};

export function readSettings(): BoardwrightSettings {
  if (!existsSync(SETTINGS_FILE)) return cloneDefaults();
  try {
    const raw = JSON.parse(readFileSync(SETTINGS_FILE, "utf-8")) as unknown;
    return normalizeSettings(raw);
  } catch {
    return cloneDefaults();
  }
}

export function writeSettings(settings: BoardwrightSettings): void {
  mkdirSync(SETTINGS_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(SETTINGS_FILE, JSON.stringify(normalizeSettings(settings), null, 2) + "\n", {
    mode: 0o600,
  });
  chmodSync(SETTINGS_FILE, 0o600);
}

export function updateSettings(patch: SettingsPatch): BoardwrightSettings {
  const current = readSettings();
  const next = normalizeSettings({
    ...current,
    ...("defaultProvider" in patch ? { defaultProvider: patch.defaultProvider } : {}),
    providers: {
      claude: {
        ...current.providers.claude,
        ...(patch.providers?.claude ?? {}),
      },
      codex: {
        ...current.providers.codex,
        ...(patch.providers?.codex ?? {}),
      },
      nvidia: {
        ...current.providers.nvidia,
        ...(patch.providers?.nvidia ?? {}),
      },
      opencode: {
        ...current.providers.opencode,
        ...(patch.providers?.opencode ?? {}),
      },
    },
    home: {
      ...current.home,
      ...(patch.home ?? {}),
    },
  });
  writeSettings(next);
  return next;
}

export function resolveClaudeProviderConfig(): { model: string } {
  const settings = readSettings();
  return {
    model: readEnv("OPENDESIGNR_CLAUDE_MODEL", "BOARDWRIGHT_CLAUDE_MODEL") ?? settings.providers.claude.model,
  };
}

export function resolveCodexProviderConfig(): { model?: string } {
  const settings = readSettings();
  const model = readEnv("OPENDESIGNR_CODEX_MODEL", "BOARDWRIGHT_CODEX_MODEL") ?? settings.providers.codex.model;
  return {
    model: model && model !== "auto" ? model : undefined,
  };
}

export function resolveNvidiaProviderConfig(): { model: string; baseUrl: string } {
  const settings = readSettings();
  return {
    model: readEnv("OPENDESIGNR_NVIDIA_MODEL", "BOARDWRIGHT_NVIDIA_MODEL") ?? settings.providers.nvidia.model,
    baseUrl: readEnv("OPENDESIGNR_NVIDIA_BASE_URL", "BOARDWRIGHT_NVIDIA_BASE_URL") ?? settings.providers.nvidia.baseUrl,
  };
}

export function resolveOpencodeProviderConfig(): { model: string; baseUrl: string } {
  const settings = readSettings();
  return {
    model: readEnv("OPENDESIGNR_OPENCODE_MODEL", "BOARDWRIGHT_OPENCODE_MODEL") ?? settings.providers.opencode.model,
    baseUrl: readEnv("OPENDESIGNR_OPENCODE_BASE_URL", "BOARDWRIGHT_OPENCODE_BASE_URL") ?? settings.providers.opencode.baseUrl,
  };
}

export function codexShouldUseApiKey(): boolean {
  return readEnvFlag("OPENDESIGNR_CODEX_USE_API_KEY", "BOARDWRIGHT_CODEX_USE_API_KEY") || readSettings().providers.codex.useApiKey;
}

function cloneDefaults(): BoardwrightSettings {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as BoardwrightSettings;
}

function normalizeSettings(input: unknown): BoardwrightSettings {
  const defaults = cloneDefaults();
  if (!input || typeof input !== "object") return defaults;
  const raw = input as Record<string, unknown>;
  const providers = raw.providers && typeof raw.providers === "object"
    ? raw.providers as Record<string, unknown>
    : {};
  const home = raw.home && typeof raw.home === "object"
    ? raw.home as Record<string, unknown>
    : {};
  const nvidia = providers.nvidia && typeof providers.nvidia === "object"
    ? providers.nvidia as Record<string, unknown>
    : {};
  const opencode = providers.opencode && typeof providers.opencode === "object"
    ? providers.opencode as Record<string, unknown>
    : {};
  const codex = providers.codex && typeof providers.codex === "object"
    ? providers.codex as Record<string, unknown>
    : {};
  const claude = providers.claude && typeof providers.claude === "object"
    ? providers.claude as Record<string, unknown>
    : {};

  // NVIDIA stays available for image generation but is hidden from the chat
  // provider picker — coerce stale settings to the default chat provider.
  const rawDefault = isProviderId(raw.defaultProvider) ? raw.defaultProvider : defaults.defaultProvider;
  return {
    version: 1,
    defaultProvider: rawDefault === "nvidia" ? defaults.defaultProvider : rawDefault,
    providers: {
      claude: {
        model: cleanString(claude.model, defaults.providers.claude.model),
      },
      codex: {
        model: cleanString(codex.model, defaults.providers.codex.model),
        useApiKey: typeof codex.useApiKey === "boolean" ? codex.useApiKey : defaults.providers.codex.useApiKey,
      },
      nvidia: {
        model: cleanString(nvidia.model, defaults.providers.nvidia.model),
        baseUrl: cleanString(nvidia.baseUrl, defaults.providers.nvidia.baseUrl),
      },
      opencode: {
        model: cleanString(opencode.model, defaults.providers.opencode.model),
        baseUrl: cleanString(opencode.baseUrl, defaults.providers.opencode.baseUrl),
      },
    },
    home: {
      theme: home.theme === "light" || home.theme === "dark" || home.theme === "system"
        ? home.theme
        : defaults.home.theme,
      showArchived: typeof home.showArchived === "boolean" ? home.showArchived : defaults.home.showArchived,
      previewAutoload: typeof home.previewAutoload === "boolean" ? home.previewAutoload : defaults.home.previewAutoload,
      skipSkillsByDefault: typeof home.skipSkillsByDefault === "boolean"
        ? home.skipSkillsByDefault
        : defaults.home.skipSkillsByDefault,
    },
  };
}

function cleanString(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function isProviderId(value: unknown): value is ProviderId {
  return value === "claude" || value === "codex" || value === "nvidia" || value === "opencode";
}
