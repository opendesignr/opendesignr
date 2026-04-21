import { describe, expect, it } from "vitest";
import { findOpeningLtByLoc, lineStartOffset, parseLoc } from "../src/source/loc.js";
import {
  findElementRange,
  findOpenStartByHint,
  findOpeningTagEnd,
} from "../src/source/jsx-scanner.js";
import {
  duplicateElement,
  insertElement,
  moveElement,
  readElement,
  removeElement,
  replaceElementText,
  wrapElement,
} from "../src/server/source-ops.js";
import {
  patchInlineStyle,
  patchInlineStyleForKey,
} from "../src/server/style-patch.js";

const SRC = `function Demo() {
  return (
    <Box>
      <Card>
        <Text>Hello world</Text>
        <Text>Nested</Text>
      </Card>
      <Card><Text>Second</Text></Card>
    </Box>
  );
}
`;

describe("source loc helpers", () => {
  it("parses file:line:col stamps with colons in file paths", () => {
    expect(parseLoc("boards/foo:bar.jsx:12:4")).toEqual({
      file: "boards/foo:bar.jsx",
      line: 12,
      col: 4,
    });
    expect(parseLoc("bad")).toBeNull();
  });

  it("locates opening tags with near-column tolerance", () => {
    expect(lineStartOffset(SRC, 4)).toBe(SRC.indexOf("      <Card>"));
    const loc = parseLoc("boards/demo.jsx:4:10");
    expect(loc).not.toBeNull();
    expect(findOpeningLtByLoc(SRC, loc!)).toBe(SRC.indexOf("<Card>"));
  });
});

describe("JSX scanner", () => {
  it("finds balanced element ranges", () => {
    const result = findElementRange(SRC, { text: "Hello world" });
    expect(result.reason).toBeUndefined();
    expect(result.range?.name).toBe("Text");
    expect(SRC.slice(result.range!.openStart, result.range!.closeEnd)).toBe(
      "<Text>Hello world</Text>",
    );
  });

  it("refuses ambiguous text hints", () => {
    const src = `<Box><Text>Repeat</Text><Text>Repeat</Text></Box>`;
    expect(findOpenStartByHint(src, { text: "Repeat" }).reason).toContain("appears 2");
  });

  it("respects expressions while finding opening tag ends", () => {
    const src = `<Box style={{ color: "red>", nested: { a: 1 } }}>x</Box>`;
    expect(src[findOpeningTagEnd(src, 0)]).toBe(">");
  });
});

describe("style patching", () => {
  it("inserts and de-duplicates inline style values", () => {
    const first = patchInlineStyle(`<Box>Hi</Box>`, { text: "Hi" }, { color: "red" });
    expect(first.changed).toBe(true);
    expect(first.patched).toContain("style={{ color: 'red' }}");

    const second = patchInlineStyle(first.patched, { text: "Hi" }, { color: "blue" });
    expect(second.patched).toContain("color: 'blue'");
    expect(second.patched).not.toContain("color: 'red'");
  });

  it("adds conditional spreads for keyed repeated elements", () => {
    const src = `<div key={p.n} style={{ transform: "rotate(0deg)" }}>01</div>`;
    const patched = patchInlineStyleForKey(src, { text: "01" }, { transform: "rotate(9deg)" }, "01");
    expect(patched.changed).toBe(true);
    expect(patched.patched).toContain("/*bw:ov(p.n,\"01\")*/");
    expect(patched.patched).toContain("((p.n) === \"01\"");
  });
});

describe("source operations", () => {
  it("reads, duplicates, wraps, and removes elements", () => {
    expect(readElement(SRC, { text: "Second" }).snippet).toBe("<Text>Second</Text>");
    expect(duplicateElement(SRC, { text: "Second" }).patched.match(/Second/g)).toHaveLength(2);
    expect(wrapElement(SRC, { text: "Second" }, "Group").patched).toContain("<Group>");
    expect(removeElement(SRC, { text: "Second" }).patched).not.toContain("Second");
  });

  it("moves and inserts elements around a destination", () => {
    const src = `<Box>
  <A>one</A>
  <B>two</B>
</Box>`;
    const moved = moveElement(src, { text: "one" }, { text: "two" }, "after").patched;
    expect(moved.indexOf("<B>two</B>")).toBeLessThan(moved.indexOf("<A>one</A>"));
    expect(moved.match(/<A>one<\/A>/g)).toHaveLength(1);
    expect(insertElement(src, { text: "two" }, "before", "<C />").patched).toBe(
      `<Box>
  <A>one</A>
  <C />
  <B>two</B>
</Box>`,
    );
  });

  it("replaces text but refuses nested markup", () => {
    expect(replaceElementText(`<Text>Old</Text>`, { text: "Old" }, "New").patched).toBe(
      `<Text>New</Text>`,
    );
    expect(
      replaceElementText(`<Text><b>Old</b></Text>`, { loc: "x.jsx:1:0" }, "New").changed,
    ).toBe(false);
  });
});
