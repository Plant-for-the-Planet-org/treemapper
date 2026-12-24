// src/modules/interventions/dto/create-intervention.dto.ts
import { IsString, IsOptional, IsEnum, IsNumber, IsDateString, IsBoolean, IsArray, ValidateNested, IsObject, Min, Max, IsJSON, IsInt, IsPositive, ArrayMinSize, ArrayMaxSize, ArrayNotEmpty, MaxLength, IsIn, Matches } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsGeoJSON } from 'src/common/decorator/validation.decorators';
import { IsImageFilename } from 'src/common/validators/image-ref';

export enum InterventionType {
  ASSISTING_SEED_RAIN = 'assisting-seed-rain',
  CONTROL_LIVESTOCK = 'control-livestock',
  DIRECT_SEEDING = 'direct-seeding',
  ENRICHMENT_PLANTING = 'enrichment-planting',
  FENCING = 'fencing',
  FIRE_PATROL = 'fire-patrol',
  FIRE_SUPPRESSION = 'fire-suppression',
  FIREBREAKS = 'firebreaks',
  GENERIC_TREE_REGISTRATION = 'generic-tree-registration',
  GRASS_SUPPRESSION = 'grass-suppression',
  LIBERATING_REGENERANT = 'liberating-regenerant',
  MAINTENANCE = 'maintenance',
  MARKING_REGENERANT = 'marking-regenerant',
  MULTI_TREE_REGISTRATION = 'multi-tree-registration',
  OTHER_INTERVENTION = 'other-intervention',
  PLOT_PLANT_REGISTRATION = 'plot-plant-registration',
  REMOVAL_INVASIVE_SPECIES = 'removal-invasive-species',
  SAMPLE_TREE_REGISTRATION = 'sample-tree-registration',
  SINGLE_TREE_REGISTRATION = 'single-tree-registration',
  SOIL_IMPROVEMENT = 'soil-improvement',
  STOP_TREE_HARVESTING = 'stop-tree-harvesting',
}

export enum CaptureMode {
  ON_SITE = 'on_site',
  OFF_SITE = 'off_site',
}

export enum CaptureStatus {
  COMPLETE = 'complete',
  PARTIAL = 'partial',
  INCOMPLETE = 'incomplete',
}

export enum AllocationPriority {
  MANUAL = 'manual',
  AUTOMATIC = 'automatic',
  HIGH = 'high',
  MEDIUM = 'medium',
  LOW = 'low',
}

export enum InterventionStatus {
  ACTIVE = 'active',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  PENDING = 'pending',
  FAILED = 'failed',
}

export class GeometryDto {
  @ApiProperty({ example: 'Point' })
  @IsString()
  type: string;

  @ApiProperty({ example: [72.8777, 19.0760] })
  @IsArray()
  @IsNumber({}, { each: true })
  coordinates: number[];
}

