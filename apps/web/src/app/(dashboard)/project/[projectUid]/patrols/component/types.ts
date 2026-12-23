// Shapes returned by the server's patrols module (apps/server/src/patrols).

export interface PatrolPerson {
  uid: string;
  name: string;
  image: string | null;
}

export interface PatrolListItem {
  uid: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  distanceMeters: number;
  pointCount: number;
  photoCount: number;
  notes: string | null;
  site: { uid: string; name: string } | null;
  createdBy: PatrolPerson;
}

export interface PatrolTotals {
  count: number;
  distanceMeters: number;
  durationSeconds: number;
  walkers: number;
}

export interface PatrolPhoto {
  uid: string;
  image: string;
  note: string | null;
  takenAt: string;
  location: GeoJSON.Point | null;
}

export interface PatrolDetail extends Omit<PatrolListItem, 'photoCount'> {
  track: GeoJSON.LineString | null;
  /** [lng, lat, epochMs, accuracyM] */
  trackPoints: Array<[number, number, number, number]>;
  photos: PatrolPhoto[];
}

export const formatDuration = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${m} min`;
};

export const formatDistance = (meters: number) =>
  meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
