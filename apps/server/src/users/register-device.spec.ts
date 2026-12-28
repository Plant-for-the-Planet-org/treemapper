import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateDeviceDto } from './dto/create-device.dto';
import { UsersService } from './users.service';

describe('the language of a phone', () => {
  it.each([
    ['en-US', 'en-US'],
    ['zh-Hant-TW', 'zh-Hant-TW'],
    ['en-US-u-fw-mon-mu-celsius', 'en-US'],
    ['de-DE-u-mu-celsius', 'de-DE'],
  ])('%s registers, as %s', (sent, stored) => {
    const dto = plainToInstance(CreateDeviceDto, { deviceId: 'd', locale: sent });
    expect(validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })).toEqual([]);
    expect((UsersService.prototype as any).mapDeviceFields.call({}, dto).locale).toBe(stored);
  });
});
