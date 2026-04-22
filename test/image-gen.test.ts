import { describe, expect, it } from "vitest";
import {
  parseNvidiaImageResponse,
  pickNearestSize,
} from "../src/server/image-gen.js";
import { replaceElementChildren } from "../src/server/source-ops.js";

describe("image-gen service", () => {
  it("parses artifacts[0].base64 responses", () => {
    const buf = parseNvidiaImageResponse({
      artifacts: [{ base64: "aGVsbG8=" }],
    });
    expect(buf.toString()).toBe("hello");
  });

  it("parses data[0].b64_json responses", () => {
    const buf = parseNvidiaImageResponse({
      data: [{ b64_json: "d29ybGQ=" }],
    });
    expect(buf.toString()).toBe("world");
  });

  it("throws on invalid responses", () => {
    expect(() => parseNvidiaImageResponse(null)).toThrow(
      "invalid NVIDIA response",
    );
    expect(() => parseNvidiaImageResponse({})).toThrow(
      "no base64 payload found",
    );
    expect(() => parseNvidiaImageResponse({ artifacts: [] })).toThrow(
      "no base64 payload found",
    );
  });

  it("picks nearest supported size by aspect ratio", () => {
    expect(pickNearestSize(1024, 1024)).toEqual({ width: 1024, height: 1024 });
    expect(pickNearestSize(1200, 600)).toEqual({ width: 1280, height: 720 });
    expect(pickNearestSize(600, 1200)).toEqual({ width: 720, height: 1280 });
    expect(pickNearestSize(800, 600)).toEqual({ width: 1024, height: 768 });
    expect(pickNearestSize(600, 800)).toEqual({ width: 768, height: 1024 });
  });
});

describe("replaceElementChildren for content placement", () => {
  it("replaces children with an <img> in a paired tag", () => {
    const src = `<Box>Old content</Box>`;
    const res = replaceElementChildren(src, { text: "Old content" }, "/boards/assets/_generated/test.png", "alt text");
    expect(res.changed).toBe(true);
    expect(res.patched).toBe(`<Box><img src="/boards/assets/_generated/test.png" alt="alt text" /></Box>`);
  });

  it("converts self-closing HTML element to paired tag", () => {
    const src = `<div />`;
    const res = replaceElementChildren(src, { loc: "x.jsx:1:0" }, "/a.png");
    expect(res.changed).toBe(true);
    expect(res.patched).toBe(`<div><img src="/a.png" /></div>`);
  });

  it("rejects self-closing component targets", () => {
    const src = `<Box />`;
    const res = replaceElementChildren(src, { loc: "x.jsx:1:0" }, "/a.png");
    expect(res.changed).toBe(false);
    expect(res.reason).toContain("self-closing component");
  });

  it("escapes quotes in src and alt", () => {
    const src = `<Box>Hello</Box>`;
    const res = replaceElementChildren(src, { text: "Hello" }, '/a"b.png', 'c"d');
    expect(res.patched).toContain('src="/a&quot;b.png"');
    expect(res.patched).toContain('alt="c&quot;d"');
  });
});
