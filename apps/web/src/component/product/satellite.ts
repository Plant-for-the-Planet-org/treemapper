/**
 * Satellite imagery from Esri World Imagery, the same source the dashboard
 * map uses. `imageSR=4326` keeps the picture linear in lon/lat, so the site
 * outlines below are plain projections of the stored polygons. Keep the bbox
 * and the pixel size in the same aspect: when they differ, Esri quietly widens
 * the extent to fit and every outline drifts off its field. The export
 * answers HTTP 500 below ~0.003 degrees across, or when asked for more pixels
 * than it has (finer than ~5.5e-6 degrees each), so open a new URL once.
 */
export const esri = (bbox: string, w: number, h: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${bbox}&bboxSR=4326&imageSR=4326&size=${w},${h}&format=jpg&f=image`;

/** Four Las Américas sites in Yucatán. */
export const SITES_BBOX = '-90.253,18.657,-90.053,18.807';

/**
 * Las Américas 6, 2, 7a and 7b in the Yucatán project, simplified and
 * projected into a 640x480 picture of `SITES_BBOX`.
 */
export const SITE_OUTLINES = [
  'M431.8 24.1 L533.9 45.6 L529.1 69.9 L558.6 75.9 L543.5 132.7 L550.8 150.8 L496.8 157.5 L444.9 149.6 L453 106.4 L489.3 113.5 L498.2 68.5 L425.5 53.7 Z',
  'M93.5 166.5 L217.9 195.7 L197.4 330.7 L176.9 326.5 L177.6 300.5 L157.8 298.2 L159.1 322.8 L73.4 305.1 Z',
  'M364.7 372.9 L362.9 388.3 L380.1 387.2 L390.2 377.1 L412.4 397.2 L426.3 378.8 L435.9 386.6 L430.1 395.8 L439.6 400.4 L420.1 412.4 L414 436.4 L396.3 433.4 L372.5 436.7 L358.2 431 L356.7 445.9 L354.4 444.4 L350.6 425 L347.5 424.2 L350.7 371.5 Z',
  'M356.3 449.2 L261.7 440.2 L273.1 362.3 L281 366.3 L349.5 371.6 L346.6 421.1 Z',
];
