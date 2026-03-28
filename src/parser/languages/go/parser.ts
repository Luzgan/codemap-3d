import Parser from "tree-sitter";
import Go from "tree-sitter-go";
import { BaseParser } from "../../base-parser.js";
import type {
  FunctionInfo,
  ClassInfo,
  ImportInfo,
} from "../../../core/types.js";
import { FUNCTION_TYPES, CLASS_TYPES, IMPORT_TYPES, CALL_TYPES } from "./node-types.js";

export class GoParser extends BaseParser {
  readonly language = "Go";
  readonly extensions = [".go"];

  protected getGrammar(): unknown {
    return Go;
  }

  protected getFunctionNodeTypes(): string[] {
    return [...FUNCTION_TYPES];
  }

  protected getClassNodeTypes(): string[] {
    return [...CLASS_TYPES];
  }

  protected getImportNodeTypes(): string[] {
    return [...IMPORT_TYPES];
  }

  protected getCallNodeTypes(): string[] {
    return [...CALL_TYPES];
  }

  protected extractFunctionInfo(node: Parser.SyntaxNode): FunctionInfo | null {
    if (node.type === "function_declaration") {
      const name = node.childForFieldName("name")?.text;
      if (!name) return null;

      return {
        name,
        startLine: node.startPosition.row + 1,
        endLine: node.endPosition.row + 1,
        parameters: this.extractParameters(node),
      };
    }

    if (node.type === "method_declaration") {
      const name = node.childForFieldName("name")?.text;
      if (!name) return null;

      const receiverType = this.extractReceiverType(node);

      return {
        name,
        startLine: node.startPosition.row + 1,
        endLine: node.endPosition.row + 1,
        parameters: this.extractParameters(node),
        className: receiverType ?? undefined,
      };
    }

    return null;
  }

  private extractReceiverType(node: Parser.SyntaxNode): string | null {
    const receiver = node.childForFieldName("receiver");
    if (!receiver) return null;

    // receiver is a parameter_list, e.g. (s *Server) or (s Server)
    for (let i = 0; i < receiver.childCount; i++) {
      const param = receiver.child(i);
      if (!param || param.type !== "parameter_declaration") continue;

      const typeNode = param.childForFieldName("type");
      if (!typeNode) continue;

      // Handle pointer receiver: *Server → Server
      if (typeNode.type === "pointer_type") {
        const inner = typeNode.namedChildren[0];
        return inner?.text ?? null;
      }

      // Handle value receiver: Server
      if (typeNode.type === "type_identifier") {
        return typeNode.text;
      }

      return typeNode.text;
    }

    return null;
  }

  private extractParameters(node: Parser.SyntaxNode): string[] {
    const params = node.childForFieldName("parameters");
    if (!params) return [];

    const result: string[] = [];
    for (let i = 0; i < params.childCount; i++) {
      const child = params.child(i);
      if (!child || child.type !== "parameter_declaration") continue;

      const nameNode = child.childForFieldName("name");
      if (nameNode) {
        result.push(nameNode.text);
      }
    }
    return result;
  }

  protected extractClassInfo(node: Parser.SyntaxNode): ClassInfo | null {
    // Go type_declaration contains one or more type_spec children
    // We look for type_spec with a struct_type
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);

      // Handle grouped type declarations: type ( ... )
      if (child?.type === "type_spec_list") {
        // Return info for the first struct found; remaining are handled
        // by the tree walker encountering each type_declaration
        for (let j = 0; j < child.childCount; j++) {
          const spec = child.child(j);
          if (spec?.type === "type_spec") {
            const info = this.extractTypeSpec(spec, node);
            if (info) return info;
          }
        }
      }

