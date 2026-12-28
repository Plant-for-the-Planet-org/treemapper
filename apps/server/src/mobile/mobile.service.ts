import { SiteGridConfig, parseSiteGrid } from '../sites/site-grid';
import { Injectable, Logger, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
// import { sites, projects, users, projectMembers, scientificSpecies, interventions, trees, images, projectSpecies } from '../database/schema'; // Adjust import path as needed
import { generateUid } from 'src/util/uidGenerator';
import { DrizzleService } from '../database/drizzle.service';
import { ProjectGuardResponse } from 'src/projects/projects.service';
import { generateParentHID } from 'src/util/hidGenerator';
import { CaptureStatus } from 'src/interventions/interventions.service';
import { project, projectMember, workspace, site, scientificSpecies, intervention, tree, interventionSpecies, user, auditLog, workspaceMember, projectSpecies, notifications, migrationRequest, treeRecord, image, feedback } from 'src/database/schema';
import { CreateFeedbackDto } from './dto/feedback.dto';
import { RecordPlannedInterventionDto } from './dto/record-planned-intervention.dto';
import { clientTreeUid } from './client-tree-uid';
import { effectiveExtraPermissions } from '../projects/extra-permissions.util';
import { isTemporaryDbError, toSyncException } from '../common/utils/db-error';
import { cappedAtNow, latestVisit, lockTreeHistory, newestValues, visitDate } from '../common/utils/tree-visits';
import { to2DGeoJSON } from '../common/utils/geojson-2d';
import { readTreeLocationAccuracy } from './location-accuracy';
import { interventionRequiresApproval, siteRequiresApproval } from '../approval-board/approval.util';
import { assertSiteAccess } from '../common/site-access';
import { booleanValid } from '@turf/boolean-valid';
import { getType } from '@turf/invariant';
import { ExtendedUser, User } from 'src/users/entities/user.entity';
import { MigrationService } from 'src/migrate/migrate.service';
import { WorkspaceService } from 'src/workspace/workspace.service';
import { boolean } from 'drizzle-orm/gel-core';
import { async, skip } from 'rxjs';
import { UserCacheService } from 'src/cache/user-cache.service'
import { AuthzService } from 'src/auth/authz.service';
import { EmailService } from 'src/email/email.service';

export interface UserDevice {
  id: number;
  uid: string;
  userId: number | null;
  fcmToken: string | null;
  deviceId: string;
  deviceOs: string | null;
  deviceName: string | null;
  deviceModel: string | null;
  osVersion: string | null;
  appVersion: string | null;
  locale: string | null;
  timezone: string | null;
  notificationPermission: boolean;
  isActive: boolean;
  lastActiveAt: Date;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}
export interface RemeasurementDto {
  tree: string; // Tree UID
  type: 'measurement' | 'status';

  // For measurement type
  height?: number;
  width?: number;

  // For status type
  status?: 'dead' | 'alive' | 'unknown' | 'removed' | 'sick';
  statusReason?: string;

  // Common fields
  eventDate?: string | Date;
  metadata?: any;
  imageFilename?: string; // Filename of uploaded image for tree record
  clientId?: string; // The phone's own id of this visit (not sent up to app 3.0.9)
}

// An earlier try saved this visit, but its answer never reached the phone.
const VISIT_ALREADY_SAVED = { success: true, message: 'This visit is already saved' };

const visitMetadata = ({ metadata, clientId }: RemeasurementDto) =>
  clientId ? { ...metadata, clientId } : metadata || null;

export interface InterventionResponseItem {
  nextMeasurementDate: null;
  hid: string;
  metadata: any;
  scientificName: string | null;
  sampleInterventions: SampleIntervention[];
  description: null;
  otherSpecies: string | null;
  geometryUpdatesCount: 0;
  type: string;
  interventionEndDate: string;
  plantProjectSite: string | null;
  statusReason: null;
  registrationDate: string;
  sampleTreeCount: number | null;
  id: string;
  tag: string | null;
  plantDate: string | null;
  measurements: { width: number; height: number } | null;
  interventionStartDate: string;
  idempotencyKey: string;
  coordinates: any[];
  scientificSpecies: string | null;
  isPlanning: boolean;
  history: any[];
  plantProject: string;
  plantedSpecies: PlantedSpecies[];
  originalGeometry: any;
  captureMode: string;
  geometry: any;
  lastMeasurementDate: null;
  captureStatus: string;
  deviceLocation: any;
  status: null;
  updatedAt?: string;
  editedAt?: string;
}

export interface SampleIntervention {
  nextMeasurementDate: null;
  parent: string;
  hid: string;
  metadata: any;
  scientificName: string | null;
  sampleInterventions: any[];
  description: null;
  otherSpecies: string | null;
  geometryUpdatesCount: 0;
  type: string;
  interventionEndDate: string;
  plantProjectSite: string | null;
  statusReason: null;
  registrationDate: string;
  sampleTreeCount: null;
  id: string;
  tag: string | null;
  plantDate: string | null;
  measurements: { width: number; height: number } | null;
  interventionStartDate: string;
  idempotencyKey: string;
  profile: string;
  coordinates: any[];
  scientificSpecies: string | null;
  history: any[];
  plantProject: string;
  plantedSpecies: any[];
  originalGeometry: any;
  captureMode: string;
  geometry: any;
  lastMeasurementDate: string | null;
  captureStatus: string;
  deviceLocation: any;
  status: null;
}

export interface PlantedSpecies {
  scientificName: string | null;
  created: string;
  otherSpecies: string | null;
  scientificSpecies: string | null;
  treeCount: number;
  id: string;
  updated: string;
}

export interface GetInterventionsResponse {
  items: InterventionResponseItem[];
}

interface FavoriteProjectSpeciesResponse {
  id: number;
  uid: string;
  projectId: number;
  scientificSpeciesId: number | null;
  scientificSpecies: {
    id: number;
    uid: string;
    scientificName: string;
    commonName: string | null;
    family: string | null;
    genus: string | null;
    species: string | null;
    habitat: string[];
    nativeRegions: string[];
    climateZones: string[];
    matureHeight: number | null;
    matureWidth: number | null;
    growthRate: string | null;
    lightRequirement: string | null;
    waterRequirement: string | null;
    droughtTolerance: boolean;
    frostTolerance: boolean;
    conservationStatus: string | null;
    isNative: boolean;
    isInvasive: boolean;
    isEndangered: boolean;
    pollinatorFriendly: boolean;
    erosionControl: boolean;
    description: string | null;
    image: string | null;
    dataQuality: string;
  } | null;
  isUnknown: boolean;
  speciesName: string | null;
  commonName: string | null;
  image: string | null;
  notes: string | null;
  favourite: boolean;
  isDisabled: boolean;
  addedById: number;
  addedBy: {
    id: number;
    uid: string;
    displayName: string;
    firstName: string | null;
    lastName: string | null;
    image: string | null;
  };
  metadata: any;
  createdAt: Date;
  updatedAt: Date;
}

interface CreateSiteRequest {
  name: string;
  projectId: number;
  geometry: {
    type: 'Polygon';
    coordinates: number[][][]; // GeoJSON Polygon coordinates
  };
  siteType?: string; // Maps to 'status' field in schema
  userId: number; // The user creating the site
  description?: string;
  area?: number; // Optional, can be calculated from geometry
}

interface CreateSiteResponse {
  site: {
    id: any
  }
}


interface CreateProjectRequest {
  name: string;
  workspaceType: string;
  userId: number;
  projectType?: string;
  target?: number;
}

interface CreateProjectResponse {
  project: {
    id: number;
    uid: string;
    name: string;
    slug: string;
    workspaceId: number;
    createdById: number;
    // ... other project fields
  };
  projectMember: {
    id: number;
    uid: string;
    projectRole: string;
    // ... other member fields
  };
  workspaceMember?: {
    id: number;
    uid: string;
    role: string;
    // ... other workspace member fields
  };
}


export interface ProjectWithSitesResponse {
  id: string;
  slug: string;
  name: string;
  purpose: string | null;
  intensity: number | null;
  image: string,
  frequency: string | null;
  allowDonations: string;
  currency: string;
  countPlanted: string;
  countTarget: string;
  country: string;
  treeCost: string;
  geometry: any;
  sites: SiteResponse[];
}

export interface SiteResponse {
  id: string;
  name: string;
  description: string | null;
  status: string | null;
  geometry: string;
}

interface GeoJSONFeature {
  type: 'Feature';
  geometry: GeoJSONPointGeometry;
  properties?: Record<string, any>;
}
interface ExtractedCoordinates {
  latitude: number;
  longitude: number;
  altitude: number | null;
}

interface GeoJSONPointGeometry {
  type: 'Point';
  coordinates: [number, number] | [number, number, number]; // [lng, lat] or [lng, lat, alt]
}



@Injectable()
export class MobileService {
  private readonly logger = new Logger(MobileService.name);

  constructor(
    private drizzleService: DrizzleService,
    private migrateService: MigrationService,
    private emailService: EmailService,
    private userCacheService: UserCacheService,
    private authzService: AuthzService,
  ) { }

  /**
   * Check if the project has approval board enabled
   * @param projectId - The project ID to check
   * @returns boolean - true if approval board is enabled
   */
  // private async isApprovalBoardEnabled(projectId: number): Promise<boolean> {
  //   const projectData = await this.drizzleService.db
  //     .select({ approvalBoardEnabled: project.approvalBoardEnabled })
  //     .from(project)
  //     .where(eq(project.id, projectId))
  //     .limit(1);

  //   return projectData.length > 0 && projectData[0].approvalBoardEnabled === true;
  // }

  getGeoJSONForPostGIS(locationInput: any): any {
    if (!locationInput) {
      return null;
    }

    let geometry;

    // Extract geometry from different GeoJSON formats
    if (locationInput.type === 'Feature' && locationInput.geometry) {
      geometry = locationInput.geometry;
    } else if (locationInput.type === 'FeatureCollection' &&
      locationInput.features &&
      locationInput.features.length > 0 &&
      locationInput.features[0].geometry) {
      geometry = locationInput.features[0].geometry;
    } else if (['Point', 'Polygon'].includes(locationInput.type)) {
      geometry = locationInput;
    } else {
      throw new BadRequestException('Invalid GeoJSON format. Only Point and Polygon geometries are supported.');
    }

    // Validate that we have a geometry
    if (!geometry) {
      throw new BadRequestException('No geometry found in the provided data.');
    }

    // Check if geometry type is Point or Polygon
    const geometryType = getType(geometry);
    if (!['Point', 'Polygon'].includes(geometryType)) {
      throw new BadRequestException(`Unsupported geometry type: ${geometryType}. Only Point and Polygon are allowed.`);
    }

    // Validate geometry structure and coordinates
    if (!this.isValidGeometryStructure(geometry)) {
      throw new BadRequestException('Invalid geometry structure or coordinates.');
    }

    // Use Turf to validate the geometry
    // try {
    //   if (!booleanValid(geometry)) {
    //     throw new BadRequestException('Invalid geometry: geometry does not meet GeoJSON specification requirements.');
    //   }
    // } catch (error) {
    //   throw new BadRequestException(`Geometry validation failed: ${error.message}`);
    // }

    // Additional validation for specific geometry types
    if (geometryType === 'Point') {
      this.validatePointGeometry(geometry);
    } else if (geometryType === 'Polygon') {
      this.validatePolygonGeometry(geometry);
    }

    return geometry;
  }

  private isValidGeometryStructure(geometry: any): boolean {
    if (!geometry || typeof geometry !== 'object') {
      return false;
    }

    if (!geometry.type || !geometry.coordinates) {
      return false;
    }

    // Check if coordinates is an array
    if (!Array.isArray(geometry.coordinates)) {
      return false;
    }

    return true;
  }

  private validatePointGeometry(geometry: any): void {
    const coordinates = geometry.coordinates;

    // Point should have exactly 2 or 3 coordinates [lon, lat] or [lon, lat, elevation]
    if (!Array.isArray(coordinates) || coordinates.length < 2 || coordinates.length > 3) {
      throw new BadRequestException('Point coordinates must be an array with 2 or 3 elements [longitude, latitude, elevation?].');
    }

    const [lon, lat, elevation] = coordinates;

    // Validate longitude and latitude are numbers
    if (typeof lon !== 'number' || typeof lat !== 'number') {
      throw new BadRequestException('Point coordinates must be numbers.');
    }

    // Validate coordinate ranges
    if (lon < -180 || lon > 180) {
      throw new BadRequestException('Longitude must be between -180 and 180 degrees.');
    }

    if (lat < -90 || lat > 90) {
      throw new BadRequestException('Latitude must be between -90 and 90 degrees.');
    }

    // Validate elevation if present
    if (elevation !== undefined && typeof elevation !== 'number') {
      throw new BadRequestException('Elevation must be a number.');
    }
  }



  private validatePolygonGeometry(geometry: any): void {
    const coordinates = geometry.coordinates;

    // Polygon coordinates should be an array of linear rings
    if (!Array.isArray(coordinates) || coordinates.length === 0) {
      throw new BadRequestException('Polygon coordinates must be an array of linear rings.');
    }

    // Validate each linear ring
    coordinates.forEach((ring, ringIndex) => {
      if (!Array.isArray(ring)) {
        throw new BadRequestException(`Polygon ring ${ringIndex} must be an array of coordinates.`);
      }

      // A linear ring must have at least 4 coordinate pairs and be closed
      if (ring.length < 4) {
        throw new BadRequestException(`Polygon ring ${ringIndex} must have at least 4 coordinate pairs.`);
      }

      // Check if ring is closed (first and last coordinates are the same)
      const firstCoord = ring[0];
      const lastCoord = ring[ring.length - 1];

      if (!Array.isArray(firstCoord) || !Array.isArray(lastCoord) ||
        firstCoord.length !== lastCoord.length ||
        firstCoord[0] !== lastCoord[0] ||
        firstCoord[1] !== lastCoord[1]) {
        throw new BadRequestException(`Polygon ring ${ringIndex} must be closed (first and last coordinates must be identical).`);
      }

      // Validate each coordinate pair in the ring
      ring.forEach((coord, coordIndex) => {
        if (!Array.isArray(coord) || coord.length < 2 || coord.length > 3) {
          throw new BadRequestException(`Invalid coordinate at ring ${ringIndex}, position ${coordIndex}. Must be [longitude, latitude] or [longitude, latitude, elevation].`);
        }

        const [lon, lat, elevation] = coord;

        if (typeof lon !== 'number' || typeof lat !== 'number') {
          throw new BadRequestException(`Coordinates must be numbers at ring ${ringIndex}, position ${coordIndex}.`);
        }

        if (lon < -180 || lon > 180) {
          throw new BadRequestException(`Longitude must be between -180 and 180 degrees at ring ${ringIndex}, position ${coordIndex}.`);
        }

        if (lat < -90 || lat > 90) {
          throw new BadRequestException(`Latitude must be between -90 and 90 degrees at ring ${ringIndex}, position ${coordIndex}.`);
        }

        if (elevation !== undefined && typeof elevation !== 'number') {
          throw new BadRequestException(`Elevation must be a number at ring ${ringIndex}, position ${coordIndex}.`);
        }
      });
    });
  }

  async requestMigration(userData: User, token: string) {
    return null;
  }


  async getUserDetails(userData: User) {
    return {
      country: userData.country || '',
      created: userData.createdAt,
      displayName: userData.displayName || userData.firstName || '',
      email: userData.email,
      firstName: userData.firstName || '',
      id: userData.uid,
      image: userData.image,
      isPrivate: false,
      lastName: userData.lastName || '',
      locale: userData.locale || 'en',
      name: userData.displayName || userData.firstName || '',
      slug: userData.slug,
      type: userData.type,
      v3Approved: true
    }
  }

  async updateInterventionImage(imageData: any, userData: User): Promise<boolean> {
    try {
      const treeResult = await this.drizzleService.db
        .select({
          id: tree.id,
          interventionId: tree.interventionId,
          projectId: intervention.projectId,
          siteId: intervention.siteId,
        })
        .from(tree)
        .innerJoin(intervention, eq(tree.interventionId, intervention.id))
        .where(eq(tree.uid, imageData.treeUid))
        .limit(1);

      if (treeResult.length === 0) {
        throw new NotFoundException('Tree not found');
      }

      await this.authzService.assertCanWriteRecord(userData.id, treeResult[0].projectId, treeResult[0].siteId ?? null);

      return await this.drizzleService.db.transaction(async (tx) => {

        await tx.insert(image).values({
          uid: generateUid('img'),
          entityId: treeResult[0].id,
          entityType: 'tree' as const,
          type: imageData.type || 'overview',
          filename: imageData.filename,
          mimeType: imageData.mimeType,
          deviceType: 'mobile' as const,
          uploadedById: userData.id
        }).returning();

        await tx.update(tree)
          .set({ image: imageData.filename })
          .where(eq(tree.id, treeResult[0].id));
        return true;
      });
    } catch (error) {
      if (error instanceof ForbiddenException || error instanceof NotFoundException || error instanceof BadRequestException) {
        throw error;
      }
      // The photo is already in storage. Answering "done" here would lose it.
      if (isTemporaryDbError(error)) throw toSyncException(error, 'Failed to attach the photo');
      console.log(error)
      return false;
    }
  }


  /**
   * Records a planned single-tree intervention from mobile.
   *
   * Web planning creates only the intervention + species rows (status
   * `planning`, no tree). This attaches the field-recorded details: it creates
   * the tree on the first call and updates it on later calls (upsert), writes a
   * planting record + image row when provided, and marks the plan `completed`.
   * Every field in the payload is optional; only provided values are written.
   */
  async recordPlannedIntervention(
    interventionUid: string,
    dto: RecordPlannedInterventionDto,
    membership: ProjectGuardResponse,
  ): Promise<any> {
    this.logger.log(`[recordPlanned] ENTRY uid=${interventionUid} project=${membership?.projectId} user=${membership?.userId}`);
    this.logger.log(`[recordPlanned] dto=${JSON.stringify(dto)}`);
    try {
      // 1. Load the plan and confirm it belongs to this project.
      const [interventionRow] = await this.drizzleService.db
        .select({
          id: intervention.id,
          uid: intervention.uid,
          userId: intervention.userId,
          projectId: intervention.projectId,
          type: intervention.type,
          status: intervention.status,
          reviewStatus: intervention.reviewStatus,
          siteUid: sql<string | null>`(select ${site.uid} from ${site} where ${site.id} = ${intervention.siteId})`,
          originalGeometry: intervention.originalGeometry,
          interventionStartDate: intervention.interventionStartDate,
        })
        .from(intervention)
        .where(and(eq(intervention.uid, interventionUid), isNull(intervention.deletedAt)))
        .limit(1);

      if (!interventionRow) {
        throw new NotFoundException('Intervention not found');
      }
      if (interventionRow.projectId !== membership.projectId) {
        throw new ForbiddenException('Intervention does not belong to this project');
      }
      if (interventionRow.type !== 'single-tree-registration') {
        throw new BadRequestException('Only single-tree plans can be recorded with this endpoint');
      }
      this.logger.log(`[recordPlanned] step1 loaded intervention id=${interventionRow.id} type=${interventionRow.type} status=${interventionRow.status}`);

      // 2. Resolve the species the plan was created with (single-tree => one).
      const [speciesRow] = await this.drizzleService.db
        .select({
          id: interventionSpecies.id,
          speciesName: interventionSpecies.speciesName,
          isUnknown: interventionSpecies.isUnknown,
        })
        .from(interventionSpecies)
        .where(and(
          eq(interventionSpecies.interventionId, interventionRow.id),
          isNull(interventionSpecies.deletedAt),
        ))
        .limit(1);

      if (!speciesRow) {
        throw new BadRequestException('Planned intervention has no species to attach a tree to');
      }
      this.logger.log(`[recordPlanned] step2 species id=${speciesRow.id} name=${speciesRow.speciesName} unknown=${speciesRow.isUnknown}`);

      // 3. Does a single tree already exist for this plan? (upsert)
      const existingTree = await this.findPlannedTree(this.drizzleService.db, interventionRow.id);

      this.logger.log(`[recordPlanned] step3 existingTree=${existingTree ? existingTree.id : 'none'}`);

      // This route exists to turn a plan into a field record, and any
      // contributor may do that. Once recorded it is an ordinary record, and
      // on web only owners and admins edit those. So after the first
      // recording, a contributor may only re-send their own tree (a retry
      // after a lost response) and only while it is not yet approved.
      // The plan's site limits apply like any other write.
      assertSiteAccess(membership, interventionRow.siteUid, 'write');

      const isPlan = interventionRow.status === 'planning';
      const isManager = membership.role === 'owner' || membership.role === 'admin';
      if (!isPlan && !isManager) {
        const ownRecording = existingTree?.createdById === membership.userId;
        if (!ownRecording || interventionRow.reviewStatus === 'approved') {
          throw new ForbiddenException('This plan is already recorded. Ask a project admin to change it.');
        }
      }

      // A first recording is new field data: it goes to review when the
      // project gates mobile records, like any other mobile upload.
      let reviewFields: Record<string, unknown> = {};
      if (isPlan) {
        const [projectData] = await this.drizzleService.db
          .select({
            approvalBoardEnabled: project.approvalBoardEnabled,
            approvalSettings: project.approvalSettings,
          })
          .from(project)
          .where(eq(project.id, membership.projectId))
          .limit(1);
        if (interventionRequiresApproval(projectData as any, 'mobile')) {
          reviewFields = { reviewStatus: 'pending', submittedAt: new Date() };
        }
      }

      // 4. Resolve geometry: use what was sent, else fall back to the planned point.
      const geometry = dto.geometry ?? interventionRow.originalGeometry;
      let locationValue: any = undefined;
      let latitude: number | undefined;
      let longitude: number | undefined;
      if (geometry) {
        const cleanGeometry =
          geometry.type === 'Feature' ? geometry.geometry :
            geometry.type === 'FeatureCollection' ? geometry.features?.[0]?.geometry :
              geometry;
        const latlng = this.extractLatLngFromPoint(geometry); // validates Point
        latitude = latlng.latitude;
        longitude = latlng.longitude;
        locationValue = sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(to2DGeoJSON(cleanGeometry))}), 4326)`;
      }

      // Until the plan is recorded, its start date is the day it was planned,
      // which is not the day the tree was planted.
      const plantingDate = dto.plantingDate
        ? new Date(dto.plantingDate)
        : isPlan
          ? new Date()
          : new Date(interventionRow.interventionStartDate);
      this.logger.log(`[recordPlanned] step4 geometryPresent=${!!geometry} lat=${latitude} lng=${longitude} plantingDate=${plantingDate?.toISOString?.() ?? plantingDate}`);

      this.logger.log(`[recordPlanned] step5 opening transaction`);
      const recorded = await this.drizzleService.db.transaction(async (tx) => {
        // The phone may try again while its first request still runs. The second
        // one waits here and then finds the tree of the first.
        await tx
          .select({ id: intervention.id })
          .from(intervention)
          .where(eq(intervention.id, interventionRow.id))
          .for('update');
        const savedTree = existingTree ?? await this.findPlannedTree(tx, interventionRow.id);
        if (savedTree && !existingTree && !isManager && savedTree.createdById !== membership.userId) {
          throw new ForbiddenException('This plan is already recorded. Ask a project admin to change it.');
        }

        let treeId: number;
        let treeUid: string;
        let treeHid: string | null = savedTree?.hid ?? null;

        if (savedTree) {
          // Update only the fields that were provided.
          const updateSet: Record<string, any> = { updatedAt: new Date() };
          if (locationValue !== undefined) {
            updateSet.location = locationValue;
            updateSet.originalGeometry = geometry;
            updateSet.latitude = latitude;
            updateSet.longitude = longitude;
          }
          if (dto.measurements?.height !== undefined) updateSet.height = dto.measurements.height;
          if (dto.measurements?.width !== undefined) updateSet.width = dto.measurements.width;
          if (dto.tag !== undefined) updateSet.tag = dto.tag;
          if (dto.image?.filename) updateSet.image = dto.image.filename;
          if (dto.metadata !== undefined) updateSet.metadata = dto.metadata;
          if (dto.plantingDate) updateSet.plantingDate = plantingDate;
          // Only alongside a new location: the accuracy describes the point,
          // so it must never be attached to coordinates it was not taken at.
          if (locationValue !== undefined) updateSet.accuracy = readTreeLocationAccuracy(dto.metadata);

          this.logger.log(`[recordPlanned] tx updating existing tree id=${savedTree.id} set=${JSON.stringify(Object.keys(updateSet))}`);
          await tx.update(tree).set(updateSet).where(eq(tree.id, savedTree.id));
          treeId = savedTree.id;
          treeUid = savedTree.uid;
          this.logger.log(`[recordPlanned] tx tree updated id=${treeId}`);
        } else {
          // First recording: the plan never had a tree, so create it.
          if (locationValue === undefined) {
            throw new BadRequestException('A tree location is required to record this plan');
          }
          const treePayload: any = {
            hid: generateParentHID(),
            uid: generateUid('tree'),
            interventionId: interventionRow.id,
            interventionSpeciesId: speciesRow.id,
            speciesName: speciesRow.speciesName,
            isUnknown: speciesRow.isUnknown,
            createdById: membership.userId,
            tag: dto.tag ?? null,
            treeType: 'single' as const,
            status: 'alive' as const,
            location: locationValue,
            originalGeometry: geometry,
            latitude,
            longitude,
            plantingDate,
            image: dto.image?.filename ?? null,
            height: dto.measurements?.height ?? null,
            width: dto.measurements?.width ?? null,
            metadata: dto.metadata ?? null,
            accuracy: readTreeLocationAccuracy(dto.metadata),
          };
          this.logger.log(`[recordPlanned] tx inserting new tree...`);
          const [created] = await tx.insert(tree).values(treePayload).returning();
          treeId = created.id;
          treeUid = created.uid;
          treeHid = created.hid;
          this.logger.log(`[recordPlanned] tx tree inserted id=${treeId} uid=${treeUid} hid=${treeHid}`);

          this.logger.log(`[recordPlanned] tx inserting treeRecord`);
          await tx.insert(treeRecord).values({
            uid: generateUid('treerec'),
            treeId: created.id,
            recordedById: membership.userId,
            recordType: 'planting',
            recordedAt: cappedAtNow(plantingDate),
            height: dto.measurements?.height ?? null,
            width: dto.measurements?.width ?? null,
          });
          this.logger.log(`[recordPlanned] tx treeRecord inserted`);
        }

        // Image row (kept in sync with tree.image). This endpoint is an upsert,
        // so re-recording the same tree must not pile up duplicate image rows:
        // update the existing one for this tree if present, else insert.
        if (dto.image?.filename) {
          this.logger.log(`[recordPlanned] tx image upsert for treeId=${treeId} filename=${dto.image.filename}`);
          const [existingImage] = await tx
            .select({ id: image.id })
            .from(image)
            .where(and(
              eq(image.entityId, treeId),
              eq(image.entityType, 'tree'),
              isNull(image.deletedAt),
            ))
            .limit(1);

          if (existingImage) {
            this.logger.log(`[recordPlanned] tx updating existing image id=${existingImage.id}`);
            await tx.update(image).set({
              type: (dto.image.type as any) || 'overview',
              filename: dto.image.filename,
              mimeType: dto.image.mimeType ?? null,
              deviceType: 'mobile' as const,
              uploadedById: membership.userId,
              updatedAt: new Date(),
            }).where(eq(image.id, existingImage.id));
          } else {
            this.logger.log(`[recordPlanned] tx inserting new image row`);
            await tx.insert(image).values({
              uid: generateUid('img'),
              entityId: treeId,
              entityType: 'tree' as const,
              type: (dto.image.type as any) || 'overview',
              filename: dto.image.filename,
              mimeType: dto.image.mimeType ?? null,
              deviceType: 'mobile' as const,
              uploadedById: membership.userId,
            });
          }
          this.logger.log(`[recordPlanned] tx image upsert done`);
        }

        // The plan is now recorded in the field. Move the intervention window to
        // when the tree was actually planted (the same date the tree + its
        // planting record use), not the sync moment. editedAt/updatedAt stay as
        // the real write time since they are audit columns.
        const writeNow = new Date();
        const interventionSet: Record<string, any> = {
          status: 'completed',
          captureStatus: CaptureStatus.COMPLETE,
          interventionStartDate: plantingDate,
          interventionEndDate: plantingDate,
          editedAt: writeNow,
          updatedAt: writeNow,
          totalTreeCount: 1,
          ...reviewFields,
        };
        if (dto.deviceLocation !== undefined) interventionSet.deviceLocation = dto.deviceLocation;
        if (locationValue !== undefined) {
          interventionSet.location = locationValue;
          interventionSet.originalGeometry = geometry;
        }
        this.logger.log(`[recordPlanned] tx updating intervention id=${interventionRow.id} -> completed`);
        await tx.update(intervention)
          .set(interventionSet)
          .where(eq(intervention.id, interventionRow.id));

        this.logger.log(`[recordPlanned] tx done, returning treeUid=${treeUid} treeHid=${treeHid}`);
        return { treeUid, treeHid };
      });
      this.logger.log(`[recordPlanned] step6 transaction COMMITTED tree=${JSON.stringify(recorded)}`);

      // The write is already committed. Building the response must not fail the
      // request: if the read-back throws, the recording still succeeded, so we
      // return what we have rather than turn a committed write into a 400 (which
      // would leave the client retrying a record that is already done).
      let updated: Awaited<ReturnType<typeof this.getSingleIntervention>> = null;
      try {
        this.logger.log(`[recordPlanned] step7 read-back getSingleIntervention`);
        updated = await this.getSingleIntervention(interventionUid, interventionRow.userId);
        this.logger.log(`[recordPlanned] step7 read-back ok`);
      } catch (readError) {
        this.logger.error(
          `recordPlannedIntervention read-back failed for ${interventionUid}: ${readError?.message}`,
          readError?.stack,
        );
      }
      this.logger.log(`[recordPlanned] SUCCESS uid=${interventionUid} returning 200`);
      return {
        success: true,
        statusCode: 200,
        data: updated,
        tree: recorded,
      };
    } catch (error) {
      this.logger.error(
        `[recordPlanned] FAILED uid=${interventionUid}: ${error?.message}`,
        error?.stack,
      );
      throw toSyncException(error, 'Failed to record planned intervention');
    }
  }




  // async (userBody: any, userData: User): Promise<any> {
  //   try {
  //     const pyaload: any = {}
  //     let userUpdateRequires = false;
  //     if (userBody.image) {
  //       userUpdateRequires = true
  //       pyaload['image'] = userBody.image
  //     }
  //     if (userBody.firstName) {
  //       userUpdateRequires = true

  //       pyaload['firstName'] = userBody.firstName
  //     }
  //     if (userBody.lastName) {
  //       userUpdateRequires = true

  //       pyaload['lastName'] = userBody.lastName
  //     }

  //     if (userBody.name) {
  //       userUpdateRequires = true
  //       pyaload['displayName'] = userBody.name
  //     }

  //     if (userUpdateRequires) {
  //       await this.drizzleService.db
  //         .update(user)
  //         .set({ ...pyaload })
  //         .where(eq(user.id, userData.id))
  //     }

  //     if (userBody.device) {
  //       const deviceData = userBody.device;

  //       // deviceId is required (installation id - unique)
  //       if (!deviceData.deviceId) {
  //         throw new BadRequestException('deviceId is required in device object');
  //       }

  //       // Check if device already exists by deviceId (installation id - unique)
  //       const existingDevice = await this.drizzleService.db
  //         .select()
  //         .from(userDevice)
  //         .where(eq(userDevice.deviceId, deviceData.deviceId))
  //         .limit(1);

  //       const now = new Date();
  //       const deviceUpdateData: any = {
  //         userId: userData.id,
  //         lastActiveAt: now,
  //         updatedAt: now,
  //       };

  //       // Map device fields from request to schema
  //       if (deviceData.oneSignalId !== undefined) {
  //         deviceUpdateData.oneSignalId = deviceData.oneSignalId;
  //       }
  //       if (deviceData.deviceOs !== undefined) {
  //         deviceUpdateData.deviceOs = deviceData.deviceOs;
  //       }
  //       if (deviceData.deviceName !== undefined) {
  //         deviceUpdateData.deviceName = deviceData.deviceName;
  //       }
  //       if (deviceData.deviceModel !== undefined) {
  //         deviceUpdateData.deviceModel = deviceData.deviceModel;
  //       }
  //       if (deviceData.osVersion !== undefined) {
  //         deviceUpdateData.osVersion = deviceData.osVersion;
  //       }
  //       if (deviceData.appVersion !== undefined) {
  //         deviceUpdateData.appVersion = deviceData.appVersion;
  //       }
  //       if (deviceData.locale !== undefined) {
  //         deviceUpdateData.locale = deviceData.locale;
  //       }
  //       if (deviceData.timezone !== undefined) {
  //         deviceUpdateData.timezone = deviceData.timezone;
  //       }
  //       if (deviceData.notificationPermission !== undefined) {
  //         deviceUpdateData.notificationPermission = deviceData.notificationPermission;
  //       }
  //       if (deviceData.isActive !== undefined) {
  //         deviceUpdateData.isActive = deviceData.isActive;
  //       }

  //       if (existingDevice.length > 0) {
  //         // Update existing device
  //         await this.drizzleService.db
  //           .update(userDevice)
  //           .set(deviceUpdateData)
  //           .where(eq(userDevice.deviceId, deviceData.deviceId));
  //       } else {
  //         // Create new device
  //         const deviceUid = generateUid('dev');
  //         await this.drizzleService.db
  //           .insert(userDevice)
  //           .values({
  //             uid: deviceUid,
  //             deviceId: deviceData.deviceId,
  //             userId: userData.id,
  //             oneSignalId: deviceData.oneSignalId || null,
  //             deviceOs: deviceData.deviceOs || null,
  //             deviceName: deviceData.deviceName || null,
  //             deviceModel: deviceData.deviceModel || null,
  //             osVersion: deviceData.osVersion || null,
  //             appVersion: deviceData.appVersion || null,
  //             locale: deviceData.locale || null,
  //             timezone: deviceData.timezone || null,
  //             notificationPermission: deviceData.notificationPermission !== undefined ? deviceData.notificationPermission : true,
  //             isActive: deviceData.isActive !== undefined ? deviceData.isActive : true,
  //             lastActiveAt: now,
  //             createdAt: now,
  //             updatedAt: now,
  //           });
  //       }
  //     }
  //   } catch (error) {
  //   }
  // }


  async getProjectsAndSitesForUser(userId: number): Promise<ProjectWithSitesResponse[]> {
    try {
      const userProjects = await this.drizzleService.db
        .select({
          project: project,
          projectMember: projectMember,
          workspace: workspace,
        })
        .from(project)
        .innerJoin(projectMember, eq(project.id, projectMember.projectId))
        .leftJoin(workspace, eq(project.workspaceId, workspace.id))
        .where(
          and(
            eq(projectMember.userId, userId),
            ne(projectMember.projectRole, 'observer'),
            eq(project.isActive, true),
            isNull(project.deletedAt),
            isNull(projectMember.deletedAt)
          )
        );

      if (userProjects.length === 0) {
        return [];
      }

      const projectIds = userProjects.map(p => p.project.id);

      // Get all sites for these projects
      const allSites = await this.drizzleService.db
        .select()
        .from(site)
        .where(
          and(
            inArray(site.projectId, projectIds),
            isNull(site.deletedAt)
          )
        );

      // Create a map of projectId -> projectMember for easy access
      const projectMemberMap = userProjects.reduce((acc, { projectMember: pm }) => {
        acc[pm.projectId] = pm;
        return acc;
      }, {} as Record<number, typeof projectMember.$inferSelect>);

      // Filter sites based on user access
      const filteredSitesByProject = allSites.reduce((acc, siteRecord) => {
        const memberData = projectMemberMap[siteRecord.projectId];

        if (!memberData) return acc; // Should not happen, but safety check

        // Apply site access filtering
        const hasAccessToSite = this.checkSiteAccess(siteRecord, memberData);

        if (hasAccessToSite) {
          if (!acc[siteRecord.projectId]) {
            acc[siteRecord.projectId] = [];
          }
          acc[siteRecord.projectId].push(this.mapSiteToResponse(siteRecord));
        }

        return acc;
      }, {} as Record<number, SiteResponse[]>);

      const siteGridsByProject: Record<number, Record<string, SiteGridConfig>> = {};
      for (const siteRecord of allSites) {
        const grid = parseSiteGrid((siteRecord.metadata as any)?.grid);
        if (!grid?.enabled) continue;
        const visible = (filteredSitesByProject[siteRecord.projectId] || []).some((s) => s.id === siteRecord.uid);
        if (!visible) continue;
        (siteGridsByProject[siteRecord.projectId] ??= {})[siteRecord.uid] = grid;
      }

      // Rest of your mapping logic remains the same...
      const response: any[] = userProjects.map(({ project: proj, projectMember: pm }) => ({
        id: proj.uid,
        geometry: proj.originalGeometry,
        properties: {
          id: proj.uid,
          uid: proj.uid,
          // The caller's own membership on this project. Mobile mirrors the
          // role/permission rule of ProjectPermissionsGuard with it, so a
          // write it cannot make (creating a form, for example) is hidden
          // instead of failing with a 403 after the user has done the work.
          role: pm.projectRole,
          extraPermissions: effectiveExtraPermissions(pm.projectRole, pm.extraPermissions),
          createdById: proj.createdById,
          workspaceId: proj.workspaceId,
          slug: proj.slug,
          name: proj.name,
          description: proj.description,
          purpose: proj.purpose || '',
          type: proj.type,
          ecosystem: proj.ecosystem,
          scale: proj.scale,
          classification: proj.classification,
          target: proj.target,
          website: proj.website,
          image: proj.image,
          videoUrl: proj.videoUrl,
          country: proj.country || '',
          location: proj.location,
          isActive: proj.isActive,
          isPublic: proj.isPublic,
          isPrimary: proj.isPrimary,
          isPersonal: proj.isPersonal,
          intensity: proj.intensity,
          revisionPeriodicity: proj.revisionPeriodicity,
          migratedProject: proj.migratedProject,
          flag: proj.flag,
          flagReason: proj.flagReason,
          metadata: proj.metadata,
          createdAt: proj.createdAt,
          updatedAt: proj.updatedAt,
          deletedAt: proj.deletedAt,
          allowDonations: false,
          countTarget: 0,
          currency: '',
          isApproved: '',
          isFeatured: '',
          isPublished: '',
          isTopProject: '',
          reviews: '',
          taxDeductionCountries: '',
          tpo: '',
          unit: '',
          unitCost: '',
          unitType: '',
          unitsContributed: '',
          unitsTargeted: '',
          countPlanted: 0,
          treeCost: 0,
          paymentDefaults: '',
          minTreeCount: '',
          revisionPeriodicityLevel: '',
          sites: filteredSitesByProject[proj.id] || [],
          // Site uid -> grid, for sites whose grid is on. Kept out of each site
          // object on purpose: older app builds spread a site straight into a
          // Realm object, and an unknown key there would break their sync.
          siteGrids: siteGridsByProject[proj.id] || {},
        }
      }))

      return response;

    } catch (error) {
      console.error('Error fetching projects and sites:', error);
      throw new Error('Failed to fetch projects and sites for user');
    }
  }

  /**
   * Must follow the same rule as getProjectIntervention, which decides what the
   * phone downloads. A project that is listed there but not here would be removed
   * and downloaded again on every visit to the home screen. That is why observers
   * count here, although getProjectsAndSitesForUser leaves them out.
   */
  async getActiveProjectUids(userId: number): Promise<string[]> {
    const rows = await this.drizzleService.db
      .select({ uid: project.uid })
      .from(project)
      .innerJoin(projectMember, eq(projectMember.projectId, project.id))
      .where(
        and(
          eq(projectMember.userId, userId),
          eq(projectMember.status, 'active'),
          isNull(projectMember.deletedAt),
          eq(project.isActive, true),
          isNull(project.deletedAt),
        ),
      );
    return rows.map((row) => row.uid);
  }

  async getPersonalProject(userId: number): Promise<any> {
    try {
      const [personalProject] = await this.drizzleService.db
        .select({
          project: project,
        })
        .from(project)
        .where(
          and(
            eq(project.isPersonal, true),
            eq(project.createdById, userId),
            eq(project.isActive, true),
            isNull(project.deletedAt),
          )
        )
        .limit(1);

      if (!personalProject) {
        const workspaceData = await this.drizzleService.db
          .select({ id: workspace.id, uid: workspace.uid })
          .from(workspace)
          .where(eq(workspace.slug, 'private-projects'))
          .limit(1);

        if (!workspaceData || workspaceData.length === 0) {
          throw new Error('Server side workspace issue');
        }

        const [userData] = await this.drizzleService.db
          .select({ displayName: user.displayName, primaryProjectUid: user.primaryProjectUid })
          .from(user)
          .where(eq(user.id, userId))
          .limit(1);

        const projectName = userData?.displayName ? `${userData.displayName}'s Trees` : 'My Trees';

        const createdPersonalProject = await this.drizzleService.db.transaction(async (tx) => {
          let workspaceMemberRecord = await tx
            .select()
            .from(workspaceMember)
            .where(
              and(
                eq(workspaceMember.workspaceId, workspaceData[0].id),
                eq(workspaceMember.userId, userId),
              )
            )
            .limit(1);

          if (workspaceMemberRecord.length === 0) {
            await tx
              .insert(workspaceMember)
              .values({
                uid: generateUid('workmem'),
                workspaceId: workspaceData[0].id,
                userId: userId,
                role: 'member',
                status: 'active',
                joinedAt: new Date(),
                createdAt: new Date(),
                updatedAt: new Date(),
              })
              .returning();
          }

          const baseSlug = this.generateSlugFromName(projectName);
          const uniqueSlug = await this.generateUniqueSlug(tx, baseSlug);

          const [createdProject] = await tx
            .insert(project)
            .values({
              uid: generateUid('proj'),
              createdById: userId,
              workspaceId: workspaceData[0].id,
              slug: uniqueSlug,
              name: projectName,
              type: null,
              target: null,
              isActive: true,
              isPublic: true,
              isPrimary: false,
              isPersonal: true,
              migratedProject: false,
              flag: false,
              createdAt: new Date(),
              updatedAt: new Date(),
            })
            .returning();

          await tx
            .insert(projectMember)
            .values({
              uid: generateUid('projmem'),
              projectId: createdProject.id,
              userId: userId,
              projectRole: 'owner',
              status: 'active',
              siteAccess: 'all_sites',
              restrictedSites: [],
              joinedAt: new Date(),
              createdAt: new Date(),
              updatedAt: new Date(),
            })
            .returning();

          await tx.insert(auditLog).values({
            uid: generateUid('log'),
            action: 'create',
            entityType: 'project',
            entityId: createdProject.id,
            entityUid: createdProject.uid,
            userId: userId,
            workspaceId: workspaceData[0].id,
            projectId: createdProject.id,
            newValues: {
              name: createdProject.name,
              slug: createdProject.slug,
              isPersonal: true,
            },
            source: 'mobile',
            occurredAt: new Date(),
          });

          if (!userData?.primaryProjectUid) {
            await tx
              .update(user)
              .set({
                primaryProjectUid: createdProject.uid,
                primaryWorkspaceUid: workspaceData[0].uid,
                updatedAt: new Date(),
              })
              .where(eq(user.id, userId));
          }

          return createdProject;
        });

        return {
          id: createdPersonalProject.uid,
          geometry: createdPersonalProject.originalGeometry,
          properties: {
            id: createdPersonalProject.uid,
            uid: createdPersonalProject.uid,
          },
        };
      }

      const proj = personalProject.project;
      return {
        id: proj.uid,
        geometry: proj.originalGeometry,
        properties: {
          id: proj.uid,
          uid: proj.uid,
        },
      };
    } catch (error) {
      console.error('Error fetching personal project:', error);
      throw new Error('Failed to fetch personal project');
    }
  }

  private checkSiteAccess(
    siteRecord: typeof site.$inferSelect,
    memberData: typeof projectMember.$inferSelect
  ): boolean {
    switch (memberData.siteAccess) {
      case 'all_sites':
        return true;

      case 'deny_all':
        return false;

      case 'read_only':
        return true; // They can see all sites but with read-only access

      case 'limited_access':
        // Check if site UID is in the restrictedSites array
        return memberData.restrictedSites?.includes(siteRecord.uid) ?? false;

      default:
        return false; // Default to no access if undefined
    }
  }

  private mapSiteToResponse(siteRecord: any): SiteResponse {
    return {
      id: siteRecord.uid,
      name: siteRecord.name,
      description: siteRecord.description,
      status: siteRecord.status,
      geometry: siteRecord.originalGeometry
    };
  }



  async createNewProject(createProjectData: CreateProjectRequest, userData: ExtendedUser): Promise<CreateProjectResponse> {
    const { name, workspaceType, projectType, target } = createProjectData;
    const { id: userId, primaryProjectUid } = userData;
    console.log('Creating project in workspace type:', name, workspaceType, projectType, target);
    const workspaceData = await this.drizzleService.db.select({ id: workspace.id, uid: workspace.uid }).from(workspace).where(eq(workspace.slug, 'private-projects')).limit(1)
    if (!workspaceData || workspaceData.length === 0) {
      throw 'Server side workspace issue'
    }
    try {
      // Start a transaction
      return await this.drizzleService.db.transaction(async (tx) => {


        let workspaceMemberRecord = await tx
          .select()
          .from(workspaceMember)
          .where(
            and(
              eq(workspaceMember.workspaceId, workspaceData[0].id),
              eq(workspaceMember.userId, userId),
            )
          )
          .limit(1);

        let newWorkspaceMember: any = null;

        if (workspaceMemberRecord.length === 0) {
          // Add user to workspace as member
          const createdWorkspaceMember = await tx
            .insert(workspaceMember)
            .values({
              uid: generateUid('workmem'),
              workspaceId: workspaceData[0].id,
              userId: userId,
              role: 'member',
              status: 'active',
              joinedAt: new Date(),
              createdAt: new Date(),
              updatedAt: new Date(),
            })
            .returning();
          if (!createdWorkspaceMember || createdWorkspaceMember.length === 0) {
            throw ''
          }
          newWorkspaceMember = createdWorkspaceMember[0];
        }

        // 4. Generate project slug from name
        const baseSlug = this.generateSlugFromName(name);
        const uniqueSlug = await this.generateUniqueSlug(tx, baseSlug);

        // 5. Create the project
        const [createdProject] = await tx
          .insert(project)
          .values({
            uid: generateUid('proj'),
            createdById: userId,
            workspaceId: workspaceData[0].id,
            slug: uniqueSlug,
            name: name.trim(),
            type: projectType || null,
            target: target ? target : null,
            isActive: true,
            isPublic: true,
            isPrimary: false,
            isPersonal: false,
            migratedProject: false,
            flag: false,
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .returning();

        // 6. Add user as project owner
        const [createdProjectMember] = await tx
          .insert(projectMember)
          .values({
            uid: generateUid('projmem'),
            projectId: createdProject.id,
            userId: userId,
            projectRole: 'owner',
            status: 'active',
            siteAccess: 'all_sites',
            restrictedSites: [],
            joinedAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .returning();

        // 7. Log the audit trail
        await tx.insert(auditLog).values({
          uid: generateUid('log'),
          action: 'create',
          entityType: 'project',
          entityId: createdProject.id,
          entityUid: createdProject.uid,
          userId: userId,
          workspaceId: workspaceData[0].id,
          projectId: createdProject.id,
          newValues: {
            name: createdProject.name,
            slug: createdProject.slug,
            type: createdProject.type,
            target: createdProject.target,
          },
          source: 'web',
          occurredAt: new Date(),
        });

        if (!primaryProjectUid) {
          await tx
            .update(user)
            .set({
              primaryProjectUid: createdProject.uid,
              primaryWorkspaceUid: workspaceData[0].uid,
              updatedAt: new Date(),
            })
            .where(eq(user.id, userId));
        }

        return {
          project: createdProject,
          projectMember: createdProjectMember,
          workspaceMember: newWorkspaceMember,
        };
      });

    } catch (error) {
      console.error('Error creating project:', error);

      if (error.message.includes('Workspace not found') ||
        error.message.includes('User not found')) {
        throw error; // Re-throw validation errors as-is
      }

      // drizzle-orm >=0.44 wraps driver errors in DrizzleQueryError; the
      // original pg error (with .code/.detail) may be under .cause -- check both.
      const pgError = error?.cause ?? error;
      if (pgError?.code === '23505') { // PostgreSQL unique violation
        if (pgError?.detail?.includes('slug')) {
          throw new Error('Project slug already exists');
        }
      }

      throw new Error('Failed to create project');
    }
  }


  private generateSlugFromName(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '') // Remove special characters
      .replace(/\s+/g, '-') // Replace spaces with hyphens
      .replace(/-+/g, '-') // Replace multiple hyphens with single
      .replace(/^-|-$/g, ''); // Remove leading/trailing hyphens
  }

  private async generateUniqueSlug(tx: any, baseSlug: string): Promise<string> {
    let slug = baseSlug;
    let counter = 1;

    while (true) {
      const existingProject = await tx
        .select({ id: project.id })
        .from(project)
        .where(eq(project.slug, slug))
        .limit(1);

      if (existingProject.length === 0) {
        return slug;
      }

      slug = `${baseSlug}-${counter}`;
      counter++;
    }
  }


  async createNewSite(createSiteData: CreateSiteRequest, userId: number): Promise<CreateSiteResponse> {
    const { name, projectId, geometry, siteType, description, area } = createSiteData;

    try {
      // Start a transaction
      return await this.drizzleService.db.transaction(async (tx) => {

        // 1. Verify project exists and is active
        const projectRecord = await tx
          .select({
            project: project,
            workspace: workspace,
          })
          .from(project)
          .leftJoin(workspace, eq(project.workspaceId, workspace.id))
          .where(
            and(
              eq(project.id, projectId),
              eq(project.isActive, true),
              isNull(project.deletedAt)
            )
          )
          .limit(1);

        if (projectRecord.length === 0) {
          throw new Error('Project not found or inactive');
        }

        const { project: projectData, workspace: workspaceData } = projectRecord[0];

        // 2. Verify user exists and is active
        const userRecord = await tx
          .select()
          .from(user)
          .where(
            and(
              eq(user.id, userId),
              eq(user.isActive, true),
              isNull(user.deletedAt)
            )
          )
          .limit(1);

        if (userRecord.length === 0) {
          throw new Error('User not found or inactive');
        }

        // 3. Verify user has permission to create sites in this project
        const memberRecord = await tx
          .select()
          .from(projectMember)
          .where(
            and(
              eq(projectMember.projectId, projectId),
              eq(projectMember.userId, userId),
              isNull(projectMember.deletedAt)
            )
          )
          .limit(1);

        if (memberRecord.length === 0) {
          throw new Error('User is not a member of this project');
        }

        const member = memberRecord[0];

        // Check if user has permission to create sites (exclude observers)
        if (member.projectRole === 'observer') {
          throw new Error('Observers cannot create sites');
        }

        // 4. Validate geometry
        if (!this.isValidPolygon(geometry)) {
          throw new Error('Invalid polygon geometry provided');
        }

        // 5. Calculate area if not provided (optional - you might want to do this in PostGIS)
        const calculatedArea = area || this.calculatePolygonArea(geometry);

        // 6. Validate site type/status
        const validStatuses = ['planted', 'planting', 'barren', 'reforestation', 'planning'];
        const siteStatus = siteType || 'planning';

        if (!validStatuses.includes(siteStatus)) {
          throw new Error(`Invalid site status. Must be one of: ${validStatuses.join(', ')}`);
        }

        // 7. Create the site
        const [createdSite] = await tx
          .insert(site)
          .values({
            uid: generateUid('site'),
            projectId: projectId,
            name: name.trim(),
            description: description?.trim() || null,
            location: geometry, // Drizzle will handle the PostGIS conversion
            area: calculatedArea,
            status: siteStatus as any, // Cast to enum type
            createdById: userId,
            migratedSite: false,
            flag: false,
            originalGeometry: geometry, // Store original for reference
            createdAt: new Date(),
            updatedAt: new Date(),
            ...(siteRequiresApproval(projectData) && {
              reviewStatus: 'pending',
            }),
          })
          .returning();

        // 8. Log the audit trail
        await tx.insert(auditLog).values({
          uid: generateUid('log'),
          action: 'create',
          entityType: 'site',
          entityId: createdSite.id,
          entityUid: createdSite.uid,
          userId: userId,
          workspaceId: workspaceData?.id || null,
          projectId: projectId,
          newValues: {
            name: createdSite.name,
            status: createdSite.status,
            area: createdSite.area,
            projectId: createdSite.projectId,
          },
          source: 'web',
          occurredAt: new Date(),
        });

        // 9. Update project's expected tree count if this is a planting site (optional)
        if (siteStatus === 'planting' || siteStatus === 'planted') {
          // You might want to add logic here to update project statistics
        }

        // 10. Create notification for project members (optional)
        // await this.createSiteCreationNotification(tx, createdSite, projectData, userRecord[0]);

        return {
          site: createdSite,
        };
      });

    } catch (error) {
      console.error('Error creating site:', error);

      // Re-throw validation errors as-is
      if (error.message.includes('not found') ||
        error.message.includes('Invalid') ||
        error.message.includes('cannot create') ||
        error.message.includes('not a member')) {
        throw error;
      }

      // Handle database constraint violations
      // drizzle-orm >=0.44 wraps driver errors in DrizzleQueryError; the
      // original pg error (with .code) may be under .cause -- check both.
      const pgErrorCode = error?.cause?.code ?? error?.code;
      if (pgErrorCode === '23505') { // PostgreSQL unique violation
        throw new Error('Site with this name already exists in the project');
      }

      if (pgErrorCode === '23514') { // PostgreSQL check constraint violation
        throw new Error('Site data violates database constraints');
      }

      throw new Error('Failed to create site');
    }
  }

  private isValidPolygon(geometry: any): boolean {
    try {
      // Basic validation for GeoJSON Polygon
      if (!geometry || geometry.type !== 'Polygon') {
        return false;
      }

      if (!Array.isArray(geometry.coordinates) || geometry.coordinates.length === 0) {
        return false;
      }

      // Check that each ring has at least 4 coordinates (first and last should be the same)
      for (const ring of geometry.coordinates) {
        if (!Array.isArray(ring) || ring.length < 4) {
          return false;
        }

        // Check that first and last coordinates are the same (closed polygon)
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          return false;
        }

        // Validate coordinate format
        for (const coord of ring) {
          if (!Array.isArray(coord) || coord.length < 2) {
            return false;
          }
          // Check if coordinates are valid numbers
          if (typeof coord[0] !== 'number' || typeof coord[1] !== 'number') {
            return false;
          }
          // Basic longitude/latitude range check
          if (coord[0] < -180 || coord[0] > 180 || coord[1] < -90 || coord[1] > 90) {
            return false;
          }
        }
      }

      return true;
    } catch (e) {
      return false;
    }
  }

  private calculatePolygonArea(geometry: any): number {
    try {
      // This is a simplified area calculation
      // For production, you might want to use PostGIS ST_Area or a proper geospatial library
      const coords = geometry.coordinates[0]; // Outer ring
      let area = 0;

      for (let i = 0; i < coords.length - 1; i++) {
        area += coords[i][0] * coords[i + 1][1];
        area -= coords[i + 1][0] * coords[i][1];
      }

      return Math.abs(area) / 2;
    } catch (e) {
      console.warn('Could not calculate polygon area:', e);
      return 0;
    }
  }

  // Optional: Create notification for site creation
  private async createSiteCreationNotification(
    tx: any,
    site: any,
    project: any,
    creator: any
  ): Promise<void> {
    // Get all project members except the creator
    const projectMembers = await tx
      .select({ userId: projectMember.userId })
      .from(projectMember)
      .where(
        and(
          eq(projectMember.projectId, project.id),
          ne(projectMember.userId, creator.id),
          eq(projectMember.status, 'active'),
          isNull(projectMember.deletedAt)
        )
      );

    // Create notifications for all members
    const notifications = projectMembers.map(member => ({
      uid: generateUid('noti'),
      userId: member.userId,
      type: 'site' as any,
      title: 'New Site Created',
      message: `${creator.displayName} created a new site "${site.name}" in project "${project.name}"`,
      entityId: site.id,
      actionUrl: `/projects/${project.slug}/sites/${site.uid}`,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    if (notifications.length > 0) {
      await tx.insert(notifications).values(notifications);
    }
  }

  //   async getUserDetails(
  //     id: number,
  //     name: string,
  //     email: string,
  //   ) {
  //     const userData = await this.drizzleService.db
  //       .select()
  //       .from(users)
  //       .where(eq(users.id, id))
  //       .limit(1);
  //     const payload = {
  //       country: 'in',
  //       created: new Date(),
  //       displayName: userData[0].displayName || name,
  //       email: userData[0].email || email,
  //       firstName: userData[0].firstname || '',
  //       id: id,
  //       image: userData[0].image || '',
  //       isPrivate: false,
  //       lastName: userData[0].lastname || '',
  //       locale: 'en',
  //       name: userData[0].displayName || name,
  //       slug: '',
  //       type: 'gen',
  //     }
  //     return payload
  //   }

  //   async getAllMyProjects(userId: number) {
  //     try {
  //       const result = await this.drizzleService.db
  //         .select({
  //           project: {
  //             uid: projects.uid,
  //             slug: projects.slug,
  //             projectName: projects.projectName,
  //             projectType: projects.projectType,
  //             target: projects.target,
  //             geometry: projects.originalGeometry,
  //             description: projects.description,
  //             image: projects.image,
  //             createdAt: projects.createdAt,
  //             updatedAt: projects.updatedAt,
  //             purpose: projects.purpose,

  //             location: sql`ST_AsGeoJSON(${projects.location})::json`.as('location')
  //           },
  //           role: projectMembers.projectRole,
  //         })
  //         .from(projectMembers)
  //         .innerJoin(projects, eq(projectMembers.projectId, projects.id))
  //         .where(eq(projectMembers.userId, userId));
  //       const projectFinalPayload: any = []
  //       if (result) {
  //         result.forEach(el => {
  //           projectFinalPayload.push({
  //             allowDonations: false,
  //             countPlanted: 0,
  //             countTarget: 1,
  //             country: 'in',
  //             currency: 'euro',
  //             id: el.project.uid,
  //             image: el.project.image || '',
  //             name: el.project.projectName || 'No Name provided',
  //             slug: el.project.slug || '',
  //             treeCost: 0,
  //             sites: [],
  //             geometry: el.project.geometry,
  //             purpose: el.project.purpose || '',
  //             intensity: 0,
  //             frequency: 'low',
  //           })
  //         })
  //       }
  //       return {
  //         message: 'User projects fetched successfully',
  //         statusCode: 200,
  //         error: null,
  //         data: projectFinalPayload,
  //         code: 'user_projects_fetched',
  //       };
  //     } catch (error) {
  //       return {
  //         message: 'Failed to fetch user projects',
  //         statusCode: 500,
  //         error: error.message || "internal_server_error",
  //         data: null,
  //         code: 'user_projects_fetch_failed',
  //       };
  //     }
  //   }



  private extractLatLngFromPoint(locationInput: any): { latitude: number; longitude: number } {
    if (!locationInput) {
      throw new BadRequestException('Location input is required.');
    }

    let geometry;

    // Extract geometry from different GeoJSON formats
    if (locationInput.type === 'Feature' && locationInput.geometry) {
      geometry = locationInput.geometry;
    } else if (locationInput.type === 'FeatureCollection' &&
      locationInput.features &&
      locationInput.features.length > 0 &&
      locationInput.features[0].geometry) {
      geometry = locationInput.features[0].geometry;
    } else if (locationInput.type === 'Point') {
      geometry = locationInput;
    } else {
      throw new BadRequestException('Invalid input format. Expected Point geometry, Feature with Point, or FeatureCollection with Point.');
    }

    // Validate that we have a geometry
    if (!geometry) {
      throw new BadRequestException('No geometry found in the provided data.');
    }

    // Check if geometry type is Point
    const geometryType = getType(geometry);
    if (geometryType !== 'Point') {
      throw new BadRequestException(`Expected Point geometry, but received ${geometryType}.`);
    }

    // Validate coordinates structure
    const coordinates = geometry.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      throw new BadRequestException('Invalid Point coordinates. Expected [longitude, latitude] array.');
    }

    const [longitude, latitude] = coordinates;

    // Validate that coordinates are numbers
    if (typeof longitude !== 'number' || typeof latitude !== 'number') {
      throw new BadRequestException('Coordinates must be numbers.');
    }

    // Validate coordinate ranges
    if (longitude < -180 || longitude > 180) {
      throw new BadRequestException('Longitude must be between -180 and 180 degrees.');
    }

    if (latitude < -90 || latitude > 90) {
      throw new BadRequestException('Latitude must be between -90 and 90 degrees.');
    }

    return {
      latitude,
      longitude
    };
  }



  // Builds the response shape for an intervention that already exists (idempotent
  // replay). For single-tree registrations it also returns the linked tree.
  private async buildExistingInterventionResult(existingIntervention: any): Promise<any> {
    let singleTreeResult: { id: string | null, hid: string | null } = { id: null, hid: null };
    if (existingIntervention.type === 'single-tree-registration') {
      const existingTree = await this.drizzleService.db
        .select({ uid: tree.uid, hid: tree.hid })
        .from(tree)
        .where(eq(tree.interventionId, existingIntervention.id))
        .limit(1);
      if (existingTree.length > 0) {
        singleTreeResult = { id: existingTree[0].uid, hid: existingTree[0].hid };
      }
    }
    return {
      id: existingIntervention.uid,
      hid: existingIntervention.hid,
      singleTreeResult,
    };
  }

  /** The tree a plan was recorded with. Undefined while it is only a plan. */
  private async findPlannedTree(db: any, interventionId: number) {
    const [row]: { id: number; uid: string; hid: string; createdById: number | null }[] = await db
      .select({ id: tree.id, uid: tree.uid, hid: tree.hid, createdById: tree.createdById })
      .from(tree)
      .where(and(
        eq(tree.interventionId, interventionId),
        eq(tree.treeType, 'single'),
        isNull(tree.deletedAt),
      ))
      .limit(1);
    return row;
  }

  private async findTreeByUid(uid: string): Promise<{ id: string; hid: string } | null> {
    const [row] = await this.drizzleService.db
      .select({ uid: tree.uid, hid: tree.hid })
      .from(tree)
      .where(eq(tree.uid, uid))
      .limit(1);
    return row ? { id: row.uid, hid: row.hid } : null;
  }

  async createNewInterventionMobile(createInterventionDto: any, membership: ProjectGuardResponse): Promise<any> {
    try {
      let newHID = generateParentHID();
      let siteId: null | number = null;
      if (createInterventionDto.plantProjectSite) {
        const siteData = await this.drizzleService.db
          .select({ id: site.id })
          .from(site)
          .where(and(eq(site.uid, createInterventionDto.plantProjectSite), eq(site.projectId, membership.projectId)))
          .limit(1);
        if (siteData.length === 0) {
          throw new NotFoundException('Site not found');
        }
        siteId = siteData[0].id;
      }
      const geometry = to2DGeoJSON(this.getGeoJSONForPostGIS(createInterventionDto.geometry));
      const originalGeometry = to2DGeoJSON(createInterventionDto.geometry);
      const locationValue = sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326)`;
      let flag = false;
      let flagReason: any[] = []
      const tranformedSpecies = await this.transformSpecies(createInterventionDto)
      const totalCount = tranformedSpecies.reduce((total, item) => total + item.speciesCount, 0);
      const speciesRequiredTypes = ['single-tree-registration', 'multi-tree-registration'];
      if (tranformedSpecies.length === 0 && speciesRequiredTypes.includes(createInterventionDto.type)) {
        flag = true
        flagReason = [{
          uid: generateUid('flag'),
          type: 'species',
          level: 'high',
          title: 'Species need fix',
          message: "something needs to fixed with species",
          updatedAt: new Date(),
          createdAt: new Date(),
        }]
      }
      if (createInterventionDto.type === 'sample-tree-registration') {
        const existingParent = await this.drizzleService.db
          .select()
          .from(intervention)
          .where(and(eq(intervention.uid, createInterventionDto.parent), eq(intervention.projectId, membership.projectId)))
          .limit(1);
        if (existingParent.length === 0) {
          throw new BadRequestException('No Parent found');
        }
        // A repeat of a tree that was saved while its answer got lost.
        const repeatUid = clientTreeUid(existingParent[0].uid, createInterventionDto.clientId);
        if (repeatUid) {
          const saved = await this.findTreeByUid(repeatUid);
          if (saved) return saved;
        }
        let sampleSpeciesData = {
          id: 0,
          name: 'Unknown',
          isUnknown: false
        }
        if (tranformedSpecies[0].isUnknown) {
          const interventionSpeciesData = await this.drizzleService.db
            .select()
            .from(interventionSpecies)
            .where(and(
              eq(interventionSpecies.interventionId, existingParent[0].id),
              eq(interventionSpecies.isUnknown, true),
              isNull(interventionSpecies.deletedAt),
            ))
            .limit(1);
          if (!interventionSpeciesData || interventionSpeciesData.length === 0) {
            throw new BadRequestException('The species of this tree is not in its planting record');
          } else {
            sampleSpeciesData.id = interventionSpeciesData[0].id
            sampleSpeciesData.name = interventionSpeciesData[0].speciesName || ''
            sampleSpeciesData.isUnknown = true
          }
        } else {
          const interventionSpeciesData = await this.drizzleService.db
            .select()
            .from(interventionSpecies)
            .where(and(
              eq(interventionSpecies.interventionId, existingParent[0].id),
              eq(interventionSpecies.scientificSpeciesId, tranformedSpecies[0].scientificSpeciesId),
              isNull(interventionSpecies.deletedAt),
            ))
            .limit(1);
          if (!interventionSpeciesData || interventionSpeciesData.length === 0) {
            throw new BadRequestException('The species of this tree is not in its planting record');
          } else {
            sampleSpeciesData.id = interventionSpeciesData[0].id
            sampleSpeciesData.name = interventionSpeciesData[0].speciesName || ''
            sampleSpeciesData.isUnknown = false
          }
        }
        const latlongDetails = this.extractLatLngFromPoint(createInterventionDto.geometry)
        if (!latlongDetails.latitude || !latlongDetails.longitude) {
          throw new BadRequestException('Location issue');
        }

        const payload = {
          hid: generateParentHID(),
          uid: repeatUid ?? generateUid('tree'),
          interventionId: existingParent[0].id,
          interventionSpeciesId: sampleSpeciesData.id,
          speciesName: sampleSpeciesData.name,
          isUnknown: sampleSpeciesData.isUnknown,
          createdById: membership.userId,
          tag: createInterventionDto.tag,
          treeType: 'sample' as 'sample',
          altitude: null,
          image: null,
          accuracy: readTreeLocationAccuracy(createInterventionDto.metadata),
          location: locationValue,
          latitude: latlongDetails.latitude,
          longitude: latlongDetails.longitude,
          originalGeometry,
          height: createInterventionDto.measurements.height,
          width: createInterventionDto.measurements.width,
          plantingDate: new Date(createInterventionDto.interventionStartDate),
          metadata: createInterventionDto.metadata || null,
        }
        const sampleTree = await this.drizzleService.db.transaction(async (tx) => {
          const [inserted] = await tx
            .insert(tree)
            .values(payload)
            .onConflictDoNothing({ target: tree.uid })
            .returning({ id: tree.id, uid: tree.uid, hid: tree.hid });
          if (!inserted) return null;
          await tx.insert(treeRecord).values({
            uid: generateUid('treerec'),
            treeId: inserted.id,
            recordedById: membership.userId,
            recordType: 'planting',
            recordedAt: cappedAtNow(payload.plantingDate),
            height: createInterventionDto.measurements?.height ?? null,
            width: createInterventionDto.measurements?.width ?? null,
          });
          return { id: inserted.uid, hid: inserted.hid };
        });
        // Nothing inserted: the same tree arrived twice at once and the other
        // request won.
        const result = sampleTree ?? await this.findTreeByUid(payload.uid);
        if (!result) throw new Error('Failed to save the sample tree');
        return result;
      }
      // Idempotency check: if client sent a stable local ID, use it to deduplicate.
      // This is the fast path for sequential retries (first request already finished).
      // Concurrent retries are handled by onConflictDoNothing on the insert below.
      if (createInterventionDto.clientId) {
        const existing = await this.drizzleService.db
          .select()
          .from(intervention)
          .where(eq(intervention.idempotencyKey, createInterventionDto.clientId))
          .limit(1);
        if (existing.length > 0) {
          return this.buildExistingInterventionResult(existing[0]);
        }
      }

      const uid = generateUid('inv');

      // Check if project requires approval for mobile-created interventions
      const [projectData] = await this.drizzleService.db
        .select({
          approvalBoardEnabled: project.approvalBoardEnabled,
          approvalSettings: project.approvalSettings,
        })
        .from(project)
        .where(eq(project.id, membership.projectId))
        .limit(1);
      const now = new Date();

      const interventionData: any = {
        uid: uid,
        hid: newHID,
        userId: membership.userId,
        projectId: membership.projectId,
        siteId: siteId || null,
        idempotencyKey: createInterventionDto.clientId || generateUid('idem'),
        type: createInterventionDto.type,
        status: 'completed',
        registrationDate: new Date(),
        interventionStartDate: new Date(createInterventionDto.interventionStartDate),
        interventionEndDate: new Date(createInterventionDto.interventionEndDate),
        location: locationValue,
        originalGeometry,
        captureMode: createInterventionDto.captureMode,
        captureStatus: CaptureStatus.COMPLETE,
        deviceLocation: createInterventionDto.deviceLocation,
        totalSampleTreeCount: createInterventionDto.sampleTreeCount || 0,
        metadata: createInterventionDto.metadata || null,
        totalTreeCount: createInterventionDto.type === 'single-tree-registration' ? 1 : totalCount,
        flag: flag,
        flagReason: flagReason,
        source: 'mobile',
        ...(interventionRequiresApproval(projectData, 'mobile') && {
          reviewStatus: 'pending',
          submittedAt: now,
        }),
      }
      // All or nothing. Saved one by one, a fault in between left a record
      // without its species or its tree, and the repeat check above would then
      // report it as done.
      const created = await this.drizzleService.db.transaction(async (tx) => {
        const [saved] = await tx
          .insert(intervention)
          .values(interventionData)
          .onConflictDoNothing({ target: intervention.idempotencyKey })
          .returning();
        // A concurrent request won the race on the same idempotencyKey.
        if (!saved) return null;

        let interventionSpeciesData: any[] = [];
        if (tranformedSpecies.length > 0) {
          interventionSpeciesData = await tx
            .insert(interventionSpecies)
            .values(tranformedSpecies.map(el => ({ ...el, interventionId: saved.id })))
            .returning();
        }

        const singleTreeResult: { id: string | null, hid: string | null } = { id: null, hid: null };

        if (createInterventionDto.type === 'single-tree-registration') {
          const latlongDetails = this.extractLatLngFromPoint(createInterventionDto.geometry)
          if (!latlongDetails.latitude || !latlongDetails.longitude) {
            throw new BadRequestException('Location issue');
          }
          if (!interventionSpeciesData[0]) {
            throw new BadRequestException('A single tree needs a species');
          }
          const [savedTree] = await tx
            .insert(tree)
            .values({
              hid: generateParentHID(),
              uid: generateUid('tree'),
              interventionId: saved.id,
              interventionSpeciesId: interventionSpeciesData[0].id,
              speciesName: interventionSpeciesData[0].speciesName,
              isUnknown: interventionSpeciesData[0].isUnknown,
              createdById: membership.userId,
              tag: createInterventionDto.tag,
              treeType: 'single' as const,
              altitude: null,
              image: null,
              accuracy: readTreeLocationAccuracy(createInterventionDto.metadata),
              location: locationValue as any,
              originalGeometry,
              plantingDate: new Date(createInterventionDto.interventionStartDate),
              latitude: latlongDetails.latitude,
              longitude: latlongDetails.longitude,
              height: createInterventionDto.measurements.height,
              width: createInterventionDto.measurements.width,
            })
            .returning();
          singleTreeResult.id = savedTree.uid;
          singleTreeResult.hid = savedTree.hid;
          await tx.insert(treeRecord).values({
            uid: generateUid('treerec'),
            treeId: savedTree.id,
            recordedById: membership.userId,
            recordType: 'planting',
            recordedAt: cappedAtNow(interventionData.interventionStartDate),
            height: createInterventionDto.measurements?.height ?? null,
            width: createInterventionDto.measurements?.width ?? null,
          });
        }

        return { id: saved.uid, hid: saved.hid, singleTreeResult };
      });
      if (created) return created;

      const [existing] = await this.drizzleService.db
        .select()
        .from(intervention)
        .where(eq(intervention.idempotencyKey, interventionData.idempotencyKey))
        .limit(1);
      if (!existing) throw new Error('Failed to create intervention');
      return this.buildExistingInterventionResult(existing);
    } catch (error) {
      throw toSyncException(error, 'Failed to create intervention');
    }
  }

  async doRemeasurement(
    remeasurementDTO: RemeasurementDto,
    membership: number
  ): Promise<any> {
    try {
      this.validateRemeasurementDto(remeasurementDTO);

      // Resolve tree + owning intervention's projectId.
      // The id may be a tree UID, or an intervention UID for single-tree
      // interventions (mobile sends the intervention uid as the tree id).
      // Intervention UIDs are not always 'inv_'-prefixed (web bulk uploads
      // keep the client-provided id), so try tree first, then intervention.
      let [treeRow] = await this.drizzleService.db
        .select({ tree, projectId: intervention.projectId, siteId: intervention.siteId })
        .from(tree)
        .innerJoin(intervention, eq(tree.interventionId, intervention.id))
        .where(eq(tree.uid, remeasurementDTO.tree))
        .limit(1);

      if (!treeRow) {
        [treeRow] = await this.drizzleService.db
          .select({ tree, projectId: intervention.projectId, siteId: intervention.siteId })
          .from(tree)
          .innerJoin(intervention, eq(tree.interventionId, intervention.id))
          .where(eq(intervention.uid, remeasurementDTO.tree))
          .limit(1);
      }

      if (!treeRow) {
        throw new NotFoundException('Tree not found');
      }

      await this.authzService.assertCanWriteRecord(membership, treeRow.projectId, treeRow.siteId ?? null);

      const currentTree = treeRow.tree;

      // Generate UID for tree record
      const treeRecordUid = generateUid('treerec');

      if (remeasurementDTO.type === 'measurement') {
        return await this.handleMeasurementRecord(
          currentTree,
          remeasurementDTO,
          membership,
          treeRecordUid
        );
      } else if (remeasurementDTO.type === 'status') {
        return await this.handleStatusRecord(
          currentTree,
          remeasurementDTO,
          membership,
          treeRecordUid
        );
      }

      throw new BadRequestException('Invalid remeasurement type');
    } catch (error) {
      throw toSyncException(error, 'Failed to process remeasurement');
    }
  }

  private async handleMeasurementRecord(
    currentTree: any,
    remeasurementDTO: RemeasurementDto,
    membership: number,
    treeRecordUid: string
  ) {
    return await this.drizzleService.db.transaction(async (tx) => {
      const { now, visits, clientIds } = await lockTreeHistory(tx, currentTree.id);
      if (clientIds.has(remeasurementDTO.clientId!)) return VISIT_ALREADY_SAVED;
      const recordedAt = visitDate(remeasurementDTO.eventDate, now);

      // Create tree record for measurement
      const newTreeRecord = {
        uid: treeRecordUid,
        treeId: currentTree.id,
        recordedById: membership,
        recordType: 'measurement' as const,
        recordedAt: recordedAt,
        height: remeasurementDTO.height !== undefined ? remeasurementDTO.height : null,
        width: remeasurementDTO.width !== undefined ? remeasurementDTO.width : null,
        metadata: visitMetadata(remeasurementDTO),
        image: remeasurementDTO.imageFilename || null,
      };

      // Insert tree record
      const insertedRecord = await tx
        .insert(treeRecord)
        .values(newTreeRecord)
        .returning();

      // Create image record if image filename is provided
      if (remeasurementDTO.imageFilename) {
        await tx.insert(image).values({
          uid: generateUid('img'),
          entityId: currentTree.id,
          entityType: 'tree' as const,
          type: 'record' as const, // Image type for remeasurement records
          filename: remeasurementDTO.imageFilename,
          mimeType: 'image/jpg',
          deviceType: 'mobile' as const,
          uploadedById: membership,
          isPrimary: false,
        });
      }

      // Update tree table with new measurements
      const treeUpdateData: any = {
        updatedAt: new Date(),
        lastMeasurementDate: latestVisit(recordedAt),
        remeasured: true,
      };

      const newest = newestValues(newTreeRecord, visits);
      if (newest.height) {
        treeUpdateData.height = remeasurementDTO.height;
      }
      if (newest.width) {
        treeUpdateData.width = remeasurementDTO.width;
      }

      // Update tree's image to show the latest image if provided
      if (newest.image) {
        treeUpdateData.image = remeasurementDTO.imageFilename;
      }

      const updatedTree = await tx
        .update(tree)
        .set(treeUpdateData)
        .where(eq(tree.id, currentTree.id))
        .returning();

      return {
        success: true,
        message: 'Tree measurement recorded successfully',
        treeRecord: insertedRecord[0],
        updatedTree: updatedTree[0],
      };
    });
  }

  private async handleStatusRecord(
    currentTree: any,
    remeasurementDTO: RemeasurementDto,
    membership: number,
    treeRecordUid: string
  ) {
    return await this.drizzleService.db.transaction(async (tx) => {
      const { now, visits, clientIds, status: previousStatus } = await lockTreeHistory(tx, currentTree.id);
      if (clientIds.has(remeasurementDTO.clientId!)) return VISIT_ALREADY_SAVED;
      const recordedAt = visitDate(remeasurementDTO.eventDate, now);

      // Determine record type based on status
      // Use 'death' record type if status is 'dead', otherwise use 'status_change'
      const recordType = remeasurementDTO.status === 'dead'
        ? ('death' as const)
        : ('status_change' as const);

      // Create tree record for status change
      const newTreeRecord = {
        uid: treeRecordUid,
        treeId: currentTree.id,
        recordedById: membership,
        recordType: recordType,
        recordedAt: recordedAt,
        previousStatus,
        newStatus: remeasurementDTO.status,
        statusReason: remeasurementDTO.statusReason || null,
        metadata: visitMetadata(remeasurementDTO),
        image: remeasurementDTO.imageFilename || null,
      };

      // Insert tree record
      const insertedRecord = await tx
        .insert(treeRecord)
        .values(newTreeRecord)
        .returning();

      // Create image record if image filename is provided
      if (remeasurementDTO.imageFilename) {
        await tx.insert(image).values({
          uid: generateUid('img'),
          entityId: currentTree.id,
          entityType: 'tree' as const,
          type: 'record' as const, // Image type for remeasurement records
          filename: remeasurementDTO.imageFilename,
          mimeType: 'image/jpg',
          deviceType: 'mobile' as const,
          uploadedById: membership,
          isPrimary: false,
        });
      }

      // Update tree table with new status
      const newest = newestValues({ ...newTreeRecord, height: null, width: null }, visits);
      const treeUpdateData: any = {
        updatedAt: new Date(),
      };
      if (newest.status) {
        treeUpdateData.status = remeasurementDTO.status;
        treeUpdateData.statusReason = remeasurementDTO.statusReason || null;
        treeUpdateData.statusChangedAt = recordedAt;
      }

      // Update tree's image to show the latest image if provided
      if (newest.image) {
        treeUpdateData.image = remeasurementDTO.imageFilename;
      }

      const updatedTree = await tx
        .update(tree)
        .set(treeUpdateData)
        .where(eq(tree.id, currentTree.id))
        .returning();

      return {
        success: true,
        message: newest.status
          ? `Tree status updated to ${remeasurementDTO.status} successfully`
          : 'Visit saved. The tree keeps its status, because a newer visit is already in',
        treeRecord: insertedRecord[0],
        updatedTree: updatedTree[0],
      };
    });
  }

  async markTreeAsDead(
    treeUid: string,
    userId: number,
    statusReason?: string,
    metadata?: any
  ): Promise<any> {
    try {
      if (!treeUid) {
        throw new BadRequestException('Tree UID is required');
      }

      const remeasurementDTO: RemeasurementDto = {
        tree: treeUid,
        type: 'status',
        status: 'dead',
        statusReason: statusReason || 'Tree marked as dead',
        metadata: metadata || null,
      };

      return await this.doRemeasurement(remeasurementDTO, userId);
    } catch (error) {
      throw toSyncException(error, 'Failed to mark tree as dead');
    }
  }

  private validateRemeasurementDto(dto: RemeasurementDto): void {
    if (!dto.tree) {
      throw new BadRequestException('Tree UID is required');
    }

    if (!dto.type || !['measurement', 'status'].includes(dto.type)) {
      throw new BadRequestException('Type must be either "measurement" or "status"');
    }

    if (dto.type === 'measurement') {
      // Validate measurement data
      if (dto.height === undefined && dto.width === undefined) {
        throw new BadRequestException('At least height or width must be provided for measurement');
      }

      if (dto.height !== undefined) {
        if (typeof dto.height !== 'number' || dto.height < 0) {
          throw new BadRequestException('Height must be a positive number');
        }
        if (dto.height > 1000) { // Reasonable upper limit for tree height in meters
          throw new BadRequestException('Height seems unreasonably large (max 1000m)');
        }
      }

      if (dto.width !== undefined) {
        if (typeof dto.width !== 'number' || dto.width < 0) {
          throw new BadRequestException('Width must be a positive number');
        }
        if (dto.width > 100) { // Reasonable upper limit for tree width in meters
          throw new BadRequestException('Width seems unreasonably large (max 100m)');
        }
      }
    }

    if (dto.type === 'status') {
      // Validate status data
      if (!dto.status) {
        throw new BadRequestException('Status is required for status type');
      }

      const validStatuses = ['dead', 'alive', 'unknown', 'removed', 'sick'];
      if (!validStatuses.includes(dto.status)) {
        throw new BadRequestException(`Status must be one of: ${validStatuses.join(', ')}`);
      }

      if (dto.status === 'dead' && !dto.statusReason) {
        throw new BadRequestException('Status reason is required when marking tree as dead');
      }
    }

    // Validate eventDate if provided
    if (dto.eventDate) {
      const eventDate = new Date(dto.eventDate);
      if (isNaN(eventDate.getTime())) {
        throw new BadRequestException('Invalid event date format');
      }
      // A date ahead of our clock is not refused. visitDate() stores it as now:
      // the app would park the visit as "Fix Required", and nobody can fix a date.
    }
  }



  async getProjectIntervention(mid: number, page, pageSize): Promise<any> {
    const parsedPage = parseInt(page, 10) || 1;
    const parsedPageSize = parseInt(pageSize, 10) || 4;
    const skip = (parsedPage - 1) * parsedPageSize;

    // Step 1: pick the exact set of interventions for this page.
    // We paginate over DISTINCT interventions, not the joined rows. The detail
    // query below left-joins trees and species (one-to-many), so paging it
    // directly would apply limit/offset to multiplied rows and could skip or
    // duplicate interventions across pages. We also order by a unique tiebreaker
    // (uid) on top of createdAt so the order is fully deterministic; otherwise
    // interventions sharing a createdAt can shuffle between pages and never get
    // fetched.
    const pageRows = await this.drizzleService.db
      .selectDistinct({
        id: intervention.id,
        createdAt: intervention.createdAt,
        uid: intervention.uid,
      })
      .from(intervention)
      .innerJoin(project, eq(intervention.projectId, project.id))
      .innerJoin(
        projectMember,
        and(
          eq(projectMember.projectId, project.id),
          eq(projectMember.userId, mid),
          eq(projectMember.status, 'active'),
          isNull(projectMember.deletedAt)
        )
      )
      .leftJoin(site, eq(intervention.siteId, site.id))
      .where(
        and(
          isNull(intervention.deletedAt),
          eq(project.isActive, true),
          isNull(project.deletedAt),
          or(
            inArray(projectMember.siteAccess, ['all_sites', 'read_only']),
            isNull(intervention.siteId),
            and(
              eq(projectMember.siteAccess, 'limited_access'),
              sql`${site.uid} = ANY(${projectMember.restrictedSites})`
            )
          )
        )
      )
      .orderBy(desc(intervention.createdAt), desc(intervention.uid))
      .limit(parsedPageSize)
      .offset(skip);

    const pageIds = pageRows.map((r) => r.id);
    if (pageIds.length === 0) {
      return { items: [] };
    }

    // Step 2: fetch full detail for just those interventions.
    const interventions = await this.drizzleService.db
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
        intervention_device_location: intervention.deviceLocation,
        intervention_created_at: intervention.createdAt,
        intervention_updated_at: intervention.updatedAt,
        intervention_status: intervention.status,
        project_uid: project.uid,
        site_uid: site.uid,
        tree_uid: tree.uid,
        tree_hid: tree.hid,
        tree_tag: tree.tag,
        tree_image: tree.image,
        tree_planting_date: tree.plantingDate,
        tree_current_height: tree.height,
        tree_current_width: tree.width,
        tree_metadata: {},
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
      // Only interventions in projects the user is an active member of
      .innerJoin(
        projectMember,
        and(
          eq(projectMember.projectId, project.id),
          eq(projectMember.userId, mid),
          eq(projectMember.status, 'active'),
          isNull(projectMember.deletedAt)
        )
      )
      .leftJoin(site, eq(intervention.siteId, site.id))
      .leftJoin(
        interventionSpecies,
        and(
          eq(interventionSpecies.interventionId, intervention.id),
          isNull(interventionSpecies.deletedAt)
        )
      )
      .leftJoin(
        tree,
        and(
          eq(tree.interventionId, intervention.id),
          eq(tree.treeType, 'single'), // Only join single trees for main intervention
          isNull(tree.deletedAt)
        )
      )
      .leftJoin(
        scientificSpecies,
        eq(interventionSpecies.scientificSpeciesId, scientificSpecies.id)
      )
      // Access was already enforced in step 1; here we only fetch detail for the
      // interventions chosen for this page, keeping the same deterministic order.
      .where(inArray(intervention.id, pageIds))
      .orderBy(desc(intervention.createdAt), desc(intervention.uid));

    const items: InterventionResponseItem[] = [];
    // The left joins above can return several rows per intervention (one per
    // species/tree). Build one item per intervention; the row-level helpers only
    // read single-tree fields and the full species list comes from
    // getPlantedSpecies, so the first row per intervention is enough.
    const seenInterventions = new Set<string>();

    for (const row of interventions) {
      if (seenInterventions.has(row.intervention_uid)) {
        continue;
      }
      seenInterventions.add(row.intervention_uid);
      // Get planted species for this intervention
      const plantedSpeciesData = await this.getPlantedSpecies(row.intervention_uid);
      // Get sample interventions for multi-tree and enrichment-planting
      const sampleInterventions = await this.getSampleInterventions(
        row.intervention_uid,
        row.intervention_type,
        row.intervention_metadata
      );

      const item: InterventionResponseItem = {
        nextMeasurementDate: null,
        hid: row.intervention_hid,
        metadata: row.intervention_metadata || {},
        scientificName: this.getScientificName(row),
        sampleInterventions,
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
        coordinates: this.getPrivateCoords(row),
        scientificSpecies: this.getScientificSpeciesUid(row),
        history: [], // Always empty array
        plantProject: row.project_uid,
        plantedSpecies: plantedSpeciesData,
        originalGeometry: row.intervention_original_geometry,
        captureMode: row.intervention_capture_mode,
        geometry: row.intervention_original_geometry, // Same as originalGeometry
        lastMeasurementDate: null,
        captureStatus: row.intervention_capture_status,
        isPlanning: row.intervention_status === 'planning',
        deviceLocation: row.intervention_device_location,
        status: null,
        updatedAt: this.formatDate(row.intervention_updated_at),
        editedAt: this.formatDate(row.intervention_updated_at),
      };

      items.push(item);
    }

    return { items };
  }

  async getSingleIntervention(interventionUid: string, userId: number): Promise<InterventionResponseItem | null> {
    const interventions = await this.drizzleService.db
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
        intervention_device_location: intervention.deviceLocation,
        intervention_created_at: intervention.createdAt,
        intervention_updated_at: intervention.updatedAt,
        intervention_status: intervention.status,
        project_uid: project.uid,
        site_uid: site.uid,
        tree_uid: tree.uid,
        tree_hid: tree.hid,
        tree_tag: tree.tag,
        tree_image: tree.image,
        tree_planting_date: tree.plantingDate,
        tree_current_height: tree.height,
        tree_current_width: tree.width,
        tree_metadata: {},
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
          isNull(interventionSpecies.deletedAt)
        )
      )
      .leftJoin(
        tree,
        and(
          eq(tree.interventionId, intervention.id),
          eq(tree.treeType, 'single'),
          isNull(tree.deletedAt)
        )
      )
      .leftJoin(
        scientificSpecies,
        eq(interventionSpecies.scientificSpeciesId, scientificSpecies.id)
      )
      .where(
        and(
          eq(intervention.uid, interventionUid),
          eq(intervention.userId, userId),
          isNull(intervention.deletedAt)
        )
      )
      .limit(1);

    if (interventions.length === 0) {
      return null;
    }

    const row = interventions[0];

    // Get planted species for this intervention
    const plantedSpeciesData = await this.getPlantedSpecies(row.intervention_uid);
    // Get sample interventions for multi-tree and enrichment-planting
    const sampleInterventions = await this.getSampleInterventions(
      row.intervention_uid,
      row.intervention_type,
      row.intervention_metadata
    );

    const item: InterventionResponseItem = {
      nextMeasurementDate: null,
      hid: row.intervention_hid,
      metadata: row.intervention_metadata || {},
      scientificName: this.getScientificName(row),
      sampleInterventions,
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
      coordinates: this.getPrivateCoords(row),
      scientificSpecies: this.getScientificSpeciesUid(row),
      isPlanning: row.intervention_status === 'planning',
      history: [],
      plantProject: row.project_uid,
      plantedSpecies: plantedSpeciesData,
      originalGeometry: row.intervention_original_geometry,
      captureMode: row.intervention_capture_mode,
      geometry: row.intervention_original_geometry,
      lastMeasurementDate: null,
      captureStatus: row.intervention_capture_status,
      deviceLocation: row.intervention_device_location,
      status: null,
      updatedAt: this.formatDate(row.intervention_updated_at),
      editedAt: this.formatDate(row.intervention_updated_at),
    };

    return item;
  }

  private async getPlantedSpecies(interventionUid: string): Promise<PlantedSpecies[]> {
    const species = await this.drizzleService.db
      .select({
        uid: interventionSpecies.uid,
        species_name: interventionSpecies.speciesName,
        is_unknown: interventionSpecies.isUnknown,
        species_count: interventionSpecies.speciesCount,
        created_at: interventionSpecies.createdAt,
        updated_at: interventionSpecies.updatedAt,
        scientific_species_uid: scientificSpecies.uid,
        scientific_name: scientificSpecies.scientificName,
      })
      .from(interventionSpecies)
      .innerJoin(intervention, eq(interventionSpecies.interventionId, intervention.id))
      .leftJoin(scientificSpecies, eq(interventionSpecies.scientificSpeciesId, scientificSpecies.id))
      .where(
        and(
          eq(intervention.uid, interventionUid),
          isNull(interventionSpecies.deletedAt)
        )
      );

    return species.map(s => ({
      scientificName: s.scientific_name,
      created: this.formatDate(s.created_at),
      otherSpecies: s.is_unknown ? 'Unknown' : null,
      scientificSpecies: s.scientific_species_uid,
      treeCount: s.species_count,
      id: s.uid,
      updated: this.formatDate(s.updated_at),
    }));
  }

  private async getSampleInterventions(
    interventionUid: string,
    interventionType: string,
    parentMetadata: any
  ): Promise<SampleIntervention[]> {
    // Only return sample interventions for multi-tree-registration and enrichment-planting
    if (!['multi-tree-registration', 'enrichment-planting'].includes(interventionType)) {
      return [];
    }

    const sampleTrees = await this.drizzleService.db
      .select({
        tree_uid: tree.uid,
        tree_hid: tree.hid,
        tree_tag: tree.tag,
        tree_current_height: tree.height,
        tree_current_width: tree.width,
        tree_planting_date: tree.plantingDate,
        tree_original_geometry: tree.originalGeometry,
        tree_created_at: tree.createdAt,
        tree_image: tree.image,
        intervention_uid: intervention.uid,
        intervention_start_date: intervention.interventionStartDate,
        intervention_end_date: intervention.interventionEndDate,
        intervention_registration_date: intervention.registrationDate,
        intervention_idempotency_key: intervention.idempotencyKey,
        intervention_capture_mode: intervention.captureMode,
        intervention_capture_status: intervention.captureStatus,
        intervention_device_location: intervention.deviceLocation,

        project_uid: project.uid,
        site_uid: site.uid,

        intervention_species_uid: interventionSpecies.uid,
        intervention_species_is_unknown: interventionSpecies.isUnknown,
        intervention_species_species_name: interventionSpecies.speciesName,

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
          eq(intervention.uid, interventionUid),
          eq(tree.treeType, 'sample'), // Only sample trees
          isNull(tree.deletedAt)
        )
      );

    return sampleTrees.map(row => ({
      nextMeasurementDate: null,
      parent: interventionUid,
      hid: row.tree_hid,
      metadata: parentMetadata || {}, // Use parent intervention's metadata
      scientificName: row.scientific_species_scientific_name,
      sampleInterventions: [], // Always empty for sample interventions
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
      coordinates: [{ image: row.tree_image }], // Always empty
      scientificSpecies: row.scientific_species_uid,
      history: [], // Always empty
      plantProject: row.project_uid,
      plantedSpecies: [], // Always empty for sample interventions
      originalGeometry: row.tree_original_geometry,
      captureMode: row.intervention_capture_mode,
      geometry: row.tree_original_geometry, // Same as originalGeometry
      lastMeasurementDate: null, // Using planting date as last measurement
      captureStatus: row.intervention_capture_status,
      deviceLocation: row.intervention_device_location,
      status: null,
    }));
  }




  private getScientificName(row: any): string | null {
    if (row.intervention_type === 'single-tree-registration') {
      return row.scientific_species_scientific_name || null;
    }
    return null;
  }

  private getOtherSpecies(row: any): string | null {
    if (row.intervention_type === 'single-tree-registration') {
      return row.intervention_species_is_unknown ? 'Unknown' : null;
    }
    return null;
  }

  private getTag(row: any): string | null {
    if (row.intervention_type === 'single-tree-registration') {
      return row.tree_tag || null;
    }
    return null;
  }

  private getPlantDate(row: any): string | null {
    if (row.intervention_type === 'single-tree-registration') {
      return this.formatDate(row.intervention_start_date);
    }
    return null;
  }

  private getMeasurements(row: any): { width: number; height: number } | null {
    if (row.intervention_type === 'single-tree-registration') {
      return {
        width: row.tree_current_width || 0,
        height: row.tree_current_height || 0,
      };
    }
    return null;
  }

  private getPrivateCoords(row: any): [{ image: string }] {
    if (row.intervention_type === 'single-tree-registration') {
      return [{ image: row.tree_image }]
    }
    return [{ image: '' }];
  }

  private getScientificSpeciesUid(row: any): string | null {
    if (row.intervention_type === 'single-tree-registration') {
      return row.scientific_species_uid || null;
    }
    return null;
  }

  private formatDate(date: Date | string | null): string {
    if (!date) return '';
    const d = new Date(date);
    return d.toISOString().slice(0, 19).replace('T', ' ');
  }


  transformSpecies = async (d: any) => {
    try {
      const finalData: any = []
      if (d.type === 'single-tree-registration' || d.type === 'sample-tree-registration') {
        finalData.push({
          uid: generateUid('invspc'),
          scientificSpeciesId: null,
          scientificSpeciesUid: d.scientificSpecies || null,
          speciesName: 'Unknown',
          isUnknown: !Boolean(d.scientificSpecies),
          speciesCount: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
      }

      if (d.plantedSpecies) {
        d.plantedSpecies.forEach(el => {
          if (el.scientificSpecies) {
            finalData.push({
              uid: generateUid('invspc'),
              scientificSpeciesId: null,
              scientificSpeciesUid: el.scientificSpecies || null,
              speciesName: 'Unknown',
              isUnknown: false,
              speciesCount: el.treeCount || 0,
            })
          } else {
            finalData.push({
              uid: generateUid('invspc'),
              scientificSpeciesId: null,
              scientificSpeciesUid: null,
              speciesName: 'Unknown',
              isUnknown: true,
              speciesCount: el.treeCount || 0,
            })
          }
        })
      }

      // Use Promise.all with map instead of forEach for async operations
      const finalSpeciesArray = await Promise.all(
        finalData.map(async (element) => {
          if (!element.isUnknown) {
            const scientificSpeciesExists = await this.drizzleService.db
              .select()
              .from(scientificSpecies)
              .where(eq(scientificSpecies.uid, element.scientificSpeciesUid))
              .limit(1);

            if (scientificSpeciesExists.length === 0) {
              return {
                ...element,
                scientificSpeciesId: null,
                speciesName: 'Unknown',
                isUnknown: true,
              }
            } else {
              return {
                ...element,
                scientificSpeciesId: scientificSpeciesExists[0].id,
                speciesName: scientificSpeciesExists[0].scientificName,
                isUnknown: false,
              }
            }
          } else {
            return element
          }
        })
      );

      return finalSpeciesArray
    } catch (error) {
      // Never "no species" for a fault of ours: the record would be saved
      // without them.
      if (isTemporaryDbError(error)) throw error;
      console.error('Error in transformSpecies:', error);
      return []
    }
  }



  async getFavoriteSpeciesInProject(
    projectId: number
  ): Promise<any[]> {
    try {
      const favoriteSpecies = await this.drizzleService.db
        .select({
          projectSpecies: projectSpecies,
          scientificSpecies: scientificSpecies,
        })
        .from(projectSpecies)
        .leftJoin(
          scientificSpecies,
          eq(projectSpecies.scientificSpeciesId, scientificSpecies.id)
        )
        .where(
          and(
            eq(projectSpecies.projectId, projectId),
            eq(projectSpecies.favourite, true),
            eq(projectSpecies.isDisabled, false),
            isNull(projectSpecies.deletedAt),
          )
        )

      const response: any[] = favoriteSpecies.map(record => ({
        scientificSpecies: record.scientificSpecies?.uid,
        scientificName: record.projectSpecies.speciesName,
        aliases: record.projectSpecies.commonName,
        image: record.projectSpecies.image,
        description: record.projectSpecies.notes,
        id: record.projectSpecies.uid,
        favourite: record.projectSpecies.favourite,
        isDisabled: record.projectSpecies.isDisabled,
        metadata: record.projectSpecies.metadata,
        createdAt: record.projectSpecies.createdAt,
        updatedAt: record.projectSpecies.updatedAt,
      }))

      return response;

    } catch (error) {
      console.error('Error fetching favorite species:', error);

      // Re-throw validation errors as-is
      if (error.message.includes('not found') ||
        error.message.includes('does not have access')) {
        throw error;
      }

      throw new Error('Failed to fetch favorite species');
    }
  }

  async createFeedback(dto: CreateFeedbackDto, userId: number) {
    const uid = generateUid('feed');
    const [result] = await this.drizzleService.db.insert(feedback).values({
      uid,
      userId,
      type: dto.type,
      description: dto.message,
      locale: dto.locale,
      appVersion: dto.appVersion,
      deviceInfo: dto.deviceInfo,
      metadata: dto.metadata,
      image: dto.image || null,
    }).returning();
    return result;
  }

  async getUserFeedback(userId: number) {
    return this.drizzleService.db
      .select()
      .from(feedback)
      .where(and(eq(feedback.userId, userId), isNull(feedback.deletedAt)))
      .orderBy(desc(feedback.createdAt));
  }

}