export class DeviceLocationDto {
  @ApiProperty({ example: 19.0760 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @ApiProperty({ example: 72.8777 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;

  @ApiPropertyOptional({ example: 10.5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  accuracy?: number;

  @IsOptional()
  @IsNumber()
  altitude?: number;
}

export class InterventionSpeciesDto {
  @IsNumber()
  scientificSpeciesId: number;

  @IsNumber()
  @Min(0)
  plantedCount?: number;
}

export class CreateInterventionDto {

  @IsEnum(InterventionType)
  type: InterventionType;

  @IsOptional()
  @IsGeoJSON({ message: 'Invalid GeoJSON format' })
  geometry?: any;

  @IsOptional()
  @IsObject()
  metadata?: any;

  @IsOptional()
  @IsString()
  plantProjectSite?: string;

  @ApiProperty({ example: '2024-01-15T09:00:00Z' })
  @IsDateString()
  interventionStartDate: string;

  @ApiProperty({ example: '2024-01-15T17:00:00Z' })
  @IsDateString()
  interventionEndDate: string;

  @IsOptional()
  @IsArray()
  plantedSpecies: any[]

  @IsOptional()
  @IsNumber()
  scientificSpecies: number;

  @IsOptional()
  @IsString()
  otherSpecies: string;


  @IsOptional()
  latitude: number;

  @IsOptional()
  longitude: number;

  @IsOptional()
  height: number;

  @IsOptional()
  width: number;

  @ApiPropertyOptional({ example: 10.5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  accuracy?: number;

  @IsOptional()
  @IsNumber()
  altitude?: number;


  @IsOptional()
  @IsNumber()
  @Min(0)
  sampleTreeCount?: number;


  @IsOptional()
  @IsNumber()
  @Min(0)
  treesPlanted?: number;


  @ApiPropertyOptional({ example: 'restoration-2024' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  tag?: string;


}
const PLANNABLE_INTERVENTION_TYPES = [
  InterventionType.SINGLE_TREE_REGISTRATION,
  InterventionType.MULTI_TREE_REGISTRATION,
] as const;

export class CreatePlannedInterventionDto {
  @IsIn(PLANNABLE_INTERVENTION_TYPES, {
    message: 'Planning mode is only supported for single-tree-registration or multi-tree-registration',
  })
  type: InterventionType;

  @IsGeoJSON({ message: 'Invalid GeoJSON format' })
  geometry: any;

  @IsArray()
  @ArrayNotEmpty({ message: 'At least one species is required' })
  species: any[];

  @IsOptional()
  @IsString()
  plantProjectSite?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  tag?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  description?: string;

  @IsOptional()
  @IsObject()
  metadata?: any;
}

// --- Bulk planning of single trees ----------------------------------------
// One shared species + a list of map points, each its own planned
// single-tree-registration intervention. Tags are client-supplied per point
// and stored on intervention.metadata.tag (the intervention table has no tag
// column and planning mode creates no tree rows).

export class BulkSingleTreePlanSpeciesDto {
  @IsOptional()
  @IsNumber()
  scientificSpeciesId?: number | null;

  @IsOptional()
  @IsBoolean()
  isUnknown?: boolean;

  @IsOptional()
  @IsString()
  speciesName?: string;
}

export class BulkSingleTreePointDto {
  @ApiProperty({ example: 52.52 })
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @ApiProperty({ example: 13.405 })
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;

  @ApiPropertyOptional({ example: 'OAK-1' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  tag?: string;
}

export class CreateBulkSingleTreePlanDto {
  @IsArray()
  @ArrayNotEmpty({ message: 'At least one species is required' })
  @ValidateNested({ each: true })
  @Type(() => BulkSingleTreePlanSpeciesDto)
  species: BulkSingleTreePlanSpeciesDto[];

  @IsOptional()
  @IsString()
  plantProjectSite?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  description?: string;

  @IsOptional()
  @IsObject()
  metadata?: any;

  @IsArray()
  @ArrayNotEmpty({ message: 'At least one tree point is required' })
  @ArrayMaxSize(500, { message: 'A maximum of 500 trees can be planned in one request' })
  @ValidateNested({ each: true })
  @Type(() => BulkSingleTreePointDto)
  points: BulkSingleTreePointDto[];
}

export class CreateInterventionBulkDto {

  @IsEnum(InterventionType)
  type: InterventionType;

  @IsOptional()
  @IsGeoJSON({ message: 'Invalid GeoJSON format' })
  geometry?: any;

  @IsDateString()
  registrationDate: string;

  @IsOptional()
  @IsObject()
  metadata?: any;

  @IsString()
  plantProject?: string;


  @IsString()
  clientId?: string;



  @IsOptional()
  @IsString()
  plantProjectSite?: string;

  @IsDateString()
  interventionStartDate: string;

  @IsDateString()
  interventionEndDate: string;

  @IsArray()
  species: any[]


  @IsOptional()
  height: number;

  @IsOptional()
  width: number;


  @IsOptional()
  @IsNumber()
  altitude?: number;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  treesPlanted?: number;


  @ApiPropertyOptional({ example: 'restoration-2024' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  tag?: string;
}

export class CustomSpeciesItemDto {
  @IsString()
  name: string;

  @IsNumber()
  @Min(0)
  count: number;
}

export class CustomInterventionItemDto {
  // The client's own id for the row, the same on every try. The record is
  // saved under it, so a repeated upload does not save it twice.
  @IsOptional()
  @Matches(/^[\w-]{4,64}$/)
  clientId?: string;

  @IsString()
  beneficiary: string;

  @IsString()
  plantDate: string; // DD/MM/YYYY

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomSpeciesItemDto)
  species: CustomSpeciesItemDto[];

  @IsObject()
  geometry: any; // GeoJSON geometry object
}

export class CreateCustomBulkDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomInterventionItemDto)
  interventions: CustomInterventionItemDto[];

  @IsOptional()
  @IsString()
  siteId?: string;
}

// src/modules/interventions/dto/update-intervention.dto.ts
import { PartialType } from '@nestjs/swagger';
import { is } from 'drizzle-orm';

export class UpdateInterventionDto extends PartialType(CreateInterventionDto) {
  @ApiPropertyOptional({ example: ['image1.jpg', 'image2.jpg'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @IsImageFilename({ each: true })
  allImages?: string[];

  @ApiPropertyOptional({ example: 'primary-image.jpg' })
  @IsOptional()
  @IsString()
  @IsImageFilename()
  image?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/image.jpg' })
  @IsOptional()
  @IsString()
  imageCdn?: string;
}

// src/modules/interventions/dto/query-intervention.dto.ts
export class QueryInterventionDto {
  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  page?: number = 1;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  projectId?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  projectSiteId?: number;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  userId?: number;

  @ApiPropertyOptional({ enum: InterventionType })
  @IsOptional()
  @IsEnum(InterventionType)
  type?: InterventionType;

  @ApiPropertyOptional({ enum: InterventionStatus })
  @IsOptional()
  @IsEnum(InterventionStatus)
  status?: InterventionStatus;

  @ApiPropertyOptional({ enum: CaptureMode })
  @IsOptional()
  @IsEnum(CaptureMode)
  captureMode?: CaptureMode;

  @ApiPropertyOptional({ example: '2024-01-01' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ example: '2024-12-31' })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ example: 'restoration' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ example: 'createdAt' })
  @IsOptional()
  @IsString()
  sortBy?: string = 'createdAt';

  @ApiPropertyOptional({ example: 'desc' })
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc' = 'desc';

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @Transform(({ value }) => value === 'true')
  @IsBoolean()
  includePrivate?: boolean = false;
}

// src/modules/interventions/dto/bulk-import.dto.ts
export class BulkImportInterventionDto {
  @ApiProperty({ type: 'string', format: 'binary' })
  file: any;

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  projectId?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @Transform(({ value }) => value === 'true')
  @IsBoolean()
  validateOnly?: boolean = false;
}

export class BulkImportResultDto {
  @ApiProperty({ example: 100 })
  totalRecords: number;

  @ApiProperty({ example: 95 })
  successCount: number;

  @ApiProperty({ example: 5 })
  errorCount: number;

  @ApiProperty({ example: ['Row 3: Invalid intervention type', 'Row 7: Missing required field'] })
  errors: string[];

  @ApiProperty({ example: ['INT-001', 'INT-002'] })
  successfulIds: string[];
}

// src/modules/interventions/dto/intervention-response.dto.ts
export class InterventionSpeciesResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 1 })
  scientificSpeciesId: number;

  @ApiProperty({ example: 'Mangifera indica' })
  scientificName: string;

  @ApiProperty({ example: 100 })
  plantedCount: number;

  @ApiProperty({ example: 150 })
  targetCount: number;

  @ApiProperty({ example: 85.5 })
  survivalRate: number;

  @ApiProperty({ example: 'Good growth observed' })
  notes: string;
}

export class InterventionResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'int_abc123' })
  uid: string;

  @ApiProperty({ example: 'INT-2024-001' })
  hid: string;

  @ApiProperty({ enum: InterventionType })
  type: InterventionType;

  @ApiProperty({ example: 1 })
  projectId: number;

  @ApiProperty({ example: 'Forest Restoration Project' })
  projectName: string;

  @ApiProperty({ example: 1 })
  projectSiteId: number;

  @ApiProperty({ example: 'Site A' })
  siteName: string;

  @ApiProperty({ example: 1 })
  userId: number;

  @ApiProperty({ example: 'John Doe' })
  userName: string;

  @ApiProperty({ example: '2024-01-15T09:00:00Z' })
  interventionStartDate: string;

  @ApiProperty({ example: '2024-01-15T17:00:00Z' })
  interventionEndDate: string;

  @ApiProperty({ enum: CaptureMode })
  captureMode: CaptureMode;

  @ApiProperty({ enum: CaptureStatus })
  captureStatus: CaptureStatus;

  @ApiProperty({ example: { type: 'Point', coordinates: [72.8777, 19.0760] } })
  location: any;

  @ApiProperty({ example: 19.0760 })
  latitude: number;

  @ApiProperty({ example: 72.8777 })
  longitude: number;

  @ApiProperty({ example: 100 })
  treesPlanted: number;

  @ApiProperty({ example: 10 })
  sampleTreeCount: number;

  @ApiProperty({ enum: InterventionStatus })
  status: InterventionStatus;

  @ApiProperty({ example: 'Forest restoration project' })
  description: string;

  @ApiProperty({ example: false })
  isPrivate: boolean;

  @ApiProperty({ type: [InterventionSpeciesResponseDto] })
  species: InterventionSpeciesResponseDto[];

  @ApiProperty({ example: '2024-01-15T09:00:00Z' })
  createdAt: string;

  @ApiProperty({ example: '2024-01-15T09:00:00Z' })
  updatedAt: string;
}











// Enums from your schema
enum InterventionTypeEnum {
  ASSISTING_SEED_RAIN = 'assisting-seed-rain',
  CONTROL_LIVESTOCK = 'control-livestock',
  DIRECT_SEEDING = 'direct-seeding',
  ENRICHMENT_PLANTING = 'enrichment-planting',
  FENCING = 'fencing',
  FIRE_PATROL = 'fire-patrol',
  FIRE_SUPPRESSION = 'fire-suppression',
  FIREBREAKS = 'firebreaks',
  GENERIC_TREE_REGISTRATION = 'generic-tree-registration',
  GRASS_SUPPRESSION = 'grass-suppression',
  LIBERATING_REGENERANT = 'liberating-regenerant',
  MAINTENANCE = 'maintenance',
  MARKING_REGENERANT = 'marking-regenerant',
  MULTI_TREE_REGISTRATION = 'multi-tree-registration',
  OTHER_INTERVENTION = 'other-intervention',
  PLOT_PLANT_REGISTRATION = 'plot-plant-registration',
  REMOVAL_INVASIVE_SPECIES = 'removal-invasive-species',
  SAMPLE_TREE_REGISTRATION = 'sample-tree-registration',
  SINGLE_TREE_REGISTRATION = 'single-tree-registration',
  SOIL_IMPROVEMENT = 'soil-improvement',
  STOP_TREE_HARVESTING = 'stop-tree-harvesting',
}

export enum CaptureModeEnum {
  ON_SITE = 'on-site',
  OFF_SITE = 'off-site',
  EXTERNAL = 'external',
  UNKNOWN = 'unknown',
}

export enum SortOrderEnum {
  ASC = 'asc',
  DESC = 'desc',
}

export class GetProjectInterventionsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  // Filters
  @IsOptional()
  @IsEnum(InterventionTypeEnum)
  type?: InterventionTypeEnum;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  userId?: number;

  // Uid of the user who recorded the intervention. The web client only ever
  // sees user uids, never the numeric id that `userId` takes.
  @IsOptional()
  @IsString()
  recordedBy?: string;

  @IsOptional()
  @IsDateString()
  interventionStartDate?: string;

  @IsOptional()
  @IsDateString()
  interventionStartDateTo?: string;

  @IsOptional()
  @IsDateString()
  registrationDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  projectSiteId?: number;

  @IsOptional()
  @IsEnum(CaptureModeEnum)
  captureMode?: CaptureModeEnum;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Transform(({ value }) => Array.isArray(value) ? value : [value])
  species?: string[];

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  flag?: boolean;

  // Search
  @IsOptional()
  @IsString()
  searchHid?: string;

  @IsOptional()
  @IsString()
  uid?: string;

  // Sorting
  @IsOptional()
  @IsEnum(SortOrderEnum)
  sortOrder?: SortOrderEnum = SortOrderEnum.DESC;
}

// Response DTOs
export interface InterventionSpeciesDto {
  uid: string;
  scientificSpeciesId: number;
  scientificSpeciesUid?: string;
  speciesName?: string;
  isUnknown: boolean;
  otherSpeciesName?: string;
  count: number;
  createdAt: string;
  updatedAt?: string;
}

export interface SiteDto {
  id: number;
  uid: string;
  name: string;
  description?: string;
  status: string;
  location: any;
  originalGeometry: any;
  createdAt: Date;
  updatedAt: Date;
}

export interface TreeRecordDto {
  id: number;
  uid: string;
  recordType: string;
  recordedAt: Date;
  height?: number;
  width?: number;
  healthScore?: number;
  status?: string;
  notes?: string;
  image?: string;
}

export interface TreeDto {
  id: number;
  uid: string;
  hid: string;
  speciesName?: string;
  isUnknown: boolean;
  tag?: string;
  treeType: string;
  location: any;
  height?: number;
  width?: number;
  status: string;
  plantingDate?: Date;
  image?: string;
  records?: TreeRecordDto[];
}

export interface InterventionDto {
  id: number;
  uid: string;
  hid: string;
  type: string;
  captureMode: string;
  captureStatus: string;
  registrationDate: Date;
  interventionStartDate: Date;
  interventionEndDate: Date;
  location: any;
  treeCount: number;
  sampleTreeCount: number;
  interventionStatus?: string;
  description?: string;
  image?: string;
  isPrivate: boolean;
  species: InterventionSpeciesDto[];
  flag: boolean;
  hasRecords: boolean;
  createdAt: Date;
  updatedAt: Date;
  site?: SiteDto;
  trees?: TreeDto[];
}

export interface PaginationDto {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface GetProjectInterventionsResponseDto {
  intervention: InterventionDto[];
  pagination: PaginationDto;
}

// One person who has recorded interventions in a project, for the
// "Recorded by" filter. Includes people who have since left the project.
export interface ProjectRecorderDto {
  uid: string;
  name: string | null;
  email: string | null;
  image: string | null;
  interventionCount: number;
}


export class UpdateInterventionSpeciesDto {
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @IsPositive({ message: 'Scientific species ID must be a positive number' })
  scientificSpeciesId?: number;

  @IsNumber()
  @Type(() => Number)
  @Min(1, { message: 'Species count must be at least 1' })
  speciesCount: number;
}

export class TreeCountExceededError {
  error: string;
  message: string;
  currentTreeCount: number;
  requestedSpeciesCount: number;
  treeHids: string[];
}

export class BulkUpdateSpeciesDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  interventionUids: string[];

  @IsBoolean()
  sourceIsUnknown: boolean;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @IsPositive()
  sourceScientificSpeciesId?: number;

  @IsOptional()
  @IsString()
  sourceScientificSpeciesUid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sourceSpeciesName?: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @IsPositive()
  targetScientificSpeciesId?: number;

  @IsOptional()
  @IsString()
  targetScientificSpeciesUid?: string;

  @IsOptional()
  @IsBoolean()
  targetIsUnknown?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  targetSpeciesName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  targetCommonName?: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @Min(1)
  targetSpeciesCount?: number;
}

export class BulkUpdateSpeciesResponse {
  bulkOperationId: string;
  updatedInterventionCount: number;
  updatedTreeCount: number;
  changedFields: string[];
}

export class BulkUpdateStartDateDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  interventionUids: string[];

  @IsDateString()
  interventionStartDate: string;
}

export class EditTreeSpeciesDto {
  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @IsPositive()
  scientificSpeciesId?: number;

  @IsOptional()
  @IsString()
  speciesName?: string;

  @IsOptional()
  @IsString()
  commonName?: string;

  @IsOptional()
  @IsString()
  interventionSpeciesUid?: string;
}

export class EditTreeDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  tag?: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @Min(0)
  height?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @Min(0)
  width?: number;

  @IsOptional()
  @IsDateString()
  plantingDate?: string;

  @IsOptional()
  @IsObject()
  location?: Record<string, any>;

  @IsOptional()
  @IsString()
  @IsImageFilename()
  image?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => EditTreeSpeciesDto)
  species?: EditTreeSpeciesDto;
}

export class AddTreeRemeasurementDto {
  @IsEnum(['alive', 'dead'])
  status: 'alive' | 'dead';

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @Min(0)
  height?: number;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  @Min(0)
  width?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  @IsImageFilename()
  image?: string;

  @IsOptional()
  @IsDateString()
  recordedAt?: string;
}

export class SearchMembersQueryDto {
  @ApiProperty({
    description: 'Search query (name or email)',
    example: 'john',
    minLength: 2,
  })
  @IsString({ message: 'Query must be a string' })
  @Transform(({ value }) => value?.trim())
  q: string;

  @ApiProperty({
    description: 'Maximum number of results',
    example: 10,
    default: 10,
    minimum: 1,
    maximum: 50,
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'Limit must be a number' })
  @Min(1, { message: 'Limit must be at least 1' })
  @Max(50, { message: 'Limit cannot exceed 50' })
  limit?: number = 10;

  @ApiProperty({
    description: 'User IDs to exclude from results',
    example: [123, 456],
    required: false,
    type: [Number],
  })
  @IsOptional()
  @IsArray({ message: 'Exclude must be an array' })
  @Type(() => Number)
  @IsNumber({}, { each: true, message: 'Each excluded ID must be a number' })
  exclude?: number[] = [];

  @ApiProperty({
    description: 'Project roles to include',
    example: ['owner', 'admin', 'contributor'],
    required: false,
    enum: ['owner', 'admin', 'contributor', 'observer'],
    isArray: true,
  })
  @IsOptional()
  @IsArray({ message: 'Roles must be an array' })
  @IsString({ each: true, message: 'Each role must be a string' })
  roles?: string[] = ['owner', 'admin', 'contributor', 'observer'];

  @ApiProperty({
    description: 'Only return active users',
    example: true,
    default: true,
    required: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean({ message: 'Active must be a boolean' })
  active?: boolean = true;
}

export class ListMembersQueryDto {
  @ApiProperty({
    description: 'Project roles to include',
    required: false,
    enum: ['owner', 'admin', 'contributor', 'observer'],
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  roles?: string[] = ['owner', 'admin', 'contributor', 'observer'];

  @ApiProperty({
    description: 'Member status to include',
    required: false,
    enum: ['active', 'inactive', 'suspended', 'pending'],
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  status?: string[] = ['active'];

  @ApiProperty({
    description: 'Number of results per page',
    example: 20,
    default: 20,
    minimum: 1,
    maximum: 100,
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiProperty({
    description: 'Number of results to skip',
    example: 0,
    default: 0,
    minimum: 0,
    required: false,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  offset?: number = 0;

  @ApiProperty({
    description: 'Only return active users',
    example: true,
    default: true,
    required: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  activeOnly?: boolean = true;
}

// types/map.ts

export interface MapIntervention {
  id: number;
  uid: string;
  hid: string;
  type: string;
  status: string;
  registrationDate: string;
  interventionStartDate: string;
  interventionEndDate: string;
  location: GeoJSON.Point;
  area?: number;
  totalTreeCount: number;
  totalSampleTreeCount: number;
  description?: string;
  image?: string;
}

export interface MapTree {
  id: number;
  uid: string;
  hid: string;
  tag?: string;
  treeType: string;
  location: GeoJSON.Point;
  status: string;
  speciesName?: string;
  commonName?: string;
  currentHeight?: number;
  currentWidth?: number;
  currentHealthScore?: number;
  plantingDate?: string;
  lastMeasurementDate?: string;
  image?: string;
}

export interface ProjectMapBounds {
  bounds: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  center: [number, number]; // [lng, lat]
}

export interface ProjectMapResponse {
  interventions: MapIntervention[];
  bounds: ProjectMapBounds;
  totalInterventions: number;
}

export interface InterventionTreesResponse {
  trees: MapTree[];
  intervention: MapIntervention;
  bounds: ProjectMapBounds;
}

// API Response wrapper
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

// Map component state types
export interface MapState {
  selectedInterventionId: number | null;
  hoveredInterventionId: number | null;
  selectedTreeId: number | null;
  isLoadingTrees: boolean;
  showTreeDetails: boolean;
}

export interface TreeTooltipData {
  tree: MapTree;
  position: { x: number; y: number };
}
/**
 * Body of POST /interventions/projects/:id/web, the dashboard's create.
 *
 * Mirrors what `buildApiPayload` in the web app sends. Species entries stay
 * loose on purpose: the client attaches bookkeeping keys to each (uid,
 * createdAt, otherSpeciesName, ...) and the service reads only the ones it
 * needs, so a nested whitelist would refuse every real submit.
 */
export class CreateWebInterventionDto {
  @IsEnum(InterventionType)
  type: InterventionType;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  captureMode?: string;

  @IsGeoJSON({ message: 'Invalid GeoJSON format' })
  geometry: any;

  @IsOptional()
  @IsDateString()
  registrationDate?: string;

  @IsOptional()
  @IsObject()
  metadata?: any;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100_000_000)
  treeCount?: number;

  @IsDateString()
  interventionStartDate: string;

  @IsDateString()
  interventionEndDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  plantProjectSite?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  species?: any[];

  @IsOptional()
  @IsString()
  @MaxLength(255)
  tag?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  height?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  width?: number | null;

  @IsOptional()
  @IsString()
  @IsImageFilename()
  image?: string | null;

  /** One per submit, reused on retry, so a retried create is not a duplicate. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'idempotencyKey may hold only letters, digits, - and _' })
  idempotencyKey?: string;
}

/** Body of PUT /interventions/:interventionId/:id, the single-field edit. */
export class InterventionFieldEditDto {
  // The web client echoes these from the URL; they are ignored here.
  @IsOptional() @IsString() @MaxLength(64)
  interventionUid?: string;

  @IsOptional() @IsString() @MaxLength(64)
  prjid?: string;

  @IsIn(['interventionStartDate', 'interventionEndDate', 'description'])
  field: 'interventionStartDate' | 'interventionEndDate' | 'description';

  @IsString()
  @MaxLength(2048)
  value: string;
}
