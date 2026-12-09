'use client';

import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'framer-motion';
import {
  Bell,
  Camera,
  Check,
  ChevronLeft,
  CloudOff,
  CloudUpload,
  Download,
  FileJson,
  FileSpreadsheet,
  Pause,
  Play,
  Search,
  TreePine,
} from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * Animated walkthrough of the TreeMapper flow for the product page.
 *
 * A step list on one side, a device on the other. Each step is a few short
 * scenes; the clock below advances them and the list shows where it is. The
 * screens are plain markup, so wording can be changed in this file without
 * re-shooting anything, but every picture in them is real (see below).
 *
 * Motion rules: it only plays while on screen, it has a pause button (anything
 * that moves for more than 5 seconds needs one), and with reduced motion it
 * does not autoplay and every scene renders in its finished state.
 *
 * The three map screens move: a camera glides over the satellite picture
 * (`useCamera`) while site and plot outlines draw themselves in. Those scenes
 * run longer than the rest (`ms` on the scene) so the move can finish.
 *
 * Colours: only the mobile app's own palette
 * (`apps/mobile/src/utils/constants/colors.ts`), through the `tm-*` tokens.
 * `tm-mist`, `tm-canopy` and `tm-water` are page-only shades, not app colours,
 * so they are not used here.
 */

/* ------------------------------------------------------------------ */
/* Real imagery                                                        */
/* ------------------------------------------------------------------ */

/**
 * Tree photos and sites from Plant-for-the-Planet's own Yucatán Restoration
 * project, so no partner's data is on show. Photos always come from the
 * `production` folder: a dev deploy's MODE would point at a folder that does
 * not hold them.
 */
const TREE_CDN = `${process.env.NEXT_PUBLIC_CDN_BASE}/production/tree`;
const PHOTOS = {
  mahogany: `${TREE_CDN}/1794070358696-tgsgfz.jpg`, // Swietenia macrophylla
  ramon: `${TREE_CDN}/1795714554101-0umdl0.jpg`, // Brosimum alicastrum
  trumpet: `${TREE_CDN}/1795714593073-ff0l1s.jpg`, // Handroanthus chrysanthus
  field: `${TREE_CDN}/1792408422694-ytqgad.jpg`, // restoration field, used as wallpaper
};

/**
 * Satellite imagery from Esri World Imagery, the same source the dashboard
 * map uses. `imageSR=4326` keeps the picture linear in lon/lat, so the site
 * outlines below are plain projections of the stored polygons. The export
 * refuses extents much tighter than ~0.003 degrees (HTTP 500).
 */
