import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class AddJoinDomainDto {
  // Normalized and checked in the service (lowercase, no "@", no public mail
  // providers), so the only rule here is that it is a short string.
  @IsString()
  @MaxLength(320)
  domain: string;
}

export class ReviewJoinDomainDto {
  @IsIn(['approve', 'reject'])
  decision: 'approve' | 'reject';

  // Shown to the project's admins next to the domain, mostly to say why a
  // domain was rejected.
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export const JOIN_DOMAIN_REVIEW_FILTERS = ['pending', 'approved', 'rejected', 'all'] as const;
export type JoinDomainReviewFilter = (typeof JOIN_DOMAIN_REVIEW_FILTERS)[number];

export class JoinByDomainDto {
  @IsString()
  @MaxLength(100)
  projectUid: string;

  @IsOptional()
  @IsIn(['web', 'mobile'])
  source?: 'web' | 'mobile';
}
