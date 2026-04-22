// Selection-aware MCP tools. These let the chat agent act on whatever
// the user is currently looking at (the overview's selection) without
// round-tripping every time through "read the file, search for the
// element, Edit the match". They hit the dev-server's HTTP API directly.
//
// The dev-server is persistent per MCP session (see ensureDevServer in
// ../server.ts). Each tool gets its URL and forwards JSON.

export { SELECTION_TOOL_DEFS } from "./selection/defs.js";
export { toolSelectByDescription } from "./selection/catalog.js";
export type { SelectByDescArgs } from "./selection/catalog.js";
export { toolAlignSelection, toolDistributeSelection } from "./selection/layout.js";
export { toolProposeChange } from "./selection/proposals.js";
export { fetchSelection } from "./selection/shared.js";
export type { SelectionCache, SelectionItem } from "./selection/shared.js";
export {
  toolInsertComponent,
  toolReplaceText,
  toolSetLayerOrder,
} from "./selection/source.js";
export {
  toolGetCurrentSelection,
  toolPatchLoc,
  toolPatchSelectedStyle,
} from "./selection/style.js";
export { toolGenerateImageForElement } from "./selection/image-gen.js";
export type { GenerateImageArgs } from "./selection/image-gen.js";
