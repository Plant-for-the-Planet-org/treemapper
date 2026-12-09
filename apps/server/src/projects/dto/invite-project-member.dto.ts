import { ArrayMaxSize, IsArray, IsDateString, IsEmail, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class InviteProjectMemberDto {
  @IsEmail()
  email: string;

  @IsEnum(['admin', 'contributor', 'observer'], {
    message: 'Role must be one of: admin, contributor, observer'
  })
  role: 'admin'| 'contributor' | 'observer';

  // Goes into an email sent from our address; capped so the invite form
  // cannot be used to mail long text to any address.
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  message?: string;
}


export class InviteProjectLinkDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(253, { each: true })
  restriction?: string[];

  // Must be in the future and at most INVITE_LINK_MAX_DAYS ahead (service).
  @IsDateString()
  expiry: string;
}