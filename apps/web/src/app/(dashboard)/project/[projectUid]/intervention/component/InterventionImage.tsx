'use client';

import { useEffect, useState } from 'react';
import { cdnUrl } from '@/lib/cdn';

/**
 * Where an intervention's image file can live. Edit intervention uploads to
 * `intervention`, but the mobile app and the web "new intervention" upload
 * store it under `tree`, and app builds already in the field cannot change.
 * The database keeps only a bare filename, so the folders are tried in order.
 */
const INTERVENTION_IMAGE_FOLDERS = ['intervention', 'tree'] as const;

/** Every address an intervention image filename may be served from, in order. */
export function interventionImageSources(filename: string | null | undefined): string[] {
  return INTERVENTION_IMAGE_FOLDERS
    .map((folder) => cdnUrl(folder, filename))
    .filter((url): url is string => !!url);
}

/**
 * An <img> that moves to the next source when one fails to load, and shows a
 * quiet note (never a broken image) once all of them have failed.
 */
export function FallbackImage({
  sources,
  alt,
  className,
}: {
  sources: string[];
  alt: string;
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const key = sources.join('|');
  useEffect(() => setIndex(0), [key]);

  if (index >= sources.length) {
    return (
      <div className={`${className ?? ''} flex items-center justify-center bg-gray-50 text-sm text-gray-500`}>
        Image not available
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={sources[index]} alt={alt} className={className} onError={() => setIndex((i) => i + 1)} />
  );
}
