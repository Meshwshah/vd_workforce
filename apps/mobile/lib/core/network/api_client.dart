import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'package:http/http.dart' as http;

import '../config/environment.dart';
import '../utils/safe_logger.dart';
import '../../auth/secure_token_storage.dart';
import 'api_exception.dart';
import 'api_response.dart';
import 'network_state.dart';

/// Centralized API client communicating exclusively with Cloudflare Workers backend.
class ApiClient {
  final AppConfig config;
  final SecureTokenStorage tokenStorage;
  final http.Client _client;
  final NetworkStateController? networkState;

  ApiClient({
    required this.config,
    required this.tokenStorage,
    http.Client? httpClient,
    this.networkState,
  }) : _client = httpClient ?? http.Client();

  /// Generate pseudo-random UUID v4 for request correlation tracing
  String _generateRequestId() {
    final rand = Random.secure();
    final bytes = List<int>.generate(16, (_) => rand.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant
    final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20, 32)}';
  }

  /// Build URI from base URL and path
  Uri _buildUri(String path, [Map<String, dynamic>? queryParams]) {
    final base = config.apiBaseUrl.endsWith('/')
        ? config.apiBaseUrl.substring(0, config.apiBaseUrl.length - 1)
        : config.apiBaseUrl;
    final cleanPath = path.startsWith('/') ? path : '/$path';
    final urlString = '$base$cleanPath';

    if (queryParams != null && queryParams.isNotEmpty) {
      final stringParams = queryParams.map(
        (key, value) => MapEntry(key, value?.toString() ?? ''),
      );
      return Uri.parse(urlString).replace(queryParameters: stringParams);
    }

    return Uri.parse(urlString);
  }

  /// Construct headers with request ID, JSON content type, and Bearer token
  Future<Map<String, String>> _buildHeaders({
    Map<String, String>? extraHeaders,
    bool requiresAuth = true,
    String? requestId,
  }) async {
    final headers = <String, String>{
      'Content-Type': 'application/json; charset=UTF-8',
      'Accept': 'application/json',
      'X-Request-Id': requestId ?? _generateRequestId(),
    };

    if (requiresAuth) {
      final token = await tokenStorage.readToken();
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
    }

    if (extraHeaders != null) {
      headers.addAll(extraHeaders);
    }

    return headers;
  }

  /// Execute GET request
  Future<T> get<T>(
    String path, {
    Map<String, dynamic>? queryParams,
    Map<String, String>? headers,
    T Function(dynamic json)? fromJson,
    bool requiresAuth = true,
  }) async {
    return _send<T>(
      method: 'GET',
      path: path,
      queryParams: queryParams,
      headers: headers,
      fromJson: fromJson,
      requiresAuth: requiresAuth,
    );
  }

  /// Execute POST request
  Future<T> post<T>(
    String path, {
    dynamic body,
    Map<String, dynamic>? queryParams,
    Map<String, String>? headers,
    T Function(dynamic json)? fromJson,
    bool requiresAuth = true,
  }) async {
    return _send<T>(
      method: 'POST',
      path: path,
      body: body,
      queryParams: queryParams,
      headers: headers,
      fromJson: fromJson,
      requiresAuth: requiresAuth,
    );
  }

  /// Execute PUT request
  Future<T> put<T>(
    String path, {
    dynamic body,
    Map<String, dynamic>? queryParams,
    Map<String, String>? headers,
    T Function(dynamic json)? fromJson,
    bool requiresAuth = true,
  }) async {
    return _send<T>(
      method: 'PUT',
      path: path,
      body: body,
      queryParams: queryParams,
      headers: headers,
      fromJson: fromJson,
      requiresAuth: requiresAuth,
    );
  }

  /// Execute DELETE request
  Future<T> delete<T>(
    String path, {
    Map<String, dynamic>? queryParams,
    Map<String, String>? headers,
    T Function(dynamic json)? fromJson,
    bool requiresAuth = true,
  }) async {
    return _send<T>(
      method: 'DELETE',
      path: path,
      queryParams: queryParams,
      headers: headers,
      fromJson: fromJson,
      requiresAuth: requiresAuth,
    );
  }

  /// Internal request execution handler with error normalization and timeout guards
  Future<T> _send<T>({
    required String method,
    required String path,
    dynamic body,
    Map<String, dynamic>? queryParams,
    Map<String, String>? headers,
    T Function(dynamic json)? fromJson,
    bool requiresAuth = true,
  }) async {
    final uri = _buildUri(path, queryParams);
    final reqId = _generateRequestId();
    final requestHeaders = await _buildHeaders(
      extraHeaders: headers,
      requiresAuth: requiresAuth,
      requestId: reqId,
    );

    SafeLogger.info('HTTP $method ${uri.path} [ReqID: $reqId]');

    http.Response response;
    try {
      final reqFuture = switch (method.toUpperCase()) {
        'GET' => _client.get(uri, headers: requestHeaders),
        'POST' => _client.post(
            uri,
            headers: requestHeaders,
            body: body != null ? jsonEncode(body) : null,
          ),
        'PUT' => _client.put(
            uri,
            headers: requestHeaders,
            body: body != null ? jsonEncode(body) : null,
          ),
        'DELETE' => _client.delete(uri, headers: requestHeaders),
        _ => throw UnsupportedError('HTTP method $method is not supported'),
      };

      response = await reqFuture.timeout(config.connectTimeout);
      networkState?.setOnline();
    } on TimeoutException {
      SafeLogger.warning('Request timed out: $method ${uri.path}');
      throw ApiTimeoutException(
        requestId: reqId,
        message: 'Request timed out after ${config.connectTimeout.inSeconds} seconds',
      );
    } on SocketException catch (e) {
      SafeLogger.warning('Network socket failure: ${e.message}');
      networkState?.setOffline();
      throw NetworkException(
        requestId: reqId,
        message: 'Unable to connect to VD Workforce server. Please verify your connection.',
      );
    } on http.ClientException catch (e) {
      SafeLogger.warning('HTTP client failure: ${e.message}');
      networkState?.setOffline();
      throw NetworkException(
        requestId: reqId,
        message: 'Network connection error: ${e.message}',
      );
    } catch (e, st) {
      SafeLogger.error('Unexpected transport error during $method ${uri.path}', e, st);
      if (e is ApiException) rethrow;
      throw NetworkException(
        requestId: reqId,
        message: 'Network transport failure. Please try again.',
      );
    }

    return _processResponse<T>(response, reqId, fromJson);
  }

  /// Process HTTP response according to standard Cloudflare Workers envelope
  T _processResponse<T>(
    http.Response response,
    String requestId,
    T Function(dynamic json)? fromJson,
  ) {
    Map<String, dynamic>? decodedBody;
    try {
      if (response.body.isNotEmpty) {
        decodedBody = jsonDecode(response.body) as Map<String, dynamic>;
      }
    } catch (_) {
      // Body was not JSON
    }

    // Success Range (200 - 299)
    if (response.statusCode >= 200 && response.statusCode < 300) {
      if (decodedBody == null) {
        if (T == dynamic) return null as T;
        throw ServerException(
          statusCode: response.statusCode,
          requestId: requestId,
          message: 'Empty or invalid JSON response from server',
        );
      }

      final apiResponse = ApiResponse<dynamic>.fromJson(
        decodedBody,
        (data) => data,
      );

      if (!apiResponse.success) {
        throw ServerException(
          statusCode: response.statusCode,
          requestId: requestId,
          message: 'Server returned success HTTP status but failure payload',
        );
      }

      if (fromJson != null) {
        return fromJson(apiResponse.data);
      } else {
        return apiResponse.data as T;
      }
    }

    // Error Handling based on HTTP Status Codes and Envelope
    final errorObj = decodedBody != null && decodedBody['error'] is Map<String, dynamic>
        ? decodedBody['error'] as Map<String, dynamic>
        : null;

    final errorCode = errorObj?['code'] as String? ?? 'ERROR_${response.statusCode}';
    final errorMessage = errorObj?['message'] as String? ??
        _defaultMessageForStatus(response.statusCode);
    final errorRequestId = errorObj?['requestId'] as String? ?? requestId;
    final errorDetails = errorObj?['details'];

    SafeLogger.warning('API Error [${response.statusCode}]: $errorCode - $errorMessage');

    switch (response.statusCode) {
      case 401:
        throw UnauthorizedException(
          code: errorCode,
          message: errorMessage,
          statusCode: 401,
          requestId: errorRequestId,
          details: errorDetails,
        );
      case 403:
        throw ForbiddenException(
          code: errorCode,
          message: errorMessage,
          statusCode: 403,
          requestId: errorRequestId,
          details: errorDetails,
        );
      case 404:
        throw NotFoundException(
          code: errorCode,
          message: errorMessage,
          statusCode: 404,
          requestId: errorRequestId,
          details: errorDetails,
        );
      case 400:
      case 422:
        throw ValidationException(
          code: errorCode,
          message: errorMessage,
          statusCode: response.statusCode,
          requestId: errorRequestId,
          details: errorDetails,
        );
      case 500:
      case 502:
      case 503:
      case 504:
        throw ServerException(
          code: errorCode,
          message: errorMessage,
          statusCode: response.statusCode,
          requestId: errorRequestId,
          details: errorDetails,
        );
      default:
        throw ApiException(
          code: errorCode,
          message: errorMessage,
          statusCode: response.statusCode,
          requestId: errorRequestId,
          details: errorDetails,
        );
    }
  }

  String _defaultMessageForStatus(int status) {
    return switch (status) {
      401 => 'Authentication session invalid or expired. Please log in again.',
      403 => 'Access denied. You do not have permission to perform this action.',
      404 => 'Requested resource not found.',
      422 => 'Validation failed for request parameters.',
      500 => 'Internal server error. Please try again later.',
      _ => 'Request failed with status $status.',
    };
  }

  void close() {
    _client.close();
  }
}
