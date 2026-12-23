'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Maximize2, X } from 'lucide-react';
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
 * Walks `sources` one load error at a time. `src` is null once all have
 * failed. Resets when the list changes.
 */
function useFallbackSource(sources: string[]) {
  const [index, setIndex] = useState(0);
  const key = sources.join('|');
  useEffect(() => setIndex(0), [key]);
  return {
    src: index < sources.length ? sources[index] : null,
    onError: () => setIndex((i) => i + 1),
  };
}

function ImageUnavailable({ className }: { className?: string }) {
  return (
    <div className={`${className ?? ''} flex items-center justify-center bg-gray-50 text-sm text-gray-500`}>
      Image not available
    </div>
  );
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
  const { src, onError } = useFallbackSource(sources);
  if (!src) return <ImageUnavailable className={className} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} onError={onError} />
  );
}

/** The whole photo over a dark overlay. Escape, the X or a click outside closes it. */
function ImageViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    // The overlay covers the page, so stop the page behind it from scrolling.
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const button =
    'w-8 h-8 inline-flex items-center justify-center rounded-[3px] hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-50 bg-black/85 flex flex-col"
      onClick={onClose}
    >
      <div className="flex items-center justify-end gap-1 px-4 py-3 text-white/80 flex-none">
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          aria-label="Open original in a new tab"
          title="Open original in a new tab"
          className={button}
        >
          <ExternalLink className="w-4 h-4" />
        </a>
        <button onClick={onClose} aria-label="Close" title="Close" className={button}>
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center px-4 pb-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          onClick={(e) => e.stopPropagation()}
          className="max-h-full max-w-full object-contain"
        />
      </div>
    </div>
  );
}

/**
 * A FallbackImage that opens the whole photo full screen when clicked. The
 * preview may crop (object-cover); the viewer never does. The viewer reuses
 * the address that already loaded, so it does not walk the folders again.
 */
export function ExpandableImage({
  sources,
  alt,
  className,
}: {
  sources: string[];
  alt: string;
  className?: string;
}) {
  const { src, onError } = useFallbackSource(sources);
  const [open, setOpen] = useState(false);

  if (!src) return <ImageUnavailable className={className} />;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`View ${alt.toLowerCase()} full screen`}
        title="View full screen"
        className="group relative block w-full max-w-md cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className={className} onError={onError} />
        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-[6px] bg-black/60 px-2 py-1 text-xs text-white opacity-80 transition-opacity group-hover:opacity-100">
          <Maximize2 className="w-3 h-3" />
          View full
        </span>
      </button>
      {open && <ImageViewer src={src} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}