const esri = (bbox: string, w: number, h: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${bbox}&bboxSR=4326&imageSR=4326&size=${w},${h}&format=jpg&f=image`;

/**
 * A satellite picture on the lon/lat grid. With `imageSR=4326` a pixel is the
 * same number of degrees both ways, so a coordinate's place in the picture is
 * plain arithmetic (`toPx`). Keep the bbox and the pixel size in the same
 * aspect: when they differ, Esri quietly widens the extent to fit and every
 * outline drawn over the picture drifts off its field.
 */
interface GeoImage {
  src: string;
  west: number;
  north: number;
  pxPerDeg: number;
  width: number;
  height: number;
}

function geoImage(west: number, south: number, east: number, north: number, pxPerDeg: number): GeoImage {
  const width = Math.round((east - west) * pxPerDeg);
  const height = Math.round((north - south) * pxPerDeg);
  return { src: esri(`${west},${south},${east},${north}`, width, height), west, north, pxPerDeg, width, height };
}

type LonLat = readonly [lon: number, lat: number];

const toPx = (img: GeoImage, [lon, lat]: LonLat) =>
  [(lon - img.west) * img.pxPerDeg, (img.north - lat) * img.pxPerDeg] as const;

const lineThrough = (img: GeoImage, points: readonly LonLat[]) =>
  points
    .map((p, i) => {
      const [x, y] = toPx(img, p);
      return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

/** Where the segment a-b crosses the meridian `lon`. */
function atLon(a: LonLat, b: LonLat, lon: number): LonLat {
  const t = (lon - a[0]) / (b[0] - a[0]);
  return [lon, a[1] + t * (b[1] - a[1])];
}

/**
 * The walk to the tree in the GPS scene: the north-west arm of Las Américas 6,
 * wide enough for the camera to start back at the site's corner. The picture
 * is the planted field itself; its rows are visible.
 */
const GPS_MAP = geoImage(-90.1216, 18.7838, -90.1104, 18.8022, 56250);
/** A planted mahogany in Las Américas 6; the GPS scene ends centred on it. */
const GPS_TREE: LonLat = [-90.1135, 18.7935];
/**
 * The corner of Las Américas 6 around the tree, vertices as stored, with both
 * ends cut at the right edge of the camera's opening view, so the line starts
 * drawing on screen rather than off it.
 */
const LA6_SOUTH: LonLat = [-90.10871, 18.78805];
const LA6_SW: LonLat = [-90.12004, 18.79021];
const LA6_NW: LonLat = [-90.11806, 18.79946];
const LA6_NORTH: LonLat = [-90.08617, 18.79274];
const GPS_EAST = -90.1112;
const GPS_SITE_EDGE = lineThrough(GPS_MAP, [
  atLon(LA6_SW, LA6_SOUTH, GPS_EAST),
  LA6_SW,
  LA6_NW,
  atLon(LA6_NW, LA6_NORTH, GPS_EAST),
]);

/** The same spot, closer, for the plot scene. */
const SAT_PLOT = esri('-90.115021,18.792015,-90.112021,18.795015', 460, 460);
/**
 * Four Las Américas sites, for the dashboard map. Fetched at 1.6x and drawn
 * into the same 640x480 space the outlines below use, so the camera can zoom
 * to about 2x without the picture going soft.
 */
const SAT_SITES = esri('-90.253,18.657,-90.053,18.807', 1024, 768);

/* ------------------------------------------------------------------ */
/* The map camera                                                      */
/* ------------------------------------------------------------------ */

/** Where the camera looks: centre x, centre y and width, in the picture's own units. */
type Shot = readonly [x: number, y: number, width: number];

const shotAt = (img: GeoImage, point: LonLat, widthDeg: number): Shot => [...toPx(img, point), widthDeg * img.pxPerDeg];

interface CameraMove {
  /** Width over height of the screen the map fills. */
  aspect: number;
  /** The picture's extent, `[x0, y0, x1, y1]`. The camera never looks past it. */
  bounds: readonly [number, number, number, number];
  /** About how wide the map is on screen, in CSS pixels. Used to keep lines one thickness while zooming. */
  screenWidth: number;
  delay?: number;
  duration: number;
}

/**
 * A point on a smooth curve through every shot (Catmull-Rom), so the camera
 * flies through the middle shots without stopping at each one.
 */
function along(shots: readonly Shot[], t: number): Shot {
  const n = shots.length - 1;
  const s = Math.min(n - 1e-6, Math.max(0, t * n));
  const i = Math.floor(s);
  const u = s - i;
  const p0 = shots[Math.max(0, i - 1)];
  const p1 = shots[i];
  const p2 = shots[i + 1];
  const p3 = shots[Math.min(n, i + 2)];
  const at = (k: 0 | 1 | 2) =>
    0.5 *
    (2 * p1[k] +
      (p2[k] - p0[k]) * u +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u +
      (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u);
  return [at(0), at(1), at(2)];
}

/**
 * Flies an SVG's `viewBox` along `shots`, once, after `delay` ms. Returns the
 * viewBox and `px`, the picture units one CSS pixel covers at the current
 * zoom: multiply a stroke width by it to keep the line the same on screen.
 * Under reduced motion it sits on the last shot.
 */
function useCamera(shots: readonly Shot[], move: CameraMove) {
  const reduce = useReducedMotion();
  const progress = useMotionValue(reduce ? 1 : 0);
  const { delay = 0, duration } = move;

  useEffect(() => {
    if (reduce) return;
    const controls = animate(progress, 1, { delay: delay / 1000, duration: duration / 1000, ease: 'easeInOut' });
    return () => controls.stop();
  }, [progress, reduce, delay, duration]);

  const viewBox = useTransform(progress, t => {
    const [x, y, w] = along(shots, t);
    const h = w / move.aspect;
    const [x0, y0, x1, y1] = move.bounds;
    const left = Math.min(Math.max(x - w / 2, x0), x1 - w);
    const top = Math.min(Math.max(y - h / 2, y0), y1 - h);
    return `${left.toFixed(2)} ${top.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`;
  });
  const px = useTransform(progress, t => along(shots, t)[2] / move.screenWidth);
  return { viewBox, px };
}

/** `initial` for an outline that draws itself in; under reduced motion it is simply there. */
const drawIn = (reduce: boolean | null) => (reduce ? false : { pathLength: 0 });

/**
 * Esri answers `Cache-Control: max-age=0, must-revalidate`, so the browser
 * asks Esri again each time a map scene mounts, and the camera would fly over
 * an empty map for the second or two that takes. So each picture is fetched
 * once (Esri allows CORS) and kept as a blob URL for the life of the page.
 * Three pictures, about half a megabyte; nothing revokes them on purpose.
 */
const mapUrls = new Map<string, string>();
const mapLoads = new Map<string, Promise<string>>();

function loadMap(src: string): Promise<string> {
  let load = mapLoads.get(src);
  if (!load) {
    load = fetch(src)
      .then(res => {
        if (!res.ok) throw new Error(`Esri ${res.status}`);
        return res.blob();
      })
      .then(blob => URL.createObjectURL(blob))
      // Should the fetch fail, the plain URL still works, just not cached.
      .catch(() => src)
      .then(url => {
        mapUrls.set(src, url);
        return url;
      });
    mapLoads.set(src, load);
  }
  return load;
}

/**
 * Renders `children` once the map picture is in memory, so every timer and
 * camera move inside starts with the picture already on screen. Normally that
 * is at once: the section loads all three pictures as it nears the viewport.
 */
function WhenMapReady({ src, children }: { src: string; children: (url: string) => React.ReactNode }) {
  const [url, setUrl] = useState(() => mapUrls.get(src) ?? null);
  useEffect(() => {
    if (url) return;
    let live = true;
    loadMap(src).then(u => {
      if (live) setUrl(u);
    });
    return () => {
      live = false;
    };
  }, [src, url]);
  return url ? <>{children(url)}</> : null;
}

function EsriCredit({ top = false }: { top?: boolean }) {
  return (
    <span
      className={cn(
        'absolute right-1.5 z-[1] text-[7px] font-semibold text-white/80',
        top ? 'top-1' : 'bottom-1',
      )}
    >
      Imagery: Esri
    </span>
  );
}

/** A real photo. Decorative: the whole device is aria-hidden. */
function Photo({ src, className }: { src: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={cn('object-cover', className)} />;
}

type SceneId =
  | 'gps'
  | 'species'
  | 'photo'
  | 'measure'
  | 'sync'
  | 'reminder'
  | 'plot'
  | 'map'
  | 'stats'
  | 'export';

interface Step {
  title: string;
  body: string;
  device: 'phone' | 'browser';
  /** `ms` overrides `SCENE_MS` for a scene that needs longer, such as a camera move. */
  scenes: { id: SceneId; label: string; ms?: number }[];
}

const STEPS: Step[] = [
  {
    title: 'Register trees in the field',
    body: 'GPS, species, photo and size, in seconds. No signal needed.',
    device: 'phone',
    scenes: [
      { id: 'gps', label: 'Lock the GPS point', ms: 4800 },
      { id: 'species', label: 'Pick the species' },
      { id: 'photo', label: 'Take a photo' },
      { id: 'measure', label: 'Add height and diameter' },
    ],
  },
  {
    title: 'Track survival over time',
    body: 'Data syncs when you are back online. Plots remind you when to measure again.',
    device: 'phone',
    scenes: [
      { id: 'sync', label: 'Sync when back online' },
      { id: 'reminder', label: 'Get a remeasurement reminder' },
      { id: 'plot', label: 'Mark each plot tree alive or dead', ms: 4200 },
    ],
  },
  {
    title: 'Report and export the data',
    body: 'Every record lands on the dashboard, ready to share or export.',
    device: 'browser',
    scenes: [
      { id: 'map', label: 'See every site on the map', ms: 6000 },
      { id: 'stats', label: 'Survival and growth, calculated' },
      { id: 'export', label: 'Export GeoJSON or CSV' },
    ],
  },
];

const SCENE_MS = 3200;
const FLAT = STEPS.flatMap((step, stepIndex) =>
  step.scenes.map(scene => ({ ...scene, ms: scene.ms ?? SCENE_MS, stepIndex })),
);
const TICK_MS = 100;

const firstSceneOf = (stepIndex: number) => FLAT.findIndex(s => s.stepIndex === stepIndex);

/* ------------------------------------------------------------------ */
/* Small timing helpers shared by the scenes                           */
/* ------------------------------------------------------------------ */

/** True once `ms` has passed since mount. Always true under reduced motion. */
function useAfter(ms: number) {
  const reduce = useReducedMotion();
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => setDone(true), ms);
    return () => clearTimeout(t);
  }, [ms, reduce]);
  return reduce || done;
}

/** Types `text` out one character at a time, starting after `delay` ms. */
function Typed({ text, delay = 0, speed = 90 }: { text: string; delay?: number; speed?: number }) {
  const reduce = useReducedMotion();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (reduce) return;
    let i = 0;
    let interval: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      interval = setInterval(() => {
        i += 1;
        setCount(i);
        if (i >= text.length && interval) clearInterval(interval);
      }, speed);
    }, delay);
    return () => {
      clearTimeout(start);
      if (interval) clearInterval(interval);
    };
  }, [text, delay, speed, reduce]);
  return <>{reduce ? text : text.slice(0, count)}</>;
}

/** Eases from `from` to `to` once (fast, then settling), after `delay` ms. */
function useTweened(from: number, to: number, delay: number, duration: number) {
  const reduce = useReducedMotion();
  const [n, setN] = useState(from);
  useEffect(() => {
    if (reduce) return;
    let raf = 0;
    const start = setTimeout(() => {
      const t0 = performance.now();
      const frame = (now: number) => {
        const p = Math.min(1, (now - t0) / duration);
        setN(from + (to - from) * (1 - Math.pow(1 - p, 3)));
        if (p < 1) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }, delay);
    return () => {
      clearTimeout(start);
      cancelAnimationFrame(raf);
    };
  }, [from, to, delay, duration, reduce]);
  return reduce ? to : n;
}

/** Counts from 0 to `value` once, after `delay` ms. */
function CountUp({ value, delay = 0, suffix = '' }: { value: number; delay?: number; suffix?: string }) {
  const n = useTweened(0, value, delay, 1100);
  return (
    <>
      {Math.round(n).toLocaleString('en-US')}
      {suffix}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Phone chrome                                                        */
/* ------------------------------------------------------------------ */

/**
 * Phone-style wifi glyph: a fan of three bands. Filled when online, outline
 * only when offline, the way a phone shows a network it is not joined to.
 */
function WifiGlyph({ online }: { online: boolean }) {
  return (
    <svg
      viewBox="0 0 16 12"
      className="h-[11px] w-[15px] overflow-visible transition-[fill] duration-300"
      fill={online ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={online ? 0 : 0.75}
      strokeLinejoin="round"
    >
      <path d="M0.4 3.4 A10.8 10.8 0 0 1 15.6 3.4 L13.8 5.2 A8.2 8.2 0 0 0 2.2 5.2 Z" />
      <path d="M3.05 6.05 A7 7 0 0 1 12.95 6.05 L11.1 7.9 A4.4 4.4 0 0 0 4.9 7.9 Z" />
      <path d="M5.7 8.7 A3.2 3.2 0 0 1 10.3 8.7 L8 11 Z" />
    </svg>
  );
}

function BatteryGlyph() {
  return (
    <svg viewBox="0 0 24 12" className="h-[9px] w-[18px]" fill="none" stroke="currentColor">
      <rect x="0.5" y="0.5" width="20" height="11" rx="3" strokeOpacity={0.45} />
      <rect x="2" y="2" width="14" height="8" rx="1.6" fill="currentColor" stroke="none" />
      <path d="M22.5 4.2 v3.6" strokeWidth={1.4} strokeLinecap="round" strokeOpacity={0.45} />
    </svg>
  );
}

/**
 * Lives on the phone, not in a scene, so it stays put while the screens
 * change underneath it. Scenes leave room for it with `StatusSpacer`.
 */
function StatusBar({ online, dark = false }: { online: boolean; dark?: boolean }) {
  return (
    <div
      className={cn(
        'absolute inset-x-0 top-0 z-10 flex h-7 items-center justify-between px-5 text-[10px] font-extrabold transition-colors duration-300',
        dark ? 'text-white' : 'text-tm-ink',
      )}
    >
      <span>9:41</span>
      <span className="flex items-center gap-1.5">
        <WifiGlyph online={online} />
        <BatteryGlyph />
      </span>
    </div>
  );
}

function StatusSpacer() {
  return <div className="h-7 shrink-0" />;
}

function AppHeader({ title }: { title: string }) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-tm-line px-3">
      <ChevronLeft className="size-4 text-tm-muted" />
      <span className="text-[13px] font-extrabold text-tm-ink">{title}</span>
    </div>
  );
}

function PrimaryButton({ label, pressAt }: { label: string; pressAt?: number }) {
  const pressed = useAfter(pressAt ?? 1e9);
  return (
    <motion.div
      animate={{ scale: pressed && pressAt !== undefined ? [1, 0.94, 1] : 1 }}
      transition={{ duration: 0.3 }}
      className="mx-3 mb-3 rounded-[10px] bg-tm-green py-2.5 text-center text-[12px] font-extrabold text-white"
    >
      {label}
    </motion.div>
  );
}

function Toast({ show, icon, text }: { show: boolean; icon: React.ReactNode; text: string }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-x-3 bottom-3 z-10 flex items-center gap-2 rounded-[10px] bg-tm-ink px-3 py-2.5 text-[11px] font-bold text-white shadow-lg"
        >
          {icon}
          {text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ */
/* Step 1: register                                                    */
/* ------------------------------------------------------------------ */

/**
 * The walk in: the camera starts back at the site's corner and follows the
 * user to the tree, the way the app's follow mode keeps the blue dot centred
 * while the map slides under it. The map area is 218x394 CSS pixels.
 */
const GPS_SHOTS: Shot[] = [
  shotAt(GPS_MAP, [-90.116, 18.793], 0.0095),
  shotAt(GPS_MAP, [-90.1146, 18.7928], 0.0068),
  // Tight enough that no boundary shows at the edges once the pin drops.
  shotAt(GPS_MAP, GPS_TREE, 0.0044),
];
const GPS_CAMERA: CameraMove = {
  aspect: 218 / 394,
  bounds: [0, 0, GPS_MAP.width, GPS_MAP.height],
  screenWidth: 218,
  delay: 150,
  duration: 2500,
};

/**
 * The accuracy pill and ring while the fix settles. Same words and colours as
 * the app's `PinAccuracyBar`: amber from 10 m, green under it.
 */
function GpsFix() {
  const accuracy = useTweened(14, 3, 300, 2300);
  const metres = Math.max(1, Math.round(accuracy));
  const ring = 10 + accuracy * 4;
  return (
    <>
      <span
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#48AADD]/60 bg-[#48AADD]/20"
        style={{ width: ring, height: ring }}
      />
      <div className="absolute left-1/2 top-2 z-[1] flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white py-1 pl-2 pr-2.5 text-[10px] font-bold text-tm-ink tabular-nums shadow-[0_1px_4px_rgba(0,0,0,.15)]">
        <span
          className="size-1.5 rounded-full transition-colors duration-300"
          style={{ background: metres < 10 ? '#007A49' : '#FDD015' }}
        />
        GPS ±{metres} m
      </div>
    </>
  );
}

function GpsScene() {
  return (
    <>
      <StatusSpacer />
      <AppHeader title="New tree" />
      <div className="relative flex-1 overflow-hidden bg-tm-edge">
        <WhenMapReady src={GPS_MAP.src}>{src => <GpsMap src={src} />}</WhenMapReady>
      </div>
    </>
  );
}

function GpsMap({ src }: { src: string }) {
  const reduce = useReducedMotion();
  const locked = useAfter(3200);
  const { viewBox, px } = useCamera(GPS_SHOTS, GPS_CAMERA);
  const edgeWidth = useTransform(px, v => v * 2);
  return (
    <>
      <motion.svg viewBox={viewBox} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <image href={src} width={GPS_MAP.width} height={GPS_MAP.height} />
        {/* The site boundary, a plain white line like the app draws on satellite. */}
        <motion.path
          d={GPS_SITE_EDGE}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={edgeWidth}
          strokeLinejoin="round"
          strokeLinecap="round"
          initial={drawIn(reduce)}
          animate={{ pathLength: 1 }}
          transition={{ delay: 0.1, duration: 1.4, ease: 'easeInOut' }}
        />
      </motion.svg>
      <EsriCredit top />
      <GpsFix />

      {/* GPS dot with a pulsing ring, and the tree pin that drops onto it
          once the camera has arrived. The camera ends centred on the real
          tree, so the dot sits at 50%. */}
      <div className="absolute left-1/2 top-1/2">
        <motion.span
          className="absolute -left-6 -top-6 size-12 rounded-full bg-[#48AADD]"
          animate={{ scale: [0.4, 1.4], opacity: [0.45, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
        />
        <span className="absolute -left-[7px] -top-[7px] size-3.5 rounded-full border-[2.5px] border-white bg-[#48AADD] shadow" />
        <motion.div
          className="absolute bottom-0 left-0 -translate-x-1/2"
          initial={{ y: -70, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: reduce ? 0 : 2.75, type: 'spring', stiffness: 320, damping: 18 }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/pins/SingleTreePin.svg" alt="" className="h-9 max-w-none" />
        </motion.div>
      </div>

      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: locked ? 0 : '100%' }}
        transition={{ type: 'spring', stiffness: 260, damping: 28 }}
        className="absolute inset-x-0 bottom-0 z-[2] rounded-t-[16px] bg-white pt-3 shadow-[0_-4px_16px_rgba(0,0,0,.08)]"
      >
        <div className="mb-3 flex items-center gap-2.5 px-4">
          <span className="flex size-7 items-center justify-center rounded-full bg-tm-edge">
            <Check className="size-4 text-tm-green" strokeWidth={3} />
          </span>
          <div>
            <div className="text-[12px] font-extrabold text-tm-ink">Location locked</div>
            <div className="text-[10px] font-semibold text-tm-muted">Accuracy 3 m</div>
          </div>
        </div>
        <PrimaryButton label="Use this point" pressAt={4100} />
      </motion.div>
    </>
  );
}

/** The first one is the species in the photo the rest of step 1 uses. */
const SPECIES = [
  { name: 'Swietenia macrophylla', local: 'Big-leaf mahogany' },
  { name: 'Swietenia mahagoni', local: 'West Indian mahogany' },
  { name: 'Swietenia humilis', local: 'Pacific coast mahogany' },
];

function SpeciesScene() {
  const listed = useAfter(1100);
  const picked = useAfter(1900);
  return (
    <>
      <StatusSpacer />
      <AppHeader title="Species" />
      <div className="flex-1 px-3 pt-3">
        <div className="mb-3 flex items-center gap-2 rounded-[10px] border border-tm-rule bg-white px-3 py-2 text-[12px] font-semibold text-tm-ink">
          <Search className="size-3.5 text-tm-muted" />
          <span>
            <Typed text="Swietenia" delay={150} />
          </span>
          <motion.span
            className="-ml-1.5 h-3.5 w-px bg-tm-green"
            animate={{ opacity: [1, 0] }}
            transition={{ duration: 0.6, repeat: Infinity }}
          />
        </div>
        <div className="mb-2 text-[9px] font-extrabold tracking-[1px] text-tm-muted uppercase">
          From 60,000+ species
        </div>
        <div className="flex flex-col gap-1.5">
          {SPECIES.map((s, i) => {
            const selected = picked && i === 0;
            return (
              <motion.div
                key={s.name}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: listed ? 1 : 0, y: listed ? 0 : 6 }}
                transition={{ delay: i * 0.08 }}
                className={cn(
                  'flex items-center gap-2.5 rounded-[10px] border px-2.5 py-2 transition-colors',
                  selected ? 'border-tm-green bg-tm-edge' : 'border-tm-line bg-white',
                )}
              >
                <span className="flex size-7 items-center justify-center rounded-[8px] bg-tm-edge">
                  <TreePine className="size-3.5 text-tm-green" />
                </span>
                <div className="flex-1">
                  <div className="text-[11px] font-extrabold text-tm-ink italic">{s.name}</div>
                  <div className="text-[9.5px] font-semibold text-tm-muted">{s.local}</div>
                </div>
                {selected && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="flex size-4 items-center justify-center rounded-full bg-tm-green"
                  >
                    <Check className="size-2.5 text-white" strokeWidth={4} />
                  </motion.span>
                )}
              </motion.div>
            );
          })}
        </div>
      </div>
      <PrimaryButton label="Continue" pressAt={2500} />
    </>
  );
}

function PhotoScene() {
  const reduce = useReducedMotion();
  const shot = useAfter(1300);
  return (
    <div className="relative flex flex-1 flex-col bg-tm-ink">
      <StatusSpacer />
      <div className="px-4 pt-1 text-center text-[11px] font-bold text-white/80">Photo of the tree</div>
      <div className="relative mx-4 mt-3 flex-1 overflow-hidden rounded-[12px] bg-tm-body">
        <Photo src={PHOTOS.mahogany} className="absolute inset-0 h-full w-full" />
        {/* Viewfinder corners */}
        {['left-3 top-3 border-l-2 border-t-2', 'right-3 top-3 border-r-2 border-t-2', 'left-3 bottom-3 border-l-2 border-b-2', 'right-3 bottom-3 border-r-2 border-b-2'].map(
          c => (
            <span key={c} className={cn('absolute size-5 border-white/80', c)} />
          ),
        )}
        {!reduce && (
          <motion.div
            className="absolute inset-0 bg-white"
            initial={{ opacity: 0 }}
            animate={{ opacity: shot ? [0, 0.9, 0] : 0 }}
            transition={{ duration: 0.4 }}
          />
        )}
      </div>
      <div className="relative flex h-24 shrink-0 items-center justify-center">
        <AnimatePresence>
          {shot && (
            <motion.div
              initial={{ scale: 0.4, opacity: 0, x: 40 }}
              animate={{ scale: 1, opacity: 1, x: 0 }}
              transition={{ delay: 0.25 }}
              className="absolute left-6 size-11 overflow-hidden rounded-[8px] border-2 border-white bg-tm-body"
            >
              <Photo src={PHOTOS.mahogany} className="h-full w-full" />
              <span className="absolute right-0.5 top-0.5 flex size-3.5 items-center justify-center rounded-full bg-tm-lime">
                <Check className="size-2.5 text-white" strokeWidth={4} />
              </span>
            </motion.div>
          )}
        </AnimatePresence>
        <motion.div
          animate={{ scale: shot ? [1, 0.85, 1] : 1 }}
          transition={{ duration: 0.3 }}
          className="flex size-14 items-center justify-center rounded-full border-[3px] border-white"
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-white">
            <Camera className="size-5 text-tm-ink" />
          </span>
        </motion.div>
      </div>
    </div>
  );
}

function Field({ label, value, unit, delay }: { label: string; value: string; unit: string; delay: number }) {
  return (
    <div className="mb-2.5">
      <div className="mb-1 text-[10px] font-bold text-tm-muted">{label}</div>
      <div className="flex items-center justify-between rounded-[10px] border border-tm-rule bg-white px-3 py-2 text-[13px] font-extrabold text-tm-ink">
        <span className="min-h-[18px]">
          <Typed text={value} delay={delay} speed={160} />
        </span>
        <span className="text-[11px] font-bold text-tm-muted">{unit}</span>
      </div>
    </div>
  );
}

function MeasureScene() {
  const saved = useAfter(2100);
  return (
    <>
      <StatusSpacer />
      <AppHeader title="Measurements" />
      <div className="relative flex-1 px-3 pt-3">
        <div className="mb-3 flex items-center gap-2.5 rounded-[10px] bg-tm-edge px-2.5 py-2">
          <Photo src={PHOTOS.mahogany} className="size-8 rounded-[6px] bg-tm-body" />
          <div>
            <div className="text-[11px] font-extrabold text-tm-ink italic">Swietenia macrophylla</div>
            <div className="text-[9.5px] font-semibold text-tm-muted">Single tree · GPS locked</div>
          </div>
        </div>
        <Field label="Height" value="0.6" unit="m" delay={300} />
        <Field label="Diameter at base" value="1.2" unit="cm" delay={1000} />
        <Toast
          show={saved}
          icon={<CloudOff className="size-3.5 shrink-0 text-tm-lime" />}
          text="Saved on this phone. Syncs later."
        />
      </div>
      <PrimaryButton label="Save tree" pressAt={1800} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2: track                                                       */
/* ------------------------------------------------------------------ */

/** Real records from the Yucatán project, each with the photo taken in the field. */
const SYNC_ROWS = [
  { photo: PHOTOS.mahogany, name: 'Swietenia macrophylla', meta: 'Single tree · 0.6 m' },
  { photo: PHOTOS.ramon, name: 'Brosimum alicastrum', meta: 'Single tree · 0.3 m' },
  { photo: PHOTOS.trumpet, name: 'Handroanthus chrysanthus', meta: 'Single tree · 0.4 m' },
];

function SyncRow({ row, doneAt }: { row: (typeof SYNC_ROWS)[number]; doneAt: number }) {
  const done = useAfter(doneAt);
  return (
    <div className="flex items-center gap-2.5 rounded-[10px] border border-tm-line bg-white px-2.5 py-2">
      <Photo src={row.photo} className="size-9 shrink-0 rounded-[6px] bg-tm-edge" />
      <div className="min-w-0 flex-1">
        <div className="text-[10.5px] leading-tight font-extrabold text-tm-ink italic">{row.name}</div>
        <div className="text-[9.5px] font-semibold text-tm-muted">{row.meta}</div>
      </div>
      <span
        className={cn(
          'flex size-5 shrink-0 items-center justify-center rounded-full transition-colors duration-300',
          done ? 'bg-tm-green' : 'bg-tm-edge',
        )}
      >
        {done ? (
          <Check className="size-3 text-white" strokeWidth={3.5} />
        ) : (
          <CloudUpload className="size-3 text-tm-green" />
        )}
      </span>
    </div>
  );
}

function SyncScene() {
  const reduce = useReducedMotion();
  const done = useAfter(2100);
  return (
    <>
      <StatusSpacer />
      <AppHeader title="Sync" />
      <div className="flex flex-1 flex-col px-3 pt-3">
        <div className="mb-0.5 text-[13px] font-extrabold text-tm-ink">{done ? 'All synced' : 'Back online'}</div>
        <div className="mb-2.5 text-[10.5px] font-semibold text-tm-muted">
          {done ? '42 trees uploaded to your project' : 'Uploading 42 trees'}
        </div>
        <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-tm-line">
          <motion.div
            className="h-full rounded-full bg-tm-green"
            initial={{ width: reduce ? '100%' : '0%' }}
            animate={{ width: '100%' }}
            transition={{ duration: 1.6, delay: 0.3, ease: 'easeInOut' }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          {SYNC_ROWS.map((row, i) => (
            <SyncRow key={row.name} row={row} doneAt={700 + i * 500} />
          ))}
        </div>
      </div>
    </>
  );
}

function ReminderScene() {
  const show = useAfter(500);
  return (
    <div className="relative flex flex-1 flex-col">
      {/* Wallpaper: a real restoration field, darkened so the clock reads */}
      <Photo src={PHOTOS.field} className="absolute inset-0 h-full w-full bg-tm-green" />
      <div className="absolute inset-0 bg-black/35" />
      <StatusSpacer />
      <div className="relative mt-6 text-center text-white">
        <div className="text-[44px] leading-none font-extrabold tracking-tight">9:41</div>
        <div className="mt-1 text-[11px] font-semibold text-white/75">Tuesday, 14 April</div>
      </div>
      <AnimatePresence>
        {show && (
          <motion.div
            initial={{ y: -30, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className="relative mx-3 mt-6 rounded-[14px] bg-white/95 p-3 shadow-lg"
          >
            <div className="mb-1.5 flex items-center gap-1.5">
              <span className="flex size-4 items-center justify-center rounded-[4px] bg-tm-green">
                <TreePine className="size-2.5 text-white" />
              </span>
              <span className="text-[9.5px] font-extrabold tracking-[.5px] text-tm-muted uppercase">TreeMapper</span>
              <span className="ml-auto text-[9.5px] font-semibold text-tm-muted">now</span>
            </div>
            <div className="flex items-start gap-2">
              <Bell className="mt-0.5 size-3.5 shrink-0 text-tm-green" />
              <div>
                <div className="text-[12px] font-extrabold text-tm-ink">Plot 14 is due for remeasurement</div>
                <div className="text-[10.5px] font-semibold text-tm-body">Last measured 6 months ago</div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const PLOT_TREES = [
  { x: 84, y: 66, alive: true },
  { x: 150, y: 74, alive: true },
  { x: 74, y: 132, alive: true },
  { x: 156, y: 138, alive: false },
  { x: 116, y: 40, alive: true },
  { x: 118, y: 168, alive: true },
];

/**
 * Arriving at the plot: the camera pulls back from its centre while the plot
 * ring draws itself, then the tree tags appear and get checked one by one.
 * The map is about 194 CSS pixels wide on the phone.
 */
const PLOT_SHOTS: Shot[] = [
  [115, 104, 150],
  [115, 104, 230],
];
const PLOT_CAMERA: CameraMove = {
  aspect: 230 / 210,
  bounds: [0, -10, 230, 220],
  screenWidth: 194,
  delay: 100,
  duration: 1400,
};
const PLOT_TAGS_AT = 1.15;
const PLOT_CHECKS_AT = 1500;

function PlotScene() {
  return <WhenMapReady src={SAT_PLOT}>{src => <PlotView src={src} />}</WhenMapReady>;
}

function PlotView({ src }: { src: string }) {
  const reduce = useReducedMotion();
  const ringId = `plot-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { viewBox } = useCamera(PLOT_SHOTS, PLOT_CAMERA);
  const [checked, setChecked] = useState(reduce ? PLOT_TREES.length : 0);
  useEffect(() => {
    if (reduce) return;
    const timers = PLOT_TREES.map((_, i) => setTimeout(() => setChecked(i + 1), PLOT_CHECKS_AT + i * 280));
    return () => timers.forEach(clearTimeout);
  }, [reduce]);
  const all = checked === PLOT_TREES.length;
  const alive = PLOT_TREES.slice(0, checked).filter(t => t.alive).length;
  const dead = checked - alive;

  return (
    <>
      <StatusSpacer />
      <AppHeader title="Plot 14 · Remeasure" />
      <div className="flex flex-1 flex-col px-3 pt-2">
        <div className="relative overflow-hidden rounded-[10px] bg-tm-edge">
          <motion.svg viewBox={viewBox} className="block w-full">
            <image href={src} x="0" y="-10" width="230" height="230" preserveAspectRatio="xMidYMid slice" />
            {/* The ring is dashed, and a drawn dash pattern would fight the
                dashes, so a mask draws round instead and uncovers it. */}
            <defs>
              <mask id={ringId}>
                <g transform="rotate(-90 115 104)">
                  <motion.circle
                    cx="115"
                    cy="104"
                    r="88"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="8"
                    initial={drawIn(reduce)}
                    animate={{ pathLength: 1 }}
                    transition={{ delay: 0.2, duration: 1.1, ease: 'easeInOut' }}
                  />
                </g>
              </mask>
            </defs>
            <motion.circle
              cx="115"
              cy="104"
              r="88"
              fill="rgba(255,255,255,.1)"
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 1, duration: 0.4 }}
            />
            <circle
              cx="115"
              cy="104"
              r="88"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeDasharray="7 5"
              mask={`url(#${ringId})`}
            />
            <circle cx="115" cy="104" r="3.5" fill="#FFFFFF" />
            {PLOT_TREES.map((t, i) => {
              const done = i < checked;
              const fill = !done ? '#FFFFFF' : t.alive ? '#007A49' : '#EB5757';
              return (
                <motion.g
                  key={`tag-${i}`}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: PLOT_TAGS_AT + i * 0.05, duration: 0.25 }}
                >
                  <circle cx={t.x} cy={t.y} r="10" fill={fill} stroke={done ? '#FFFFFF' : '#828282'} strokeWidth="1.5" />
                  {done ? (
                    t.alive ? (
                      <path d={`M${t.x - 4} ${t.y} l3 3 l5 -6`} stroke="#fff" strokeWidth="2.2" fill="none" />
                    ) : (
                      <path
                        d={`M${t.x - 3.5} ${t.y - 3.5} l7 7 M${t.x + 3.5} ${t.y - 3.5} l-7 7`}
                        stroke="#fff"
                        strokeWidth="2.2"
                      />
                    )
                  ) : (
                    <text x={t.x} y={t.y + 3.5} fontSize="9" fontWeight="800" textAnchor="middle" fill="#4D5153">
                      {i + 1}
                    </text>
                  )}
                </motion.g>
              );
            })}
          </motion.svg>
          <EsriCredit />
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-[10px] bg-tm-edge py-2">
            <div className="text-[15px] font-extrabold text-tm-green">{alive}</div>
            <div className="text-[9px] font-bold text-tm-muted">Alive</div>
          </div>
          <div className="rounded-[10px] bg-[#FBDDDD] py-2">
            <div className="text-[15px] font-extrabold text-[#EB5757]">{dead}</div>
            <div className="text-[9px] font-bold text-tm-muted">Dead</div>
          </div>
          <div className={cn('rounded-[10px] py-2 transition-colors', all ? 'bg-tm-green' : 'bg-tm-line')}>
            <div className={cn('text-[15px] font-extrabold', all ? 'text-white' : 'text-tm-muted')}>
              {all ? `${Math.round((alive / PLOT_TREES.length) * 100)}%` : '-'}
            </div>
            <div className={cn('text-[9px] font-bold', all ? 'text-white/80' : 'text-tm-muted')}>Survival</div>
          </div>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Step 3: report                                                      */
