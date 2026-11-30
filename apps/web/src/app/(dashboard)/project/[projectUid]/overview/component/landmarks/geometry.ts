// Geometry helpers shared by the landmark markers, panel, form and drawing.
// A landmark is a Point or a Polygon; everything here accepts either.
import * as turf from '@turf/turf';
import { formatArea } from '../map/utils';
import type { LandmarkGeometry } from './api';

export type LngLat = [number, number];

/** Fewest corners a drawn area may have. */
export const MIN_AREA_CORNERS = 3;
/** Mirrors MAX_LANDMARK_VERTICES on the server (closing point included). */
export const MAX_AREA_CORNERS = 499;

export const isArea = (g: LandmarkGeometry): g is GeoJSON.Polygon => g.type === 'Polygon';

/**
 * Where the icon sits. For an area this is a point guaranteed to be inside
 * the shape (a centroid can fall outside an L or a ring), which is also the
 * point the server uses to pick the site.
 */
export function landmarkAnchor(g: LandmarkGeometry): LngLat | null {
    try {
        const [lng, lat] = isArea(g)
            ? (turf.pointOnFeature(g).geometry.coordinates as LngLat)
            : (g.coordinates as LngLat);
        return isFinite(lng) && isFinite(lat) ? [lng, lat] : null;
    } catch {
        return null;
    }
}

/** Bounding box for an area, null for a point. */
export function landmarkBounds(g: LandmarkGeometry): [LngLat, LngLat] | null {
    if (!isArea(g)) return null;
    try {
        const [minLng, minLat, maxLng, maxLat] = turf.bbox(g);
        return [[minLng, minLat], [maxLng, maxLat]];
    } catch {
        return null;
    }
}

/** Human area for a polygon ("1.25 ha", "340 m²"), null for a point. */
export function landmarkAreaLabel(g: LandmarkGeometry): string | null {
    if (!isArea(g)) return null;
    try {
        const sqm = turf.area(g);
        return sqm > 0 ? formatArea(sqm) : null;
    } catch {
        return null;
    }
}

/** Corner count of the outer ring, without the repeated closing point. */
export const cornerCount = (g: GeoJSON.Polygon): number => Math.max(0, (g.coordinates[0]?.length ?? 1) - 1);

/** Closes an open ring of corners into a GeoJSON Polygon. */
export function cornersToPolygon(corners: LngLat[]): GeoJSON.Polygon {
    return { type: 'Polygon', coordinates: [[...corners, corners[0]]] };
}

/** True when two edges of the closed ring cross (a bow tie). */
export function selfIntersects(corners: LngLat[]): boolean {
    if (corners.length < 4) return false;
    try {
        return turf.kinks(cornersToPolygon(corners)).features.length > 0;
    } catch {
        return false;
    }
}
