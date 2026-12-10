"""Genera map/markers.js a partir de los datos del mapa de la wiki.

Fuente: Module:Map/*.json de https://dragonwilds.runescape.wiki (CC BY-NC-SA 3.0),
descargados en tools/wiki/all_module_map.json; categorías en tools/wiki/categories.json.

Uso: python3 tools/build_map.py > map/markers.js
"""
import json
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SIZE = 4104                      # ancho/alto en px de map/ashenfall.webp
OFF_X, OFF_Y, SPAN = 11075, 117685, 420000  # extensión del mapa de la wiki (MediaWiki:Gadget-maps.js)

raw = json.loads((ROOT / "tools/wiki/all_module_map.json").read_text())
cats = json.loads((ROOT / "tools/wiki/categories.json").read_text())
# Páginas que existen en la wiki (con redirects), consultado con la API de MediaWiki.
pages = json.loads((ROOT / "tools/wiki/pages.json").read_text())
t = (ROOT / "data.js").read_text()
data = json.loads(t[t.index("=") + 1:].rstrip().rstrip(";"))
quests, dungeons = data["quests"], data["dungeons"]

QUEST_BY_EN = {q["en"]: q["id"] for q in quests}
QUEST_BY_EN.update({"Black Knight's Fortress": "black-knight-fortress", "True Deveotee": "true-devotee"})
# Capas que pertenecen a una misión pero la wiki no las categoriza así.
EXTRA_QUEST = {
    "Statues of Saradomin": "saradomins-grace", "Jade Emblem": "saradomins-grace",
    "Opal Emblem": "saradomins-grace", "Sapphire Emblem": "saradomins-grace",
    "Pedestal (Brink of Extinction)": "brink-of-extinction", "Withering Heights shrines": "withering-heights",
    "Missing Letters": "letters-for-the-dead", "Cathan's Journal": "dragon-slayer",
}
SKIP = re.compile(r"^(User:|test$|HealingPotionTest$|abyssalwhipstatue$)|Treasure|chests|Penguin|Recipe|Cape$|Emblem$|Kara$")
RES_CATS = {"Resource nodes", "Mining nodes", "Trees", "Resources", "Raw Ingredients", "Salvage Hotspots",
            "Woodcutting", "Mining", "Basic Materials"}
RES_EXTRA = re.compile(r"Anima Vent|Fishing Spot|Snivelling Sardine|Harralander|Swamp Weed|Fibrous Pipe Cactus|Kebbit Burrow|Salvage")


def resource_sub(title):
    if re.search(r"Fishing Spot|Sardine", title): return "res-fish"
    if "Anima Vent" in title: return "res-anima"
    if "Salvage" in title: return "res-salvage"
    if re.search(r"Ore Node|Deposit|Rock|Node|Geyser|Dragon Tooth", title): return "res-mining"
    if re.search(r"Tree|Bark|Sap$", title): return "res-wood"
    return "res-plants"


def classify(title):
    c = set(cats.get(title) or [])
    if title == "Vaults": return "dungeon", None
    if title in QUEST_BY_EN: return "quest", QUEST_BY_EN[title]
    if title in EXTRA_QUEST: return "quest", EXTRA_QUEST[title]
    if SKIP.search(title) or {"Lore Scraps", "Vestiges"} & c: return None, None
    if "Bosses" in c: return "boss", None
    if "Non-player characters" in c: return "npc", None
    if "Monsters" in c or title in ("Exploding Plant Trap", "Zogre") or "(Dowdun Reach)" in title and "Skeletal" in title:
        return "monster", None
    if c & RES_CATS or RES_EXTRA.search(title): return resource_sub(title), None
    qc = [QUEST_BY_EN[x] for x in c if x in QUEST_BY_EN]
    if qc: return "quest", qc[0]
    return None, None


def wiki_page(title):
    """Página de la wiki para una capa: el título, sin el sufijo de región, o la página genérica."""
    for cand in (title, re.sub(r"\s*\([^)]*\)$", "", title), "Anima Vent" if "Anima Vent" in title else None):
        if cand and pages.get(cand):
            return cand
    return None


def px(p):
    x = round((p["x"] + OFF_X) / SPAN * SIZE, 1)
    y = round((p["y"] + OFF_Y) / SPAN * SIZE, 1)
    return x, y


def point(p, default_name):
    if not isinstance(p, dict) or not all(isinstance(p.get(k), (int, float)) for k in ("x", "y")):
        return None  # la wiki tiene algunos puntos mal cargados
    x, y = px(p)
    if not (0 <= x <= SIZE and 0 <= y <= SIZE):
        return None
    name = p.get("name") or default_name
    desc = p.get("description") or p.get("Description") or p.get("desc") or ""
    out = [x, y]
    if name != default_name or desc:
        out.append(name if name != default_name else "")
    if desc:
        out.append(desc)
    return out


