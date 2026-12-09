import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { and, asc, eq, isNull, inArray, notInArray, sql } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service';
import {
  project,
  site,
  intervention,
  interventionSpecies,
  scientificSpecies,
  tree,
} from 'src/database/schema';
import { CacheService } from 'src/cache/cache.service';
import { countedInterventionFilter } from '../approval-board/approval.util';
import { fieldInterventionsOnly } from '../database/intervention-filters';

const MULTI_TREE_TYPES = ['multi-tree-registration', 'enrichment-planting'];

export const EXTERNAL_DEFAULT_LIMIT = 500;
export const EXTERNAL_MAX_LIMIT = 1000;
// How long a page of external data is reused, in milliseconds (cache-manager 7
// reads TTLs in milliseconds). The agreed limit for consumers (pp.eco) is data
// at most 15 minutes old: up to 10 here plus up to 5 in Cloudflare or a
// browser (the controller's Cache-Control). Change the two together.
const CACHE_TTL_MS = 10 * 60 * 1000;

export interface ExternalPage {
  items: any[];
  total: number;
  page: number;
  limit: number;
}

/**
 * Whether a project has switched the external API on. Stored at
 * `project.metadata.externalApi.enabled` and off unless set to exactly true.
 * Separate from `apiEnabled`, which gates the API-key surface (/v1/public).
 */
export function isExternalApiEnabled(metadata: unknown): boolean {
  const external = (metadata as any)?.externalApi;
  return !!external && typeof external === 'object' && external.enabled === true;
}

// Only the public part of an intervention's metadata leaves the server.
// `private` holds private form answers and `app` holds device details.
const publicMetadata = (metadata: any) => ({
  public: metadata && typeof metadata.public === 'object' && metadata.public ? metadata.public : {},
});

@Injectable()
export class ExternalService {
  private readonly logger = new Logger(ExternalService.name);

  constructor(
    private readonly drizzleService: DrizzleService,
    private readonly cacheService: CacheService,
  ) {}

  // Page builds in progress, by cache key. Before paging, a large project's
  // payload was tens of MB (one was 24 MB of JSON with ~13k sample trees), and
  // when the cache was cold every concurrent request built its own copy, which
  // was enough to push the 512 MB dyno past its memory limit. A page is capped
  // now, but concurrent callers still share one build rather than each paying
  // for it.
  private readonly inFlight = new Map<string, Promise<ExternalPage>>();

  /**
   * Published field interventions of one project, a page at a time.
   *
   * No login, so three rules hold the line:
   * - The project must have opted in (`metadata.externalApi.enabled`). Any
   *   other project, including a suspended, disabled or missing one, answers
   *   the same 404, so the route cannot be used to find out what exists.
   * - Private interventions, private metadata, device locations and
   *   idempotency keys are never returned.
   * - Results are paged, so one call cannot pull a whole large project.
   */
  async getProjectInterventions(
    projectUid: string,
    page = 1,
    limit = EXTERNAL_DEFAULT_LIMIT,
  ): Promise<ExternalPage> {
    const safePage = Math.max(1, Math.floor(page) || 1);
    const safeLimit = Math.min(EXTERNAL_MAX_LIMIT, Math.max(1, Math.floor(limit) || EXTERNAL_DEFAULT_LIMIT));

    // Read the switch on every call, before the cache: turning the API off
    // must take effect at once, not when the cached page expires.
    const [projectRow] = await this.drizzleService.db
      .select({ id: project.id, metadata: project.metadata })
      .from(project)
      .where(
        and(
          eq(project.uid, projectUid),
          isNull(project.deletedAt),
          notInArray(project.status, ['suspended', 'disabled']),
        ),
      )
      .limit(1);

    if (!projectRow || !isExternalApiEnabled(projectRow.metadata)) {
      throw new NotFoundException('Project not found');
    }

    const cacheKey = `external:interventions:${projectUid}:${safePage}:${safeLimit}`;
    const cached = await this.cacheService.get<ExternalPage>(cacheKey);
    if (cached) return cached;

    const pending = this.inFlight.get(cacheKey);
    if (pending) return pending;

    const build = this.buildPage(projectRow.id, safePage, safeLimit, cacheKey).finally(() => {
      this.inFlight.delete(cacheKey);
    });
    this.inFlight.set(cacheKey, build);
    return build;
  }

