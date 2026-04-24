# Contributing to Boardwright

Thanks for your interest! Here's how contributions work.

## Before you open a PR

1. **Sign the CLA.** All contributors must agree to the [Contributor License Agreement](CLA.md). When you open your first pull request, the [CLA Assistant](https://cla-assistant.io/) bot will comment with a link — click it, sign in with GitHub, and it's done once per account.
2. **Match the project conventions.** Read [CLAUDE.md](CLAUDE.md) for architecture context and existing patterns. ESM only, strict TypeScript, `.js` extensions in imports.
3. **Keep changes focused.** One logical change per PR. If you're refactoring while adding a feature, split them.

## Development

```bash
npm install
npm run dev        # tsup watch mode
npm run check      # typecheck + tests + build + smoke
```

There's no formal test runner wired to CI yet — `npm run check` is the closest thing. Please run it before pushing.

## What we accept

- Bug fixes with a clear repro
- Performance improvements with before/after numbers
- New commands or board features that fit the "zero-build canvas for agents" thesis
- Documentation and examples

## What we usually don't accept

- Adding heavy dependencies to the user-facing canvas (the zero-build constraint is load-bearing)
- Server-side JSX AST parsing (see `src/server/source-ops.ts` — text-only is deliberate)
- Breaking changes without discussion first (open an issue)

## Reporting security issues

See [SECURITY.md](SECURITY.md). Please do not open public issues for vulnerabilities.

## Licensing

By contributing, you agree that your contributions will be licensed under the [Apache License 2.0](LICENSE) and that the Maintainer may relicense them as described in the [CLA](CLA.md). This relicensing right exists so Boardwright can evolve its licensing strategy (e.g., enterprise BSL tier) without needing every contributor's retroactive consent.

## Questions

Open a GitHub Discussion or email ahmet.gul.0@yandex.com.
