import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vd_workforce_employee/auth/auth_controller.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';
import 'package:vd_workforce_employee/features/auth/login_screen.dart';
import 'package:vd_workforce_employee/features/auth/pin_setup_screen.dart';

void main() {
  group('Day 41: Employee Mobile PIN Authentication Flow Tests', () {
    late InMemorySecureTokenStorage tokenStorage;
    late AppConfig testConfig;

    setUp(() {
      tokenStorage = InMemorySecureTokenStorage();
      testConfig = const AppConfig(
        environment: AppEnvironment.dev,
        apiBaseUrl: 'https://api-test.vdworkforce.com',
        connectTimeout: Duration(milliseconds: 1000),
      );
    });

    testWidgets('1. Switches to Security PIN tab and renders PIN input',
        (tester) async {
      final mockClient = MockClient((request) async {
        return http.Response('{}', 200);
      });

      final apiClient = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );

      final authController = AuthController(
        apiClient: apiClient,
        tokenStorage: tokenStorage,
      );

      await tester.pumpWidget(
        MaterialApp(
          home: LoginScreen(authController: authController),
        ),
      );

      expect(find.text('Mobile OTP'), findsOneWidget);
      expect(find.text('Security PIN'), findsOneWidget);
      expect(find.text('Sign In with Mobile'), findsOneWidget);

      // Tap Security PIN tab
      await tester.tap(find.text('Security PIN'));
      await tester.pumpAndSettle();

      expect(find.text('Sign In with Security PIN'), findsOneWidget);
      expect(find.text('Security PIN'), findsWidgets);
      expect(find.text('Sign In with PIN'), findsOneWidget);
      expect(find.text('Forgot PIN? Sign In with OTP'), findsOneWidget);
    });

    testWidgets('2. Validates PIN length and requirements before submission',
        (tester) async {
      final mockClient = MockClient((request) async {
        fail('API request should not be called on validation failure');
      });

      final apiClient = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );

      final authController = AuthController(
        apiClient: apiClient,
        tokenStorage: tokenStorage,
      );

      await tester.pumpWidget(
        MaterialApp(
          home: LoginScreen(authController: authController),
        ),
      );

      // Switch to PIN mode
      await tester.tap(find.text('Security PIN'));
      await tester.pumpAndSettle();

      // Enter valid phone but empty PIN
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Mobile Number'),
        '9876543210',
      );
      await tester.ensureVisible(find.text('Sign In with PIN'));
      await tester.tap(find.text('Sign In with PIN'));
      await tester.pump();

      expect(find.text('Please enter your security PIN'), findsOneWidget);

      // Enter 2-digit PIN (too short)
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Security PIN'),
        '12',
      );
      await tester.ensureVisible(find.text('Sign In with PIN'));
      await tester.tap(find.text('Sign In with PIN'));
      await tester.pump();

      expect(find.text('PIN must be 4 to 6 digits'), findsOneWidget);
    });

    testWidgets('3. Submitting valid phone and PIN verifies credentials and stores session',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/auth/employee/verify-pin') {
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          expect(body['phone'], '9876543210');
          expect(body['pin'], '5829');

          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'token': 'emp-pin-jwt-token-xyz',
                'expiresAt': '2026-11-20T00:00:00.000Z',
                'user': {
                  'id': 'usr-emp-101',
                  'roleId': 'EMPLOYEE',
                  'roleName': 'EMPLOYEE',
                  'employeeId': 'emp-101',
                  'phone': '9876543210',
                  'status': 'ACTIVE',
                  'permissions': ['ATTENDANCE_PUNCH', 'LEAVE_APPLY'],
                },
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{"error": "Not Found"}', 404);
      });

      final apiClient = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );

      final authController = AuthController(
        apiClient: apiClient,
        tokenStorage: tokenStorage,
      );

      await tester.pumpWidget(
        MaterialApp(
          home: LoginScreen(authController: authController),
        ),
      );

      // Switch to PIN mode
      await tester.tap(find.text('Security PIN'));
      await tester.pumpAndSettle();

      await tester.enterText(
        find.widgetWithText(TextFormField, 'Mobile Number'),
        '9876543210',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Security PIN'),
        '5829',
      );
      await tester.tap(find.text('Sign In with PIN'));
      await tester.pumpAndSettle();

      // Verify token saved in secure storage
      final storedToken = await tokenStorage.readToken();
      expect(storedToken, 'emp-pin-jwt-token-xyz');
      expect(authController.isAuthenticated, isTrue);
      expect(authController.currentUser?.employeeId, 'emp-101');
    });

    testWidgets('4. Displays error alert banner on incorrect PIN rejection',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/auth/employee/verify-pin') {
          return http.Response(
            jsonEncode({
              'success': false,
              'error': {
                'code': 'INVALID_PIN',
                'message': 'Incorrect PIN. 3 attempts remaining.',
              },
            }),
            401,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{"error": "Not Found"}', 404);
      });

      final apiClient = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );

      final authController = AuthController(
        apiClient: apiClient,
        tokenStorage: tokenStorage,
      );

      await tester.pumpWidget(
        MaterialApp(
          home: LoginScreen(authController: authController),
        ),
      );

      await tester.tap(find.text('Security PIN'));
      await tester.pumpAndSettle();

      await tester.enterText(
        find.widgetWithText(TextFormField, 'Mobile Number'),
        '9876543210',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Security PIN'),
        '9999',
      );
      await tester.tap(find.text('Sign In with PIN'));
      await tester.pumpAndSettle();

      expect(find.text('Incorrect PIN. 3 attempts remaining.'), findsOneWidget);
      expect(authController.isAuthenticated, isFalse);
    });

    testWidgets('5. PinSetupScreen validates matching PINs and submits to backend',
        (tester) async {
      bool setupEndpointCalled = false;

      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/auth/employee/setup-pin') {
          setupEndpointCalled = true;
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          expect(body['pin'], '4820');
          expect(body['confirmPin'], '4820');

          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'success': true,
                'message': 'Security PIN has been established successfully.',
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('{"error": "Not Found"}', 404);
      });

      final apiClient = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );

      final authController = AuthController(
        apiClient: apiClient,
        tokenStorage: tokenStorage,
      );

      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: ElevatedButton(
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => PinSetupScreen(authController: authController),
                    ),
                  );
                },
                child: const Text('Open Setup'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open Setup'));
      await tester.pumpAndSettle();

      expect(find.text('Security PIN Setup'), findsOneWidget);

      // Enter mismatched PINs
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Enter new PIN'),
        '4820',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Re-enter PIN'),
        '9999',
      );
      await tester.tap(find.text('Save Security PIN'));
      await tester.pump();

      expect(find.text('PINs do not match'), findsOneWidget);
      expect(setupEndpointCalled, isFalse);

      // Fix confirm PIN to match
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Re-enter PIN'),
        '4820',
      );
      await tester.tap(find.text('Save Security PIN'));
      await tester.pumpAndSettle();

      expect(setupEndpointCalled, isTrue);
      expect(find.text('Security PIN has been established successfully.'), findsOneWidget);
    });
  });
}
