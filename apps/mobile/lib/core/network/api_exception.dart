/// Base exception for all API-related errors in the application.
class ApiException implements Exception {
  final String code;
  final String message;
  final int? statusCode;
  final String? requestId;
  final dynamic details;

  const ApiException({
    required this.code,
    required this.message,
    this.statusCode,
    this.requestId,
    this.details,
  });

  @override
  String toString() => 'ApiException(code: $code, message: $message, status: $statusCode, requestId: $requestId)';
}

/// 401: Unauthorized (token invalid, expired, or missing)
class UnauthorizedException extends ApiException {
  const UnauthorizedException({
    super.code = 'UNAUTHORIZED',
    super.message = 'Authentication required or session expired. Please sign in again.',
    super.statusCode = 401,
    super.requestId,
    super.details,
  });
}

/// 403: Forbidden (valid token, but lacks required role/permission or tenant mismatch)
class ForbiddenException extends ApiException {
  const ForbiddenException({
    super.code = 'FORBIDDEN',
    super.message = 'Access denied. You do not have permission to view this resource.',
    super.statusCode = 403,
    super.requestId,
    super.details,
  });
}

/// 404: Not Found
class NotFoundException extends ApiException {
  const NotFoundException({
    super.code = 'NOT_FOUND',
    super.message = 'The requested resource was not found.',
    super.statusCode = 404,
    super.requestId,
    super.details,
  });
}

/// 400 or 422: Validation Error
class ValidationException extends ApiException {
  const ValidationException({
    super.code = 'VALIDATION_ERROR',
    required super.message,
    super.statusCode = 400,
    super.requestId,
    super.details,
  });
}

/// 500: Server / Cloudflare error
class ServerException extends ApiException {
  const ServerException({
    super.code = 'INTERNAL_ERROR',
    super.message = 'A server error occurred. Please try again later.',
    super.statusCode = 500,
    super.requestId,
    super.details,
  });
}

/// Network connectivity / socket error
class NetworkException extends ApiException {
  const NetworkException({
    super.code = 'NETWORK_ERROR',
    super.message = 'No internet connection. Please check your network and try again.',
    super.statusCode,
    super.requestId,
    super.details,
  });
}

/// Request or connection timeout
class ApiTimeoutException extends ApiException {
  const ApiTimeoutException({
    super.code = 'TIMEOUT_ERROR',
    super.message = 'The request timed out. Please check your connection and try again.',
    super.statusCode = 408,
    super.requestId,
    super.details,
  });
}
