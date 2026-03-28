import Parser from "tree-sitter";
import Java from "tree-sitter-java";
import { BaseParser } from "../../base-parser.js";
import type {
  FunctionInfo,
  ClassInfo,
  ImportInfo,
} from "../../../core/types.js";
import { FUNCTION_TYPES, CLASS_TYPES, IMPORT_TYPES, CALL_TYPES } from "./node-types.js";

export class JavaParser extends BaseParser {
  readonly language = "Java";
  readonly extensions = [".java"];

  protected getGrammar(): unknown {
    return Java;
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
    let name: string;

    if (node.type === "constructor_declaration") {
      name = node.childForFieldName("name")?.text ?? "<anonymous>";
    } else {
      // method_declaration
      name = node.childForFieldName("name")?.text ?? "<anonymous>";
    }

    if (!name || name === "<anonymous>") return null;

    return {
      name,
      startLine: node.startPosition.row + 1,
      endLine: node.endPosition.row + 1,
      parameters: this.extractParameters(node),
    };
  }

  private extractParameters(node: Parser.SyntaxNode): string[] {
    const params = node.childForFieldName("parameters");
    if (!params) return [];

    const result: string[] = [];
    for (let i = 0; i < params.childCount; i++) {
      const child = params.child(i);
      if (!child) continue;

      // formal_parameter or spread_parameter
      if (
        child.type === "formal_parameter" ||
        child.type === "spread_parameter"
      ) {
        const nameNode = child.childForFieldName("name");
        if (nameNode) {
          result.push(nameNode.text);
        }
      }
    }
    return result;
  }

  protected extractClassInfo(node: Parser.SyntaxNode): ClassInfo | null {
    const nameNode = node.childForFieldName("name");
    if (!nameNode) return null;

    return {
      name: nameNode.text,
      startLine: node.startPosition.row + 1,
      endLine: node.endPosition.row + 1,
      methods: [],
    };
  }

  protected extractImportInfo(node: Parser.SyntaxNode): ImportInfo | null {
    // Java import_declaration has the full path as a scoped_identifier or
    // identifier child, possibly ending with asterisk_import (wildcard).
    //
    // Examples in tree-sitter-java AST:
    //   import java.util.List;      → scoped_identifier "java.util.List"
    //   import java.util.*;          → scoped_identifier "java.util" + asterisk
    //   import static java.util.Collections.sort; → similar with "static"

    const text = node.text;

    // Detect wildcard (namespace) imports: import pkg.*;
    const isNamespace = text.includes(".*");

    // Strip the import keyword, optional "static", trailing semicolon
    let path = text
      .replace(/^import\s+/, "")
      .replace(/^static\s+/, "")
      .replace(/;\s*$/, "")
      .replace(/\.\*$/, "")
      .trim();

    if (!path) return null;

    const source = path;
    const symbols: string[] = [];
    const isDefault = false;

    if (!isNamespace) {
      // Extract the simple name (last segment) as the imported symbol
      const lastDot = path.lastIndexOf(".");
      const simpleName = lastDot >= 0 ? path.substring(lastDot + 1) : path;
      symbols.push(simpleName);
    }

    return { source, symbols, isDefault, isNamespace };
  }

  protected extractCallName(node: Parser.SyntaxNode): string | null {
    // method_invocation in tree-sitter-java has a "name" field for the method
    // being called, and optionally an "object" field for the receiver.
    //
    // list.add(item)         → name: "add"
    // System.out.println()   → name: "println"
    // doSomething()          → name: "doSomething"

    const nameNode = node.childForFieldName("name");
    return nameNode?.text ?? null;
  }
}
