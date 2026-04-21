import { describe, expect, it } from "vitest";
import {
  assertExportFormats,
  filterExportFormats,
  parseExportFormats,
  parseFigmaMode,
  parseReactStyle,
  parseResponsiveMode,
} from "../src/export/options.js";

describe("export option parsing", () => {
  it("parses comma-separated and repeated formats", () => {
    expect(parseExportFormats(["html,react", "png"])).toEqual(["html", "react", "png"]);
    expect(parseExportFormats(["html", "html"])).toEqual(["html"]);
    expect(parseExportFormats(undefined)).toEqual(["zip"]);
  });

  it("supports all and rejects unknown formats", () => {
    expect(parseExportFormats(["all"])).toContain("figma");
    expect(() => parseExportFormats(["bad"])).toThrow(/unknown format/);
    expect(() => assertExportFormats(["zip", "bad"])).toThrow(/unknown format/);
  });

  it("filters API formats with a fallback", () => {
    expect(filterExportFormats(["zip", "bad", "png"], ["agent"])).toEqual(["zip", "png"]);
    expect(filterExportFormats(["bad"], ["agent"])).toEqual(["agent"]);
  });

  it("validates mode options", () => {
    expect(parseReactStyle("tailwind")).toBe("tailwind");
    expect(parseFigmaMode("svg-fallback")).toBe("svg-fallback");
    expect(parseResponsiveMode("breakpoints")).toBe("breakpoints");
    expect(() => parseReactStyle("bad")).toThrow(/react-style/);
    expect(() => parseFigmaMode("bad")).toThrow(/figma-mode/);
    expect(() => parseResponsiveMode("bad")).toThrow(/responsive/);
  });
});