/* ------------------------------------------------------------------ */

/**
 * Las Américas 6, 2, 7a and 7b in the Yucatán project, simplified and
 * projected into the 640x480 space of `SAT_SITES`. `SITE_DRAW_AT` (seconds,
 * same order) is when each outline starts drawing, timed to when the camera
 * is over it.
 */
const SITES = [
  'M431.8 24.1 L533.9 45.6 L529.1 69.9 L558.6 75.9 L543.5 132.7 L550.8 150.8 L496.8 157.5 L444.9 149.6 L453 106.4 L489.3 113.5 L498.2 68.5 L425.5 53.7 Z',
  'M93.5 166.5 L217.9 195.7 L197.4 330.7 L176.9 326.5 L177.6 300.5 L157.8 298.2 L159.1 322.8 L73.4 305.1 Z',
  'M364.7 372.9 L362.9 388.3 L380.1 387.2 L390.2 377.1 L412.4 397.2 L426.3 378.8 L435.9 386.6 L430.1 395.8 L439.6 400.4 L420.1 412.4 L414 436.4 L396.3 433.4 L372.5 436.7 L358.2 431 L356.7 445.9 L354.4 444.4 L350.6 425 L347.5 424.2 L350.7 371.5 Z',
  'M356.3 449.2 L261.7 440.2 L273.1 362.3 L281 366.3 L349.5 371.6 L346.6 421.1 Z',
];
const SITE_DRAW_AT = [2.3, 0.15, 1.3, 1.1];
const SITE_DRAW_S = 0.8;
const POINTS_AT = 3.9;

