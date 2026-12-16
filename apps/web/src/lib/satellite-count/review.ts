/**
 * Review model and persistence for satellite tree counts.
 *
 * A saved review lives on the TreeMapper server (table
 * intervention_satellite_count, routes under /satellite-counts). Every save
 * adds a new current count and keeps the earlier ones as history; it never
 * changes the intervention's own tree count. Only the in-flight analysis job
 * is kept in localStorage, because it points at the analysis service, not at
 * anything the server stores.
 */
import {
  deleteSatelliteCount,
  getLatestSatelliteCount,
  saveSatelliteCount,
} from '@shared-core/fetchApi/api.fetch';
import { useAuthStore } from '@/stores/auth-store';
import type { AnalysisResult, AnalysisSummary } from './api';
import type { BBox } from './mercator';
import type { ImageryMetadata } from './wayback';

export interface CaptureInfo {
  releaseNum: number;
  releaseLabel: string;
  releaseUrlTemplate: string;
  zoom: number;
  gsd: number;
  bounds: BBox;
  width: number;
  height: number;
  totalTiles: number;
  missingTiles: number;
  blankTiles: number;
  imagery: ImageryMetadata | null;
  capturedAt: string;
}

/**
 * Where the analysed image came from, in the words shown next to every count.
 * A satellite count is an estimate, and the product review asked that each
 * result carry its image date and source so a reader can judge it.
 */
export function imageryCredit(capture: CaptureInfo): { date: string | null; source: string } {
  const provider = [capture.imagery?.provider, capture.imagery?.source].filter(Boolean).join(', ');
  const base = `Esri World Imagery (Wayback ${capture.releaseLabel})`;
  return { date: capture.imagery?.date ?? null, source: provider ? `${base}, ${provider}` : base };
}

export interface PendingJob {
  jobId: string;
  apiUrl: string;
  submittedAt: string;
  capture: CaptureInfo;
  minScore: number;
}

export type PointSource = 'ai' | 'manual';
export type PointStatus = 'confirmed' | 'rejected';

export interface ReviewPoint {
  key: string;
  lon: number;
  lat: number;
  source: PointSource;
  status: PointStatus;
  score?: number;
  crownDiameterM?: number;
  aiId?: number;
}

export interface ReviewCounts {
  ai_detected: number;
  ai_rejected: number;
  manual_added: number;
  final: number;
}

export interface ReviewedCollection {
  type: 'FeatureCollection';
  metadata: {
    version: 1;
    /** set by the server on a saved count */
    count_uid?: string;
    intervention_uid: string;
    intervention_hid?: string;
    project_uid?: string;
    counts: ReviewCounts;
    reviewed: boolean;
    reviewed_at: string;
    reviewed_by?: { id?: string | number; name?: string };
    analysis: {
      job_id: string;
      api_url: string;
      model: string;
      min_score: number;
      summary: AnalysisSummary;
      warnings: string[];
    };
    imagery: CaptureInfo;
  };
  features: {
    type: 'Feature';
    id: string;
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: {
      source: PointSource;
      status: PointStatus;
      score: number | null;
      crown_diameter_m: number | null;
      ai_id: number | null;
    };
  }[];
}

// ---------------------------------------------------------------------------

export const countPoints = (points: ReviewPoint[]): ReviewCounts => {
  const ai = points.filter(p => p.source === 'ai');
  const rejected = ai.filter(p => p.status === 'rejected').length;
  const manual = points.filter(p => p.source === 'manual' && p.status === 'confirmed').length;
  return { ai_detected: ai.length, ai_rejected: rejected, manual_added: manual, final: ai.length - rejected + manual };
};

export const pointsFromResult = (result: AnalysisResult): ReviewPoint[] =>
  result.features
    .filter(f => f.geometry?.type === 'Point')
    .map(f => ({
      key: `ai-${f.properties.id}`,
      lon: f.geometry!.coordinates[0],
      lat: f.geometry!.coordinates[1],
      source: 'ai' as const,
      status: 'confirmed' as const,
      score: f.properties.score,
      crownDiameterM: f.properties.crown_diameter_m,
      aiId: f.properties.id,
    }));

