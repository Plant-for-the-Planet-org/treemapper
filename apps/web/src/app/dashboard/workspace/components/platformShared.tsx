'use client';

/**
 * Pieces shared by the two Platform POC modals: Approve and sync
 * (TreeMapper to Platform) and Import from Platform (Platform to TreeMapper).
 */

import { useMemo } from 'react';
import { CheckCircle2, Circle, Loader2, MapPin, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

/**
 * Stored GeoJSON comes in several shapes (Feature, FeatureCollection, bare
 * geometry) and is not validated on the way in, so every field is optional.
 */
export interface GeoJsonLike {
  type?: string;
  coordinates?: unknown;
  geometry?: GeoJsonLike | null;
  features?: GeoJsonLike[];
  geometries?: GeoJsonLike[];
  properties?: Record<string, unknown>;
}

export type StepState = 'waiting' | 'running' | 'done' | 'failed';

export const STEP_DELAY_MS = 700;
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Same normalisation as TtcSyncService.toFeatureCollection on the server. */
export function toFeatureCollection(geometry: GeoJsonLike | null, name: string): GeoJsonLike | null {
  if (!geometry) return null;
  if (geometry.type === 'FeatureCollection') return geometry;
  if (geometry.type === 'Feature') return { type: 'FeatureCollection', features: [geometry] };
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', geometry, properties: { name } }],
  };
}

export type Pos = [number, number];

/** Flattens any GeoJSON object into polygon rings, lines and points. */
export function collectShapes(
  g: GeoJsonLike | null | undefined,
  out: { rings: Pos[][]; lines: Pos[][]; points: Pos[] } = { rings: [], lines: [], points: [] },
) {
  if (!g || typeof g !== 'object') return out;
  switch (g.type) {
    case 'FeatureCollection':
      (g.features ?? []).forEach((f) => collectShapes(f, out));
      break;
    case 'Feature':
      collectShapes(g.geometry, out);
      break;
    case 'GeometryCollection':
      (g.geometries ?? []).forEach((x) => collectShapes(x, out));
      break;
    case 'Point':
      out.points.push(g.coordinates as Pos);
      break;
    case 'MultiPoint':
      out.points.push(...((g.coordinates ?? []) as Pos[]));
      break;
    case 'LineString':
      out.lines.push(g.coordinates as Pos[]);
      break;
    case 'MultiLineString':
      out.lines.push(...((g.coordinates ?? []) as Pos[][]));
      break;
    case 'Polygon':
      out.rings.push(...((g.coordinates ?? []) as Pos[][]));
      break;
    case 'MultiPolygon':
      ((g.coordinates ?? []) as Pos[][][]).forEach((p) => out.rings.push(...p));
      break;
  }
  return out;
}

/** Name of the first geometry inside a GeoJSON object, e.g. "Polygon". */
export function geometryType(g: GeoJsonLike | null | undefined): string | null {
  if (!g) return null;
  if (g.type === 'FeatureCollection') return geometryType(g.features?.[0]);
  if (g.type === 'Feature') return geometryType(g.geometry);
  return g.type ?? null;
}

export function countryName(code?: string | null): string | null {
  const c = code?.trim().toUpperCase();
  if (!c) return null;
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) ?? c;
  } catch {
    return c;
  }
}

export const humanize = (s?: string | null) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/[-_]/g, ' ') : null;

/* ─── ShapeThumb ─────────────────────────────────────────────────────────── */

/** A small outline of the site, so a reviewer can spot an odd shape at a glance. */
export function ShapeThumb({ geometry, size = 44 }: { geometry: GeoJsonLike | null; size?: number }) {
  const svg = useMemo(() => {
    const { rings, lines, points } = collectShapes(geometry);
    const all = [...rings.flat(), ...lines.flat(), ...points];
    if (all.length === 0) return null;

    // A loop, not Math.min(...xs): a detailed boundary can hold more points
    // than a spread call accepts as arguments.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [x, y] of all) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    // Shrink longitude by cos(lat) so shapes away from the equator keep their proportions.
    const kx = Math.cos((((minY + maxY) / 2) * Math.PI) / 180);
    const w = (maxX - minX) * kx;
    const h = maxY - minY;
    const pad = 4;
    const inner = size - pad * 2;
    const scale = Math.max(w, h) > 0 ? inner / Math.max(w, h) : 0;
    const offX = pad + (inner - w * scale) / 2;
    const offY = pad + (inner - h * scale) / 2;
    const px = (p: Pos) => `${(offX + (p[0] - minX) * kx * scale).toFixed(1)} ${(offY + (maxY - p[1]) * scale).toFixed(1)}`;

    return {
      polygon: rings.map((r) => `M${r.map(px).join('L')}Z`).join(''),
      line: lines.map((l) => `M${l.map(px).join('L')}`).join(''),
      dots: points.map((p) => px(p).split(' ').map(Number)),
    };
  }, [geometry, size]);

  return (
    <div
      className="flex flex-shrink-0 items-center justify-center rounded-[6px] border bg-muted/40"
      style={{ width: size, height: size }}
    >
      {svg ? (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          {svg.polygon && (
            <path d={svg.polygon} fillRule="evenodd" className="fill-emerald-600/15 stroke-emerald-700" strokeWidth={1.25} />
          )}
          {svg.line && <path d={svg.line} fill="none" className="stroke-emerald-700" strokeWidth={1.25} />}
          {svg.dots.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={2.5} className="fill-emerald-700" />
          ))}
        </svg>
      ) : (
        <MapPin className="h-4 w-4 text-muted-foreground/60" />
      )}
    </div>
  );
}

/* ─── small building blocks ──────────────────────────────────────────────── */

export function SectionCard({
  icon,
  title,
  hint,
  badge,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[8px] border">
      <header className="flex items-start justify-between gap-3 border-b bg-muted/30 px-4 py-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="mt-0.5 text-muted-foreground">{icon}</span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
          </div>
        </div>
        {badge}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

export function CreateBadge({ children = 'Will be created' }: { children?: React.ReactNode }) {
  return (
    <Badge variant="outline" className="flex-shrink-0 border-emerald-200 bg-emerald-50 text-emerald-700">
      {children}
    </Badge>
  );
}

export function StepIcon({ state }: { state: StepState }) {
  if (state === 'running') return <Loader2 className="h-4 w-4 animate-spin text-foreground" />;
  if (state === 'done') return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
  if (state === 'failed') return <XCircle className="h-4 w-4 text-destructive" />;
  return <Circle className="h-4 w-4 text-muted-foreground/50" />;
}
