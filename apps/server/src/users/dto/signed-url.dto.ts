import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * Storage folders the apps upload into. `folder` used to be free text, so a
 * signed URL could write anywhere under the bucket's mode prefix, including
 * over another folder's naming scheme. Every value the web and mobile send is
 * listed; add a folder here before a client starts using it.
 */
export const UPLOAD_FOLDERS = [
  'tree',
  'intervention',
  'site',
  'project',
  'profile',
  'species',
  'feedback',
  'patrol',
  'landmark',
] as const;

export class CreatePresignedUrlDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fileType: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(UPLOAD_FOLDERS as unknown as string[], { message: 'folder is not an upload folder' })
  folder: string;
}
