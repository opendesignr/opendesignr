/**
 * De-`window.*` transformer for Boardwright JSX.
 *
 * Boardwright boards destructure primitives and tokens off `window`, and
 * component files register themselves back on `window` at the bottom. This
 * lives inside the Boardwright canvas (zero-build, Babel-standalone) but is
 * not runnable outside it. The transformer rewrites this shape into normal
 * ES modules so the output can run in Vite/Next/Webpack.
 *
 * Text-scanning only — no AST. Recognises a conservative set of exact
 * patterns; anything unrecognised throws with a clear error so callers can
 * surface "unsupported pattern" to the user instead of producing broken code.
 */

export interface RewriteBoardOptions {
  /** Board function name (PascalCase), e.g. "Hello". If not supplied, the
   * transformer tries to infer it from the first `function <Name>(` in source. */
  functionName?: string;
  /** Relative import path for the components barrel. Default: `./components`. */
  componentsImport?: string;
  /** Relative import path for tokens. Default: `./tokens`. */
  tokensImport?: string;
}

export interface RewriteResult {
  source: string;
  /** Primitive names referenced from window (e.g. ["Box","Text"]). */
  primitives: string[];
  /** True if the source referenced `window.TOKENS`. */
  usesTokens: boolean;
  /** Inferred exported function name. */
  functionName: string;
}

export function rewriteBoardSource(
  src: string,
  opts: RewriteBoardOptions = {},
): RewriteResult {
  const componentsImport = opts.componentsImport ?? "./components";
  const tokensImport = opts.tokensImport ?? "./tokens";

  let work = src;
  const primitives: string[] = [];
  let usesTokens = false;

  // `const { A, B, C } = window;` — capture the names, then drop the line.
  work = work.replace(
    /^[\t ]*const\s*\{\s*([^}]+?)\s*\}\s*=\s*window\s*;\s*\r?\n/gm,
    (_match, inner: string) => {
      for (const raw of inner.split(",")) {
        const name = raw.trim();
        if (!name) continue;
        if (name.includes(":")) {
          throw new Error(
            `unwindow: renamed destructure not supported ("${name}"). ` +
              `Rewrite as plain \`const { X } = window;\` first.`,
          );
        }
        if (!primitives.includes(name)) primitives.push(name);
      }
      return "";
    },
  );

  // `const T = window.TOKENS;` — replace with nothing; we emit a single import.
  work = work.replace(
    /^[\t ]*const\s+T\s*=\s*window\.TOKENS\s*;\s*\r?\n/gm,
    () => {
      usesTokens = true;
      return "";
    },
  );

  // Drop `window.<Name> = <Name>;` registration lines just in case the board
  // re-exports itself (rare in boards, common in components).
  work = work.replace(
    /^[\t ]*window\.([A-Z][A-Za-z0-9_]*)\s*=\s*\1\s*;\s*\r?\n/gm,
    "",
  );

  // Drop self-mount calls. Some hand-authored boards end with a
  // `ReactDOM.createRoot(#root).render(<Name />)` or `ReactDOM.render(…)`
  // line so the file can be loaded standalone under canvas.html. In a real
  // project (Vite/Next/CRA), the mount is done by main.tsx/page.tsx — the
  // board should only export the component. Leaving this line would throw at
  // module eval time because `ReactDOM` is not imported.
  work = stripSelfMountCalls(work);

  // Some hand-authored boards reference components via `<window.Name …>`
  // directly in JSX (instead of destructuring at the top). Rewrite to
  // `<Name …>` and capture the name so we can add it to the primitives
  // import list below.
  const inlineRefs = rewriteInlineWindowRefs(work);
  work = inlineRefs.source;
  for (const name of inlineRefs.names) {
    if (!primitives.includes(name)) primitives.push(name);
  }

  // Detect function name.
  const funcMatch = /function\s+([A-Z][A-Za-z0-9_]*)\s*\(/.exec(work);
  const functionName =
    opts.functionName ?? (funcMatch ? funcMatch[1] : "Board");

  // Build import preamble.
  const imports: string[] = [];
  imports.push(`import React from "react";`);
  if (primitives.length > 0) {
    imports.push(
      `import { ${primitives.join(", ")} } from "${componentsImport}";`,
    );
  }
  if (usesTokens) {
    imports.push(`import { TOKENS as T } from "${tokensImport}";`);
  }

  // Ensure the function is exported as default. If a `function Name(` appears,
  // prepend `export default ` to the first such declaration.
  if (funcMatch && !/export\s+default\s+function/.test(work)) {
    work = work.replace(
      new RegExp(`function\\s+${functionName}\\s*\\(`),
      `export default function ${functionName}(`,
    );
  }

  const body = work.replace(/^\s*\r?\n/, "");
  const source = `${imports.join("\n")}\n\n${body}`;
  return { source, primitives, usesTokens, functionName };
}

