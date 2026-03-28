import Parser from "tree-sitter";
import PhpLanguage from "tree-sitter-php";
import { BaseParser } from "../../base-parser.js";
import type {
  FunctionInfo,
  ClassInfo,
  ImportInfo,
} from "../../../core/types.js";
import { FUNCTION_TYPES, CLASS_TYPES, IMPORT_TYPES, CALL_TYPES } from "./node-types.js";

export class PhpParser extends BaseParser {
  readonly language = "PHP";
  readonly extensions = [".php"];

  protected getGrammar(): unknown {
    return PhpLanguage.php;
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
    const nameNode = node.childForFieldName("name");
    if (!nameNode) return null;

    return {
      name: nameNode.text,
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
      if (
        child &&
        (child.type === "simple_parameter" ||
          child.type === "variadic_parameter" ||
          child.type === "property_promotion_parameter")
      ) {
        const nameNode = child.childForFieldName("name");
        if (nameNode) result.push(nameNode.text);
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
    // namespace_use_declaration contains namespace_use_clause children
    const symbols: string[] = [];
    let source = "";

    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (!child) continue;

      if (child.type === "namespace_use_clause") {
        const name = child.text;
        source = name;
        // Extract the last segment as the symbol name
        const lastSegment = name.split("\\").pop();
        if (lastSegment) symbols.push(lastSegment);
      }

      if (child.type === "namespace_use_group") {
        // use Namespace\{A, B, C};
        for (let j = 0; j < child.childCount; j++) {
          const clause = child.child(j);
          if (clause?.type === "namespace_use_clause") {
            const lastSegment = clause.text.split("\\").pop();
            if (lastSegment) symbols.push(lastSegment);
          }
        }
      }
    }

    if (!source && symbols.length === 0) return null;

    return {
      source,
      symbols,
      isDefault: false,
      isNamespace: false,
    };
  }

  protected extractCallName(node: Parser.SyntaxNode): string | null {
    if (node.type === "member_call_expression") {
      const nameNode = node.childForFieldName("name");
      return nameNode?.text ?? null;
    }

    if (node.type === "function_call_expression") {
      const fnNode = node.childForFieldName("function");
      if (!fnNode) return null;
      // For qualified names, take the last segment
      const text = fnNode.text;
      const lastSegment = text.split("\\").pop();
      return lastSegment ?? text;
    }

    if (node.type === "scoped_call_expression") {
      const nameNode = node.childForFieldName("name");
      return nameNode?.text ?? null;
    }

    return null;
  }
}
