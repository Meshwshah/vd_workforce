import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vd_workforce_employee/features/leave/leave_screen.dart';

void main() {
  group('Day 28: Employee App Leave Management Tests', () {
    testWidgets('1. Renders LeaveScreen with balance quotas and application history', (tester) async {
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

    testWidgets('2. Opens Apply for Leave bottom sheet and submits application', (tester) async {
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
      expect(find.text('Leave application submitted successfully for supervisor approval.'), findsOneWidget);
      expect(find.text('Reason: Personal emergency at home'), findsOneWidget);
    });

    testWidgets('3. Allows employee to cancel a pending leave application', (tester) async {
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
  });
}
