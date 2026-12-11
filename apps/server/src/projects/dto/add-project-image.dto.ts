import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { IsImageFilename } from '../../common/validators/image-ref';

/**
 * Body of POST /projects/:id/images. It used to be a bare TS type, so nothing
 * was validated and `filename` could be any URL, which the Impact Page then
 * published as the cover.
 */
export class AddProjectImageDto {
  @IsString()
  @IsImageFilename()
  filename: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  originalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Matches(/^(image\/[a-z0-9.+-]+)?$/i, { message: 'mimeType must be an image type' })
  mimeType?: string;
}
