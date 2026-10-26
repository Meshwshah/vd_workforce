// Offline Punch Model for Local Storage and Background Sync (Day 44)

class OfflinePunch {
  final String id;
  final String siteId;
  final String punchType; // 'IN' or 'OUT'
  final String punchMethod; // 'GPS', 'QR', 'FACE', 'BIOMETRIC'
  final double latitude;
  final double longitude;
  final String deviceInfo;
  final String clientTimestamp;
  final String idempotencyKey;
  final String syncStatus; // 'PENDING', 'SYNCING', 'SYNCED', 'FAILED'
  final String? errorMessage;
  final DateTime createdAt;

  const OfflinePunch({
    required this.id,
    required this.siteId,
    required this.punchType,
    required this.punchMethod,
    required this.latitude,
    required this.longitude,
    required this.deviceInfo,
    required this.clientTimestamp,
    required this.idempotencyKey,
    this.syncStatus = 'PENDING',
    this.errorMessage,
    required this.createdAt,
  });

  OfflinePunch copyWith({
    String? id,
    String? siteId,
    String? punchType,
    String? punchMethod,
    double? latitude,
    double? longitude,
    String? deviceInfo,
    String? clientTimestamp,
    String? idempotencyKey,
    String? syncStatus,
    String? errorMessage,
    DateTime? createdAt,
  }) {
    return OfflinePunch(
      id: id ?? this.id,
      siteId: siteId ?? this.siteId,
      punchType: punchType ?? this.punchType,
      punchMethod: punchMethod ?? this.punchMethod,
      latitude: latitude ?? this.latitude,
      longitude: longitude ?? this.longitude,
      deviceInfo: deviceInfo ?? this.deviceInfo,
      clientTimestamp: clientTimestamp ?? this.clientTimestamp,
      idempotencyKey: idempotencyKey ?? this.idempotencyKey,
      syncStatus: syncStatus ?? this.syncStatus,
      errorMessage: errorMessage ?? this.errorMessage,
      createdAt: createdAt ?? this.createdAt,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'siteId': siteId,
        'punchType': punchType,
        'punchMethod': punchMethod,
        'latitude': latitude,
        'longitude': longitude,
        'deviceInfo': deviceInfo,
        'clientTimestamp': clientTimestamp,
        'idempotencyKey': idempotencyKey,
        'syncStatus': syncStatus,
        'errorMessage': errorMessage,
        'createdAt': createdAt.toIso8601String(),
      };

  factory OfflinePunch.fromJson(Map<String, dynamic> json) => OfflinePunch(
        id: json['id'] as String,
        siteId: json['siteId'] as String,
        punchType: json['punchType'] as String,
        punchMethod: json['punchMethod'] as String,
        latitude: (json['latitude'] as num).toDouble(),
        longitude: (json['longitude'] as num).toDouble(),
        deviceInfo: json['deviceInfo'] as String? ?? 'Flutter-Mobile',
        clientTimestamp: json['clientTimestamp'] as String,
        idempotencyKey: json['idempotencyKey'] as String,
        syncStatus: json['syncStatus'] as String? ?? 'PENDING',
        errorMessage: json['errorMessage'] as String?,
        createdAt: DateTime.parse(json['createdAt'] as String),
      );
}
