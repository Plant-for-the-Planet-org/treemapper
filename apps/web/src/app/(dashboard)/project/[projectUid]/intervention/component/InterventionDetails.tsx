'use client'

import React, { useState, useEffect, useMemo } from 'react';
import {
  Trees,
  Leaf,
  ChevronDown,
  Calendar as CalendarIcon,
  TreePine,
  AlertTriangle,
  Database,
  Trash2,
  Settings,
  User,
  Pen,
  CloudAlert,
  CloudCheck,
  MapPin,
  Satellite,
  Loader2,
  Grid3x3,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { deleteIntervention, editIntervention } from '@shared-core/fetchApi/api.fetch';
import { Card, CardHeader, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { assertOk, isApiOk } from '@/lib/apiResult';
import { getDisplayInterventionStatus } from '@/lib/interventionStatus';
import { Dialog, DialogHeader, DialogContent, DialogTitle } from './ui/Dialog';
import { EditableField } from './EditableField';
import { FileUploadDialog, FileUploadMapDialog } from './FileUploadDialog';
import { FlagTooltip } from './FlagTooltip';
import { TreeCard } from './TreeCard';
import { useCanEditProjectData } from '@/hooks/useCanEditProjectData';
import { ExpandableImage, interventionImageSources } from './InterventionImage';
import { SpeciesCard } from './SpeciesCard';
import MapDisplayComponent from './InterventionDisplayMap';
import EditSpeciesModal from './SpeciesEditModal';
import OwenrshipTransfer from './OwnershipTransferModal';
import EditInterventionModal from './EditInterventionModal';
import SatelliteCountModal from './SatelliteCountModal';
import { InterventionMetadata } from './InterventionMetadata';
import { useSatelliteCount } from '@/lib/satellite-count/useSatelliteCount';
import { extractPolygon } from '@/lib/satellite-count/mercator';

// Satellite Count is off in the UI. The feature is complete and still wired up
// below, but it talks to the tree-count analysis service
// (NEXT_PUBLIC_TREE_ANALYSIS_API_URL) which is not deployed, and a reviewed
// count is only saved to the browser's localStorage. Flip this to true to bring
// the button, the status line and the modal back; nothing else needs changing.
const SHOW_SATELLITE_COUNT = false;

interface Site {
  id: string | number;
  name: string;
  status?: string;
}

interface Species {
  uid: string;
  speciesName?: string;
  commonName?: string;
  otherSpeciesName?: string;
  scientificSpeciesId?: number;
  scientificSpeciesUid?: string;
  count: number;
  isUnknown?: boolean;
}

interface TreeRecord {
  recordedAt: string;
  [key: string]: unknown;
}

interface Tree {
  id: string | number;
  hid: string;
  tag?: string;
  image?: string;
  status: string;
  speciesName?: string;
  commonName?: string;
  height?: number;
  width?: number;
  plantingDate?: string;
  location?: any;
  originalGeometry?: any;
  interventionSpeciesUid?: string;
  interventionSpeciesId?: number;
  scientificSpeciesId?: number;
  records?: TreeRecord[];
}

interface FlagReason {
  title: string;
  level: string;
  message: string;
  createdAt: string;
}

interface UserInfo {
  id?: string | number;
  name?: string;
  image?: string;
  // Only sent to project owners and admins.
  email?: string;
}

interface Intervention {
  id: string | number;
  uid: string;
  hid: string;
  type: string;
  captureStatus: string;
  // lifecycle status from the API ('planned' | 'active' | 'completed' | ...)
  status?: string;
  registrationDate: string;
  interventionStartDate?: string;
  interventionEndDate?: string;
  createdAt: string;
  updatedAt: string;
  flag?: boolean;
  flagReason?: FlagReason[];
  hasRecords?: boolean;
  site?: Site;
  treeCount: number;
  sampleTreeCount?: number;
  species?: Species[];
  trees?: Tree[];
  description?: string;
  captureMode?: string;
  isPrivate?: boolean;
  user?: UserInfo;
  userId?: string | number;
  owner?: UserInfo;
  originalGeometry?: {
    type?: string;
    [key: string]: unknown;
  };
  image?: string;
  metadata?: Record<string, unknown>;
}

interface ProjectDetails {
  uid: string;
  userRole?: string;
}

interface InterventionDetailsProps {
  intervention: Intervention;
  onUpdate?: (uid: string, updates: Record<string, unknown>) => Promise<void>;
  onDelete?: (uid: string) => Promise<void>;
  accessToken: string;
  selectedProject: string;
  userDetails?: { id?: string | number };
  selectedProjectDetails: ProjectDetails;
  sites?: Site[];
  onBack?: () => void;
  // Grid cell the intervention sits in, e.g. "D4", when its site has a grid.
  gridCell?: string | null;
}

// Reusable collapsible card section (Species / Sample Trees / Technical).
const CollapsibleSection = ({
  icon: Icon, title, count, open, onToggle, children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  count?: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) => (
  <Card>
    <CardHeader>
      <button onClick={onToggle} className="flex items-center justify-between w-full text-left group">
        <h3 className="font-medium text-foreground flex items-center gap-2">
          <Icon className="h-3.5 w-3.5 text-primary" />
          {title}{typeof count === 'number' ? ` (${count})` : ''}
        </h3>
        <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform group-hover:text-foreground', open && 'rotate-180')} />
      </button>
    </CardHeader>
    {open && <CardContent>{children}</CardContent>}
  </Card>
);

// One label/value row in the Technical details list.
const DetailRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex justify-between gap-2">
    <span className="text-muted-foreground">{label}</span>
    <span className="font-medium text-foreground text-right">{children}</span>
  </div>
);

export const InterventionDetails = ({
  intervention,
  onUpdate,
  onDelete,
  accessToken,
  selectedProject,
  userDetails,
  selectedProjectDetails,
  sites = [],
  onBack,
  gridCell,
}: InterventionDetailsProps) => {
  const [showLocationDialog, setShowLocationDialog] = useState(false);
  const [showImageDialog, setShowImageDialog] = useState(false);
  const [showSpeciesDialog, setShowSpeciesDialog] = useState(false);
  const [showOwnerDialog, setShowOwnerDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showSatelliteCount, setShowSatelliteCount] = useState(false);
  const [expandedSections, setExpandedSections] = useState({
    species: true,
    trees: true,
    metadata: false
  });

  const [editedSpecies, setEditSpecies] = useState<Species | null>(null);
  const [localSpecies, setLocalSpecies] = useState<Species[]>(intervention.species || []);

  useEffect(() => {
    setLocalSpecies(intervention.species || []);
  }, [intervention.species]);

  // Satellite count: needs a polygon; the job is tracked in the background so
  // the user can close the modal while the backend is counting.
  const hasPolygon = useMemo(() => !!extractPolygon(intervention.originalGeometry), [intervention.originalGeometry]);
  const satellite = useSatelliteCount(intervention.uid, () => {
    if (SHOW_SATELLITE_COUNT && !showSatelliteCount) {
      toast.success(`Satellite count for ${intervention.hid} is ready to review`, {
        onClick: () => setShowSatelliteCount(true),
      });
    }
  });
  const satelliteReady = satellite.status?.status === 'succeeded' && !!satellite.pending;
  const satelliteRunning = !!satellite.pending && !satellite.status?.status?.match(/succeeded|failed/);

  // Project owner/admin, or owner/admin of the project's workspace.
  const canManage = useCanEditProjectData();

  const handleSpeciesSaveComplete = (updated: Species, merge?: { removedUid: string }) => {
    setLocalSpecies((prev) =>
      prev
        // Merged into an entry the intervention already had: the edited row is gone.
        .filter((s) => !merge || s.uid !== merge.removedUid)
        .map((s) => (s.uid === updated.uid ? { ...s, ...updated } : s)),
    );
    // A species change also renames its trees (and a merge moves them), so
    // reload the intervention: the tree cards and the counts in the header
    // come from it, not from the species list above.
    void onUpdate?.(intervention.uid, {});
    setEditSpecies(null);
  };

  const toggleSection = (section: keyof typeof expandedSections) => {
    setExpandedSections(prev => ({
      ...prev,
      [section]: !prev[section]
    }));
  };

  // Throws on failure so EditableField keeps the editor open instead of
  // showing a value the server never stored.
  const handleFieldUpdate = async (field: string, value: unknown) => {
    const result = await editIntervention(accessToken, {
      interventionUid: intervention.uid,
      prjid: selectedProject,
      field,
      value
    });
    assertOk(result, 'Could not save the change');
    await onUpdate?.(intervention.uid, { [field]: value });
  };

  // Planned: replace the location or image from a file. There is no API call
  // behind this yet. It used to wait a second, update the local copy and say
  // "updated successfully", so anyone who wired a dialog to it would have shown
  // a save that never happened. Until it calls the server it refuses honestly;
  // the Edit intervention dialog already changes both.
  const handleFileUpload = async (type: string, _data: unknown) => {
    const message = type === 'image'
      ? 'Replacing the image here is not available yet. Use Edit intervention.'
      : 'Replacing the location here is not available yet. Use Edit intervention.';
    toast.error(message);
    throw new Error(message);
  };

  const handleDelete = async () => {
    const result = await deleteIntervention(accessToken, selectedProject, intervention.uid);
    if (!isApiOk(result)) {
      // Keep the dialog open and the row in the list: nothing was deleted.
      toast.error(result?.message || 'Could not delete the intervention');
      return;
    }
    await onDelete?.(intervention.uid);
    setShowDeleteDialog(false);
  };

  const displayDate = (dateString?: string) => {
    if (!dateString) return 'Not set';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  // Start/end shown as one date range (display only; edit via the Edit modal).
  const rangeLabel = intervention.interventionStartDate
    ? intervention.interventionEndDate
      ? `${displayDate(intervention.interventionStartDate)} – ${displayDate(intervention.interventionEndDate)}`
      : displayDate(intervention.interventionStartDate)
    : 'Not set';

  return (
    <div className="space-y-6 @container">
      {onBack && (
        <button
          onClick={onBack}
          className="md:hidden flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronDown className="h-4 w-4 rotate-90" />
          Back to list
        </button>
      )}
      {/* Map Section */}
      <Card className="py-0 gap-0">
        <CardContent className="p-0">
          <div className="h-64 flex items-center justify-center overflow-hidden">
            <MapDisplayComponent geoJSON={intervention.originalGeometry} trees={intervention.trees} />
          </div>
        </CardContent>
      </Card>

      {/* Header Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 @lg:flex-row @lg:items-start @lg:justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <h2 className="text-xl font-semibold text-foreground">
                  {intervention.type.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                </h2>
                {intervention.flag && (
                  <FlagTooltip flagReasons={intervention.flagReason}>
                    <Badge variant="destructive" className="cursor-help">
                      <AlertTriangle className="h-3 w-3 mr-1" />
                      Flagged
                    </Badge>
                  </FlagTooltip>
                )}
              </div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>HID: {intervention.hid}</span>
                <span>•</span>
                <span>Created {displayDate(intervention.createdAt)}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 @lg:gap-3">
              {(() => {
                const displayStatus = getDisplayInterventionStatus(intervention.status);
                if (!displayStatus) return null;
                return (
                  <Badge variant={displayStatus === 'completed' ? 'default' : 'secondary'} className="capitalize">
                    {displayStatus.replace(/-/g, ' ')}
                  </Badge>
                );
              })()}
              <Badge
                variant="outline"
                className={cn(
                  'gap-1',
                  intervention.captureStatus === 'complete'
                    ? 'bg-primary/10 text-primary border-primary/20'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                )}
              >
                {intervention.captureStatus === 'complete' ? (
                  <><CloudCheck className="h-3 w-3" /> Synced</>
                ) : (
                  <><CloudAlert className="h-3 w-3" /> Not synced</>
                )}
              </Badge>
              {SHOW_SATELLITE_COUNT && hasPolygon && (
                <Button variant="outline" size="sm" onClick={() => setShowSatelliteCount(true)}>
                  {satelliteRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Satellite className="h-4 w-4" />}
                  Satellite Count
                </Button>
              )}
              {canManage && (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setShowEditModal(true)}>
                    <Pen className="h-4 w-4" />
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowDeleteDialog(true)}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </Button>
                </>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Key metrics — each shown once */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm border-t border-border pt-4">
            <span className="flex items-center gap-1.5">
              <Trees className="h-4 w-4 text-muted-foreground" />
              <span className="font-semibold text-foreground">{intervention.treeCount.toLocaleString('en-US')}</span>
              <span className="text-muted-foreground">Trees</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Leaf className="h-4 w-4 text-muted-foreground" />
              <span className="font-semibold text-foreground">{intervention.species?.length || 0}</span>
              <span className="text-muted-foreground">Species</span>
            </span>
            {intervention.type !== 'single-tree-registration' && (
              <span className="flex items-center gap-1.5">
                <TreePine className="h-4 w-4 text-muted-foreground" />
                <span className="font-semibold text-foreground">{(intervention.trees?.length || 0).toLocaleString('en-US')}</span>
                <span className="text-muted-foreground">Sample Trees</span>
              </span>
            )}
            {SHOW_SATELLITE_COUNT && (satellite.review || satellite.pending) && (
              <button
                type="button"
                onClick={() => setShowSatelliteCount(true)}
                className="flex items-center gap-1.5 hover:underline underline-offset-4"
                title="Open satellite count"
              >
                <Satellite className="h-4 w-4 text-muted-foreground" />
                {satelliteReady ? (
                  <span className="text-primary font-medium">Satellite count ready to review</span>
                ) : satelliteRunning ? (
                  <span className="text-muted-foreground">Satellite count processing…</span>
                ) : satellite.status?.status === 'failed' ? (
                  <span className="text-destructive">Satellite count failed</span>
                ) : satellite.review ? (
                  <>
                    <span className="font-semibold text-foreground">{satellite.review.metadata.counts.final.toLocaleString('en-US')}</span>
                    <span className="text-muted-foreground">Satellite count (reviewed)</span>
                  </>
                ) : null}
              </button>
            )}
          </div>

            {/* Dates and site */}
            <div className="grid grid-cols-1 @lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Dates</label>
                <div className="flex items-center gap-2 text-sm">
                  <CalendarIcon className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                  <span className={cn(!intervention.interventionStartDate && 'text-muted-foreground')}>{rangeLabel}</span>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Site</label>
                <div className="flex items-center gap-2 text-sm">
                  <MapPin className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                  <span className={cn('truncate', !intervention.site && 'text-muted-foreground')}>
                    {intervention.site?.name || 'Not assigned'}
                  </span>
                  {gridCell && (
                    <span className="flex items-center gap-1 shrink-0 text-muted-foreground" title="Grid cell">
                      <Grid3x3 className="h-3.5 w-3.5" />
                      Cell <span className="font-medium text-foreground">{gridCell}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <EditableField
              label="Description"
              value={intervention.description || ''}
              type="textarea"
              placeholder="Add description..."
              onSave={(value) => handleFieldUpdate('description', value)}
            />

            {intervention.image && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Image</label>
                <ExpandableImage
                  key={intervention.image}
                  sources={interventionImageSources(intervention.image)}
                  alt="Intervention"
                  className="w-full max-w-md h-52 object-cover rounded-xl border"
                />
              </div>
            )}
          </CardContent>
      </Card>

      {/* Species Section */}
      {localSpecies.length > 0 && (
        <CollapsibleSection
          icon={Leaf}
          title="Species Planted"
          count={localSpecies.length}
          open={expandedSections.species}
          onToggle={() => toggleSection('species')}
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {localSpecies.map((sp, index) => (
              <SpeciesCard
                key={sp.uid || index}
                species={sp}
                setEditSpecies={(s) => setEditSpecies(s as Species)}
                canEdit={canManage}
              />
            ))}
          </div>
        </CollapsibleSection>
      )}

      {/* Sample Trees Section */}
      {intervention.trees && intervention.trees.length > 0 && (
        <CollapsibleSection
          icon={Trees}
          title="Sample Trees"
          count={intervention.trees.length}
          open={expandedSections.trees}
          onToggle={() => toggleSection('trees')}
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
            {intervention.trees.map((tree) => (
              <TreeCard
                key={tree.id}
                tree={tree}
                intervention={intervention}
                accessToken={accessToken}
                selectedProject={selectedProject}
                onUpdate={() => onUpdate?.(intervention.uid, {})}
              />
            ))}
          </div>
        </CollapsibleSection>
      )}

      {/* Technical Details */}
      <CollapsibleSection
        icon={Database}
        title="Technical Details"
        open={expandedSections.metadata}
        onToggle={() => toggleSection('metadata')}
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <DetailRow label="Registration date">{displayDate(intervention.registrationDate)}</DetailRow>
          <DetailRow label="Capture mode"><span className="capitalize">{intervention.captureMode?.replace('-', ' ') || 'Unknown'}</span></DetailRow>
          <DetailRow label="Privacy">{intervention.isPrivate ? 'Private' : 'Public'}</DetailRow>
          <DetailRow label="Added by">
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="w-5 h-5 bg-muted rounded-full flex items-center justify-center overflow-hidden flex-shrink-0">
                {intervention.user?.image ? (
                  <img src={intervention.user.image} className="h-full w-full rounded-full" referrerPolicy="no-referrer" />
                ) : (
                  <User className="h-3 w-3 text-muted-foreground" />
                )}
              </span>
              <span className="truncate">{intervention.user?.name || 'Unknown'}</span>
            </span>
          </DetailRow>
          {intervention.user?.email && (
            <DetailRow label="Email">
              <a
                href={`mailto:${intervention.user.email}`}
                className="truncate text-primary hover:underline"
              >
                {intervention.user.email}
              </a>
            </DetailRow>
          )}
          <DetailRow label="Last updated">{displayDate(intervention.updatedAt)}</DetailRow>
        </div>

        <InterventionMetadata metadata={intervention.metadata} />
      </CollapsibleSection>

      {/* Modals */}
      <EditSpeciesModal
        accessToken={accessToken}
        isOpen={editedSpecies !== null}
        onClose={() => setEditSpecies(null)}
        species={editedSpecies as any}
        selectedProject={selectedProject}
        interventionId={intervention.uid}
        onSaveComplete={handleSpeciesSaveComplete as any}
      />

      <FileUploadMapDialog
        open={showLocationDialog}
        onOpenChange={setShowLocationDialog}
        title="Update Location"
        intervention={intervention}
        accept=".geojson,.kml,.json"
        description="Upload a GeoJSON or KML file to update the intervention location."
        onUpload={(file) => handleFileUpload('location', file)}
      />

      <FileUploadDialog
        open={showImageDialog}
        onOpenChange={setShowImageDialog}
        title={intervention.image ? 'Update Image' : 'Add Image'}
        accept="image/*"
        description="Upload a representative image for this intervention."
        onUpload={(file) => handleFileUpload('image', file)}
      />

      <OwenrshipTransfer
        isModalOpen={showOwnerDialog}
        setIsModalOpen={setShowOwnerDialog}
        intervention={intervention}
        owner={intervention.owner}
        handleTransferComplete={() => { }}
        selectedProject={selectedProjectDetails.uid}
        token={accessToken}
      />

      {/* Species Management Dialog */}
      <Dialog open={showSpeciesDialog} onOpenChange={setShowSpeciesDialog}>
        <DialogHeader>
          <DialogTitle>Manage Species</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <div className="text-center py-8">
            <Settings className="h-12 w-12 text-muted-foreground/60 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">Species Management</h3>
            <p className="text-muted-foreground">
              Comprehensive species management interface will be implemented here.
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <DialogHeader>
          <DialogTitle className="text-destructive">Delete Intervention</DialogTitle>
        </DialogHeader>
        <DialogContent>
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 bg-destructive/10 rounded-full flex items-center justify-center mt-0.5">
                <AlertTriangle className="h-4 w-4 text-destructive" />
              </div>
              <div className="flex-1">
                <p className="text-foreground font-medium">
                  Are you sure you want to delete this intervention?
                </p>
                <p className="text-muted-foreground text-sm mt-1">
                  This action cannot be undone. All associated trees, species data, and records will be permanently removed.
                </p>
              </div>
            </div>

            <div className="bg-muted/40 rounded-lg p-4">
              <div className="text-sm space-y-1">
                <div><strong>ID:</strong> {intervention.hid}</div>
                <div><strong>Type:</strong> {intervention.type.replace(/-/g, ' ')}</div>
                <div><strong>Trees:</strong> {intervention.treeCount}</div>
                <div><strong>Species:</strong> {intervention.species?.length || 0}</div>
              </div>
            </div>

            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setShowDeleteDialog(false)} className="flex-1">
                Cancel
              </Button>
              <Button variant="destructive" onClick={handleDelete} className="flex-1">
                <Trash2 className="h-4 w-4" />
                Delete Intervention
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Satellite Count */}
      {SHOW_SATELLITE_COUNT && hasPolygon && (
        <SatelliteCountModal
          open={showSatelliteCount}
          onOpenChange={setShowSatelliteCount}
          intervention={intervention}
          projectUid={selectedProject}
          reviewer={{ id: userDetails?.id }}
          state={satellite}
        />
      )}

      {/* Edit Intervention Modal */}
      <EditInterventionModal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        intervention={intervention}
        accessToken={accessToken}
        selectedProject={selectedProject}
        sites={sites}
        onSaveComplete={(updatedIntervention) => {
          onUpdate?.(intervention.uid, updatedIntervention);
          setShowEditModal(false);
        }}
      />
    </div>
  );
};
