// Server-side JSX source range utilities for direct-manipulation ops from
// the overview Controls panel (delete, duplicate, copy, paste, group).
//
// Strategy: prefer a `data-bw-loc` stamp ("file:line:col") from bw-runtime
// when the overview can supply one — it resolves uniquely even with
// duplicate text. Otherwise fall back to a text-hint regex and refuse
// ambiguous matches rather than guessing. Once the opening `<` is found,
// walk forward balancing open/close tags of the same component name to
// locate the matching close tag.

import {
  findElementRange,
  getLeadingIndent,
  type ElementRange,
  type RangeHint,
  type RangeResult,
} from "../source/jsx-scanner.js";

export { findElementRange };
export type { ElementRange, RangeHint, RangeResult };

export interface OpResult {
  patched: string;
  changed: boolean;
  reason?: string;
}

export function removeElement(src: string, hint: RangeHint): OpResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  // Eat whitespace + trailing newline so we don't leave blank lines behind.
  let cutStart = range.openStart;
  const { lineStart } = getLeadingIndent(src, range.openStart);
  const beforeLine = src.slice(lineStart, range.openStart);
  if (/^\s*$/.test(beforeLine)) cutStart = lineStart > 0 ? lineStart - 1 : 0;
  let cutEnd = range.closeEnd;
  if (src[cutEnd] === "\n" && cutStart > 0 && src[cutStart] === "\n") {
    // Already aligned — keep single newline separator.
  }
  return { patched: src.slice(0, cutStart) + src.slice(cutEnd), changed: true };
}

export function duplicateElement(src: string, hint: RangeHint): OpResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  const snippet = src.slice(range.openStart, range.closeEnd);
  const { indent } = getLeadingIndent(src, range.openStart);
  const inserted = "\n" + indent + snippet;
  return {
    patched: src.slice(0, range.closeEnd) + inserted + src.slice(range.closeEnd),
    changed: true,
  };
}

export interface ReadResult {
  snippet: string | null;
  reason?: string;
}

export function readElement(src: string, hint: RangeHint): ReadResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { snippet: null, reason };
  return { snippet: src.slice(range.openStart, range.closeEnd) };
}

export function pasteElement(
  src: string,
  hint: RangeHint,
  snippet: string,
): OpResult {
  if (!snippet || snippet.trim().length === 0) {
    return { patched: src, changed: false, reason: "empty clipboard" };
  }
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  const { indent } = getLeadingIndent(src, range.openStart);
  const inserted = "\n" + indent + snippet.trim();
  return {
    patched: src.slice(0, range.closeEnd) + inserted + src.slice(range.closeEnd),
    changed: true,
  };
}

export function wrapElement(
  src: string,
  hint: RangeHint,
  wrapperName: string,
): OpResult {
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(wrapperName)) {
    return { patched: src, changed: false, reason: "invalid wrapper name" };
  }
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  const { indent } = getLeadingIndent(src, range.openStart);
  const inner = src.slice(range.openStart, range.closeEnd);
  const wrapped = `<${wrapperName}>\n${indent}  ${inner}\n${indent}</${wrapperName}>`;
  return {
    patched: src.slice(0, range.openStart) + wrapped + src.slice(range.closeEnd),
    changed: true,
  };
}

// Move `srcHint`'s element next to `destHint`'s element. `position` controls
// whether it lands before/after the destination at the same nesting level, or
// inside it as the first/last child. Used by the Layers panel's drag-reorder
// and by the `set_layer_order` MCP tool; keeps the depth-balancing invariant
// by cutting the source range verbatim, splicing the destination, then
// inserting the snippet with the destination's indent.
export type MovePosition = "before" | "after" | "child-start" | "child-end";