export const pointsFromReview = (fc: ReviewedCollection): ReviewPoint[] =>
  fc.features.map(f => ({
    key: f.id,
    lon: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
    source: f.properties.source,
    status: f.properties.status,
    score: f.properties.score ?? undefined,
    crownDiameterM: f.properties.crown_diameter_m ?? undefined,
    aiId: f.properties.ai_id ?? undefined,
  }));

export function buildReviewedCollection(args: {
  points: ReviewPoint[];
  interventionUid: string;
  interventionHid?: string;
  projectUid?: string;
  job: PendingJob;
  result: Pick<AnalysisResult, 'summary' | 'warnings'>;
  reviewer?: { id?: string | number; name?: string };
}): ReviewedCollection {
  const { points, job, result } = args;
  return {
    type: 'FeatureCollection',
    metadata: {
      version: 1,
      intervention_uid: args.interventionUid,
      intervention_hid: args.interventionHid,
      project_uid: args.projectUid,
      counts: countPoints(points),
      reviewed: true,
      reviewed_at: new Date().toISOString(),
      reviewed_by: args.reviewer,
      analysis: {
        job_id: job.jobId,
        api_url: job.apiUrl,
        model: result.summary.model,
        min_score: job.minScore,
        summary: result.summary,
        warnings: result.warnings,
      },
      imagery: job.capture,
    },
    features: points.map(p => ({
      type: 'Feature',
      id: p.key,
      geometry: { type: 'Point', coordinates: [round7(p.lon), round7(p.lat)] },
      properties: {
        source: p.source,
        status: p.status,
        score: p.score ?? null,
        crown_diameter_m: p.crownDiameterM ?? null,
        ai_id: p.aiId ?? null,
      },
    })),
  };
}

const round7 = (v: number) => Math.round(v * 1e7) / 1e7;

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

const JOB_KEY = (uid: string) => `treemapper:satellite-count:job:${uid}`;
export const CHANGE_EVENT = 'treemapper:satellite-count-changed';

const notify = (uid: string) =>
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { uid } }));

const read = <T,>(key: string): T | null => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

const write = (key: string, value: unknown, uid: string) => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error('Could not store the satellite count job', err);
    throw new Error('Could not save in this browser (storage is full or blocked).');
  }
  notify(uid);
};

export const loadPendingJob = (uid: string) => read<PendingJob>(JOB_KEY(uid));
export const savePendingJob = (uid: string, job: PendingJob) => write(JOB_KEY(uid), job, uid);
export const clearPendingJob = (uid: string) => write(JOB_KEY(uid), null, uid);

interface Envelope<T> { statusCode: number; message?: string; data: T }

const token = () => {
  const t = useAuthStore.getState().accessToken;
  if (!t) throw new Error('You are signed out. Please sign in again.');
  return t;
};

const unwrap = <T,>(res: Envelope<T>, fallback: string): T => {
  // success is always statusCode 200 in the body, whatever the HTTP code
  if (res?.statusCode !== 200) throw new Error(res?.message || fallback);
  return res.data;
};

/** The current saved count of an intervention, or null if none is saved. */
export async function loadReview(projectUid: string, uid: string): Promise<ReviewedCollection | null> {
  const res = await getLatestSatelliteCount(token(), projectUid, uid);
  return unwrap<ReviewedCollection | null>(res, 'Could not load the saved satellite count') ?? null;
}

/** Save a reviewed count on the server. It becomes the current count. */
export async function persistReview(projectUid: string, uid: string, fc: ReviewedCollection): Promise<ReviewedCollection> {
  const res = await saveSatelliteCount(token(), projectUid, uid, fc);
  const saved = unwrap<ReviewedCollection>(res, 'Could not save the satellite count');
  notify(uid);
  return saved;
}

/** Delete one saved count; the one saved before it becomes current again. */
export async function deleteReview(projectUid: string, uid: string, countUid: string): Promise<void> {
  const res = await deleteSatelliteCount(token(), projectUid, uid, countUid);
  unwrap(res, 'Could not delete the satellite count');
  notify(uid);
}

export function downloadGeoJSON(fc: ReviewedCollection, filename: string) {
  const blob = new Blob([JSON.stringify(fc, null, 2)], { type: 'application/geo+json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
