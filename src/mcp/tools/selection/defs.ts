

export const SELECTION_TOOL_DEFS = [
  {
    name: "get_current_selection",
    description:
      "Return whatever element(s) the user currently has selected in the Boardwright overview. Each item includes a `loc` (source location stamp like 'boards/foo.jsx:45:7') when available, rendered text, tag, bounding rect, and computed styles. Use this FIRST when the user asks to change 'this' / 'the selected thing' / 'it' — then call patch_selected_style or Edit rather than re-guessing which element.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "patch_selected_style",
    description:
      "Merge a style delta into the JSX source of every element currently selected in the overview. Atomic across the batch. Prefer this over reading the file + Edit'ing when the user asks for a style tweak on their current selection — it's faster, cheaper, and won't misidentify the target when duplicate text exists on the canvas.",
    inputSchema: {
      type: "object",
      properties: {
        styles: {
          type: "object",
          description:
            "React-style camelCase CSS properties → string values. Example: { backgroundColor: '#111', borderRadius: '12px' }. All values are emitted as JS string literals in the JSX, or numeric literals when the value is a bare number.",
        },
      },
      required: ["styles"],
    },
  },
  {
    name: "patch_loc",
    description:
      "Merge a style delta into a JSX element identified by an explicit `loc` (source location 'file:line:col') or a `text` hint. Use when you already know the target from a previous tool call (e.g. from list_boards + Read) and don't want to round-trip through the browser's selection.",
    inputSchema: {
      type: "object",
      properties: {
        board: {
          type: "string",
          description: "Board name as declared in boardwright.config.js.",
        },
        loc: {
          type: "string",
          description:
            "Source location stamp 'file:line:col' — preferred when available (stable across duplicate text).",
        },
        text: {
          type: "string",
          description:
            "Distinctive text content of the element. Used when loc is not available. Must be unique in the file.",
        },
        styles: {
          type: "object",
          description: "React-style camelCase CSS properties → string values.",
        },
      },
      required: ["board", "styles"],
    },
  },
  {
    name: "align_selection",
    description:
      "Align every element in the current selection along one axis — left/center/right edges or top/middle/bottom edges, using the bounding box of the selection. Atomic batch patch: one undo reverses the whole thing. Requires 2+ elements selected; use multi-pick in the overview (Shift-click) or call get_current_selection to verify count first.",
    inputSchema: {
      type: "object",
      properties: {
        mode: {
          type: "string",
          enum: ["left", "center", "right", "top", "middle", "bottom"],
          description: "Alignment edge. center/middle align the visual centers along X/Y respectively.",
        },
      },
      required: ["mode"],
    },
  },
  {
    name: "distribute_selection",
    description:
      "Even out spacing between elements in the current selection along one axis. Horizontal distributes the X spacing; vertical distributes Y. Requires 3+ elements selected.",
    inputSchema: {
      type: "object",
      properties: {
        axis: {
          type: "string",
          enum: ["horizontal", "vertical"],
        },
      },
      required: ["axis"],
    },
  },
  {
    name: "set_layer_order",
    description:
      "Move a JSX element to a new sibling position or into a new parent. `position` is relative to the destination element: 'before'/'after' at the same depth, 'child-start'/'child-end' nests it inside. Used for reparenting and z-order changes that are really source order in JSX.",
    inputSchema: {
      type: "object",
      properties: {
        board:    { type: "string", description: "Board name as declared in boardwright.config.js." },
        srcLoc:   { type: "string", description: "Source location 'file:line:col' of the element to move." },
        destLoc:  { type: "string", description: "Source location 'file:line:col' of the destination element." },
        position: { type: "string", enum: ["before", "after", "child-start", "child-end"] },
      },
      required: ["board", "srcLoc", "destLoc", "position"],
    },
  },
  {
    name: "replace_text",
    description:
      "Replace the text content of a JSX element (only works when the element has pure text children — refuses on elements with nested JSX). Preferred over Edit when the text change is simple and the element is already identified by loc.",
    inputSchema: {
      type: "object",
      properties: {
        board:   { type: "string", description: "Board name." },
        loc:     { type: "string", description: "Source location 'file:line:col' — preferred." },
        text:    { type: "string", description: "Distinctive existing text to locate the element when no loc is available." },
        newText: { type: "string", description: "Replacement text." },
      },
      required: ["board", "newText"],
    },
  },
  {
    name: "select_by_description",
    description:
      "Identify a JSX element on a board by natural-language description ('the big CTA button', 'the heading that says Welcome', 'the red badge'). Uses a live DOM catalog from Playwright: extracts every visible element's tag, text, role, bounding rect, and key styles, then fuzzy-matches against the description. Returns a ranked candidate list with source `loc` values — pass the best one to patch_loc / replace_text / insert_component. When there's a runaway top match, the `best` field is populated. Scope is one board; pick the board explicitly first.",
    inputSchema: {
      type: "object",
      properties: {
        board: { type: "string", description: "Board name." },
        description: {
          type: "string",
          description:
            "Free-text description of the element. Keywords like 'button', 'heading', 'link', 'image', 'red', 'blue', 'large', 'small' help scoring alongside text matches.",
        },
        limit: {
          type: "number",
          description: "Max candidates to return (default 5, max 20).",
        },
      },
      required: ["board", "description"],
    },
  },
  {
    name: "propose_change",
    description:
      "Stage a change as an Apply/Discard proposal shown in the overview instead of writing it immediately. Use this for larger or subjective edits where the user should confirm — e.g. 'make all cards bigger', 'rewrite the heading to be friendlier', 'drop a CTA into the hero'. For trivial deterministic edits, call patch_selected_style / replace_text / insert_component directly.",
    inputSchema: {
      type: "object",
      properties: {
        rationale: {
          type: "string",
          description: "Short human-readable reason shown in the overlay (e.g. 'More breathing room around the CTA').",
        },
        target: {
          type: "object",
          description:
            "What the proposal applies to. `kind: 'selection'` = whatever the user has picked in the overview right now. `kind: 'loc'` = an explicit element identified by {board, loc}. `kind: 'text'` = an explicit element identified by {board, text}.",
          properties: {
            kind: { type: "string", enum: ["selection", "loc", "text"] },
            board: { type: "string" },
            loc: { type: "string" },
            text: { type: "string" },
          },
          required: ["kind"],
        },
        change: {
          type: "object",
          description:
            "The mutation to apply on Apply. One of: patch-style (styles delta), replace-text (newText), insert (snippet/componentName at position), remove.",
          properties: {
            kind: {
              type: "string",
              enum: ["patch-style", "replace-text", "insert", "remove"],
            },
            styles: { type: "object", description: "For patch-style: camelCase → string map." },
            newText: { type: "string", description: "For replace-text." },
            position: { type: "string", enum: ["before", "after", "child-start", "child-end"] },
            snippet: { type: "string", description: "For insert: raw JSX." },
            componentName: { type: "string", description: "For insert: PascalCase component (emits `<Name />`). Ignored when snippet is set." },
          },
          required: ["kind"],
        },
      },
      required: ["target", "change"],
    },
  },
  {
    name: "insert_component",
    description:
      "Insert a component or JSX snippet next to (or inside) an existing element. Use when the user asks to 'add a button', 'drop in a Card here', or similar. Pass `componentName` to emit `<Name />`, or `snippet` to splice arbitrary JSX. Position is relative to the target element: 'before'/'after' at the same depth, 'child-start'/'child-end' nests inside.",
    inputSchema: {
      type: "object",
      properties: {
        board:         { type: "string", description: "Board name." },
        targetLoc:     { type: "string", description: "Source location 'file:line:col' of the target — preferred." },
        targetText:    { type: "string", description: "Distinctive text content of the target element when loc is unavailable." },
        position:      { type: "string", enum: ["before", "after", "child-start", "child-end"] },
        componentName: { type: "string", description: "PascalCase component name (emits `<Name />`). Ignored if `snippet` is provided." },
        snippet:       { type: "string", description: "Raw JSX to insert verbatim (with props/children)." },
      },
      required: ["board", "position"],
    },
  },
  {
    name: "generate_image_for_element",
    description:
      "Generate an AI image with NVIDIA FLUX.2 [klein] 4B and apply it to a selected element. Defaults to background placement (preserves existing children and sets backgroundImage). Use placement='content' to replace the element's children with a single <img> tag. Prefer this tool over manual image generation when the user asks to create or change a visual for the current selection.",
    inputSchema: {
      type: "object",
      properties: {
        target: {
          type: "object",
          description: "What to target. Defaults to { kind: 'selection' } if omitted.",
          properties: {
            kind: { type: "string", enum: ["selection", "loc", "text"] },
            board: { type: "string" },
            loc: { type: "string" },
            text: { type: "string" },
          },
        },
        prompt: {
          type: "string",
          description: "Image generation prompt. Be descriptive.",
        },
        placement: {
          type: "string",
          enum: ["background", "content"],
          description: "'background' patches inline style backgroundImage. 'content' replaces children with <img />. Default: background.",
        },
        width: { type: "number", description: "Desired width in pixels." },
        height: { type: "number", description: "Desired height in pixels." },
        seed: { type: "number", description: "Generation seed. Default 0." },
        steps: { type: "number", enum: [1, 2, 3, 4], description: "Inference steps. Default 4." },
        assetName: { type: "string", description: "Optional base name for the saved PNG file." },
      },
      required: ["prompt"],
    },
  },
];
