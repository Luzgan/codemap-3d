export type GraphNodeKind = "function" | "class" | "file" | "method";

export interface GraphNode {
  id: string;
  name: string;
  kind: GraphNodeKind;
  filePath: string;
  startLine: number;
  endLine: number;
  /** For methods: the parent class name */
  parentClass?: string;
  /** Parameters for functions/methods */
  parameters?: string[];
}

export type GraphEdgeKind = "calls" | "imports" | "contains";

export interface GraphEdge {
  source: string;
  target: string;
  kind: GraphEdgeKind;
}

export interface CodeGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  metadata: {
    rootDir: string;
    filesAnalyzed: number;
    languages: string[];
    generatedAt: string;
  };
}

export interface ParsedFileData {
  filePath: string;
  language: string;
  functions: FunctionInfo[];
  classes: ClassInfo[];
  imports: ImportInfo[];
  callSites: CallSiteInfo[];
}

export interface FunctionInfo {
  name: string;
  startLine: number;
  endLine: number;
  parameters: string[];
  /** If this function is a method, name of the containing class */
  className?: string;
}

export interface ClassInfo {
  name: string;
  startLine: number;
  endLine: number;
  methods: string[];
}

export interface ImportInfo {
  source: string;
  symbols: string[];
  isDefault: boolean;
  isNamespace: boolean;
}

export interface CallSiteInfo {
  /** Name of the function/method containing this call */
  callerName: string;
  /** Name of the function/method being called */
  calleeName: string;
  line: number;
}

export interface LanguageInfo {
  name: string;
  extensions: string[];
}

export interface LineRange {
  startLine: number;
  endLine: number;
}

export interface ChangedFile {
  relativePath: string;
  lineRanges: LineRange[];
}

export interface BlastRadiusData {
  changedNodeIds: Set<string>;
  distanceMap: Map<string, number>;
  maxDistance: number;
}
