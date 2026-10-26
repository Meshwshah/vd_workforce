import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vd_workforce_employee/auth/auth_controller.dart';
import 'package:vd_workforce_employee/auth/auth_models.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';
import 'package:vd_workforce_employee/features/home/current_deployment_card.dart';
import 'package:vd_workforce_employee/features/profile/profile_screen.dart';

void main() {
  group('Day 42: Mobile Profile & Current Deployment Shift Card Tests', () {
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

    testWidgets('1. CurrentDeploymentCard renders honest empty state when worker is unassigned',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/current-deployment') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': null, // Zero Fake Data: unassigned worker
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
          home: Scaffold(
            body: CurrentDeploymentCard(authController: authController),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Active Site Assignment'), findsOneWidget);
      expect(find.text('UNASSIGNED'), findsOneWidget);
      expect(
        find.text('You are currently not deployed to a client worksite.'),
        findsOneWidget,
      );
    });

    testWidgets('2. CurrentDeploymentCard renders active deployment, worksite and shift card',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/current-deployment') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'id': 'dep-42-test',
                'clientCompanyName': 'Tata Steel Works',
                'siteName': 'Kalinganagar Plant Gate 3',
                'siteAddress': 'Kalinganagar Industrial Complex',
                'geofenceRadiusMeters': 150,
                'punchPolicy': 'GPS',
                'shiftName': 'General Day Shift',
                'shiftCode': 'GEN-A',
                'shiftStartTime': '08:30',
                'shiftEndTime': '17:30',
                'breakDurationMinutes': 60,
                'isOvernight': false,
                'status': 'ACTIVE',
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
          home: Scaffold(
            body: CurrentDeploymentCard(authController: authController),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Tata Steel Works'), findsOneWidget);
      expect(find.text('Kalinganagar Plant Gate 3'), findsOneWidget);
      expect(find.text('DEPLOYED'), findsOneWidget);
      expect(find.text('General Day Shift (GEN-A)'), findsOneWidget);
      expect(find.text('08:30 – 17:30'), findsOneWidget);
      expect(find.text('60m break'), findsOneWidget);
      expect(find.text('Record Attendance'), findsOneWidget);
    });

    testWidgets('3. ProfileScreen renders trade, masked statutory details, and security PIN tile',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/profile') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'id': 'emp-42',
                'employeeCode': 'VDWF-2026-0042',
                'fullName': 'Manoj Sharma',
                'trade': 'FITTER',
                'experienceYears': 4,
                'employmentStatus': 'ACTIVE',
                'phone': '9812345678',
                'email': 'manoj@example.com',
                'aadhaarReference': '123456789012',
                'panReference': 'ABCDE1234F',
                'bankAccountNumber': 'XXXXXXXXXXXX1234',
                'bankName': 'State Bank of India',
                'bankIfscCode': 'SBIN0001234',
                'uanReference': '100987654321',
                'esicReference': '31000123450000001',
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

      await authController.setSession(
        'test-token',
        const AuthUser(
          id: 'usr-42',
          roleId: 'EMPLOYEE',
          employeeId: 'emp-42',
          phone: '9812345678',
          status: 'ACTIVE',
          createdAt: '2026-10-01T00:00:00.000Z',
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          home: ProfileScreen(authController: authController),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Worker Profile'), findsOneWidget);
      expect(find.text('Manoj Sharma'), findsOneWidget);
      expect(find.text('VDWF-2026-0042'), findsOneWidget);
      expect(find.text('FITTER • 4y exp'), findsOneWidget);
      expect(find.text('State Bank of India (SBIN0001234)'), findsOneWidget);
      expect(find.text('Security PIN'), findsOneWidget);
    });
  });
}
