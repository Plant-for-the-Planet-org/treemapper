'use client';

/**
 * "Approve and sync to Platform" for an in-review project in the
 * Plant-for-the-Planet platform workspace.
 *
 * PROOF OF CONCEPT. The modal shows what a real sync would create on the
 * Platform (the TTC backend): the owner's account, the project and its sites.
 * The Platform part is simulated: no request leaves for TTC, and nothing new
 * exists on the server for it yet. The last step is real: it calls the
 * existing workspace status route and moves the project from In Review to
 * Active.
 *
 * The site GeoJSON shown is normalised the same way
 * `apps/server/src/sites/ttc-sync.service.ts` (toFeatureCollection) does before
 * it posts a site, so what the reviewer reads is what TTC would receive.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FolderTree,
  MapPin,
  RefreshCw,
  TriangleAlert,
  UploadCloud,
  UserCircle,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { getSingleProjectDetails, getUserProjectSites, updateProjectStatusApi } from '@shared-core/fetchApi/api.fetch';
import { sanitizeAvatarUrl } from '@shared-core/utils/avatarUrl';
import { useToken } from '@/context/useTokenContext';
import { findAreaInHa } from '@/utils/geoJSON.helper';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import type { Project } from '../types';
import {
  CreateBadge,
  SectionCard,
  ShapeThumb,
  STEP_DELAY_MS,
  StepIcon,
  countryName,
  geometryType,
  humanize,
  toFeatureCollection,
  wait,
  type GeoJsonLike,
  type StepState,
} from './platformShared';

/* ─── types ──────────────────────────────────────────────────────────────── */

/** The fields of GET /projects/:id the modal reads. */
interface ProjectDetails {
  name?: string;
  slug?: string;
  description?: string | null;
  classification?: string | null;
  ecosystem?: string | null;
  scale?: string | null;
  target?: number | null;
  website?: string | null;
  videoUrl?: string | null;
  country?: string | null;
  intensity?: number | string | null;
  revisionPeriodicity?: string | null;
  originalGeometry?: GeoJsonLike | null;
}

/** One row of GET /projects/:id/sites (owner/admin shape). */
interface SiteWithGeometry {
  uid: string;
  originalGeometry: GeoJsonLike | null;
  remoteId?: string | null;
}

type SiteAction = 'create' | 'linked' | 'skip';

interface SitePlan {
  uid: string;
  name: string;
  areaHa: number | null;
  reviewStatus: string | null;
  geometry: GeoJsonLike | null;
  featureCollection: GeoJsonLike | null;
  action: SiteAction;
  reason?: string;
}

type Phase = 'review' | 'syncing' | 'done';

interface SyncStep {
  key: 'account' | 'project' | 'sites' | 'status';
  label: string;
  state: StepState;
}

/* ─── helpers ────────────────────────────────────────────────────────────── */

function locationLabel(g: GeoJsonLike | null | undefined): string | null {
  if (!g) return null;
  const geom = g.type === 'Feature' ? g.geometry : g.type === 'FeatureCollection' ? g.features?.[0]?.geometry : g;
  if (geom?.type === 'Point' && Array.isArray(geom.coordinates)) {
    const [lng, lat] = geom.coordinates as number[];
    return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
  }
  const t = geometryType(g);
  return t ? `${t} boundary` : null;
}

/* ─── small building blocks ──────────────────────────────────────────────── */

function Field({ label, value, wide = false }: { label: string; value: React.ReactNode; wide?: boolean }) {
  const empty = value === null || value === undefined || value === '';
  return (
    <div className={cn('min-w-0', wide && 'sm:col-span-2')}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('mt-0.5 text-sm break-words', empty ? 'text-muted-foreground/70 italic' : 'text-foreground')}>
        {empty ? 'Not set' : value}
      </dd>
    </div>
  );
}

