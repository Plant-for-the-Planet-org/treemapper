import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { NEVER, REMEASUREMENT_MONTHS } from './remeasurement-schedule';

// Not @IsOptional: that also lets null through, and null means nothing here.
const IfSent = (key: string) => ValidateIf((dto) => dto[key] !== undefined);

export class SiteFrequencyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  uid: string;

  @ApiPropertyOptional({ description: 'Months between visits, 0 for never, null to follow the project' })
  @ValidateIf((dto) => dto.everyMonths !== null)
  @IsIn([NEVER, ...REMEASUREMENT_MONTHS])
  everyMonths: number | null;
}

export class RemeasurementSettingsDto {
  @ApiPropertyOptional()
  @IfSent('enabled')
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ enum: REMEASUREMENT_MONTHS, description: 'Months between two visits to a tree' })
  @IfSent('everyMonths')
  @IsIn(REMEASUREMENT_MONTHS)
  everyMonths?: number;

  @ApiPropertyOptional({ type: [SiteFrequencyDto], description: 'Only the sites to change' })
  @IfSent('sites')
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => SiteFrequencyDto)
  sites?: SiteFrequencyDto[];
}
