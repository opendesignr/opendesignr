// OpenDesignr Import — Figma plugin entry.
//
// Reads a opendesignr.figma.json payload (see src/export/emit-figma.ts in the
// boardwright repo for the shape) and creates editable frames/text/rects on
// the current page.
//
// This is plain JS (not TS) so users don't need a TS build step to install
// the plugin. Node type annotations are in JSDoc where useful.

figma.showUI(__html__, { width: 360, height: 360 });

figma.ui.onmessage = async (msg) => {
  if (msg.type !== "import") return;
  try {
    const payload = typeof msg.payload === "string"
      ? JSON.parse(msg.payload)
      : msg.payload;
    // Accept the legacy "boardwright-export" generator string for bundles
     // emitted before the rename, so existing exports stay importable.
    if (
      !payload ||
      (payload.generator !== "opendesignr-export" &&
        payload.generator !== "boardwright-export")
    ) {
      throw new Error(
        "Payload is missing 'generator: opendesignr-export' (or legacy 'boardwright-export'). Are you sure this is an opendesignr.figma.json file?",
      );
    }
    const root = payload.root;
    if (!root) throw new Error("Payload has no root node.");

    // Pre-load every font family/style referenced so createText won't fail.
    const fonts = new Set();
    collectFonts(root, fonts);
    for (const entry of fonts) {
      const [family, style] = entry.split("||");
      try {
        await figma.loadFontAsync({ family, style });
      } catch {
        try {
          await figma.loadFontAsync({ family: "Inter", style: "Regular" });
        } catch { /* ignore */ }
      }
    }

    const figmaRoot = buildNode(root);
    figma.currentPage.appendChild(figmaRoot);
    figma.viewport.scrollAndZoomIntoView([figmaRoot]);

    figma.ui.postMessage({ type: "done", name: payload.board.name });
  } catch (err) {
    figma.ui.postMessage({
      type: "error",
      message: err && err.message ? err.message : String(err),
    });
  }
};

function collectFonts(node, out) {
  if (node.type === "TEXT" && node.fontName) {
    out.add(`${node.fontName.family}||${node.fontName.style}`);
  }
  if (node.children) for (const c of node.children) collectFonts(c, out);
}

function buildNode(node) {
  if (node.type === "TEXT") return buildText(node);
  if (node.type === "RECTANGLE") return buildRect(node);
  return buildFrame(node);
}

function applyFills(n, fills) {
  if (!fills || !fills.length) { n.fills = []; return; }
  n.fills = fills.map((f) => ({
    type: "SOLID",
    color: { r: f.color.r, g: f.color.g, b: f.color.b },
    opacity: f.color.a,
  }));
}

function buildFrame(node) {
  const frame = figma.createFrame();
  frame.name = node.name;
  frame.x = node.x;
  frame.y = node.y;
  frame.resize(node.width, node.height);
  applyFills(frame, node.fills);
  if (typeof node.cornerRadius === "number") frame.cornerRadius = node.cornerRadius;
  if (typeof node.opacity === "number") frame.opacity = node.opacity;
  if (node.layoutMode && node.layoutMode !== "NONE") {
    frame.layoutMode = node.layoutMode;
    if (typeof node.itemSpacing === "number") frame.itemSpacing = node.itemSpacing;
    if (typeof node.paddingTop === "number") frame.paddingTop = node.paddingTop;
    if (typeof node.paddingRight === "number") frame.paddingRight = node.paddingRight;
    if (typeof node.paddingBottom === "number") frame.paddingBottom = node.paddingBottom;
    if (typeof node.paddingLeft === "number") frame.paddingLeft = node.paddingLeft;
  }
  if (node.effects && node.effects.length) {
    frame.effects = node.effects.map((e) => ({
      type: "DROP_SHADOW",
      color: { r: e.color.r, g: e.color.g, b: e.color.b, a: e.color.a },
      offset: e.offset,
      radius: e.radius,
      spread: e.spread,
      visible: true,
      blendMode: "NORMAL",
    }));
  }
  if (node.children) {
    for (const c of node.children) frame.appendChild(buildNode(c));
  }
  return frame;
}

function buildText(node) {
  const t = figma.createText();
  t.name = node.name;
  t.x = node.x;
  t.y = node.y;
  try {
    if (node.fontName) t.fontName = node.fontName;
  } catch { /* keep default */ }
  t.characters = node.characters || "";
  if (node.fontSize) t.fontSize = node.fontSize;
  if (node.lineHeight) t.lineHeight = node.lineHeight;
  if (node.letterSpacing) t.letterSpacing = node.letterSpacing;
  if (node.textAlignHorizontal) t.textAlignHorizontal = node.textAlignHorizontal;
  applyFills(t, node.fills);
  t.resize(Math.max(1, node.width), Math.max(1, node.height));
  return t;
}

function buildRect(node) {
  const r = figma.createRectangle();
  r.name = node.name;
  r.x = node.x;
  r.y = node.y;
  r.resize(Math.max(1, node.width), Math.max(1, node.height));
  applyFills(r, node.fills);
  if (typeof node.cornerRadius === "number") r.cornerRadius = node.cornerRadius;
  return r;
}
