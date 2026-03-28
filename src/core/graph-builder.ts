import path from "node:path";
import type {
  CodeGraph,
  GraphNode,
  GraphEdge,
  ParsedFileData,
} from "./types.js";

export function buildGraph(
  parsedFiles: ParsedFileData[],
  rootDir: string,
): CodeGraph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const nodeIds = new Set<string>();

  const languages = new Set<string>();

  for (const file of parsedFiles) {
    languages.add(file.language);
    const relPath = path.relative(rootDir, file.filePath);

    // File node
    const fileId = `file:${relPath}`;
    if (!nodeIds.has(fileId)) {
      nodes.push({
        id: fileId,
        name: path.basename(file.filePath),
        kind: "file",
        filePath: relPath,
        startLine: 1,
        endLine: 0,
      });
      nodeIds.add(fileId);
    }

    // Class nodes
    for (const cls of file.classes) {
      const classId = `class:${relPath}:${cls.name}`;
      if (!nodeIds.has(classId)) {
        nodes.push({
          id: classId,
          name: cls.name,
          kind: "class",
          filePath: relPath,
          startLine: cls.startLine,
          endLine: cls.endLine,
        });
        nodeIds.add(classId);
        edges.push({
          source: fileId,
          target: classId,
          kind: "contains",
        });
      }
    }

    // Function/method nodes
    for (const fn of file.functions) {
      const fnId = fn.className
        ? `method:${relPath}:${fn.className}.${fn.name}`
        : `function:${relPath}:${fn.name}`;

      if (!nodeIds.has(fnId)) {
        nodes.push({
          id: fnId,
          name: fn.name,
          kind: fn.className ? "method" : "function",
          filePath: relPath,
          startLine: fn.startLine,
          endLine: fn.endLine,
          parentClass: fn.className,
          parameters: fn.parameters,
        });
        nodeIds.add(fnId);

        // Containment edge
        if (fn.className) {
          const classId = `class:${relPath}:${fn.className}`;
          if (nodeIds.has(classId)) {
            edges.push({
              source: classId,
              target: fnId,
              kind: "contains",
            });
          }
        } else {
          edges.push({
            source: fileId,
            target: fnId,
            kind: "contains",
          });
        }
      }
    }

    // Import edges
    for (const imp of file.imports) {
      // Resolve relative imports to file nodes
      if (imp.source.startsWith(".")) {
        const importedRelPath = resolveImportPath(relPath, imp.source);
        const importedFileId = `file:${importedRelPath}`;
        // Only add edge if target file exists in our graph
        if (nodeIds.has(importedFileId)) {
          edges.push({
            source: fileId,
            target: importedFileId,
            kind: "imports",
          });
        }
      }
    }
  }

  // Resolve call edges
  const functionIndex = buildFunctionIndex(parsedFiles, rootDir);

  for (const file of parsedFiles) {
    const relPath = path.relative(rootDir, file.filePath);

    for (const call of file.callSites) {
      const callerId = resolveFunctionId(relPath, call.callerName);
      if (!nodeIds.has(callerId)) continue;

      // Try to resolve callee
      const calleeId = resolveCallTarget(
        call.calleeName,
        relPath,
        functionIndex,
        nodeIds,
      );
      if (calleeId && callerId !== calleeId) {
        edges.push({
          source: callerId,
          target: calleeId,
          kind: "calls",
        });
      }
    }
  }

  // Deduplicate edges
  const uniqueEdges = deduplicateEdges(edges);

  return {
    nodes,
    edges: uniqueEdges,
    metadata: {
      rootDir,
      filesAnalyzed: parsedFiles.length,
      languages: [...languages],
      generatedAt: new Date().toISOString(),
    },
  };
}

function resolveFunctionId(relPath: string, name: string): string {
  if (name.includes(".")) {
    return `method:${relPath}:${name}`;
  }
  return `function:${relPath}:${name}`;
}

interface FunctionIndex {
  /** function name → list of full node IDs */
  byName: Map<string, string[]>;
}

function buildFunctionIndex(
  parsedFiles: ParsedFileData[],
  rootDir: string,
): FunctionIndex {
  const byName = new Map<string, string[]>();

  for (const file of parsedFiles) {
    const relPath = path.relative(rootDir, file.filePath);
    for (const fn of file.functions) {
      const id = fn.className
        ? `method:${relPath}:${fn.className}.${fn.name}`
        : `function:${relPath}:${fn.name}`;

      const existing = byName.get(fn.name) ?? [];
      existing.push(id);
      byName.set(fn.name, existing);
    }
  }

  return { byName };
}

function resolveCallTarget(
  calleeName: string,
  callerFile: string,
  index: FunctionIndex,
  nodeIds: Set<string>,
): string | null {
  // Direct match by name
  const candidates = index.byName.get(calleeName);
  if (!candidates || candidates.length === 0) return null;

  // Prefer same-file match
  const sameFile = candidates.find(
    (id) => id.includes(callerFile) && nodeIds.has(id),
  );
  if (sameFile) return sameFile;

  // Fall back to first valid match
  return candidates.find((id) => nodeIds.has(id)) ?? null;
}

function resolveImportPath(currentFile: string, importSource: string): string {
  const dir = path.dirname(currentFile);
  let resolved = path.join(dir, importSource);

  // Try common extensions
  const extensions = [".ts", ".tsx", ".js", ".jsx", ".mjs"];
  for (const ext of extensions) {
    if (resolved.endsWith(ext)) return resolved;
  }

  // Try adding extensions
  for (const ext of extensions) {
    const candidate = resolved + ext;
    // We don't check filesystem here — just normalize the path
    return candidate;
  }

  return resolved;
}

function deduplicateEdges(edges: GraphEdge[]): GraphEdge[] {
  const seen = new Set<string>();
  return edges.filter((edge) => {
    const key = `${edge.source}→${edge.target}:${edge.kind}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
