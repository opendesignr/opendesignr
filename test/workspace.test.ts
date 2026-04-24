import { describe, expect, it } from "vitest";
import { slugifyProjectName } from "../src/workspace.js";

describe("workspace registry helpers", () => {
  it("slugifies project names for managed paths", () => {
    expect(slugifyProjectName("Launch Graphics")).toBe("launch-graphics");
    expect(slugifyProjectName("Client.Site v2")).toBe("client-site-v2");
  });

  it("rejects names that cannot produce a stable slug", () => {
    expect(() => slugifyProjectName("!!!")).toThrow(/invalid project name/);
  });
});
