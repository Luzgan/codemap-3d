import { describe, it, expect } from "vitest";
import { parseHunkHeaders } from "../src/git/diff-analyzer.js";

describe("parseHunkHeaders", () => {
  it("parses a single hunk header", () => {
    const diff = `@@ -10,3 +15,5 @@ function foo()`;
    const ranges = parseHunkHeaders(diff);
    expect(ranges).toEqual([{ startLine: 15, endLine: 19 }]);
  });

  it("parses multiple hunk headers", () => {
    const diff = [
      "diff --git a/file.ts b/file.ts",
      "@@ -1,3 +1,4 @@",
      " some context",
      "@@ -20,5 +21,8 @@ class Bar",
    ].join("\n");
    const ranges = parseHunkHeaders(diff);
    expect(ranges).toEqual([
      { startLine: 1, endLine: 4 },
      { startLine: 21, endLine: 28 },
    ]);
  });

  it("handles single-line additions (no count)", () => {
    const diff = `@@ -5,0 +6 @@ some context`;
    const ranges = parseHunkHeaders(diff);
    expect(ranges).toEqual([{ startLine: 6, endLine: 6 }]);
  });

  it("skips pure deletions (count = 0)", () => {
    const diff = `@@ -10,3 +9,0 @@`;
    const ranges = parseHunkHeaders(diff);
    expect(ranges).toEqual([]);
  });

  it("returns empty for no hunks", () => {
    const ranges = parseHunkHeaders("some random text\nno hunks here");
    expect(ranges).toEqual([]);
  });
});
