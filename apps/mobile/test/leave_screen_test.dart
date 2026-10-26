import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';
import 'package:vd_workforce_employee/features/leave/leave_screen.dart';

void main() {
  group('Day 28 & Day 46: Employee App Leave Management Tests', () {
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

    testWidgets('1. Renders LeaveScreen with baseline balance quotas and application history',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: LeaveScreen(),
        ),
      );

      // Verify Header
      expect(find.text('Leave Management'), findsOneWidget);
      expect(find.text('Annual Leave Quotas'), findsOneWidget);

      // Verify Leave Quota Cards
      expect(find.text('Casual Leave'), findsOneWidget);
      expect(find.text('Sick Leave'), findsOneWidget);
      expect(find.text('Earned Leave'), findsOneWidget);
      expect(find.text('Loss of Pay'), findsOneWidget);

      // Verify History items
      expect(find.text('Leave Application History'), findsOneWidget);
      expect(find.text('CASUAL LEAVE'), findsOneWidget);
      expect(find.text('PENDING'), findsOneWidget);
      expect(find.text('SICK LEAVE'), findsOneWidget);
      expect(find.text('APPROVED'), findsOneWidget);
    });

    testWidgets('2. Opens Apply for Leave bottom sheet and submits application locally',
        (tester) async {
      bool leaveAppliedCallback = false;

      await tester.pumpWidget(
        MaterialApp(
          home: LeaveScreen(
            onLeaveApplied: () {
              leaveAppliedCallback = true;
            },
          ),
        ),
      );

      // Tap Apply button
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();

      // Bottom sheet is visible
      expect(find.text('Apply for Leave'), findsOneWidget);
      expect(find.text('Leave Type'), findsOneWidget);
      expect(find.text('Reason for Leave *'), findsOneWidget);

      // Enter Reason
      await tester.enterText(
        find.byType(TextField).last,
        'Personal emergency at home',
      );
      await tester.pumpAndSettle();

      // Submit application
      await tester.tap(find.text('Submit Leave Application'));
      await tester.pumpAndSettle();

      expect(leaveAppliedCallback, isTrue);
      expect(
          find.text('Leave application submitted successfully for supervisor approval.'),
          findsOneWidget);
      expect(find.text('Reason: Personal emergency at home'), findsOneWidget);
    });

    testWidgets('3. Allows employee to cancel a pending leave application locally',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: LeaveScreen(),
        ),
      );

      expect(find.text('Cancel Request'), findsOneWidget);

      // Scroll to make sure button is visible in test viewport
      await tester.ensureVisible(find.text('Cancel Request'));
      await tester.pumpAndSettle();

      // Tap Cancel Request
      await tester.tap(find.text('Cancel Request'));
      await tester.pumpAndSettle();

      expect(find.text('Leave request cancelled successfully.'), findsOneWidget);
      expect(find.text('CANCELLED'), findsOneWidget);
      expect(find.text('Cancel Request'), findsNothing);
    });

    testWidgets('4. Live API integration: loads live quotas and leaves from backend endpoints',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/leave-balances') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': [
                {
                  'id': 'bal-1',
                  'leaveType': 'CASUAL',
                  'allocatedDays': 14.0,
                  'usedDays': 3.0,
                  'pendingDays': 1.0,
                  'availableDays': 10.0,
                },
                {
                  'id': 'bal-2',
                  'leaveType': 'SICK',
                  'allocatedDays': 10.0,
                  'usedDays': 2.0,
                  'pendingDays': 0.0,
                  'availableDays': 8.0,
                },
              ],
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        } else if (request.url.path == '/api/v1/employee/leaves') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'leaveRequests': [
                  {
                    'id': 'live-req-101',
                    'leaveType': 'CASUAL',
                    'startDate': '2026-11-01',
                    'endDate': '2026-11-02',
                    'daysCount': 2.0,
                    'isPaid': true,
                    'reason': 'Attending wedding in Surat',
                    'status': 'PENDING',
                    'createdAt': '2026-10-25T10:00:00Z',
                  },
                ],
                'total': 1,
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

      await tester.pumpWidget(
        MaterialApp(
          home: LeaveScreen(apiClient: apiClient),
        ),
      );
      await tester.pumpAndSettle();

      // Verify live balance loaded
      expect(find.text('Casual Leave'), findsOneWidget);
      expect(find.text('10.0'), findsOneWidget);
      expect(find.text('Used: 3.0d • Pending: 1.0d'), findsOneWidget);

      // Verify live request loaded
      expect(find.text('Reason: Attending wedding in Surat'), findsOneWidget);
      expect(find.text('2026-11-01  ➔  2026-11-02'), findsOneWidget);
      expect(find.text('(2.0 days)'), findsOneWidget);
      expect(find.text('Cancel Request'), findsOneWidget);
    });

    testWidgets('5. Live API integration: submits leave application to backend and refreshes',
        (tester) async {
      bool leaveAppliedCalled = false;
      bool postLeaveCalled = false;

      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/leave-balances') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': [
                {
                  'id': 'bal-1',
                  'leaveType': 'CASUAL',
                  'allocatedDays': 12.0,
                  'usedDays': 0.0,
                  'pendingDays': 0.0,
                  'availableDays': 12.0,
                },
              ],
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        } else if (request.url.path == '/api/v1/employee/leaves') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'leaveRequests': postLeaveCalled
                    ? [
                        {
                          'id': 'live-req-submitted',
                          'leaveType': 'CASUAL',
                          'startDate': '2026-11-05',
                          'endDate': '2026-11-05',
                          'daysCount': 1.0,
                          'isPaid': true,
                          'reason': 'Family gathering',
                          'status': 'PENDING',
                          'createdAt': '2026-10-26T12:00:00Z',
                        }
                      ]
                    : [],
                'total': postLeaveCalled ? 1 : 0,
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        } else if (request.url.path == '/api/v1/leaves/apply' && request.method == 'POST') {
          postLeaveCalled = true;
          final body = jsonDecode(request.body);
          expect(body['leaveType'], 'CASUAL');
          expect(body['reason'], 'Family gathering');
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'id': 'live-req-submitted',
                'leaveType': 'CASUAL',
                'daysCount': 1.0,
                'status': 'PENDING',
              },
            }),
            201,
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

      await tester.pumpWidget(
        MaterialApp(
          home: LeaveScreen(
            apiClient: apiClient,
            onLeaveApplied: () => leaveAppliedCalled = true,
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Open Apply Bottom Sheet
      await tester.tap(find.text('Apply'));
      await tester.pumpAndSettle();

      // Enter Reason
      await tester.enterText(
        find.byType(TextField).last,
        'Family gathering',
      );
      await tester.pumpAndSettle();

      // Submit
      await tester.tap(find.text('Submit Leave Application'));
      await tester.pumpAndSettle();

      expect(postLeaveCalled, isTrue);
      expect(leaveAppliedCalled, isTrue);
      expect(
          find.text('Leave application submitted successfully for supervisor approval.'),
          findsOneWidget);
      expect(find.text('Reason: Family gathering'), findsOneWidget);
    });

    testWidgets('6. Live API integration: cancels pending leave via API endpoint',
        (tester) async {
      bool cancelCalled = false;

      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/leave-balances') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': [],
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        } else if (request.url.path == '/api/v1/employee/leaves') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'leaveRequests': [
                  {
                    'id': 'req-to-cancel',
                    'leaveType': 'CASUAL',
                    'startDate': '2026-11-05',
                    'endDate': '2026-11-05',
                    'daysCount': 1.0,
                    'isPaid': true,
                    'reason': 'Plans changed',
                    'status': cancelCalled ? 'CANCELLED' : 'PENDING',
                    'createdAt': '2026-10-26T12:00:00Z',
                  }
                ],
                'total': 1,
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        } else if (request.url.path == '/api/v1/employee/leaves/req-to-cancel/cancel' &&
            request.method == 'POST') {
          cancelCalled = true;
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'id': 'req-to-cancel',
                'status': 'CANCELLED',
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

      await tester.pumpWidget(
        MaterialApp(
          home: LeaveScreen(apiClient: apiClient),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Cancel Request'), findsOneWidget);

      // Scroll to ensure button is visible in viewport
      await tester.ensureVisible(find.text('Cancel Request'));
      await tester.pumpAndSettle();

      // Tap Cancel Request
      await tester.tap(find.text('Cancel Request'));
      await tester.pumpAndSettle();

      expect(cancelCalled, isTrue);
      expect(find.text('Leave request cancelled successfully.'), findsOneWidget);
    });
  });
}
