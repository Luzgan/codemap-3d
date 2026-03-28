import express from "express";
import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { watch } from "chokidar";
import fs from "node:fs";
import path from "node:path";
import { scanDirectory } from "../utils/file-scanner.js";
import { getParserForFile, getSupportedExtensions } from "../parser/languages/index.js";
import { buildGraph } from "../core/graph-builder.js";
import type { ParsedFileData, CodeGraph } from "../core/types.js";

interface DevServerOptions {
  port: number;
  theme: string;
  open: boolean;
}

export function startDevServer(
  targetPath: string,
  options: DevServerOptions,
): void {
  const resolvedPath = path.resolve(targetPath);

  if (!fs.existsSync(resolvedPath)) {
    console.error(`Error: Path does not exist: ${resolvedPath}`);
    process.exit(1);
  }

  let currentGraph = parseDirectory(resolvedPath);

  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({ server });
  const clients = new Set<WebSocket>();

  wss.on("connection", (ws) => {
    clients.add(ws);
    // Send current graph immediately on connect
    ws.send(JSON.stringify({ type: "graph", data: currentGraph }));
    ws.on("close", () => clients.delete(ws));
  });

  function broadcast(graph: CodeGraph): void {
    const message = JSON.stringify({ type: "graph", data: graph });
    for (const client of clients) {
      if (client.readyState === 1) {
        client.send(message);
      }
    }
  }

  // Serve the viewer HTML
  app.get("/", (_req, res) => {
    res.type("html").send(generateLiveHtml(options.theme, options.port));
  });

  app.get("/api/graph", (_req, res) => {
    res.json(currentGraph);
  });

  // File watcher
  const extensions = getSupportedExtensions();
  const globPatterns = extensions.map((ext) => `**/*${ext}`);

  const watcher = watch(globPatterns, {
    cwd: resolvedPath,
    ignored: [
      "**/node_modules/**",
      "**/dist/**",
      "**/build/**",
      "**/.git/**",
      "**/vendor/**",
      "**/coverage/**",
    ],
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 300 },
  });

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  function scheduleReparse(): void {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      console.log("File change detected, re-parsing...");
      currentGraph = parseDirectory(resolvedPath);
      broadcast(currentGraph);
      console.log(
        `Updated: ${currentGraph.nodes.length} nodes, ${currentGraph.edges.length} edges`,
      );
    }, 500);
  }

  watcher.on("add", scheduleReparse);
  watcher.on("change", scheduleReparse);
  watcher.on("unlink", scheduleReparse);

  server.listen(options.port, () => {
    const url = `http://localhost:${options.port}`;
    console.log(`CodeMap 3D dev server running at ${url}`);
    console.log(`Watching ${resolvedPath} for changes...`);
    console.log(
      `Graph: ${currentGraph.nodes.length} nodes, ${currentGraph.edges.length} edges`,
    );

    if (options.open) {
      import("node:child_process").then(({ exec }) => {
        const cmd =
          process.platform === "darwin"
            ? "open"
            : process.platform === "win32"
              ? "start"
              : "xdg-open";
        exec(`${cmd} "${url}"`);
      });
    }
  });

  process.on("SIGINT", () => {
    console.log("\nShutting down...");
    watcher.close();
    wss.close();
    server.close();
    process.exit(0);
  });
}

function parseDirectory(dirPath: string): CodeGraph {
  const files = scanDirectory(dirPath);
  const parsedFiles: ParsedFileData[] = [];

  for (const file of files) {
    const parser = getParserForFile(file);
    if (!parser) continue;
    try {
      const source = fs.readFileSync(file, "utf-8");
      parsedFiles.push(parser.parse(source, file));
    } catch {
      // Skip unparseable files
    }
  }

  return buildGraph(parsedFiles, dirPath);
}

