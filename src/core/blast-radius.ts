import type {
  CodeGraph,
  ChangedFile,
  BlastRadiusData,
} from "./types.js";

export function identifyChangedNodes(
  graph: CodeGraph,
  changedFiles: ChangedFile[],
): Set<string> {
  const grouped = identifyChangedNodesByFile(graph, changedFiles);
  const allIds = new Set<string>();
  for (const ids of Object.values(grouped)) {
    for (const id of ids) allIds.add(id);
  }
  return allIds;
}

export interface ChangedNodesByFile {
  [filePath: string]: string[];
}

export function identifyChangedNodesByFile(
  graph: CodeGraph,
  changedFiles: ChangedFile[],
): ChangedNodesByFile {
  const result: ChangedNodesByFile = {};
  const fileMap = new Map(changedFiles.map((f) => [f.relativePath, f]));

  for (const changed of changedFiles) {
    result[changed.relativePath] = [];
  }

  for (const node of graph.nodes) {
    const changed = fileMap.get(node.filePath);
    if (!changed) continue;

    // File nodes are always marked changed if the file was modified
    if (node.kind === "file") {
      result[changed.relativePath].push(node.id);
      continue;
    }

    // For functions/classes/methods, check line range overlap
    if (changed.lineRanges.length === 0) {
      // No specific line info — mark all nodes in the file as changed
      result[changed.relativePath].push(node.id);
      continue;
    }

    for (const range of changed.lineRanges) {
      if (node.startLine <= range.endLine && range.startLine <= node.endLine) {
        result[changed.relativePath].push(node.id);
        break;
      }
    }
  }

  return result;
}

export function computeBlastRadius(
  graph: CodeGraph,
  changedNodeIds: Set<string>,
): BlastRadiusData {
  const adjacency = buildAdjacencyList(graph);
  const distanceMap = new Map<string, number>();
  const queue: string[] = [];

  // Seed BFS with all changed nodes at distance 0
  for (const nodeId of changedNodeIds) {
    distanceMap.set(nodeId, 0);
    queue.push(nodeId);
  }

  let head = 0;
  let maxDistance = 0;

  while (head < queue.length) {
    const current = queue[head++];
    const currentDistance = distanceMap.get(current)!;
    const neighbors = adjacency.get(current);
    if (!neighbors) continue;

    for (const neighbor of neighbors) {
      if (distanceMap.has(neighbor)) continue;

      const nextDistance = currentDistance + 1;
      distanceMap.set(neighbor, nextDistance);
      if (nextDistance > maxDistance) maxDistance = nextDistance;
      queue.push(neighbor);
    }
  }

  return { changedNodeIds, distanceMap, maxDistance };
}

function buildAdjacencyList(graph: CodeGraph): Map<string, Set<string>> {
  const adjacency = new Map<string, Set<string>>();

  const addEdge = (a: string, b: string): void => {
    if (!adjacency.has(a)) adjacency.set(a, new Set());
    if (!adjacency.has(b)) adjacency.set(b, new Set());
    adjacency.get(a)!.add(b);
    adjacency.get(b)!.add(a);
  };

  for (const edge of graph.edges) {
    addEdge(edge.source, edge.target);
  }

  return adjacency;
}