function SiteRow({ site }: { site: SitePlan }) {
  const [open, setOpen] = useState(false);
  const json = useMemo(
    () => (open && site.featureCollection ? JSON.stringify(site.featureCollection, null, 2) : ''),
    [open, site.featureCollection],
  );
  const type = geometryType(site.geometry);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(site.featureCollection, null, 2));
      toast.success('GeoJSON copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  return (
    <li className={cn('py-3', site.action === 'skip' && 'opacity-60')}>
      <div className="flex items-center gap-3">
        <ShapeThumb geometry={site.geometry} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-medium text-foreground">{site.name}</span>
            {site.action === 'linked' && (
              <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700">Already on Platform</Badge>
            )}
            {site.action === 'create' && site.reviewStatus && site.reviewStatus !== 'approved' && (
              <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700">
                Site {humanize(site.reviewStatus)?.toLowerCase()}
              </Badge>
            )}
          </div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {site.action === 'skip'
              ? `Not copied: ${site.reason}`
              : [site.areaHa != null ? `${site.areaHa.toLocaleString()} ha` : null, type].filter(Boolean).join(' · ')}
          </div>
        </div>
        {site.featureCollection && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 flex-shrink-0 gap-1 text-xs text-muted-foreground"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
          >
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            GeoJSON
          </Button>
        )}
      </div>

      {open && site.featureCollection && (
        <div className="relative mt-2 ml-[56px]">
          <pre className="max-h-56 overflow-auto rounded-[6px] border bg-muted/40 p-3 pr-12 font-mono text-[11px] leading-relaxed text-foreground">
            {json}
          </pre>
          <Button
            variant="outline"
            size="icon"
            className="absolute top-2 right-2 h-7 w-7 bg-background"
            onClick={copy}
            aria-label="Copy GeoJSON"
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </li>
  );
}

/* ─── PlatformSyncModal ──────────────────────────────────────────────────── */

