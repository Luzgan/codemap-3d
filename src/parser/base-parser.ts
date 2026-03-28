import Parser from "tree-sitter";
import type {
  ParsedFileData,
  FunctionInfo,
  ClassInfo,
  ImportInfo,
  CallSiteInfo,
} from "../core/types.js";

export abstract class BaseParser {
  abstract readonly language: string;
  abstract readonly extensions: string[];

  protected parser: Parser;

  protected abstract getGrammar(): unknown;
  protected abstract getFunctionNodeTypes(): string[];
  protected abstract getClassNodeTypes(): string[];
  protected abstract getImportNodeTypes(): string[];
  protected abstract getCallNodeTypes(): string[];

  protected abstract extractFunctionInfo(
    node: Parser.SyntaxNode,
  ): FunctionInfo | null;
  protected abstract extractClassInfo(
    node: Parser.SyntaxNode,
  ): ClassInfo | null;
  protected abstract extractImportInfo(
    node: Parser.SyntaxNode,
  ): ImportInfo | null;
  protected abstract extractCallName(
    node: Parser.SyntaxNode,
  ): string | null;

  constructor() {
    this.parser = new Parser();
  }

  protected initParser(): void {
    this.parser.setLanguage(this.getGrammar() as any);
  }

  parse(sourceCode: string, filePath: string): ParsedFileData {
    this.initParser();
    const tree = this.parser.parse(sourceCode);

    const functions: FunctionInfo[] = [];
    const classes: ClassInfo[] = [];
    const imports: ImportInfo[] = [];
    const callSites: CallSiteInfo[] = [];

    const fnTypes = this.getFunctionNodeTypes();
    const classTypes = this.getClassNodeTypes();
    const importTypes = this.getImportNodeTypes();
    const callTypes = this.getCallNodeTypes();

    // First pass: collect functions and classes
    this.walkNode(tree.rootNode, (node) => {
      if (fnTypes.includes(node.type)) {
        const info = this.extractFunctionInfo(node);
        if (info) functions.push(info);
      }
      if (classTypes.includes(node.type)) {
        const info = this.extractClassInfo(node);
        if (info) classes.push(info);
      }
      if (importTypes.includes(node.type)) {
        const info = this.extractImportInfo(node);
        if (info) imports.push(info);
      }
    });

    // Assign methods to classes based on line ranges
    for (const cls of classes) {
      for (const fn of functions) {
        if (
          fn.startLine >= cls.startLine &&
          fn.endLine <= cls.endLine &&
          !fn.className
        ) {
          fn.className = cls.name;
          if (!cls.methods.includes(fn.name)) {
            cls.methods.push(fn.name);
          }
        }
      }
    }

    // Second pass: collect call sites within functions
    for (const fn of functions) {
      this.walkNode(tree.rootNode, (node) => {
        if (callTypes.includes(node.type)) {
          const line = node.startPosition.row + 1;
          if (line >= fn.startLine && line <= fn.endLine) {
            const calleeName = this.extractCallName(node);
            if (calleeName) {
              callSites.push({
                callerName: fn.className
                  ? `${fn.className}.${fn.name}`
                  : fn.name,
                calleeName,
                line,
              });
            }
          }
        }
      });
    }

    return {
      filePath,
      language: this.language,
      functions,
      classes,
      imports,
      callSites,
    };
  }

  protected walkNode(
    node: Parser.SyntaxNode,
    callback: (node: Parser.SyntaxNode) => void,
  ): void {
    callback(node);
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child) this.walkNode(child, callback);
    }
  }
}
