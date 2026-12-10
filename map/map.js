// Mapa local con Leaflet. Depende de window.MAP_DATA (markers.js) y window.App (index.html).
// Un solo concepto de filtro: chips arriba del mapa. "En curso" muestra los puntos de tus misiones activas,
// y la tarjeta de abajo te lleva de punto en punto.
(() => {
  const M = window.MAP_DATA;
  const App = window.App;
  const S = M.size;
  const BOUNDS = [[-S, 0], [0, S]];
  const PIN_COLOR = "#22c55e";
  const LIVE_COLOR = "#ef4444";
  const ICON_GROUPS = new Set(["quest", "dungeon", "boss"]);
  const SVG = {
    quest: "<b>!</b>",
    dungeon: '<svg viewBox="0 0 16 16" width="15" height="15"><path fill="currentColor" d="M2 15V7.5a6 6 0 0 1 12 0V15h-3V8a3 3 0 0 0-6 0v7z"/></svg>',
    boss: '<svg viewBox="0 0 16 16" width="14" height="14"><path fill="currentColor" d="M8 1C4.1 1 1.5 3.7 1.5 7c0 2 .9 3.4 2.3 4.2V14h2v-1.5h1.2V14h2v-1.5h1.2V14h2v-2.8c1.4-.8 2.3-2.2 2.3-4.2C14.5 3.7 11.9 1 8 1zM5.3 9.6a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2zm5.4 0a1.6 1.6 0 1 1 0-3.2 1.6 1.6 0 0 1 0 3.2z"/></svg>',
  };
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ll = (x, y) => [-y, x];
  const QUESTS = window.TRACKER_DATA.quests;

  const layerById = new Map();
  for (const g of M.groups) for (const l of g.layers) layerById.set(l.id, { ...l, group: g });
  const groupById = new Map(M.groups.map((g) => [g.id, g]));

  let map, renderer, pinGroup, addMode = false;
  let peek = null;          // capa que se muestra puntualmente (búsqueda / "Ver en el mapa")
  let cardIdx = 0, cardHidden = false;
  const built = new Map();  // layerId -> L.LayerGroup

  // ---------- Estado ----------
  const st = () => {
    const s = App.state;
    s.map = s.map || {};
    s.map.chips = s.map.chips || {};
    s.pins = s.pins || [];
    return s;
  };
  const DEFAULTS = { live: true, pins: true, quest: false };
  const chipOn = (id) => st().map.chips[id] ?? DEFAULTS[id] ?? groupById.get(id)?.on ?? false;
  const isDone = (lay) => (lay.quest || lay.dungeon) && App.isDone(lay.quest || lay.dungeon);
  const activeIds = () => QUESTS.filter((q) => App.isActive(q.id)).map((q) => q.id);
  const visible = (lay) => {
    if (peek === lay.id) return true;
    if (lay.quest) return chipOn("quest") || (chipOn("live") && App.isActive(lay.quest));
    return chipOn(lay.group.id);
  };

  // Puntos de las misiones en curso, en orden de la guía (para la tarjeta).
  function livePoints() {
    const out = [];
    for (const id of activeIds()) {
      const lay = layerById.get("quest:" + id);
      if (lay) lay.pts.forEach((_, i) => out.push({ lay, i }));
    }
    return out;
  }

  // ---------- Marcadores ----------
  function circleStyle(lay) {
    const small = lay.group.id.startsWith("res") || lay.group.id === "monster";
    return {
      renderer, radius: small ? 3.5 : 6, weight: small ? 1 : 2, color: "#fff", opacity: small ? 0.85 : 1,
      fillColor: lay.group.color, fillOpacity: 1,
    };
  }
  // Misiones: en curso = rojo con pulso; sin activar = oscuro con borde rojo; hecha = gris con tilde.
  function divIcon(lay) {
    const live = lay.quest && App.isActive(lay.quest);
    const size = lay.group.id === "boss" ? 26 : lay.group.id === "quest" ? (live ? 34 : 26) : 28;
    const inner = lay.quest && isDone(lay) ? "<b>✓</b>" : SVG[lay.group.id];
    return L.divIcon({
      className: "", iconSize: [size, size],
      html: `<div class="mk ${lay.group.id}${live ? " live" : ""}${isDone(lay) ? " done" : ""}" style="width:${size}px;height:${size}px">${inner}</div>`,
    });
  }

  const WIKI = "https://dragonwilds.runescape.wiki/w/";
  function wikiUrl(lay) {
    const D = window.TRACKER_DATA;
    if (lay.quest) return (D.quests.find((q) => q.id === lay.quest) || {}).wiki;
    if (lay.dungeon) return (D.dungeons.find((d) => d.id === lay.dungeon) || {}).wiki;
    return lay.wiki ? WIKI + encodeURIComponent(lay.wiki.replace(/ /g, "_")).replace(/%2F/g, "/") : null;
  }

  function popupHtml(lay, p) {
    const name = p[2] || lay.label;
    const desc = p[3] || "";
    let action = "";
    if (lay.quest) {
      const on = App.isActive(lay.quest);
      action = `<button class="mp-btn" data-open-quest="${lay.quest}">${isDone(lay) ? "✓ Completada · " : ""}Ver misión</button>` +
        (isDone(lay) ? "" : `<button class="mp-btn live${on ? " on" : ""}" data-activate="${lay.quest}">${on ? "✓ En curso" : "▶ Activar"}</button>`);
    }
    if (lay.dungeon) action = `<button class="mp-btn" data-open-dungeon="${lay.dungeon}">${isDone(lay) ? "✓ Completado · " : ""}Ver dungeon</button>`;
    const url = wikiUrl(lay);
    const wiki = url ? `<a class="mp-btn plain" href="${esc(url)}" target="_blank" rel="noopener">Wiki <small>EN ↗</small></a>` : "";
    const sub = name !== lay.label ? lay.label : lay.group.label;
    return `<b>${esc(name)}</b><div class="mp-sub">${esc(sub)}</div>${desc ? `<div class="mp-desc">${esc(desc)}</div>` : ""}` +
      (action || wiki ? `<div class="mp-row">${action}${wiki}</div>` : "");
  }

  function build(lay) {
    const g = L.layerGroup();
    const useIcon = ICON_GROUPS.has(lay.group.id);
    const s = useIcon ? null : circleStyle(lay);
    lay.pts.forEach((p, i) => {
      const m = useIcon ? L.marker(ll(p[0], p[1]), { icon: divIcon(lay) }) : L.circleMarker(ll(p[0], p[1]), s);
      m.bindPopup(() => popupHtml(lay, p), { maxWidth: 290, minWidth: lay.quest ? 262 : 0 });
      m._pt = i;
      m._lay = lay.id;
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
  function refreshStyles() {
    for (const [id, g] of built) {
      const lay = layerById.get(id);
      if (ICON_GROUPS.has(lay.group.id)) g.eachLayer((m) => m.setIcon(divIcon(lay)));
    }
  }
  function syncAll() {
    for (const lay of layerById.values()) sync(lay);
    drawPins();
    refreshStyles();
    renderChips();
    renderCard();
  }

  // ---------- Chips ----------
  function chipList() {
    const order = M.groups.filter((g) => g.id !== "monster").concat(M.groups.filter((g) => g.id === "monster"));
    return [
      { id: "live", label: "En curso", color: LIVE_COLOR, badge: activeIds().length },
      { id: "pins", label: "Mis marcas", color: PIN_COLOR, badge: st().pins.length || "" },
      ...order.map((g) => ({ id: g.id, label: g.id === "quest" ? "Todas las misiones" : g.label, color: g.color })),
    ];
  }
  function renderChips() {
    $("#mpChips").innerHTML = chipList().map((c) =>
      `<button class="mchip${chipOn(c.id) && c.badge !== 0 ? " on" : ""}" data-chip="${c.id}" style="--c:${c.color}"><i></i>${esc(c.label)}` +
      `${c.badge !== undefined && c.badge !== "" ? `<em>${c.badge}</em>` : ""}</button>`).join("");
  }

  // ---------- Tarjeta de misión en curso ----------
  // Qué se hace en cada punto: se busca el paso de la guía que nombra ese lugar (por palabras en común).
  const STOP = new Set(["the", "and", "of", "here", "point", "starting", "location", "con", "del", "las", "los", "una", "que", "por", "para"]);
  const words = (s, minLen) => new Set((s.toLowerCase().match(/[a-záéíóúñü']+/g) || []).filter((w) => w.length >= minLen && !STOP.has(w)));
  const quest = (id) => QUESTS.find((q) => q.id === id);
  const section = (q, re) => (q.sections.find((s) => re.test(s.title)) || { items: [] }).items;
  function stepFor(lay, i) {
    const p = lay.pts[i];
    const q = quest(lay.quest);
    if ((p[3] || "").startsWith("Inicio de la misión")) return { start: section(q, /^Dónde empieza/).join(" ") };
    const name = words(String(p[2] || "").replace(/\[.*?\]/g, ""), 3);
    if (!name.size) return null;
    const steps = section(q, /^Pasos/);
    let best = -1, score = 0;
    steps.forEach((s, k) => {
      const w = words(s, 3);
      let n = 0; name.forEach((x) => { if (w.has(x)) n++; });
      if (n > score) { score = n; best = k; }
    });
    return best >= 0 ? { step: best } : null;
  }
  let cardOpen = false;

  function renderCard() {
    const el = $("#mapCard");
    const pts = livePoints();
    const show = !!map && chipOn("live") && pts.length > 0 && !cardHidden;
    el.classList.toggle("hidden", !show);
    if (!show) { $(".mfab").style.bottom = ""; $(".mfab").classList.remove("hidden"); return; }
    cardIdx = ((cardIdx % pts.length) + pts.length) % pts.length;
    const { lay, i } = pts[cardIdx];
    const p = lay.pts[i];
    const nQuests = activeIds().filter((id) => layerById.has("quest:" + id)).length;
    const qPts = pts.filter((x) => x.lay === lay);
    const k = qPts.findIndex((x) => x.i === i) + 1;
    const q = quest(lay.quest);
    const steps = section(q, /^Pasos/);
    const items = section(q, /^Objetos/);
    const hit = stepFor(lay, i);
    const here = hit?.start ? `<div class="mc-here"><small>Dónde empieza</small>${App.md(hit.start)}</div>`
      : hit ? `<div class="mc-here"><small>Paso ${hit.step + 1}</small>${App.md(steps[hit.step])}</div>`
      : p[3] ? `<div class="mc-here"><small>Nota del mapa</small>${esc(p[3])}</div>` : "";
    const detail = cardOpen ? `
      <div class="mc-detail">
        ${items.length ? `<div class="mc-lbl">Objetos y requisitos</div><ul class="mc-items">${items.map((x) => `<li>${App.md(x)}</li>`).join("")}</ul>` : ""}
        <div class="mc-lbl">Pasos</div>
        <ul class="mc-steps">${steps.map((s, n) => `<li class="${hit && hit.step === n ? "hit" : ""}"><label>
          <input type="checkbox" data-mstep="${lay.quest}" data-i="${n}" ${App.stepDone(lay.quest, n) ? "checked" : ""}>
          <span>${n + 1}. ${App.md(s)}</span></label></li>`).join("")}</ul>
      </div>` : "";
    el.innerHTML = `
      <div class="mc-head">
        <button class="mc-quest" data-open-quest="${lay.quest}"><small>En curso${nQuests > 1 ? ` · ${nQuests} misiones` : ""}</small><b>${esc(lay.label)} ›</b></button>
        <button class="mc-x" data-card-x aria-label="Ocultar">✕</button>
      </div>
      <div class="mc-nav">
        <button class="mc-step" data-card-step="-1" aria-label="Anterior">‹</button>
        <button class="mc-pt" data-card-go><span>${esc(p[2] || lay.label)}</span><small>Punto ${k} de ${qPts.length} · tocá para verlo</small></button>
        <button class="mc-step" data-card-step="1" aria-label="Siguiente">›</button>
      </div>
      ${here}
      ${detail}
      <button class="mc-more" data-card-more>${cardOpen ? "Ocultar pasos ▴" : `Pasos y objetos (${steps.length}) ▾`}</button>`;
    if (cardOpen) el.querySelector(".mc-steps .hit")?.scrollIntoView({ block: "nearest" });
    $(".mfab").style.bottom = `${el.offsetHeight + 42}px`;
    $(".mfab").classList.toggle("hidden", cardOpen); // con los pasos abiertos, los botones tapaban los chips
  }

  let ring;
  function flyToPoint(lay, i) {
    const p = lay.pts[i];
    map.setView(ll(p[0], p[1]), Math.max(map.getZoom(), 0.5));
    if (ring) ring.remove();
    ring = L.circleMarker(ll(p[0], p[1]), { renderer, radius: 26, weight: 3, color: "#fff", fill: false, interactive: false }).addTo(map);
    setTimeout(() => { if (ring) { ring.remove(); ring = null; } }, 1400);
  }

  function fitPoints(list) {
    const pts = list.map(({ lay, i }) => ll(lay.pts[i][0], lay.pts[i][1]));
    if (pts.length === 1) map.setView(pts[0], 0.5);
    else if (pts.length) map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [40, 130], paddingBottomRight: [40, 200], maxZoom: 0.5 });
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
    if (!chipOn("pins")) return;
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
    st().map.chips.pins = true;
    App.save(); syncAll();
    App.toast("Marca guardada");
  }
  function setAddMode(on) {
    addMode = on;
    $("#mapAdd").classList.toggle("active", on);
    $("#map").classList.toggle("adding", on);
    if (on) App.toast("Tocá el mapa donde querés la marca");
  }

  // ---------- Búsqueda ----------
  function renderResults() {
    const q = $("#mpSearch").value.trim().toLowerCase();
    const box = $("#mpResults");
    box.classList.toggle("hidden", q.length < 2);
    if (q.length < 2) return;
    // Ranking: nombre que empieza con la búsqueda > nombre que la contiene > capa > descripción.
    const scored = [];
    st().pins.forEach((pin) => { if ((pin.name + " " + pin.note).toLowerCase().includes(q)) scored.push([0, null, pin]); });
    for (const lay of layerById.values()) {
      const label = lay.label.toLowerCase();
      lay.pts.forEach((p, i) => {
        const name = (p[2] || lay.label).toLowerCase();
        const score = name.startsWith(q) ? 1 : name.includes(q) ? 2 : label.includes(q) ? 3 : (p[3] || "").toLowerCase().includes(q) ? 4 : 0;
        if (score) scored.push([score, lay, i]);
      });
    }
    // Agrupa puntos con el mismo nombre en la misma capa: "Iron Ore Node · 23 ubicaciones".
    const rows = new Map();
    for (const [score, lay, i] of scored.sort((a, b) => a[0] - b[0])) {
      const key = lay ? lay.id + "|" + (lay.pts[i][2] || lay.label) : "pin|" + i.id;
      if (rows.has(key)) rows.get(key).idx.push(i);
      else rows.set(key, { lay, idx: [i] });
    }
    const res = [...rows.values()].slice(0, 50);
    box.innerHTML = res.length ? `<ul class="mp-results">${res.map(({ lay, idx }) => {
      if (!lay) return `<li><button data-go-pin="${idx[0].id}"><i style="background:${PIN_COLOR}"></i>${esc(idx[0].name)}<small>Mis marcas</small></button></li>`;
      const name = lay.pts[idx[0]][2] || lay.label;
      const where = idx.length > 1 ? ` · ${idx.length} ubicaciones` : "";
      return `<li><button data-go="${lay.id}" data-i="${idx.join(",")}"><i style="background:${lay.group.color}"></i>${esc(name)}<small>${esc(lay.group.label)}${name !== lay.label ? " · " + esc(lay.label) : ""}${where}</small></button></li>`;
    }).join("")}</ul>` : `<p class="mp-empty">Sin resultados.</p>`;
  }
  function closeSearch() {
    $("#mpSearch").value = "";
    $("#mpSearch").blur();
    $("#mpResults").classList.add("hidden");
  }

  function reveal(lay) {
    if (!visible(lay)) { peek = lay.id; syncAll(); }
  }
  function goTo(lay, i) {
    reveal(lay);
    const p = lay.pts[i];
    map.setView(ll(p[0], p[1]), Math.max(map.getZoom(), 0.5));
    built.get(lay.id).eachLayer((m) => { if (m._pt === i) m.openPopup(); });
  }

  // ---------- Init ----------
  function init() {
    // Limpia claves del diseño anterior (capas sueltas, foco, etc.).
    ["on", "groups", "pinsHidden", "openGroups", "focus", "questMode"].forEach((k) => delete st().map[k]);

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

    map.on("contextmenu", (e) => addPin(e.latlng));
    // preclick llega aunque el toque caiga sobre un marcador.
    map.on("preclick", (e) => {
      if (!$("#mpResults").classList.contains("hidden")) closeSearch();
      if (!addMode) return;
      setAddMode(false);
      setTimeout(() => { map.closePopup(); addPin(e.latlng); }, 0);
    });
    // Tocar un punto de una misión en curso sincroniza la tarjeta.
    map.on("popupopen", (e) => {
      const m = e.popup._source;
      if (!m || !m._lay) return;
      const idx = livePoints().findIndex((x) => x.lay.id === m._lay && x.i === m._pt);
      if (idx >= 0) { cardIdx = idx; renderCard(); }
    });

    // Botones dentro de los popups y de la tarjeta
    $("#mapView").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.openQuest) return App.openItem("quests", b.dataset.openQuest);
      if (b.dataset.openDungeon) return App.openItem("dungeons", b.dataset.openDungeon);
      if (b.dataset.activate) {
        const id = b.dataset.activate, on = !App.isActive(id);
        App.setActive(id, on);
        if (on) { st().map.chips.live = true; cardHidden = false; }
        syncAll();
        const lay = layerById.get("quest:" + id);
        if (visible(lay)) map.eachLayer((m) => m.isPopupOpen && m.isPopupOpen() && m._lay === lay.id && m.setPopupContent(popupHtml(lay, lay.pts[m._pt])));
        else map.closePopup();
        return;
      }
      if (b.dataset.cardX !== undefined) { cardHidden = true; renderCard(); return; }
      if (b.dataset.cardMore !== undefined) { cardOpen = !cardOpen; renderCard(); return; }
      if (b.dataset.cardStep) {
        cardIdx += +b.dataset.cardStep; renderCard();
        const pts = livePoints(); const { lay, i } = pts[cardIdx];
        map.closePopup(); flyToPoint(lay, i);
        return;
      }
      if (b.dataset.cardGo !== undefined) { const { lay, i } = livePoints()[cardIdx]; goTo(lay, i); return; }
      if (b.dataset.pinDel) {
        if (!confirm("¿Borrar esta marca?")) return;
        st().pins = st().pins.filter((p) => p.id !== b.dataset.pinDel);
        App.save(); map.closePopup(); syncAll();
      }
      if (b.dataset.pinEdit) {
        const pin = st().pins.find((p) => p.id === b.dataset.pinEdit);
        const name = prompt("Nombre:", pin.name); if (name === null) return;
        const note = prompt("Nota:", pin.note); if (note === null) return;
        pin.name = name.trim() || pin.name; pin.note = note.trim();
        App.save(); map.closePopup(); drawPins();
      }
    });

    $("#mapCard").addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.mstep) App.setStep(t.dataset.mstep, +t.dataset.i, t.checked);
    });

    $("#mpChips").addEventListener("click", (e) => {
      const b = e.target.closest("[data-chip]"); if (!b) return;
      const id = b.dataset.chip;
      if (id === "live") {
        if (!activeIds().length) { App.toast("Activá una misión desde su tarjeta o desde un punto del mapa"); return; }
        // Si la tarjeta estaba oculta, el primer toque la vuelve a mostrar.
        if (chipOn("live") && cardHidden) { cardHidden = false; renderCard(); fitPoints(livePoints()); return; }
      }
      st().map.chips[id] = !chipOn(id);
      peek = null;
      App.save(); syncAll();
      if (id === "live" && chipOn("live")) { cardHidden = false; renderCard(); fitPoints(livePoints()); }
    });

    $("#mpSearch").addEventListener("input", renderResults);
    $("#mpSearch").addEventListener("focus", renderResults);
    $("#mpResults").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.go) {
        const lay = layerById.get(b.dataset.go), idx = b.dataset.i.split(",").map(Number);
        closeSearch();
        if (idx.length === 1) goTo(lay, idx[0]);
        else { reveal(lay); fitPoints(idx.map((i) => ({ lay, i }))); }
      }
      if (b.dataset.goPin) {
        const pin = st().pins.find((p) => p.id === b.dataset.goPin);
        closeSearch();
        st().map.chips.pins = true; App.save(); syncAll();
        map.setView(ll(pin.x, pin.y), Math.max(map.getZoom(), 0.5));
        pinGroup.eachLayer((m) => { if (m._pinId === pin.id) m.openPopup(); });
      }
    });

    $("#mapAdd").addEventListener("click", () => setAddMode(!addMode));
    $("#mapReset").addEventListener("click", () => map.fitBounds(BOUNDS));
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
      peek = null;
      cardHidden = false;
      if (!map) init();
      else map.invalidateSize();
      syncAll();
      // Si cambiaron las misiones en curso, encuadrar sus puntos.
      const key = activeIds().join();
      if (chipOn("live") && key && key !== st().map.fitKey) { cardIdx = 0; renderCard(); fitPoints(livePoints()); }
      st().map.fitKey = key; App.save();
    },
    hasLayer: (kind, id) => layerById.has(`${kind === "quests" ? "quest" : "dungeon"}:${id}`),
    focus(kind, id) {
      const lay = layerById.get(`${kind === "quests" ? "quest" : "dungeon"}:${id}`);
      if (!lay) return;
      setTimeout(() => {
        reveal(lay);
        if (lay.pts.length === 1) goTo(lay, 0);
        else fitPoints(lay.pts.map((_, i) => ({ lay, i })));
      }, 60);
    },
  };
})();