export function moveElement(
  src: string,
  srcHint: RangeHint,
  destHint: RangeHint,
  position: MovePosition,
): OpResult {
  if (!position) return { patched: src, changed: false, reason: "position required" };
  const srcRange = findElementRange(src, srcHint);
  if (!srcRange.range) return { patched: src, changed: false, reason: srcRange.reason ?? "source not found" };
  const destRange = findElementRange(src, destHint);
  if (!destRange.range) return { patched: src, changed: false, reason: destRange.reason ?? "destination not found" };

  // Refuse overlapping ranges (moving an element into its own subtree, or
  // targeting the same element) rather than silently producing a corrupt file.
  const a = srcRange.range, b = destRange.range;
  const overlap = !(a.closeEnd <= b.openStart || b.closeEnd <= a.openStart);
  if (overlap) return { patched: src, changed: false, reason: "cannot move element into itself" };

  // child-start / child-end only make sense on a container. Self-closing
  // destination elements can't host children; reject clearly instead of
  // producing malformed output.
  if ((position === "child-start" || position === "child-end") && b.isSelfClosing) {
    return { patched: src, changed: false, reason: "cannot nest into a self-closing element" };
  }

  const snippet = src.slice(a.openStart, a.closeEnd);
  const { indent: destIndent } = getLeadingIndent(src, b.openStart);
  // Extra indent step for child-* so the nested element visually sits inside.
  const childIndent = destIndent + "  ";

  // Cut first, then splice — but cut/splice points are in different coordinate
  // spaces once we start editing. Easier: sort the two operations by offset
  // so the later one stays valid after the earlier one has shifted text.
  // The source range is always a full element (openStart..closeEnd); we can
  // compute the destination insertion offset up-front, then patch in order.

  let insertAt: number;
  let insertText: string;
  switch (position) {
    case "before":
      insertAt = b.openStart;
      insertText = snippet + "\n" + destIndent;
      break;
    case "after":
      insertAt = b.closeEnd;
      insertText = "\n" + destIndent + snippet;
      break;
    case "child-start":
      insertAt = b.openEnd + 1;
      insertText = "\n" + childIndent + snippet;
      break;
    case "child-end": {
      // Find the position just before the closing </Name> tag.
      const closeTagStart = src.lastIndexOf("</", b.closeEnd - 1);
      insertAt = closeTagStart === -1 ? b.openEnd + 1 : closeTagStart;
      insertText = "\n" + childIndent + snippet + "\n" + destIndent;
      break;
    }
  }

  // Apply the later edit first so the earlier offset stays valid.
  let patched = src;
  const srcStart = a.openStart;
  const srcEnd = a.closeEnd;
  if (insertAt >= srcEnd) {
    // Insert after source → cut source, then insert at adjusted offset.
    patched = patched.slice(0, srcStart) + patched.slice(srcEnd);
    const adjusted = insertAt - (srcEnd - srcStart);
    patched = patched.slice(0, adjusted) + insertText + patched.slice(adjusted);
  } else if (insertAt <= srcStart) {
    // Insert before source → splice in, then cut the (now shifted) source.
    patched = patched.slice(0, insertAt) + insertText + patched.slice(insertAt);
    const shifted = srcStart + insertText.length;
    patched = patched.slice(0, shifted) + patched.slice(shifted + (srcEnd - srcStart));
  } else {
    // Insert inside source range → would have been caught by overlap check.
    return { patched: src, changed: false, reason: "insertion point inside source range" };
  }

  return { patched, changed: true };
}

// Insert `snippet` (a JSX fragment) next to the destination element. `position`
// mirrors `moveElement`: before/after at the same depth, or child-start/child-end
// inside the destination. Used by the Components library drag-insert and by the
// `insert_component` MCP tool; the snippet is spliced verbatim with
// destination-matched indentation so the file stays well-formed.
export function insertElement(
  src: string,
  destHint: RangeHint,
  position: MovePosition,
  snippet: string,
): OpResult {
  if (!snippet || snippet.trim().length === 0) {
    return { patched: src, changed: false, reason: "empty snippet" };
  }
  const destRes = findElementRange(src, destHint);
  if (!destRes.range) {
    return { patched: src, changed: false, reason: destRes.reason ?? "destination not found" };
  }
  const b = destRes.range;
  if ((position === "child-start" || position === "child-end") && b.isSelfClosing) {
    return { patched: src, changed: false, reason: "cannot nest into a self-closing element" };
  }
  const { indent: destIndent } = getLeadingIndent(src, b.openStart);
  const childIndent = destIndent + "  ";
  const trimmed = snippet.trim();

  let insertAt: number;
  let insertText: string;
  switch (position) {
    case "before":
      insertAt = b.openStart;
      insertText = trimmed + "\n" + destIndent;
      break;
    case "after":
      insertAt = b.closeEnd;
      insertText = "\n" + destIndent + trimmed;
      break;
    case "child-start":
      insertAt = b.openEnd + 1;
      insertText = "\n" + childIndent + trimmed;
      break;
    case "child-end": {
      const closeTagStart = src.lastIndexOf("</", b.closeEnd - 1);
      insertAt = closeTagStart === -1 ? b.openEnd + 1 : closeTagStart;
      insertText = "\n" + childIndent + trimmed + "\n" + destIndent;
      break;
    }
  }
  return {
    patched: src.slice(0, insertAt) + insertText + src.slice(insertAt),
    changed: true,
  };
}

