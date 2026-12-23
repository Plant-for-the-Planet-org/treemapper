import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const PATROL_LIMITS = {
  ID: 64,
  NOTE: 2000,
  // 50k points is ~140 hours at one point every 10 s, far past any real
  // patrol, and ~2.5 MB of JSON: inside the 10 MB body limit.
  POINTS: 50000,
  // The app sets no limit of its own, and a patrol that is refused can never be
  // uploaded, so this is only a stop against abuse.
  PHOTOS: 2000,
  VERSION: 40,
} as const;

/**
 * The filename the presigned upload hands back (`<ms timestamp>-<random>.<ext>`,
 * see r2.service.ts). A photo is stored as a bare name in the `patrol` folder,
 * never a URL, so a client cannot point a patrol at an image elsewhere.
 */
export const PATROL_PHOTO_FILENAME = /^\d{10,16}-[a-z0-9]{1,16}\.(jpg|jpeg|png|webp|heic|heif)$/i;

export class PatrolPhotoDto {
  @ApiProperty({ description: 'Device photo id, unique within the patrol' })
  @IsString()
  @MaxLength(PATROL_LIMITS.ID)
  clientId: string;

  @ApiProperty({ description: 'Filename returned by the presigned upload (folder: patrol)' })
  @IsString()
  @Matches(PATROL_PHOTO_FILENAME, { message: 'image must be an uploaded patrol photo filename' })
  image: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(PATROL_LIMITS.NOTE)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiProperty({ description: 'When the photo was taken (ISO 8601)' })
  @IsDateString()
  takenAt: string;
}

export class UploadPatrolDto {
  @ApiProperty({ description: 'Device patrol id (Realm patrol_id). Upload is idempotent on it.' })
  @IsString()
  @MaxLength(PATROL_LIMITS.ID)
  clientId: string;

  @ApiPropertyOptional({ description: 'Site uid, if the patrol was recorded for a site of this project' })
  @IsOptional()
  @IsString()
  @MaxLength(PATROL_LIMITS.ID)
  siteUid?: string;

  @ApiProperty()
  @IsDateString()
  startedAt: string;

  @ApiProperty()
  @IsDateString()
  endedAt: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(PATROL_LIMITS.NOTE)
  notes?: string;

  @ApiProperty({
    description: 'Track points in order: [longitude, latitude, epochMs, accuracyMetres]',
    example: [[79.11, 21.33, 1764052800000, 6]],
  })
  @IsArray()
  @ArrayMaxSize(PATROL_LIMITS.POINTS)
  // Each entry is checked in the service (normalizeTrackPoints): class-validator
  // has no decorator for a tuple inside an array.
  points: unknown[];

  @ApiProperty({ type: [PatrolPhotoDto] })
  @IsArray()
  @ArrayMaxSize(PATROL_LIMITS.PHOTOS)
  @ValidateNested({ each: true })
  @Type(() => PatrolPhotoDto)
  photos: PatrolPhotoDto[];

  @ApiPropertyOptional({ enum: ['ios', 'android'] })
  @IsOptional()
  @IsIn(['ios', 'android'])
  platform?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(PATROL_LIMITS.VERSION)
  appVersion?: string;
}

export class ListPatrolsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: 'Only patrols that started on or after this date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'Only patrols that started before this date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  to?: string;
}
