import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { and, eq, desc, sql } from 'drizzle-orm';
import { site, siteLandmark, user } from '../database/schema';
import { DrizzleService } from '../database/drizzle.service';
import { generateUid } from '../util/uidGenerator';
import { notDeleted } from '../database/soft-delete';
import { siteReadFilter } from '../common/site-access';
import { ProjectGuardResponse } from '../projects/projects.service';
import {
  CreateLandmarkDto,
  UpdateLandmarkDto,
  LandmarkType,
  LandmarkGeometry,
} from './dto/landmark.dto';

export interface LandmarkResponse {
  uid: string;
  type: LandmarkType;
  name: string;
  description: string | null;
  otherLabel: string | null;
  location: LandmarkGeometry;
  image: string | null;
  isPrivate: boolean;
  siteUid: string | null;
  siteName: string | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class LandmarksService {
  constructor(private readonly drizzleService: DrizzleService) { }

  private landmarkSelection() {
    return {
      uid: siteLandmark.uid,
      type: siteLandmark.type,
      name: siteLandmark.name,
      description: siteLandmark.description,
      otherLabel: siteLandmark.otherLabel,
      location: sql<LandmarkGeometry>`ST_AsGeoJSON(${siteLandmark.location})::json`,
      image: siteLandmark.image,
      isPrivate: siteLandmark.isPrivate,
      siteUid: site.uid,
      siteName: site.name,
      createdByName: user.displayName,
      createdAt: siteLandmark.createdAt,
      updatedAt: siteLandmark.updatedAt,
    };
  }

  // A member limited to some sites sees only the landmarks on those sites; one
  // outside every site follows the same rule as any other record without a site
  // (see common/site-access.ts).
  async getLandmarks(membership: ProjectGuardResponse): Promise<LandmarkResponse[]> {
    return this.drizzleService.db
      .select(this.landmarkSelection())
      .from(siteLandmark)
      .leftJoin(site, eq(siteLandmark.siteId, site.id))
      .leftJoin(user, eq(siteLandmark.createdById, user.id))
      .where(
        and(
          eq(siteLandmark.projectId, membership.projectId),
          notDeleted(siteLandmark.deletedAt),
          siteReadFilter(membership),
        ),
      )
      .orderBy(desc(siteLandmark.createdAt));
  }

  async getLandmarkByUid(projectId: number, landmarkUid: string): Promise<LandmarkResponse> {
    const [landmark] = await this.drizzleService.db
      .select(this.landmarkSelection())
      .from(siteLandmark)
      .leftJoin(site, eq(siteLandmark.siteId, site.id))
      .leftJoin(user, eq(siteLandmark.createdById, user.id))
      .where(
        and(
          eq(siteLandmark.projectId, projectId),
          eq(siteLandmark.uid, landmarkUid),
          notDeleted(siteLandmark.deletedAt),
        ),
      )
      .limit(1);

    if (!landmark) {
      throw new NotFoundException('Landmark not found');
    }
    return landmark;
  }

  async createLandmark(
    membership: ProjectGuardResponse,
    dto: CreateLandmarkDto,
  ): Promise<LandmarkResponse> {
    await this.assertValidGeometry(dto.geometry);
    const siteId = await this.findContainingSiteId(membership.projectId, dto.geometry);

    const [created] = await this.drizzleService.db
      .insert(siteLandmark)
      .values({
        uid: generateUid('lmk'),
        projectId: membership.projectId,
        siteId,
        type: dto.type,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        otherLabel: dto.type === 'other' ? dto.otherLabel?.trim() : null,
        location: this.geometrySql(dto.geometry) as any,
        image: dto.image ?? null,
        isPrivate: dto.isPrivate ?? true,
        createdById: membership.userId,
      })
      .returning({ uid: siteLandmark.uid });

    return this.getLandmarkByUid(membership.projectId, created.uid);
  }

  async updateLandmark(
    projectId: number,
    landmarkUid: string,
    dto: UpdateLandmarkDto,
  ): Promise<LandmarkResponse> {
    const [existing] = await this.drizzleService.db
      .select({ id: siteLandmark.id, type: siteLandmark.type, otherLabel: siteLandmark.otherLabel })
      .from(siteLandmark)
      .where(
        and(
          eq(siteLandmark.projectId, projectId),
          eq(siteLandmark.uid, landmarkUid),
          notDeleted(siteLandmark.deletedAt),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundException('Landmark not found');
    }

    const updateData: Record<string, unknown> = {};

    if (dto.name !== undefined) updateData.name = dto.name.trim();
    if (dto.description !== undefined) updateData.description = dto.description?.trim() || null;
    if (dto.image !== undefined) updateData.image = dto.image || null;
    if (dto.isPrivate !== undefined) updateData.isPrivate = dto.isPrivate;

    if (dto.type !== undefined) {
      updateData.type = dto.type;
      if (dto.type === 'other') {
        const label = dto.otherLabel?.trim() || existing.otherLabel;
        if (!label) {
          throw new BadRequestException("otherLabel is required when type is 'other'");
        }
        updateData.otherLabel = label;
      } else {
        updateData.otherLabel = null;
      }
    } else if (dto.otherLabel !== undefined && existing.type === 'other') {
      updateData.otherLabel = dto.otherLabel.trim();
    }

    if (dto.geometry !== undefined) {
      await this.assertValidGeometry(dto.geometry);
      updateData.location = this.geometrySql(dto.geometry);
      updateData.siteId = await this.findContainingSiteId(projectId, dto.geometry);
    }

    if (Object.keys(updateData).length > 0) {
      await this.drizzleService.db
        .update(siteLandmark)
        .set(updateData)
        .where(eq(siteLandmark.id, existing.id));
    }

    return this.getLandmarkByUid(projectId, landmarkUid);
  }

  async deleteLandmark(projectId: number, landmarkUid: string): Promise<{ message: string }> {
    const deleted = await this.drizzleService.db
      .update(siteLandmark)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(siteLandmark.projectId, projectId),
          eq(siteLandmark.uid, landmarkUid),
          notDeleted(siteLandmark.deletedAt),
        ),
      )
      .returning({ id: siteLandmark.id });

    if (deleted.length === 0) {
      throw new NotFoundException('Landmark not found');
    }
    return { message: 'Landmark deleted' };
  }

