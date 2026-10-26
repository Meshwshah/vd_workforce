import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/models/offline_punch.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';
import 'package:vd_workforce_employee/core/network/network_state.dart';
import 'package:vd_workforce_employee/core/services/gps_location_service.dart';
import 'package:vd_workforce_employee/core/services/offline_punch_sync_service.dart';
import 'package:vd_workforce_employee/core/storage/offline_punch_storage.dart';
import 'package:vd_workforce_employee/features/attendance/attendance_screen.dart';

void main() {
  group('Day 44: Mobile Offline Punch Storage & Background SQLite Sync Tests', () {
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

    test('1. InMemoryOfflinePunchStorage accurately persists and updates punch lifecycle',
        () async {
      final storage = InMemoryOfflinePunchStorage();

      final punch = OfflinePunch(
        id: 'punch-offline-1',
        siteId: 'site-1',
        punchType: 'IN',
        punchMethod: 'GPS',
        latitude: 19.0657,
        longitude: 72.8683,
        deviceInfo: 'Flutter-Test',
        clientTimestamp: '2026-10-26T08:00:00.000Z',
        idempotencyKey: 'idem-1',
        createdAt: DateTime.now(),
      );

      await storage.savePunch(punch);
      expect(await storage.getPendingCount(), 1);

      final pending = await storage.getPendingPunches();
      expect(pending.length, 1);
      expect(pending[0].id, 'punch-offline-1');
      expect(pending[0].syncStatus, 'PENDING');

      // Mark synced
      await storage.markPunchSynced('punch-offline-1');
      expect(await storage.getPendingCount(), 0);

      final all = await storage.getAllPunches();
      expect(all.length, 1);
      expect(all[0].syncStatus, 'SYNCED');
    });

    test('2. OfflinePunchSyncService dispatches pending punches in batch to sync-offline',
        () async {
      final storage = InMemoryOfflinePunchStorage();
      await storage.savePunch(
        OfflinePunch(
          id: 'punch-offline-1',
          siteId: 'site-1',
          punchType: 'IN',
          punchMethod: 'GPS',
          latitude: 19.0657,
          longitude: 72.8683,
          deviceInfo: 'Flutter-Test',
          clientTimestamp: '2026-10-26T08:00:00.000Z',
          idempotencyKey: 'idem-1',
          createdAt: DateTime.now(),
        ),
      );

      bool syncEndpointCalled = false;
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/attendance/sync-offline') {
          syncEndpointCalled = true;
          final body = jsonDecode(request.body) as Map<String, dynamic>;
          expect((body['punches'] as List).length, 1);

          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'total': 1,
                'syncedCount': 1,
                'results': [
                  {
                    'idempotencyKey': 'idem-1',
                    'punchType': 'IN',
                    'status': 'SYNCED',
                  }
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

      final syncService = OfflinePunchSyncService(
        apiClient: apiClient,
        storage: storage,
      );

      final syncedCount = await syncService.syncPendingPunches();
      expect(syncedCount, 1);
      expect(syncEndpointCalled, isTrue);
      expect(await storage.getPendingCount(), 0);
    });

    testWidgets('3. AttendanceScreen stores punch offline when network state is offline',
        (tester) async {
      final storage = InMemoryOfflinePunchStorage();
      final networkState = NetworkStateController(NetworkStatus.offline);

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
            punchStorage: storage,
            networkState: networkState,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('PUNCH IN'), findsOneWidget);

      // Tap PUNCH IN while offline
      await tester.tap(find.text('PUNCH IN'));
      await tester.pump();
      await tester.pumpAndSettle();

      // Verify punch was saved locally to offline queue
      expect(await storage.getPendingCount(), 1);
      expect(find.textContaining('saved locally (OFFLINE)'), findsOneWidget);
      expect(find.textContaining('1 Offline Punch Queued'), findsOneWidget);
      expect(find.text('PUNCH OUT'), findsOneWidget);
    });

    testWidgets('4. Sync Now action dispatches queued offline punches',
        (tester) async {
      final storage = InMemoryOfflinePunchStorage();
      await storage.savePunch(
        OfflinePunch(
          id: 'punch-offline-1',
          siteId: 'site-ml3-42',
          punchType: 'IN',
          punchMethod: 'GPS',
          latitude: 19.0658,
          longitude: 72.8685,
          deviceInfo: 'Flutter-Test',
          clientTimestamp: '2026-10-26T08:00:00.000Z',
          idempotencyKey: 'idem-test-1',
          createdAt: DateTime.now(),
        ),
      );

      final networkState = NetworkStateController(NetworkStatus.online);
      bool syncCalled = false;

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
        } else if (request.url.path == '/api/v1/attendance/sync-offline') {
          syncCalled = true;
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'total': 1,
                'syncedCount': 1,
                'results': [
                  {'idempotencyKey': 'idem-test-1', 'status': 'SYNCED'}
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
            punchStorage: storage,
            networkState: networkState,
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.textContaining('1 Offline Punch Queued'), findsOneWidget);
      expect(find.text('Sync Now'), findsOneWidget);

      await tester.tap(find.text('Sync Now'));
      await tester.pump();
      await tester.pumpAndSettle();

      expect(syncCalled, isTrue);
      expect(await storage.getPendingCount(), 0);
      expect(find.textContaining('Successfully synced 1 offline punch'), findsOneWidget);
    });
  });
}