/**
 * A flight over the project: Las Américas 2 on the left, down to 7a and 7b,
 * up to 6, then back out to every site at once. The map is about 318 CSS
 * pixels wide in the browser frame.
 */
const MAP_SHOTS: Shot[] = [
  [165, 250, 330],
  [352, 356, 330],
  [475, 124, 330],
  [320, 240, 640],
];
const MAP_CAMERA: CameraMove = {
  aspect: 640 / 480,
  bounds: [0, 0, 640, 480],
  screenWidth: 318,
  delay: 100,
  duration: 4400,
};

/** Planting points inside the sites; the first is the mahogany from step 1. */
const SITE_POINTS = [
  [446, 43],
  [505, 100],
  [470, 138],
  [146, 247],
  [120, 200],
  [185, 280],
  [390, 410],
  [308, 404],
];

function MapScene() {
  return <WhenMapReady src={SAT_SITES}>{src => <MapView src={src} />}</WhenMapReady>;
}

function MapView({ src }: { src: string }) {
  const reduce = useReducedMotion();
  const { viewBox, px } = useCamera(MAP_SHOTS, MAP_CAMERA);
  const edgeWidth = useTransform(px, v => v * 2);
  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[12px] font-extrabold text-tm-ink">Project overview</span>
        <span className="flex gap-1.5">
          <span className="rounded-full bg-tm-edge px-2 py-0.5 text-[9px] font-extrabold text-tm-green">4 sites</span>
          <span className="rounded-full bg-tm-edge px-2 py-0.5 text-[9px] font-extrabold text-tm-green">
            12,480 trees
          </span>
        </span>
      </div>
      <div className="relative flex-1 overflow-hidden rounded-[8px] bg-tm-edge">
        <motion.svg viewBox={viewBox} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
          <image href={src} width="640" height="480" />
          {SITES.map((d, i) => (
            <motion.path
              key={d}
              d={d}
              fill="rgba(104,176,48,.28)"
              stroke="#FFFFFF"
              strokeWidth={edgeWidth}
              strokeLinejoin="round"
              strokeLinecap="round"
              initial={reduce ? false : { pathLength: 0, fillOpacity: 0 }}
              animate={{ pathLength: 1, fillOpacity: 1 }}
              transition={{
                pathLength: { delay: SITE_DRAW_AT[i], duration: SITE_DRAW_S, ease: 'easeInOut' },
                fillOpacity: { delay: SITE_DRAW_AT[i] + SITE_DRAW_S - 0.2, duration: 0.5 },
              }}
            />
          ))}
          {SITE_POINTS.map(([x, y], i) => (
            <motion.circle
              key={i}
              cx={x}
              cy={y}
              r="7"
              fill="#007A49"
              stroke="#fff"
              strokeWidth="2.5"
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: reduce ? 0 : POINTS_AT + i * 0.08 }}
              style={{ transformOrigin: 'center', transformBox: 'fill-box' }}
            />
          ))}
        </motion.svg>
        <EsriCredit />
      </div>
    </div>
  );
}

