import { ValidationOptions, registerDecorator } from 'class-validator';

/**
 * What an image column may hold.
 *
 * Image fields used to take any string. The web `cdnUrl` passes `http(s)://`
 * values straight through, so a stored URL put any image on the internet in
 * front of other members and, through the Impact Page, the public: a tracking
 * pixel, or a picture swapped after it was reviewed.
 *
 * - Every image field takes a **bare filename**, the name the presign upload
 *   returns: no slash, no colon, an image extension.
 * - An **avatar** may also be a URL, because two writers store one: the
 *   profile page saves the full CDN URL of the upload, and sign-in saves the
 *   Auth0 `picture` (Google or Gravatar). Only our own CDN and those picture
 *   hosts are accepted. The stored format is left alone because the mobile
 *   app shows the value as is.
 *
 * Mobile routes are not changed here; the public page filters on read
 * (`storedImageOrNull`) so nothing they store can reach it as a URL.
 */

export const IMAGE_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}\.(jpg|jpeg|png|gif|webp|heic|heif)$/i;

export function isImageFilename(value: unknown): value is string {
  return typeof value === 'string' && IMAGE_FILENAME.test(value);
}

// Hosts Auth0 hands out as a user's `picture`.
const SOCIAL_AVATAR_HOSTS = [
  'googleusercontent.com', // Google
  'gravatar.com', // Auth0's default for database users
  'cdn.auth0.com', // the letter avatars Gravatar falls back to
  'wp.com', // Gravatar's own image proxy (i0/i1/i2.wp.com)
  'fbsbx.com', // Facebook
  'githubusercontent.com', // GitHub
  'licdn.com', // LinkedIn
];

// Our CDN. R2_PUBLIC_URL is what the server uploads under; the public
// hostname from heroku.yml is what the web builds URLs with.
function ownCdnHosts(): string[] {
  const hosts = new Set<string>(['cdn.treemapper.app']);
  const configured = process.env.R2_PUBLIC_URL;
  if (configured) {
    try {
      hosts.add(new URL(configured).hostname.toLowerCase());
    } catch {
      // ignore a malformed value; the fixed host still applies
    }
  }
  return [...hosts];
}

const hostMatches = (host: string, allowed: string) => host === allowed || host.endsWith(`.${allowed}`);

/** An https URL on our own CDN, the form the profile page stores avatars in. */
export function isOwnCdnUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    return ownCdnHosts().some((allowed) => host === allowed);
  } catch {
    return false;
  }
}

export function isAllowedAvatar(value: unknown): value is string {
  if (isImageFilename(value)) return true;
  if (typeof value !== 'string' || value.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return [...ownCdnHosts(), ...SOCIAL_AVATAR_HOSTS].some((allowed) => hostMatches(host, allowed));
}

function makeDecorator(name: string, test: (v: unknown) => boolean, message: string) {
  return (options?: ValidationOptions) =>
    (object: object, propertyName: string) =>
      registerDecorator({
        name,
        target: object.constructor,
        propertyName,
        options: { message, ...options },
        validator: { validate: (value: unknown) => test(value) },
      });
}

/** A bare uploaded filename. Combine with @IsOptional() where null is allowed. */
export const IsImageFilename = makeDecorator(
  'isImageFilename',
  isImageFilename,
  '$property must be an uploaded image filename',
);

/** A bare filename, or a URL on our CDN or a known sign-in picture host. */
export const IsAvatarRef = makeDecorator(
  'isAvatarRef',
  isAllowedAvatar,
  '$property must be an uploaded image or a sign-in profile picture',
);
