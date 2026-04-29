import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

interface ProposeChangeArgs {
  rationale?: string;
  target?: {
    kind?: "selection" | "loc" | "text";
    board?: string;
    loc?: string;
    text?: string;
  };
  change?:
    | { kind: "patch-style"; styles?: Record<string, string> }
    | { kind: "replace-text"; newText?: string }
    | {
        kind: "insert";
        position?: "before" | "after" | "child-start" | "child-end";
        snippet?: string;
        componentName?: string;
      }
    | { kind: "remove" };
}

export async function toolProposeChange(
  serverUrl: string,
  args: ProposeChangeArgs,
): Promise<CallToolResult> {
  if (!args.target || !args.target.kind) {
    throw new Error(
      "`target.kind` is required ('selection' | 'loc' | 'text')",
    );
  }
  if (!args.change || typeof args.change !== "object" || !args.change.kind) {
    throw new Error(
      "`change.kind` is required ('patch-style' | 'replace-text' | 'insert' | 'remove')",
    );
  }
  const t = args.target;
  let target: Record<string, unknown>;
  if (t.kind === "selection") {
    target = { kind: "selection" };
  } else if (t.kind === "loc") {
    if (!t.board) throw new Error("loc target requires `board`");
    if (!t.loc) throw new Error("loc target requires `loc`");
    target = { kind: "loc", board: t.board, loc: t.loc };
  } else if (t.kind === "text") {
    if (!t.board) throw new Error("text target requires `board`");
    if (!t.text) throw new Error("text target requires `text`");
    target = { kind: "text", board: t.board, text: t.text };
  } else {
    throw new Error(`unknown target.kind "${t.kind}"`);
  }

  const c = args.change;
  let change: Record<string, unknown>;
  if (c.kind === "patch-style") {
    if (!c.styles || typeof c.styles !== "object") {
      throw new Error("patch-style change requires `styles`");
    }
    change = { kind: "patch-style", styles: c.styles };
  } else if (c.kind === "replace-text") {
    if (typeof c.newText !== "string") throw new Error("replace-text requires `newText`");
    change = { kind: "replace-text", newText: c.newText };
  } else if (c.kind === "insert") {
    if (!c.position) throw new Error("insert requires `position`");
    let snippet = c.snippet;
    if (!snippet) {
      if (!c.componentName) throw new Error("insert requires `snippet` or `componentName`");
      if (!/^[A-Z][A-Za-z0-9_]*$/.test(c.componentName)) {
        throw new Error(`componentName must be PascalCase (got "${c.componentName}")`);
      }
      snippet = `<${c.componentName} />`;
    }
    change = { kind: "insert", position: c.position, snippet };
  } else if (c.kind === "remove") {
    change = { kind: "remove" };
  } else {
    throw new Error(`unknown change.kind "${(c as { kind: string }).kind}"`);
  }

  const res = await fetch(`${serverUrl}/__opendesignr/proposals`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      rationale: args.rationale,
      target,
      change,
    }),
  });
  const body = (await res.json()) as {
    ok?: boolean;
    reason?: string;
    proposal?: { id: string; status: string };
  };
  if (!body.ok || !body.proposal) {
    return {
      content: [
        {
          type: "text",
          text: `Proposal create failed: ${body.reason ?? "unknown"}`,
        },
      ],
      isError: true,
    };
  }
  return {
    content: [
      {
        type: "text",
        text: `Proposal created: id=${body.proposal.id} status=${body.proposal.status}. The overview now shows an Apply/Discard card for the user. Poll GET /__opendesignr/proposals/${body.proposal.id} if you need to wait for the decision.`,
      },
    ],
  };
}
