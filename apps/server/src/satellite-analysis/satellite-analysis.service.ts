import {
  BadGatewayException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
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
@Injectable()
export class SatelliteAnalysisService {
  private readonly logger = new Logger(SatelliteAnalysisService.name);

  constructor(private readonly config: ConfigService) {}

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
  async submit(contentType: string, body: Buffer): Promise<unknown> {
    const res = await this.call(
      '/v1/analyses',
      { method: 'POST', headers: { 'Content-Type': contentType }, body: new Uint8Array(body) },
      SUBMIT_TIMEOUT_MS,
    );
    return res.json();
  }

  async status(jobId: string): Promise<unknown> {
    return (await this.call(this.jobPath(jobId), {}, READ_TIMEOUT_MS)).json();
  }

  async result(jobId: string): Promise<unknown> {
    return (await this.call(`${this.jobPath(jobId)}/result`, {}, READ_TIMEOUT_MS)).json();
  }

  async overlay(jobId: string, mode: 'annotated' | 'transparent'): Promise<{ body: Buffer; contentType: string }> {
    const res = await this.call(`${this.jobPath(jobId)}/overlay?mode=${mode}`, {}, READ_TIMEOUT_MS);
    return {
      body: Buffer.from(await res.arrayBuffer()),
      contentType: res.headers.get('content-type') || (mode === 'transparent' ? 'image/png' : 'image/jpeg'),
    };
  }

  async remove(jobId: string): Promise<null> {
    await this.call(this.jobPath(jobId), { method: 'DELETE' }, READ_TIMEOUT_MS);
    return null;
  }
}
