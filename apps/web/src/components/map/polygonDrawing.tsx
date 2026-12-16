'use client';

/**
 * Shared pieces of the polygon drawing tools (the create-intervention map and
 * the older MapSelect used by the edit dialogs), so both look and behave the
 * same. They came from UX review (2026-12-08): the grab hand read as "pan the
 * map", new users did not know how to start, and the closing dot looked like
 * every other corner.
 */
import { Check } from 'lucide-react';

/** Cursor while placing points: a map pin whose tip (12, 22) is the hotspot. */
export const PIN_CURSOR =
  `url("data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
    '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" fill="#007A49" stroke="#ffffff" stroke-width="1.5"/>' +
    '<circle cx="12" cy="10" r="2.5" fill="#ffffff"/></svg>',
  )}") 12 22, crosshair`;

export interface LngLatPoint {
  longitude: number;
  latitude: number;
}

/**
 * Animated guide shown before the first corner: a ghost polygon draws itself
 * corner by corner and closes on its first point. Takes no pointer events.
 */
export const GhostPolygonGuide = () => (
  <div className="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center">
    <style>{`
      @keyframes tm-ghost-draw { 0% { stroke-dashoffset: 260; } 70%, 100% { stroke-dashoffset: 0; } }
      @keyframes tm-ghost-dot { 0%, 100% { opacity: 0; } 15%, 90% { opacity: 1; } }
    `}</style>
    <div className="flex flex-col items-center gap-2 rounded-xl bg-white/85 px-5 py-4 shadow-md backdrop-blur-sm">
      <svg width="120" height="90" viewBox="0 0 120 90" aria-hidden="true">
        <path
          d="M20 70 L35 18 L92 12 L104 58 L20 70"
          fill="rgba(0,122,73,0.12)"
          stroke="#007A49"
          strokeWidth="2"
          strokeDasharray="260"
          style={{ animation: 'tm-ghost-draw 3.2s ease-in-out infinite' }}
        />
        {[[20, 70], [35, 18], [92, 12], [104, 58]].map(([cx, cy], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={i === 0 ? 6 : 4}
            fill={i === 0 ? '#ffffff' : '#007A49'}
            stroke={i === 0 ? '#10b981' : '#ffffff'}
            strokeWidth={i === 0 ? 3 : 1.5}
            style={{ animation: 'tm-ghost-dot 3.2s ease-in-out infinite', animationDelay: `${i * 0.45}s` }}
          />
        ))}
      </svg>
      <p className="text-xs font-medium text-slate-700">Click on the map to place each corner</p>
      <p className="text-[11px] text-slate-500">Click the first corner again to finish</p>
    </div>
  </div>
);

/**
 * The first corner once the polygon can be closed: a white ring with a check
 * and a pulse, clickable to finish. Carries data-completion-hint so a map
 * click handler can skip clicks that land on it.
 */
export const FinishVertex = ({ onFinish, label = false }: { onFinish: () => void; label?: boolean }) => (
  <div
    data-completion-hint="true"
    role="button"
    tabIndex={0}
    aria-label="Finish polygon here"
    title="Finish polygon here"
    onClick={(e) => {
      e.stopPropagation();
      onFinish();
    }}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onFinish();
      }
    }}
    className="relative flex h-6 w-6 cursor-pointer items-center justify-center"
  >
    <span className="absolute inset-0 rounded-full bg-emerald-400/50 animate-ping" />
    <span className="relative flex h-6 w-6 items-center justify-center rounded-full border-[3px] border-emerald-500 bg-white shadow-md">
      <Check size={12} strokeWidth={3} className="text-emerald-600" />
    </span>
    {label && (
      <span className="absolute bottom-full left-1/2 mb-1.5 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border-2 border-emerald-500 bg-white px-2 py-0.5 text-[11px] font-bold text-emerald-700 shadow">
        <Check size={12} strokeWidth={3} /> Finish here
      </span>
    )}
  </div>
);

/** Area in hectares of an open ring of corners, or null below 3 corners. */
export function ringAreaHa(points: LngLatPoint[], area: (g: GeoJSON.Polygon) => number): number | null {
  if (points.length < 3) return null;
  try {
    return area(closedPolygon(points)) / 10000;
  } catch {
    return null;
  }
}

/** Corners as a closed GeoJSON polygon. */
export function closedPolygon(points: LngLatPoint[]): GeoJSON.Polygon {
  return {
    type: 'Polygon',
    coordinates: [[...points.map(p => [p.longitude, p.latitude]), [points[0].longitude, points[0].latitude]]],
  };
}

/**
 * Dotted edges from the last corner to the cursor and back to the first, so
 * the user sees the shape the next click would make.
 */
export function ghostEdges(points: LngLatPoint[], hover: LngLatPoint | null): GeoJSON.Feature<GeoJSON.LineString> | null {
  if (!hover || points.length === 0) return null;
  const last = points[points.length - 1];
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: [
        [last.longitude, last.latitude],
        [hover.longitude, hover.latitude],
        ...(points.length >= 2 ? [[points[0].longitude, points[0].latitude]] : []),
      ],
    },
  };
}

/**
 * Corners of a single polygon so a saved shape can be reopened for editing.
 * Accepts a Polygon, a one-part MultiPolygon, or a Feature / FeatureCollection
 * wrapping one. Returns null for anything else (holes are dropped).
 */
export function editableCorners(geo: any): LngLatPoint[] | null { // eslint-disable-line @typescript-eslint/no-explicit-any
  const g = geo?.type === 'FeatureCollection' ? geo.features?.[0]?.geometry : geo?.type === 'Feature' ? geo.geometry : geo;
  let ring: number[][] | undefined;
  if (g?.type === 'Polygon') ring = g.coordinates?.[0];
  else if (g?.type === 'MultiPolygon' && g.coordinates?.length === 1) ring = g.coordinates[0]?.[0];
  if (!ring || ring.length < 4) return null;
  const open = ring.slice(0, -1); // drop the closing coordinate
  return open.map(([longitude, latitude]) => ({ longitude, latitude }));
}