function generateLiveHtml(themeName: string, port: number): string {
  // Import themes inline to avoid circular deps
  const clarityTheme = {
    name: "clarity",
    background: "#f8f9fa",
    nodeColors: { file: "#6c757d", class: "#0d6efd", function: "#198754", method: "#6610f2" },
    edgeColors: { calls: "#495057", imports: "#adb5bd", contains: "#dee2e6" },
    text: { color: "#212529" },
    panel: { background: "#ffffff", border: "#dee2e6", text: "#212529", accent: "#0d6efd" },
    search: { background: "#ffffff", border: "#ced4da", text: "#212529", placeholder: "#6c757d" },
  };

  const cyberpunkTheme = {
    name: "cyberpunk",
    background: "#0a0a0f",
    nodeColors: { file: "#4a5568", class: "#00d4ff", function: "#00ff88", method: "#ff00ff" },
    edgeColors: { calls: "#ff006680", imports: "#00d4ff40", contains: "#ffffff15" },
    text: { color: "#e2e8f0" },
    panel: { background: "#1a1a2e", border: "#00d4ff40", text: "#e2e8f0", accent: "#00ff88" },
    search: { background: "#1a1a2e", border: "#00d4ff40", text: "#e2e8f0", placeholder: "#4a5568" },
  };

  const theme = themeName === "cyberpunk" ? cyberpunkTheme : clarityTheme;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CodeMap 3D — Live</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, monospace;
      background: ${theme.background};
      color: ${theme.text.color};
      overflow: hidden;
      width: 100vw;
      height: 100vh;
    }
    #graph-container { width: 100%; height: 100%; }

    #status-bar {
      position: fixed;
      top: 16px;
      left: 16px;
      z-index: 100;
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: ${theme.search.placeholder};
    }
    #status-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #dc3545;
      transition: background 0.3s;
    }
    #status-dot.connected { background: #198754; }

    #search-bar {
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 100;
    }
    #search-bar input {
      padding: 8px 16px;
      border-radius: 8px;
      border: 1px solid ${theme.search.border};
      background: ${theme.search.background};
      color: ${theme.search.text};
      font-size: 14px;
      width: 320px;
      outline: none;
    }
    #search-bar input::placeholder { color: ${theme.search.placeholder}; }
    #search-bar input:focus { border-color: ${theme.panel.accent}; }

    #filter-bar {
      position: fixed;
      top: 16px;
      right: 16px;
      z-index: 100;
      display: flex;
      gap: 6px;
    }
    .filter-btn {
      padding: 6px 12px;
      border-radius: 6px;
      border: 1px solid ${theme.search.border};
      background: ${theme.search.background};
      color: ${theme.search.text};
      font-size: 12px;
      cursor: pointer;
      transition: all 0.2s;
    }
    .filter-btn.active { border-color: ${theme.panel.accent}; color: ${theme.panel.accent}; }

    #info-panel {
      position: fixed;
      bottom: 16px;
      right: 16px;
      z-index: 100;
      background: ${theme.panel.background};
      border: 1px solid ${theme.panel.border};
      border-radius: 12px;
      padding: 16px;
      min-width: 280px;
      max-width: 400px;
      display: none;
      box-shadow: 0 4px 24px rgba(0,0,0,0.15);
    }
    #info-panel h3 { color: ${theme.panel.accent}; margin-bottom: 8px; font-size: 16px; }
    #info-panel .info-row {
      display: flex; justify-content: space-between; padding: 4px 0;
      font-size: 13px; border-bottom: 1px solid ${theme.panel.border};
    }
    #info-panel .info-label { color: ${theme.search.placeholder}; }
    #info-panel .info-value { color: ${theme.panel.text}; font-weight: 500; }
    #info-panel .connections { margin-top: 8px; font-size: 12px; color: ${theme.search.placeholder}; max-height: 120px; overflow-y: auto; }
    #close-panel {
      position: absolute; top: 8px; right: 12px; cursor: pointer;
      font-size: 18px; color: ${theme.search.placeholder}; background: none; border: none;
    }

    #legend {
      position: fixed;
      bottom: 16px;
      left: 16px;
      z-index: 100;
      background: ${theme.panel.background};
      border: 1px solid ${theme.panel.border};
      border-radius: 12px;
      padding: 12px 16px;
      font-size: 12px;
    }
    .legend-item { display: flex; align-items: center; gap: 8px; padding: 3px 0; }
    .legend-dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
    .legend-line { width: 20px; height: 2px; display: inline-block; }
  </style>
