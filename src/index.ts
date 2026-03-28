#!/usr/bin/env node

import { Command } from "commander";
import path from "node:path";
import fs from "node:fs";
import { scanDirectory } from "./utils/file-scanner.js";
import { getParserForFile } from "./parser/languages/index.js";
import { buildGraph } from "./core/graph-builder.js";
import { renderHtml } from "./renderer/html-renderer.js";
import { renderBlastHtml } from "./renderer/blast-html-renderer.js";
import { validateGitRepo, getChangedFiles, GitError } from "./git/diff-analyzer.js";
import { identifyChangedNodesByFile, computeBlastRadius } from "./core/blast-radius.js";
import type { ParsedFileData, CodeGraph } from "./core/types.js";

const program = new Command();

program
  .name("codemap")
  .description("3D code structure visualizer")
  .version("0.1.0");

program
  .argument("<path>", "Directory to analyze")
  .option("-o, --output <dir>", "Output directory", "output")
  .option("-f, --format <type>", "Output format: html, json", "html")
  .option("-t, --theme <name>", "Theme: clarity, cyberpunk", "clarity")
  .option("--open", "Auto-open in browser")
  .option("--no-files", "Exclude file nodes from graph")
  .action(async (targetPath: string, options) => {
    const resolvedPath = path.resolve(targetPath);

    if (!fs.existsSync(resolvedPath)) {
      console.error(`Error: Path does not exist: ${resolvedPath}`);
      process.exit(1);
    }

    console.log(`Scanning ${resolvedPath}...`);
    const files = scanDirectory(resolvedPath);
    console.log(`Found ${files.length} source file(s)`);

    if (files.length === 0) {
      console.log("No supported source files found.");
      process.exit(0);
    }

    const parsedFiles: ParsedFileData[] = [];
    let errors = 0;

    for (const file of files) {
      const parser = getParserForFile(file);
      if (!parser) continue;

      try {
        const source = fs.readFileSync(file, "utf-8");
        const parsed = parser.parse(source, file);
        parsedFiles.push(parsed);
      } catch (err) {
        errors++;
        console.warn(`Warning: Failed to parse ${file}: ${err}`);
      }
    }

    console.log(
      `Parsed ${parsedFiles.length} file(s)${errors > 0 ? `, ${errors} error(s)` : ""}`,
    );

    const graph = buildGraph(parsedFiles, resolvedPath);

    // Optionally filter out file nodes
    if (options.files === false) {
      graph.nodes = graph.nodes.filter((n) => n.kind !== "file");
      graph.edges = graph.edges.filter(
        (e) => !e.source.startsWith("file:") && !e.target.startsWith("file:"),
      );
    }

    const outputDir = path.resolve(options.output);

    if (options.format === "json") {
      fs.mkdirSync(outputDir, { recursive: true });
      const jsonPath = path.join(outputDir, "graph.json");
      fs.writeFileSync(jsonPath, JSON.stringify(graph, null, 2));
      console.log(`Graph JSON written to ${jsonPath}`);
    } else {
      renderHtml(graph, outputDir, { theme: options.theme });
      console.log(`HTML output written to ${outputDir}/`);

      if (options.open) {
        const indexPath = path.join(outputDir, "index.html");
        const { exec } = await import("node:child_process");
        const cmd =
          process.platform === "darwin"
            ? "open"
            : process.platform === "win32"
              ? "start"
              : "xdg-open";
        exec(`${cmd} "${indexPath}"`);
      }
    }

    printSummary(graph);
  });

