import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';
import 'package:vd_workforce_employee/core/network/api_exception.dart';
import 'package:vd_workforce_employee/core/network/network_state.dart';

void main() {
  group('ApiClient Tests', () {
    late SecureTokenStorage tokenStorage;
    late AppConfig testConfig;
    late NetworkStateController networkState;

    setUp(() {
      tokenStorage = InMemorySecureTokenStorage();
      testConfig = const AppConfig(
        environment: AppEnvironment.dev,
        apiBaseUrl: 'https://api-test.vdworkforce.com',
        connectTimeout: Duration(milliseconds: 500),
      );
      networkState = NetworkStateController();
    });

    test('1. Executes GET and successfully parses backend JSON envelope', () async {
      final mockClient = MockClient((request) async {
        expect(request.url.toString(), equals('https://api-test.vdworkforce.com/api/v1/health'));
        expect(request.headers['Accept'], equals('application/json'));
        expect(request.headers['X-Request-Id'], isNotNull);

        return http.Response(
          jsonEncode({
            'success': true,
            'data': {'status': 'healthy', 'service': 'vd-workforce-api'},
            'meta': {'requestId': 'req_123', 'timestamp': '2026-10-06T12:00:00Z'},
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
        networkState: networkState,
      );

      final data = await client.get<Map<String, dynamic>>('/api/v1/health', requiresAuth: false);
      expect(data['status'], equals('healthy'));
      expect(data['service'], equals('vd-workforce-api'));
    });

    test('2. Injects Authorization Bearer token header when authenticated', () async {
      await tokenStorage.saveToken('secure_bearer_token_xyz');

      final mockClient = MockClient((request) async {
        expect(request.headers['Authorization'], equals('Bearer secure_bearer_token_xyz'));
        return http.Response(
          jsonEncode({
            'success': true,
            'data': {'id': 'user_01', 'roleId': 'ROLE_EMPLOYEE'},
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
        networkState: networkState,
      );

      final data = await client.get<Map<String, dynamic>>('/api/v1/auth/me');
      expect(data['id'], equals('user_01'));
      expect(data['roleId'], equals('ROLE_EMPLOYEE'));
    });

    test('3. Throws UnauthorizedException on HTTP 401', () async {
      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'success': false,
            'error': {
              'code': 'UNAUTHORIZED',
              'message': 'Token expired or revoked',
              'requestId': 'req_401',
            },
          }),
          401,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
        networkState: networkState,
      );

      expect(
        () => client.get('/api/v1/auth/me'),
        throwsA(
          isA<UnauthorizedException>()
              .having((e) => e.statusCode, 'statusCode', 401)
              .having((e) => e.code, 'code', 'UNAUTHORIZED')
              .having((e) => e.message, 'message', 'Token expired or revoked'),
        ),
      );
    });

    test('4. Throws ForbiddenException on HTTP 403', () async {
      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'success': false,
            'error': {
              'code': 'FORBIDDEN',
              'message': 'Insufficient role permissions',
              'requestId': 'req_403',
            },
          }),
          403,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
        networkState: networkState,
      );

      expect(
        () => client.get('/api/v1/admin/logs'),
        throwsA(
          isA<ForbiddenException>()
              .having((e) => e.statusCode, 'statusCode', 403)
              .having((e) => e.code, 'code', 'FORBIDDEN'),
        ),
      );
    });

    test('5. Throws ValidationException on HTTP 422', () async {
      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'success': false,
            'error': {
              'code': 'VALIDATION_ERROR',
              'message': 'Invalid phone number format',
              'requestId': 'req_422',
              'details': {'field': 'phone'},
            },
          }),
          422,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
        networkState: networkState,
      );

      expect(
        () => client.post('/api/v1/auth/login', body: {'phone': '123'}),
        throwsA(
          isA<ValidationException>()
              .having((e) => e.statusCode, 'statusCode', 422)
              .having((e) => e.details, 'details', {'field': 'phone'}),
        ),
      );
    });

    test('6. Throws ServerException on HTTP 500', () async {
      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'success': false,
            'error': {
              'code': 'INTERNAL_ERROR',
              'message': 'Database connection failure',
            },
          }),
          500,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
        networkState: networkState,
      );

      expect(
        () => client.get('/api/v1/data'),
        throwsA(
          isA<ServerException>().having((e) => e.statusCode, 'statusCode', 500),
        ),
      );
    });

    test('7. Detects network failure and updates networkState to offline', () async {
      final mockClient = MockClient((request) async {
        throw http.ClientException('Failed host lookup: api-test.vdworkforce.com');
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
        networkState: networkState,
      );

      expect(networkState.isOnline, isTrue);

      await expectLater(
        () => client.get('/api/v1/data'),
        throwsA(isA<NetworkException>()),
      );

      expect(networkState.isOffline, isTrue);
    });

    test('8. Handles timeout and throws ApiTimeoutException', () async {
      final mockClient = MockClient((request) async {
        await Future.delayed(const Duration(milliseconds: 700));
        return http.Response('{}', 200);
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
        networkState: networkState,
      );

      await expectLater(
        () => client.get('/api/v1/data'),
        throwsA(isA<ApiTimeoutException>()),
      );
    });
  });
}