export function PlatformSyncModal({
  project,
  workspaceUid,
  open,
  onOpenChange,
  onApproved,
}: {
  project: Project | null;
  workspaceUid: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the project is really Active, so lists can update. */
  onApproved: (projectUid: string) => void;
}) {
  const { accessToken } = useToken();
  const [fetching, setFetching] = useState(false);
  // Which project the loaded data belongs to. Until it matches, the modal
  // shows skeletons, so the first paint never shows every site as "no boundary".
  const [loadedUid, setLoadedUid] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [details, setDetails] = useState<ProjectDetails | null>(null);
  const [siteGeometry, setSiteGeometry] = useState<Map<string, SiteWithGeometry>>(new Map());
  const [phase, setPhase] = useState<Phase>('review');
  const [steps, setSteps] = useState<SyncStep[]>([]);
  const [statusError, setStatusError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!project || !accessToken) return;
    setFetching(true);
    setLoadError(null);
    // A workspace owner/admin reaches both routes through the project guard's
    // workspace fallback, so no project membership is needed.
    const [detailsRes, sitesRes] = await Promise.all([
      getSingleProjectDetails(accessToken, project.uid),
      getUserProjectSites(accessToken, project.uid),
    ]);
    setDetails(detailsRes?.statusCode === 200 && detailsRes?.data ? detailsRes.data : null);
    if (Array.isArray(sitesRes?.data)) {
      setSiteGeometry(new Map((sitesRes.data as SiteWithGeometry[]).map((s) => [s.uid, s])));
    } else {
      setSiteGeometry(new Map());
      setLoadError('Could not load the site shapes.');
    }
    setLoadedUid(project.uid);
    setFetching(false);
  }, [project, accessToken]);

  // Fresh start every time the modal opens for a project.
  useEffect(() => {
    if (!open || !project) return;
    setPhase('review');
    setSteps([]);
    setStatusError(null);
    setDetails(null);
    setLoadedUid(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, project?.uid]);

  /*
   * Start from the workspace list's sites: that query drops soft-deleted rows,
   * while the per-project sites route does not filter them for admins. The
   * shapes come from the sites route, matched by uid.
   */
  const sites: SitePlan[] = useMemo(() => {
    if (!project) return [];
    return project.sites.map((s) => {
      const remote = siteGeometry.get(s.uid);
      const geometry = remote?.originalGeometry ?? null;
      const featureCollection = toFeatureCollection(geometry, s.name);
      const areaHa = s.area ?? (geometry ? Number(findAreaInHa(geometry)) || null : null);
      const base = { uid: s.uid, name: s.name, areaHa, reviewStatus: s.reviewStatus, geometry, featureCollection };
      if (!geometry) return { ...base, action: 'skip' as const, reason: 'no boundary drawn' };
      if (s.reviewStatus === 'rejected') return { ...base, action: 'skip' as const, reason: 'site was rejected' };
      if (remote?.remoteId) return { ...base, action: 'linked' as const };
      return { ...base, action: 'create' as const };
    });
  }, [project, siteGeometry]);

  const toCreate = sites.filter((s) => s.action === 'create');
  const linked = sites.filter((s) => s.action === 'linked');
  const skipped = sites.filter((s) => s.action === 'skip');

  const loading = fetching || loadedUid !== project?.uid;
  const owner = project?.owner ?? null;
  const p = { ...project, ...details } as Project & ProjectDetails;

  const canConfirm = !!project && !!owner && !loading && !loadError && phase === 'review';

  const setStep = (key: SyncStep['key'], state: StepState) =>
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, state } : s)));

  const runStatusStep = async () => {
    if (!project) return false;
    setStatusError(null);
    setStep('status', 'running');
    const res = await updateProjectStatusApi(accessToken, workspaceUid, project.uid, 'active');
    if (res?.statusCode !== 200 || !res?.data) {
      setStep('status', 'failed');
      setStatusError(res?.message || 'Could not set the project to Active.');
      return false;
    }
    setStep('status', 'done');
    onApproved(project.uid);
    return true;
  };

  const handleConfirm = async () => {
    if (!project || !owner) return;
    setPhase('syncing');
    setSteps([
      { key: 'account', label: `Platform account for ${owner.displayName}`, state: 'waiting' },
      { key: 'project', label: `Project "${p.name}"`, state: 'waiting' },
      {
        key: 'sites',
        label: `${toCreate.length} site${toCreate.length === 1 ? '' : 's'}${linked.length ? `, ${linked.length} already there` : ''}`,
        state: 'waiting',
      },
      { key: 'status', label: 'Mark the project Active', state: 'waiting' },
    ]);

    // Simulated Platform writes (POC). Each would be a TTC call in the real flow.
    for (const key of ['account', 'project', 'sites'] as const) {
      setStep(key, 'running');
      await wait(STEP_DELAY_MS);
      setStep(key, 'done');
    }

    if (await runStatusStep()) {
      await wait(400);
      setPhase('done');
    }
  };

  const handleOpenChange = (next: boolean) => {
    // Do not let a stray click or Esc close the modal halfway through.
    if (!next && phase === 'syncing' && steps.some((s) => s.state === 'running')) return;
    onOpenChange(next);
  };

  if (!project) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[90vh] w-[min(92vw,46rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none"
      >
        <DialogHeader className="flex-shrink-0 gap-1.5 border-b px-6 py-5">
          <div className="flex items-center gap-2">
            <UploadCloud className="h-4 w-4 text-muted-foreground" />
            <DialogTitle className="text-base font-semibold">
              {phase === 'done' ? 'Project approved' : 'Approve and sync to Platform'}
            </DialogTitle>
            <Badge variant="outline" className="ml-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Preview
            </Badge>
          </div>
          <DialogDescription className="text-sm">
            {phase === 'review'
              ? 'Check what will be created on the Plant-for-the-Planet Platform. When you approve, the project also becomes Active here.'
              : phase === 'syncing'
                ? 'Syncing. Please keep this window open.'
                : `${project.name} is now Active.`}
          </DialogDescription>
        </DialogHeader>

        {/* ── Review ─────────────────────────────────────────────── */}
        {phase === 'review' && (
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            {/* Account */}
            <SectionCard
              icon={<UserCircle className="h-4 w-4" />}
              title="Account"
              hint="Created for this email, or linked if one already exists. Set as a restoration organization."
              badge={owner && <CreateBadge>Create or link</CreateBadge>}
            >
              {owner ? (
                <div className="flex items-center gap-3">
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={sanitizeAvatarUrl(owner.image) || undefined} alt={owner.displayName} />
                    <AvatarFallback>
                      <UserCircle className="h-7 w-7 text-muted-foreground" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-foreground">{owner.displayName}</div>
                    <div className="truncate text-xs text-muted-foreground">{owner.email}</div>
                  </div>
                  <Badge variant="outline" className="flex-shrink-0 gap-1">
                    <Building2 className="h-3 w-3" />
                    Restoration org
                  </Badge>
                </div>
              ) : (
                <p className="flex items-center gap-2 text-sm text-destructive">
                  <TriangleAlert className="h-4 w-4" />
                  This project has no owner, so there is no account to sync it to.
                </p>
              )}
            </SectionCard>

            {/* Project */}
            <SectionCard
              icon={<FolderTree className="h-4 w-4" />}
              title="Project"
              hint="Empty fields can be filled in on the Platform later."
              badge={<CreateBadge />}
            >
              {loading ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="space-y-1.5">
                      <Skeleton className="h-3 w-20" />
                      <Skeleton className="h-4 w-40" />
                    </div>
                  ))}
                </div>
              ) : (
                <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  <Field label="Name" value={p.name} />
                  <Field label="Slug" value={p.slug && <span className="font-mono text-xs">/{p.slug}</span>} />
                  <Field label="Description" value={p.description} wide />
                  <Field label="Purpose" value={humanize(p.purpose)} />
                  <Field label="Classification" value={humanize(p.classification)} />
                  <Field label="Ecosystem" value={humanize(p.ecosystem)} />
                  <Field label="Country" value={countryName(p.country)} />
                  <Field label="Target trees" value={p.target != null ? p.target.toLocaleString() : null} />
                  <Field label="Location" value={locationLabel(p.originalGeometry)} />
                  <Field
                    label="Website"
                    value={
                      p.website && (
                        <a href={p.website} target="_blank" rel="noopener noreferrer" className="text-[#007A49] hover:underline">
                          {p.website}
                        </a>
                      )
                    }
                  />
                  <Field label="Video" value={p.videoUrl} />
                </dl>
              )}
            </SectionCard>

            {/* Sites */}
            <SectionCard
              icon={<MapPin className="h-4 w-4" />}
              title={`Sites (${sites.length})`}
              hint="Each site is copied with its name and boundary as GeoJSON."
              badge={toCreate.length > 0 && <CreateBadge>{toCreate.length} to create</CreateBadge>}
            >
              {loading ? (
                <div className="space-y-3">
                  {Array.from({ length: Math.min(Math.max(project.sites.length, 1), 3) }).map((_, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <Skeleton className="h-11 w-11" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-3.5 w-1/3" />
                        <Skeleton className="h-3 w-1/5" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : loadError ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-2 text-sm text-destructive">
                    <TriangleAlert className="h-4 w-4" />
                    {loadError}
                  </p>
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={load}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Try again
                  </Button>
                </div>
              ) : sites.length === 0 ? (
                <p className="text-sm text-muted-foreground">This project has no sites yet. Only the project is created.</p>
              ) : (
                <ul className="divide-y">
                  {[...toCreate, ...linked, ...skipped].map((s) => (
                    <SiteRow key={s.uid} site={s} />
                  ))}
                </ul>
              )}
            </SectionCard>
          </div>
        )}

        {/* ── Syncing / done ─────────────────────────────────────── */}
        {phase !== 'review' && (
          <div className="flex-1 overflow-y-auto px-6 py-6">
            {phase === 'done' && (
              <div className="mb-6 flex flex-col items-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
                  <Check className="h-6 w-6 text-emerald-600" />
                </div>
                <p className="mt-3 text-base font-semibold text-foreground">Synced to the Platform</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  {owner?.displayName} can now finish the project profile on the Platform.
                </p>
              </div>
            )}

            <ol className="space-y-3">
              {steps.map((s) => (
                <li key={s.key} className="flex items-center gap-3">
                  <StepIcon state={s.state} />
                  <span className={cn('text-sm', s.state === 'waiting' ? 'text-muted-foreground' : 'text-foreground')}>
                    {s.label}
                  </span>
                </li>
              ))}
            </ol>

            {statusError && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-[6px] border border-red-200 bg-red-50 px-3 py-2">
                <p className="text-sm text-red-700">{statusError}</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 bg-background"
                  onClick={async () => {
                    if (await runStatusStep()) setPhase('done');
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Try again
                </Button>
              </div>
            )}

            {phase === 'done' && (
              <p className="mt-6 border-t pt-4 text-xs text-muted-foreground">
                Preview only: nothing was sent to the Platform yet. The status change to Active is real.
              </p>
            )}
          </div>
        )}

        {/* ── Footer ─────────────────────────────────────────────── */}
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-t bg-muted/30 px-6 py-4">
          <p className="text-xs text-muted-foreground">
            {phase === 'review' && !loading && owner
              ? `Creates 1 account, 1 project and ${toCreate.length} site${toCreate.length === 1 ? '' : 's'}.`
              : ''}
          </p>
          <div className="flex items-center gap-2">
            {phase === 'review' && (
              <>
                <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button size="sm" className="gap-1.5" disabled={!canConfirm} onClick={handleConfirm}>
                  <UploadCloud className="h-3.5 w-3.5" />
                  Approve and sync
                </Button>
              </>
            )}
            {phase === 'syncing' && statusError && (
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            )}
            {phase === 'done' && (
              <Button size="sm" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default PlatformSyncModal;
