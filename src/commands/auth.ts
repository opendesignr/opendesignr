import readline from "node:readline";
import {
  clearCredentials,
  maskApiKey,
  readCredentials,
  writeCredentials,
} from "../auth/credentials.js";

export interface AuthOptions {
  show?: boolean;
  remove?: boolean;
  key?: string;
}

export async function runAuth(opts: AuthOptions): Promise<void> {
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
