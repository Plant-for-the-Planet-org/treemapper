import { IsString, MaxLength, MinLength } from 'class-validator';

/** Body of POST /workspace/cache/user/clear (superadmin). */
export class ClearUserCacheDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  authID: string;
}
