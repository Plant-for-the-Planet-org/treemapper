import {
  IsString,
  IsOptional,
  IsIn,
  IsNotEmpty,
  MaxLength,
  IsBoolean,
  ValidateIf,
  IsObject,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { landmarkTypeEnum } from '../../database/schema';

// Single source of truth is the pg enum in the schema.
export const LANDMARK_TYPES = landmarkTypeEnum.enumValues;
export type LandmarkType = (typeof LANDMARK_TYPES)[number];

export type LandmarkGeometry = GeoJSON.Point | GeoJSON.Polygon;

// A drawn area is a handful of corners, not a surveyed boundary; the cap
// keeps one request from carrying an arbitrarily large shape.
export const MAX_LANDMARK_VERTICES = 500;

function isPosition(value: unknown): value is [number, number] {
  if (!Array.isArray(value) || value.length < 2) return false;
  const [lng, lat] = value;
  return (
    typeof lng === 'number' && typeof lat === 'number' &&
    Number.isFinite(lng) && Number.isFinite(lat) &&
    lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90
  );
}

/**
 * Checks the GeoJSON shape only: a Point, or a Polygon whose rings are
 * closed and long enough. Whether the polygon is valid (no crossing edges)
 * is left to PostGIS, which the service asks before writing.
 */
export function describeGeometryProblem(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'geometry must be a GeoJSON object';
  const g = value as { type?: unknown; coordinates?: unknown };
  if (g.type === 'Point') {
    return isPosition(g.coordinates) ? null : 'Point coordinates must be [longitude, latitude] in range';
  }
  if (g.type === 'Polygon') {
    const rings = g.coordinates;
    if (!Array.isArray(rings) || rings.length === 0) return 'Polygon needs at least one ring';
    let total = 0;
    for (const ring of rings) {
      if (!Array.isArray(ring) || ring.length < 4) return 'Each polygon ring needs at least 3 corners';
      if (!ring.every(isPosition)) return 'Polygon coordinates must be [longitude, latitude] in range';
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) return 'Each polygon ring must be closed';
      total += ring.length;
    }
    if (total > MAX_LANDMARK_VERTICES) return `A polygon can have at most ${MAX_LANDMARK_VERTICES} points`;
    return null;
  }
  return "geometry type must be 'Point' or 'Polygon'";
}

@ValidatorConstraint({ name: 'isLandmarkGeometry', async: false })
class IsLandmarkGeometry implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return describeGeometryProblem(value) === null;
  }
  defaultMessage(args: ValidationArguments) {
    return describeGeometryProblem(args.value) ?? 'invalid geometry';
  }
}

export class CreateLandmarkDto {
  @ApiProperty({ description: 'Landmark name', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({ description: 'Landmark type', enum: LANDMARK_TYPES })
  @IsIn([...LANDMARK_TYPES])
  type: LandmarkType;

  @ApiPropertyOptional({ description: 'Landmark description', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ description: "Label shown when type is 'other'", maxLength: 100 })
  @ValidateIf((o) => o.type === 'other')
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  otherLabel?: string;

  @ApiProperty({
    description: 'Where the landmark is: a GeoJSON Point, or a Polygon for an area (WGS84)',
    example: { type: 'Point', coordinates: [13.4, 52.5] },
  })
  @IsObject()
  @Validate(IsLandmarkGeometry)
  geometry: LandmarkGeometry;

  @ApiPropertyOptional({ description: 'Image key or URL' })
  @IsOptional()
  @IsString()
  image?: string;

  @ApiPropertyOptional({
    description: 'Private landmarks are never served to the public dashboard. Defaults to true.',
  })
  @IsOptional()
  @IsBoolean()
  isPrivate?: boolean;
}

// These columns cannot be empty, so a field may be left out but not sent as
// null, which @IsOptional would let through to the database.
const isSent = (_: unknown, value: unknown) => value !== undefined;

export class UpdateLandmarkDto {
  @ApiPropertyOptional({ description: 'Landmark name', maxLength: 255 })
  @ValidateIf(isSent)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional({ description: 'Landmark type', enum: LANDMARK_TYPES })
  @ValidateIf(isSent)
  @IsIn([...LANDMARK_TYPES])
  type?: LandmarkType;

  @ApiPropertyOptional({ description: 'Landmark description', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ description: "Label shown when type is 'other'", maxLength: 100 })
  @ValidateIf((o) => o.type === 'other')
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  otherLabel?: string;

  @ApiPropertyOptional({
    description: 'New shape: a GeoJSON Point or Polygon (WGS84). A point can become an area and back.',
  })
  @ValidateIf(isSent)
  @IsObject()
  @Validate(IsLandmarkGeometry)
  geometry?: LandmarkGeometry;

  @ApiPropertyOptional({ description: 'Image key or URL' })
  @IsOptional()
  @IsString()
  image?: string;

  @ApiPropertyOptional({ description: 'Private landmarks are never served to the public dashboard.' })
  @ValidateIf(isSent)
  @IsBoolean()
  isPrivate?: boolean;
}
