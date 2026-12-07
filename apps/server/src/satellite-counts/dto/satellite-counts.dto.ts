import { ArrayMaxSize, IsArray, IsIn, IsObject, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const SATELLITE_COUNT_LIMITS = {
  // 20k points is ~3 MB of JSON, inside the 10 MB body limit, and far past
  // what one intervention polygon holds at Esri resolution.
  POINTS: 20000,
  // Caps on the free-form blocks stored as sent (analysis summary, imagery).
  BLOCK_BYTES: 64 * 1024,
  WARNINGS: 50,
  TEXT: 200,
} as const;

/**
 * The reviewed GeoJSON FeatureCollection the web review step builds
 * (`buildReviewedCollection` in apps/web/src/lib/satellite-count/review.ts),
 * sent as is. The shape inside `metadata` and `features` is checked by
 * `normalizeSatelliteCount` in the service, because the counts are derived
 * from the points there rather than trusted.
 */
export class SaveSatelliteCountDto {
  @ApiPropertyOptional({ example: 'FeatureCollection' })
  @IsOptional()
  @IsIn(['FeatureCollection'])
  type?: 'FeatureCollection';

  @ApiProperty({ description: 'Review metadata: analysis (model, min_score, summary, warnings) and imagery' })
  @IsObject()
  metadata: Record<string, unknown>;

  @ApiProperty({ description: 'Reviewed tree points (GeoJSON Point features)' })
  @IsArray()
  @ArrayMaxSize(SATELLITE_COUNT_LIMITS.POINTS)
  features: unknown[];
}
