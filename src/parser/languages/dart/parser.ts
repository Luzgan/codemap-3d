import Parser from "tree-sitter";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { BaseParser } from "../../base-parser.js";
import type {
  FunctionInfo,
  ClassInfo,
  ImportInfo,
} from "../../../core/types.js";
import { FUNCTION_TYPES, CLASS_TYPES, IMPORT_TYPES, CALL_TYPES } from "./node-types.js";

function loadDartGrammar(): unknown {
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  const vendorDir = path.resolve(thisDir, "..", "..", "..", "..", "vendor", "tree-sitter-dart");
  const require = createRequire(import.meta.url);
  return require(vendorDir);
}

export class DartParser extends BaseParser {
  readonly language = "Dart";
  readonly extensions = [".dart"];

  protected getGrammar(): unknown {
    return loadDartGrammar();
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
    // Dart's tree-sitter uses function_signature / method_signature
    // which are not wrapper nodes — the function_body is a sibling
    const nameNode = this.findChildByType(node, "identifier");
    if (!nameNode) return null;

    const startLine = node.startPosition.row + 1;
    // The function body is typically the next sibling
    const nextSibling = node.nextSibling;
    const endLine =
      nextSibling && nextSibling.type === "function_body"
        ? nextSibling.endPosition.row + 1
        : node.endPosition.row + 1;

    return {
      name: nameNode.text,
      startLine,
      endLine,
      parameters: this.extractParameters(node),
    };
  }

  private extractParameters(node: Parser.SyntaxNode): string[] {
    const params = this.findChildByType(node, "formal_parameter_list");
    if (!params) return [];

    const result: string[] = [];
    this.walkNode(params, (child) => {
      if (
        child.type === "formal_parameter" ||
        child.type === "simple_formal_parameter" ||
        child.type === "field_formal_parameter"
      ) {
        const nameNode = this.findLastChildByType(child, "identifier");
        if (nameNode) result.push(nameNode.text);
      }
    });
    return result;
  }

  protected extractClassInfo(node: Parser.SyntaxNode): ClassInfo | null {
    const nameNode = this.findChildByType(node, "identifier");
    if (!nameNode) return null;

    return {
      name: nameNode.text,
      startLine: node.startPosition.row + 1,
      endLine: node.endPosition.row + 1,
      methods: [],
    };
  }

  protected extractImportInfo(node: Parser.SyntaxNode): ImportInfo | null {
    // import_or_export covers both import and export directives.
    // Only handle import (check for "import" keyword child).
    let hasImportKeyword = false;
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === "import" || child?.text === "import") {
        hasImportKeyword = true;
        break;
      }
    }
    if (!hasImportKeyword) return null;

    // The source is typically a string_literal or configurable_uri
    let source = "";
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (!child) continue;
      if (
        child.type === "configurable_uri" ||
        child.type === "string_literal" ||
        child.type === "uri"
      ) {
        source = child.text.replace(/['"]/g, "");
        break;
      }
    }

    if (!source) return null;

    // Extract "show" / "as" symbols if present
    const symbols: string[] = [];
    let isNamespace = false;

    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (!child) continue;
      if (child.text === "as") {
        isNamespace = true;
        const next = node.child(i + 1);
        if (next?.type === "identifier") {
          symbols.push(next.text);
        }
      }
    }

    return {
      source,
      symbols,
      isDefault: false,
      isNamespace,
    };
  }

  protected extractCallName(_node: Parser.SyntaxNode): string | null {
    // Dart call extraction is non-trivial due to tree-sitter grammar structure.
    // Returning null for v1 — CALL_TYPES is empty so this won't be reached.
    return null;
  }

  private findChildByType(
    node: Parser.SyntaxNode,
    type: string,
  ): Parser.SyntaxNode | null {
    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (child?.type === type) return child;
    }
    return null;
  }

  private findLastChildByType(
    node: Parser.SyntaxNode,
    type: string,
  ): Parser.SyntaxNode | null {
    for (let i = node.childCount - 1; i >= 0; i--) {
      const child = node.child(i);
      if (child?.type === type) return child;
    }
    return null;
  }
}
