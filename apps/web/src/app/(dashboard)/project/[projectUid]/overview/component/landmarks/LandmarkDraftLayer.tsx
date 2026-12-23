// The area being drawn: placed corners, the edges between them, and a
// rubber-band edge from the last corner to the cursor. It follows the mouse
// through its own state, so only this small layer re-renders on move, not
// the whole map component.
import React, { useEffect, useMemo, useState } from 'react';
import { Source, Layer, useMap } from 'react-map-gl/maplibre';
import type { LngLat } from './geometry';

const DRAFT_COLOR = '#2563eb';

const LandmarkDraftLayer: React.FC<{
    corners: LngLat[];
    /** True when the edges cross, so the shape is drawn in red. */
    invalid?: boolean;
}> = ({ corners, invalid = false }) => {
    const { current: map } = useMap();
    const [cursor, setCursor] = useState<LngLat | null>(null);

    useEffect(() => {
        if (!map) return;
        const onMove = (e: { lngLat: { lng: number; lat: number } }) => setCursor([e.lngLat.lng, e.lngLat.lat]);
        const onOut = () => setCursor(null);
        map.on('mousemove', onMove);
        map.on('mouseout', onOut);
        return () => {
            map.off('mousemove', onMove);
            map.off('mouseout', onOut);
        };
    }, [map]);

    const color = invalid ? '#dc2626' : DRAFT_COLOR;

    const data = useMemo<GeoJSON.FeatureCollection>(() => {
        const features: GeoJSON.Feature[] = [];
        if (corners.length >= 3) {
            features.push({
                type: 'Feature',
                geometry: { type: 'Polygon', coordinates: [[...corners, corners[0]]] },
                properties: { kind: 'fill' },
            });
        }
        if (corners.length >= 2) {
            features.push({
                type: 'Feature',
                geometry: { type: 'LineString', coordinates: corners },
                properties: { kind: 'edge' },
            });
        }
        if (cursor && corners.length >= 1) {
            const band = corners.length >= 2
                ? [corners[corners.length - 1], cursor, corners[0]]
                : [corners[0], cursor];
            features.push({
                type: 'Feature',
                geometry: { type: 'LineString', coordinates: band },
                properties: { kind: 'band' },
            });
        }
        corners.forEach((c, i) => features.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: c },
            properties: { kind: 'corner', first: i === 0 },
        }));
        return { type: 'FeatureCollection', features };
    }, [corners, cursor]);

    return (
        <Source id="landmark-draft" type="geojson" data={data}>
            <Layer
                id="landmark-draft-fill"
                type="fill"
                filter={['==', ['get', 'kind'], 'fill']}
                paint={{ 'fill-color': color, 'fill-opacity': 0.15 }}
            />
            <Layer
                id="landmark-draft-edge"
                type="line"
                filter={['==', ['get', 'kind'], 'edge']}
                paint={{ 'line-color': color, 'line-width': 2.5 }}
            />
            <Layer
                id="landmark-draft-band"
                type="line"
                filter={['==', ['get', 'kind'], 'band']}
                paint={{ 'line-color': color, 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.8 }}
            />
            <Layer
                id="landmark-draft-corner"
                type="circle"
                filter={['==', ['get', 'kind'], 'corner']}
                paint={{
                    'circle-radius': ['case', ['boolean', ['get', 'first'], false], 7, 5],
                    'circle-color': '#ffffff',
                    'circle-stroke-color': color,
                    'circle-stroke-width': 2.5,
                }}
            />
        </Source>
    );
};

export default LandmarkDraftLayer;