// Replace the text content (children) of a matched element with `newText`.
// Used by the Layers panel rename flow and inline text edit.
export function replaceElementText(
  src: string,
  hint: RangeHint,
  newText: string,
): OpResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  if (range.isSelfClosing) {
    return { patched: src, changed: false, reason: "self-closing element has no text children" };
  }
  // The children span sits between `>` at openEnd and the matching `</Name>`
  // start. Finding that start cleanly: scan backward from closeEnd for the
  // last `</`, which necessarily begins the close tag of `name`.
  const closeTagStart = src.lastIndexOf("</", range.closeEnd - 1);
  if (closeTagStart === -1 || closeTagStart <= range.openEnd) {
    return { patched: src, changed: false, reason: "couldn't locate close tag for text replace" };
  }
  const before = src.slice(0, range.openEnd + 1);
  const after = src.slice(closeTagStart);
  // Preserve leading/trailing whitespace strategy: if the original children
  // were just text (no child elements), do a flat replace. Refuse if there's
  // embedded JSX — safer than corrupting markup.
  const oldChildren = src.slice(range.openEnd + 1, closeTagStart);
  if (/<[A-Za-z]/.test(oldChildren)) {
    return { patched: src, changed: false, reason: "element contains nested markup — won't overwrite" };
  }
  // Escape JSX-reserved chars in newText ({ }); if the user literally wants
  // a brace they'll have to use the source, not this helper.
  const safe = newText.replace(/[{}]/g, (c) => `{'${c}'}`);
  return { patched: before + safe + after, changed: true };
}

// Replace all children of a matched element with a single <img /> tag.
// For self-closing HTML elements (lowercase name) we convert to a paired tag.
// Self-closing components (PascalCase) are rejected because their children
// handling is unpredictable.
export function replaceElementChildren(
  src: string,
  hint: RangeHint,
  imgSrc: string,
  imgAlt?: string,
): OpResult {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };

  const altAttr = imgAlt ? ` alt="${imgAlt.replace(/"/g, '&quot;')}"` : "";
  const imgTag = `<img src="${imgSrc.replace(/"/g, '&quot;')}"${altAttr} />`;

  if (range.isSelfClosing) {
    // Self-closing: decide whether it's an HTML element or a component.
    const isComponent = /^[A-Z]/.test(range.name);
    if (isComponent) {
      return {
        patched: src,
        changed: false,
        reason: `self-closing component <${range.name} /> cannot reliably host children — convert to a paired tag manually`,
      };
    }
    // HTML self-closing: convert to paired tag with the img as children.
    const openTag = src.slice(range.openStart, range.openEnd + 1);
    const paired = openTag.replace(/\s*\/>$/, ">") + imgTag + `</${range.name}>`;
    return {
      patched: src.slice(0, range.openStart) + paired + src.slice(range.closeEnd + 1),
      changed: true,
    };
  }

  const closeTagStart = src.lastIndexOf("</", range.closeEnd - 1);
  if (closeTagStart === -1 || closeTagStart <= range.openEnd) {
    return { patched: src, changed: false, reason: "couldn't locate close tag for children replace" };
  }

  const before = src.slice(0, range.openEnd + 1);
  const after = src.slice(closeTagStart);
  return { patched: before + imgTag + after, changed: true };
}

