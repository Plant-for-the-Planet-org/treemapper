// GeoJSON layers for area landmarks: a light fill in the type's color and a
// solid outline. The icon marker (LandmarkMarkers) still sits on top, so an
// area is clickable both on its icon and anywhere inside it.
import React, { useMemo } from 'react';
import { Source, Layer } from 'react-map-gl/maplibre';
import type { Landmark } from './api';
import { LANDMARK_TYPE_CONFIG } from './config';

export const LANDMARK_SHAPES_SOURCE = 'landmark-shapes';
export const LANDMARK_SHAPES_FILL_LAYER = 'landmark-shapes-fill';

const LandmarkShapesLayer: React.FC<{
    landmarks: Landmark[];
    selectedUid: string | null;
}> = ({ landmarks, selectedUid }) => {
    const data = useMemo<GeoJSON.FeatureCollection>(() => ({
        type: 'FeatureCollection',
        features: landmarks
            .filter(l => l.location.type === 'Polygon')
            .map(l => ({
                type: 'Feature',
                geometry: l.location,
                properties: {
                    landmarkUid: l.uid,
                    color: (LANDMARK_TYPE_CONFIG[l.type] ?? LANDMARK_TYPE_CONFIG.other).color,
                    selected: l.uid === selectedUid,
                },
            })),
    }), [landmarks, selectedUid]);

    if (data.features.length === 0) return null;

    return (
        <Source id={LANDMARK_SHAPES_SOURCE} type="geojson" data={data} promoteId="landmarkUid">
            <Layer
                id={LANDMARK_SHAPES_FILL_LAYER}
                type="fill"
                paint={{
                    'fill-color': ['get', 'color'],
                    'fill-opacity': [
                        'case',
                        ['boolean', ['get', 'selected'], false], 0.32,
                        ['boolean', ['feature-state', 'hover'], false], 0.26,
                        0.16,
                    ],
                }}
            />
            <Layer
                id="landmark-shapes-outline"
                type="line"
                paint={{
                    'line-color': ['get', 'color'],
                    'line-width': ['case', ['boolean', ['get', 'selected'], false], 3, 2],
                    'line-dasharray': [2, 1.5],
                }}
            />
        </Source>
    );
};

export default LandmarkShapesLayer;
