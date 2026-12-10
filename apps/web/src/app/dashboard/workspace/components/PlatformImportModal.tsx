'use client';

/**
 * "Import from Platform": bring projects that exist on the Plant-for-the-Planet
 * Platform (the TTC backend) but not in TreeMapper into the platform workspace.
 *
 * PROOF OF CONCEPT. Fully mocked: the projects come from
 * `platformImportSample.ts`, the import steps are simulated, and nothing is
 * read from the Platform or written to TreeMapper.
 *
 * The real version can reuse the existing migration (`apps/server/src/migrate`),
 * which already copies one person's profile, projects, sites, species,
 * interventions and photos with the shared API key, keeps the Platform ids and
 * skips projects that already exist. It is missing two things: an admin route
 * that starts it for someone else's email, and a Platform call that lists every
 * project for the browse view.
 */

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Check,
  DownloadCloud,
  FolderTree,
  Info,
  Loader2,
  Mail,
  Search,
} from 'lucide-react';
import { findAreaInHa } from '@/utils/geoJSON.helper';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  CreateBadge,
  SectionCard,
  ShapeThumb,
  STEP_DELAY_MS,
  StepIcon,
  countryName,
  humanize,
  wait,
  type GeoJsonLike,
  type StepState,
} from './platformShared';
import {
  SAMPLE_PLATFORM_ORGS,
  SAMPLE_PLATFORM_PROJECTS,
  type PlatformOrg,
  type PlatformProject,
} from './platformImportSample';

type Phase = 'pick' | 'review' | 'importing' | 'done';
type FindMode = 'browse' | 'email';
type EmailSearch = { state: 'idle' } | { state: 'searching' } | { state: 'found'; org: PlatformOrg } | { state: 'none'; email: string };

interface ImportStep {
  key: string;
  label: string;
  state: StepState;
}

const orgById = new Map(SAMPLE_PLATFORM_ORGS.map((o) => [o.id, o]));
const SAMPLE_EMAIL_HINT = SAMPLE_PLATFORM_ORGS[0].email;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** All of a project's sites as one shape, for the row thumbnail. */
function projectShape(p: PlatformProject): GeoJsonLike {
  return {
    type: 'FeatureCollection',
    features: p.sites.map((s) => ({ type: 'Feature', geometry: s.geometry })),
  };
}

function areaHa(g: GeoJsonLike): number | null {
  const a = Number(findAreaInHa(g));
  return Number.isFinite(a) && a > 0 ? a : null;
}

/* ─── ProjectPickRow ─────────────────────────────────────────────────────── */

