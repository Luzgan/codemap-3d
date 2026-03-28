import fs from "node:fs";
import path from "node:path";
import type { CodeGraph } from "../core/types.js";
import { clarityTheme } from "./templates/themes/clarity.js";
import { cyberpunkTheme } from "./templates/themes/cyberpunk.js";

export interface RenderOptions {
  theme?: string;
}

const themes: Record<string, typeof clarityTheme> = {
  clarity: clarityTheme,
  cyberpunk: cyberpunkTheme,
};

export function renderHtml(
  graph: CodeGraph,
  outputDir: string,
  options: RenderOptions = {},
): void {
  const theme = themes[options.theme ?? "clarity"] ?? clarityTheme;

  fs.mkdirSync(path.join(outputDir, "data"), { recursive: true });

  fs.writeFileSync(
    path.join(outputDir, "data", "graph.json"),
    JSON.stringify(graph, null, 2),
  );

  const html = generateHtml(theme).replace(
    "GRAPH_DATA_PLACEHOLDER",
    JSON.stringify(graph),
  );
  fs.writeFileSync(path.join(outputDir, "index.html"), html);
}

function generateHtml(theme: typeof clarityTheme): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CodeMap 3D</title>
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
      width: 280px;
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
    .stat-row {
      display: flex;
      justify-content: space-between;
      padding: 4px 0;
      font-size: 12px;
    }
    .stat-label { color: ${theme.search.placeholder}; }
    .stat-value { font-weight: 600; color: ${theme.panel.text}; }

    /* ── Legend ── */
    #legend {
      padding: 10px 14px;
      border-top: 1px solid ${theme.panel.border};
      font-size: 11px;
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: auto;
    }
    .legend-item { display: flex; align-items: center; gap: 4px; }
    .legend-dot { width: 8px; height: 8px; border-radius: 50%; }
    .legend-sep { width: 1px; background: ${theme.panel.border}; align-self: stretch; }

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
  </style>
