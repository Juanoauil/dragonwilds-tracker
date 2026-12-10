# Dragonwilds Tracker

Tracker personal de misiones, dungeons y mapa de **RuneScape: Dragonwilds**. Es una web estática (GitHub Pages) y el progreso se guarda en el `localStorage` del navegador.

https://juanoauil.github.io/dragonwilds-tracker/

## Estructura

- `index.html`: la app (misiones, dungeons, backup).
- `data.js`: contenido de misiones y dungeons. **No cambies los `id`**, porque son las claves del progreso guardado.
- `map/`: el mapa con Leaflet (`map.js`), los marcadores generados (`markers.js`) y la imagen (`ashenfall.webp`).
- `vendor/`: Leaflet 1.9.4, incluido en el repo para que funcione offline.
- `tools/build_map.py`: regenera `map/markers.js` a partir de `tools/wiki/`.

```sh
python3 tools/build_map.py > map/markers.js
```

## Créditos y licencia

- Datos del mapa, coordenadas e información de misiones: [RuneScape: Dragonwilds Wiki](https://dragonwilds.runescape.wiki) (`Module:Map/*`, `MediaWiki:Gadget-maps.js`), bajo licencia [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). Este proyecto los redistribuye con la misma licencia y sin fines de lucro.
- Imagen del mapa armada con las tiles de la wiki. El arte del juego es propiedad de Jagex y se usa según su [Fan Content Policy](https://legal.jagex.com/docs/policies/fan-content-policy).
- RuneScape y RuneScape: Dragonwilds son marcas registradas de Jagex Ltd. Este proyecto no está afiliado a Jagex.
- [Leaflet](https://leafletjs.com) © Vladimir Agafonkin, licencia BSD-2-Clause.
