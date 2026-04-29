import readline from "node:readline";
import {
  clearAnthropicKey,
  clearNvidiaKey,
  clearOpenaiKey,
  clearOpencodeKey,
  maskApiKey,
  readCredentials,
  writeCredentials,
} from "../auth/credentials.js";
import {
  isCodexCliInstalled,
  readCodexAuth,
  spawnCodexLogin,
  spawnCodexLogout,
} from "../auth/codex-auth.js";
import { updateSettings } from "../settings.js";
import { readEnv, readEnvFlag } from "../env-alias.js";

export interface AuthOptions {
  show?: boolean;
  remove?: boolean;
  key?: string;
  provider?: string;
}

export async function runAuth(opts: AuthOptions): Promise<void> {
  const provider = (opts.provider ?? "claude").toLowerCase();
  if (
    provider !== "claude" &&
    provider !== "codex" &&
    provider !== "nvidia" &&
    provider !== "opencode"
  ) {
    console.error(
      `Error: --provider must be "claude", "codex", "nvidia", or "opencode" (got "${opts.provider}")`,
    );
    process.exit(1);
  }

  if (provider === "codex") {
    await runCodexAuth(opts);
    return;
  }

  if (provider === "nvidia") {
    await runNvidiaAuth(opts);
    return;
  }

  if (provider === "opencode") {
    await runOpencodeAuth(opts);
    return;
  }

  await runClaudeAuth(opts);
}

async function runClaudeAuth(opts: AuthOptions): Promise<void> {
  if (opts.remove) {
    clearAnthropicKey();
    console.log("[32m✓[0m Stored Anthropic API key removed.");
    return;
  }
  if (opts.show) {
    const creds = readCredentials();
    if (creds.anthropic_api_key) {
      console.log(`API key (stored): ${maskApiKey(creds.anthropic_api_key)}`);
    } else if (process.env.ANTHROPIC_API_KEY) {
      const envMask = maskApiKey(process.env.ANTHROPIC_API_KEY);
      console.log(`API key (ANTHROPIC_API_KEY env): ${envMask}`);
    } else {
      console.log(
        "No API key configured. Run `boardwright auth` to set one, or export ANTHROPIC_API_KEY.",
      );
    }
    return;
  }

  let key = opts.key;
  if (!key) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    key = await new Promise<string>((res) => {
      rl.question(
        "Paste your Anthropic API key (sk-ant-…): ",
        (answer: string) => {
          rl.close();
          res(answer.trim());
        },
      );
    });
  }

  if (!key) {
    console.error("No key provided.");
    process.exit(1);
  }
  if (!key.startsWith("sk-ant-")) {
    console.error("Error: Anthropic API key must start with sk-ant-");
    process.exit(1);
  }

  writeCredentials({ anthropic_api_key: key });
  console.log(
    "[32m✓[0m API key stored at ~/.boardwright/credentials.json (mode 0600).",
  );
  console.log("  `boardwright serve` will now expose a chat drawer in the browser.");
}

async function runNvidiaAuth(opts: AuthOptions): Promise<void> {
  if (opts.remove) {
    clearNvidiaKey();
    console.log("[32m✓[0m Stored NVIDIA API key removed.");
    return;
  }
  if (opts.show) {
    const creds = readCredentials();
    if (creds.nvidia_api_key) {
      console.log(`NVIDIA key (stored): ${maskApiKey(creds.nvidia_api_key)}`);
    } else if (process.env.NVIDIA_API_KEY || process.env.NVIDIA_NIM_API_KEY) {
      const envKey = (process.env.NVIDIA_API_KEY ??
        process.env.NVIDIA_NIM_API_KEY)!;
      console.log(`NVIDIA key (env): ${maskApiKey(envKey)}`);
    } else {
      console.log(
        "No NVIDIA key configured. Run `boardwright auth --provider nvidia` to set one, or export NVIDIA_API_KEY.",
      );
    }
    return;
  }

  let key = opts.key;
  if (!key) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    key = await new Promise<string>((res) => {
      rl.question(
        "Paste your NVIDIA API key (nvapi-…): ",
        (answer: string) => {
          rl.close();
          res(answer.trim());
        },
      );
    });
  }

  if (!key) {
    console.error("No key provided.");
    process.exit(1);
  }
  if (!key.startsWith("nvapi-")) {
    console.error("Error: NVIDIA API key must start with nvapi-");
    process.exit(1);
  }

  writeCredentials({ nvidia_api_key: key });
  console.log(
    "[32m✓[0m NVIDIA API key stored at ~/.boardwright/credentials.json (mode 0600).",
  );
  console.log(
    "  `boardwright serve --provider nvidia` will route the chat drawer through NVIDIA NIM (default model: z-ai/glm-5.1).",
  );
}

