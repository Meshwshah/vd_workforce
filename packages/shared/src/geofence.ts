/**
 * Geospatial Geofence Utility (Day 20 Foundation)
 * Server-authoritative distance calculation using Haversine formula
 */

/**
 * Computes great-circle distance in meters between two lat/lng coordinates using the Haversine formula.
 */
export function calculateHaversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Checks whether coordinate point (lat, lon) is strictly within radiusMeters of site (siteLat, siteLon).
 */
export function isWithinGeofence(
  lat: number,
  lon: number,
  siteLat: number,
  siteLon: number,
  radiusMeters: number,
): { isWithin: boolean; distanceMeters: number } {
  const distanceMeters = calculateHaversineDistanceMeters(lat, lon, siteLat, siteLon);
  return {
    isWithin: distanceMeters <= radiusMeters,
    distanceMeters,
  };
}
