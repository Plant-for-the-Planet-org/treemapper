// Real maps for the preview: MapLibre (as in both apps) with Esri World Imagery, like the live dashboard.
// Any element with data-map="satellite" or data-map="streets" gets a map behind its own content.
// data-plot="1" draws the example plot and tree points.
const CENTER = [-89.112, 20.665]
const PLOT = [[-89.1165, 20.6672], [-89.1128, 20.6681], [-89.1089, 20.6648], [-89.1101, 20.6619], [-89.1142, 20.6626], [-89.1165, 20.6672]]
const TREES = [[-89.1150, 20.6664], [-89.1138, 20.6655], [-89.1122, 20.6668], [-89.1110, 20.6650], [-89.1131, 20.6638], [-89.1149, 20.6642], [-89.1104, 20.6632], [-89.1119, 20.6644]]

const tiles = {
  satellite: { tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], attribution: 'Imagery © Esri' },
  streets: { tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], attribution: '© OpenStreetMap contributors' }
}

const load = (tag, attrs) => new Promise((res) => { const e = document.createElement(tag); Object.assign(e, attrs); e.onload = res; document.head.appendChild(e) })

async function start () {
  const els = [...document.querySelectorAll('[data-map]')]
  if (!els.length) return
  await load('link', { rel: 'stylesheet', href: 'https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.css' })
  await load('script', { src: 'https://unpkg.com/maplibre-gl@5/dist/maplibre-gl.js' })
  const green = getComputedStyle(document.documentElement).getPropertyValue('--action-primary').trim() || '#007A49'
  for (const el of els) {
    const kind = el.dataset.map
    const box = document.createElement('div')
    box.className = 'map-canvas'
    el.prepend(box)
    const map = new maplibregl.Map({
      container: box,
      style: { version: 8, sources: { base: { type: 'raster', tileSize: 256, maxzoom: 19, ...tiles[kind] } }, layers: [{ id: 'base', type: 'raster', source: 'base' }] },
      center: CENTER, zoom: Number(el.dataset.zoom || 15.3), attributionControl: false, scrollZoom: false
    })
    // Mobile maps keep the credit in the layers sheet, not on the map.
    if (!el.classList.contains('map')) map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    ;(window.__maps = window.__maps || []).push(map)
    map.on('error', (e) => console.warn('map error', e.error && e.error.message))
    if (el.dataset.plot) {
      map.on('load', () => {
        map.addSource('plot', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [PLOT] } } })
        map.addLayer({ id: 'plot-fill', type: 'fill', source: 'plot', paint: { 'fill-color': green, 'fill-opacity': 0.18 } })
        map.addLayer({ id: 'plot-line', type: 'line', source: 'plot', paint: { 'line-color': '#ffffff', 'line-width': 2 } })
        map.addSource('trees', { type: 'geojson', data: { type: 'FeatureCollection', features: TREES.map((c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c } })) } })
        map.addLayer({ id: 'trees', type: 'circle', source: 'trees', paint: { 'circle-radius': 6, 'circle-color': green, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } })
      })
    }
    new ResizeObserver(() => map.resize()).observe(el)
  }
}
start()
