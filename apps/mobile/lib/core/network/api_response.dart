/// Standard API response envelope from Cloudflare Workers backend.
class ApiResponse<T> {
  final bool success;
  final T data;
  final ApiMeta? meta;

  const ApiResponse({
    required this.success,
    required this.data,
    this.meta,
  });

  factory ApiResponse.fromJson(
    Map<String, dynamic> json,
    T Function(dynamic dataJson) fromJsonT,
  ) {
    return ApiResponse<T>(
      success: json['success'] as bool? ?? false,
      data: fromJsonT(json['data']),
      meta: json['meta'] != null ? ApiMeta.fromJson(json['meta'] as Map<String, dynamic>) : null,
    );
  }
}

class ApiMeta {
  final String? requestId;
  final String? timestamp;

  const ApiMeta({
    this.requestId,
    this.timestamp,
  });

  factory ApiMeta.fromJson(Map<String, dynamic> json) {
    return ApiMeta(
      requestId: json['requestId'] as String?,
      timestamp: json['timestamp'] as String?,
    );
  }
}
