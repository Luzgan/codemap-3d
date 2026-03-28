import fs from "node:fs";
import path from "node:path";
import { getSupportedExtensions } from "../parser/languages/index.js";

const DEFAULT_IGNORE = [
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  "coverage",
  "__pycache__",
  ".pytest_cache",
  "vendor",
  ".idea",
  ".vscode",
];

export interface ScanOptions {
  /** Extra directories to ignore */
  ignore?: string[];
  /** Max file size in bytes (default: 1MB) */
  maxFileSize?: number;
}

export function scanDirectory(
  dirPath: string,
  options: ScanOptions = {},
): string[] {
  const supportedExts = getSupportedExtensions();
  const ignoreDirs = new Set([...DEFAULT_IGNORE, ...(options.ignore ?? [])]);
  const maxSize = options.maxFileSize ?? 1_000_000;
  const results: string[] = [];

  // Load .gitignore patterns (simple glob-free lines only)
  const gitignorePatterns = loadGitignore(dirPath);

  function walk(dir: string): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith(".") && entry.name !== ".") continue;

      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        if (ignoreDirs.has(entry.name)) continue;
        if (gitignorePatterns.some((p) => entry.name === p)) continue;
        walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!supportedExts.includes(ext)) continue;

        try {
          const stat = fs.statSync(fullPath);
          if (stat.size > maxSize) continue;
        } catch {
          continue;
        }

        results.push(fullPath);
      }
    }
  }

  walk(dirPath);
  return results.sort();
}

function loadGitignore(rootDir: string): string[] {
  const gitignorePath = path.join(rootDir, ".gitignore");
  try {
    const content = fs.readFileSync(gitignorePath, "utf-8");
    return content
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => line.replace(/\/$/, ""));
  } catch {
    return [];
  }
}