  /**
   * The GeoJSON is bound as one text parameter, never spliced into the SQL.
   * Its shape was already checked by the DTO (Point or closed Polygon).
   */
  private geometrySql(geometry: LandmarkGeometry) {
    // Force2D: the column is flat, and a GPS point may carry a height.
    return sql`ST_Force2D(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(geometry)}), 4326))`;
  }

  /**
   * The DTO checks the GeoJSON shape; PostGIS decides whether a polygon is
   * actually valid. Edges that cross each other (a bow tie) make area and
   * containment meaningless, so refuse them with a message a person can act on.
   */
  private async assertValidGeometry(geometry: LandmarkGeometry): Promise<void> {
    if (geometry.type !== 'Polygon') return;
    const result = await this.drizzleService.db.execute(
      sql`SELECT ST_IsValid(${this.geometrySql(geometry)}) AS valid, ST_Area(${this.geometrySql(geometry)}::geography) AS area`,
    );
    const row = result.rows[0] as { valid: boolean; area: number | string } | undefined;
    if (!row?.valid) {
      throw new BadRequestException('The area is not a valid shape: its edges cross each other');
    }
    if (!(Number(row.area) > 0)) {
      throw new BadRequestException('The area is too small to save');
    }
  }

  /**
   * The site whose polygon contains the landmark, or null when it sits
   * outside every site (a nursery beside the site is a normal case). For an
   * area the test point is ST_PointOnSurface, which is always inside the
   * polygon (a centroid is not, for an L or a ring shape); for a point it is
   * the point itself. When sites overlap, the earliest-created one wins so
   * the result is stable.
   */
  private async findContainingSiteId(
    projectId: number,
    geometry: LandmarkGeometry,
  ): Promise<number | null> {
    const [match] = await this.drizzleService.db
      .select({ id: site.id })
      .from(site)
      .where(
        and(
          eq(site.projectId, projectId),
          notDeleted(site.deletedAt),
          sql`${site.location} IS NOT NULL`,
          sql`ST_Contains(${site.location}::geometry, ST_PointOnSurface(${this.geometrySql(geometry)}))`,
        ),
      )
      .orderBy(site.createdAt)
      .limit(1);

    return match?.id ?? null;
  }
}
