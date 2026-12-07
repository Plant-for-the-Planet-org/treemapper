import { Type } from 'class-transformer';
import {
  Allow,
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsSlug } from '../../common/decorator/validation.decorators';
import { IsImageFilename } from '../../common/validators/image-ref';
import { ApprovalSettingsDto } from './update-project.dto';

/**
 * Body of PATCH /projects/:id.
 *
 * The route used to take `any`. Two things went wrong with that:
 * - `slug` was unchecked, so it could be set to another project's uid. The
 *   Impact Page resolves `/p/<slug or uid>`, so that took over another
 *   project's public address. A slug now has the slug shape, and project
 *   uids contain `_`, so the two can never meet.
 * - `metadata` replaced the whole column, wiping Impact Page settings and the
 *   external feed switch. It is not accepted here any more; those settings
 *   have their own routes, and nothing in the web sends it.
 *
 * Fields mirror what `prepareUpdateData` handles and what the web sends;
 * unknown fields are refused by the global ValidationPipe.
 */
export class PatchProjectDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(255)
  name?: string;

  @IsOptional() @IsString() @MaxLength(100) @IsSlug()
  slug?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(255)
  purpose?: string;

  @IsOptional() @IsString() @MaxLength(100)
  type?: string;

  @IsOptional() @IsString() @MaxLength(100)
  ecosystem?: string;

  @IsOptional() @IsString() @MaxLength(100)
  scale?: string;

  @IsOptional() @IsString() @MaxLength(100)
  classification?: string;

  // http(s) is enforced in prepareUpdateData (a bad value is dropped, so an
  // old project with a bare "www..." website can still save other fields).
  @IsOptional() @IsString() @MaxLength(2048)
  website?: string;

  @IsOptional() @IsString() @MaxLength(2048)
  videoUrl?: string;

  @IsOptional() @IsString() @MaxLength(255) @IsImageFilename()
  image?: string;

  // The web sends this as a string or a number.
  @IsOptional() @Allow()
  intensity?: string | number;

  @IsOptional() @IsString() @MaxLength(100)
  revisionPeriodicity?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  target?: number;

  @IsOptional() @IsString() @MaxLength(3)
  country?: string;

  @IsOptional() @IsBoolean()
  isActive?: boolean;

  @IsOptional() @IsBoolean()
  isPublic?: boolean;

  @IsOptional() @IsBoolean()
  approvalBoardEnabled?: boolean;

  @IsOptional() @ValidateNested() @Type(() => ApprovalSettingsDto)
  approvalSettings?: ApprovalSettingsDto;

  @IsOptional() @IsBoolean()
  apiEnabled?: boolean;

  @IsOptional() @IsBoolean()
  externalApiEnabled?: boolean;

  @IsOptional() @IsObject()
  originalGeometry?: Record<string, any>;

  @IsOptional() @IsObject()
  location?: Record<string, any>;
}
