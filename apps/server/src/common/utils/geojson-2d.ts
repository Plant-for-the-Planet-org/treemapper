const to2DCoordinates = (coordinates: any): any => {
  if (!Array.isArray(coordinates)) return coordinates;
  if (typeof coordinates[0] === 'number') return coordinates.slice(0, 2);
  return coordinates.map(to2DCoordinates);
};

/**
 * GeoJSON without heights. The location columns hold two numbers per point and
 * Postgres refuses a third ("Geometry has Z dimension"). The mobile app sends
 * one, always 0, for a record that applies to an entire site.
 */
export function to2DGeoJSON<T>(input: T): T {
  const geo = input as any;
  if (!geo || typeof geo !== 'object') return input;
  if (Array.isArray(geo.features)) return { ...geo, features: geo.features.map(to2DGeoJSON) };
  if (geo.geometry) return { ...geo, geometry: to2DGeoJSON(geo.geometry) };
  if (Array.isArray(geo.coordinates)) return { ...geo, coordinates: to2DCoordinates(geo.coordinates) };
  return input;
}
