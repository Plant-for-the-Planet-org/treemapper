'use client'

import React, { useState } from 'react';
import { ChevronDown, Smartphone, ListChecks } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

// Renders an intervention's `metadata` jsonb in a readable form.
//
// The mobile app sends this shape (see `convertInterventionBody` and
// `setupMetaData` in apps/mobile):
//   app:     { deviceLocation: { type, coordinates }, deviceBrand, deviceModel,
//              deviceManufacturer, deviceSystemName, deviceSystemVersion, appVersion }
//   public:  { [key]: { label, value, unit, ... } }
//   private: { [key]: { label, value, unit, ... } }
// Web, bulk and migrated records can carry other shapes, so every read is
// defensive and anything not shown above still appears in the raw view.

type Dict = Record<string, unknown>;

const isDict = (v: unknown): v is Dict =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v : typeof v === 'number' ? String(v) : undefined;

const humanize = (key: string) =>
  key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^\w/, (c) => c.toUpperCase());

// Some form answers arrive as JSON text that wraps the answer, e.g. '{"value":"Clay"}'.
const unwrapJsonValue = (v: unknown): unknown => {
  if (typeof v !== 'string' || !v.trim().startsWith('{')) return v;
  try {
    const parsed = JSON.parse(v);
    return isDict(parsed) && 'value' in parsed ? parsed.value : v;
  } catch {
    return v;
  }
};

// Internal flags the app writes into `public` that are not answers.
const HIDDEN_KEYS = new Set(['isEntireSite']);

const formatValue = (input: unknown): string => {
  const v = unwrapJsonValue(input);
  if (v === null || v === undefined || v === '') return '-';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return v.map(formatValue).join(', ');
  if (isDict(v)) return JSON.stringify(v);
  return String(v);
};

// Coordinates can be [lng, lat] or { lat, long }.
const formatLocation = (loc: unknown): string | undefined => {
  if (!isDict(loc)) return undefined;
  let lng: unknown;
  let lat: unknown;
  if (Array.isArray(loc.coordinates)) {
    [lng, lat] = loc.coordinates as unknown[];
  } else {
    lat = loc.lat ?? loc.latitude;
    lng = loc.long ?? loc.lng ?? loc.longitude;
  }
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng) || (nLat === 0 && nLng === 0)) return undefined;
  return `${nLat.toFixed(6)}, ${nLng.toFixed(6)}`;
};

interface Field {
  key: string;
  label: string;
  value: string;
  visibility: 'public' | 'private';
}

const readFields = (group: unknown, visibility: Field['visibility']): Field[] => {
  if (!isDict(group)) return [];
  return Object.entries(group).filter(([key]) => !HIDDEN_KEYS.has(key)).map(([key, raw]) => {
    if (isDict(raw) && 'value' in raw) {
      const unit = str(raw.unit);
      const value = formatValue(raw.value);
      return {
        key,
        label: str(raw.label) || humanize(key),
        value: unit && value !== '-' ? `${value} ${unit}` : value,
        visibility,
      };
    }
    return { key, label: humanize(key), value: formatValue(raw), visibility };
  });
};

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex justify-between gap-2">
    <span className="text-muted-foreground">{label}</span>
    <span className="font-medium text-foreground text-right break-all">{children}</span>
  </div>
);

export const InterventionMetadata = ({ metadata }: { metadata?: Record<string, unknown> }) => {
  const [showRaw, setShowRaw] = useState(false);
  if (!isDict(metadata) || Object.keys(metadata).length === 0) return null;

  const app = isDict(metadata.app) ? metadata.app : {};
  const device = [str(app.deviceManufacturer) || str(app.deviceBrand), str(app.deviceModel)]
    .filter(Boolean)
    // Brand is often repeated in the model name ("Samsung SM-A515F" vs "Apple iPhone 13").
    .filter((part, i, all) => i === 0 || !String(all[0]).toLowerCase().includes(String(part).toLowerCase()))
    .join(' ');
  const os = [str(app.deviceSystemName), str(app.deviceSystemVersion)].filter(Boolean).join(' ');
  const appVersion = str(app.appVersion);
  const deviceLocation = formatLocation(app.deviceLocation);

  const deviceRows = [
    device && { label: 'Device', value: device },
    os && { label: 'Operating system', value: os },
    appVersion && { label: 'App version', value: appVersion },
    deviceLocation && { label: 'Device location', value: deviceLocation },
  ].filter(Boolean) as { label: string; value: string }[];

  const fields = [...readFields(metadata.public, 'public'), ...readFields(metadata.private, 'private')];

  return (
    <div className="mt-6 pt-6 border-t border-border space-y-6 text-sm">
      {deviceRows.length > 0 && (
        <div>
          <h4 className="font-medium text-foreground mb-3 flex items-center gap-2">
            <Smartphone className="h-3.5 w-3.5 text-primary" />
            Captured with
          </h4>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3">
            {deviceRows.map((r) => (
              <Row key={r.label} label={r.label}>{r.value}</Row>
            ))}
          </div>
        </div>
      )}

      {fields.length > 0 && (
        <div>
          <h4 className="font-medium text-foreground mb-3 flex items-center gap-2">
            <ListChecks className="h-3.5 w-3.5 text-primary" />
            Extra data ({fields.length})
          </h4>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3">
            {fields.map((f) => (
              <Row
                key={`${f.visibility}-${f.key}`}
                label={f.label}
              >
                <span className="inline-flex items-center gap-1.5">
                  {f.value}
                  {f.visibility === 'private' && (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal">Private</Badge>
                  )}
                </span>
              </Row>
            ))}
          </div>
        </div>
      )}

      <div>
        <button
          onClick={() => setShowRaw((v) => !v)}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showRaw && 'rotate-180')} />
          {showRaw ? 'Hide raw metadata' : 'Show raw metadata'}
        </button>
        {showRaw && (
          <div className="mt-3 bg-muted/40 rounded-lg p-4 max-h-60 overflow-y-auto">
            <pre className="text-xs text-muted-foreground whitespace-pre-wrap">
              {JSON.stringify(metadata, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
