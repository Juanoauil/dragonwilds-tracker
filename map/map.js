// Mapa local con Leaflet. Depende de window.MAP_DATA (markers.js) y window.App (index.html).
// Visibilidad en dos niveles: grupo (chips) y capa (checkbox). Un marcador se ve si ambos están activos.
(() => {
  const M = window.MAP_DATA;
  const App = window.App;
  const S = M.size;
  const BOUNDS = [[-S, 0], [0, S]];
  const PIN_COLOR = "#22c55e";
  const ICON_GROUPS = new Set(["dungeon", "boss"]);
  const SVG = {
    dungeon: '<svg viewBox="0 0 16 16" width="15" height="15"><path fill="currentColor" d="M2 15V7.5a6 6 0 0 1 12 0V15h-3V8a3 3 0 0 0-6 0v7z"/></svg>',
    boss: '<svg viewBox="0 0 16 16" width="14" height="14"><path fill="currentColor" d="M8 1C4.1 1 1.5 3.7 1.5 7c0 2 .9 3.4 2.3 4.2V14h2v-1.5h1.2V14h2v-1.5h1.2V14h2v-2.8c1.4-.8 2.3-2.2 2.3-4.2C14.5 3.7 11.9 1 8 1zM5.3 9.6a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2zm5.4 0a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2z"/></svg>',
  };
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ll = (x, y) => [-y, x];

  const layerById = new Map();
  for (const g of M.groups) for (const l of g.layers) layerById.set(l.id, { ...l, group: g });

  let map, renderer, pinGroup, addMode = false, filter = "";
  const built = new Map(); // layerId -> L.LayerGroup

  // ---------- Estado ----------
  const st = () => {
    const s = App.state;
    s.map = s.map || {};
    s.map.on = s.map.on || {};
    s.map.groups = s.map.groups || {};
    s.pins = s.pins || [];
    return s;
  };
  const groupOn = (g) => (g === "pins" ? !st().map.pinsHidden : st().map.groups[g.id] ?? g.on);
  const layerOn = (lay) => st().map.on[lay.id] ?? true;
  const visible = (lay) => groupOn(lay.group) && layerOn(lay);
  const isDone = (lay) => (lay.quest || lay.dungeon) && App.isDone(lay.quest || lay.dungeon);

  // ---------- Marcadores ----------
  function circleStyle(lay) {
    const done = isDone(lay);
    const small = lay.group.id.startsWith("res") || lay.group.id === "monster";
    return {
      renderer, radius: lay.group.id === "quest" ? 7 : small ? 3.5 : 6,
      weight: small ? 1 : 2, color: "#fff", opacity: small ? 0.85 : 1,
      fillColor: done ? "#8b8d96" : lay.group.color, fillOpacity: done ? 0.6 : 1,
    };
  }
  function divIcon(lay) {
    const size = lay.group.id === "boss" ? 26 : 28;
    return L.divIcon({
      className: "", iconSize: [size, size],
      html: `<div class="mk ${lay.group.id}${isDone(lay) ? " done" : ""}" style="width:${size}px;height:${size}px">${SVG[lay.group.id]}</div>`,
    });
  }

  function popupHtml(lay, p) {
    const name = p[2] || lay.label;
    const desc = p[3] || "";
    let action = "";
    if (lay.quest) action = `<button class="mp-btn" data-open-quest="${lay.quest}">${isDone(lay) ? "✓ Completada · " : ""}Ver misión</button>`;
    if (lay.dungeon) action = `<button class="mp-btn" data-open-dungeon="${lay.dungeon}">${isDone(lay) ? "✓ Completado · " : ""}Ver dungeon</button>`;
    const sub = name !== lay.label ? lay.label : lay.group.label;
    return `<b>${esc(name)}</b><div class="mp-sub">${esc(sub)}</div>${desc ? `<div class="mp-desc">${esc(desc)}</div>` : ""}${action}`;
  }

  function build(lay) {
    const g = L.layerGroup();
    const useIcon = ICON_GROUPS.has(lay.group.id);
    const s = useIcon ? null : circleStyle(lay);
    lay.pts.forEach((p, i) => {
      const m = useIcon ? L.marker(ll(p[0], p[1]), { icon: divIcon(lay) }) : L.circleMarker(ll(p[0], p[1]), s);
      m.bindPopup(() => popupHtml(lay, p), { maxWidth: 260 });
      m._pt = i;
      g.addLayer(m);
    });
    built.set(lay.id, g);
    return g;
  }

  function sync(lay) {
    if (!map) return;
    const on = visible(lay);
    const g = built.get(lay.id) || (on ? build(lay) : null);
    if (g) on ? g.addTo(map) : g.remove();
  }
  function syncAll() {
    for (const lay of layerById.values()) sync(lay);
    drawPins();
    updateCount();
  }

  function refreshStyles() {
    for (const [id, g] of built) {
      const lay = layerById.get(id);
      if (ICON_GROUPS.has(lay.group.id)) g.eachLayer((m) => m.setIcon(divIcon(lay)));
      else { const s = circleStyle(lay); g.eachLayer((m) => m.setStyle(s)); }
    }
  }

  function updateCount() {
    let n = 0;
    for (const lay of layerById.values()) if (visible(lay)) n += lay.pts.length;
    if (groupOn("pins")) n += st().pins.length;
    $("#mapCount").textContent = `${n.toLocaleString("es-AR")} marcador${n === 1 ? "" : "es"}`;
  }

  // ---------- Marcas propias ----------
  function pinPopup(pin) {
    return `<b>${esc(pin.name)}</b><div class="mp-sub">Mis marcas</div>${pin.note ? `<div class="mp-desc">${esc(pin.note)}</div>` : ""}
      <div class="mp-row"><button class="mp-btn plain" data-pin-edit="${pin.id}">Editar</button>
      <button class="mp-btn danger" data-pin-del="${pin.id}">Borrar</button></div>`;
  }
  function drawPins() {
    if (!pinGroup) return;
    pinGroup.clearLayers();
    if (!groupOn("pins")) return;
    for (const pin of st().pins) {
      const m = L.circleMarker(ll(pin.x, pin.y), { renderer, radius: 8, weight: 3, color: "#fff", fillColor: PIN_COLOR, fillOpacity: 1 });
      m.bindPopup(() => pinPopup(pin), { maxWidth: 260 });
      m._pinId = pin.id;
      pinGroup.addLayer(m);
    }
  }
  function addPin(latlng) {
    const name = prompt("Nombre de la marca:");
    if (!name || !name.trim()) return;
    const note = prompt("Nota (opcional):") || "";
    const pin = { id: Date.now().toString(36), x: Math.round(latlng.lng * 10) / 10, y: Math.round(-latlng.lat * 10) / 10, name: name.trim(), note: note.trim() };
    st().pins.push(pin);
    st().map.pinsHidden = false;
    App.save(); drawPins(); updateCount(); renderPanel();
    App.toast("Marca guardada");
  }
  function setAddMode(on) {
    addMode = on;
    $("#mapAdd").classList.toggle("active", on);
    $("#map").classList.toggle("adding", on);
    if (on) App.toast("Tocá el mapa donde querés la marca");
  }

  // ---------- Hoja de capas ----------
  function skeleton() {
    $("#mpGroups").innerHTML = `
      <div id="mpBrowse">
        <div class="mp-label">Grupos<span class="mp-actions"><button data-groups-none>Ocultar todo</button></span></div>
        <div class="mp-chips" id="mpChips"></div>
        <div class="mp-label">Capas<span class="mp-actions"><button data-layers-all>Todas</button><span class="sep">·</span><button data-layers-none>Ninguna</button><span class="sep" id="mpLayerCount"></span></span></div>
        <input type="search" class="mp-filter" id="mpFilter" placeholder="Filtrar capas..." autocomplete="off">
        <div id="mpList"></div>
      </div>
      <div id="mpResults" class="hidden"></div>`;
  }

  function shownGroups() { return M.groups.filter(groupOn); }

  function renderPanel() {
    const q = $("#mpSearch").value.trim().toLowerCase();
    $("#mpBrowse").classList.toggle("hidden", q.length >= 2);
    $("#mpResults").classList.toggle("hidden", q.length < 2);
    if (q.length >= 2) return renderResults(q);

    const chip = (id, label, color, on) =>
      `<button class="mp-chip${on ? " on" : ""}" data-chip="${id}" style="--c:${color}"><i></i>${esc(label)}</button>`;
    $("#mpChips").innerHTML = chip("pins", "Mis marcas", PIN_COLOR, groupOn("pins")) +
      M.groups.map((g) => chip(g.id, g.label, g.color, groupOn(g))).join("");

    const f = filter.toLowerCase();
    let total = 0;
    let html = "";
    if (groupOn("pins")) {
      const pins = st().pins.filter((p) => !f || p.name.toLowerCase().includes(f));
      html += `<div class="mp-sec"><i style="background:${PIN_COLOR}"></i>Mis marcas</div>` + (pins.length
        ? `<ul class="mp-list">${pins.map((p) => `<li><label><span>${esc(p.name)}</span><button class="mp-fit" data-go-pin="${p.id}" aria-label="Ver">◎</button></label></li>`).join("")}</ul>`
        : `<p class="mp-empty">${f ? "Sin coincidencias." : "Tocá “📍 Marca” o mantené apretado el mapa para crear una."}</p>`);
    }
    for (const g of shownGroups()) {
      const lays = g.layers.map((l) => layerById.get(l.id)).filter((l) => !f || l.label.toLowerCase().includes(f));
      total += g.layers.length;
      if (!lays.length) continue;
      html += `<div class="mp-sec"><i style="background:${g.color}"></i>${esc(g.label)}</div><ul class="mp-list">` +
        lays.map((l) => `<li><label class="${isDone(l) ? "done" : ""}"><input type="checkbox" data-layer="${l.id}" ${layerOn(l) ? "checked" : ""}>
          <span>${esc(l.label)}</span><small>${l.pts.length}</small>
          <button class="mp-fit" data-fit="${l.id}" aria-label="Ver en el mapa">◎</button></label></li>`).join("") + "</ul>";
    }
    if (!html) html = `<p class="mp-empty">No hay grupos activos. Prendé alguno arriba.</p>`;
    $("#mpList").innerHTML = html;
    $("#mpLayerCount").textContent = total;
  }

  function renderResults(q) {
    const res = [];
    st().pins.forEach((pin) => { if ((pin.name + " " + pin.note).toLowerCase().includes(q)) res.push([null, pin]); });
    for (const lay of layerById.values()) {
      const hitLayer = lay.label.toLowerCase().includes(q);
      lay.pts.forEach((p, i) => {
        if (res.length < 60 && (hitLayer || (p[2] || "").toLowerCase().includes(q) || (p[3] || "").toLowerCase().includes(q))) res.push([lay, i]);
      });
    }
    $("#mpResults").innerHTML = res.length ? `<ul class="mp-results">${res.map(([lay, i]) => {
      if (!lay) return `<li><button data-go-pin="${i.id}"><i style="background:${PIN_COLOR}"></i>${esc(i.name)}<small>Mis marcas</small></button></li>`;
      const p = lay.pts[i];
      const name = p[2] || lay.label;
      return `<li><button data-go="${lay.id}" data-i="${i}"><i style="background:${lay.group.color}"></i>${esc(name)}<small>${esc(lay.group.label)}${name !== lay.label ? " · " + esc(lay.label) : ""}</small></button></li>`;
    }).join("")}</ul>` : `<p class="mp-empty">Sin resultados.</p>`;
  }

  function ensureVisible(lay) {
    if (visible(lay)) return;
    st().map.groups[lay.group.id] = true;
    st().map.on[lay.id] = true;
    App.save(); sync(lay); updateCount();
  }

  function fitLayer(lay) {
    ensureVisible(lay);
    const pts = lay.pts.map((p) => ll(p[0], p[1]));
    if (pts.length === 1) map.setView(pts[0], 0.5);
    else map.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: 0.5 });
  }

  function goTo(lay, i) {
    ensureVisible(lay);
    const p = lay.pts[i];
    map.setView(ll(p[0], p[1]), Math.max(map.getZoom(), 0.5));
    built.get(lay.id).eachLayer((m) => { if (m._pt === i) m.openPopup(); });
    togglePanel(false);
  }

  function togglePanel(force) {
    const p = $("#mapPanel");
    const open = force === undefined ? p.classList.contains("hidden") : force;
    if (open) renderPanel();
    p.classList.toggle("hidden", !open);
    $(".map-actions").classList.toggle("hidden", open);
  }

  // ---------- Init ----------
  function init() {
    renderer = L.canvas({ padding: 0.5, tolerance: 8 });
    map = L.map("map", {
      crs: L.CRS.Simple, minZoom: -3.5, maxZoom: 2.5, zoomSnap: 0.25, zoomDelta: 0.5, preferCanvas: true,
      zoomControl: false, attributionControl: true, maxBounds: [[-S * 1.15, -S * 0.15], [S * 0.15, S * 1.15]],
      maxBoundsViscosity: 0.7, tapHold: true,
    });
    map.attributionControl.setPrefix(false).addAttribution(
      'Mapa y datos: <a href="https://dragonwilds.runescape.wiki" target="_blank" rel="noopener">Dragonwilds Wiki</a> (CC BY-NC-SA 3.0) · © Jagex');
    L.imageOverlay("map/ashenfall.webp", BOUNDS).addTo(map);
    const v = st().map.view;
    v ? map.setView(v.c, v.z) : map.fitBounds(BOUNDS);
    map.on("moveend", () => { st().map.view = { c: map.getCenter(), z: map.getZoom() }; App.save(); });

    pinGroup = L.layerGroup().addTo(map);
    syncAll();

    map.on("contextmenu", (e) => addPin(e.latlng));
    // preclick llega aunque el toque caiga sobre un marcador (con recursos activos hay miles).
    map.on("preclick", (e) => {
      if (!addMode) return;
      setAddMode(false);
      setTimeout(() => { map.closePopup(); addPin(e.latlng); }, 0);
    });

    // Botones dentro de los popups
    $("#map").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.openQuest) App.openItem("quests", b.dataset.openQuest);
      if (b.dataset.openDungeon) App.openItem("dungeons", b.dataset.openDungeon);
      if (b.dataset.pinDel) {
        if (!confirm("¿Borrar esta marca?")) return;
        st().pins = st().pins.filter((p) => p.id !== b.dataset.pinDel);
        App.save(); map.closePopup(); drawPins(); updateCount();
      }
      if (b.dataset.pinEdit) {
        const pin = st().pins.find((p) => p.id === b.dataset.pinEdit);
        const name = prompt("Nombre:", pin.name); if (name === null) return;
        const note = prompt("Nota:", pin.note); if (note === null) return;
        pin.name = name.trim() || pin.name; pin.note = note.trim();
        App.save(); map.closePopup(); drawPins();
      }
    });

    $("#mapLayers").addEventListener("click", () => togglePanel(true));
    $("#mapAdd").addEventListener("click", () => setAddMode(!addMode));
    $("#mapClose").addEventListener("click", () => togglePanel(false));
    $("#mapZoomIn").addEventListener("click", () => map.zoomIn());
    $("#mapZoomOut").addEventListener("click", () => map.zoomOut());
    $("#mapReset").addEventListener("click", () => map.fitBounds(BOUNDS));
    $("#mpSearch").addEventListener("input", renderPanel);

    skeleton();
    $("#mpFilter").addEventListener("input", (e) => { filter = e.target.value.trim(); renderPanel(); });

    const panel = $("#mpGroups");
    panel.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      e.preventDefault();
      const s = st().map;
      if (b.dataset.chip) {
        if (b.dataset.chip === "pins") s.pinsHidden = groupOn("pins");
        else { const g = M.groups.find((x) => x.id === b.dataset.chip); s.groups[g.id] = !groupOn(g); }
      }
      if (b.dataset.groupsNone !== undefined) { M.groups.forEach((g) => (s.groups[g.id] = false)); s.pinsHidden = true; }
      if (b.dataset.layersAll !== undefined || b.dataset.layersNone !== undefined) {
        const on = b.dataset.layersAll !== undefined;
        shownGroups().forEach((g) => g.layers.forEach((l) => (s.on[l.id] = on)));
      }
      if (b.dataset.fit) { fitLayer(layerById.get(b.dataset.fit)); togglePanel(false); return; }
      if (b.dataset.go) { goTo(layerById.get(b.dataset.go), +b.dataset.i); return; }
      if (b.dataset.goPin) {
        const pin = st().pins.find((p) => p.id === b.dataset.goPin);
        s.pinsHidden = false; drawPins(); updateCount();
        map.setView(ll(pin.x, pin.y), Math.max(map.getZoom(), 0.5));
        pinGroup.eachLayer((m) => { if (m._pinId === pin.id) m.openPopup(); });
        togglePanel(false);
        return;
      }
      App.save(); syncAll(); renderPanel();
    });
    panel.addEventListener("change", (e) => {
      const t = e.target;
      if (!t.dataset.layer) return;
      const lay = layerById.get(t.dataset.layer);
      st().map.on[lay.id] = t.checked;
      App.save(); sync(lay); updateCount();
    });
  }

  function resize() {
    const h = window.innerHeight - $("header").offsetHeight;
    $("#map").style.height = `${h}px`;
    if (map) map.invalidateSize();
  }
  window.addEventListener("resize", () => { if (!$("#mapView").classList.contains("hidden")) resize(); });

  window.MapView = {
    show() {
      resize();
      if (!map) init();
      else { map.invalidateSize(); refreshStyles(); updateCount(); }
    },
    hasLayer: (kind, id) => layerById.has(`${kind === "quests" ? "quest" : "dungeon"}:${id}`),
    focus(kind, id) {
      const lay = layerById.get(`${kind === "quests" ? "quest" : "dungeon"}:${id}`);
      if (lay) setTimeout(() => { fitLayer(lay); if (lay.pts.length === 1) goTo(lay, 0); }, 50);
    },
  };
})();
