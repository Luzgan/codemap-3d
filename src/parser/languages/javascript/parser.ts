import Parser from "tree-sitter";
import JavaScript from "tree-sitter-javascript";
import TypeScriptGrammar from "tree-sitter-typescript";
import { BaseParser } from "../../base-parser.js";
import type {
  FunctionInfo,
  ClassInfo,
  ImportInfo,
} from "../../../core/types.js";
import { FUNCTION_TYPES, CLASS_TYPES, IMPORT_TYPES, CALL_TYPES } from "./node-types.js";

type Dialect = "javascript" | "typescript" | "tsx";

export class JavaScriptParser extends BaseParser {
  readonly language: string;
  readonly extensions: string[];

  private dialect: Dialect;

  constructor(dialect: Dialect = "javascript") {
    super();
    this.dialect = dialect;

    if (dialect === "javascript") {
      this.language = "JavaScript";
      this.extensions = [".js", ".mjs", ".cjs", ".jsx"];
    } else if (dialect === "typescript") {
      this.language = "TypeScript";
      this.extensions = [".ts"];
    } else {
      this.language = "TSX";
      this.extensions = [".tsx"];
    }
  }

  protected getGrammar(): unknown {
    if (this.dialect === "javascript") return JavaScript;
    if (this.dialect === "typescript") return TypeScriptGrammar.typescript;
    return TypeScriptGrammar.tsx;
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
    const name = this.extractFunctionName(node);
    if (!name || name === "<anonymous>") return null;

    return {
      name,
      startLine: node.startPosition.row + 1,
      endLine: node.endPosition.row + 1,
      parameters: this.extractParameters(node),
    };
  }

  private extractFunctionName(node: Parser.SyntaxNode): string {
    if (
      node.type === "function_declaration" ||
      node.type === "generator_function_declaration"
    ) {
      return node.childForFieldName("name")?.text ?? "<anonymous>";
    }

    if (node.type === "method_definition") {
      return node.childForFieldName("name")?.text ?? "<anonymous>";
    }

    if (
      node.type === "arrow_function" ||
      node.type === "function" ||
      node.type === "generator_function"
    ) {
      const parent = node.parent;
      if (parent?.type === "variable_declarator") {
        return parent.childForFieldName("name")?.text ?? "<anonymous>";
      }
      if (parent?.type === "assignment_expression") {
        return parent.childForFieldName("left")?.text ?? "<anonymous>";
      }
      if (parent?.type === "pair") {
        return parent.childForFieldName("key")?.text ?? "<anonymous>";
      }
      return "<anonymous>";
    }

    return "<anonymous>";
  }

  private extractParameters(node: Parser.SyntaxNode): string[] {
    const params = node.childForFieldName("parameters");
    if (!params) return [];

    const result: string[] = [];
    for (let i = 0; i < params.childCount; i++) {
      const child = params.child(i);
      if (
        child &&
        child.type !== "," &&
        child.type !== "(" &&
        child.type !== ")"
      ) {
        const nameNode =
          child.childForFieldName("pattern") ??
          child.childForFieldName("name");
        result.push(nameNode?.text ?? child.text);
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
    const sourceNode = node.childForFieldName("source");
    if (!sourceNode) return null;

    const source = sourceNode.text.replace(/['"]/g, "");
    const symbols: string[] = [];
    let isDefault = false;
    let isNamespace = false;

    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (!child) continue;

      if (child.type === "import_clause") {
        for (let j = 0; j < child.childCount; j++) {
          const clause = child.child(j);
          if (!clause) continue;

          if (clause.type === "identifier") {
            isDefault = true;
            symbols.push(clause.text);
          }
          if (clause.type === "namespace_import") {
            isNamespace = true;
            const name = clause.childForFieldName("name");
            if (name) symbols.push(name.text);
          }
          if (clause.type === "named_imports") {
            for (let k = 0; k < clause.childCount; k++) {
              const spec = clause.child(k);
              if (spec?.type === "import_specifier") {
                const alias = spec.childForFieldName("alias");
                const name = spec.childForFieldName("name");
                symbols.push(alias?.text ?? name?.text ?? spec.text);
              }
            }
          }
        }
      }
    }

    return { source, symbols, isDefault, isNamespace };
  }

  protected extractCallName(node: Parser.SyntaxNode): string | null {
    const fn = node.childForFieldName("function");
    if (!fn) return null;

    if (fn.type === "identifier") return fn.text;

    if (fn.type === "member_expression") {
      const prop = fn.childForFieldName("property");
      return prop?.text ?? null;
    }

    return null;
  }
}
