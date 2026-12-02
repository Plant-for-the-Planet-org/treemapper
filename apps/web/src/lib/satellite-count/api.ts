/**
 * Client for Satellite Count's tree-count analysis (treemapper-analysis).
 *
 * The browser never calls that service directly. Every call goes to the
 * TreeMapper server (`/satellite-analysis/...`), which checks the user's
 * project role and forwards it with the service's key. The response shapes
 * below are the analysis service's own, unwrapped from the server envelope.
 */
import { useAuthStore } from '@/stores/auth-store';
import type { BBox } from './mercator';

/**
 * Where the analysis is reached from. Kept on a pending job and in a saved
 * count's metadata as a record of which backend made it.
 */
export const ANALYSIS_API_URL = '/api/server/satellite-analysis';

/**
 * Satellite Count is shown only where the deployment says the analysis
 * service is set up. Read at build time like every NEXT_PUBLIC_* var: a
 * deployment without it (heroku.yml does not set it) keeps the feature
 * hidden, so users never get a button that cannot reach a backend. The
 * server also needs TREE_ANALYSIS_API_URL and TREE_ANALYSIS_API_KEY.
 */
export const SATELLITE_COUNT_ENABLED = process.env.NEXT_PUBLIC_SATELLITE_COUNT_ENABLED === 'true';

export type JobState = 'queued' | 'running' | 'succeeded' | 'failed';

export interface AnalysisSummary {
  tree_count: number;
  georeferenced?: boolean;
  aoi_area_ha: number | null;
  analysed_area_ha?: number;
  trees_per_ha: number | null;
  mean_score: number | null;
  median_crown_diameter_m: number | null;
  canopy_cover_estimate: number;
  image: { width: number; height: number; crs: string | null; bounds: BBox | null };
  ground_resolution_m: number;
  model: string;
  resample_factor: number;
  tiles_processed: number;
  processing_seconds: number;
  [key: string]: unknown;
}

export interface AnalysisStatus {
  id: string;
  status: JobState;
  progress: number;
  created_at: string;
  started_at?: string;
  finished_at?: string;
  error?: string;
  summary?: AnalysisSummary;
  warnings?: string[];
}

export interface DetectedTree {
  type: 'Feature';
  id: number;
  geometry: { type: 'Point'; coordinates: [number, number] } | null;
  properties: {
    id: number;
    score: number;
    crown_diameter_m: number;
    pixel_center: [number, number];
    pixel_bbox: [number, number, number, number];
    crown_bbox?: BBox;
  };
}

export interface AnalysisResult {
  type: 'FeatureCollection';
  summary: AnalysisSummary;
  warnings: string[];
  features: DetectedTree[];
}

export class AnalysisApiError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

const analysesUrl = (projectUid: string, jobId?: string) =>
  `${ANALYSIS_API_URL}/projects/${encodeURIComponent(projectUid)}/analyses` +
  (jobId ? `/${encodeURIComponent(jobId)}` : '');

async function send(url: string, init: RequestInit = {}): Promise<Response> {
  const token = useAuthStore.getState().accessToken;
  if (!token) throw new AnalysisApiError('You are signed out. Please sign in again.', 401);
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers });
  } catch {
    throw new AnalysisApiError('Cannot reach the TreeMapper server. Please check your connection.');
  }
  if (!res.ok) {
    let message = '';
    try {
      const body = await res.json();
      message = typeof body?.message === 'string' ? body.message : '';
    } catch { /* not JSON */ }
    throw new AnalysisApiError(message || res.statusText || `Request failed (${res.status})`, res.status);
  }
  return res;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const body = await (await send(url, init)).json();
  // success is always statusCode 200 in the body, whatever the HTTP code
  if (body?.statusCode !== 200) throw new AnalysisApiError(body?.message || 'Request failed', body?.statusCode);
  return body.data as T;
}

export interface SubmitParams {
  bounds: BBox;
  min_score?: number;
  detector?: string;
}

export function submitAnalysis(
  projectUid: string,
  image: Blob,
  aoi: object,
  params: SubmitParams,
): Promise<AnalysisStatus> {
  const form = new FormData();
  form.append('image', image, 'capture.jpg');
  form.append('aoi', new Blob([JSON.stringify(aoi)], { type: 'application/geo+json' }), 'aoi.geojson');
  form.append('params', JSON.stringify({ crs: 'EPSG:3857', ...params }));
  return request<AnalysisStatus>(analysesUrl(projectUid), { method: 'POST', body: form });
}

export const getAnalysisStatus = (projectUid: string, id: string) =>
  request<AnalysisStatus>(analysesUrl(projectUid, id));

export const getAnalysisResult = (projectUid: string, id: string) =>
  request<AnalysisResult>(`${analysesUrl(projectUid, id)}/result`);

/**
 * The processed image. Fetched rather than linked, because an <img src>
 * cannot send the bearer token; show it through URL.createObjectURL.
 */
export async function getAnalysisOverlay(
  projectUid: string,
  id: string,
  mode: 'annotated' | 'transparent' = 'annotated',
): Promise<Blob> {
  return (await send(`${analysesUrl(projectUid, id)}/overlay?mode=${mode}`)).blob();
}
