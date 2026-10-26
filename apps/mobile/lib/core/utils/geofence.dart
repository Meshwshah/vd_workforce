import 'dart:math' as math;

/// Geospatial Geofence Utility for Flutter Mobile App (Day 43)
/// Computes great-circle distance in meters using the Haversine formula,
/// matching the central server's authoritative calculation in @vd/shared.

class GeofenceResult {
  final bool isWithin;
  final int distanceMeters;

  const GeofenceResult({
    required this.isWithin,
    required this.distanceMeters,
  });
}

class GeofenceCalculator {
  static const double earthRadiusMeters = 6371000.0;

  static double _toRadians(double degrees) => degrees * math.pi / 180.0;

  /// Computes great-circle distance in meters between two lat/lng coordinates.
  static int calculateHaversineDistanceMeters(
    double lat1,
    double lon1,
    double lat2,
    double lon2,
  ) {
    final dLat = _toRadians(lat2 - lat1);
    final dLon = _toRadians(lon2 - lon1);

    final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
        math.cos(_toRadians(lat1)) *
            math.cos(_toRadians(lat2)) *
            math.sin(dLon / 2) *
            math.sin(dLon / 2);

    final c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a));
    return (earthRadiusMeters * c).round();
  }

  /// Checks whether coordinate point (lat, lon) is strictly within radiusMeters of site (siteLat, siteLon).
  static GeofenceResult isWithinGeofence({
    required double workerLat,
    required double workerLon,
    required double siteLat,
    required double siteLon,
    required int radiusMeters,
  }) {
    final distanceMeters = calculateHaversineDistanceMeters(
      workerLat,
      workerLon,
      siteLat,
      siteLon,
    );
    return GeofenceResult(
      isWithin: distanceMeters <= radiusMeters,
      distanceMeters: distanceMeters,
    );
  }
}
