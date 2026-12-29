import { isBlockedIp, parseBlockedIps } from './ip-rate-limit.guard';

describe('PUBLIC_API_BLOCKED_IPS parsing', () => {
  it('blocks single addresses and CIDR ranges, v4 and v6', () => {
    const { list, count, invalid } = parseBlockedIps(' 158.181.52.105, 10.1.0.0/16 ,2a03:2880::/32 ');
    expect(count).toBe(3);
    expect(invalid).toEqual([]);
    expect(isBlockedIp(list, '158.181.52.105')).toBe(true);
    expect(isBlockedIp(list, '158.181.52.106')).toBe(false);
    expect(isBlockedIp(list, '10.1.200.3')).toBe(true);
    expect(isBlockedIp(list, '2a03:2880:f800:2e::')).toBe(true);
    expect(isBlockedIp(list, '2001:db8::1')).toBe(false);
  });

  it('skips bad entries instead of failing', () => {
    const { count, invalid } = parseBlockedIps('nope,1.2.3.4/40,5.6.7.8');
    expect(count).toBe(1);
    expect(invalid).toEqual(['nope', '1.2.3.4/40']);
  });

  it('blocks nothing when unset', () => {
    const { list, count } = parseBlockedIps(undefined);
    expect(count).toBe(0);
    expect(isBlockedIp(list, '158.181.52.105')).toBe(false);
    expect(isBlockedIp(list, 'unknown')).toBe(false);
  });
});
