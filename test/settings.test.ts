import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const roots: string[] = [];

async function loadSettingsModule(legacyEnv = false) {
  const root = mkdtempSync(join(tmpdir(), "opendesignr-settings-"));
  roots.push(root);
  if (legacyEnv) {
    process.env.BOARDWRIGHT_WORKSPACE_DIR = root;
  } else {
    process.env.OPENDESIGNR_WORKSPACE_DIR = root;
  }
  vi.resetModules();
  return import("../src/settings.js");
}

afterEach(() => {
  delete process.env.OPENDESIGNR_WORKSPACE_DIR;
  delete process.env.BOARDWRIGHT_WORKSPACE_DIR;
  delete process.env.OPENDESIGNR_NVIDIA_MODEL;
  delete process.env.BOARDWRIGHT_NVIDIA_MODEL;
  delete process.env.OPENDESIGNR_NVIDIA_BASE_URL;
  delete process.env.BOARDWRIGHT_NVIDIA_BASE_URL;
  delete process.env.OPENDESIGNR_OPENCODE_MODEL;
  delete process.env.BOARDWRIGHT_OPENCODE_MODEL;
  delete process.env.OPENDESIGNR_OPENCODE_BASE_URL;
  delete process.env.BOARDWRIGHT_OPENCODE_BASE_URL;
  vi.resetModules();
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("settings helpers", () => {
  it("returns defaults when settings.json is missing or invalid", async () => {
    const mod = await loadSettingsModule();
    expect(mod.readSettings().defaultProvider).toBe("claude");

    writeFileSync(mod.SETTINGS_FILE, "{nope", "utf-8");
    expect(mod.readSettings().providers.nvidia.model).toBe("z-ai/glm-5.1");
  });

  it("merges partial updates without dropping nested provider defaults", async () => {
    const mod = await loadSettingsModule();
    const next = mod.updateSettings({
      defaultProvider: "codex",
      providers: { nvidia: { model: "custom-model" } },
      home: { showArchived: true },
    });

    // nvidia is image-only; chat provider picker accepts claude/codex/opencode.
    expect(next.defaultProvider).toBe("codex");
    expect(next.providers.nvidia.model).toBe("custom-model");
    expect(next.providers.nvidia.baseUrl).toBe("https://integrate.api.nvidia.com/v1");
    expect(next.home.showArchived).toBe(true);
    expect(next.home.previewAutoload).toBe(true);
  });

  it("coerces a stored 'nvidia' defaultProvider back to claude (chat picker hides nvidia)", async () => {
    const mod = await loadSettingsModule();
    // Simulate a settings.json from before nvidia was hidden.
    const { writeFileSync, mkdirSync } = await import("node:fs");
    mkdirSync(mod.SETTINGS_DIR, { recursive: true });
    writeFileSync(
      mod.SETTINGS_FILE,
      JSON.stringify({ version: 1, defaultProvider: "nvidia" }),
      "utf-8",
    );
    expect(mod.readSettings().defaultProvider).toBe("claude");
  });

  it("lets env override provider model and base URL resolution", async () => {
    const mod = await loadSettingsModule();
    mod.updateSettings({
      providers: {
        nvidia: { model: "stored-nvidia", baseUrl: "https://stored.example/v1" },
        opencode: { model: "stored-open", baseUrl: "https://stored-open.example/v1" },
      },
    });
    process.env.OPENDESIGNR_NVIDIA_MODEL = "env-nvidia";
    process.env.OPENDESIGNR_OPENCODE_BASE_URL = "https://env-open.example/v1";

    expect(mod.resolveNvidiaProviderConfig()).toEqual({
      model: "env-nvidia",
      baseUrl: "https://stored.example/v1",
    });
    expect(mod.resolveOpencodeProviderConfig()).toEqual({
      model: "stored-open",
      baseUrl: "https://env-open.example/v1",
    });
  });

  it("falls back to legacy BOARDWRIGHT_* env vars when OPENDESIGNR_* is unset", async () => {
    const mod = await loadSettingsModule();
    mod.updateSettings({
      providers: {
        nvidia: { model: "stored-nvidia", baseUrl: "https://stored.example/v1" },
      },
    });
    process.env.BOARDWRIGHT_NVIDIA_MODEL = "legacy-env-nvidia";
    expect(mod.resolveNvidiaProviderConfig().model).toBe("legacy-env-nvidia");
  });

  it("prefers OPENDESIGNR_* over BOARDWRIGHT_* when both are set", async () => {
    const mod = await loadSettingsModule();
    mod.updateSettings({
      providers: {
        nvidia: { model: "stored-nvidia", baseUrl: "https://stored.example/v1" },
      },
    });
    process.env.OPENDESIGNR_NVIDIA_MODEL = "new-env-nvidia";
    process.env.BOARDWRIGHT_NVIDIA_MODEL = "legacy-env-nvidia";
    expect(mod.resolveNvidiaProviderConfig().model).toBe("new-env-nvidia");
  });

  it("legacy BOARDWRIGHT_WORKSPACE_DIR still anchors settings dir", async () => {
    const mod = await loadSettingsModule(true);
    expect(mod.SETTINGS_DIR).toBe(process.env.BOARDWRIGHT_WORKSPACE_DIR);
  });
});
