import { createCache } from 'cache-manager';
import { CacheJanitorService } from './cache-janitor.service';

describe('CacheJanitorService', () => {
  it('drops expired entries from the real cache-manager store', async () => {
    const cache = createCache();
    await cache.set('short', 1, 10);
    await cache.set('long', 2, 60_000);
    const janitor = new CacheJanitorService(cache as any);
    const result = janitor.sweep(Date.now() + 1_000);
    expect(result.expired).toBe(1);
    expect(await cache.get('long')).toBe(2);
    expect(await cache.get('short')).toBeUndefined();
  });
});
