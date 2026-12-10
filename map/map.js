// Mapa local con Leaflet. Depende de window.MAP_DATA (markers.js) y window.App (index.html).
(() => {
  const M = window.MAP_DATA;
  const App = window.App;
  const S = M.size;
  const BOUNDS = [[-S, 0], [0, S]];
  const RADIUS = { quest: 8, dungeon: 9, boss: 7, npc: 6, pin: 9 };
  const PIN_COLOR = "#4fe08a";
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ll = (x, y) => [-y, x];

  const layerById = new Map();
  for (const g of M.groups) for (const l of g.layers) layerById.set(l.id, { ...l, group: g });

  let map, renderer, pinGroup, addMode = false;
  const built = new Map(); // layerId -> L.LayerGroup

  const st = () => {
    const s = App.state;
    s.map = s.map || {};
    s.map.on = s.map.on || {};
    s.pins = s.pins || [];
    return s;
  };
  const isOn = (lay) => {
    const v = st().map.on[lay.id];
    return v === undefined ? lay.group.on : v;
  };
  const isDone = (lay) => (lay.quest || lay.dungeon) && App.isDone(lay.quest || lay.dungeon);

  // ---------- Capas ----------
  function style(lay) {
    const done = isDone(lay);
    return {
      renderer, radius: RADIUS[lay.group.id] || 3.5, weight: lay.group.id.startsWith("res") || lay.group.id === "monster" ? 1 : 2,
      color: done ? "#555" : "#111", fillColor: done ? "#777" : lay.group.color, fillOpacity: done ? 0.5 : 0.95,
    };
  }

  function popupHtml(lay, p) {
    const name = p[2] || lay.label;
    const desc = p[3] || "";
    let action = "";
    if (lay.quest) action = `<button class="mp-btn" data-open-quest="${lay.quest}">Ver misión${isDone(lay) ? " ✓" : ""}</button>`;
    if (lay.dungeon) action = `<button class="mp-btn" data-open-dungeon="${lay.dungeon}">Ver dungeon${isDone(lay) ? " ✓" : ""}</button>`;
    const sub = name !== lay.label ? `<div class="mp-sub">${esc(lay.label)}</div>` : "";
    return `<b>${esc(name)}</b>${sub}${desc ? `<div class="mp-desc">${esc(desc)}</div>` : ""}${action}`;
  }

  function build(lay) {
    const g = L.layerGroup();
    const s = style(lay);
    lay.pts.forEach((p, i) => {
      const m = L.circleMarker(ll(p[0], p[1]), s);
      m.bindPopup(() => popupHtml(lay, p), { maxWidth: 260 });
      m._pt = i;
      g.addLayer(m);
    });
    built.set(lay.id, g);
    return g;
  }

  function setLayer(lay, on, persist = true) {
    if (persist) st().map.on[lay.id] = on;
    if (!map) return;
    const g = built.get(lay.id) || (on ? build(lay) : null);
    if (!g) return;
    on ? g.addTo(map) : g.remove();
  }

  function refreshStyles() {
    for (const [id, g] of built) {
      const lay = layerById.get(id);
      const s = style(lay);
      g.eachLayer((m) => m.setStyle(s));
    }
  }

  // ---------- Marcas propias ----------
  function pinPopup(pin) {
    return `<b>${esc(pin.name)}</b>${pin.note ? `<div class="mp-desc">${esc(pin.note)}</div>` : ""}
      <div class="mp-row"><button class="mp-btn" data-pin-edit="${pin.id}">Editar</button>
      <button class="mp-btn danger" data-pin-del="${pin.id}">Borrar</button></div>`;
  }
  function drawPins() {
    pinGroup.clearLayers();
    if (st().map.pinsHidden) return;
    for (const pin of st().pins) {
      const m = L.circleMarker(ll(pin.x, pin.y), { renderer, radius: RADIUS.pin, weight: 3, color: "#0b2a17", fillColor: PIN_COLOR, fillOpacity: 1 });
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
    App.save(); drawPins(); renderPanel();
    App.toast("Marca guardada");
  }
  function setAddMode(on) {
    addMode = on;
    $("#mapAdd").classList.toggle("active", on);
    $("#map").classList.toggle("adding", on);
    if (on) App.toast("Tocá el mapa donde querés la marca");
  }

  // ---------- Panel de capas ----------
  function renderPanel() {
    const q = $("#mpSearch").value.trim().toLowerCase();
    const panel = $("#mpGroups");
    if (q.length >= 2) {
      const res = [];
      for (const lay of layerById.values()) {
        const hitLayer = lay.label.toLowerCase().includes(q);
        lay.pts.forEach((p, i) => {
          if (res.length < 60 && (hitLayer || (p[2] || "").toLowerCase().includes(q) || (p[3] || "").toLowerCase().includes(q))) res.push([lay, i]);
        });
      }
      st().pins.forEach((pin) => {
        if ((pin.name + " " + pin.note).toLowerCase().includes(q)) res.unshift([null, pin]);
      });
      panel.innerHTML = res.length ? `<ul class="mp-results">${res.map(([lay, i]) => {
        if (!lay) return `<li><button data-go-pin="${i.id}"><i style="background:${PIN_COLOR}"></i>${esc(i.name)}<small>Mis marcas</small></button></li>`;
        const p = lay.pts[i];
        return `<li><button data-go="${lay.id}" data-i="${i}"><i style="background:${lay.group.color}"></i>${esc(p[2] || lay.label)}<small>${esc(lay.group.label)}${p[2] && p[2] !== lay.label ? " · " + esc(lay.label) : ""}</small></button></li>`;
      }).join("")}</ul>` : `<p class="mp-empty">Sin resultados.</p>`;
      return;
    }
    const open = st().map.openGroups || {};
    const pins = st().pins;
    const pinsHtml = `
      <details class="mp-group" data-group="pins" ${open.pins ? "open" : ""}>
        <summary><input type="checkbox" data-toggle-pins ${st().map.pinsHidden ? "" : "checked"}><i style="background:${PIN_COLOR}"></i>Mis marcas<span>${pins.length}</span></summary>
        ${pins.length ? `<ul>${pins.map((p) => `<li><button class="mp-link" data-go-pin="${p.id}">${esc(p.name)}</button></li>`).join("")}</ul>`
          : `<p class="mp-empty">Mantené apretado el mapa o usá el botón ＋ para crear una.</p>`}
      </details>`;
    panel.innerHTML = pinsHtml + M.groups.map((g) => {
      const lays = g.layers.map((l) => layerById.get(l.id));
      const onCount = lays.filter(isOn).length;
      const total = lays.reduce((a, l) => a + l.pts.length, 0);
      return `
      <details class="mp-group" data-group="${g.id}" ${open[g.id] ? "open" : ""}>
        <summary><input type="checkbox" data-toggle-group="${g.id}" ${onCount === lays.length ? "checked" : ""} ${onCount && onCount < lays.length ? 'data-partial="1"' : ""}>
          <i style="background:${g.color}"></i>${esc(g.label)}<span>${total}</span></summary>
        <ul>${lays.map((l) => `<li><label class="${isDone(l) ? "done" : ""}"><input type="checkbox" data-layer="${l.id}" ${isOn(l) ? "checked" : ""}>
          <span>${esc(l.label)}${isDone(l) ? " ✓" : ""}</span><small>${l.pts.length}</small>
          <button class="mp-link" data-fit="${l.id}" aria-label="Ver en el mapa">◎</button></label></li>`).join("")}</ul>
      </details>`;
    }).join("");
    panel.querySelectorAll("[data-partial]").forEach((el) => (el.indeterminate = true));
  }

  function fitLayer(lay) {
    if (!isOn(lay)) { setLayer(lay, true); App.save(); }
    const pts = lay.pts.map((p) => ll(p[0], p[1]));
    if (pts.length === 1) map.setView(pts[0], 0.5);
    else map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 0.5 });
  }

  function goTo(lay, i) {
    if (!isOn(lay)) { setLayer(lay, true); App.save(); renderPanel(); }
    const p = lay.pts[i];
    map.setView(ll(p[0], p[1]), Math.max(map.getZoom(), 0.5));
    const g = built.get(lay.id);
    g.eachLayer((m) => { if (m._pt === i) m.openPopup(); });
    togglePanel(false);
  }

  function togglePanel(force) {
    const p = $("#mapPanel");
    const open = force === undefined ? p.classList.contains("hidden") : force;
    p.classList.toggle("hidden", !open);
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
    drawPins();
    for (const lay of layerById.values()) if (isOn(lay)) setLayer(lay, true, false);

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
        App.save(); map.closePopup(); drawPins(); renderPanel();
      }
      if (b.dataset.pinEdit) {
        const pin = st().pins.find((p) => p.id === b.dataset.pinEdit);
        const name = prompt("Nombre:", pin.name); if (name === null) return;
        const note = prompt("Nota:", pin.note); if (note === null) return;
        pin.name = name.trim() || pin.name; pin.note = note.trim();
        App.save(); map.closePopup(); drawPins(); renderPanel();
      }
    });

    $("#mapLayers").addEventListener("click", () => { renderPanel(); togglePanel(); });
    $("#mapAdd").addEventListener("click", () => setAddMode(!addMode));
    $("#mapClose").addEventListener("click", () => togglePanel(false));
    $("#mapZoomIn").addEventListener("click", () => map.zoomIn());
    $("#mapZoomOut").addEventListener("click", () => map.zoomOut());
    $("#mapReset").addEventListener("click", () => map.fitBounds(BOUNDS));
    $("#mpSearch").addEventListener("input", renderPanel);

    const panel = $("#mpGroups");
    panel.addEventListener("toggle", (e) => {
      const d = e.target.closest("details.mp-group"); if (!d) return;
      st().map.openGroups = { ...(st().map.openGroups || {}), [d.dataset.group]: d.open }; App.save();
    }, true);
    panel.addEventListener("click", (e) => {
      if (e.target.matches("summary input")) e.stopPropagation();
      const b = e.target.closest("button"); if (!b) return;
      e.preventDefault();
      if (b.dataset.fit) { fitLayer(layerById.get(b.dataset.fit)); renderPanel(); togglePanel(false); }
      if (b.dataset.go) goTo(layerById.get(b.dataset.go), +b.dataset.i);
      if (b.dataset.goPin) {
        const pin = st().pins.find((p) => p.id === b.dataset.goPin);
        st().map.pinsHidden = false; drawPins();
        map.setView(ll(pin.x, pin.y), Math.max(map.getZoom(), 0.5));
        pinGroup.eachLayer((m) => { if (m._pinId === pin.id) m.openPopup(); });
        togglePanel(false);
      }
    });
    panel.addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.layer) setLayer(layerById.get(t.dataset.layer), t.checked);
      if (t.dataset.toggleGroup) {
        const g = M.groups.find((x) => x.id === t.dataset.toggleGroup);
        g.layers.forEach((l) => setLayer(layerById.get(l.id), t.checked));
      }
      if (t.dataset.togglePins !== undefined) { st().map.pinsHidden = !t.checked; drawPins(); }
      App.save(); renderPanel();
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
      else { map.invalidateSize(); refreshStyles(); }
    },
    hasLayer: (kind, id) => layerById.has(`${kind === "quests" ? "quest" : "dungeon"}:${id}`),
    focus(kind, id) {
      const lay = layerById.get(`${kind === "quests" ? "quest" : "dungeon"}:${id}`);
      if (lay) setTimeout(() => { fitLayer(lay); if (lay.pts.length === 1) goTo(lay, 0); }, 50);
    },
  };
})();