export interface RewriteComponentsResult {
  /** Map of outfile-name → transformed source. */
  files: Record<string, string>;
  /** Names discovered across all component files (for the barrel). */
  exportedNames: string[];
}

/**
 * Rewrite one or more component files so that:
 *  - `function Name(` becomes `export function Name(`.
 *  - `window.Name = Name;` lines are removed.
 *  - `const T = window.TOKENS;` is replaced with a token import.
 *  - Explicit destructures like `const { Box } = window;` (some component
 *    files consume each other) are rewritten to re-export barrel imports.
 */
export function rewriteComponentFiles(
  inputs: Record<string, string>,
  opts: { tokensImport?: string } = {},
): RewriteComponentsResult {
  const tokensImport = opts.tokensImport ?? "../tokens";
  const files: Record<string, string> = {};
  const exportedNames = new Set<string>();

  for (const [name, src] of Object.entries(inputs)) {
    let work = src;
    let usesTokens = false;
    const consumed: string[] = [];

    work = work.replace(
      /^[\t ]*const\s*\{\s*([^}]+?)\s*\}\s*=\s*window\s*;\s*\r?\n/gm,
      (_m, inner: string) => {
        for (const raw of inner.split(",")) {
          const n = raw.trim();
          if (!n || n.includes(":")) continue;
          if (!consumed.includes(n)) consumed.push(n);
        }
        return "";
      },
    );

    work = work.replace(
      /^[\t ]*const\s+T\s*=\s*window\.TOKENS\s*;\s*\r?\n/gm,
      () => {
        usesTokens = true;
        return "";
      },
    );

    // Collect `window.Name = Name;` lines and strip them. Each name is an
    // exported component from this file.
    const exports: string[] = [];
    work = work.replace(
      /^[\t ]*window\.([A-Z][A-Za-z0-9_]*)\s*=\s*\1\s*;\s*\r?\n/gm,
      (_m, n: string) => {
        if (!exports.includes(n)) exports.push(n);
        return "";
      },
    );

    // Components may also reference peers via `<window.Peer …>` inline; same
    // rewrite as in boards. Route the collected names through the barrel.
    const inline = rewriteInlineWindowRefs(work);
    work = inline.source;
    for (const n of inline.names) {
      // A component file can self-reference via `<window.Me>` — skip those
      // because the function is already in scope.
      if (exports.includes(n)) continue;
      if (!consumed.includes(n)) consumed.push(n);
    }

    // Prepend `export ` to each `function Name(` that matches an exported
    // name. Only add the name to the barrel if the rewrite actually hit a
    // top-level `function Name(` — IIFE-wrapped definitions (e.g. the Icon
    // primitive ships inside `(function(){ … })()`) have no module-level
    // function to export; we leave those as-is and let the consumer fix up.
    for (const n of exports) {
      const re = new RegExp(`(^|\\n)function\\s+${n}\\s*\\(`);
      const before = work;
      work = work.replace(re, (_m, prefix: string) => {
        return `${prefix}export function ${n}(`;
      });
      if (work !== before) {
        exportedNames.add(n);
      }
    }

    const imports: string[] = [];
    imports.push(`import React from "react";`);
    if (usesTokens) {
      imports.push(`import { TOKENS as T } from "${tokensImport}";`);
    }
    if (consumed.length > 0) {
      // Assume inter-component refs resolve via the barrel index.
      imports.push(`import { ${consumed.join(", ")} } from "./index.js";`);
    }

    const body = work.replace(/^\s*\r?\n/, "");
    files[rewriteExt(name)] =
      `${imports.join("\n")}\n\n${body}`.trimEnd() + "\n";
  }

  return { files, exportedNames: [...exportedNames] };
}

