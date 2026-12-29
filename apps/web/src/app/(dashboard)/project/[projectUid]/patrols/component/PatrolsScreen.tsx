'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Clock, Footprints, Grid3x3, Loader2, Route, Trash2, Users } from 'lucide-react';
import { toast } from 'react-toastify';
import { useToken } from '@/context/useTokenContext';
import { deletePatrol, getPatrolDetail, getProjectPatrols, getProjectSitesMap } from '@shared-core/fetchApi/api.fetch';
import { findCell, parseSiteGrid, type SiteWithGrid } from '@/lib/siteGrid';
import { isProjectAdmin } from '@/lib/projectAccess';
import { cdnUrl } from '@/lib/cdn';
import { Button } from '@/components/ui/button';
import { LoadFailed } from '@/component/LoadFailed';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Lightbox, type Photo } from '../../monitoring-plots/component/PlotPhotos';
import PatrolMap from './PatrolMap';
import {
  formatDateTime,
  formatDistance,
  formatDuration,
  formatTime,
  PatrolDetail,
  PatrolListItem,
  PatrolTotals,
} from './types';

const RANGES = {
  '7': 'Last 7 days',
  '30': 'Last 30 days',
  '90': 'Last 90 days',
  all: 'All time',
} as const;
type RangeKey = keyof typeof RANGES;

const PAGE_SIZE = 25;

// The shared fetch helpers never throw: a failed call comes back as an
// envelope with a non-200 statusCode (see customFetch.ts). Success is always
// statusCode 200 in the body, whatever the HTTP code.
const failed = (res: { statusCode?: number } | null | undefined) => !res || res.statusCode !== 200;

const fromDate = (range: RangeKey) =>
  range === 'all' ? undefined : new Date(Date.now() - Number(range) * 24 * 60 * 60 * 1000).toISOString();

interface Props {
  projectUid: string;
  role: string;
}

