'use client';

import Image from 'next/image';
import heroPhoto from '@/assets/product-hero-las-americas.jpg';
import { ctaPrimary, ctaSecondary } from './primitives';

/**
 * Drone photo of a real restoration site. The tree points and the dashed site
 * line are part of the image file, not drawn here.
 *
 * On large screens it runs under the end of the text column and fades out to
 * the left; below `lg` it sits under the text and fades out at the top.
 */
function HeroPhoto() {
  return (
    <div className="relative h-[300px] sm:h-[380px] lg:absolute lg:inset-y-0 lg:right-0 lg:h-auto lg:w-[62%] xl:w-[70%]">
      <Image
        src={heroPhoto}
        alt="Drone photo of open land and forest at Las Américas 1 in Yucatán, Mexico, with single trees marked as points and the project site as a dashed line"
        fill
        priority
        sizes="(min-width: 1280px) 70vw, (min-width: 1024px) 62vw, 100vw"
        className="object-cover object-[40%_center] [mask-image:linear-gradient(180deg,transparent_0,#000_30%)] lg:[mask-image:linear-gradient(90deg,transparent_0,rgba(0,0,0,.25)_14%,rgba(0,0,0,.75)_30%,#000_44%)]"
      />
      <div className="absolute right-3 bottom-[9px] max-w-[90%] text-right text-[10.5px] leading-[1.4] text-white [text-shadow:0_1px_3px_rgba(0,0,0,.75)]">
        <span className="font-bold">Las Américas 1, Yucatán Restoration, Mexico</span>
        <br />
        Photo: Plant-for-the-Planet
      </div>
    </div>
  );
}

export function Hero({ onOpenDashboard }: { onOpenDashboard: () => void }) {
  return (
    <div id="top" className="relative lg:min-h-[600px] overflow-hidden bg-tm-cream">
      <div className="relative z-[2] max-w-[560px] px-5 py-16 sm:px-8 md:px-14 lg:pt-[88px] lg:pb-20">
        <div className="mb-3 text-[15px] font-extrabold tracking-[.2px] text-tm-green">
          The open-source tree monitoring app
        </div>
        <h1 className="mb-[18px] text-pretty text-4xl leading-[1.02] font-extrabold tracking-[-1.2px] text-tm-ink sm:text-5xl lg:text-[60px] lg:tracking-[-1.8px]">
          Monitor, track and register trees.
        </h1>
        <p className="mb-[26px] max-w-[520px] text-lg leading-[1.6] text-tm-body">
          Let your restoration work tell its story with data. Record trees and interventions offline in the field,
          track survival on the dashboard, and export raw GeoJSON into QGIS or ArcGIS whenever you want it.
        </p>
        <div className="mb-[22px] flex flex-wrap gap-3">
          <button type="button" onClick={onOpenDashboard} className={ctaPrimary()}>
            Open the Dashboard
          </button>
          <a href="#download" className={ctaSecondary()}>
            Download the App
          </a>
        </div>
        <p className="text-[13px] font-bold text-tm-muted">
          Free to start, and always free for non-profits, small teams and Forest Cloud projects.
        </p>
      </div>

      <HeroPhoto />
    </div>
  );
}