// Find an existing attribute span on the opening tag. Returns the offsets of
// the leading whitespace + name + (optional) value, ready to be cut/replaced.
// Returns null if the attribute is not present. Handles double/single quoted
// values and balanced `{...}` expressions; bare/boolean attributes have no
// `=` portion. The scan is bounded to the opening tag (openStart..openEnd).
function findAttributeSpan(
  src: string,
  openStart: number,
  openEnd: number,
  attrName: string,
): { start: number; end: number; hasValue: boolean } | null {
  const nameMatch = src.slice(openStart + 1).match(/^[A-Za-z][A-Za-z0-9_.-]*/);
  if (!nameMatch) return null;
  let i = openStart + 1 + nameMatch[0].length;
  while (i < openEnd) {
    while (i < openEnd && /\s/.test(src[i]!)) i++;
    if (i >= openEnd) break;
    if (src[i] === "/" || src[i] === ">") break;
    const attrStart = i;
    let lead = attrStart;
    while (lead > openStart + 1 && /\s/.test(src[lead - 1]!)) lead--;
    const nameRe = /[A-Za-z_][A-Za-z0-9_.:-]*/y;
    nameRe.lastIndex = i;
    const m = nameRe.exec(src);
    if (!m) {
      i++;
      continue;
    }
    const thisName = m[0];
    i = nameRe.lastIndex;
    let hasValue = false;
    if (src[i] === "=") {
      hasValue = true;
      i++;
      const q = src[i];
      if (q === '"' || q === "'") {
        i++;
        while (i < openEnd && src[i] !== q) i++;
        if (i < openEnd) i++;
      } else if (q === "{") {
        let depth = 1;
        i++;
        let inStr: string | null = null;
        let esc = false;
        while (i < openEnd && depth > 0) {
          const c = src[i]!;
          if (esc) {
            esc = false;
            i++;
            continue;
          }
          if (inStr) {
            if (c === "\\") esc = true;
            else if (c === inStr) inStr = null;
            i++;
            continue;
          }
          if (c === '"' || c === "'" || c === "`") inStr = c;
          else if (c === "{") depth++;
          else if (c === "}") depth--;
          i++;
        }
      } else {
        while (i < openEnd && !/[\s/>]/.test(src[i]!)) i++;
      }
    }
    if (thisName === attrName) {
      return { start: lead, end: i, hasValue };
    }
  }
  return null;
}

function escapeAttrValue(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

// Set, remove, or toggle an attribute on a JSX opening tag. Pass `value=true`
// for a bare boolean attribute (`data-bw-hidden`), `value=false|null` to
// remove, or a string for `name="escaped"`. Number values are stringified.
export function setElementAttr(
  src: string,
  hint: RangeHint,
  attrName: string,
  value: string | boolean | number | null,
): OpResult {
  if (!/^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(attrName)) {
    return { patched: src, changed: false, reason: "invalid attribute name" };
  }
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { patched: src, changed: false, reason };
  const existing = findAttributeSpan(src, range.openStart, range.openEnd, attrName);

  const remove = value === false || value === null;
  const isBoolean = value === true;
  const stringValue =
    typeof value === "number" ? String(value) : typeof value === "string" ? value : "";

  if (existing) {
    if (remove) {
      return {
        patched: src.slice(0, existing.start) + src.slice(existing.end),
        changed: true,
      };
    }
    const replacement = isBoolean
      ? " " + attrName
      : ` ${attrName}="${escapeAttrValue(stringValue)}"`;
    return {
      patched: src.slice(0, existing.start) + replacement + src.slice(existing.end),
      changed: true,
    };
  }

  if (remove) return { patched: src, changed: false, reason: "attribute already absent" };

  // Insert just before the closing `>` or `/>`. Strip trailing whitespace
  // before the close so repeated edits don't accrete `<div  attr="x" />`.
  const insertAt = range.isSelfClosing ? range.openEnd - 1 : range.openEnd;
  let cut = insertAt;
  while (cut > range.openStart && /\s/.test(src[cut - 1]!)) cut--;
  const insertion = isBoolean
    ? " " + attrName
    : ` ${attrName}="${escapeAttrValue(stringValue)}"`;
  const tail = range.isSelfClosing ? " />" : ">";
  return {
    patched: src.slice(0, cut) + insertion + tail + src.slice(insertAt + 1),
    changed: true,
  };
}

// Read an attribute's value from an opening tag. Returns null if absent.
// Used by the source-mutations route to enforce locks.
export function readElementAttr(
  src: string,
  hint: RangeHint,
  attrName: string,
): { present: boolean; value: string | null; reason?: string } {
  const { range, reason } = findElementRange(src, hint);
  if (!range) return { present: false, value: null, reason };
  const existing = findAttributeSpan(src, range.openStart, range.openEnd, attrName);
  if (!existing) return { present: false, value: null };
  if (!existing.hasValue) return { present: true, value: null };
  const span = src.slice(existing.start, existing.end);
  const eq = span.indexOf("=");
  if (eq === -1) return { present: true, value: null };
  let raw = span.slice(eq + 1).trim();
  if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
    raw = raw.slice(1, -1);
  }
  return { present: true, value: raw };
}
