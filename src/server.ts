import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { scanDirectory } from "./utils/file-scanner.js";
import { getParserForFile, getSupportedLanguages } from "./parser/languages/index.js";
import { buildGraph } from "./core/graph-builder.js";
import { validateGitRepo, getChangedFiles } from "./git/diff-analyzer.js";
import { identifyChangedNodesByFile, computeBlastRadius } from "./core/blast-radius.js";
import { renderBlastHtml } from "./renderer/blast-html-renderer.js";
import type { ParsedFileData, CodeGraph } from "./core/types.js";

const execFileAsync = promisify(execFile);

function buildGraphFromDirectory(resolvedPath: string, includeFiles?: boolean): CodeGraph {
  const files = scanDirectory(resolvedPath);
  const parsedFiles: ParsedFileData[] = [];

  for (const file of files) {
    const parser = getParserForFile(file);
    if (!parser) continue;
    try {
      const source = fs.readFileSync(file, "utf-8");
      parsedFiles.push(parser.parse(source, file));
    } catch {
      // Skip unparseable files
    }
  }

  const graph = buildGraph(parsedFiles, resolvedPath);

  if (includeFiles === false) {
    graph.nodes = graph.nodes.filter((n) => n.kind !== "file");
    graph.edges = graph.edges.filter(
      (e) => !e.source.startsWith("file:") && !e.target.startsWith("file:"),
    );
  }

  return graph;
}

interface GraphSummary {
  files: number;
  classes: number;
  functions: number;
  call_edges: number;
  import_edges: number;
  total_nodes: number;
  languages: string[];
}

function graphSummary(graph: CodeGraph): GraphSummary {
  return {
    files: graph.nodes.filter((n) => n.kind === "file").length,
    classes: graph.nodes.filter((n) => n.kind === "class").length,
    functions: graph.nodes.filter((n) => n.kind === "function" || n.kind === "method").length,
    call_edges: graph.edges.filter((e) => e.kind === "calls").length,
    import_edges: graph.edges.filter((e) => e.kind === "imports").length,
    total_nodes: graph.nodes.length,
    languages: graph.metadata.languages,
  };
}

