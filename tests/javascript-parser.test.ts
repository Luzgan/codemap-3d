import { describe, it, expect } from "vitest";
import { JavaScriptParser } from "../src/parser/languages/javascript/parser.js";

describe("JavaScriptParser", () => {
  const parser = new JavaScriptParser("typescript");

  it("extracts function declarations", () => {
    const result = parser.parse(
      `
function greet(name: string) {
  console.log("hello " + name);
}

function add(a: number, b: number) {
  return a + b;
}
    `.trim(),
      "/test/file.ts",
    );

    expect(result.functions).toHaveLength(2);
    expect(result.functions[0].name).toBe("greet");
    expect(result.functions[0].parameters).toEqual(["name"]);
    expect(result.functions[1].name).toBe("add");
    expect(result.functions[1].parameters).toEqual(["a", "b"]);
  });

  it("extracts arrow functions assigned to variables", () => {
    const result = parser.parse(
      `
const fetchData = async (url: string) => {
  return await fetch(url);
};
    `.trim(),
      "/test/file.ts",
    );

    expect(result.functions).toHaveLength(1);
    expect(result.functions[0].name).toBe("fetchData");
  });

  it("extracts class declarations and methods", () => {
    const result = parser.parse(
      `
class UserService {
  constructor(private db: Database) {}

  async getUser(id: string) {
    return this.db.find(id);
  }

  deleteUser(id: string) {
    return this.db.delete(id);
  }
}
    `.trim(),
      "/test/file.ts",
    );

    expect(result.classes).toHaveLength(1);
    expect(result.classes[0].name).toBe("UserService");
    expect(result.classes[0].methods).toContain("getUser");
    expect(result.classes[0].methods).toContain("deleteUser");

    const methods = result.functions.filter((f) => f.className === "UserService");
    expect(methods.length).toBeGreaterThanOrEqual(2);
  });

  it("extracts import statements", () => {
    const result = parser.parse(
      `
import fs from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import * as path from "node:path";
import type { Config } from "./config";
    `.trim(),
      "/test/file.ts",
    );

    expect(result.imports).toHaveLength(4);

    const fsImport = result.imports.find((i) => i.source === "node:fs");
    expect(fsImport).toBeDefined();
    expect(fsImport!.isDefault).toBe(true);

    const namedImport = result.imports.find(
      (i) => i.source === "node:fs/promises",
    );
    expect(namedImport).toBeDefined();
    expect(namedImport!.symbols).toContain("readFile");
    expect(namedImport!.symbols).toContain("writeFile");

    const nsImport = result.imports.find((i) => i.source === "node:path");
    expect(nsImport).toBeDefined();
    expect(nsImport!.isNamespace).toBe(true);
  });

  it("extracts call sites", () => {
    const result = parser.parse(
      `
function processData(items: string[]) {
  const parsed = items.map(parse);
  validate(parsed);
  return transform(parsed);
}
    `.trim(),
      "/test/file.ts",
    );

    expect(result.callSites.length).toBeGreaterThanOrEqual(3);
    const callerNames = result.callSites.map((c) => c.callerName);
    expect(callerNames.every((n) => n === "processData")).toBe(true);

    const calleeNames = result.callSites.map((c) => c.calleeName);
    expect(calleeNames).toContain("map");
    expect(calleeNames).toContain("validate");
    expect(calleeNames).toContain("transform");
  });

  it("handles JavaScript dialect", () => {
    const jsParser = new JavaScriptParser("javascript");
    const result = jsParser.parse(
      `
function hello() { return "world"; }
    `.trim(),
      "/test/file.js",
    );

    expect(result.language).toBe("JavaScript");
    expect(result.functions).toHaveLength(1);
  });
});