const QUARTERS = [62, 74, 81, 87];

function StatsScene() {
  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 text-[12px] font-extrabold text-tm-ink">Survival and growth</div>
      <div className="mb-3 grid grid-cols-3 gap-2">
        {[
          { label: 'Trees', value: 12480, suffix: '' },
          { label: 'Survival', value: 87, suffix: '%' },
          { label: 'Species', value: 34, suffix: '' },
        ].map((s, i) => (
          <div key={s.label} className="rounded-[8px] border border-tm-line bg-white px-2.5 py-2">
            <div className="text-[9px] font-bold text-tm-muted">{s.label}</div>
            <div className="text-[15px] font-extrabold text-tm-ink">
              <CountUp value={s.value} suffix={s.suffix} delay={200 + i * 150} />
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-1 flex-col rounded-[8px] border border-tm-line bg-white p-2.5">
        <div className="mb-2 text-[9px] font-bold text-tm-muted">Survival rate by visit</div>
        <div className="flex flex-1 items-end gap-2.5">
          {QUARTERS.map((v, i) => (
            <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <motion.div
                className={cn('w-full rounded-t-[4px]', i === QUARTERS.length - 1 ? 'bg-tm-green' : 'bg-tm-lime')}
                initial={{ height: 0 }}
                animate={{ height: `${v}%` }}
                transition={{ delay: 0.6 + i * 0.15, duration: 0.6, ease: 'easeOut' }}
              />
              <span className="text-[8.5px] font-bold text-tm-muted">Visit {i + 1}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ExportScene() {
  const picked = useAfter(700);
  const pressed = useAfter(1400);
  const done = useAfter(1800);
  const formats = [
    { icon: FileJson, name: 'GeoJSON', note: 'With site and tree geometry' },
    { icon: FileSpreadsheet, name: 'CSV', note: 'For Excel, R and Python' },
  ];
  return (
    <div className="relative flex h-full flex-col">
      <div className="mb-2 text-[12px] font-extrabold text-tm-ink">Export data</div>
      <div className="flex flex-col gap-2">
        {formats.map((f, i) => {
          const selected = picked && i === 0;
          return (
            <div
              key={f.name}
              className={cn(
                'flex items-center gap-2.5 rounded-[8px] border px-3 py-2.5 transition-colors',
                selected ? 'border-tm-green bg-tm-edge' : 'border-tm-line bg-white',
              )}
            >
              <f.icon className="size-4 text-tm-green" />
              <div className="flex-1">
                <div className="text-[11px] font-extrabold text-tm-ink">{f.name}</div>
                <div className="text-[9.5px] font-semibold text-tm-muted">{f.note}</div>
              </div>
              <span
                className={cn(
                  'flex size-3.5 items-center justify-center rounded-full border-2',
                  selected ? 'border-tm-green' : 'border-tm-rule',
                )}
              >
                {selected && <span className="size-1.5 rounded-full bg-tm-green" />}
              </span>
            </div>
          );
        })}
      </div>
      <motion.div
        animate={{ scale: pressed ? [1, 0.95, 1] : 1 }}
        transition={{ duration: 0.3 }}
        className="mt-3 flex items-center justify-center gap-1.5 self-start rounded-[8px] bg-tm-green px-4 py-2 text-[11px] font-extrabold text-white"
      >
        <Download className="size-3.5" />
        Download
      </motion.div>
      <Toast
        show={done}
        icon={<Check className="size-3.5 shrink-0 text-tm-lime" strokeWidth={3} />}
        text="project.geojson downloaded"
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Devices                                                             */
/* ------------------------------------------------------------------ */

const PHONE_SCENES: Partial<Record<SceneId, () => React.JSX.Element>> = {
  gps: GpsScene,
  species: SpeciesScene,
  photo: PhotoScene,
  measure: MeasureScene,
  sync: SyncScene,
  reminder: ReminderScene,
  plot: PlotScene,
};

const BROWSER_SCENES: Partial<Record<SceneId, () => React.JSX.Element>> = {
  map: MapScene,
  stats: StatsScene,
  export: ExportScene,
};

/**
 * Screens cross-fade in place. Nothing slides, so the device frame (and the
 * phone's notch and status bar, which sit outside the scenes) stays still and
 * only what is on the screen changes.
 */
const sceneFade = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.3 },
};

/** Network state and status-bar colour per phone screen. */
const PHONE_STATUS: Partial<Record<SceneId, { online: boolean; dark?: boolean }>> = {
  gps: { online: false },
  species: { online: false },
  photo: { online: false, dark: true },
  measure: { online: false },
  sync: { online: true },
  reminder: { online: true, dark: true },
  plot: { online: true },
};

function Phone({ sceneId }: { sceneId: SceneId }) {
  const Scene = PHONE_SCENES[sceneId];
  const status = PHONE_STATUS[sceneId] ?? { online: true };
  return (
    <div className="relative h-[480px] w-[236px] rounded-[38px] bg-tm-ink p-[9px] shadow-[0_24px_60px_rgba(0,60,30,.22)]">
      <div className="relative flex h-full flex-col overflow-hidden rounded-[30px] bg-white">
        <span className="absolute left-1/2 top-1.5 z-20 h-4 w-16 -translate-x-1/2 rounded-full bg-tm-ink" />
        <StatusBar online={status.online} dark={status.dark} />
        <AnimatePresence initial={false}>
          <motion.div key={sceneId} className="absolute inset-0 flex flex-col bg-white" {...sceneFade}>
            {Scene && <Scene />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

const DASH_NAV = ['Overview', 'Interventions', 'Monitoring Plots', 'Species', 'Exports'];
const NAV_FOR: Partial<Record<SceneId, string>> = { map: 'Overview', stats: 'Monitoring Plots', export: 'Exports' };

function Browser({ sceneId }: { sceneId: SceneId }) {
  const Scene = BROWSER_SCENES[sceneId];
  return (
    <div className="w-full max-w-[460px] overflow-hidden rounded-[12px] border border-tm-rule bg-white shadow-[0_24px_60px_rgba(0,60,30,.18)]">
      <div className="flex h-8 items-center gap-1.5 border-b border-tm-line bg-tm-cream px-3">
        <span className="size-2 rounded-full bg-tm-rule" />
        <span className="size-2 rounded-full bg-tm-rule" />
        <span className="size-2 rounded-full bg-tm-rule" />
        <span className="ml-3 rounded-[6px] bg-white px-3 py-0.5 text-[9.5px] font-bold text-tm-muted">
          TreeMapper dashboard
        </span>
      </div>
      <div className="flex h-[300px]">
        <div className="hidden w-[118px] shrink-0 flex-col gap-0.5 border-r border-tm-line p-2 sm:flex">
          {DASH_NAV.map(item => (
            <span
              key={item}
              className={cn(
                'rounded-[6px] px-2 py-1.5 text-[10px] font-bold transition-colors',
                NAV_FOR[sceneId] === item ? 'bg-tm-edge text-tm-green' : 'text-tm-muted',
              )}
            >
              {item}
            </span>
          ))}
        </div>
        <div className="relative flex-1 overflow-hidden p-3">
          <AnimatePresence initial={false}>
            <motion.div key={sceneId} className="absolute inset-3" {...sceneFade}>
              {Scene && <Scene />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

/** Memoised so the 100 ms clock in the parent does not re-render the device. */
const Stage = memo(function Stage({ sceneId, device }: { sceneId: SceneId; device: Step['device'] }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={device}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        className="flex w-full justify-center"
      >
        {device === 'phone' ? <Phone sceneId={sceneId} /> : <Browser sceneId={sceneId} />}
      </motion.div>
    </AnimatePresence>
  );
});

/* ------------------------------------------------------------------ */
/* The section body                                                    */
/* ------------------------------------------------------------------ */

export function AppWalkthrough() {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const inView = useInView(rootRef, { amount: 0.35 });

  const [index, setIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);

  const playing = inView && !paused && !reduce;

  // Warm every picture once the section is near, so no screen opens blank
  // while its photo or satellite image is still on the wire.
  const nearView = useInView(rootRef, { once: true, margin: '400px' });
  useEffect(() => {
    if (!nearView) return;
    Object.values(PHOTOS).forEach(src => {
      new Image().src = src;
    });
    [GPS_MAP.src, SAT_PLOT, SAT_SITES].forEach(loadMap);
  }, [nearView]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setElapsed(e => e + TICK_MS), TICK_MS);
    return () => clearInterval(id);
  }, [playing]);

  const sceneMs = FLAT[index].ms;
  useEffect(() => {
    if (elapsed >= sceneMs) {
      setIndex(i => (i + 1) % FLAT.length);
      setElapsed(0);
    }
  }, [elapsed, sceneMs]);

  const jump = useCallback((to: number) => {
    setIndex(to);
    setElapsed(0);
  }, []);

  const current = FLAT[index];
  const step = STEPS[current.stepIndex];
  const sceneInStep = index - firstSceneOf(current.stepIndex);
  // Scenes differ in length, so the bar measures time, not a count of scenes.
  const stepScenes = FLAT.filter(s => s.stepIndex === current.stepIndex);
  const stepMs = stepScenes.reduce((sum, s) => sum + s.ms, 0);
  const doneMs = stepScenes.slice(0, sceneInStep).reduce((sum, s) => sum + s.ms, 0);
  const stepProgress = (doneMs + Math.min(elapsed, current.ms)) / stepMs;

  return (
    <div ref={rootRef} className="grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_520px] lg:gap-12">
      <div className="order-last lg:order-first">
        <ol className="flex flex-col gap-3">
          {STEPS.map((s, i) => {
            const active = i === current.stepIndex;
            return (
              <li key={s.title}>
                <div
                  className={cn(
                    'rounded-[12px] border p-5 transition-colors',
                    active ? 'border-tm-edge bg-tm-cream' : 'border-transparent bg-transparent',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => jump(firstSceneOf(i))}
                    aria-current={active ? 'step' : undefined}
                    className="flex w-full items-start gap-3 text-left"
                  >
                    <span
                      className={cn(
                        'flex size-7 shrink-0 items-center justify-center rounded-[8px] text-[13px] font-extrabold transition-colors',
                        active ? 'bg-tm-green text-white' : 'bg-tm-line text-tm-muted',
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="flex-1">
                      <span
                        className={cn(
                          'block text-[17px] font-extrabold transition-colors',
                          active ? 'text-tm-ink' : 'text-tm-muted',
                        )}
                      >
                        {s.title}
                      </span>
                      <span className="mt-1 block text-sm leading-[1.6] text-tm-body">{s.body}</span>
                    </span>
                  </button>

                  {active && (
                    <>
                      <ul className="mt-3 ml-10 flex flex-col gap-1">
                        {s.scenes.map((scene, j) => {
                          const at = j === sceneInStep;
                          const past = j < sceneInStep;
                          return (
                            <li key={scene.id}>
                              <button
                                type="button"
                                onClick={() => jump(firstSceneOf(i) + j)}
                                className={cn(
                                  'flex items-center gap-2 text-[13px] transition-colors',
                                  at ? 'font-extrabold text-tm-ink' : past ? 'text-tm-body' : 'text-tm-muted',
                                )}
                              >
                                <span
                                  className={cn(
                                    'flex size-4 items-center justify-center rounded-full border transition-colors',
                                    at
                                      ? 'border-tm-green bg-tm-green'
                                      : past
                                        ? 'border-tm-lime bg-tm-lime'
                                        : 'border-tm-rule bg-white',
                                  )}
                                >
                                  {past && <Check className="size-2.5 text-white" strokeWidth={4} />}
                                  {at && <span className="size-1.5 rounded-full bg-white" />}
                                </span>
                                {scene.label}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      <div className="mt-4 ml-10 h-1 overflow-hidden rounded-full bg-tm-line">
                        <div
                          className="h-full rounded-full bg-tm-green transition-[width] duration-100 ease-linear"
                          style={{ width: `${stepProgress * 100}%` }}
                        />
                      </div>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {!reduce && (
          <button
            type="button"
            onClick={() => setPaused(p => !p)}
            className="mt-4 ml-5 inline-flex items-center gap-1.5 text-[13px] font-extrabold text-tm-green hover:opacity-80"
          >
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
            {paused ? 'Play walkthrough' : 'Pause walkthrough'}
          </button>
        )}
      </div>

      <div
        aria-hidden="true"
        className="order-first flex h-[540px] items-center justify-center overflow-hidden rounded-[16px] bg-tm-edge px-4 lg:order-last"
      >
        <Stage sceneId={current.id} device={step.device} />
      </div>
    </div>
  );
}
