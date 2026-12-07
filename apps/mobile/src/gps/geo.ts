const EARTH_RADIUS_M = 6371008.8
const toRad = (d: number) => (d * Math.PI) / 180

// Great-circle distance in metres. Plain haversine: exact enough at the
// metre scale every GPS check here works at, and it needs no turf import in
// the code paths that run once a second.
export const distanceMeters = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}
