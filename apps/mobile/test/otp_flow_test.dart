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
import 'package:vd_workforce_employee/features/auth/otp_verification_screen.dart';

void main() {
  group('Employee OTP Authentication Flow Tests', () {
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

    testWidgets('1. LoginScreen validates phone input and prevents submission of invalid phone',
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

      // Verify UI elements
      expect(find.text('VD Workforce'), findsOneWidget);
      expect(find.text('Sign In with Mobile'), findsOneWidget);
      expect(find.text('Get OTP'), findsOneWidget);

      // Tap Get OTP with empty field
      await tester.tap(find.text('Get OTP'));
      await tester.pump();

      expect(find.text('Please enter your mobile number'), findsOneWidget);

      // Enter incomplete 8-digit number
      await tester.enterText(find.byType(TextFormField), '98765432');
      await tester.tap(find.text('Get OTP'));
      await tester.pump();

      expect(find.text('Enter a valid 10-digit mobile number'), findsOneWidget);
    });

    testWidgets('2. Submitting valid 10-digit phone number requests OTP and navigates to OtpVerificationScreen',
        (tester) async {
      bool otpRequested = false;

      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/auth/employee/request-otp') {
          otpRequested = true;
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          expect(body['phone'], equals('9876543210'));

          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'message': 'If this mobile number is registered to an active employee, an OTP has been sent.',
                'cooldownSeconds': 60,
                'expiresInSeconds': 300,
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('Not Found', 404);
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

      await tester.enterText(find.byType(TextFormField), '9876543210');
      await tester.tap(find.text('Get OTP'));
      await tester.pumpAndSettle();

      expect(otpRequested, isTrue);
      // Verify navigated to OtpVerificationScreen
      expect(find.text('Verify Code'), findsOneWidget);
      expect(find.textContaining('******3210'), findsOneWidget);
      expect(find.text('Verify & Sign In'), findsOneWidget);
      expect(find.textContaining('Resend OTP in 00:'), findsOneWidget);
    });

    testWidgets('3. OtpVerificationScreen verifies valid 6-digit OTP and establishes session',
        (tester) async {
      bool verifyRequested = false;

      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/auth/employee/verify-otp') {
          verifyRequested = true;
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          expect(body['phone'], equals('9876543210'));
          expect(body['otp'], equals('123456'));

          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'token': 'session_token_day7_xyz',
                'expiresAt': '2026-10-07T12:00:00Z',
                'user': {
                  'id': 'usr_emp_day7',
                  'email': 'emp@vdworkforce.com',
                  'phone': '9876543210',
                  'roleId': 'role_employee',
                  'roleName': 'EMPLOYEE',
                  'status': 'ACTIVE',
                  'createdAt': '2026-10-01T00:00:00Z',
                },
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('Not Found', 404);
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
          home: OtpVerificationScreen(
            phone: '9876543210',
            authController: authController,
            initialCooldownSeconds: 60,
          ),
        ),
      );

      // Attempt empty submission
      await tester.tap(find.text('Verify & Sign In'));
      await tester.pump();
      expect(find.text('Please enter the 6-digit OTP'), findsOneWidget);

      // Attempt partial submission
      await tester.enterText(find.byType(TextFormField), '123');
      await tester.tap(find.text('Verify & Sign In'));
      await tester.pump();
      expect(find.text('Enter all 6 digits'), findsOneWidget);

      // Enter valid 6 digits
      await tester.enterText(find.byType(TextFormField), '123456');
      await tester.tap(find.text('Verify & Sign In'));
      await tester.pumpAndSettle();

      expect(verifyRequested, isTrue);
      expect(authController.isAuthenticated, isTrue);
      expect(authController.currentUser?.id, equals('usr_emp_day7'));
      expect(await tokenStorage.readToken(), equals('session_token_day7_xyz'));
    });

    testWidgets('4. OtpVerificationScreen displays error on invalid OTP rejection',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/auth/employee/verify-otp') {
          return http.Response(
            jsonEncode({
              'success': false,
              'error': {
                'code': 'UNAUTHORIZED',
                'message': 'Invalid or expired OTP. Please request a new OTP.',
                'requestId': 'req_err_1',
              },
            }),
            401,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('Not Found', 404);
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
          home: OtpVerificationScreen(
            phone: '9876543210',
            authController: authController,
            initialCooldownSeconds: 60,
          ),
        ),
      );

      await tester.enterText(find.byType(TextFormField), '000000');
      await tester.tap(find.text('Verify & Sign In'));
      await tester.pumpAndSettle();

      expect(find.text('Invalid or expired OTP. Please request a new OTP.'), findsOneWidget);
      expect(authController.isAuthenticated, isFalse);
    });

    testWidgets('5. Cooldown reaches 0 and allows resending OTP',
        (tester) async {
      bool resendCalled = false;

      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/auth/employee/request-otp') {
          resendCalled = true;
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'message': 'OTP sent',
                'cooldownSeconds': 45,
                'expiresInSeconds': 300,
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('Not Found', 404);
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

      // Start with 0 initial cooldown so Resend button is immediately active
      await tester.pumpWidget(
        MaterialApp(
          home: OtpVerificationScreen(
            phone: '9876543210',
            authController: authController,
            initialCooldownSeconds: 0,
          ),
        ),
      );

      expect(find.text('Resend Code'), findsOneWidget);

      await tester.tap(find.text('Resend Code'));
      await tester.pumpAndSettle();

      expect(resendCalled, isTrue);
      expect(find.textContaining('Resend OTP in 00:'), findsOneWidget);
    });
  });
}
