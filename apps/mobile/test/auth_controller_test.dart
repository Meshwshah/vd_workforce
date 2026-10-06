import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vd_workforce_employee/auth/auth_controller.dart';
import 'package:vd_workforce_employee/auth/auth_models.dart';
import 'package:vd_workforce_employee/auth/auth_state.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';

void main() {
  group('AuthController Lifecycle Tests', () {
    late SecureTokenStorage tokenStorage;
    late AppConfig testConfig;

    setUp(() {
      tokenStorage = InMemorySecureTokenStorage();
      testConfig = const AppConfig(
        environment: AppEnvironment.dev,
        apiBaseUrl: 'https://api-test.vdworkforce.com',
      );
    });

    test('1. Initial state is uninitialized', () {
      final client = ApiClient(config: testConfig, tokenStorage: tokenStorage);
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);

      expect(controller.status, equals(AuthStatus.uninitialized));
      expect(controller.isAuthenticated, isFalse);
    });

    test('2. Cold start with no stored token transitions to unauthenticated', () async {
      final client = ApiClient(config: testConfig, tokenStorage: tokenStorage);
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);

      await controller.initialize();

      expect(controller.status, equals(AuthStatus.unauthenticated));
      expect(controller.isAuthenticated, isFalse);
      expect(controller.currentUser, isNull);
    });

    test('3. Cold start with valid employee token transitions to authenticated', () async {
      await tokenStorage.saveToken('valid_worker_token');

      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/auth/me') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'id': 'usr_emp_001',
                'roleId': 'EMPLOYEE',
                'roleName': 'Field Worker',
                'employeeId': 'EMP-2026-0001',
                'phone': '9876543210',
                'status': 'ACTIVE',
                'createdAt': '2026-10-06T00:00:00Z',
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{}', 404);
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);

      await controller.initialize();

      expect(controller.status, equals(AuthStatus.authenticated));
      expect(controller.isAuthenticated, isTrue);
      expect(controller.currentUser?.id, equals('usr_emp_001'));
      expect(controller.currentUser?.employeeId, equals('EMP-2026-0001'));
      expect(controller.currentUser?.isEmployee, isTrue);
    });

    test('4. Enforces employee role confinement: rejects non-employee accounts', () async {
      await tokenStorage.saveToken('ops_admin_token');

      // Ops user attempts to login to mobile app
      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'success': true,
            'data': {
              'id': 'usr_ops_001',
              'roleId': 'OPS_ADMIN',
              'roleName': 'Operations Administrator',
              'status': 'ACTIVE',
              'createdAt': '2026-10-06T00:00:00Z',
            },
          }),
          200,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);

      await controller.initialize();

      expect(controller.status, equals(AuthStatus.unauthenticated));
      expect(controller.isAuthenticated, isFalse);
      expect(controller.state.errorMessage, contains('Mobile app is for employees only'));
      expect(await tokenStorage.hasToken(), isFalse); // Token wiped
    });

    test('5. Transitions to unauthenticated when token verification returns 401', () async {
      await tokenStorage.saveToken('expired_worker_token');

      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'success': false,
            'error': {'code': 'SESSION_EXPIRED', 'message': 'Session expired'},
          }),
          401,
          headers: {'content-type': 'application/json'},
        );
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);

      await controller.initialize();

      expect(controller.status, equals(AuthStatus.unauthenticated));
      expect(controller.isAuthenticated, isFalse);
      expect(await tokenStorage.hasToken(), isFalse);
    });

    test('6. Logout clears storage and transitions state to unauthenticated', () async {
      await tokenStorage.saveToken('active_token');
      bool logoutEndpointCalled = false;

      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/auth/me') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'id': 'usr_emp_001',
                'roleId': 'EMPLOYEE',
                'status': 'ACTIVE',
                'createdAt': '2026-10-06T00:00:00Z',
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        if (request.url.path == '/api/v1/auth/logout') {
          logoutEndpointCalled = true;
          return http.Response(
            jsonEncode({'success': true, 'data': {'message': 'Logged out successfully'}}),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{}', 404);
      });

      final client = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);

      await controller.initialize();
      expect(controller.isAuthenticated, isTrue);

      await controller.logout();

      expect(logoutEndpointCalled, isTrue);
      expect(controller.status, equals(AuthStatus.unauthenticated));
      expect(controller.isAuthenticated, isFalse);
      expect(await tokenStorage.hasToken(), isFalse);
    });

    test('7. handleSessionExpired transitions state to expired', () async {
      await tokenStorage.saveToken('live_token');
      const user = AuthUser(
        id: 'usr_emp_001',
        roleId: 'EMPLOYEE',
        status: 'ACTIVE',
        createdAt: '2026-10-06T00:00:00Z',
      );

      final client = ApiClient(config: testConfig, tokenStorage: tokenStorage);
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);
      await controller.setSession('live_token', user);
      expect(controller.isAuthenticated, isTrue);

      await controller.handleSessionExpired();

      expect(controller.status, equals(AuthStatus.expired));
      expect(controller.isAuthenticated, isFalse);
      expect(await tokenStorage.hasToken(), isFalse);
    });
  });
}
