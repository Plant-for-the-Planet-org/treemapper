'use client'

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { getProjectIntervention, getProjectRecorders, getUserProjectSites } from '@shared-core/fetchApi/api.fetch';
import { findCell, geometryAnchor, sitesWithGrid } from '@/lib/siteGrid';
import { canWriteToProject, isProjectAdmin } from '@/lib/projectAccess';
import useProjectStore from '@shared-core/store/useProjectStore';
import { useInterventionFilterStore } from '@shared-core/store/useInterventionFilterStore';
import { useToken } from '@/context/useTokenContext';
import { useRouter, useSearchParams, useParams } from 'next/navigation';
import { useUserStore } from '@shared-core/store/useUserStore';
import { toast } from 'react-toastify';
import { Button } from '@/components/ui/button';

import { InterventionsPanel } from './component/InterventionsPanel';
import { InterventionDetails } from './component/InterventionDetails';
import { useDebounce } from './component/hooks';
import BulkUpdateModal from './component/BulkUpdateModal';
import BulkSpeciesEditModal from './component/BulkSpeciesEditModal';
import BulkStartDateEditModal from './component/BulkStartDateEditModal';

// Types
interface Site {
  id: string | number;
  name: string;
  status?: string;
}

interface Intervention {
  id: string | number;
  uid: string;
  hid: string;
  type: string;
  captureStatus: string;
  interventionStatus: string;
  registrationDate: string;
  createdAt: string;
  updatedAt: string;
  flag?: boolean;
  site?: Site;
  treeCount: number;
  [key: string]: unknown;
}

interface Recorder {
  uid: string;
  name: string | null;
  email: string | null;
  interventionCount: number;
}

interface Filters {
  type: string;
  captureMode: string;
  projectSiteId: string;
  registrationDate: string;
  // Uid of the user who recorded the intervention.
  recordedBy: string;
  species: string[];
  flag: string;
  sortOrder: string;
  [key: string]: unknown;
}

const PAGE_SIZE = 20;
// The most rows the server gives in one answer.
const MAX_LIST_LIMIT = 100;

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const DEFAULT_FILTERS: Filters = {
  type: '',
  captureMode: '',
  projectSiteId: '',
  registrationDate: '',
  recordedBy: '',
  species: [],
  flag: '',
  sortOrder: 'desc',
};

const EmptyDetail = ({ hasInterventions, onCreate, onClear, filtered }: { hasInterventions: boolean; onCreate?: () => void; onClear: () => void; filtered: boolean }) => (
  <div className="h-full flex items-center justify-center p-6">
    <div className="text-center max-w-md">
      <h3 className="text-lg font-semibold text-foreground mb-2">
        {!hasInterventions && filtered ? 'No Matching Interventions' : 'Select an Intervention'}
      </h3>
      <p className="text-muted-foreground text-sm leading-relaxed mb-5">
        {!hasInterventions && filtered
          ? 'Try adjusting your search criteria or filters to find interventions.'
          : 'Choose an intervention from the list to view detailed information, species data, tree records, and location mapping.'}
      </p>
      <div className="flex items-center justify-center gap-3">
        {!hasInterventions && filtered && (
          <Button variant="outline" onClick={onClear}>Clear All Filters</Button>
        )}
        {onCreate && (
          <Button onClick={onCreate}>
            <Plus size={14} />
            New Intervention
          </Button>
        )}
      </div>
    </div>
  </div>
);