</head>
<body>
  <!-- Top navigation bar -->
  <div id="topbar">
    <div id="topbar-brand">CodeMap<span>Explorer</span></div>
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
      <button class="topbar-action" id="export-btn">Export Graph</button>
    </div>
  </div>

  <!-- Main content -->
  <div id="main">
    <!-- Left sidebar -->
    <div id="sidebar">
      <div class="sidebar-section">
        <div class="sidebar-section-title">Graph Summary</div>
        <div id="stats-container"></div>
      </div>
      <div id="legend">
        <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.file}"></span>File</div>
        <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.class}"></span>Class</div>
        <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.function}"></span>Func</div>
        <div class="legend-item"><span class="legend-dot" style="background:${theme.nodeColors.method}"></span>Method</div>
        <div class="legend-sep"></div>
        <div class="legend-item"><span style="width:14px;height:2px;background:${theme.edgeColors.calls};display:inline-block"></span>Calls</div>
        <div class="legend-item"><span style="width:14px;height:2px;background:repeating-linear-gradient(to right,${theme.edgeColors.imports},${theme.edgeColors.imports} 3px,transparent 3px,transparent 6px);display:inline-block"></span>Imports</div>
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
    var MAX_RESULTS = 20;

    var allNodes = [];
    var allLinks = [];
    var activeKinds = new Set(['file', 'class', 'function', 'method']);
    var searchTerm = '';
    var selectedNode = null;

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
      Graph.nodeColor(Graph.nodeColor());
    }

    // ── Fuzzy search ──
    var searchInput = document.getElementById('search-input');
    var searchDropdown = document.getElementById('search-dropdown');
    var activeResultIndex = -1;
    var currentResults = [];

    function fuzzyScore(query, target) {
      var q = query.toLowerCase();
      var t = target.toLowerCase();
      var subIdx = t.indexOf(q);
      if (subIdx !== -1) {
        var bonus = subIdx === 0 ? 200 : 100;
        return bonus + (q.length / t.length) * 50;
      }
      var qi = 0, ti = 0, score = 0, consecutive = 0, lastMatchIdx = -2;
      while (qi < q.length && ti < t.length) {
        if (q[qi] === t[ti]) {
          consecutive = (ti === lastMatchIdx + 1) ? consecutive + 1 : 1;
          score += consecutive * 3;
          if (ti === 0 || '_.-/'.indexOf(t[ti - 1]) !== -1) score += 10;
          if (ti > 0 && t[ti - 1] === t[ti - 1].toLowerCase() && t[ti] === t[ti].toUpperCase()) score += 8;
          lastMatchIdx = ti;
          qi++;
        } else { consecutive = 0; }
        ti++;
      }
      if (qi < q.length) return -1;
      score -= (t.length - q.length) * 0.5;
      return Math.max(0, score);
    }

    function highlightMatch(name, query) {
      var q = query.toLowerCase(), n = name.toLowerCase();
      var subIdx = n.indexOf(q);
      if (subIdx !== -1) {
        return name.substring(0, subIdx) + '<mark>' + name.substring(subIdx, subIdx + q.length) + '</mark>' + name.substring(subIdx + q.length);
      }
      var html = '', qi = 0, i;
      for (i = 0; i < name.length && qi < q.length; i++) {
        if (n[i] === q[qi]) { html += '<mark>' + name[i] + '</mark>'; qi++; }
        else { html += name[i]; }
      }
      html += name.substring(i);
      return html;
    }

    function updateDropdown(query) {
      if (!query || query.length < 1) { searchDropdown.style.display = 'none'; currentResults = []; activeResultIndex = -1; return; }
      var results = [];
      allNodes.forEach(function(n) {
        var score = fuzzyScore(query, n.name);
        if (score >= 0) results.push({ node: n, score: score });
      });
      results.sort(function(a, b) { return b.score - a.score; });
      results = results.slice(0, MAX_RESULTS);
      currentResults = results;
      activeResultIndex = -1;
      if (results.length === 0) { searchDropdown.style.display = 'none'; return; }
      searchDropdown.innerHTML = '';
      results.forEach(function(r, idx) {
        var div = document.createElement('div');
        div.className = 'search-result';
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
        div.appendChild(dot); div.appendChild(name); div.appendChild(kind); div.appendChild(file);
        searchDropdown.appendChild(div);
        div.addEventListener('mousedown', function(e) { e.preventDefault(); selectResult(idx); });
      });
      searchDropdown.style.display = 'block';
    }

    function selectResult(idx) {
      if (idx < 0 || idx >= currentResults.length) return;
      var node = currentResults[idx].node;
      searchInput.value = node.name;
      searchDropdown.style.display = 'none';
      searchTerm = '';
      Graph.nodeColor(Graph.nodeColor());
      centerOnNode(node.id);
    }

    function setActiveResult(idx) {
      var items = searchDropdown.querySelectorAll('.search-result');
      items.forEach(function(el) { el.classList.remove('active'); });
      activeResultIndex = idx;
      if (idx >= 0 && idx < items.length) { items[idx].classList.add('active'); items[idx].scrollIntoView({ block: 'nearest' }); }
    }

    searchInput.addEventListener('input', function(e) {
      searchTerm = e.target.value.toLowerCase();
      updateDropdown(e.target.value);
      Graph.nodeColor(Graph.nodeColor());
    });
    searchInput.addEventListener('keydown', function(e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActiveResult(Math.min(activeResultIndex + 1, currentResults.length - 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveResult(Math.max(activeResultIndex - 1, 0)); }
      else if (e.key === 'Enter') { e.preventDefault(); selectResult(activeResultIndex >= 0 ? activeResultIndex : 0); }
      else if (e.key === 'Escape') { searchDropdown.style.display = 'none'; searchInput.blur(); }
    });
    searchInput.addEventListener('focus', function() { if (searchInput.value.length > 0) updateDropdown(searchInput.value); });
    searchInput.addEventListener('blur', function() { setTimeout(function() { searchDropdown.style.display = 'none'; }, 150); });

    // ── Graph ──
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
        return '<div style="padding:4px 8px;background:rgba(0,0,0,0.8);color:#fff;border-radius:4px;font-size:12px">'
          + n.name + ' <span style="opacity:0.6">(' + n.kind + ')</span></div>';
      })
      .nodeVal(function(n) { return NODE_SIZES[n.kind] || 3; })
      .nodeColor(function(n) {
        if (selectedNode && n.id === selectedNode.id) return '#ffffff';
        if (searchTerm && !n.name.toLowerCase().includes(searchTerm)) return THEME.nodeColors[n.kind] + '30';
        return THEME.nodeColors[n.kind];
      })
      .linkColor(function(l) { return (THEME.edgeColors[l.kind] || THEME.edgeColors.calls) + '99'; })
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
        Graph.nodeColor(Graph.nodeColor());
      })
      .onBackgroundClick(function() {
        selectedNode = null;
        document.getElementById('info-panel').style.display = 'none';
        Graph.nodeColor(Graph.nodeColor());
      });

    // ── Filters ──
    document.querySelectorAll('.filter-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var kind = btn.dataset.kind;
        btn.classList.toggle('active');
        if (activeKinds.has(kind)) activeKinds.delete(kind);
        else activeKinds.add(kind);
        applyFilters();
      });
    });

    // ── Info panel ──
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

      document.getElementById('panel-details').innerHTML = details
        .map(function(d) { return '<div class="info-row"><span class="info-label">' + d[0] + '</span><span class="info-value">' + d[1] + '</span></div>'; })
        .join('');

      var incoming = allLinks.filter(function(l) { return (l.target && l.target.id || l.target) === node.id; });
      var outgoing = allLinks.filter(function(l) { return (l.source && l.source.id || l.source) === node.id; });

      var connEl = document.getElementById('panel-connections');
      connEl.innerHTML = '';

      function addConnSection(label, arrow, links, getNode) {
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
          var targetNode = getNode(l);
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

    // ── Export ──
    document.getElementById('export-btn').addEventListener('click', function() {
      var dataStr = JSON.stringify({
        nodes: allNodes.map(function(n) { return { id: n.id, name: n.name, kind: n.kind, filePath: n.filePath }; }),
        edges: allLinks.map(function(l) { return { source: l.source.id || l.source, target: l.target.id || l.target, kind: l.kind }; })
      }, null, 2);
      var blob = new Blob([dataStr], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'codemap-export.json';
      a.click();
    });

    // ── Stats sidebar ──
    function updateStats() {
      var files = allNodes.filter(function(n) { return n.kind === 'file'; }).length;
      var classes = allNodes.filter(function(n) { return n.kind === 'class'; }).length;
      var functions = allNodes.filter(function(n) { return n.kind === 'function' || n.kind === 'method'; }).length;
      var calls = allLinks.filter(function(l) { return l.kind === 'calls'; }).length;
      var imports = allLinks.filter(function(l) { return l.kind === 'imports'; }).length;
      var el = document.getElementById('stats-container');
      el.innerHTML = [
        ['Files', files],
        ['Classes', classes],
        ['Functions', functions],
        ['Call edges', calls],
        ['Import edges', imports],
        ['Total nodes', allNodes.length],
      ].map(function(s) {
        return '<div class="stat-row"><span class="stat-label">' + s[0] + '</span><span class="stat-value">' + s[1] + '</span></div>';
      }).join('');
    }

    // ── Init ──
    var data = GRAPH_DATA_PLACEHOLDER;
    allNodes = data.nodes;
    allLinks = data.edges.map(function(e) { return { source: e.source, target: e.target, kind: e.kind }; });
    Graph.graphData({ nodes: allNodes, links: allLinks });
    updateStats();
  </script>
</body>
</html>`;
}