  private async buildPage(
    projectId: number,
    safePage: number,
    safeLimit: number,
    cacheKey: string,
  ): Promise<ExternalPage> {
    const visible = and(
      eq(intervention.projectId, projectId),
      isNull(intervention.deletedAt),
      eq(intervention.isPrivate, false),
      // Only publish approved (or never-gated) interventions externally
      countedInterventionFilter(),
      // Monitoring plots are not interventions and must not be published here
      fieldInterventionsOnly(),
    );

    const [{ total }] = await this.drizzleService.db
      .select({ total: sql<number>`count(*)::int` })
      .from(intervention)
      .where(visible);

    // Pick the page by id first. The detail query below joins species and
    // trees, which multiplies rows, so it cannot be limited directly.
    const pageIds = (
      await this.drizzleService.db
        .select({ id: intervention.id })
        .from(intervention)
        .where(visible)
        .orderBy(asc(intervention.id))
        .limit(safeLimit)
        .offset((safePage - 1) * safeLimit)
    ).map((row) => row.id);

    const emptyPage: ExternalPage = { items: [], total, page: safePage, limit: safeLimit };
    if (!pageIds.length) {
      await this.cacheService.set(cacheKey, emptyPage, CACHE_TTL_MS);
      return emptyPage;
    }

    // Query 1: All interventions with their first species/tree row (for single-tree fields)
    const rows = await this.drizzleService.db
      .select({
        intervention_uid: intervention.uid,
        intervention_hid: intervention.hid,
        intervention_metadata: intervention.metadata,
        intervention_type: intervention.type,
        intervention_start_date: intervention.interventionStartDate,
        intervention_end_date: intervention.interventionEndDate,
        intervention_registration_date: intervention.registrationDate,
        intervention_sample_tree_count: intervention.totalSampleTreeCount,
        intervention_original_geometry: intervention.originalGeometry,
        intervention_capture_mode: intervention.captureMode,
        intervention_capture_status: intervention.captureStatus,
        intervention_updated_at: intervention.updatedAt,
        project_uid: project.uid,
        site_uid: site.uid,
        tree_uid: tree.uid,
        tree_hid: tree.hid,
        tree_tag: tree.tag,
        tree_image: tree.image,
        tree_planting_date: tree.plantingDate,
        tree_current_height: tree.height,
        tree_current_width: tree.width,
        intervention_species_uid: interventionSpecies.uid,
        intervention_species_is_unknown: interventionSpecies.isUnknown,
        intervention_species_species_name: interventionSpecies.speciesName,
        intervention_species_created_at: interventionSpecies.createdAt,
        intervention_species_updated_at: interventionSpecies.updatedAt,
        intervention_species_count: interventionSpecies.speciesCount,
        scientific_species_uid: scientificSpecies.uid,
        scientific_species_scientific_name: scientificSpecies.scientificName,
      })
      .from(intervention)
      .innerJoin(project, eq(intervention.projectId, project.id))
      .leftJoin(site, eq(intervention.siteId, site.id))
      .leftJoin(
        interventionSpecies,
        and(
          eq(interventionSpecies.interventionId, intervention.id),
          isNull(interventionSpecies.deletedAt),
        ),
      )
      .leftJoin(
        tree,
        and(
          eq(tree.interventionId, intervention.id),
          eq(tree.treeType, 'single'),
          isNull(tree.deletedAt),
        ),
      )
      .leftJoin(scientificSpecies, eq(interventionSpecies.scientificSpeciesId, scientificSpecies.id))
      .where(inArray(intervention.id, pageIds))
      .orderBy(asc(intervention.id));

    // Deduplicate by intervention_uid — first row has the join data we need
    const seenUids = new Set<string>();
    const uniqueRows = rows.filter(row => {
      if (seenUids.has(row.intervention_uid)) return false;
      seenUids.add(row.intervention_uid);
      return true;
    });


    const interventionUids = uniqueRows.map(r => r.intervention_uid);

    // Query 2: All planted species for all interventions in one round-trip
    const allSpeciesRows = await this.drizzleService.db
      .select({
        intervention_uid: intervention.uid,
        uid: interventionSpecies.uid,
        species_count: interventionSpecies.speciesCount,
        is_unknown: interventionSpecies.isUnknown,
        created_at: interventionSpecies.createdAt,
        updated_at: interventionSpecies.updatedAt,
        scientific_species_uid: scientificSpecies.uid,
        scientific_name: scientificSpecies.scientificName,
      })
      .from(interventionSpecies)
      .innerJoin(intervention, eq(interventionSpecies.interventionId, intervention.id))
      .leftJoin(scientificSpecies, eq(interventionSpecies.scientificSpeciesId, scientificSpecies.id))
      .where(and(inArray(intervention.uid, interventionUids), isNull(interventionSpecies.deletedAt)));

    const speciesByUid = new Map<string, any[]>();
    for (const s of allSpeciesRows) {
      if (!speciesByUid.has(s.intervention_uid)) speciesByUid.set(s.intervention_uid, []);
      speciesByUid.get(s.intervention_uid)!.push({
        scientificName: s.scientific_name,
        created: this.formatDate(s.created_at),
        otherSpecies: s.is_unknown ? 'Unknown' : null,
        scientificSpecies: s.scientific_species_uid,
        treeCount: s.species_count,
        id: s.uid,
        updated: this.formatDate(s.updated_at),
      });
    }

    // Query 3: Sample trees for multi-tree interventions only
    const multiTreeUids = uniqueRows
      .filter(r => MULTI_TREE_TYPES.includes(r.intervention_type))
      .map(r => r.intervention_uid);

    const samplesByUid = new Map<string, any[]>();

    if (multiTreeUids.length > 0) {
      const metadataByUid = new Map(uniqueRows.map(r => [r.intervention_uid, r.intervention_metadata]));

      const allSampleRows = await this.drizzleService.db
        .select({
          tree_uid: tree.uid,
          tree_hid: tree.hid,
          tree_tag: tree.tag,
          tree_current_height: tree.height,
          tree_current_width: tree.width,
          tree_planting_date: tree.plantingDate,
          tree_original_geometry: tree.originalGeometry,
          tree_image: tree.image,
          intervention_uid: intervention.uid,
          intervention_start_date: intervention.interventionStartDate,
          intervention_end_date: intervention.interventionEndDate,
          intervention_registration_date: intervention.registrationDate,
          intervention_capture_mode: intervention.captureMode,
          intervention_capture_status: intervention.captureStatus,
          project_uid: project.uid,
          site_uid: site.uid,
          intervention_species_is_unknown: interventionSpecies.isUnknown,
          scientific_species_uid: scientificSpecies.uid,
          scientific_species_scientific_name: scientificSpecies.scientificName,
        })
        .from(tree)
        .innerJoin(intervention, eq(tree.interventionId, intervention.id))
        .innerJoin(project, eq(intervention.projectId, project.id))
        .leftJoin(site, eq(intervention.siteId, site.id))
        .leftJoin(interventionSpecies, eq(tree.interventionSpeciesId, interventionSpecies.id))
        .leftJoin(scientificSpecies, eq(interventionSpecies.scientificSpeciesId, scientificSpecies.id))
        .where(
          and(
            inArray(intervention.uid, multiTreeUids),
            eq(tree.treeType, 'sample'),
            isNull(tree.deletedAt),
          ),
        );

      for (const row of allSampleRows) {
        if (!samplesByUid.has(row.intervention_uid)) samplesByUid.set(row.intervention_uid, []);
        samplesByUid.get(row.intervention_uid)!.push({
          nextMeasurementDate: null,
          parent: row.intervention_uid,
          hid: row.tree_hid,
          metadata: publicMetadata(metadataByUid.get(row.intervention_uid)),
          scientificName: row.scientific_species_scientific_name,
          sampleInterventions: [],
          description: null,
          otherSpecies: row.intervention_species_is_unknown ? 'Unknown' : null,
          geometryUpdatesCount: 0,
          type: 'sample-tree-registration',
          interventionEndDate: this.formatDate(row.intervention_end_date),
          plantProjectSite: row.site_uid,
          statusReason: null,
          registrationDate: this.formatDate(row.intervention_registration_date),
          sampleTreeCount: null,
          id: row.tree_uid,
          tag: row.tree_tag,
          plantDate: this.formatDate(row.tree_planting_date),
          measurements: {
            width: row.tree_current_width || 0,
            height: row.tree_current_height || 0,
          },
          interventionStartDate: this.formatDate(row.intervention_start_date),
          idempotencyKey: null,
          profile: '',
          coordinates: [{ image: row.tree_image }],
          scientificSpecies: row.scientific_species_uid,
          history: [],
          plantProject: row.project_uid,
          plantedSpecies: [],
          originalGeometry: this.sanitizeGeometry(row.tree_original_geometry, row.tree_hid),
          captureMode: row.intervention_capture_mode,
          geometry: this.sanitizeGeometry(row.tree_original_geometry, row.tree_hid),
          lastMeasurementDate: null,
          captureStatus: row.intervention_capture_status,
          deviceLocation: null,
          status: null,
        });
      }
    }

    const result = uniqueRows.map(row => ({
      nextMeasurementDate: null,
      hid: row.intervention_hid,
      metadata: publicMetadata(row.intervention_metadata),
      scientificName: this.getScientificName(row),
      sampleInterventions: samplesByUid.get(row.intervention_uid) || [],
      description: null,
      otherSpecies: this.getOtherSpecies(row),
      geometryUpdatesCount: 0,
      type: row.intervention_type,
      interventionEndDate: this.formatDate(row.intervention_end_date),
      plantProjectSite: row.site_uid || null,
      statusReason: null,
      registrationDate: this.formatDate(row.intervention_registration_date),
      sampleTreeCount: row.intervention_sample_tree_count,
      id: row.intervention_uid,
      tag: this.getTag(row),
      plantDate: this.getPlantDate(row),
      measurements: this.getMeasurements(row),
      interventionStartDate: this.formatDate(row.intervention_start_date),
      idempotencyKey: null,
      coordinates: this.getCoords(row),
      scientificSpecies: this.getScientificSpeciesUid(row),
      history: [],
      plantProject: row.project_uid,
      plantedSpecies: speciesByUid.get(row.intervention_uid) || [],
      originalGeometry: this.sanitizeGeometry(row.intervention_original_geometry, row.intervention_hid),
      captureMode: row.intervention_capture_mode,
      geometry: this.sanitizeGeometry(row.intervention_original_geometry, row.intervention_hid),
      lastMeasurementDate: null,
      captureStatus: row.intervention_capture_status,
      deviceLocation: null,
      status: null,
    }));

    const pageResult: ExternalPage = { items: result, total, page: safePage, limit: safeLimit };
    await this.cacheService.set(cacheKey, pageResult, CACHE_TTL_MS);
    return pageResult;
  }