const TreeMapperUI = () => {
  const [interventions, setInterventions] = useState<Intervention[]>([]);
  const [selectedIntervention, setSelectedIntervention] = useState<Intervention | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');
  const router = useRouter();
  const searchParams = useSearchParams();
  const { projectUid } = useParams<{ projectUid: string }>();
  const deeplinkUid = searchParams.get('id');
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [isBulkMode, setIsBulkMode] = useState(false);
  const [selectedUids, setSelectedUids] = useState<Set<string>>(new Set());
  const [showBulkUpdateModal, setShowBulkUpdateModal] = useState(false);
  const [showBulkSpeciesModal, setShowBulkSpeciesModal] = useState(false);
  const [showBulkStartDateModal, setShowBulkStartDateModal] = useState(false);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 0 });
  const [hasMore, setHasMore] = useState(true);
  const [sites, setSites] = useState<Site[]>([]);
  const [recorders, setRecorders] = useState<Recorder[]>([]);

  const { accessToken } = useToken();
  const selectedProject = useProjectStore(state => state.selectedProject);
  // Owners and admins only: the recorders route and user emails are admin-only
  // on the server, the same as the Team page.
  const isAdmin = isProjectAdmin(selectedProject?.userRole);
  const userDetails = useUserStore(state => state);
  const { startDate, endDate, resetDateRange } = useInterventionFilterStore();

  const observerRef = useRef<HTMLDivElement>(null);

  const interventionTypes = useMemo(() => [...new Set(interventions.map(i => i.type))], [interventions]);

  const lockedType = useMemo<string | null>(() => {
    if (!isBulkMode || selectedUids.size === 0) return null;
    const first = interventions.find(i => selectedUids.has(i.uid));
    return first?.type ?? null;
  }, [interventions, selectedUids, isBulkMode]);

  // Deduped by uid: overlapping offset pages can leave duplicate rows in the
  // list, which would inflate the bulk modal count and payload past the
  // number of actually selected interventions.
  const bulkSelectedInterventions = useMemo(() => {
    const seen = new Set<string>();
    return interventions.filter(i => {
      if (!selectedUids.has(i.uid) || seen.has(i.uid)) return false;
      seen.add(i.uid);
      return true;
    });
  }, [interventions, selectedUids]);

  const debouncedSearchTerm = useDebounce(searchTerm, 500);

  // A deep link (?id=, e.g. "Open intervention" on the overview map) stays
  // pending until a list load has resolved it. Two loads start on mount (the
  // initial one and the filter effect, twice more under StrictMode), so it
  // cannot ride on one call's argument: whichever load lands last would then
  // drop it and select the first row instead.
  const pendingDeeplinkRef = useRef<string | null>(deeplinkUid);
  // Only the newest list load may replace the list and the selection.
  const listRequestRef = useRef(0);

  // How many pages are on screen. A ref, because a save can finish after the
  // person has scrolled further.
  const loadedPagesRef = useRef(1);

  const listQuery = (page: number, limit: number) => {
    const queryParams: Record<string, unknown> = {
      page,
      limit,
      searchHid: debouncedSearchTerm || undefined,
      type: filters.type || undefined,
      captureMode: filters.captureMode || undefined,
      projectSiteId: filters.projectSiteId ? parseInt(filters.projectSiteId) : undefined,
      interventionStartDate: startDate || undefined,
      interventionStartDateTo: endDate || undefined,
      registrationDate: filters.registrationDate || undefined,
      recordedBy: filters.recordedBy || undefined,
      species: filters.species && filters.species.length > 0 ? filters.species : undefined,
      flag: filters.flag !== '' ? filters.flag === 'true' : undefined,
      sortOrder: filters.sortOrder || 'desc',
    };

    Object.keys(queryParams).forEach(key => {
      if (queryParams[key] === '' || queryParams[key] === null || queryParams[key] === undefined) {
        delete queryParams[key];
      }
    });
    return queryParams;
  };

  // Reads everything on screen again after a change. Reading only the last page
  // would replace the whole list with it, and scrolling never goes back up.
  const reloadLoadedInterventions = async () => {
    if (!selectedProject?.uid) return;
    const requestId = ++listRequestRef.current;
    const isStale = () => requestId !== listRequestRef.current;
    const wanted = loadedPagesRef.current * PAGE_SIZE;
    const limit = Math.min(wanted, MAX_LIST_LIMIT);

    setLoading(true);
    setError(null);

    try {
      const rows = new Map<string, Intervention>();
      let total = 0;
      for (let page = 1; (page - 1) * limit < wanted; page++) {
        const response = await getProjectIntervention(accessToken || '', selectedProject.uid, listQuery(page, limit));
        if (isStale()) return;
        if (response?.statusCode !== 200) {
          throw new Error(response?.message || 'Failed to fetch interventions');
        }
        (response.data.intervention || []).forEach((i: Intervention) => rows.set(i.uid, i));
        total = Number(response.data.pagination.total);
        if (page * limit >= total) break;
      }

      const fresh = [...rows.values()].slice(0, wanted);
      const totalPages = Math.ceil(total / PAGE_SIZE);
      const page = Math.max(1, Math.min(loadedPagesRef.current, totalPages));
      loadedPagesRef.current = page;
      setInterventions(fresh);
      setSelectedIntervention(prev => {
        if (!prev || fresh.length === 0) return null;
        return fresh.find(i => i.uid === prev.uid) ?? prev;
      });
      setPagination({ page, limit: PAGE_SIZE, total, totalPages });
      setHasMore(page < totalPages);
    } catch (err) {
      if (isStale()) return;
      // The change itself is saved, so keep the list instead of an error page.
      console.error('Error refreshing interventions:', err);
      toast.error('Could not refresh the list. Reload the page to see the latest data.');
    } finally {
      if (!isStale()) setLoading(false);
    }
  };

  const fetchInterventionData = async (page = 1, append = false, explicitTargetUid?: string) => {
    if (!selectedProject?.uid) return;
    const requestId = append ? listRequestRef.current : ++listRequestRef.current;
    const isStale = () => requestId !== listRequestRef.current;
    const targetUid = append ? undefined : explicitTargetUid ?? pendingDeeplinkRef.current ?? undefined;

    setLoading(true);
    setError(null);

    try {
      const response = await getProjectIntervention(accessToken || '', selectedProject.uid, listQuery(page, PAGE_SIZE));
      if (isStale()) return;

      if (response && response.statusCode === 200) {
        const newInterventions = response.data.intervention || [];

        if (append) {
          // Dedupe by uid: offset pages can overlap when rows shift between
          // requests, which rendered the same intervention twice in the list.
          setInterventions(prev => {
            const seen = new Set(prev.map((i: Intervention) => i.uid));
            return [...prev, ...newInterventions.filter((i: Intervention) => !seen.has(i.uid))];
          });
        } else {
          setInterventions(newInterventions);

          let target: Intervention | null = null;
          if (targetUid) {
            target = newInterventions.find((i: Intervention) => i.uid === targetUid) ?? null;
            if (!target) {
              // Not on the first page (or filtered out): fetch it on its own.
              const deepResponse = await getProjectIntervention(accessToken || '', selectedProject.uid, { uid: targetUid, limit: 1 });
              if (isStale()) return;
              if (deepResponse?.statusCode === 200 && deepResponse.data.intervention?.length > 0) {
                target = deepResponse.data.intervention[0];
              }
            }
            if (targetUid === pendingDeeplinkRef.current) pendingDeeplinkRef.current = null;
          }

          if (target) {
            setSelectedIntervention(target);
            setMobileView('detail');
          } else {
            // Functional update: this closure's selectedIntervention can be a
            // render old, and reading it picked the first row over a newer pick.
            setSelectedIntervention(prev => {
              if (prev) {
                const updated = newInterventions.find(
                  (i: Intervention) => i.uid === prev.uid || i.id === prev.id
                );
                if (updated) return updated;
                return newInterventions.length === 0 ? null : prev;
              }
              return newInterventions[0] ?? null;
            });
          }
        }

        const newPagination = response.data.pagination;
        loadedPagesRef.current = page;
        setPagination(newPagination);
        setHasMore(newPagination.page < newPagination.totalPages);
      } else {
        throw new Error(response?.message || 'Failed to fetch interventions');
      }
    } catch (err) {
      if (isStale()) return;
      console.error('Error fetching interventions:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch interventions');
      if (!append) {
        setInterventions([]);
        setSelectedIntervention(null);
      }
    } finally {
      if (!isStale()) setLoading(false);
    }
  };

  const fetchSites = async () => {
    if (!selectedProject?.uid || !accessToken) return;
    try {
      const response = await getUserProjectSites(accessToken, selectedProject.uid);
      if (response && response.statusCode === 200) {
        setSites(response.data || []);
      }
    } catch (err) {
      console.error('Error fetching sites:', err);
    }
  };

  const fetchRecorders = async () => {
    if (!selectedProject?.uid || !accessToken || !isAdmin) {
      setRecorders([]);
      return;
    }
    try {
      const response = await getProjectRecorders(accessToken, selectedProject.uid);
      if (response && response.statusCode === 200) {
        setRecorders(response.data || []);
      }
    } catch (err) {
      console.error('Error fetching recorders:', err);
    }
  };

  // Initial load
  useEffect(() => {
    if (selectedProject) {
      fetchInterventionData(1, false, deeplinkUid || undefined);
      fetchSites();
      fetchRecorders();
    }
  }, [selectedProject]);

  // Refetch when filters / search / date range change
  useEffect(() => {
    if (selectedProject) {
      setPagination(prev => ({ ...prev, page: 1 }));
      fetchInterventionData(1, false);
    }
  }, [filters, debouncedSearchTerm, startDate, endDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearAllFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSearchTerm('');
    resetDateRange();
  };

  const loadMore = () => {
    if (hasMore && !loading) {
      fetchInterventionData(pagination.page + 1, true);
    }
  };

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMore(); },
      { threshold: 1.0 }
    );
    if (observerRef.current) observer.observe(observerRef.current);
    return () => { if (observerRef.current) observer.unobserve(observerRef.current); };
  }, [hasMore, loading]);

  const handleInterventionUpdate = async (uid: string, updates: Record<string, unknown>) => {
    try {
      if (selectedIntervention && selectedIntervention.uid === uid) {
        setSelectedIntervention(prev => prev ? ({ ...prev, ...updates }) : null);
      }
      setInterventions(prev => prev.map(i => i.uid === uid ? { ...i, ...updates } : i));
      await reloadLoadedInterventions();
      if (!updates.originalGeometry) toast.success('Intervention updated successfully');
    } catch (err) {
      console.error('Error updating intervention:', err);
      if (!updates.originalGeometry) toast.error('Failed to update intervention');
    }
  };

  const handleSelectIntervention = (intervention: Intervention) => {
    setSelectedIntervention(intervention);
    setMobileView('detail');
    router.replace(`?id=${intervention.uid}`, { scroll: false });
  };

  // Arrow up/down move through the list when not in bulk-select mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isBulkMode || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (interventions.length === 0) return;
      e.preventDefault();
      const idx = interventions.findIndex(i => i.uid === selectedIntervention?.uid);
      const next = e.key === 'ArrowDown'
        ? (idx < 0 ? 0 : Math.min(idx + 1, interventions.length - 1))
        : (idx < 0 ? 0 : Math.max(idx - 1, 0));
      const target = interventions[next];
      if (target && target.uid !== selectedIntervention?.uid) handleSelectIntervention(target);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [interventions, selectedIntervention, isBulkMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Anchor for shift+click range selection.
  const lastSelectedUidRef = useRef<string | null>(null);

  const handleToggleSelect = (uid: string, shiftKey = false) => {
    const anchor = lastSelectedUidRef.current;
    if (shiftKey && anchor && anchor !== uid) {
      const order = interventions.map(i => i.uid);
      const a = order.indexOf(anchor);
      const b = order.indexOf(uid);
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        // Keep the range to a single type (anchor's), since bulk edits require it.
        const rangeType = lockedType ?? interventions[a]?.type;
        setSelectedUids(prev => {
          const next = new Set(prev);
          for (let k = lo; k <= hi; k++) {
            const it = interventions[k];
            if (!rangeType || it.type === rangeType) next.add(it.uid);
          }
          return next;
        });
        lastSelectedUidRef.current = uid;
        return;
      }
    }
    setSelectedUids(prev => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid); else next.add(uid);
      return next;
    });
    lastSelectedUidRef.current = uid;
  };

  const handleEnterBulkMode = () => { setIsBulkMode(true); setSelectedUids(new Set()); lastSelectedUidRef.current = null; };
  const handleExitBulkMode = () => { setIsBulkMode(false); setSelectedUids(new Set()); lastSelectedUidRef.current = null; };
  const handleClearSelection = () => { setSelectedUids(new Set()); lastSelectedUidRef.current = null; };
  // Select all visible interventions of the locked type (or the first item's
  // type when nothing is selected yet), since bulk edits require one type.
  const handleSelectAll = () => {
    const type = lockedType ?? interventions[0]?.type;
    if (!type) return;
    setSelectedUids(new Set(interventions.filter(i => i.type === type).map(i => i.uid)));
  };
  const handleBulkUpdateComplete = () => { handleExitBulkMode(); void reloadLoadedInterventions(); };

  const handleInterventionDelete = async (uid: string) => {
    setSelectedIntervention(null);
    setInterventions(prev => prev.filter(i => i.uid !== uid));
    setMobileView('list');
    router.replace('?', { scroll: false });
    // Leave nothing selected: opening the first row here looked as if the
    // delete had failed, and put another record under the same delete button.
    void reloadLoadedInterventions();
  };

  // Grid cells. Sites here come from the full sites list, which carries
  // metadata, so the grid rides along with no extra request.
  const gridSites = useMemo(() => sitesWithGrid(sites as any[]), [sites]);
  const cellOf = useCallback((i: any): string | null => {
    if (!i || gridSites.length === 0) return null;
    const anchor = geometryAnchor(i.location) ?? geometryAnchor(i.originalGeometry);
    if (!anchor) return null;
    const hit = findCell(gridSites, anchor[0], anchor[1], i.site?.uid);
    return hit?.inSite ? hit.label : null;
  }, [gridSites]);

  const goNewIntervention = () => router.push(`/project/${projectUid}/new-intervention`);

  const activeFilterCount =
    [filters.type, filters.captureMode, filters.projectSiteId, filters.registrationDate, filters.recordedBy, filters.flag]
      .filter(v => v !== '' && v != null).length
    + (filters.species.length > 0 ? 1 : 0)
    + (searchTerm ? 1 : 0)
    + (startDate ? 1 : 0);

  return (
    <div className="w-full flex-1 min-h-0 flex overflow-hidden bg-muted/30">
      {/* List panel */}
      <div className={`w-full md:w-[320px] lg:w-[360px] flex-shrink-0 h-full ${mobileView === 'detail' ? 'hidden md:flex' : 'flex'} flex-col`}>
        <InterventionsPanel
          interventions={interventions}
          selectedIntervention={selectedIntervention}
          onSelect={handleSelectIntervention}
          loading={loading}
          error={error}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          filters={filters}
          setFilters={setFilters}
          interventionTypes={interventionTypes}
          sites={sites}
          recorders={recorders}
          pagination={pagination}
          activeFilterCount={activeFilterCount}
          clearAllFilters={clearAllFilters}
          hasMore={hasMore}
          observerRef={observerRef as React.RefObject<HTMLDivElement>}
          fetchInterventionData={() => fetchInterventionData()}
          onCreate={canWriteToProject(selectedProject?.userRole) ? goNewIntervention : undefined}
          isBulkMode={isBulkMode}
          selectedUids={selectedUids}
          onToggleSelect={handleToggleSelect}
          onEnterBulkMode={handleEnterBulkMode}
          onExitBulkMode={handleExitBulkMode}
          onSelectAll={handleSelectAll}
          onClearSelection={handleClearSelection}
          onOpenBulkUpdate={() => setShowBulkUpdateModal(true)}
          onOpenBulkSpeciesEdit={() => setShowBulkSpeciesModal(true)}
          onOpenBulkStartDateEdit={() => setShowBulkStartDateModal(true)}
          lockedType={lockedType}
          cellOf={gridSites.length > 0 ? cellOf : undefined}
        />
      </div>

      {/* Detail pane */}
      <div className={`flex-1 h-full overflow-y-auto p-4 ${mobileView === 'list' ? 'hidden md:block' : 'block'}`}>
        {selectedIntervention ? (
          <InterventionDetails
            intervention={selectedIntervention}
            onUpdate={handleInterventionUpdate}
            onDelete={handleInterventionDelete}
            accessToken={accessToken || ''}
            selectedProject={selectedProject?.uid || ''}
            userDetails={{ id: userDetails?.user?.uid }}
            selectedProjectDetails={selectedProject || { uid: '' }}
            sites={sites}
            gridCell={cellOf(selectedIntervention)}
            onBack={() => setMobileView('list')}
          />
        ) : (
          <EmptyDetail
            hasInterventions={interventions.length > 0}
            filtered={activeFilterCount > 0}
            onCreate={canWriteToProject(selectedProject?.userRole) ? goNewIntervention : undefined}
            onClear={clearAllFilters}
          />
        )}
      </div>

      <BulkUpdateModal
        isOpen={showBulkUpdateModal}
        onClose={() => setShowBulkUpdateModal(false)}
        selectedInterventions={bulkSelectedInterventions}
        accessToken={accessToken || ''}
        currentProjectUid={selectedProject?.uid || ''}
        onComplete={handleBulkUpdateComplete}
      />

      <BulkSpeciesEditModal
        isOpen={showBulkSpeciesModal}
        onClose={() => setShowBulkSpeciesModal(false)}
        selectedInterventions={bulkSelectedInterventions}
        accessToken={accessToken || ''}
        currentProjectUid={selectedProject?.uid || ''}
        onComplete={handleBulkUpdateComplete}
      />

      <BulkStartDateEditModal
        isOpen={showBulkStartDateModal}
        onClose={() => setShowBulkStartDateModal(false)}
        selectedInterventions={bulkSelectedInterventions}
        accessToken={accessToken || ''}
        currentProjectUid={selectedProject?.uid || ''}
        onComplete={handleBulkUpdateComplete}
      />
    </div>
  );
};

const InterventionPage = () => (
  <React.Suspense>
    <TreeMapperUI />
  </React.Suspense>
);

export default InterventionPage;
