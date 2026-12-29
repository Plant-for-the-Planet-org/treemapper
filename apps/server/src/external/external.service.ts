import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { and, eq, isNull, inArray, notInArray } from 'drizzle-orm';
import { DrizzleService } from '../database/drizzle.service';
import {
  project,
  workspace,
  site,
  intervention,
  interventionSpecies,
  scientificSpecies,
  tree,
} from 'src/database/schema';
import { CacheService } from 'src/cache/cache.service';
import { countedInterventionFilter } from '../approval-board/approval.util';
import { fieldInterventionsOnly } from '../database/intervention-filters';
import { isPlatformWorkspace } from '../projects/platform-project.util';

const MULTI_TREE_TYPES = ['multi-tree-registration', 'enrichment-planting'];

// How long a project's external payload is reused, in milliseconds. The
// agreed limit for consumers (pp.eco) is data at most 15 minutes old: up to
// 10 here plus up to 5 in Cloudflare or a browser (the controller's
// Cache-Control). Change the two together.
const EXTERNAL_INTERVENTIONS_TTL_MS = 10 * 60 * 1000;

// Keys that hold a person's name or contact, compared in lower case and without
// spaces, dashes, digits or accents, so `personName`, `person-name` and
// `name-lider` all match. A role word needs a name word next to it: a tree has a
// "leader" too.
const ROLE = '(lider|leader|person|planter|farmer|owner|volunteer)';
const NAME = '(name|nombre|nome|nom)';
const PERSON_KEY = new RegExp(
  `beneficiar|contact|email|phone|telefon|whatsapp|(first|last|full|sur)name|apellido|sobrenome|${NAME}complet|${NAME}(of|de|del|do|da|du)?(the|la|el)?${ROLE}|${ROLE}(s|full)?${NAME}`,
);

const withoutPeople = (group: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(group).filter(
      ([key]) => !PERSON_KEY.test(key.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '')),
    ),
  );

// Intervention metadata is { public, private, app, ... }. The private part
// holds what field teams typed for their own eyes (form answers, which have
// included names, emails and phone numbers), so it never leaves through this
// open endpoint. Neither does `app.deviceLocation`, the position of the phone
// that made the record, nor anything that names or reaches a person
// (withoutPeople): bulk uploads wrote names next to `public`, and a form answer
// can be marked public by mistake. Everything else is passed through as before,
// because pp.eco reads the payload as-is.
export function externalMetadata(metadata: unknown): Record<string, unknown> {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return {};
  const { private: _private, ...others } = metadata as Record<string, unknown>;
  const rest = withoutPeople(others);
  if (rest.public && typeof rest.public === 'object' && !Array.isArray(rest.public)) {
    rest.public = withoutPeople(rest.public as Record<string, unknown>);
  }
  if (rest.app && typeof rest.app === 'object' && !Array.isArray(rest.app)) {
    const { deviceLocation: _deviceLocation, ...app } = rest.app as Record<string, unknown>;
    rest.app = app;
  }
  return rest;
}

@Injectable()
export class ExternalService {
  private readonly logger = new Logger(ExternalService.name);

  constructor(
    private readonly drizzleService: DrizzleService,
    private readonly cacheService: CacheService,
  ) {}

  // Builds in progress, by project uid. A large project's payload is tens of
  // MB (one was 24 MB of JSON with ~13k sample trees), and when the cache was
  // cold every concurrent request built its own copy, which was enough to push
  // the 512 MB dyno past its memory limit. Callers now share one build.
  private readonly inFlight = new Map<string, Promise<any[]>>();

  /**
   * For the open feed, which anyone may call without a key: only projects that
   * are meant to be seen. The check runs on every request, before the cache is
   * read, because the cache also holds projects that were asked for with a key.
   */
  async getOpenProjectInterventions(projectUid: string): Promise<any[]> {
    await this.assertOpenProject(projectUid);
    return this.getProjectInterventions(projectUid);
  }

  /**
   * The interventions of any project, public or not. The caller must have checked
   * that the reader may see it, as ApiKeyGuard does for the project API.
   */
  async getProjectInterventions(projectUid: string): Promise<any[]> {
    const cacheKey = `external:interventions:${projectUid}`;
    const cached = await this.cacheService.get<any[]>(cacheKey);
    if (cached) return cached;

    const pending = this.inFlight.get(projectUid);
    if (pending) return pending;

    const build = this.buildProjectInterventions(projectUid, cacheKey).finally(() => {
      this.inFlight.delete(projectUid);
    });
    this.inFlight.set(projectUid, build);
    return build;
  }

  private async assertOpenProject(projectUid: string): Promise<void> {
    // Only projects that are meant to be seen: public, not suspended or
    // disabled, and in the platform workspace. Anything else answers exactly like a
    // missing project, so the endpoint cannot be used to tell a private project
    // from one that does not exist.
    const projectRow = await this.drizzleService.db
      .select({ uid: project.uid, slug: workspace.slug, type: workspace.type })
      .from(project)
      .innerJoin(workspace, eq(project.workspaceId, workspace.id))
      .where(
        and(
          eq(project.uid, projectUid),
          isNull(project.deletedAt),
          eq(project.isPublic, true),
          notInArray(project.status, ['suspended', 'disabled']),
        ),
      )
      .limit(1);

    if (!isPlatformWorkspace(projectRow[0])) {
      throw new NotFoundException('Project not found');
    }
  }

  private async buildProjectInterventions(projectUid: string, cacheKey: string): Promise<any[]> {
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
        intervention_idempotency_key: intervention.idempotencyKey,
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
      .where(
        and(
          eq(project.uid, projectUid),
          isNull(intervention.deletedAt),
          // Approved or never gated, and really done: a plan is not a planting,
          // and readers of this payload cannot tell the two apart
          countedInterventionFilter(),
          // Monitoring plots are not interventions and must not be published here
          fieldInterventionsOnly(),
        ),
      );

    // Deduplicate by intervention_uid — first row has the join data we need
    const seenUids = new Set<string>();
    const uniqueRows = rows.filter(row => {
      if (seenUids.has(row.intervention_uid)) return false;
      seenUids.add(row.intervention_uid);
      return true;
    });

    if (!uniqueRows.length) return [];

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
      const metadataByUid = new Map(uniqueRows.map(r => [r.intervention_uid, externalMetadata(r.intervention_metadata)]));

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
          intervention_idempotency_key: intervention.idempotencyKey,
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
          metadata: metadataByUid.get(row.intervention_uid) || {},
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
          idempotencyKey: row.intervention_idempotency_key,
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
      metadata: externalMetadata(row.intervention_metadata),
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
      idempotencyKey: row.intervention_idempotency_key,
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
      // Where the person's phone was, which is nobody else's business. The key
      // stays, because readers of this payload expect the old shape.
      deviceLocation: null,
      status: null,
    }));

    // cache-manager 7 takes TTLs in milliseconds. This was `300`, meant as
    // 5 minutes but actually 300 ms, so every poll of this open endpoint
    // rebuilt the whole payload (up to ~1.6 MB) from the database.
    await this.cacheService.set(cacheKey, result, EXTERNAL_INTERVENTIONS_TTL_MS);
    return result;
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
