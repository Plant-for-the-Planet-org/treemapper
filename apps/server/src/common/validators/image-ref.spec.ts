import { isAllowedAvatar, isImageFilename, isOwnCdnUrl } from './image-ref';

describe('image refs', () => {
  it('accepts bare upload filenames only', () => {
    expect(isImageFilename('1733390000000-ab12cd.jpg')).toBe(true);
    expect(isImageFilename('IMG_2041.HEIC')).toBe(true);
    for (const bad of [
      'https://evil.example/pixel.png',
      '//evil.example/a.png',
      '../secret.png',
      'folder/a.png',
      'a.svg',
      'javascript:alert(1).png',
      '',
    ]) {
      expect(isImageFilename(bad)).toBe(false);
    }
  });

  it('accepts avatars from our CDN and sign-in picture hosts', () => {
    expect(isAllowedAvatar('https://cdn.treemapper.app/production/profile/1-a.jpg')).toBe(true);
    expect(isAllowedAvatar('https://lh3.googleusercontent.com/a/abc=s96-c')).toBe(true);
    expect(isAllowedAvatar('https://s.gravatar.com/avatar/x?d=https%3A%2F%2Fcdn.auth0.com%2Favatars%2Fsb.png')).toBe(true);
    expect(isAllowedAvatar('1733390000000-ab12cd.png')).toBe(true);
  });

  it('refuses other hosts and look-alikes', () => {
    expect(isAllowedAvatar('https://evil.example/a.png')).toBe(false);
    expect(isAllowedAvatar('https://googleusercontent.com.evil.example/a.png')).toBe(false);
    expect(isAllowedAvatar('http://lh3.googleusercontent.com/a')).toBe(false);
    expect(isAllowedAvatar('https://user:pw@cdn.treemapper.app/a.png')).toBe(false);
    expect(isOwnCdnUrl('https://lh3.googleusercontent.com/a')).toBe(false);
  });
});
