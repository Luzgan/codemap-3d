import path from "node:path";
import type { BaseParser } from "../base-parser.js";
import type { LanguageInfo } from "../../core/types.js";
import { JavaScriptParser } from "./javascript/parser.js";
import { PythonParser } from "./python/parser.js";
import { GoParser } from "./go/parser.js";
import { JavaParser } from "./java/parser.js";
import { KotlinParser } from "./kotlin/parser.js";
import { PhpParser } from "./php/parser.js";
import { DartParser } from "./dart/parser.js";

type ParserFactory = () => BaseParser;

const registry = new Map<string, ParserFactory>();

// JavaScript / TypeScript
registry.set(".js", () => new JavaScriptParser("javascript"));
registry.set(".mjs", () => new JavaScriptParser("javascript"));
registry.set(".cjs", () => new JavaScriptParser("javascript"));
registry.set(".jsx", () => new JavaScriptParser("javascript"));
registry.set(".ts", () => new JavaScriptParser("typescript"));
registry.set(".tsx", () => new JavaScriptParser("tsx"));

// Python
registry.set(".py", () => new PythonParser());

// Go
registry.set(".go", () => new GoParser());

// Java
registry.set(".java", () => new JavaParser());

// Kotlin
registry.set(".kt", () => new KotlinParser());
registry.set(".kts", () => new KotlinParser());

// PHP
registry.set(".php", () => new PhpParser());

// Dart
registry.set(".dart", () => new DartParser());

export function getParserForFile(filePath: string): BaseParser | null {
  const ext = path.extname(filePath).toLowerCase();
  const factory = registry.get(ext);
  return factory ? factory() : null;
}

export function getSupportedExtensions(): string[] {
  return [...registry.keys()];
}

export function getSupportedLanguages(): LanguageInfo[] {
  return [
    { name: "JavaScript/TypeScript", extensions: [".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx"] },
    { name: "Python", extensions: [".py"] },
    { name: "Go", extensions: [".go"] },
    { name: "Java", extensions: [".java"] },
    { name: "Kotlin", extensions: [".kt", ".kts"] },
    { name: "PHP", extensions: [".php"] },
    { name: "Dart", extensions: [".dart"] },
  ];
}
