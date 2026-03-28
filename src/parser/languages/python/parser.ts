import Parser from "tree-sitter";
import Python from "tree-sitter-python";
import { BaseParser } from "../../base-parser.js";
import type {
  FunctionInfo,
  ClassInfo,
  ImportInfo,
} from "../../../core/types.js";
import { FUNCTION_TYPES, CLASS_TYPES, IMPORT_TYPES, CALL_TYPES } from "./node-types.js";

export class PythonParser extends BaseParser {
  readonly language = "Python";
  readonly extensions = [".py", ".pyi"];

  protected getGrammar(): unknown {
    return Python;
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

  /* ------------------------------------------------------------------ */
  /*  Functions                                                         */
  /* ------------------------------------------------------------------ */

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
      if (!child) continue;

      // Skip punctuation and `self`/`cls` convention
      if (child.type === "," || child.type === "(" || child.type === ")") {
        continue;
      }

      if (child.type === "identifier") {
        if (child.text !== "self" && child.text !== "cls") {
          result.push(child.text);
        }
        continue;
      }

      // typed_parameter, default_parameter, typed_default_parameter,
      // list_splat_pattern, dictionary_splat_pattern, etc.
      const nameChild =
        child.childForFieldName("name") ?? child.childForFieldName("pattern");
      if (nameChild) {
        const text = nameChild.text;
        if (text !== "self" && text !== "cls") {
          result.push(text);
        }
      } else if (
        child.type === "list_splat_pattern" ||
        child.type === "dictionary_splat_pattern"
      ) {
        // *args / **kwargs — first child is the identifier
        const inner = child.child(0);
        if (inner && inner.type !== "*" && inner.type !== "**") {
          result.push(inner.text);
        } else if (child.childCount > 1) {
          const id = child.child(1);
          if (id) result.push(id.text);
        }
      }
    }
    return result;
  }

  /* ------------------------------------------------------------------ */
  /*  Classes                                                           */
  /* ------------------------------------------------------------------ */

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

  /* ------------------------------------------------------------------ */
  /*  Imports                                                           */
  /* ------------------------------------------------------------------ */

  protected extractImportInfo(node: Parser.SyntaxNode): ImportInfo | null {
    if (node.type === "import_statement") {
      return this.extractPlainImport(node);
    }
    if (node.type === "import_from_statement") {
      return this.extractFromImport(node);
    }
    return null;
  }

  /**
   * `import os`            → source: "os",       symbols: ["os"],       isNamespace: true
   * `import os.path`       → source: "os.path",  symbols: ["os.path"], isNamespace: true
   * `import os as myos`    → source: "os",       symbols: ["myos"],    isNamespace: true
   */
  private extractPlainImport(node: Parser.SyntaxNode): ImportInfo | null {
    const symbols: string[] = [];
    let source = "";

    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (!child) continue;

      if (child.type === "dotted_name") {
        if (!source) source = child.text;
        symbols.push(child.text);
      }

      if (child.type === "aliased_import") {
        const nameNode = child.childForFieldName("name");
        const aliasNode = child.childForFieldName("alias");
        if (nameNode && !source) source = nameNode.text;
        symbols.push(aliasNode?.text ?? nameNode?.text ?? child.text);
      }
    }

    if (!source) return null;

    return { source, symbols, isDefault: false, isNamespace: true };
  }

  /**
   * `from os.path import join, exists` → source: "os.path", symbols: ["join","exists"]
   * `from . import utils`              → source: ".",        symbols: ["utils"]
   * `from ..pkg import Foo as Bar`     → source: "..pkg",   symbols: ["Bar"]
   */
  private extractFromImport(node: Parser.SyntaxNode): ImportInfo | null {
    const symbols: string[] = [];
    let source = "";

    // Gather the module name which may consist of dots and a dotted_name.
    // tree-sitter-python lays them out as direct children in order:
    //   "from" <relative_import | dotted_name> "import" <names...>
    let seenFrom = false;
    let seenImport = false;
    const moduleParts: string[] = [];

    for (let i = 0; i < node.childCount; i++) {
      const child = node.child(i);
      if (!child) continue;

      if (child.type === "from") {
        seenFrom = true;
        continue;
      }

      if (child.type === "import") {
        seenImport = true;
        continue;
      }

      // Before the "import" keyword: module source parts
      if (seenFrom && !seenImport) {
        if (child.type === "relative_import") {
          // relative_import contains optional dot tokens and an optional dotted_name
          for (let j = 0; j < child.childCount; j++) {
            const rc = child.child(j);
            if (!rc) continue;
            if (rc.type === "import_prefix") {
              moduleParts.push(rc.text);
            } else if (rc.type === "dotted_name") {
              moduleParts.push(rc.text);
            }
          }
        } else if (child.type === "dotted_name") {
          moduleParts.push(child.text);
        } else if (child.type === ".") {
          moduleParts.push(".");
        }
        continue;
      }

      // After the "import" keyword: imported names
      if (seenImport) {
        if (child.type === "dotted_name" || child.type === "identifier") {
          symbols.push(child.text);
        }
        if (child.type === "aliased_import") {
          const aliasNode = child.childForFieldName("alias");
          const nameNode = child.childForFieldName("name");
          symbols.push(aliasNode?.text ?? nameNode?.text ?? child.text);
        }
        // wildcard import: from foo import *
        if (child.type === "wildcard_import") {
          symbols.push("*");
        }
      }
    }

    source = moduleParts.join("") || "";
    if (!source && !symbols.length) return null;

    return { source, symbols, isDefault: false, isNamespace: false };
  }

  /* ------------------------------------------------------------------ */
  /*  Call sites                                                        */
  /* ------------------------------------------------------------------ */

  protected extractCallName(node: Parser.SyntaxNode): string | null {
    const fn = node.childForFieldName("function");
    if (!fn) return null;

    // Simple call: foo()
    if (fn.type === "identifier") return fn.text;

    // Attribute call: obj.method()
    if (fn.type === "attribute") {
      const attr = fn.childForFieldName("attribute");
      return attr?.text ?? null;
    }

    return null;
  }
}
