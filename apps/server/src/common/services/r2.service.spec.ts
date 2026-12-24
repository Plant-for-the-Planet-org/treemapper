import { R2Service } from './r2.service';

// The signed link must hold the file type, or a link for a photo also accepts a
// web page, which the CDN would then show under our name.
const config = {
  R2_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
  R2_ACCESS_KEY_ID: 'key',
  R2_SECRET_ACCESS_KEY: 'secret',
  R2_BUCKET_NAME: 'bucket',
  R2_PUBLIC_URL: 'https://cdn.example.org',
  MODE: 'test',
};

describe('R2Service.generatePresignedUrl', () => {
  const service = new R2Service({ get: (key: string) => config[key as keyof typeof config] } as any);
  const link = (fileType: string) =>
    service.generatePresignedUrl({ fileName: 'photo.jpg', fileType, folder: 'tree' });

  // 'image/jpg' is what every released phone version asks for and sends.
  it.each(['image/jpg', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])('locks %s into the link', async (type) => {
    const url = new URL((await link(type)).uploadUrl);
    expect(url.searchParams.get('X-Amz-SignedHeaders')?.split(';').sort()).toEqual(['content-type', 'host']);
  });

  it.each(['text/html', 'image/svg+xml', ''])('gives no link for "%s"', async (type) => {
    await expect(link(type)).rejects.toThrow('Unsupported file type');
  });
});