program
  .command("blast <path>")
  .description("Visualize the blast radius of git changes on the current branch")
  .option("-o, --output <dir>", "Output directory", "output")
  .option("-t, --theme <name>", "Theme: clarity, cyberpunk", "clarity")
  .option("-b, --base <branch>", "Base branch to diff against (auto-detect)")
  .option("--open", "Auto-open in browser")
  .option("--no-files", "Exclude file nodes from graph")
  .action(async (targetPath: string, options) => {
    const resolvedPath = path.resolve(targetPath);

    if (!fs.existsSync(resolvedPath)) {
      console.error(`Error: Path does not exist: ${resolvedPath}`);
      process.exit(1);
    }

    try {
      await validateGitRepo(resolvedPath);
    } catch (err) {
      if (err instanceof GitError) {
        console.error(`Error: ${err.message}`);
        process.exit(1);
      }
      throw err;
    }

    console.log(`Scanning ${resolvedPath}...`);
    const files = scanDirectory(resolvedPath);
    console.log(`Found ${files.length} source file(s)`);

    if (files.length === 0) {
      console.log("No supported source files found.");
      process.exit(0);
    }

    const parsedFiles: ParsedFileData[] = [];
    let errors = 0;

    for (const file of files) {
      const parser = getParserForFile(file);
      if (!parser) continue;

      try {
        const source = fs.readFileSync(file, "utf-8");
        const parsed = parser.parse(source, file);
        parsedFiles.push(parsed);
      } catch (err) {
        errors++;
        console.warn(`Warning: Failed to parse ${file}: ${err}`);
      }
    }

    console.log(
      `Parsed ${parsedFiles.length} file(s)${errors > 0 ? `, ${errors} error(s)` : ""}`,
    );

    const graph = buildGraph(parsedFiles, resolvedPath);

    if (options.files === false) {
      graph.nodes = graph.nodes.filter((n) => n.kind !== "file");
      graph.edges = graph.edges.filter(
        (e) => !e.source.startsWith("file:") && !e.target.startsWith("file:"),
      );
    }

    // Git diff analysis
    console.log("Analyzing git changes...");
    const changedFiles = await getChangedFiles(
      resolvedPath,
      options.base,
    );

    if (changedFiles.length === 0) {
      console.log("No changes detected on the current branch. Rendering standard graph.");
      const outputDir = path.resolve(options.output);
      renderHtml(graph, outputDir, { theme: options.theme });
      console.log(`HTML output written to ${outputDir}/`);
      printSummary(graph);
      return;
    }

    console.log(`Found changes in ${changedFiles.length} file(s)`);

    const changedByFile = identifyChangedNodesByFile(graph, changedFiles);
    const allChangedIds = new Set<string>();
    for (const ids of Object.values(changedByFile)) {
      for (const id of ids) allChangedIds.add(id);
    }
    const blastData = computeBlastRadius(graph, allChangedIds);

    console.log(
      `Blast radius: ${allChangedIds.size} changed node(s), max distance ${blastData.maxDistance}`,
    );

    const outputDir = path.resolve(options.output);
    renderBlastHtml(graph, blastData, changedByFile, outputDir, { theme: options.theme });
    console.log(`Blast radius HTML written to ${outputDir}/`);

    if (options.open) {
      const indexPath = path.join(outputDir, "index.html");
      const { exec } = await import("node:child_process");
      const cmd =
        process.platform === "darwin"
          ? "open"
          : process.platform === "win32"
            ? "start"
            : "xdg-open";
      exec(`${cmd} "${indexPath}"`);
    }

    printSummary(graph);
  });

program
  .command("serve <path>")
  .description("Start a live dev server with file watching")
  .option("-p, --port <number>", "Server port", "3333")
  .option("-t, --theme <name>", "Theme: clarity, cyberpunk", "clarity")
  .option("--open", "Auto-open in browser")
  .action(async (targetPath: string, options) => {
    const { startDevServer } = await import("./server-mode/dev-server.js");
    startDevServer(targetPath, {
      port: parseInt(options.port, 10),
      theme: options.theme,
      open: options.open ?? false,
    });
  });

function printSummary(graph: CodeGraph): void {
  const functions = graph.nodes.filter(
    (n) => n.kind === "function" || n.kind === "method",
  ).length;
  const classes = graph.nodes.filter((n) => n.kind === "class").length;
  const fileNodes = graph.nodes.filter((n) => n.kind === "file").length;
  const callEdges = graph.edges.filter((e) => e.kind === "calls").length;
  const importEdges = graph.edges.filter((e) => e.kind === "imports").length;

  console.log(`\nGraph summary:`);
  console.log(`  Files: ${fileNodes}`);
  console.log(`  Classes: ${classes}`);
  console.log(`  Functions/Methods: ${functions}`);
  console.log(`  Call edges: ${callEdges}`);
  console.log(`  Import edges: ${importEdges}`);
  console.log(`  Languages: ${graph.metadata.languages.join(", ")}`);
}

program.parse();
