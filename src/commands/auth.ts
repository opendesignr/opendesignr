import readline from "node:readline";
import {
  clearCredentials,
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

export interface AuthOptions {
  show?: boolean;
  remove?: boolean;
  key?: string;
  provider?: string;
}

export async function runAuth(opts: AuthOptions): Promise<void> {
  const provider = (opts.provider ?? "claude").toLowerCase();
  if (provider !== "claude" && provider !== "codex") {
    console.error(`Error: --provider must be "claude" or "codex" (got "${opts.provider}")`);
    process.exit(1);
  }

  if (provider === "codex") {
    await runCodexAuth(opts);
    return;
  }

  await runClaudeAuth(opts);
}

async function runClaudeAuth(opts: AuthOptions): Promise<void> {
  if (opts.remove) {
    clearCredentials();
    console.log("\u001b[32m\u2713\u001b[0m Stored API key removed.");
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
    console.error("Error: API key must start with sk-ant-");
    process.exit(1);
  }

  writeCredentials({ anthropic_api_key: key });
  console.log(
    "\u001b[32m\u2713\u001b[0m API key stored at ~/.boardwright/credentials.json (mode 0600).",
  );
  console.log("  `boardwright serve` will now expose a chat drawer in the browser.");
}

async function runCodexAuth(opts: AuthOptions): Promise<void> {
  if (opts.show) {
    const snap = readCodexAuth();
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

  if (!isCodexCliInstalled()) {
    console.error(
      "\u001b[31m\u2717\u001b[0m `codex` CLI not found on $PATH.\n" +
        "  Install it first: npm install -g @openai/codex\n" +
        "  Then re-run: boardwright auth --provider codex",
    );
    process.exit(1);
  }

  if (opts.remove) {
    const code = await spawnCodexLogout();
    if (code !== 0) {
      console.error("`codex logout` exited with code " + code);
      process.exit(code);
    }
    console.log("\u001b[32m\u2713\u001b[0m Codex credentials cleared.");
    return;
  }

  if (opts.key) {
    console.error(
      "Codex doesn't accept a raw key here. Set OPENAI_API_KEY in your env and BOARDWRIGHT_CODEX_USE_API_KEY=1, or omit --key to start the OAuth flow.",
    );
    process.exit(1);
  }

  console.log("Opening browser to sign in with your ChatGPT subscription…");
  const code = await spawnCodexLogin();
  if (code !== 0) {
    console.error(`\u001b[31m\u2717\u001b[0m \`codex login\` exited with code ${code}.`);
    process.exit(code);
  }
  const snap = readCodexAuth();
  if (snap.authenticated) {
    const mode = snap.mode ?? "unknown";
    const detail = snap.detail ? ` (${snap.detail})` : "";
    console.log(
      `\u001b[32m\u2713\u001b[0m Codex authenticated via ${mode}${detail}.`,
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
