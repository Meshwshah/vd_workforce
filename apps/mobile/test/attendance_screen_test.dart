import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';
import 'package:vd_workforce_employee/core/services/gps_location_service.dart';
import 'package:vd_workforce_employee/core/utils/geofence.dart';
import 'package:vd_workforce_employee/features/attendance/attendance_screen.dart';

void main() {
  group('Day 43: Mobile Geofenced Punch-In / Punch-Out Engine with GPS Latch Tests', () {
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

    test('1. GeofenceCalculator correctly computes Haversine distances', () {
      // Coords: BKC site (19.0657, 72.8683) and a point ~25 meters away
      final insideResult = GeofenceCalculator.isWithinGeofence(
        workerLat: 19.0658,
        workerLon: 72.8685,
        siteLat: 19.0657,
        siteLon: 72.8683,
        radiusMeters: 150,
      );
      expect(insideResult.isWithin, isTrue);
      expect(insideResult.distanceMeters, lessThanOrEqualTo(50));

      // Coords: ~2.5 kilometers away
      final outsideResult = GeofenceCalculator.isWithinGeofence(
        workerLat: 19.0850,
        workerLon: 72.8900,
        siteLat: 19.0657,
        siteLon: 72.8683,
        radiusMeters: 150,
      );
      expect(outsideResult.isWithin, isFalse);
      expect(outsideResult.distanceMeters, greaterThan(1000));
    });

    testWidgets('2. AttendanceScreen renders honest empty state when worker is unassigned',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/attendance/today') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'hasActiveDeployment': false,
                'deployment': null,
                'attendanceRecord': null,
                'isPunchedIn': false,
                'lastPunch': null,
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

      expect(find.text('No Active Workforce Deployment'), findsOneWidget);
      expect(
        find.text(
          'You must be actively deployed to a client worksite to record attendance. Please contact your Operations Supervisor or project manager.',
        ),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.location_off_rounded), findsOneWidget);
    });

    testWidgets('3. AttendanceScreen renders active worksite, GPS latched status, and IN GEOFENCE',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/attendance/today') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'hasActiveDeployment': true,
                'deployment': {
                  'siteId': 'site-ml3-42',
                  'siteName': 'Metro Line 3 - Pier 42',
                  'siteCode': 'SITE-ML3-42',
                  'latitude': 19.0657,
                  'longitude': 72.8683,
                  'geofenceRadiusMeters': 150,
                  'shift': {
                    'name': 'Morning Shift',
                    'startTime': '08:00',
                    'endTime': '17:00',
                    'isOvernight': false,
                    'graceTimeMinutes': 15,
                  },
                },
                'attendanceRecord': null,
                'isPunchedIn': false,
                'lastPunch': null,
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

      final gpsService = DefaultGpsLocationService(
        initialLocation: GpsLocation(
          latitude: 19.0658,
          longitude: 72.8685,
          accuracyMeters: 4.5,
          timestamp: DateTime.now(),
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          home: AttendanceScreen(
            apiClient: apiClient,
            gpsService: gpsService,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Metro Line 3 - Pier 42'), findsOneWidget);
      expect(find.text('SITE-ML3-42'), findsOneWidget);
      expect(find.textContaining('IN GEOFENCE'), findsOneWidget);
      expect(find.text('PUNCH IN'), findsOneWidget);
      expect(find.textContaining('Latch GPS'), findsOneWidget);
    });

    testWidgets('4. AttendanceScreen disables punch when worker is OUTSIDE geofence',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/attendance/today') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'hasActiveDeployment': true,
                'deployment': {
                  'siteId': 'site-ml3-42',
                  'siteName': 'Metro Line 3 - Pier 42',
                  'siteCode': 'SITE-ML3-42',
                  'latitude': 19.0657,
                  'longitude': 72.8683,
                  'geofenceRadiusMeters': 150,
                  'shift': {
                    'name': 'Morning Shift',
                    'startTime': '08:00',
                    'endTime': '17:00',
                    'isOvernight': false,
                  },
                },
                'attendanceRecord': null,
                'isPunchedIn': false,
                'lastPunch': null,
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

      // Coordinates ~2.5km away from site
      final gpsService = DefaultGpsLocationService(
        initialLocation: GpsLocation(
          latitude: 19.0850,
          longitude: 72.8900,
          accuracyMeters: 8.0,
          timestamp: DateTime.now(),
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          home: AttendanceScreen(
            apiClient: apiClient,
            gpsService: gpsService,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.textContaining('OUTSIDE GEOFENCE'), findsOneWidget);
      expect(find.text('OFF-SITE'), findsOneWidget);
      expect(find.textContaining('Move within 150m of worksite to enable punch'), findsOneWidget);
    });

    testWidgets('5. AttendanceScreen successfully punches IN and refreshes to PUNCH OUT',
        (tester) async {
      int todayCallCount = 0;
      bool punchCalled = false;

      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/attendance/today') {
          todayCallCount++;
          final isPunchedIn = todayCallCount > 1; // True after punch succeeds
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'hasActiveDeployment': true,
                'deployment': {
                  'siteId': 'site-ml3-42',
                  'siteName': 'Metro Line 3 - Pier 42',
                  'siteCode': 'SITE-ML3-42',
                  'latitude': 19.0657,
                  'longitude': 72.8683,
                  'geofenceRadiusMeters': 150,
                  'shift': {
                    'name': 'Morning Shift',
                    'startTime': '08:00',
                    'endTime': '17:00',
                    'isOvernight': false,
                  },
                },
                'attendanceRecord': isPunchedIn
                    ? {
                        'status': 'PRESENT',
                        'firstInTime': '08:05',
                        'lastOutTime': null,
                        'totalWorkMinutes': 0,
                      }
                    : null,
                'isPunchedIn': isPunchedIn,
                'lastPunch': isPunchedIn
                    ? {
                        'punchType': 'IN',
                        'punchMethod': 'GPS',
                        'punchTime': DateTime.now().toIso8601String(),
                      }
                    : null,
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        } else if (request.url.path == '/api/v1/attendance/punch') {
          punchCalled = true;
          final payload = jsonDecode(request.body) as Map<String, dynamic>;
          expect(payload['siteId'], 'site-ml3-42');
          expect(payload['punchType'], 'IN');
          expect(payload['punchMethod'], 'GPS');
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'punch': {
                  'id': 'punch-1',
                  'punchType': 'IN',
                  'punchMethod': 'GPS',
                },
                'attendanceRecord': {
                  'status': 'PRESENT',
                  'firstInTime': '08:05',
                },
              },
            }),
            201,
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

      final gpsService = DefaultGpsLocationService(
        initialLocation: GpsLocation(
          latitude: 19.0658,
          longitude: 72.8685,
          accuracyMeters: 4.5,
          timestamp: DateTime.now(),
        ),
      );

      await tester.pumpWidget(
        MaterialApp(
          home: AttendanceScreen(
            apiClient: apiClient,
            gpsService: gpsService,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('PUNCH IN'), findsOneWidget);

      // Tap PUNCH IN
      await tester.tap(find.text('PUNCH IN'));
      await tester.pump();
      await tester.pumpAndSettle();

      expect(punchCalled, isTrue);
      expect(find.textContaining('Punch IN recorded successfully'), findsOneWidget);
      expect(find.text('PUNCH OUT'), findsOneWidget);
    });
  });
}
