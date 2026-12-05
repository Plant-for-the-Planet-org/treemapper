import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** Heroku's router drops a request at 30s, so give up a little before that. */
const SUBMIT_TIMEOUT_MS = 25_000;
const READ_TIMEOUT_MS = 15_000;

/** Job ids from treemapper-analysis look like `an_<base64url>`. */
const JOB_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Forwards Satellite Count calls to the treemapper-analysis service.
 *
 * The browser never talks to that service: it has no user auth of its own,
 * only a shared key (`X-Analysis-Key`), and anyone holding its URL could
 * otherwise spend its CPU. Users are checked here (project role), then the
 * call goes on with the key.
 */
/** How long a job id stays tied to its project here. */
const JOB_OWNER_TTL_MS = 24 * 60 * 60 * 1000;
/** Counts one project may have queued or running at once. */
const MAX_OPEN_JOBS_PER_PROJECT = 3;

@Injectable()
export class SatelliteAnalysisService {
  private readonly logger = new Logger(SatelliteAnalysisService.name);

  /**
   * jobId -> owning project. The analysis service keys jobs by id alone and
   * knows nothing of projects, so without this an admin of any project could
   * read, or delete, another project's count by its id. In memory like the
   * analysis service's own job store: a restart loses both together.
   */
  private readonly jobs = new Map<string, { projectId: number; createdAt: number; open: boolean }>();

  constructor(private readonly config: ConfigService) {}

  private prune(now = Date.now()) {
    for (const [id, job] of this.jobs) {
      if (now - job.createdAt > JOB_OWNER_TTL_MS) this.jobs.delete(id);
    }
  }

  /** 404 unless this project started the job. */
  private assertOwned(projectId: number, jobId: string) {
    const job = this.jobs.get(jobId);
    if (!job || job.projectId !== projectId) {
      throw new NotFoundException('This analysis was not found.');
    }
  }

  private markFromStatus(jobId: string, payload: unknown) {
    const state = (payload as { status?: unknown } | null)?.status;
    const job = this.jobs.get(jobId);
    if (job && (state === 'succeeded' || state === 'failed')) job.open = false;
  }

  private baseUrl(): string {
    return (this.config.get<string>('TREE_ANALYSIS_API_URL') || 'http://localhost:8000').replace(/\/+$/, '');
  }

  private async call(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const key = this.config.get<string>('TREE_ANALYSIS_API_KEY');
    const headers = new Headers(init.headers);
    if (key) headers.set('X-Analysis-Key', key);

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl()}${path}`, { ...init, headers, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      this.logger.warn(`Tree-count service unreachable (${init.method || 'GET'} ${path}): ${(err as Error).message}`);
      throw new ServiceUnavailableException('The tree-count service cannot be reached. Please try again later.');
    }
    if (!res.ok) await this.raise(res, path);
    return res;
  }

  /** Turn an error from the analysis service into one for the user. */
  private async raise(res: Response, path: string): Promise<never> {
    let detail: string | undefined;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') detail = body.detail;
    } catch {
      /* not JSON */
    }
    // A 401 here means our key is wrong, not that the user is signed out.
    // Passing it on would make the dashboard treat the user as logged out.
    if (res.status === 401 || res.status === 403) {
      this.logger.error(`Tree-count service rejected the key (${res.status} on ${path}). Check TREE_ANALYSIS_API_KEY.`);
      throw new BadGatewayException('The tree-count service is not set up correctly. Please contact support.');
    }
    if (res.status >= 500) {
      this.logger.warn(`Tree-count service error ${res.status} on ${path}: ${detail ?? res.statusText}`);
      throw new HttpException(detail || 'The tree-count service had a problem. Please try again.', res.status === 503 ? 503 : 502);
    }
    // 404 (job expired or service restarted), 409 (not finished), 413, 422:
    // the service words these for the user, so pass them through.
    throw new HttpException(detail || `Request failed (${res.status}).`, res.status);
  }

  private jobPath(jobId: string): string {
    if (!JOB_ID.test(jobId)) throw new NotFoundException('This analysis was not found.');
    return `/v1/analyses/${jobId}`;
  }

  /** Forward the browser's multipart body untouched (image, aoi, params). */
  async submit(projectId: number, contentType: string, body: Buffer): Promise<unknown> {
    // The analysis queue is shared by every project; a handful of submits
    // from one project used to fill it for everyone.
    this.prune();
    const open = [...this.jobs.values()].filter((j) => j.projectId === projectId && j.open).length;
    if (open >= MAX_OPEN_JOBS_PER_PROJECT) {
      throw new HttpException(
        { message: `This project already has ${open} counts running. Wait for one to finish.`, code: 'too_many_analyses' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const res = await this.call(
      '/v1/analyses',
      // A view over the same bytes. `new Uint8Array(body)` copied the whole
      // upload, so a 45 MB image briefly took 90 MB.
      {
        method: 'POST',
        headers: { 'Content-Type': contentType },
        body: new Uint8Array(body.buffer as ArrayBuffer, body.byteOffset, body.byteLength),
      },
      SUBMIT_TIMEOUT_MS,
    );
    const payload = await res.json();
    const id = (payload as { id?: unknown } | null)?.id;
    if (typeof id === 'string' && JOB_ID.test(id)) {
      this.jobs.set(id, { projectId, createdAt: Date.now(), open: true });
      this.markFromStatus(id, payload);
    }
    return payload;
  }

  async status(projectId: number, jobId: string): Promise<unknown> {
    this.assertOwned(projectId, jobId);
    const payload = await (await this.call(this.jobPath(jobId), {}, READ_TIMEOUT_MS)).json();
    this.markFromStatus(jobId, payload);
    return payload;
  }

  async result(projectId: number, jobId: string): Promise<unknown> {
    this.assertOwned(projectId, jobId);
    return (await this.call(`${this.jobPath(jobId)}/result`, {}, READ_TIMEOUT_MS)).json();
  }

  async overlay(projectId: number, jobId: string, mode: 'annotated' | 'transparent'): Promise<{ body: Buffer; contentType: string }> {
    this.assertOwned(projectId, jobId);
    const res = await this.call(`${this.jobPath(jobId)}/overlay?mode=${mode}`, {}, READ_TIMEOUT_MS);
    return {
      body: Buffer.from(await res.arrayBuffer()),
      contentType: res.headers.get('content-type') || (mode === 'transparent' ? 'image/png' : 'image/jpeg'),
    };
  }

  async remove(projectId: number, jobId: string): Promise<null> {
    this.assertOwned(projectId, jobId);
    await this.call(this.jobPath(jobId), { method: 'DELETE' }, READ_TIMEOUT_MS);
    this.jobs.delete(jobId);
    return null;
  }
}
