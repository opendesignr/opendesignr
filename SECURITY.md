# Security Policy

Thanks for helping keep Boardwright and its users safe.

## Supported versions

Only the **latest minor release** on npm receives security fixes. Older versions are best-effort.

| Version | Supported |
|---|---|
| Latest minor (`0.2.x` at time of writing) | ✅ |
| Older minors | ❌ |

## Reporting a vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Report privately via one of these channels, in order of preference:

1. **GitHub Private Vulnerability Reporting** — open the repository's Security tab and click "Report a vulnerability". This is preferred because it creates a traceable advisory and allows coordinated disclosure.
2. **Email** — `ahmet.gul.0@yandex.com` with subject line starting `[Boardwright Security]`.

Include as much detail as you can:

- Affected version(s) and platform (OS, Node version)
- Steps to reproduce (a minimal PoC is ideal)
- Impact assessment — what does an attacker gain?
- Any mitigations or workarounds you've identified

## What to expect

| Phase | Target time |
|---|---|
| Initial acknowledgement | Within 72 hours |
| Triage and severity assessment | Within 7 days |
| Fix developed and tested | Within 30 days (depending on severity) |
| Public advisory and patched release | After coordinated disclosure window |

You'll be credited in the advisory unless you request otherwise.

## Scope

### In scope

- The Boardwright CLI (`npm install -g boardwright`)
- The dev server bundled with the CLI (`boardwright serve`)
- The MCP server (`boardwright mcp`)
- The chat drawer and its API proxy (`/api/chat`)
- The scaffolded canvas template served from `template/`

### Out of scope

- **User-authored JSX in a scaffolded canvas.** Boardwright executes user code in the browser — by design. Running malicious JSX from an untrusted source is equivalent to running any untrusted script; this is not a Boardwright vulnerability.
- **Third-party dependencies.** Report these upstream (React, Playwright, Anthropic SDK, etc.). We'll track and bump when patched versions are available.
- **Bugs in user deployments of Boardwright Cloud** if self-hosted on outdated versions.

## Known security considerations

These are documented behaviors, not vulnerabilities:

- The dev server binds to `localhost` only by default. If you expose it on a public interface, anyone reaching the port can edit your source files and render boards. Don't do this without your own auth layer in front.
- The chat drawer proxies to the user's Claude Code / Anthropic credentials. Credentials are stored in `~/.boardwright/credentials.json` with mode `0600`. File system permissions are your operating system's responsibility.
- The `@babel/standalone` transpiler runs in the browser on user-authored JSX. If a board file is compromised, the compromise executes client-side within the canvas iframe — same threat model as any script-loading HTML page.

## Hall of fame

_No disclosures yet._ Reporters will be listed here with their permission once advisories are published.
