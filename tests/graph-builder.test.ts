import { describe, it, expect } from "vitest";
import { buildGraph } from "../src/core/graph-builder.js";
import type { ParsedFileData } from "../src/core/types.js";

describe("buildGraph", () => {
  it("creates nodes for files, functions, and classes", () => {
    const parsed: ParsedFileData[] = [
      {
        filePath: "/root/src/index.ts",
        language: "TypeScript",
        functions: [
          { name: "main", startLine: 1, endLine: 10, parameters: [] },
          {
            name: "helper",
            startLine: 12,
            endLine: 20,
            parameters: ["x"],
          },
        ],
        classes: [],
        imports: [],
        callSites: [],
      },
    ];

    const graph = buildGraph(parsed, "/root");

    expect(graph.nodes).toHaveLength(3); // 1 file + 2 functions
    expect(graph.nodes.find((n) => n.kind === "file")).toBeDefined();
    expect(graph.nodes.filter((n) => n.kind === "function")).toHaveLength(2);
    expect(graph.metadata.filesAnalyzed).toBe(1);
    expect(graph.metadata.languages).toContain("TypeScript");
  });

  it("creates containment edges from file to functions", () => {
    const parsed: ParsedFileData[] = [
      {
        filePath: "/root/src/utils.ts",
        language: "TypeScript",
        functions: [
          { name: "format", startLine: 1, endLine: 5, parameters: [] },
        ],
        classes: [],
        imports: [],
        callSites: [],
      },
    ];

    const graph = buildGraph(parsed, "/root");

    const containsEdges = graph.edges.filter((e) => e.kind === "contains");
    expect(containsEdges).toHaveLength(1);
    expect(containsEdges[0].source).toContain("file:");
    expect(containsEdges[0].target).toContain("function:");
  });

  it("creates class nodes with method containment", () => {
    const parsed: ParsedFileData[] = [
      {
        filePath: "/root/src/service.ts",
        language: "TypeScript",
        functions: [
          {
            name: "getData",
            startLine: 3,
            endLine: 8,
            parameters: ["id"],
            className: "Service",
          },
        ],
        classes: [
          {
            name: "Service",
            startLine: 1,
            endLine: 10,
            methods: ["getData"],
          },
        ],
        imports: [],
        callSites: [],
      },
    ];

    const graph = buildGraph(parsed, "/root");

    const classNode = graph.nodes.find((n) => n.kind === "class");
    expect(classNode).toBeDefined();
    expect(classNode!.name).toBe("Service");

    const methodNode = graph.nodes.find((n) => n.kind === "method");
    expect(methodNode).toBeDefined();
    expect(methodNode!.name).toBe("getData");

    // class → method containment
    const classToMethod = graph.edges.find(
      (e) => e.source.includes("class:") && e.target.includes("method:"),
    );
    expect(classToMethod).toBeDefined();
    expect(classToMethod!.kind).toBe("contains");
  });

  it("resolves call edges within the same file", () => {
    const parsed: ParsedFileData[] = [
      {
        filePath: "/root/src/app.ts",
        language: "TypeScript",
        functions: [
          { name: "main", startLine: 1, endLine: 5, parameters: [] },
          { name: "init", startLine: 7, endLine: 12, parameters: [] },
        ],
        classes: [],
        imports: [],
        callSites: [
          { callerName: "main", calleeName: "init", line: 3 },
        ],
      },
    ];

    const graph = buildGraph(parsed, "/root");

    const callEdges = graph.edges.filter((e) => e.kind === "calls");
    expect(callEdges).toHaveLength(1);
    expect(callEdges[0].source).toContain("main");
    expect(callEdges[0].target).toContain("init");
  });

  it("deduplicates edges", () => {
    const parsed: ParsedFileData[] = [
      {
        filePath: "/root/src/app.ts",
        language: "TypeScript",
        functions: [
          { name: "process", startLine: 1, endLine: 10, parameters: [] },
          { name: "validate", startLine: 12, endLine: 20, parameters: [] },
        ],
        classes: [],
        imports: [],
        callSites: [
          { callerName: "process", calleeName: "validate", line: 3 },
          { callerName: "process", calleeName: "validate", line: 5 },
        ],
      },
    ];

    const graph = buildGraph(parsed, "/root");

    const callEdges = graph.edges.filter((e) => e.kind === "calls");
    expect(callEdges).toHaveLength(1);
  });
});
