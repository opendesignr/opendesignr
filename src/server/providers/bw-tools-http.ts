// OpenAI-function-shape tool specs + executors that forward to the
// running boardwright dev-server's HTTP API. Shared by NVIDIA and OpenCode
// providers. Each executor takes a serverUrl and returns a string result
// suitable for sending back to the model as a tool message.

import type { ChatCompletionFunctionTool } from "openai/resources/chat/completions";

export interface BwToolCtx {
  serverUrl: string;
  signal?: AbortSignal;
}

export interface BwToolExec {
  spec: ChatCompletionFunctionTool;
  exec: (args: Record<string, unknown>, ctx: BwToolCtx) => Promise<string>;
}

async function postJson(
  serverUrl: string,
  path: string,
  body: unknown,
  signal: AbortSignal | undefined,
): Promise<string> {
  const res = await fetch(`${serverUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal,
  });
  const text = await res.text();
  return text || `status=${res.status}`;
}

async function getJson(
  serverUrl: string,
  path: string,
  signal: AbortSignal | undefined,
): Promise<string> {
  const res = await fetch(`${serverUrl}${path}`, { signal });
  const text = await res.text();
  return text || `status=${res.status}`;
}

function bwTool(
  name: string,
  description: string,
  schema: Record<string, unknown>,
  exec: BwToolExec["exec"],
): BwToolExec {
  return {
    spec: {
      type: "function",
      function: { name, description, parameters: schema },
    },
    exec,
  };
}

export function buildBoardwrightHttpTools(): BwToolExec[] {
  return [
    bwTool(
      "get_current_selection",
      "Return whatever element(s) the user currently has selected in the Boardwright overview. Each item includes a 'loc' source stamp, rendered text, tag, bounding rect, and computed styles. Use this BEFORE editing when the user says 'this' / 'the selected thing'.",
      { type: "object", properties: {}, additionalProperties: false },
      async (_args, ctx) => getJson(ctx.serverUrl, "/__boardwright/get-current-selection", ctx.signal),
    ),
    bwTool(
      "patch_selected_style",
      "Merge a style delta (React-style camelCase CSS → string values) into every element currently selected in the overview. Atomic batch patch.",
      {
        type: "object",
        properties: {
          styles: {
            type: "object",
            description: "camelCase CSS key → string value (e.g. { backgroundColor: '#fff', borderRadius: '12px' })",
            additionalProperties: { type: "string" },
          },
        },
        required: ["styles"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        const sel = await getJson(ctx.serverUrl, "/__boardwright/get-current-selection", ctx.signal);
        let parsed: { board?: string; items?: Array<{ loc?: string | null; text?: string | null }> };
        try {
          parsed = JSON.parse(sel);
        } catch {
          return `ERROR: could not read current selection: ${sel}`;
        }
        if (!parsed.board || !parsed.items?.length) {
          return "ERROR: no current selection — ask the user to pick an element first.";
        }
        const patches = parsed.items
          .map((it) => ({
            hint: { loc: it.loc ?? undefined, text: it.text ?? undefined },
            styles: args.styles as Record<string, string>,
          }))
          .filter((p) => p.hint.loc || p.hint.text);
        if (patches.length === 0) {
          return "ERROR: selection has no loc/text — cannot map back to source.";
        }
        return postJson(
          ctx.serverUrl,
          "/__boardwright/patch-style",
          { board: parsed.board, patches },
          ctx.signal,
        );
      },
    ),
    bwTool(
      "patch_loc",
      "Merge a style delta into a JSX element identified by an explicit 'loc' (source location like 'boards/foo.jsx:42:7') or a 'text' hint. Use when you already know the target and don't want to round-trip through selection.",
      {
        type: "object",
        properties: {
          board: { type: "string", description: "Board name from boardwright.config.js." },
          loc: { type: "string", description: "Source location 'file:line:col'." },
          text: { type: "string", description: "Unique rendered text in the file, used if no loc." },
          styles: {
            type: "object",
            description: "camelCase CSS properties → string values.",
            additionalProperties: { type: "string" },
          },
        },
        required: ["board", "styles"],
        additionalProperties: false,
      },
      async (args, ctx) =>
        postJson(
          ctx.serverUrl,
          "/__boardwright/patch-style",
          {
            board: args.board,
            hint: { loc: args.loc, text: args.text },
            styles: args.styles,
          },
          ctx.signal,
        ),
    ),
    bwTool(
      "align_selection",
      "Align every element in the current selection along one axis. Requires 2+ selected.",
      {
        type: "object",
        properties: {
          mode: {
            type: "string",
            enum: ["left", "center", "right", "top", "middle", "bottom"],
          },
        },
        required: ["mode"],
        additionalProperties: false,
      },
      async (args, ctx) =>
        postJson(ctx.serverUrl, "/__boardwright/align-selection", { mode: args.mode }, ctx.signal),
    ),
    bwTool(
      "distribute_selection",
      "Even out spacing between 3+ selected elements along one axis.",
      {
        type: "object",
        properties: { axis: { type: "string", enum: ["horizontal", "vertical"] } },
        required: ["axis"],
        additionalProperties: false,
      },
      async (args, ctx) =>
        postJson(ctx.serverUrl, "/__boardwright/distribute-selection", { axis: args.axis }, ctx.signal),
    ),
    bwTool(
      "replace_text",
      "Replace an element's visible text content. Located by loc or text hint.",
      {
        type: "object",
        properties: {
          board: { type: "string" },
          loc: { type: "string" },
          text: { type: "string", description: "Unique hint matching current text, used if loc missing." },
          newText: { type: "string" },
        },
        required: ["board", "newText"],
        additionalProperties: false,
      },
      async (args, ctx) =>
        postJson(
          ctx.serverUrl,
          "/__boardwright/source-op",
          {
            board: args.board,
            op: "replace-text",
            hint: { loc: args.loc, text: args.text },
            text: args.newText,
          },
          ctx.signal,
        ),
    ),
    bwTool(
      "set_layer_order",
      "Move a JSX element ('srcLoc') relative to another ('destLoc'). Position is before/after/child-start/child-end.",
      {
        type: "object",
        properties: {
          board: { type: "string" },
          srcLoc: { type: "string" },
          destLoc: { type: "string" },
          position: { type: "string", enum: ["before", "after", "child-start", "child-end"] },
        },
        required: ["board", "srcLoc", "destLoc", "position"],
        additionalProperties: false,
      },
      async (args, ctx) =>
        postJson(
          ctx.serverUrl,
          "/__boardwright/source-op",
          {
            board: args.board,
            op: "move",
            hint: { loc: args.srcLoc },
            destHint: { loc: args.destLoc },
            position: args.position,
          },
          ctx.signal,
        ),
    ),
    bwTool(
      "insert_component",
      "Insert a component reference or raw JSX snippet relative to a target element. child-start/child-end insert inside the target.",
      {
        type: "object",
        properties: {
          board: { type: "string" },
          targetLoc: { type: "string" },
          targetText: { type: "string" },
          position: { type: "string", enum: ["before", "after", "child-start", "child-end"] },
          componentName: { type: "string", description: "PascalCase name; emits <Name />. Ignored if snippet is provided." },
          snippet: { type: "string", description: "Raw JSX to insert verbatim." },
        },
        required: ["board", "position"],
        additionalProperties: false,
      },
      async (args, ctx) => {
        let snippet = args.snippet as string | undefined;
        if (!snippet) {
          const name = args.componentName as string | undefined;
          if (!name) return "ERROR: either componentName or snippet is required";
          if (!/^[A-Z][A-Za-z0-9_]*$/.test(name)) return "ERROR: componentName must be PascalCase";
          snippet = `<${name} />`;
        }
        return postJson(
          ctx.serverUrl,
          "/__boardwright/source-op",
          {
            board: args.board,
            op: "insert",
            destHint: { loc: args.targetLoc, text: args.targetText },
            position: args.position,
            snippet,
          },
          ctx.signal,
        );
      },
    ),
    bwTool(
      "generate_image_for_element",
      "Generate an AI image with NVIDIA FLUX.2 [klein] 4B and apply it to a target element. Defaults to { target: { kind: 'selection' }, placement: 'background' }. Use placement='content' to replace the element's children with a single <img>. Prefer this over manual image generation when the user asks to create or swap a visual.",
      {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Detailed image generation prompt." },
          placement: { type: "string", enum: ["background", "content"] },
          target: {
            type: "object",
            description:
              "Targeting. Defaults to { kind: 'selection' }. For explicit: { kind: 'loc', board, loc } or { kind: 'text', board, text }.",
            properties: {
              kind: { type: "string", enum: ["selection", "loc", "text"] },
              board: { type: "string" },
              loc: { type: "string" },
              text: { type: "string" },
            },
          },
          width: { type: "number" },
          height: { type: "number" },
          seed: { type: "number" },
          steps: { type: "number", enum: [1, 2, 3, 4] },
          assetName: { type: "string" },
        },
        required: ["prompt"],
        additionalProperties: false,
      },
      async (args, ctx) =>
        postJson(ctx.serverUrl, "/__boardwright/generate-image", args, ctx.signal),
    ),
  ];
}