  private getScientificName(row: any): string | null {
    return row.intervention_type === 'single-tree-registration'
      ? row.scientific_species_scientific_name || null
      : null;
  }

  private getOtherSpecies(row: any): string | null {
    return row.intervention_type === 'single-tree-registration' && row.intervention_species_is_unknown
      ? 'Unknown'
      : null;
  }

  private getTag(row: any): string | null {
    return row.intervention_type === 'single-tree-registration' ? row.tree_tag || null : null;
  }

  private getPlantDate(row: any): string | null {
    return row.intervention_type === 'single-tree-registration'
      ? this.formatDate(row.intervention_start_date)
      : null;
  }

  private getMeasurements(row: any): { width: number; height: number } | null {
    return row.intervention_type === 'single-tree-registration'
      ? { width: row.tree_current_width || 0, height: row.tree_current_height || 0 }
      : null;
  }

  private getCoords(row: any): [{ image: string }] {
    return row.intervention_type === 'single-tree-registration'
      ? [{ image: row.tree_image }]
      : [{ image: '' }];
  }

  private getScientificSpeciesUid(row: any): string | null {
    return row.intervention_type === 'single-tree-registration'
      ? row.scientific_species_uid || null
      : null;
  }

  /**
   * Normalizes intervention geometry into a raw GeoJSON geometry
   * (Point/Polygon/...) that a map client can render directly, or returns null
   * if it is not structurally usable. Map clients wrap the geometry in a Feature
   * themselves, so a Feature/FeatureCollection coming from storage (e.g.
   * web-uploaded interventions) is unwrapped down to its inner geometry rather
   * than passed through. This is deliberately conservative: it catches the
   * broken shapes that make a renderer throw "Input data is not a valid GeoJSON
   * object" (null, empty object, a JSON string, missing type/coordinates)
   * without rejecting borderline-but-renderable geometry, so one corrupt record
   * can no longer break the whole map. The offending record is logged by hid so
   * the underlying data can be fixed.
   */
  private sanitizeGeometry(geometry: any, hid: string | null): any | null {
    if (!geometry || typeof geometry !== 'object' || Array.isArray(geometry)) {
      if (geometry != null) {
        this.logger.warn(`Dropping invalid geometry for hid=${hid ?? 'unknown'}: not a GeoJSON object`);
      }
      return null;
    }

    const type = geometry.type;
    if (typeof type !== 'string') {
      this.logger.warn(`Dropping invalid geometry for hid=${hid ?? 'unknown'}: missing "type"`);
      return null;
    }

    // Unwrap GeoJSON wrappers down to a raw geometry the client can render.
    if (type === 'Feature') {
      return this.sanitizeGeometry(geometry.geometry, hid);
    }

    if (type === 'FeatureCollection') {
      return this.featureCollectionToGeometry(geometry, hid);
    }

    if (type === 'GeometryCollection') {
      const geometries = Array.isArray(geometry.geometries)
        ? geometry.geometries
            .map((g: any) => this.sanitizeGeometry(g, hid))
            .filter(Boolean)
        : [];
      if (geometries.length === 0) {
        this.logger.warn(`Dropping invalid geometry for hid=${hid ?? 'unknown'}: type="${type}" has no usable geometries`);
        return null;
      }
      return geometries.length === 1
        ? geometries[0]
        : { type: 'GeometryCollection', geometries };
    }

    if (!Array.isArray(geometry.coordinates) || geometry.coordinates.length === 0) {
      this.logger.warn(`Dropping invalid geometry for hid=${hid ?? 'unknown'}: type="${type}" has no usable coordinates`);
      return null;
    }

    return geometry;
  }

  /**
   * Collapses a FeatureCollection down to a single raw geometry. The external
   * API always exposes one geometry per intervention, never a collection. A
   * single usable member is unwrapped to its geometry; multiple members are
   * merged into a GeometryCollection. Returns null if the collection has no
   * usable features.
   */
  private featureCollectionToGeometry(collection: any, hid: string | null): any | null {
    const geometries = (collection.features || [])
      .map((f: any) =>
        f && typeof f === 'object' ? this.sanitizeGeometry(f.geometry, hid) : null,
      )
      .filter(Boolean);

    if (geometries.length === 0) {
      this.logger.warn(`Dropping FeatureCollection for hid=${hid ?? 'unknown'}: no usable features`);
      return null;
    }

    return geometries.length === 1
      ? geometries[0]
      : { type: 'GeometryCollection', geometries };
  }

  private formatDate(date: Date | string | null): string {
    if (!date) return '';
    return new Date(date).toISOString().slice(0, 19).replace('T', ' ');
  }
}