</head>
<body>
  <div id="status-bar">
    <span id="status-dot"></span>
    <span id="status-text">Connecting...</span>
  </div>

  <div id="search-bar">
    <input type="text" id="search-input" placeholder="Search nodes..." />
  </div>

  <div id="filter-bar">
    <button class="filter-btn active" data-kind="file">Files</button>
    <button class="filter-btn active" data-kind="class">Classes</button>
    <button class="filter-btn active" data-kind="function">Functions</button>
    <button class="filter-btn active" data-kind="method">Methods</button>
  </div>

  <div id="info-panel">
    <button id="close-panel">&times;</button>
    <h3 id="panel-name"></h3>
    <div id="panel-details"></div>
    <div id="panel-connections" class="connections"></div>
  </div>

  <div id="legend">
    <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.file}"></span> File</div>
    <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.class}"></span> Class</div>
    <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.function}"></span> Function</div>
    <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.method}"></span> Method</div>
    <div style="margin-top:6px; border-top: 1px solid ${theme.panel.border}; padding-top:6px;">
      <div class="legend-item"><span class="legend-line" style="background:${theme.edgeColors.calls}"></span> Calls</div>
      <div class="legend-item"><span class="legend-line" style="background:${theme.edgeColors.imports}"></span> Imports</div>
    </div>
  </div>

  <div id="graph-container"></div>

  <script src="https://cdn.jsdelivr.net/npm/3d-force-graph@1.79.1/dist/3d-force-graph.min.js"></script>
  <script>
    const THEME = ${JSON.stringify(theme)};
    const NODE_SIZES = { file: 4, class: 6, function: 3, method: 2.5 };

    let allNodes = [];
    let allLinks = [];
    let activeKinds = new Set(['file', 'class', 'function', 'method']);
    let searchTerm = '';
    let selectedNode = null;

    const container = document.getElementById('graph-container');
    const Graph = ForceGraph3D()(container);
    Graph
      .backgroundColor(THEME.background)
      .nodeLabel(function(n) { return '<div style="padding:4px 8px;background:rgba(0,0,0,0.8);color:#fff;border-radius:4px;font-size:12px">' + n.name + ' <span style="opacity:0.6">(' + n.kind + ')</span></div>'; })
      .nodeVal(function(n) { return NODE_SIZES[n.kind] || 3; })
      .nodeColor(function(n) {
        if (selectedNode && n.id === selectedNode.id) return '#ffffff';
        if (searchTerm && !n.name.toLowerCase().includes(searchTerm)) return THEME.nodeColors[n.kind] + '30';
        return THEME.nodeColors[n.kind];
      })
      .linkColor(function(l) { return THEME.edgeColors[l.kind] || THEME.edgeColors.calls; })
      .linkWidth(function(l) { return l.kind === 'calls' ? 1.5 : 0.5; })
      .linkOpacity(0.6)
      .linkDirectionalArrowLength(3)
      .linkDirectionalArrowRelPos(1)
      .linkDirectionalParticles(function(l) { return l.kind === 'calls' ? 2 : 0; })
      .linkDirectionalParticleWidth(1.5)
      .onNodeClick(function(node) {
        selectedNode = node;
        showInfoPanel(node);
        Graph.nodeColor(Graph.nodeColor());
      })
      .onBackgroundClick(function() {
        selectedNode = null;
        document.getElementById('info-panel').style.display = 'none';
        Graph.nodeColor(Graph.nodeColor());
      });

    // Search
    document.getElementById('search-input').addEventListener('input', function(e) {
      searchTerm = e.target.value.toLowerCase();
      Graph.nodeColor(Graph.nodeColor());
    });

    // Filters
    document.querySelectorAll('.filter-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var kind = btn.dataset.kind;
        btn.classList.toggle('active');
        if (activeKinds.has(kind)) activeKinds.delete(kind);
        else activeKinds.add(kind);
        applyFilters();
      });
    });

    function showInfoPanel(node) {
      var panel = document.getElementById('info-panel');
      panel.style.display = 'block';
      document.getElementById('panel-name').textContent = node.name;

      var details = [['Kind', node.kind], ['File', node.filePath], ['Lines', node.startLine + (node.endLine ? ' – ' + node.endLine : '')]];
      if (node.parentClass) details.push(['Class', node.parentClass]);
      if (node.parameters && node.parameters.length) details.push(['Params', node.parameters.join(', ')]);

      document.getElementById('panel-details').innerHTML = details
        .map(function(d) { return '<div class="info-row"><span class="info-label">' + d[0] + '</span><span class="info-value">' + d[1] + '</span></div>'; })
        .join('');

      var incoming = allLinks.filter(function(l) { return (l.target && l.target.id || l.target) === node.id; });
      var outgoing = allLinks.filter(function(l) { return (l.source && l.source.id || l.source) === node.id; });

      var connHtml = '';
      if (outgoing.length) {
        connHtml += '<div style="margin-top:4px"><strong>Outgoing (' + outgoing.length + '):</strong></div>';
        outgoing.forEach(function(l) { connHtml += '<div>→ ' + (l.target.name || l.target) + ' (' + l.kind + ')</div>'; });
      }
      if (incoming.length) {
        connHtml += '<div style="margin-top:4px"><strong>Incoming (' + incoming.length + '):</strong></div>';
        incoming.forEach(function(l) { connHtml += '<div>← ' + (l.source.name || l.source) + ' (' + l.kind + ')</div>'; });
      }
      document.getElementById('panel-connections').innerHTML = connHtml;
    }

    document.getElementById('close-panel').addEventListener('click', function() {
      selectedNode = null;
      document.getElementById('info-panel').style.display = 'none';
      Graph.nodeColor(Graph.nodeColor());
    });

    function applyFilters() {
      var visibleIds = new Set(allNodes.filter(function(n) { return activeKinds.has(n.kind); }).map(function(n) { return n.id; }));
      var filteredNodes = allNodes.filter(function(n) { return visibleIds.has(n.id); });
      var filteredLinks = allLinks.filter(function(l) {
        return visibleIds.has(l.source && l.source.id || l.source) && visibleIds.has(l.target && l.target.id || l.target);
      });
      Graph.graphData({ nodes: filteredNodes, links: filteredLinks });
    }

    function loadGraph(data) {
      allNodes = data.nodes;
      allLinks = data.edges.map(function(e) { return { source: e.source, target: e.target, kind: e.kind }; });
      applyFilters();
    }

    // WebSocket connection
    var statusDot = document.getElementById('status-dot');
    var statusText = document.getElementById('status-text');

    function connectWS() {
      var ws = new WebSocket('ws://localhost:${port}');

      ws.onopen = function() {
        statusDot.className = 'connected';
        statusText.textContent = 'Live';
      };

      ws.onmessage = function(event) {
        var msg = JSON.parse(event.data);
        if (msg.type === 'graph') {
          loadGraph(msg.data);
          statusText.textContent = 'Live — ' + msg.data.nodes.length + ' nodes';
        }
      };

      ws.onclose = function() {
        statusDot.className = '';
        statusText.textContent = 'Disconnected — reconnecting...';
        setTimeout(connectWS, 2000);
      };

      ws.onerror = function() {
        ws.close();
      };
    }

    connectWS();
  </script>
</body>
</html>`;
}
