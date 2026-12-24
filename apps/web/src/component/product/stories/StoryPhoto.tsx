import Image from 'next/image';
import { cn } from '@/lib/utils';
import type { StoryPhoto as Photo } from './stories';

/** Fills its parent. A photo that is not from the team says so. */
export function StoryPhoto({
  photo: { src, alt, className, standIn },
  sizes,
  priority,
}: {
  photo: Photo;
  sizes: string;
  priority?: boolean;
}) {
  return (
    <>
      <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className={cn('object-cover', className)} />
      {standIn && (
        <span className="absolute right-2 bottom-2 rounded-[4px] bg-black/65 px-2 py-0.5 text-[13px] text-white">
          Stand-in photo
        </span>
      )}
    </>
  );
}