export function createServer(): McpServer {
  const server = new McpServer({
    name: "codemap-3d",
    version: "0.1.0",
  });

  server.tool(
    "generate_graph",
    "Parse a directory and generate a code structure graph with functions, classes, imports, and call relationships.",
    {
      directory: z
        .string()
        .describe("Absolute path to the directory to analyze"),
      include_files: z
        .boolean()
        .optional()
        .describe("Include file nodes in the graph (default: true)"),
    },
    async ({ directory, include_files }) => {
      const resolvedPath = path.resolve(directory);

      if (!fs.existsSync(resolvedPath)) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ error: `Path does not exist: ${resolvedPath}` }) }] };
      }

      const graph = buildGraphFromDirectory(resolvedPath, include_files);
      return { content: [{ type: "text" as const, text: JSON.stringify(graph, null, 2) }] };
    },
  );

  server.tool(
    "analyze_blast_radius",
    "Analyze the blast radius of git changes in a directory. Returns changed files, affected nodes with distances, and the full code graph — optimized for LLM consumption.",
    {
      directory: z
        .string()
        .describe("Absolute path to the git repository directory to analyze"),
      base_branch: z
        .string()
        .optional()
        .describe("Base branch to diff against (default: auto-detects main/master)"),
      max_distance: z
        .number()
        .min(1)
        .max(20)
        .optional()
        .describe("Maximum blast radius distance (default: 3)"),
      direction: z
        .enum(["incoming", "outgoing", "both"])
        .optional()
        .describe("Blast direction: incoming (callers), outgoing (callees), or both (default: incoming)"),
      include_files: z
        .boolean()
        .optional()
        .describe("Include file nodes in the graph (default: true)"),
    },
    async ({ directory, base_branch, max_distance, direction, include_files }) => {
      const resolvedPath = path.resolve(directory);

      if (!fs.existsSync(resolvedPath)) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ error: `Path does not exist: ${resolvedPath}` }) }] };
      }

      try {
        await validateGitRepo(resolvedPath);
      } catch {
        return { content: [{ type: "text" as const, text: JSON.stringify({ error: `${resolvedPath} is not inside a git repository` }) }] };
      }

      const graph = buildGraphFromDirectory(resolvedPath, include_files);
      const changedFiles = await getChangedFiles(resolvedPath, base_branch);

      if (changedFiles.length === 0) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ changed_files: [], affected_nodes: [], graph_summary: graphSummary(graph) }) }] };
      }

      const changedByFile = identifyChangedNodesByFile(graph, changedFiles);
      const allChangedIds = new Set<string>();
      for (const ids of Object.values(changedByFile)) {
        for (const id of ids) allChangedIds.add(id);
      }
      const blastData = computeBlastRadius(graph, allChangedIds);

      const maxDist = max_distance ?? 3;
      const dir = direction ?? "incoming";

      // Build directional adjacency for filtering
      const adjIncoming: Record<string, string[]> = {};
      const adjOutgoing: Record<string, string[]> = {};
      const adjParent: Record<string, string[]> = {};
      const adjChildren: Record<string, string[]> = {};

      for (const edge of graph.edges) {
        if (edge.kind === "contains") {
          if (!adjChildren[edge.source]) adjChildren[edge.source] = [];
          adjChildren[edge.source].push(edge.target);
          if (!adjParent[edge.target]) adjParent[edge.target] = [];
          adjParent[edge.target].push(edge.source);
        } else {
          if (!adjIncoming[edge.target]) adjIncoming[edge.target] = [];
          adjIncoming[edge.target].push(edge.source);
          if (!adjOutgoing[edge.source]) adjOutgoing[edge.source] = [];
          adjOutgoing[edge.source].push(edge.target);
        }
      }

      function getNeighbors(nodeId: string): string[] {
        const neighbors: string[] = [];
        if (dir === "incoming" || dir === "both") {
          neighbors.push(...(adjIncoming[nodeId] ?? []), ...(adjParent[nodeId] ?? []));
        }
        if (dir === "outgoing" || dir === "both") {
          neighbors.push(...(adjOutgoing[nodeId] ?? []), ...(adjChildren[nodeId] ?? []));
        }
        return neighbors;
      }

      // BFS with direction and distance cap
      const distances: Record<string, number> = {};
      const queue: string[] = [];
      for (const id of allChangedIds) { distances[id] = 0; queue.push(id); }
      let head = 0;
      while (head < queue.length) {
        const current = queue[head++];
        const dist = distances[current];
        if (dist >= maxDist) continue;
        for (const neighbor of getNeighbors(current)) {
          if (distances[neighbor] !== undefined) continue;
          distances[neighbor] = dist + 1;
          queue.push(neighbor);
        }
      }

      // Build output
      const nodeIndex = new Map(graph.nodes.map((n) => [n.id, n]));
      const affectedNodes = Object.entries(distances).map(([id, dist]) => {
        const node = nodeIndex.get(id);
        return {
          id,
          name: node?.name ?? id,
          kind: node?.kind ?? "unknown",
          file: node?.filePath ?? "",
          lines: node ? `${node.startLine}-${node.endLine}` : "",
          blast_distance: dist,
          is_changed: allChangedIds.has(id),
        };
      }).sort((a, b) => a.blast_distance - b.blast_distance);

      const result = {
        changed_files: changedFiles.map((f) => ({
          path: f.relativePath,
          changed_nodes: (changedByFile[f.relativePath] ?? []).map((id) => {
            const n = nodeIndex.get(id);
            return { id, name: n?.name ?? id, kind: n?.kind ?? "unknown" };
          }),
        })),
        blast_radius: {
          direction: dir,
          max_distance: maxDist,
          total_changed: allChangedIds.size,
          total_affected: affectedNodes.length,
        },
        affected_nodes: affectedNodes,
        graph_summary: graphSummary(graph),
      };

      return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
    },
  );

  server.tool(
    "visualize_blast_radius",
    "Analyze blast radius and open an interactive 3D visualization in the browser. Also returns the analysis as JSON.",
    {
      directory: z
        .string()
        .describe("Absolute path to the git repository directory to analyze"),
      base_branch: z
        .string()
        .optional()
        .describe("Base branch to diff against (default: auto-detects main/master)"),
      output_dir: z
        .string()
        .optional()
        .describe("Output directory for HTML (default: <directory>/codemap-blast)"),
      theme: z
        .enum(["clarity", "cyberpunk"])
        .optional()
        .describe("Visual theme (default: clarity)"),
      include_files: z
        .boolean()
        .optional()
        .describe("Include file nodes in the graph (default: true)"),
    },
    async ({ directory, base_branch, output_dir, theme, include_files }) => {
      const resolvedPath = path.resolve(directory);

      if (!fs.existsSync(resolvedPath)) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ error: `Path does not exist: ${resolvedPath}` }) }] };
      }

      try {
        await validateGitRepo(resolvedPath);
      } catch {
        return { content: [{ type: "text" as const, text: JSON.stringify({ error: `${resolvedPath} is not inside a git repository` }) }] };
      }

      const graph = buildGraphFromDirectory(resolvedPath, include_files);
      const changedFiles = await getChangedFiles(resolvedPath, base_branch);

      if (changedFiles.length === 0) {
        return { content: [{ type: "text" as const, text: JSON.stringify({ message: "No changes detected on the current branch.", graph_summary: graphSummary(graph) }) }] };
      }

      const changedByFile = identifyChangedNodesByFile(graph, changedFiles);
      const allChangedIds = new Set<string>();
      for (const ids of Object.values(changedByFile)) {
        for (const id of ids) allChangedIds.add(id);
      }
      const blastData = computeBlastRadius(graph, allChangedIds);

      const outDir = path.resolve(output_dir ?? path.join(resolvedPath, "codemap-blast"));
      renderBlastHtml(graph, blastData, changedByFile, outDir, { theme: theme ?? "clarity" });

      // Open in browser
      const indexPath = path.join(outDir, "index.html");
      const openCmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
      try {
        await execFileAsync(openCmd, [indexPath]);
      } catch {
        // Non-fatal — browser may not be available
      }

      const nodeIndex = new Map(graph.nodes.map((n) => [n.id, n]));
      const result = {
        message: "Blast radius visualization opened in browser.",
        output_path: outDir,
        changed_files: changedFiles.map((f) => f.relativePath),
        blast_radius: {
          total_changed: allChangedIds.size,
          total_affected: blastData.distanceMap.size,
          max_distance: blastData.maxDistance,
        },
        graph_summary: graphSummary(graph),
      };

      return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
    },
  );

  server.tool(
    "get_supported_languages",
    "List programming languages supported for code structure analysis.",
    {},
    async () => {
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(getSupportedLanguages(), null, 2),
          },
        ],
      };
    },
  );

  return server;
}

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
