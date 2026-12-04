'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Map, { Layer, Source } from 'react-map-gl/maplibre';
import SiteGridLayer from '@/components/map/SiteGridLayer';
import type { SiteWithGrid } from '@/lib/siteGrid';
import type { LayerProps, MapLayerMouseEvent, MapRef, StyleSpecification } from 'react-map-gl/maplibre';
import { AlertTriangle } from 'lucide-react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { PatrolPhoto } from './types';

const STREET_STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

const SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    'esri-satellite': {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      attribution: '© Esri',
    },
  },
  layers: [{ id: 'esri-satellite-layer', type: 'raster', source: 'esri-satellite' }],
};

const trackCasing: LayerProps = {
  id: 'patrol-track-casing',
  type: 'line',
  layout: { 'line-join': 'round', 'line-cap': 'round' },
  paint: { 'line-color': '#ffffff', 'line-width': 7 },
};
const trackLine: LayerProps = {
  id: 'patrol-track-line',
  type: 'line',
  layout: { 'line-join': 'round', 'line-cap': 'round' },
  paint: { 'line-color': '#007A49', 'line-width': 4 },
};
const pinLayer: LayerProps = {
  id: 'patrol-pins',
  type: 'circle',
  paint: {
    'circle-radius': ['match', ['get', 'kind'], 'photo', 7, 6],
    'circle-color': ['match', ['get', 'kind'], 'start', '#007A49', 'end', '#B4372F', '#2F80ED'],
    'circle-stroke-color': '#ffffff',
    'circle-stroke-width': 2,
  },
};

interface Props {
  /** The walked line as GeoJSON, or null when the patrol has fewer than two points. */
  track: GeoJSON.LineString | null;
  photos: PatrolPhoto[];
  selectedPhotoUid?: string | null;
  onPhotoClick?: (uid: string) => void;
  height?: number;
  /** Site grids to draw under the track (see lib/siteGrid.ts). */
  gridSites?: SiteWithGrid[];
}

/**
 * One patrol on a map: the walked track, start (green) and end (red), and a
 * blue pin per photo. Pins are a circle layer, not DOM markers, so a patrol
 * with many photos stays smooth.
 */
const PatrolMap = ({ track, photos, selectedPhotoUid, onPhotoClick, height = 420, gridSites = [] }: Props) => {
  const mapRef = useRef<MapRef>(null);
  const [isSatellite, setIsSatellite] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const pins = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    const coords = track?.coordinates ?? [];
    if (coords.length) {
      features.push({ type: 'Feature', properties: { kind: 'start' }, geometry: { type: 'Point', coordinates: coords[0] } });
      features.push({
        type: 'Feature',
        properties: { kind: 'end' },
        geometry: { type: 'Point', coordinates: coords[coords.length - 1] },
      });
    }
    for (const p of photos) {
      if (p.location?.type === 'Point') {
        features.push({ type: 'Feature', properties: { kind: 'photo', uid: p.uid }, geometry: p.location });
      }
    }
    return { type: 'FeatureCollection', features };
  }, [track, photos]);

  const fit = () => {
    const map = mapRef.current;
    if (!map) return;
    const all: number[][] = [
      ...(track?.coordinates ?? []),
      ...photos.filter((p) => p.location?.type === 'Point').map((p) => p.location!.coordinates as number[]),
    ];
    if (!all.length) return;
    const lngs = all.map((c) => c[0]);
    const lats = all.map((c) => c[1]);
    const pad = 0.0008;
    map.fitBounds(
      [
        [Math.min(...lngs) - pad, Math.min(...lats) - pad],
        [Math.max(...lngs) + pad, Math.max(...lats) + pad],
      ],
      { padding: 40, duration: 800, maxZoom: 18 },
    );
  };

  useEffect(() => {
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, photos]);

  // Pan to a photo picked from the list.
  useEffect(() => {
    if (!selectedPhotoUid) return;
    const p = photos.find((x) => x.uid === selectedPhotoUid);
    if (p?.location?.type === 'Point') {
      mapRef.current?.flyTo({ center: p.location.coordinates as [number, number], zoom: 17, duration: 800 });
    }
  }, [selectedPhotoUid, photos]);

  if (mapError) {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-xl border border-dashed bg-muted"
        style={{ height }}
      >
        <AlertTriangle className="mb-3 h-10 w-10 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Map unavailable</p>
      </div>
    );
  }

  return (
    <div className="relative w-full overflow-hidden rounded-xl border" style={{ height }}>
      <Map
        ref={mapRef}
        style={{ width: '100%', height: '100%' }}
        mapStyle={isSatellite ? SATELLITE_STYLE : STREET_STYLE}
        attributionControl={false}
        reuseMaps
        onLoad={fit}
        onError={(e) => setMapError(e?.error?.message || 'Failed to load map')}
        initialViewState={{ longitude: 0, latitude: 20, zoom: 2 }}
        interactiveLayerIds={['patrol-pins']}
        onClick={(e: MapLayerMouseEvent) => {
          const f = e.features?.[0];
          if (f?.properties?.kind === 'photo' && onPhotoClick) onPhotoClick(f.properties.uid);
        }}
        cursor="auto"
      >
        {gridSites.length > 0 && <SiteGridLayer sites={gridSites} idPrefix="patrol-grid" />}
        {track && (
          <Source id="patrol-track" type="geojson" data={{ type: 'Feature', properties: {}, geometry: track }}>
            <Layer {...trackCasing} />
            <Layer {...trackLine} />
          </Source>
        )}
        <Source id="patrol-pins-src" type="geojson" data={pins}>
          <Layer {...pinLayer} />
        </Source>
      </Map>

      <div className="absolute bottom-2 right-2 rounded bg-white/90 px-2 py-1 text-xs text-gray-600">
        {isSatellite ? '© Esri' : '© CartoDB'}
      </div>
      <button
        onClick={() => setIsSatellite((v) => !v)}
        className="absolute right-2 top-2 rounded-[8px] bg-white/90 px-3 py-1.5 text-xs font-medium text-gray-700 shadow transition hover:bg-white"
      >
        {isSatellite ? 'Map' : 'Satellite'}
      </button>
      <div className="absolute left-2 top-2 flex gap-3 rounded-[8px] bg-white/90 px-3 py-1.5 text-xs text-gray-700 shadow">
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full bg-[#007A49]" />Start</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full bg-[#B4372F]" />End</span>
        <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-full bg-[#2F80ED]" />Photo</span>
      </div>
    </div>
  );
};

export default PatrolMap;
