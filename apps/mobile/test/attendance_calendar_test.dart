import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';
import 'package:vd_workforce_employee/features/attendance/attendance_calendar_view.dart';
import 'package:vd_workforce_employee/features/attendance/attendance_screen.dart';

void main() {
  group('Day 45: Mobile Attendance Calendar & Punch History Tests', () {
    late InMemorySecureTokenStorage tokenStorage;
    late AppConfig testConfig;

    setUp(() {
      tokenStorage = InMemorySecureTokenStorage('valid-test-token');
      testConfig = const AppConfig(
        environment: AppEnvironment.dev,
        apiBaseUrl: 'https://api-test.vdworkforce.com',
        connectTimeout: Duration(milliseconds: 1000),
      );
    });

    testWidgets('1. AttendanceCalendarView renders monthly overview and day punch timeline',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/attendance/calendar') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'month': '2026-10',
                'summary': {
                  'presentDays': 18,
                  'absentDays': 1,
                  'halfDays': 2,
                  'leaveDays': 1,
                  'weeklyOffDays': 4,
                  'holidayDays': 1,
                  'totalWorkMinutes': 9600,
                  'totalOvertimeMinutes': 360,
                  'lateArrivals': 1,
                },
                'records': [
                  {
                    'id': 'rec-1',
                    'attendanceDate': '2026-10-26',
                    'status': 'PRESENT',
                    'firstInTime': '08:05',
                    'lastOutTime': '17:15',
                    'totalWorkMinutes': 550,
                    'overtimeMinutes': 70,
                    'isLate': false,
                    'siteName': 'Metro Line 3 - Pier 42',
                    'shiftName': 'Morning Shift',
                    'punches': [
                      {
                        'id': 'p-1',
                        'punchType': 'IN',
                        'punchMethod': 'GPS',
                        'punchTime': '2026-10-26T08:05:00.000Z',
                      },
                      {
                        'id': 'p-2',
                        'punchType': 'OUT',
                        'punchMethod': 'GPS',
                        'punchTime': '2026-10-26T17:15:00.000Z',
                      },
                    ],
                  },
                ],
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

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: AttendanceCalendarView(apiClient: apiClient),
            ),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Monthly Overview'), findsOneWidget);
      expect(find.text('18d'), findsOneWidget); // Present days
      expect(find.text('160.0h'), findsOneWidget); // 9600 / 60
      expect(find.text('2026-10-26'), findsOneWidget);
      expect(find.text('Punch Timeline'), findsOneWidget);
      expect(find.text('PUNCH IN'), findsOneWidget);
      expect(find.text('PUNCH OUT'), findsOneWidget);
    });

    testWidgets('2. Empty month renders honest empty state',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/attendance/calendar') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'month': '2026-10',
                'summary': {
                  'presentDays': 0,
                  'absentDays': 0,
                  'halfDays': 0,
                  'leaveDays': 0,
                  'totalWorkMinutes': 0,
                  'totalOvertimeMinutes': 0,
                  'lateArrivals': 0,
                },
                'records': [],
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

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: AttendanceCalendarView(apiClient: apiClient),
            ),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.textContaining('No attendance records found'), findsOneWidget);
    });

    testWidgets('3. AttendanceScreen segmented control switches between Live Punch and Calendar',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/attendance/today') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'hasActiveDeployment': true,
                'deployment': {
                  'siteId': 'site-1',
                  'siteName': 'Metro Line 3',
                  'latitude': 19.0657,
                  'longitude': 72.8683,
                  'geofenceRadiusMeters': 150,
                  'shift': {
                    'name': 'Morning Shift',
                    'startTime': '08:00',
                    'endTime': '17:00',
                  },
                },
                'attendanceRecord': null,
                'isPunchedIn': false,
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        } else if (request.url.path == '/api/v1/employee/attendance/calendar') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'month': '2026-10',
                'summary': {'presentDays': 5},
                'records': [],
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

      await tester.pumpWidget(
        MaterialApp(
          home: AttendanceScreen(apiClient: apiClient),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Live Punch'), findsOneWidget);
      expect(find.text('Calendar & History'), findsOneWidget);
      expect(find.text('PUNCH IN'), findsOneWidget);

      // Tap Calendar & History tab
      await tester.tap(find.text('Calendar & History'));
      await tester.pumpAndSettle();

      expect(find.text('Monthly Overview'), findsOneWidget);
    });
  });
}