const PatrolsScreen = ({ projectUid, role }: Props) => {
  const { accessToken } = useToken();
  const token = accessToken || '';
  const canManage = isProjectAdmin(role);

  const [range, setRange] = useState<RangeKey>('30');
  const [patrols, setPatrols] = useState<PatrolListItem[]>([]);
  const [totals, setTotals] = useState<PatrolTotals | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [listFailed, setListFailed] = useState(false);

  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [detail, setDetail] = useState<PatrolDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailFailed, setDetailFailed] = useState(false);
  const [detailTry, setDetailTry] = useState(0);
  const [selectedPhotoUid, setSelectedPhotoUid] = useState<string | null>(null);
  const [openPhotoUid, setOpenPhotoUid] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [gridSites, setGridSites] = useState<SiteWithGrid[]>([]);

  // Site grids, so a patrol can be read as "walked D4, D5, E5". Optional: a
  // failure just leaves the grid off.
  useEffect(() => {
    if (!token || !projectUid) return;
    let cancelled = false;
    getProjectSitesMap(token, projectUid)
      .then((res: any) => {
        const features = (res?.data?.data || res?.data)?.features || [];
        const out: SiteWithGrid[] = [];
        for (const f of features) {
          const grid = parseSiteGrid(f?.properties?.grid);
          if (grid?.enabled) out.push({ uid: f.properties.uid, name: f.properties.name, grid });
        }
        if (!cancelled) setGridSites(out);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [token, projectUid]);

  // Only the newest list load may fill the list: changing the period quickly
  // used to add rows from the previous one.
  const listRequest = useRef(0);
  const loadList = useCallback(
    async (nextPage: number) => {
      if (!token || !projectUid) return;
      const request = ++listRequest.current;
      setLoading(true);
      setListFailed(false);
      try {
        const res = await getProjectPatrols(token, projectUid, {
          page: nextPage,
          limit: PAGE_SIZE,
          from: fromDate(range),
        });
        if (request !== listRequest.current) return;
        if (failed(res)) throw new Error(res?.message);
        const data = res?.data;
        const rows: PatrolListItem[] = Array.isArray(data?.patrols) ? data.patrols : [];
        setPatrols((prev) => (nextPage === 1 ? rows : [...prev, ...rows]));
        setTotals(data?.totals ?? null);
        setHasMore(rows.length === PAGE_SIZE);
        setPage(nextPage);
        if (nextPage === 1) setSelectedUid((cur) => (cur && rows.some((r) => r.uid === cur) ? cur : rows[0]?.uid ?? null));
      } catch {
        if (request !== listRequest.current) return;
        if (nextPage > 1) {
          toast.error('Could not load more patrols');
          return;
        }
        // What is on screen may belong to another period.
        setPatrols([]);
        setTotals(null);
        setHasMore(false);
        setSelectedUid(null);
        setListFailed(true);
      } finally {
        if (request === listRequest.current) setLoading(false);
      }
    },
    [token, projectUid, range],
  );

  useEffect(() => {
    loadList(1);
  }, [loadList]);

  useEffect(() => {
    setDetailFailed(false);
    if (!selectedUid || !token) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setSelectedPhotoUid(null);
    setOpenPhotoUid(null);
    getPatrolDetail(token, projectUid, selectedUid)
      .then((res) => {
        if (cancelled) return;
        if (failed(res)) {
          setDetail(null);
          setDetailFailed(true);
          return;
        }
        setDetail(res.data ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setDetail(null);
        setDetailFailed(true);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUid, token, projectUid, detailTry]);

  const handleDelete = async () => {
    if (!detail) return;
    setDeleting(true);
    try {
      const res = await deletePatrol(token, projectUid, detail.uid);
      if (failed(res)) throw new Error(res?.message);
      toast.success('Patrol deleted');
      setConfirmDelete(false);
      setSelectedUid(null);
      loadList(1);
    } catch {
      toast.error('Could not delete the patrol');
    } finally {
      setDeleting(false);
    }
  };

  const kpis = useMemo(
    () => [
      { icon: Route, label: 'Patrols', value: totals ? String(totals.count) : '-' },
      { icon: Footprints, label: 'Distance', value: totals ? formatDistance(totals.distanceMeters) : '-' },
      { icon: Clock, label: 'Time on patrol', value: totals ? formatDuration(totals.durationSeconds) : '-' },
      { icon: Users, label: 'People', value: totals ? String(totals.walkers) : '-' },
    ],
    [totals],
  );

  // Grid cells the patrol passed through, in the order it first entered each.
  // Prefers the patrol's own site, so overlapping grids do not mix.
  const cellsWalked = useMemo(() => {
    if (!detail || gridSites.length === 0) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    const pts = detail.trackPoints?.length
      ? detail.trackPoints.map((p) => [p[0], p[1]])
      : detail.track?.coordinates ?? [];
    for (const [lng, lat] of pts) {
      const hit = findCell(gridSites, lng, lat, detail.site?.uid);
      if (hit?.inSite && !seen.has(hit.label)) {
        seen.add(hit.label);
        out.push(hit.label);
      }
    }
    return out;
  }, [detail, gridSites]);

  const cellOfPhoto = (ph: { location: GeoJSON.Point | null }) => {
    if (!ph.location || gridSites.length === 0) return null;
    const [lng, lat] = ph.location.coordinates;
    const hit = findCell(gridSites, lng, lat, detail?.site?.uid);
    return hit?.inSite ? hit.label : null;
  };

  // A click on a photo, in the list or on the map, shows it full screen. It is
  // also marked, so the map is at the right place when the photo is closed.
  const openPhoto = (uid: string) => {
    setSelectedPhotoUid(uid);
    setOpenPhotoUid(uid);
  };
  const closePhoto = useCallback(() => setOpenPhotoUid(null), []);
  const lightboxPhotos: Photo[] = (detail?.photos ?? []).map((ph) => {
    const cell = cellOfPhoto(ph);
    return {
      key: ph.uid,
      url: cdnUrl('patrol', ph.image) ?? '',
      caption: formatDateTime(ph.takenAt),
      meta: cell ? `Grid cell ${cell}` : null,
      note: ph.note,
    };
  });
  const openIndex = lightboxPhotos.findIndex((p) => p.key === openPhotoUid);
  const photoUids = detail?.photos.map((ph) => ph.uid);
  const stepPhoto = (delta: number) => {
    if (!photoUids?.length || openIndex < 0) return;
    openPhoto(photoUids[(openIndex + delta + photoUids.length) % photoUids.length]);
  };

  return (
    <div className="flex h-full w-full flex-col gap-4 overflow-auto p-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-green-50 p-2">
            <Route size={20} className="text-[#007A49]" />
          </div>
          <div>
            <h1 className="text-xl font-bold leading-tight text-gray-900">Patrols</h1>
            <p className="text-xs text-gray-500">
              {canManage ? 'Routes and photos recorded with the TreeMapper app' : 'Your patrols recorded with the TreeMapper app'}
            </p>
          </div>
        </div>
        <Select value={range} onValueChange={(v) => setRange(v as RangeKey)}>
          <SelectTrigger className="w-[160px] rounded-[8px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(RANGES) as RangeKey[]).map((k) => (
              <SelectItem key={k} value={k}>
                {RANGES[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-xl border bg-white px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <k.icon size={14} />
              {k.label}
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-gray-900">{k.value}</div>
          </div>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* List */}
        <div className="flex min-h-0 flex-col gap-2">
          {listFailed && (
            <LoadFailed title="Could not load the patrols" onRetry={() => loadList(1)} className="rounded-xl border bg-white" />
          )}
          {patrols.length === 0 && !loading && !listFailed && (
            <div className="rounded-xl border border-dashed bg-white px-4 py-10 text-center text-sm text-gray-500">
              No patrols in this period. Patrols appear here after they are uploaded from the app.
            </div>
          )}
          {patrols.map((p) => (
            <button
              key={p.uid}
              onClick={() => setSelectedUid(p.uid)}
              className={`rounded-xl border bg-white px-3 py-2.5 text-left transition hover:border-[#007A49]/50 ${
                selectedUid === p.uid ? 'border-[#007A49] ring-1 ring-[#007A49]' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-gray-900">{formatDateTime(p.startedAt)}</span>
                {p.photoCount > 0 && (
                  <span className="flex items-center gap-1 text-xs text-gray-500">
                    <Camera size={12} />
                    {p.photoCount}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-xs text-gray-500">
                {p.createdBy.name} · {formatDistance(p.distanceMeters)} · {formatDuration(p.durationSeconds)}
                {p.site ? ` · ${p.site.name}` : ''}
              </div>
            </button>
          ))}
          {loading && (
            <div className="flex justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
            </div>
          )}
          {hasMore && !loading && (
            <Button variant="outline" className="rounded-[8px]" onClick={() => loadList(page + 1)}>
              Load more
            </Button>
          )}
        </div>

        {/* Detail */}
        <div className="flex min-w-0 flex-col gap-4">
          {detailFailed && (
            <LoadFailed
              title="Could not load this patrol"
              onRetry={() => setDetailTry((n) => n + 1)}
              className="h-[420px] rounded-xl border bg-white"
            />
          )}
          {detailLoading && !detail && (
            <div className="flex h-[420px] items-center justify-center rounded-xl border bg-white">
              <Loader2 className="h-6 w-6 animate-spin text-gray-400" />
            </div>
          )}
          {detail && (
            <div className={`flex flex-col gap-4 transition-opacity ${detailLoading ? 'pointer-events-none opacity-50' : ''}`}>
              <PatrolMap
                track={detail.track}
                photos={detail.photos}
                selectedPhotoUid={selectedPhotoUid}
                onPhotoClick={openPhoto}
                gridSites={gridSites}
              />

              <div className="rounded-xl border bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-gray-900">
                      {detail.createdBy.name}
                      {detail.site ? <span className="font-normal text-gray-500"> · {detail.site.name}</span> : null}
                    </h2>
                    <p className="text-xs text-gray-500">
                      {formatDateTime(detail.startedAt)} to {formatTime(detail.endedAt)}
                    </p>
                  </div>
                  {canManage && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-[8px] text-red-600 hover:text-red-700"
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 size={14} className="mr-1" />
                      Delete
                    </Button>
                  )}
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <Fact label="Time" value={formatDuration(detail.durationSeconds)} />
                  <Fact label="Distance" value={formatDistance(detail.distanceMeters)} />
                  <Fact label="GPS points" value={String(detail.pointCount)} />
                  <Fact label="Photos" value={String(detail.photos.length)} />
                </dl>
                {cellsWalked.length > 0 && (
                  <div className="mt-4">
                    <div className="text-xs font-medium uppercase tracking-wide text-gray-500">Grid cells walked</div>
                    <p className="mt-1 text-sm text-gray-800">{cellsWalked.join(', ')}</p>
                  </div>
                )}
                {detail.notes && (
                  <div className="mt-4">
                    <div className="text-xs font-medium uppercase tracking-wide text-gray-500">Notes</div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-gray-800">{detail.notes}</p>
                  </div>
                )}
              </div>

              {detail.photos.length > 0 && (
                <div className="rounded-xl border bg-white p-4">
                  <div className="mb-3 text-xs font-medium uppercase tracking-wide text-gray-500">Photos</div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                    {detail.photos.map((ph) => {
                      const src = cdnUrl('patrol', ph.image);
                      return (
                        <button
                          key={ph.uid}
                          onClick={() => openPhoto(ph.uid)}
                          className={`overflow-hidden rounded-xl border text-left transition ${
                            selectedPhotoUid === ph.uid ? 'border-[#2F80ED] ring-1 ring-[#2F80ED]' : ''
                          }`}
                        >
                          <div className="aspect-[4/3] bg-gray-100">
                            {src && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={src} alt={ph.note || 'Patrol photo'} className="h-full w-full object-cover" loading="lazy" />
                            )}
                          </div>
                          <div className="px-2.5 py-2">
                            <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                              <span>{formatTime(ph.takenAt)}</span>
                              {cellOfPhoto(ph) && (
                                <span className="flex items-center gap-1" title="Grid cell">
                                  <Grid3x3 size={12} />
                                  {cellOfPhoto(ph)}
                                </span>
                              )}
                            </div>
                            {ph.note && <div className="mt-0.5 line-clamp-2 text-sm text-gray-800">{ph.note}</div>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {openIndex >= 0 && (
        <Lightbox photos={lightboxPhotos} index={openIndex} onClose={closePhoto} onStep={stepPhoto} />
      )}

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this patrol?</DialogTitle>
            <DialogDescription>
              The route and photos are removed from ForestCloud. The copy on the phone that recorded it is not
              changed, and it will not be uploaded again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="rounded-[8px]" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button className="rounded-[8px] bg-red-600 hover:bg-red-700" onClick={handleDelete} disabled={deleting}>
              {deleting && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-xs text-gray-500">{label}</dt>
    <dd className="font-semibold tabular-nums text-gray-900">{value}</dd>
  </div>
);

export default PatrolsScreen;
