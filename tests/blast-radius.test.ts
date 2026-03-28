import { describe, it, expect } from "vitest";
import { identifyChangedNodes, computeBlastRadius } from "../src/core/blast-radius.js";
import type { CodeGraph, ChangedFile } from "../src/core/types.js";

function makeGraph(
  nodes: Array<{ id: string; kind: string; filePath: string; startLine: number; endLine: number }>,
  edges: Array<{ source: string; target: string; kind: string }>,
): CodeGraph {
  return {
    nodes: nodes.map((n) => ({ ...n, name: n.id, kind: n.kind as "file" | "class" | "function" | "method" })),
    edges: edges.map((e) => ({ ...e, kind: e.kind as "calls" | "imports" | "contains" })),
    metadata: { rootDir: "/test", filesAnalyzed: 1, languages: ["javascript"], generatedAt: "" },
  };
}

describe("identifyChangedNodes", () => {
  it("marks file nodes as changed when file is in diff", () => {
    const graph = makeGraph(
      [{ id: "file:src/a.ts", kind: "file", filePath: "src/a.ts", startLine: 1, endLine: 100 }],
      [],
    );
    const changed: ChangedFile[] = [{ relativePath: "src/a.ts", lineRanges: [{ startLine: 5, endLine: 10 }] }];
    const result = identifyChangedNodes(graph, changed);
    expect(result.has("file:src/a.ts")).toBe(true);
  });

  it("marks function nodes when line ranges overlap", () => {
    const graph = makeGraph(
      [
        { id: "file:src/a.ts", kind: "file", filePath: "src/a.ts", startLine: 1, endLine: 100 },
        { id: "function:src/a.ts:foo", kind: "function", filePath: "src/a.ts", startLine: 10, endLine: 20 },
        { id: "function:src/a.ts:bar", kind: "function", filePath: "src/a.ts", startLine: 30, endLine: 40 },
      ],
      [],
    );
    const changed: ChangedFile[] = [{ relativePath: "src/a.ts", lineRanges: [{ startLine: 15, endLine: 18 }] }];
    const result = identifyChangedNodes(graph, changed);
    expect(result.has("function:src/a.ts:foo")).toBe(true);
    expect(result.has("function:src/a.ts:bar")).toBe(false);
  });

  it("does not mark nodes from unchanged files", () => {
    const graph = makeGraph(
      [{ id: "file:src/b.ts", kind: "file", filePath: "src/b.ts", startLine: 1, endLine: 50 }],
      [],
    );
    const changed: ChangedFile[] = [{ relativePath: "src/a.ts", lineRanges: [] }];
    const result = identifyChangedNodes(graph, changed);
    expect(result.size).toBe(0);
  });

  it("marks all nodes when no line ranges are provided", () => {
    const graph = makeGraph(
      [
        { id: "file:src/a.ts", kind: "file", filePath: "src/a.ts", startLine: 1, endLine: 100 },
        { id: "function:src/a.ts:foo", kind: "function", filePath: "src/a.ts", startLine: 10, endLine: 20 },
      ],
      [],
    );
    const changed: ChangedFile[] = [{ relativePath: "src/a.ts", lineRanges: [] }];
    const result = identifyChangedNodes(graph, changed);
    expect(result.has("file:src/a.ts")).toBe(true);
    expect(result.has("function:src/a.ts:foo")).toBe(true);
  });
});

describe("computeBlastRadius", () => {
  it("assigns distance 0 to changed nodes", () => {
    const graph = makeGraph(
      [{ id: "a", kind: "function", filePath: "a.ts", startLine: 1, endLine: 10 }],
      [],
    );
    const result = computeBlastRadius(graph, new Set(["a"]));
    expect(result.distanceMap.get("a")).toBe(0);
    expect(result.maxDistance).toBe(0);
  });

  it("computes BFS distances through edges", () => {
    const graph = makeGraph(
      [
        { id: "a", kind: "function", filePath: "a.ts", startLine: 1, endLine: 10 },
        { id: "b", kind: "function", filePath: "b.ts", startLine: 1, endLine: 10 },
        { id: "c", kind: "function", filePath: "c.ts", startLine: 1, endLine: 10 },
      ],
      [
        { source: "a", target: "b", kind: "calls" },
        { source: "b", target: "c", kind: "calls" },
      ],
    );
    const result = computeBlastRadius(graph, new Set(["a"]));
    expect(result.distanceMap.get("a")).toBe(0);
    expect(result.distanceMap.get("b")).toBe(1);
    expect(result.distanceMap.get("c")).toBe(2);
    expect(result.maxDistance).toBe(2);
  });

  it("handles multi-source BFS", () => {
    const graph = makeGraph(
      [
        { id: "a", kind: "function", filePath: "a.ts", startLine: 1, endLine: 10 },
        { id: "b", kind: "function", filePath: "b.ts", startLine: 1, endLine: 10 },
        { id: "c", kind: "function", filePath: "c.ts", startLine: 1, endLine: 10 },
      ],
      [
        { source: "a", target: "c", kind: "calls" },
        { source: "b", target: "c", kind: "calls" },
      ],
    );
    // Both a and b are changed; c is distance 1 from either
    const result = computeBlastRadius(graph, new Set(["a", "b"]));
    expect(result.distanceMap.get("a")).toBe(0);
    expect(result.distanceMap.get("b")).toBe(0);
    expect(result.distanceMap.get("c")).toBe(1);
    expect(result.maxDistance).toBe(1);
  });

  it("handles disconnected components", () => {
    const graph = makeGraph(
      [
        { id: "a", kind: "function", filePath: "a.ts", startLine: 1, endLine: 10 },
        { id: "b", kind: "function", filePath: "b.ts", startLine: 1, endLine: 10 },
      ],
      [],
    );
    const result = computeBlastRadius(graph, new Set(["a"]));
    expect(result.distanceMap.get("a")).toBe(0);
    expect(result.distanceMap.has("b")).toBe(false);
  });

  it("traverses edges bidirectionally", () => {
    const graph = makeGraph(
      [
        { id: "a", kind: "function", filePath: "a.ts", startLine: 1, endLine: 10 },
        { id: "b", kind: "function", filePath: "b.ts", startLine: 1, endLine: 10 },
      ],
      [{ source: "b", target: "a", kind: "calls" }],
    );
    // a is changed, b calls a — b should still be reachable at distance 1
    const result = computeBlastRadius(graph, new Set(["a"]));
    expect(result.distanceMap.get("b")).toBe(1);
  });
});
