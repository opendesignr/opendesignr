import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { fetchSelection } from "./shared.js";

export async function toolGetCurrentSelection(
  serverUrl: string,
): Promise<CallToolResult> {
  const sel = await fetchSelection(serverUrl);
  if (!sel || !sel.items || sel.items.length === 0) {
    return {
      content: [
        {
          type: "text",
          text:
            "No element is currently selected in the overview. Ask the user to pick an element, or use patch_loc with an explicit source location.",
        },
      ],
    };
  }
  const staleMs = Date.now() - sel.ts;
  const staleNote =
    staleMs > 60_000
      ? `\n\nNote: selection was last updated ${Math.round(
          staleMs / 1000,
        )}s ago — the user may have moved on.`
      : "";
  return {
    content: [
      {
        type: "text",
        text:
          JSON.stringify(
            { board: sel.board, items: sel.items, count: sel.items.length },
            null,
            2,
          ) + staleNote,
      },
    ],
  };
}

interface PatchSelectedStyleArgs {
  styles?: Record<string, string>;
}

export async function toolPatchSelectedStyle(
  serverUrl: string,
  args: PatchSelectedStyleArgs,
): Promise<CallToolResult> {
  if (!args.styles || typeof args.styles !== "object") {
    throw new Error("`styles` object is required (e.g. { backgroundColor: '#fafafa' })");
  }
  const sel = await fetchSelection(serverUrl);
  if (!sel || !sel.items || sel.items.length === 0 || !sel.board) {
    return {
      content: [
        { type: "text", text: "No current selection. Cannot patch." },
      ],
      isError: true,
    };
  }
  const patches = sel.items
    .map((it) => ({
      hint: {
        text: it.text ?? undefined,
        loc: it.loc ?? undefined,
      },
      styles: args.styles,
    }))
    // Drop items with neither hint — can't be located in source.
    .filter((p) => p.hint.loc || p.hint.text);
  if (patches.length === 0) {
    return {
      content: [
        {
          type: "text",
          text:
            "Current selection carries no loc/text — cannot map back to source. Ask the user to re-pick.",
        },
      ],
      isError: true,
    };
  }
  const res = await fetch(`${serverUrl}/__opendesignr/patch-style`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ board: sel.board, patches }),
  });
  const body = (await res.json()) as {
    ok?: boolean;
    reason?: string;
    file?: string;
    count?: number;
  };
  if (body.ok) {
    return {
      content: [
        {
          type: "text",
          text: `Patched ${body.count ?? patches.length} element(s) in ${body.file}. The canvas will soft-reload.`,
        },
      ],
    };
  }
  return {
    content: [
      {
        type: "text",
        text: `Patch failed: ${body.reason ?? "unknown"}`,
      },
    ],
    isError: true,
  };
}

interface PatchLocArgs {
  board?: string;
  loc?: string;
  text?: string;
  styles?: Record<string, string>;
}

export async function toolPatchLoc(
  serverUrl: string,
  args: PatchLocArgs,
): Promise<CallToolResult> {
  if (!args.board) throw new Error("`board` is required");
  if (!args.styles || typeof args.styles !== "object") {
    throw new Error("`styles` object is required");
  }
  if (!args.loc && !args.text) {
    throw new Error("one of `loc` or `text` is required");
  }
  const res = await fetch(`${serverUrl}/__opendesignr/patch-style`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      board: args.board,
      hint: { loc: args.loc, text: args.text },
      styles: args.styles,
    }),
  });
  const body = (await res.json()) as {
    ok?: boolean;
    reason?: string;
    file?: string;
  };
  if (body.ok) {
    return {
      content: [
        { type: "text", text: `Patched ${body.file}.` },
      ],
    };
  }
  return {
    content: [
      {
        type: "text",
        text: `Patch failed: ${body.reason ?? "unknown"}`,
      },
    ],
    isError: true,
  };
}