async function runOpencodeAuth(opts: AuthOptions): Promise<void> {
  if (opts.remove) {
    clearOpencodeKey();
    console.log("\u001b[32m\u2713\u001b[0m Stored OpenCode Go API key removed.");
    return;
  }
  if (opts.show) {
    const creds = readCredentials();
    if (creds.opencode_api_key) {
      console.log(`OpenCode Go key (stored): ${maskApiKey(creds.opencode_api_key)}`);
    } else {
      const envKey = readEnv("OPENDESIGNR_OPENCODE_API_KEY", "BOARDWRIGHT_OPENCODE_API_KEY");
      if (envKey) {
        console.log(`OpenCode Go key (env): ${maskApiKey(envKey)}`);
      } else {
        console.log(
          "No OpenCode Go key configured. Run `opendesignr auth --provider opencode` to set one, or export OPENDESIGNR_OPENCODE_API_KEY.",
        );
      }
    }
    return;
  }

  let key = opts.key;
  if (!key) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    key = await new Promise<string>((res) => {
      rl.question(
        "Paste your OpenCode Go API key: ",
        (answer: string) => {
          rl.close();
          res(answer.trim());
        },
      );
    });
  }

  if (!key) {
    console.error("No key provided.");
    process.exit(1);
  }

  writeCredentials({ opencode_api_key: key });
  console.log(
    "\u001b[32m\u2713\u001b[0m OpenCode Go API key stored at ~/.boardwright/credentials.json (mode 0600).",
  );
  console.log(
    "  `boardwright serve --provider opencode` will route the chat drawer through OpenCode Go (default model: kimi-k2.6).",
  );
}

async function runCodexAuth(opts: AuthOptions): Promise<void> {
  if (opts.show) {
    const snap = readCodexAuth();
    const creds = readCredentials();
    if (creds.openai_api_key) {
      console.log(`Codex API key (stored): ${maskApiKey(creds.openai_api_key)}`);
      return;
    }
    if (process.env.OPENAI_API_KEY && readEnvFlag("OPENDESIGNR_CODEX_USE_API_KEY", "BOARDWRIGHT_CODEX_USE_API_KEY")) {
      console.log(`Codex API key (env): ${maskApiKey(process.env.OPENAI_API_KEY)}`);
      return;
    }
    if (!snap.authenticated) {
      console.log(
        "Codex not authenticated. Run `boardwright auth --provider codex` to sign in with ChatGPT.",
      );
      return;
    }
    const mode = snap.mode ?? "unknown";
    const detail = snap.detail ? ` (${snap.detail})` : "";
    console.log(`Codex authenticated via ${mode}${detail}.`);
    return;
  }

  if (opts.remove) {
    clearOpenaiKey();
    updateSettings({ providers: { codex: { useApiKey: false } } });
    if (!isCodexCliInstalled()) {
      console.log("[32m✓[0m Stored Codex API key removed.");
      return;
    }
    const code = await spawnCodexLogout();
    if (code !== 0) {
      console.error("`codex logout` exited with code " + code);
      process.exit(code);
    }
    console.log("[32m✓[0m Codex credentials cleared.");
    return;
  }

  if (opts.key) {
    writeCredentials({ openai_api_key: opts.key });
    updateSettings({ providers: { codex: { useApiKey: true } } });
    console.log(
      "[32m✓[0m Codex API key stored at ~/.boardwright/credentials.json (mode 0600).",
    );
    console.log("  `boardwright serve --provider codex` will use API-key mode.");
    return;
  }

  if (!isCodexCliInstalled()) {
    console.error(
      "[31m✗[0m `codex` CLI not found on $PATH.\n" +
        "  Install it first: npm install -g @openai/codex\n" +
        "  Then re-run: boardwright auth --provider codex",
    );
    process.exit(1);
  }

  console.log("Opening browser to sign in with your ChatGPT subscription…");
  const code = await spawnCodexLogin();
  if (code !== 0) {
    console.error(`[31m✗[0m \`codex login\` exited with code ${code}.`);
    process.exit(code);
  }
  const snap = readCodexAuth();
  if (snap.authenticated) {
    const mode = snap.mode ?? "unknown";
    const detail = snap.detail ? ` (${snap.detail})` : "";
    console.log(
      `[32m✓[0m Codex authenticated via ${mode}${detail}.`,
    );
    console.log(
      "  `boardwright serve --provider codex` will now use this subscription.",
    );
  } else {
    console.warn(
      "Login flow finished but ~/.codex/auth.json was not created. Re-run if needed.",
    );
  }
}
