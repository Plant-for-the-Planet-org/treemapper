import {
  IsString,
  IsOptional,
  IsIn,
  IsArray,
  ArrayNotEmpty,
  MaxLength,
  ValidateIf,
  IsBoolean,
} from 'class-validator';

// Push notification composed from the dashboard. Recipients are resolved on the
// server from the project's members; the client only sends device uids when it
// targets a subset.
export class SendDeviceNotificationDto {
  @IsString()
  @MaxLength(120)
  title: string;

  @IsString()
  @MaxLength(1000)
  message: string;

  @IsOptional()
  @IsIn(['normal', 'high'])
  priority?: 'normal' | 'high';

  // 'fleet' = every active member in the app, plus a push to each of their
  // devices with notifications on.
  // 'selected' = the people behind the devices named in deviceUids, plus a push
  // to those devices.
  @IsIn(['fleet', 'selected'])
  recipients: 'fleet' | 'selected';

  @ValidateIf((o) => o.recipients === 'selected')
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  deviceUids?: string[];
}

export class UpdateDeviceStateDto {
  @IsBoolean()
  isActive: boolean;
}