/**
 * Rewrite tokens.js (`window.TOKENS = {...};`) into a TypeScript module
 * exporting `TOKENS` as a const.
 */
export function rewriteTokensSource(tokensJs: string): string {
  const trimmed = tokensJs.trimStart();
  const m = /window\.TOKENS\s*=\s*([\s\S]*?);?\s*$/m.exec(trimmed);
  if (!m) {
    throw new Error(
      `unwindow: tokens.js did not contain \`window.TOKENS = ...;\` ` +
        `assignment; cannot rewrite.`,
    );
  }
  return `export const TOKENS = ${m[1].trim().replace(/;$/, "")};\n`;
}

function rewriteExt(name: string): string {
  // primitives.jsx -> primitives.tsx
  return name.replace(/\.jsx$/i, ".tsx");
}

/**
 * Rewrite inline `<window.Name …>` / `</window.Name>` / `{window.Name}`
 * references to plain `<Name …>` / `</Name>` / `{Name}` and return the list
 * of captured names so the caller can add them to its imports list.
 *
 * Excludes `window.TOKENS` — tokens are handled by a dedicated path and must
 * not be merged into the primitives barrel.
 */
function rewriteInlineWindowRefs(src: string): {
  source: string;
  names: string[];
} {
  const names = new Set<string>();
  let work = src;

  // Opening tag: `<window.Foo` → `<Foo`
  work = work.replace(
    /<\s*window\.([A-Z][A-Za-z0-9_]*)/g,
    (_m, n: string) => {
      if (n !== "TOKENS") names.add(n);
      return `<${n}`;
    },
  );

  // Closing tag: `</window.Foo>` → `</Foo>`
  work = work.replace(
    /<\/\s*window\.([A-Z][A-Za-z0-9_]*)\s*>/g,
    (_m, n: string) => {
      if (n !== "TOKENS") names.add(n);
      return `</${n}>`;
    },
  );

  // Value position (e.g. `trailing={<Icon />}` but passed as `trailing={window.Icon}`
  // or iterator `.map(Icon => <window.Icon />)`). Preserve `window.TOKENS.*`
  // and anything that continues with a dot (field access on a non-component
  // global like window.location). Only rewrite when the capture is a bare
  // reference followed by a non-word character.
  work = work.replace(
    /\bwindow\.([A-Z][A-Za-z0-9_]*)(?![A-Za-z0-9_.])/g,
    (_m, n: string) => {
      if (n === "TOKENS") return `window.${n}`;
      names.add(n);
      return n;
    },
  );

  return { source: work, names: [...names] };
}

/**
 * Remove top-level `ReactDOM.createRoot(…).render(…)` or `ReactDOM.render(…)`
 * statements. These are self-mount lines some boards ship so they can be
 * loaded standalone under canvas.html — in a Vite/Next project the module
 * evaluates and this call throws because `ReactDOM` isn't imported, which
 * crashes the whole board before App can render.
 *
 * Implementation: scan line by line. When a line begins with `ReactDOM.`,
 * start skipping and balance parentheses; stop skipping once depth returns
 * to zero (handles multi-line .render(<Foo />) blocks).
 */
function stripSelfMountCalls(src: string): string {
  const lines = src.split(/\r?\n/);
  const out: string[] = [];
  let skipping = false;
  let depth = 0;
  for (const line of lines) {
    if (!skipping && /^\s*ReactDOM\./.test(line)) {
      skipping = true;
      depth = 0;
    }
    if (skipping) {
      for (const ch of line) {
        if (ch === "(") depth += 1;
        else if (ch === ")") depth -= 1;
      }
      if (depth <= 0) skipping = false;
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}
