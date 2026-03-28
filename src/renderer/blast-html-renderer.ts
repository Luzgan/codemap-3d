import fs from "node:fs";
import path from "node:path";
import type { CodeGraph, BlastRadiusData } from "../core/types.js";
import type { ChangedNodesByFile } from "../core/blast-radius.js";
import { clarityTheme } from "./templates/themes/clarity.js";
import { cyberpunkTheme } from "./templates/themes/cyberpunk.js";

export interface BlastRenderOptions {
  theme?: string;
}

const themes: Record<string, typeof clarityTheme> = {
  clarity: clarityTheme,
  cyberpunk: cyberpunkTheme,
};

export function renderBlastHtml(
  graph: CodeGraph,
  blastData: BlastRadiusData,
  changedByFile: ChangedNodesByFile,
  outputDir: string,
  options: BlastRenderOptions = {},
): void {
  const theme = themes[options.theme ?? "clarity"] ?? clarityTheme;

  fs.mkdirSync(path.join(outputDir, "data"), { recursive: true });

  fs.writeFileSync(
    path.join(outputDir, "data", "graph.json"),
    JSON.stringify(graph, null, 2),
  );

  const html = generateBlastHtml(theme)
    .replace("GRAPH_DATA_PLACEHOLDER", JSON.stringify(graph))
    .replace("CHANGED_BY_FILE_PLACEHOLDER", JSON.stringify(changedByFile));

  fs.writeFileSync(path.join(outputDir, "index.html"), html);
}

