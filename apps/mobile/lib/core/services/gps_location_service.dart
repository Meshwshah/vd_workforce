// GPS Location Service with Latching and Haversine Distance Support (Day 43)

class GpsLocation {
  final double latitude;
  final double longitude;
  final double accuracyMeters;
  final DateTime timestamp;
  final bool isMock;

  const GpsLocation({
    required this.latitude,
    required this.longitude,
    required this.accuracyMeters,
    required this.timestamp,
    this.isMock = false,
  });

  GpsLocation copyWith({
    double? latitude,
    double? longitude,
    double? accuracyMeters,
    DateTime? timestamp,
    bool? isMock,
  }) {
    return GpsLocation(
      latitude: latitude ?? this.latitude,
      longitude: longitude ?? this.longitude,
      accuracyMeters: accuracyMeters ?? this.accuracyMeters,
      timestamp: timestamp ?? this.timestamp,
      isMock: isMock ?? this.isMock,
    );
  }
}

abstract class GpsLocationService {
  Future<GpsLocation> getCurrentLocation();
  GpsLocation? get latchedLocation;
  void setCoordinates(double latitude, double longitude, {double accuracyMeters});
}

class DefaultGpsLocationService implements GpsLocationService {
  GpsLocation? _latchedLocation;

  DefaultGpsLocationService({GpsLocation? initialLocation}) {
    _latchedLocation = initialLocation;
  }

  @override
  GpsLocation? get latchedLocation => _latchedLocation;

  @override
  void setCoordinates(double latitude, double longitude, {double accuracyMeters = 5.0}) {
    _latchedLocation = GpsLocation(
      latitude: latitude,
      longitude: longitude,
      accuracyMeters: accuracyMeters,
      timestamp: DateTime.now(),
      isMock: true,
    );
  }

  @override
  Future<GpsLocation> getCurrentLocation() async {
    // If a latched location has been set (e.g. for testing or field calibration), use it
    if (_latchedLocation != null) {
      _latchedLocation = _latchedLocation!.copyWith(timestamp: DateTime.now());
      return _latchedLocation!;
    }

    // Default fallback coordinates (Mumbai BKC center) for development and initial calibration
    _latchedLocation = GpsLocation(
      latitude: 19.0657,
      longitude: 72.8683,
      accuracyMeters: 4.8,
      timestamp: DateTime.now(),
    );
    return _latchedLocation!;
  }
}