layers = defaultdict(lambda: {"pts": []})
quest_layers = defaultdict(list)
for key, pts in raw.items():
    title = key[len("Module:Map/"):-len(".json")]
    group, quest_id = classify(title)
    if not group:
        continue
    if group == "dungeon":
        by_name = {d["name"]: d["id"] for d in dungeons}
        for p in pts:
            pt = point(p, p.get("name"))
            if pt:
                L = layers[("dungeon", by_name[p["name"]])]
                L.update(label=p["name"], dungeon=by_name[p["name"]])
                L["pts"].append(pt)
        continue
    if group == "quest":
        L = layers[("quest", quest_id)]
        L.update(quest=quest_id)
        for p in pts:
            pt = point(p, title)
            if pt:
                if len(pt) == 2: pt.append(title)
                L["pts"].append(pt)
        continue
    L = layers[(group, title)]
    L["label"] = title
    for p in pts:
        pt = point(p, title)
        if pt: L["pts"].append(pt)

# Punto de inicio: NPC con una sola ubicación mencionado en "Dónde empieza".
start_text = {q["id"]: " ".join(" ".join(s["items"]) for s in q["sections"] if s["title"] == "Dónde empieza") for q in quests}
npc_single = {t: L["pts"][0] for (g, t), L in layers.items() if g == "npc" and len(L["pts"]) == 1}
for q in quests:
    for npc, pt in npc_single.items():
        if re.search(r"\b" + re.escape(npc) + r"\b", start_text[q["id"]]):
            L = layers[("quest", q["id"])]
            L.update(quest=q["id"])
            if not any(abs(p[0] - pt[0]) < 2 and abs(p[1] - pt[1]) < 2 for p in L["pts"]):
                L["pts"].insert(0, [pt[0], pt[1], npc, "Inicio de la misión"])

# Misiones sin ningún punto: si "Dónde empieza" nombra un NPC que aparece en varios lugares
# (se mueve con la historia), usar la ubicación más cercana a los puntos de las misiones de la misma región.
npc_multi = {t: L["pts"] for (g, t), L in layers.items() if g == "npc" and len(L["pts"]) > 1}
region_pts = defaultdict(list)
for q in quests:
    L = layers.get(("quest", q["id"]))
    if L: region_pts[q["region"]] += [p[:2] for p in L["pts"]]
def median(v):
    v = sorted(v); return v[len(v) // 2]
anchor = {r: (median([p[0] for p in v]), median([p[1] for p in v])) for r, v in region_pts.items()}
for q in quests:
    if ("quest", q["id"]) in layers or q["region"] not in anchor:
        continue
    text = start_text[q["id"]]
    hits = sorted((m.start(), npc) for npc in npc_multi for m in [re.search(r"\b" + re.escape(npc) + r"\b", text)] if m)
    if not hits:
        continue
    npc = hits[0][1]  # el primero que nombra el texto
    ax, ay = anchor[q["region"]]
    pt = min(npc_multi[npc], key=lambda p: (p[0] - ax) ** 2 + (p[1] - ay) ** 2)
    L = layers[("quest", q["id"])]
    L.update(quest=q["id"])
    L["pts"].append([pt[0], pt[1], npc, "Inicio de la misión (ubicación deducida: el NPC aparece en varios lugares)"])

GROUPS = [
    ("quest", "Misiones", "#e5484d", True),
    ("dungeon", "Dungeons", "#a78bfa", True),
    ("boss", "Jefes", "#f97316", False),
    ("npc", "NPCs", "#60a5fa", False),
    ("monster", "Monstruos", "#fb7185", False),
    ("res-mining", "Minería", "#facc15", False),
    ("res-wood", "Tala", "#4ade80", False),
    ("res-plants", "Plantas y otros", "#a3e635", False),
    ("res-fish", "Pesca", "#22d3ee", False),
    ("res-anima", "Anima", "#e879f9", False),
    ("res-salvage", "Salvage", "#d6b48a", False),
]
qorder = {q["id"]: i for i, q in enumerate(quests)}
qname = {q["id"]: q["name"] for q in quests}
dorder = {d["id"]: i for i, d in enumerate(dungeons)}
out = []
for gid, label, color, on in GROUPS:
    items = [(k, L) for k, L in layers.items() if k[0] == gid and L["pts"]]
    if gid == "quest":
        items.sort(key=lambda kv: qorder[kv[1]["quest"]])
        for _, L in items: L["label"] = qname[L["quest"]]
    elif gid == "dungeon":
        items.sort(key=lambda kv: dorder[kv[1]["dungeon"]])
    else:
        items.sort(key=lambda kv: kv[1]["label"].lower())
    lays = []
    for k, L in items:
        lay = {"id": f"{gid}:{L.get('quest') or L.get('dungeon') or k[1]}", "label": L["label"], "pts": L["pts"]}
        if L.get("quest"): lay["quest"] = L["quest"]
        if L.get("dungeon"): lay["dungeon"] = L["dungeon"]
        if not L.get("quest") and not L.get("dungeon") and wiki_page(k[1]): lay["wiki"] = wiki_page(k[1])
        lays.append(lay)
    out.append({"id": gid, "label": label, "color": color, "on": on, "layers": lays})

print("window.MAP_DATA = " + json.dumps({"size": SIZE, "groups": out}, ensure_ascii=False, separators=(",", ":")) + ";")