function generateBlastHtml(theme: typeof clarityTheme): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CodeMap 3D — Blast Radius</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: ${theme.background};
      color: ${theme.text.color};
      overflow: hidden;
      width: 100vw;
      height: 100vh;
      display: flex;
      flex-direction: column;
    }

    /* ── Top nav bar ── */
    #topbar {
      height: 48px;
      background: ${theme.panel.background};
      border-bottom: 1px solid ${theme.panel.border};
      display: flex;
      align-items: center;
      padding: 0 16px;
      gap: 16px;
      z-index: 200;
      flex-shrink: 0;
    }
    #topbar-brand {
      font-weight: 700;
      font-size: 15px;
      color: ${theme.panel.accent};
      white-space: nowrap;
    }
    #topbar-brand span { color: ${theme.search.placeholder}; font-weight: 400; font-size: 12px; margin-left: 6px; }
    #search-bar { position: relative; flex: 1; max-width: 480px; }
    #search-bar input {
      width: 100%;
      padding: 6px 12px;
      border-radius: 6px;
      border: 1px solid ${theme.search.border};
      background: ${theme.search.background};
      color: ${theme.search.text};
      font-size: 13px;
      outline: none;
    }
    #search-bar input::placeholder { color: ${theme.search.placeholder}; }
    #search-bar input:focus { border-color: ${theme.panel.accent}; }
    #search-dropdown {
      position: absolute;
      top: 100%;
      left: 0;
      right: 0;
      margin-top: 4px;
      background: ${theme.panel.background};
      border: 1px solid ${theme.panel.border};
      border-radius: 8px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.18);
      max-height: 360px;
      overflow-y: auto;
      display: none;
      z-index: 300;
    }
    .search-result {
      padding: 7px 12px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      border-bottom: 1px solid ${theme.panel.border};
    }
    .search-result:last-child { border-bottom: none; }
    .search-result:hover, .search-result.active { background: ${theme.search.highlight}; }
    .search-result-name { flex: 1; }
    .search-result-name mark { background: none; color: ${theme.panel.accent}; font-weight: 700; }
    .search-result-kind {
      font-size: 10px;
      padding: 1px 6px;
      border-radius: 3px;
      background: ${theme.panel.border};
      color: ${theme.search.placeholder};
      text-transform: uppercase;
      font-weight: 600;
      flex-shrink: 0;
    }
    .search-result-file {
      font-size: 10px;
      color: ${theme.search.placeholder};
      flex-shrink: 0;
      max-width: 160px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      direction: rtl;
      text-align: left;
    }
    .search-result-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
    #topbar-filters { display: flex; gap: 4px; margin-left: auto; }
    .filter-btn {
      padding: 4px 10px;
      border-radius: 4px;
      border: 1px solid transparent;
      background: transparent;
      color: ${theme.search.placeholder};
      font-size: 12px;
      cursor: pointer;
      transition: all 0.15s;
    }
    .filter-btn.active { background: ${theme.panel.accent}11; border-color: ${theme.panel.accent}44; color: ${theme.panel.accent}; font-weight: 600; }
    .filter-btn:hover { background: ${theme.panel.accent}08; }
    #topbar-actions { display: flex; gap: 8px; align-items: center; margin-left: 8px; }
    .topbar-action {
      padding: 4px 10px;
      border-radius: 4px;
      border: 1px solid ${theme.search.border};
      background: ${theme.search.background};
      color: ${theme.search.text};
      font-size: 11px;
      cursor: pointer;
    }
    .topbar-action:hover { border-color: ${theme.panel.accent}; }

    /* ── Main layout ── */
    #main { display: flex; flex: 1; overflow: hidden; }

    /* ── Left sidebar ── */
    #sidebar {
      width: 300px;
      background: ${theme.panel.background};
      border-right: 1px solid ${theme.panel.border};
      display: flex;
      flex-direction: column;
      overflow: hidden;
      flex-shrink: 0;
      z-index: 100;
    }
    .sidebar-section {
      padding: 12px 14px;
      border-bottom: 1px solid ${theme.panel.border};
    }
    .sidebar-section-title {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: ${theme.search.placeholder};
      font-weight: 600;
      margin-bottom: 8px;
    }
    #changes-list {
      overflow-y: auto;
      flex: 1;
      min-height: 0;
      padding: 0 14px;
    }
    .change-file-header {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 0;
      border-bottom: 1px solid ${theme.panel.border};
    }
    .change-file-header input { cursor: pointer; }
    .change-file-toggle {
      cursor: pointer;
      font-size: 10px;
      user-select: none;
      width: 12px;
      text-align: center;
      color: ${theme.search.placeholder};
    }
    .change-file-name {
      cursor: pointer;
      word-break: break-all;
      line-height: 1.3;
      flex: 1;
      font-size: 12px;
    }
    .change-file-name .node-count {
      color: ${theme.search.placeholder};
      font-size: 11px;
    }
    .change-nodes {
      display: none;
      padding-left: 20px;
      border-bottom: 1px solid ${theme.panel.border};
    }
    .change-nodes.open { display: block; }
    .change-node {
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 4px 0;
      font-size: 12px;
    }
    .change-node input { cursor: pointer; }
    .change-node-name {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .change-node-kind {
      font-size: 9px;
      padding: 1px 5px;
      border-radius: 3px;
      background: ${theme.panel.accent}15;
      color: ${theme.panel.accent};
      text-transform: uppercase;
      font-weight: 700;
      flex-shrink: 0;
    }
    .center-btn {
      padding: 2px 6px;
      border-radius: 3px;
      border: 1px solid ${theme.search.border};
      background: ${theme.search.background};
      color: ${theme.search.placeholder};
      font-size: 10px;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .center-btn:hover { border-color: ${theme.panel.accent}; color: ${theme.panel.accent}; }
    .changes-actions {
      display: flex;
      gap: 6px;
      margin-bottom: 8px;
    }
    .changes-actions button {
      padding: 3px 10px;
      border-radius: 4px;
      border: 1px solid ${theme.search.border};
      background: ${theme.search.background};
      color: ${theme.search.text};
      font-size: 11px;
      cursor: pointer;
    }
    .changes-actions button:hover { border-color: ${theme.panel.accent}; }
    .direction-toggle { display: flex; gap: 4px; }
    .dir-btn {
      flex: 1;
      padding: 5px 6px;
      border-radius: 4px;
      border: 1px solid ${theme.search.border};
      background: ${theme.search.background};
      color: ${theme.search.text};
      font-size: 11px;
      cursor: pointer;
      text-align: center;
    }
    .dir-btn.active { border-color: ${theme.panel.accent}; color: ${theme.panel.accent}; font-weight: 600; background: ${theme.panel.accent}08; }
    .dir-btn:hover { border-color: ${theme.panel.accent}; }
    .blast-stats {
      margin-top: 8px;
      color: ${theme.search.placeholder};
      font-size: 11px;
    }
    .radius-slider { margin-top: 8px; }
    .radius-slider label {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 4px;
    }
    .radius-slider input[type=range] {
      width: 100%;
      cursor: pointer;
      accent-color: ${theme.panel.accent};
    }

    /* ── Legend (bottom of sidebar) ── */
    #legend {
      padding: 10px 14px;
      border-top: 1px solid ${theme.panel.border};
      font-size: 11px;
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
    }
    .legend-item { display: flex; align-items: center; gap: 4px; }
    .legend-dot { width: 8px; height: 8px; border-radius: 50%; }
    .legend-sep { width: 1px; background: ${theme.panel.border}; align-self: stretch; }
    .blast-indicator { width: 8px; height: 8px; border-radius: 50%; }

    /* ── Graph viewport ── */
    #graph-viewport { flex: 1; position: relative; overflow: hidden; }
    #graph-container { width: 100%; height: 100%; }

    /* ── Info panel ── */
    #info-panel {
      position: absolute;
      bottom: 16px;
      right: 16px;
      z-index: 100;
      background: ${theme.panel.background};
      border: 1px solid ${theme.panel.border};
      border-radius: 10px;
      padding: 14px;
      min-width: 300px;
      max-width: 380px;
      max-height: 50vh;
      display: none;
      box-shadow: 0 4px 24px rgba(0,0,0,0.12);
      overflow-y: auto;
    }
    #info-panel h3 {
      color: ${theme.panel.accent};
      margin-bottom: 6px;
      font-size: 15px;
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      padding: 3px 0;
      font-size: 12px;
      border-bottom: 1px solid ${theme.panel.border};
    }
    .info-label { color: ${theme.search.placeholder}; }
    .info-value { color: ${theme.panel.text}; font-weight: 500; }
    .info-blast-badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 700;
    }
    .info-blast-badge.changed { background: #ff000018; color: #cc0000; }
    .info-blast-badge.nearby { background: #ff660018; color: #cc6600; }
    .info-blast-badge.unaffected { background: ${theme.panel.border}; color: ${theme.search.placeholder}; }
    #info-panel .connections {
      margin-top: 8px;
      font-size: 12px;
      color: ${theme.search.placeholder};
      max-height: 150px;
      overflow-y: auto;
    }
    #info-panel .connections div { padding: 2px 0; }
    #close-panel {
      position: absolute;
      top: 8px;
      right: 10px;
      cursor: pointer;
      font-size: 18px;
      color: ${theme.search.placeholder};
      background: none;
      border: none;
    }

    /* ── Impact alert ── */
    .impact-alert {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 4px;
      background: #ff000010;
      border: 1px solid #ff000030;
      color: #cc0000;
      font-size: 11px;
      font-weight: 600;
    }
    .impact-dot { width: 6px; height: 6px; border-radius: 50%; background: #ff0000; }
  </style>
</head>
<body>
  <!-- Top navigation bar -->
  <div id="topbar">
    <div id="topbar-brand">CodeMap<span>Blast Radius</span></div>
    <div id="search-bar">
      <input type="text" id="search-input" placeholder="Search nodes..." autocomplete="off" />
      <div id="search-dropdown"></div>
    </div>
    <div id="topbar-filters">
      <button class="filter-btn active" data-kind="file">Files</button>
      <button class="filter-btn active" data-kind="class">Classes</button>
      <button class="filter-btn active" data-kind="function">Functions</button>
      <button class="filter-btn active" data-kind="method">Methods</button>
    </div>
    <div id="topbar-actions">
      <span class="impact-alert" id="impact-alert"><span class="impact-dot"></span><span id="impact-text"></span></span>
      <button class="topbar-action" id="export-btn">Export Graph</button>
    </div>
  </div>

  <!-- Main content -->
  <div id="main">
    <!-- Left sidebar -->
    <div id="sidebar">
      <div class="sidebar-section">
        <div class="sidebar-section-title">Changed Files</div>
        <div class="changes-actions">
          <button id="select-all">All</button>
          <button id="select-none">None</button>
        </div>
      </div>
      <div id="changes-list"></div>
      <div class="sidebar-section">
        <div class="sidebar-section-title">Blast direction</div>
        <div class="direction-toggle">
          <button class="dir-btn active" data-dir="upstream">Incoming</button>
          <button class="dir-btn" data-dir="both">Both</button>
          <button class="dir-btn" data-dir="downstream">Outgoing</button>
        </div>
        <div class="radius-slider">
          <label>Max blast distance <span id="radius-value">3</span></label>
          <input type="range" id="radius-range" min="1" max="10" value="3" />
        </div>
        <div class="blast-stats" id="blast-stats"></div>
        <div style="margin-top:6px; display:flex; align-items:center; gap:6px; font-size:11px;">
          <input type="checkbox" id="fade-outside" checked style="cursor:pointer" />
          <label for="fade-outside" style="cursor:pointer">Fade unaffected nodes</label>
        </div>
      </div>
      <div id="legend">
        <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.file}"></span>File</div>
        <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.class}"></span>Class</div>
        <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.function}"></span>Func</div>
        <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.method}"></span>Method</div>
        <div class="legend-sep"></div>
        <div class="legend-item"><span class="blast-indicator" style="background:${theme.nodeColors.function}; border: 2px solid #ff0000; box-shadow: inset 0 0 0 2px #000;"></span>Changed</div>
        <div class="legend-item"><span class="blast-indicator" style="background:${theme.nodeColors.function}; border: 2px solid rgba(255,0,0,0.4);"></span>Nearby</div>
      </div>
    </div>

    <!-- Graph viewport -->
    <div id="graph-viewport">
      <div id="graph-container"></div>
      <div id="info-panel">
        <button id="close-panel">&times;</button>
        <h3 id="panel-name"></h3>
        <div id="panel-details"></div>
        <div id="panel-connections" class="connections"></div>
      </div>
    </div>
  </div>

  <script src="https://cdn.jsdelivr.net/npm/three@0.150.0/build/three.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/3d-force-graph@1.79.1/dist/3d-force-graph.min.js"></script>
  <script>
    var THEME = ${JSON.stringify(theme)};
    var NODE_SIZES = { file: 10, 'class': 14, 'function': 8, method: 6 };
    var CHANGED_BY_FILE = CHANGED_BY_FILE_PLACEHOLDER;

    // Current blast state — recalculated when file selection, radius, or direction changes
    var blastData = {};
    var maxDistance = 0;
    var maxRadius = 3;
    var blastDirection = 'upstream';
    var fadeOutside = true;
    var activeChangedIds = new Set();

    var allNodes = [];
    var allLinks = [];
    var activeKinds = new Set(['file', 'class', 'function', 'method']);
    var searchTerm = '';
    var selectedNode = null;

    // Directional adjacency for blast BFS
    // Edge "A calls B": A is incoming to B (A depends on B), B is outgoing from A
    // Edge "A contains B" (e.g. file contains class): A is parent, B is child
    //
    // "Incoming" blast = who depends on the changed node = callers/importers + parent containers
    // "Outgoing" blast = what the changed node depends on = callees/imports + child contents
    var adjIncoming = {};   // node → nodes that call/import this node (reverse of calls/imports)
    var adjOutgoing = {};   // node → nodes this node calls/imports (forward calls/imports)
    var adjParent = {};     // node → parent containers (reverse of contains: child→parent)
    var adjChildren = {};   // node → contained children (forward contains: parent→child)

    function buildAdjacency(edges) {
      adjIncoming = {};
      adjOutgoing = {};
      adjParent = {};
      adjChildren = {};
      edges.forEach(function(e) {
        var src = e.source && e.source.id || e.source;
        var tgt = e.target && e.target.id || e.target;
        if (e.kind === 'contains') {
          // source contains target (e.g. file→class, class→method)
          if (!adjChildren[src]) adjChildren[src] = [];
          adjChildren[src].push(tgt);
          if (!adjParent[tgt]) adjParent[tgt] = [];
          adjParent[tgt].push(src);
        } else {
          // calls/imports: source calls/imports target
          if (!adjIncoming[tgt]) adjIncoming[tgt] = [];
          adjIncoming[tgt].push(src);
          if (!adjOutgoing[src]) adjOutgoing[src] = [];
          adjOutgoing[src].push(tgt);
        }
      });
    }

    function getNeighbors(nodeId) {
      var neighbors = [];
      if (blastDirection === 'upstream' || blastDirection === 'both') {
        neighbors = neighbors.concat(adjIncoming[nodeId] || []);
        neighbors = neighbors.concat(adjParent[nodeId] || []);
      }
      if (blastDirection === 'downstream' || blastDirection === 'both') {
        neighbors = neighbors.concat(adjOutgoing[nodeId] || []);
        neighbors = neighbors.concat(adjChildren[nodeId] || []);
      }
      return neighbors;
    }

    // Client-side BFS — runs when file selection, radius, or direction changes
    function recalcBlast() {
      blastData = {};
      maxDistance = 0;

      var queue = [];
      activeChangedIds.forEach(function(id) {
        blastData[id] = 0;
        queue.push(id);
      });

      var head = 0;
      while (head < queue.length) {
        var current = queue[head++];
        var dist = blastData[current];
        if (dist >= maxRadius) continue;
        var neighbors = getNeighbors(current);
        for (var i = 0; i < neighbors.length; i++) {
          if (blastData[neighbors[i]] !== undefined) continue;
          var next = dist + 1;
          blastData[neighbors[i]] = next;
          if (next > maxDistance) maxDistance = next;
          queue.push(neighbors[i]);
        }
      }

      updateBlastStats();
      refreshGraph();
    }

    function refreshGraph() {
      Graph.nodeThreeObject(function(n) { return renderNode(n); });
      Graph.linkColor(function(l) { return getLinkColor(l); });
    }

    function updateBlastStats() {
      var affected = Object.keys(blastData).length;
      var el = document.getElementById('blast-stats');
      var reachNote = maxDistance < maxRadius
        ? ' (graph depth: ' + maxDistance + ')'
        : '';
      el.textContent = activeChangedIds.size + ' changed, '
        + affected + ' affected, limit: ' + maxRadius + reachNote;

      // Update impact alert in topbar
      var alertEl = document.getElementById('impact-text');
      if (affected > allNodes.length * 0.5) {
        alertEl.textContent = 'High Impact — ' + affected + ' nodes affected';
      } else if (affected > allNodes.length * 0.2) {
        alertEl.textContent = 'Medium Impact — ' + affected + ' affected';
      } else {
        alertEl.textContent = affected + ' nodes affected';
      }
    }

    // Build the changed files panel
    // Lookup node info by ID from the graph data
    var nodeIndex = {};
    function buildNodeIndex() {
      allNodes.forEach(function(n) { nodeIndex[n.id] = n; });
    }

    function centerOnNode(nodeId) {
      var node = allNodes.find(function(n) { return n.id === nodeId; });
      if (!node) return;
      var dist = 120;
      Graph.cameraPosition(
        { x: node.x + dist, y: node.y + dist, z: node.z + dist },
        { x: node.x, y: node.y, z: node.z },
        1000
      );
      selectedNode = node;
      showInfoPanel(node);
      refreshGraph();
    }

    function buildChangesPanel() {
      var list = document.getElementById('changes-list');
      var files = Object.keys(CHANGED_BY_FILE).sort();
      list.innerHTML = '';

      files.forEach(function(filePath) {
        var nodeIds = CHANGED_BY_FILE[filePath];
        if (nodeIds.length === 0) return;

        var wrapper = document.createElement('div');

        // File header row
        var header = document.createElement('div');
        header.className = 'change-file-header';

        var toggle = document.createElement('span');
        toggle.className = 'change-file-toggle';
        toggle.textContent = '▶';

        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = true;
        cb.dataset.file = filePath;

        var nameSpan = document.createElement('span');
        nameSpan.className = 'change-file-name';
        var shortPath = filePath.length > 40
          ? '...' + filePath.slice(filePath.length - 37)
          : filePath;
        nameSpan.innerHTML = shortPath
          + ' <span class="node-count">(' + nodeIds.length + ')</span>';

        header.appendChild(toggle);
        header.appendChild(cb);
        header.appendChild(nameSpan);
        wrapper.appendChild(header);

        // Node sub-list (collapsed by default)
        var nodeList = document.createElement('div');
        nodeList.className = 'change-nodes';

        nodeIds.forEach(function(nodeId) {
          var info = nodeIndex[nodeId];
          if (!info) return;

          var row = document.createElement('div');
          row.className = 'change-node';

          var nodeCb = document.createElement('input');
          nodeCb.type = 'checkbox';
          nodeCb.checked = true;
          nodeCb.dataset.nodeId = nodeId;
          nodeCb.dataset.file = filePath;

          var name = document.createElement('span');
          name.className = 'change-node-name';
          name.textContent = info.name;
          name.title = nodeId;

          var kind = document.createElement('span');
          kind.className = 'change-node-kind';
          kind.textContent = info.kind;

          var centerBtn = document.createElement('button');
          centerBtn.className = 'center-btn';
          centerBtn.textContent = 'Center';
          centerBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            centerOnNode(nodeId);
          });

          row.appendChild(nodeCb);
          row.appendChild(name);
          row.appendChild(kind);
          row.appendChild(centerBtn);
          nodeList.appendChild(row);

          nodeCb.addEventListener('change', function() {
            // Update file checkbox state based on node checkboxes
            var nodeCbs = nodeList.querySelectorAll('input[type=checkbox]');
            var allChecked = true;
            var anyChecked = false;
            nodeCbs.forEach(function(ncb) {
              if (ncb.checked) anyChecked = true;
              else allChecked = false;
            });
            cb.checked = allChecked;
            cb.indeterminate = anyChecked && !allChecked;
            rebuildActiveChanged();
            recalcBlast();
          });
        });

        wrapper.appendChild(nodeList);
        list.appendChild(wrapper);

        // Toggle expand/collapse
        function toggleExpand() {
          var isOpen = nodeList.classList.toggle('open');
          toggle.textContent = isOpen ? '▼' : '▶';
        }
        toggle.addEventListener('click', toggleExpand);
        nameSpan.addEventListener('click', toggleExpand);

        // File checkbox toggles all its node checkboxes
        cb.addEventListener('change', function() {
          var checked = cb.checked;
          cb.indeterminate = false;
          nodeList.querySelectorAll('input[type=checkbox]').forEach(function(ncb) {
            ncb.checked = checked;
          });
          rebuildActiveChanged();
          recalcBlast();
        });
      });
    }

    function rebuildActiveChanged() {
      activeChangedIds = new Set();
      var nodeCbs = document.querySelectorAll('#changes-list .change-node input[type=checkbox]');
      nodeCbs.forEach(function(cb) {
        if (cb.checked) {
          activeChangedIds.add(cb.dataset.nodeId);
        }
      });
    }

    document.querySelectorAll('.dir-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        document.querySelectorAll('.dir-btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        blastDirection = btn.dataset.dir;
        recalcBlast();
      });
    });

    document.getElementById('select-all').addEventListener('click', function() {
      document.querySelectorAll('#changes-list input[type=checkbox]').forEach(function(cb) {
        cb.checked = true;
      });
      rebuildActiveChanged();
      recalcBlast();
    });

    document.getElementById('radius-range').addEventListener('input', function(e) {
      maxRadius = parseInt(e.target.value, 10);
      document.getElementById('radius-value').textContent = maxRadius;
      recalcBlast();
    });

    document.getElementById('fade-outside').addEventListener('change', function(e) {
      fadeOutside = e.target.checked;
      refreshGraph();
    });

    document.getElementById('select-none').addEventListener('click', function() {
      document.querySelectorAll('#changes-list input[type=checkbox]').forEach(function(cb) {
        cb.checked = false;
      });
      rebuildActiveChanged();
      recalcBlast();
    });

    document.getElementById('export-btn').addEventListener('click', function() {
      var dataStr = JSON.stringify({
        graph: { nodes: allNodes.map(function(n) { return { id: n.id, name: n.name, kind: n.kind, filePath: n.filePath }; }), edges: allLinks.map(function(l) { return { source: l.source.id || l.source, target: l.target.id || l.target, kind: l.kind }; }) },
        blast: { changed: Array.from(activeChangedIds), distances: blastData, maxDistance: maxDistance }
      }, null, 2);
      var blob = new Blob([dataStr], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'blast-radius-export.json';
      a.click();
    });

    // Canvas texture cache for 2D ring sprites
    var ringTextureCache = {};
    function getRingTexture(opacity) {
      var key = Math.round(opacity * 100);
      if (ringTextureCache[key]) return ringTextureCache[key];
      var res = 128;
      var canvas = document.createElement('canvas');
      canvas.width = res;
      canvas.height = res;
      var ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, res, res);
      ctx.strokeStyle = 'rgba(255, 0, 0, ' + opacity + ')';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(res / 2, res / 2, res / 2 - 4, 0, Math.PI * 2);
      ctx.stroke();
      var tex = new THREE.CanvasTexture(canvas);
      ringTextureCache[key] = tex;
      return tex;
    }

    var dotTexture = null;
    function getDotTexture() {
      if (dotTexture) return dotTexture;
      var res = 64;
      var canvas = document.createElement('canvas');
      canvas.width = res;
      canvas.height = res;
      var ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, res, res);
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(res / 2, res / 2, res / 4, 0, Math.PI * 2);
      ctx.fill();
      dotTexture = new THREE.CanvasTexture(canvas);
      return dotTexture;
    }

    function renderNode(n) {
      var size = NODE_SIZES[n.kind] || 3;
      var color = THEME.nodeColors[n.kind];
      var group = new THREE.Group();

      var opacity = (searchTerm && !n.name.toLowerCase().includes(searchTerm)) ? 0.15 : 0.9;
      if (fadeOutside && blastData[n.id] === undefined && activeChangedIds.size > 0) opacity = 0.15;
      var isSelected = selectedNode && n.id === selectedNode.id;

      var geo = new THREE.SphereGeometry(size, 16, 12);
      var mat = new THREE.MeshLambertMaterial({
        color: isSelected ? '#ffffff' : color,
        transparent: true,
        opacity: opacity
      });
      group.add(new THREE.Mesh(geo, mat));

      var dist = blastData[n.id];
      if (dist !== undefined) {
        var borderOpacity = maxDistance > 0
          ? Math.max(0.25, 1.0 - (dist / (maxDistance + 1)))
          : 1.0;
        var ringSprite = new THREE.Sprite(new THREE.SpriteMaterial({
          map: getRingTexture(borderOpacity * opacity),
          transparent: true,
          depthWrite: false
        }));
        var ringScale = size * 3.5;
        ringSprite.scale.set(ringScale, ringScale, 1);
        group.add(ringSprite);

        if (dist === 0) {
          var dotSprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: getDotTexture(),
            transparent: true,
            depthWrite: false,
            depthTest: false
          }));
          var dotScale = size * 1.4;
          dotSprite.scale.set(dotScale, dotScale, 1);
          dotSprite.renderOrder = 1;
          group.add(dotSprite);
        }
      }

      return group;
    }

    function getLinkColor(l) {
      var color = THEME.edgeColors[l.kind] || THEME.edgeColors.calls;
      if (fadeOutside && activeChangedIds.size > 0) {
        var srcId = l.source && l.source.id || l.source;
        var tgtId = l.target && l.target.id || l.target;
        var srcIn = blastData[srcId] !== undefined;
        var tgtIn = blastData[tgtId] !== undefined;
        if (!srcIn || !tgtIn) return color + '15';
      }
      return color + '99';
    }

    var container = document.getElementById('graph-container');

    var Graph = ForceGraph3D()(container);
    Graph.d3Force('charge').strength(-500);
    Graph.d3Force('link')
      .distance(function(l) {
        if (l.kind === 'contains') return 40;
        if (l.kind === 'calls') return 200;
        return 120;
      })
      .strength(function(l) {
        if (l.kind === 'contains') return 0.8;
        if (l.kind === 'calls') return 0.3;
        return 0.1;
      });
    Graph.d3Force('center').strength(0.01);
    Graph
      .backgroundColor(THEME.background)
      .nodeLabel(function(n) {
        var distLabel = '';
        var dist = blastData[n.id];
        if (dist !== undefined) {
          distLabel = dist === 0
            ? ' <span style="color:#ff4444">[changed]</span>'
            : ' <span style="color:#ff8888">[distance: ' + dist + ']</span>';
        }
        return '<div style="padding:4px 8px;background:rgba(0,0,0,0.8);color:#fff;border-radius:4px;font-size:12px">'
          + n.name + ' <span style="opacity:0.6">(' + n.kind + ')</span>'
          + distLabel + '</div>';
      })
      .nodeThreeObject(function(n) { return renderNode(n); })
      .nodeThreeObjectExtend(false)
      .linkColor(function(l) { return getLinkColor(l); })
      .linkWidth(function(l) {
        if (l.kind === 'calls') return 1;
        if (l.kind === 'imports') return 1;
        return 0.3;
      })
      .linkOpacity(1)
      .linkDirectionalArrowLength(6)
      .linkDirectionalArrowRelPos(1)
      .linkDirectionalArrowColor(function(l) { return THEME.edgeColors[l.kind] || THEME.edgeColors.calls; })
      .linkDirectionalParticles(function(l) { return l.kind === 'contains' ? 0 : 2; })
      .linkDirectionalParticleWidth(2)
      .linkDirectionalParticleSpeed(0.004)
      .onNodeClick(function(node) {
        selectedNode = node;
        showInfoPanel(node);
        refreshGraph();
      })
      .onBackgroundClick(function() {
        selectedNode = null;
        document.getElementById('info-panel').style.display = 'none';
        refreshGraph();
      });

    // Fuzzy search
    var searchInput = document.getElementById('search-input');
    var searchDropdown = document.getElementById('search-dropdown');
    var activeResultIndex = -1;
    var currentResults = [];
    var MAX_RESULTS = 20;

    function fuzzyScore(query, target) {
      var q = query.toLowerCase();
      var t = target.toLowerCase();

      // Exact substring match gets highest score
      var subIdx = t.indexOf(q);
      if (subIdx !== -1) {
        var bonus = subIdx === 0 ? 200 : 100;
        return bonus + (q.length / t.length) * 50;
      }

      // Fuzzy: all query chars must appear in order
      var qi = 0;
      var ti = 0;
      var score = 0;
      var consecutive = 0;
      var lastMatchIdx = -2;

      while (qi < q.length && ti < t.length) {
        if (q[qi] === t[ti]) {
          // Consecutive match bonus
          consecutive = (ti === lastMatchIdx + 1) ? consecutive + 1 : 1;
          score += consecutive * 3;

          // Word boundary bonus (start, after _ . - or camelCase)
          if (ti === 0 || '_.-/'.indexOf(t[ti - 1]) !== -1) score += 10;
          if (ti > 0 && t[ti - 1] === t[ti - 1].toLowerCase() && t[ti] === t[ti].toUpperCase()) score += 8;

          lastMatchIdx = ti;
          qi++;
        } else {
          consecutive = 0;
        }
        ti++;
      }

      // All query chars must be matched
      if (qi < q.length) return -1;

      // Penalize longer targets slightly
      score -= (t.length - q.length) * 0.5;
      return Math.max(0, score);
    }

    function highlightMatch(name, query) {
      var q = query.toLowerCase();
      var n = name.toLowerCase();
      var html = '';
      var qi = 0;

      // Try substring match first for clean highlight
      var subIdx = n.indexOf(q);
      if (subIdx !== -1) {
        return name.substring(0, subIdx)
          + '<mark>' + name.substring(subIdx, subIdx + q.length) + '</mark>'
          + name.substring(subIdx + q.length);
      }

      // Fuzzy highlight
      for (var i = 0; i < name.length && qi < q.length; i++) {
        if (n[i] === q[qi]) {
          html += '<mark>' + name[i] + '</mark>';
          qi++;
        } else {
          html += name[i];
        }
      }
      html += name.substring(i);
      return html;
    }

    function updateDropdown(query) {
      if (!query || query.length < 1) {
        searchDropdown.style.display = 'none';
        currentResults = [];
        activeResultIndex = -1;
        return;
      }

      var results = [];
      allNodes.forEach(function(n) {
        var score = fuzzyScore(query, n.name);
        if (score >= 0) results.push({ node: n, score: score });
      });

      results.sort(function(a, b) { return b.score - a.score; });
      results = results.slice(0, MAX_RESULTS);
      currentResults = results;
      activeResultIndex = -1;

      if (results.length === 0) {
        searchDropdown.style.display = 'none';
        return;
      }

      searchDropdown.innerHTML = '';
      results.forEach(function(r, idx) {
        var div = document.createElement('div');
        div.className = 'search-result';
        div.dataset.index = idx;

        var dot = document.createElement('span');
        dot.className = 'search-result-dot';
        dot.style.background = THEME.nodeColors[r.node.kind];

        var name = document.createElement('span');
        name.className = 'search-result-name';
        name.innerHTML = highlightMatch(r.node.name, query);

        var kind = document.createElement('span');
        kind.className = 'search-result-kind';
        kind.textContent = r.node.kind;

        var file = document.createElement('span');
        file.className = 'search-result-file';
        file.textContent = r.node.filePath;

        div.appendChild(dot);
        div.appendChild(name);
        div.appendChild(kind);
        div.appendChild(file);
        searchDropdown.appendChild(div);

        div.addEventListener('mousedown', function(e) {
          e.preventDefault();
          selectResult(idx);
        });
      });

      searchDropdown.style.display = 'block';
    }

    function selectResult(idx) {
      if (idx < 0 || idx >= currentResults.length) return;
      var node = currentResults[idx].node;
      searchInput.value = node.name;
      searchDropdown.style.display = 'none';
      searchTerm = '';
      refreshGraph();
      centerOnNode(node.id);
    }

    function setActiveResult(idx) {
      var items = searchDropdown.querySelectorAll('.search-result');
      items.forEach(function(el) { el.classList.remove('active'); });
      activeResultIndex = idx;
      if (idx >= 0 && idx < items.length) {
        items[idx].classList.add('active');
        items[idx].scrollIntoView({ block: 'nearest' });
      }
    }

    searchInput.addEventListener('input', function(e) {
      var val = e.target.value;
      searchTerm = val.toLowerCase();
      updateDropdown(val);
      refreshGraph();
    });

    searchInput.addEventListener('keydown', function(e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveResult(Math.min(activeResultIndex + 1, currentResults.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveResult(Math.max(activeResultIndex - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (activeResultIndex >= 0) {
          selectResult(activeResultIndex);
        } else if (currentResults.length > 0) {
          selectResult(0);
        }
      } else if (e.key === 'Escape') {
        searchDropdown.style.display = 'none';
        searchInput.blur();
      }
    });

    searchInput.addEventListener('focus', function() {
      if (searchInput.value.length > 0) updateDropdown(searchInput.value);
    });

    searchInput.addEventListener('blur', function() {
      setTimeout(function() { searchDropdown.style.display = 'none'; }, 150);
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

      var details = [
        ['Kind', node.kind],
        ['File', node.filePath],
        ['Lines', node.startLine + (node.endLine ? ' – ' + node.endLine : '')],
      ];
      if (node.parentClass) details.push(['Class', node.parentClass]);
      if (node.parameters && node.parameters.length) details.push(['Params', node.parameters.join(', ')]);

      var dist = blastData[node.id];
      if (dist !== undefined) {
        var badge = dist === 0
          ? '<span class="info-blast-badge changed">Direct Change</span>'
          : '<span class="info-blast-badge nearby">Distance: ' + dist + '</span>';
        details.push(['Blast', badge]);
      } else {
        details.push(['Blast', '<span class="info-blast-badge unaffected">Unaffected</span>']);
      }

      document.getElementById('panel-details').innerHTML = details
        .map(function(d) { return '<div class="info-row"><span class="info-label">' + d[0] + '</span><span class="info-value">' + d[1] + '</span></div>'; })
        .join('');

      var incoming = allLinks.filter(function(l) { return (l.target && l.target.id || l.target) === node.id; });
      var outgoing = allLinks.filter(function(l) { return (l.source && l.source.id || l.source) === node.id; });

      var connEl = document.getElementById('panel-connections');
      connEl.innerHTML = '';

      function addConnSection(label, arrow, links, getNodeId) {
        if (!links.length) return;
        var header = document.createElement('div');
        header.style.marginTop = '4px';
        header.innerHTML = '<strong>' + label + ' (' + links.length + '):</strong>';
        connEl.appendChild(header);
        links.forEach(function(l) {
          var row = document.createElement('div');
          row.style.display = 'flex';
          row.style.alignItems = 'center';
          row.style.gap = '4px';
          row.style.padding = '1px 0';

          var text = document.createElement('span');
          text.style.flex = '1';
          var targetNode = getNodeId(l);
          var name = targetNode.name || targetNode;
          text.innerHTML = arrow + ' ' + name + ' <span style="opacity:0.5">(' + l.kind + ')</span>';
          row.appendChild(text);

          var nodeId = typeof targetNode === 'object' ? targetNode.id : targetNode;
          var btn = document.createElement('button');
          btn.className = 'center-btn';
          btn.textContent = 'Center';
          btn.addEventListener('click', function() { centerOnNode(nodeId); });
          row.appendChild(btn);

          connEl.appendChild(row);
        });
      }

      addConnSection('Outgoing', '→', outgoing, function(l) { return l.target; });
      addConnSection('Incoming', '←', incoming, function(l) { return l.source; });
    }

    document.getElementById('close-panel').addEventListener('click', function() {
      selectedNode = null;
      document.getElementById('info-panel').style.display = 'none';
      refreshGraph();
    });

    function applyFilters() {
      var visibleIds = new Set(allNodes.filter(function(n) { return activeKinds.has(n.kind); }).map(function(n) { return n.id; }));
      var filteredNodes = allNodes.filter(function(n) { return visibleIds.has(n.id); });
      var filteredLinks = allLinks.filter(function(l) {
        return visibleIds.has(l.source && l.source.id || l.source) && visibleIds.has(l.target && l.target.id || l.target);
      });
      Graph.graphData({ nodes: filteredNodes, links: filteredLinks });
    }

    // Inlined graph data
    var data = GRAPH_DATA_PLACEHOLDER;
    allNodes = data.nodes;
    allLinks = data.edges.map(function(e) { return { source: e.source, target: e.target, kind: e.kind }; });

    // Build adjacency from raw edges before 3d-force-graph mutates link objects
    buildAdjacency(allLinks);
    buildNodeIndex();
    buildChangesPanel();
    rebuildActiveChanged();

    Graph.graphData({ nodes: allNodes, links: allLinks });

    // Initial blast calculation after graph data is set
    recalcBlast();
  </script>
</body>
</html>`;
}
