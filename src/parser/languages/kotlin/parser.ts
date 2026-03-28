import Parser from "tree-sitter";
import KotlinLanguage from "tree-sitter-kotlin";
import { BaseParser } from "../../base-parser.js";
import type {
  FunctionInfo,
  ClassInfo,
  ImportInfo,
} from "../../../core/types.js";
import { FUNCTION_TYPES, CLASS_TYPES, IMPORT_TYPES, CALL_TYPES } from "./node-types.js";

export class KotlinParser extends BaseParser {
  readonly language = "Kotlin";
  readonly extensions = [".kt", ".kts"];

  protected getGrammar(): unknown {
    return KotlinLanguage;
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
    const nameNode = this.findChildByType(node, "simple_identifier");
    if (!nameNode) return null;

    return {
      name: nameNode.text,
      startLine: node.startPosition.row + 1,
      endLine: node.endPosition.row + 1,
      parameters: this.extractParameters(node),
    };
  }

  private extractParameters(node: Parser.SyntaxNode): string[] {
    const params = this.findChildByType(node, "function_value_parameters");
    if (!params) return [];

    const result: string[] = [];
    for (let i = 0; i < params.childCount; i++) {
      const child = params.child(i);
      if (child?.type === "parameter") {
        const nameNode = this.findChildByType(child, "simple_identifier");
        if (nameNode) result.push(nameNode.text);
      }
    }
    return result;
  }

  protected extractClassInfo(node: Parser.SyntaxNode): ClassInfo | null {
    const nameNode = this.findChildByType(node, "type_identifier");
    if (!nameNode) return null;

    return {
      name: nameNode.text,
      startLine: node.startPosition.row + 1,
      endLine: node.endPosition.row + 1,
      methods: [],
    };
  }

  protected extractImportInfo(node: Parser.SyntaxNode): ImportInfo | null {
    const identifierNode = node.childForFieldName("identifier")
      ?? this.findChildByType(node, "identifier");
    if (!identifierNode) return null;

    const source = identifierNode.text;

    return {
      source,
      symbols: [],
      isDefault: false,
      isNamespace: false,
    };
  }

  protected extractCallName(node: Parser.SyntaxNode): string | null {
    // call_expression has a first child that is the callee
    const callee = node.child(0);
    if (!callee) return null;

    // Direct call: simple_identifier(...)
    if (callee.type === "simple_identifier") {
      return callee.text;
    }

    // Member call: obj.method(...) → navigation_expression
    if (callee.type === "navigation_expression") {
      const lastChild = callee.child(callee.childCount - 1);
      if (lastChild?.type === "simple_identifier") {
        return lastChild.text;
      }
    }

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
}