      if (child?.type === "type_spec") {
        return this.extractTypeSpec(child, node);
      }
    }

    return null;
  }

  private extractTypeSpec(
    spec: Parser.SyntaxNode,
    declNode: Parser.SyntaxNode,
  ): ClassInfo | null {
    const nameNode = spec.childForFieldName("name");
    const typeNode = spec.childForFieldName("type");
    if (!nameNode || !typeNode) return null;

    // Only treat struct types as classes
    if (typeNode.type !== "struct_type") return null;

    return {
      name: nameNode.text,
      startLine: declNode.startPosition.row + 1,
      endLine: declNode.endPosition.row + 1,
      methods: [],
    };
  }

  protected extractImportInfo(node: Parser.SyntaxNode): ImportInfo | null {
    // Single import: import "fmt" or import f "fmt"
    // Group import: import ( "fmt"\n "os" )
    // The tree-sitter-go grammar wraps each path in an import_spec node.

    const specs: Parser.SyntaxNode[] = [];
    this.collectImportSpecs(node, specs);

    // If there are multiple specs, we return the first one and handle
    // the rest by re-walking. However, since the base parser calls
    // extractImportInfo once per import_declaration node, we need to
    // emit multiple ImportInfo objects. The base parser only expects one,
    // so we override parse() behavior by returning the first and
    // stashing the rest.
    // Actually, let's override differently: return the first import and
    // queue extras. But that would require changing the base...
    //
    // Simpler approach: return only the first spec, and override the
    // main parse flow. But let's check if we can just handle it by
    // treating import_spec as the import node type instead.
    //
    // Let's just return the first spec for now and handle multiple
    // imports by also walking import_spec nodes.

    if (specs.length === 0) return null;

    // We'll return only the first. See overridden parse method below
    // for full multi-import handling.
    return this.importSpecToInfo(specs[0]);
  }

  private collectImportSpecs(
    node: Parser.SyntaxNode,
    out: Parser.SyntaxNode[],
  ): void {
    if (node.type === "import_spec") {
      out.push(node);
      return;
    }
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child) this.collectImportSpecs(child, out);
    }
  }

  private importSpecToInfo(spec: Parser.SyntaxNode): ImportInfo | null {
    const pathNode = spec.childForFieldName("path");
    if (!pathNode) return null;

    const source = pathNode.text.replace(/"/g, "");
    const nameNode = spec.childForFieldName("name");

    if (nameNode && nameNode.text === ".") {
      // Dot import: import . "fmt" — all symbols imported into scope
      return { source, symbols: ["."], isDefault: false, isNamespace: false };
    }

    if (nameNode) {
      // Aliased import: import f "fmt"
      return {
        source,
        symbols: [nameNode.text],
        isDefault: false,
        isNamespace: true,
      };
    }

    // Plain import: import "fmt" — package name is last segment of path
    const segments = source.split("/");
    const pkgName = segments[segments.length - 1];

    return {
      source,
      symbols: [pkgName],
      isDefault: false,
      isNamespace: true,
    };
  }

  /**
   * Override the base parse to properly handle grouped Go imports,
   * which produce a single import_declaration with multiple import_spec
   * children.
   */
  parse(sourceCode: string, filePath: string): import("../../../core/types.js").ParsedFileData {
    this.initParser();
    const tree = this.parser.parse(sourceCode);

    const functions: FunctionInfo[] = [];
    const classes: ClassInfo[] = [];
    const imports: ImportInfo[] = [];
    const callSites: import("../../../core/types.js").CallSiteInfo[] = [];

    const fnTypes = this.getFunctionNodeTypes();
    const classTypes = this.getClassNodeTypes();
    const importTypes = this.getImportNodeTypes();
    const callTypes = this.getCallNodeTypes();

    // First pass: collect functions, classes, and imports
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
        // Handle grouped imports: extract all import_spec nodes
        const specs: Parser.SyntaxNode[] = [];
        this.collectImportSpecs(node, specs);
        for (const spec of specs) {
          const info = this.importSpecToInfo(spec);
          if (info) imports.push(info);
        }
      }
    });

    // Assign methods to classes based on className (receiver type)
    for (const cls of classes) {
      for (const fn of functions) {
        if (fn.className === cls.name) {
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

  protected extractCallName(node: Parser.SyntaxNode): string | null {
    const fn = node.childForFieldName("function");
    if (!fn) return null;

    // Simple call: doSomething()
    if (fn.type === "identifier") return fn.text;

    // Member call: fmt.Println()
    if (fn.type === "selector_expression") {
      const field = fn.childForFieldName("field");
      return field?.text ?? null;
    }

    return null;
  }
}