function ProjectPickRow({
  project,
  checked,
  onToggle,
  showOrg = true,
}: {
  project: PlatformProject;
  checked: boolean;
  onToggle: (id: string) => void;
  showOrg?: boolean;
}) {
  const org = orgById.get(project.orgId);
  const shape = useMemo(() => projectShape(project), [project]);
  const disabled = project.inTreeMapper;

  return (
    <li>
      <label
        className={cn(
          'flex items-center gap-3 py-3',
          disabled ? 'cursor-default opacity-60' : 'cursor-pointer',
        )}
      >
        <Checkbox
          checked={checked}
          disabled={disabled}
          onCheckedChange={() => onToggle(project.id)}
          aria-label={`Select ${project.name}`}
        />
        <ShapeThumb geometry={shape} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-foreground">{project.name}</div>
          <div className="truncate text-xs text-muted-foreground">
            {[
              showOrg ? org?.name : null,
              countryName(project.country),
              plural(project.sites.length, 'site'),
              `${project.treesPlanted.toLocaleString()} trees`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        </div>
        {disabled && (
          <Badge variant="outline" className="flex-shrink-0 border-sky-200 bg-sky-50 text-sky-700">
            In TreeMapper
          </Badge>
        )}
      </label>
    </li>
  );
}

/* ─── PlatformImportModal ────────────────────────────────────────────────── */

export function PlatformImportModal({
  open,
  onOpenChange,
  workspaceName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceName?: string;
}) {
  const [phase, setPhase] = useState<Phase>('pick');
  const [mode, setMode] = useState<FindMode>('browse');
  const [query, setQuery] = useState('');
  const [listFilter, setListFilter] = useState<'new' | 'all'>('new');
  const [email, setEmail] = useState('');
  const [emailSearch, setEmailSearch] = useState<EmailSearch>({ state: 'idle' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [steps, setSteps] = useState<ImportStep[]>([]);

  // Fresh start each time the modal opens.
  useEffect(() => {
    if (!open) return;
    setPhase('pick');
    setMode('browse');
    setQuery('');
    setListFilter('new');
    setEmail('');
    setEmailSearch({ state: 'idle' });
    setSelected(new Set());
    setSteps([]);
  }, [open]);

  const newCount = SAMPLE_PLATFORM_PROJECTS.filter((p) => !p.inTreeMapper).length;

  const browseList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SAMPLE_PLATFORM_PROJECTS.filter((p) => {
      if (listFilter === 'new' && p.inTreeMapper) return false;
      if (!q) return true;
      const org = orgById.get(p.orgId);
      return (
        p.name.toLowerCase().includes(q) ||
        (org?.name.toLowerCase().includes(q) ?? false) ||
        (countryName(p.country)?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [query, listFilter]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleFindByEmail = async () => {
    const value = email.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) return;
    setEmailSearch({ state: 'searching' });
    await wait(600);
    const org = SAMPLE_PLATFORM_ORGS.find((o) => o.email === value);
    setEmailSearch(org ? { state: 'found', org } : { state: 'none', email: value });
  };

  /* ── what the import would create ── */
  const chosen = SAMPLE_PLATFORM_PROJECTS.filter((p) => selected.has(p.id));
  const chosenOrgs = SAMPLE_PLATFORM_ORGS.filter((o) => chosen.some((p) => p.orgId === o.id));
  const totals = {
    sites: chosen.reduce((n, p) => n + p.sites.length, 0),
    species: chosen.reduce((n, p) => n + p.speciesCount, 0),
    interventions: chosen.reduce((n, p) => n + p.interventionCount, 0),
    images: chosen.reduce((n, p) => n + p.imageCount, 0),
  };

  const setStep = (key: string, state: StepState) =>
    setSteps((prev) => prev.map((s) => (s.key === key ? { ...s, state } : s)));

  const handleImport = async () => {
    const plan: ImportStep[] = [
      { key: 'accounts', label: plural(chosenOrgs.length, 'account'), state: 'waiting' },
      { key: 'projects', label: plural(chosen.length, 'project'), state: 'waiting' },
      { key: 'sites', label: plural(totals.sites, 'site'), state: 'waiting' },
      { key: 'species', label: plural(totals.species, 'species', 'species'), state: 'waiting' },
      { key: 'interventions', label: plural(totals.interventions, 'intervention'), state: 'waiting' },
      { key: 'images', label: plural(totals.images, 'photo'), state: 'waiting' },
    ];
    setSteps(plan);
    setPhase('importing');
    // Simulated (POC). Each step is one stage of the existing migration.
    for (const s of plan) {
      setStep(s.key, 'running');
      await wait(STEP_DELAY_MS);
      setStep(s.key, 'done');
    }
    await wait(400);
    setPhase('done');
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && phase === 'importing') return;
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[90vh] w-[min(92vw,46rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none"
      >
        <DialogHeader className="flex-shrink-0 gap-1.5 border-b px-6 py-5">
          <div className="flex items-center gap-2">
            <DownloadCloud className="h-4 w-4 text-muted-foreground" />
            <DialogTitle className="text-base font-semibold">
              {phase === 'done' ? 'Projects imported' : 'Import from Platform'}
            </DialogTitle>
            <Badge variant="outline" className="ml-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Preview
            </Badge>
          </div>
          <DialogDescription className="text-sm">
            {phase === 'pick' && 'Bring projects from the Plant-for-the-Planet Platform into TreeMapper, with their owner, sites and field data.'}
            {phase === 'review' && 'Check what will be created in TreeMapper.'}
            {phase === 'importing' && 'Importing. Please keep this window open.'}
            {phase === 'done' && `${plural(chosen.length, 'project')} added to ${workspaceName || 'this workspace'}.`}
          </DialogDescription>
        </DialogHeader>

        {/* ── Pick ───────────────────────────────────────────────── */}
        {phase === 'pick' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-shrink-0 space-y-3 border-b px-6 py-3">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Info className="h-3.5 w-3.5" />
                Sample data. This preview does not call the Platform yet.
              </p>
              <Tabs value={mode} onValueChange={(v) => setMode(v as FindMode)}>
                <TabsList className="h-9">
                  <TabsTrigger value="browse" className="gap-1.5 text-xs">
                    <FolderTree className="h-3.5 w-3.5" />
                    Browse Platform projects
                  </TabsTrigger>
                  <TabsTrigger value="email" className="gap-1.5 text-xs">
                    <Mail className="h-3.5 w-3.5" />
                    Find by owner email
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {mode === 'browse' ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search project, organization or country..."
                      className="h-9 pl-9"
                    />
                  </div>
                  <Tabs value={listFilter} onValueChange={(v) => setListFilter(v as 'new' | 'all')}>
                    <TabsList className="h-9">
                      <TabsTrigger value="new" className="text-xs">
                        Not in TreeMapper ({newCount})
                      </TabsTrigger>
                      <TabsTrigger value="all" className="text-xs">
                        All ({SAMPLE_PLATFORM_PROJECTS.length})
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>
              ) : (
                <form
                  className="space-y-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleFindByEmail();
                  }}
                >
                  <div className="flex gap-2">
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (emailSearch.state !== 'idle') setEmailSearch({ state: 'idle' });
                      }}
                      placeholder="Owner's email on the Platform"
                      className="h-9 flex-1"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      className="h-9 gap-1.5"
                      disabled={!EMAIL_RE.test(email.trim()) || emailSearch.state === 'searching'}
                    >
                      {emailSearch.state === 'searching' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Search className="h-3.5 w-3.5" />
                      )}
                      Find
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Try{' '}
                    <button
                      type="button"
                      className="font-mono text-foreground underline-offset-2 hover:underline"
                      onClick={() => {
                        setEmail(SAMPLE_EMAIL_HINT);
                        setEmailSearch({ state: 'idle' });
                      }}
                    >
                      {SAMPLE_EMAIL_HINT}
                    </button>
                  </p>
                </form>
              )}
            </div>

            <div className="min-h-[16rem] flex-1 overflow-y-auto px-6">
              {mode === 'browse' ? (
                browseList.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted-foreground">No Platform projects match this search.</p>
                ) : (
                  <ul className="divide-y">
                    {browseList.map((p) => (
                      <ProjectPickRow key={p.id} project={p} checked={selected.has(p.id)} onToggle={toggle} />
                    ))}
                  </ul>
                )
              ) : emailSearch.state === 'found' ? (
                <div className="py-3">
                  <div className="flex items-center gap-3 rounded-[8px] border bg-muted/30 px-3 py-2.5">
                    <Building2 className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-foreground">{emailSearch.org.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {emailSearch.org.email} · {countryName(emailSearch.org.country)}
                      </div>
                    </div>
                  </div>
                  <ul className="divide-y">
                    {SAMPLE_PLATFORM_PROJECTS.filter((p) => p.orgId === emailSearch.org.id).map((p) => (
                      <ProjectPickRow
                        key={p.id}
                        project={p}
                        checked={selected.has(p.id)}
                        onToggle={toggle}
                        showOrg={false}
                      />
                    ))}
                  </ul>
                </div>
              ) : emailSearch.state === 'none' ? (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  No Platform account uses {emailSearch.email}.
                </p>
              ) : (
                <p className="py-12 text-center text-sm text-muted-foreground">
                  {emailSearch.state === 'searching'
                    ? 'Looking on the Platform...'
                    : 'Type the email the organization uses on the Platform.'}
                </p>
              )}
            </div>
          </div>
        )}

        {/* ── Review ─────────────────────────────────────────────── */}
        {phase === 'review' && (
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <SectionCard
              icon={<Building2 className="h-4 w-4" />}
              title={`Accounts (${chosenOrgs.length})`}
              hint="Created in TreeMapper, or linked if the email already uses TreeMapper. Each joins this workspace and owns its projects."
              badge={<CreateBadge>Create or link</CreateBadge>}
            >
              <ul className="divide-y">
                {chosenOrgs.map((o) => (
                  <li key={o.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-foreground">{o.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{o.email}</div>
                    </div>
                    <Badge variant="outline" className="flex-shrink-0">Restoration org</Badge>
                  </li>
                ))}
              </ul>
            </SectionCard>

            <SectionCard
              icon={<FolderTree className="h-4 w-4" />}
              title={`Projects (${chosen.length})`}
              hint="Each keeps its Platform id, so a later sync links to it instead of making a copy."
              badge={<CreateBadge />}
            >
              <ul className="divide-y">
                {chosen.map((p) => (
                  <li key={p.id} className="py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="text-sm font-semibold text-foreground">{p.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {[orgById.get(p.orgId)?.name, countryName(p.country), humanize(p.classification)].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Target {p.target.toLocaleString()} trees · {p.treesPlanted.toLocaleString()} planted ·{' '}
                      {plural(p.speciesCount, 'species', 'species')} · {plural(p.interventionCount, 'intervention')} ·{' '}
                      {plural(p.imageCount, 'photo')}
                    </div>
                    <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                      {p.sites.map((s) => {
                        const ha = areaHa(s.geometry);
                        return (
                          <li key={s.id} className="flex items-center gap-2.5">
                            <ShapeThumb geometry={s.geometry} size={36} />
                            <div className="min-w-0">
                              <div className="truncate text-sm text-foreground">{s.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {ha != null ? `${ha.toLocaleString()} ha` : 'Polygon'}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
            </SectionCard>

            <p className="text-xs text-muted-foreground">
              Lands in {workspaceName || 'this workspace'} as Active, since the Platform has already approved it.
              Projects that are already in TreeMapper are never imported twice.
            </p>
          </div>
        )}

        {/* ── Importing / done ───────────────────────────────────── */}
        {(phase === 'importing' || phase === 'done') && (
          <div className="flex-1 overflow-y-auto px-6 py-6">
            {phase === 'done' && (
              <div className="mb-6 flex flex-col items-center text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
                  <Check className="h-6 w-6 text-emerald-600" />
                </div>
                <p className="mt-3 text-base font-semibold text-foreground">Imported into TreeMapper</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  The owners can sign in with their Platform login and find the projects in their list.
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
            {phase === 'done' && (
              <p className="mt-6 border-t pt-4 text-xs text-muted-foreground">
                Preview only: this used sample data, and nothing was imported.
              </p>
            )}
          </div>
        )}

        {/* ── Footer ─────────────────────────────────────────────── */}
        <div className="flex flex-shrink-0 items-center justify-between gap-3 border-t bg-muted/30 px-6 py-4">
          <div className="text-xs text-muted-foreground">
            {phase === 'pick' && (selected.size > 0 ? `${plural(selected.size, 'project')} selected` : 'Select the projects to import.')}
            {phase === 'review' &&
              `Creates ${plural(chosenOrgs.length, 'account')}, ${plural(chosen.length, 'project')} and ${plural(totals.sites, 'site')}.`}
          </div>
          <div className="flex items-center gap-2">
            {phase === 'pick' && (
              <>
                <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button size="sm" disabled={selected.size === 0} onClick={() => setPhase('review')}>
                  Review import
                </Button>
              </>
            )}
            {phase === 'review' && (
              <>
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setPhase('pick')}>
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back
                </Button>
                <Button size="sm" className="gap-1.5" onClick={handleImport}>
                  <DownloadCloud className="h-3.5 w-3.5" />
                  Import {plural(chosen.length, 'project')}
                </Button>
              </>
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

export default PlatformImportModal;
