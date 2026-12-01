import { ESRI_VECTOR_SOURCE, hiddenWaterCheckLayers } from 'src/utils/map/waterCheck'

// The satellite view is photo tiles only, which carry no shapes to query, so
// the water check (src/utils/map/waterCheck.ts) would have nothing to read.
// The Esri land and water shapes ride along at 1% opacity: the view looks the
// same and the check works in both map modes.
const SatelliteLayer = {
    "version": 8,
    "metadata": "PFTP",
    "glyphs": "https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer/resources/fonts/{fontstack}/{range}.pbf",
    "name": "",
    "bearing": 0,
    "pitch": 0,
    "zoom": 9,
    "center": [-117.3, 32.6, 9],
    "sources": {
        "imagery": {
            "tilejson": "3.0.0",
            "version": "1.0.0",
            "name": "Imagery",
            "description": "",
            "attribution": "",
            "bounds": [-180, -85.051129, 180, 85.051129],
            "center": [-117.3, 32.6, 9],
            "minzoom": 0,
            "maxzoom": 24,
            "scheme": "xyz",
            "volatile": false,
            "type": "raster",
            "tileSize": 256,
            "tiles": [
                `${process.env.EXPO_PUBLIC_OFFLINE_LINK}`
            ]
        },
        "esri": ESRI_VECTOR_SOURCE
    },
    "id": "Imagery",
    "layers": [
        {
            "metadata": "",
            "id": "Imagery",
            "source": "imagery",
            "minzoom": 0,
            "maxzoom": 24,
            "type": "raster",
            "raster-opacity": 1,
            "layout": { "visibility": "visible" }
        },
        ...hiddenWaterCheckLayers()
    ]
}
export default SatelliteLayer