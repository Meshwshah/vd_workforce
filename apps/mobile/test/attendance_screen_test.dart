import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vd_workforce_employee/features/attendance/attendance_screen.dart';

void main() {
  group('AttendanceScreen Flutter Widget Tests (Day 20)', () {
    testWidgets('1. Renders AttendanceScreen with worksite, geofence, and central punch button', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: AttendanceScreen(),
        ),
      );

      // Verify Header and Worksite card
      expect(find.text('Attendance & Geofencing'), findsOneWidget);
      expect(find.text('Metro Line 3 - Pier 42'), findsOneWidget);
      expect(find.text('SITE-ML3-42'), findsOneWidget);
      expect(find.text('IN GEOFENCE'), findsOneWidget);

      // Verify One-tap Button
      expect(find.text('PUNCH IN'), findsOneWidget);
      expect(find.text('Tap to record Shift Start'), findsOneWidget);

      // Verify Method chips
      expect(find.text('GPS'), findsOneWidget);
      expect(find.text('QR'), findsOneWidget);
      expect(find.text('Face'), findsOneWidget);
      expect(find.text('Bio'), findsOneWidget);
    });

    testWidgets('2. Tapping PUNCH IN records punch and toggles state to PUNCH OUT', (tester) async {
      bool punchTriggered = false;

      await tester.pumpWidget(
        MaterialApp(
          home: AttendanceScreen(
            onPunchCompleted: () {
              punchTriggered = true;
            },
          ),
        ),
      );

      // Tap central Punch In button
      await tester.tap(find.text('PUNCH IN'));
      await tester.pump(); // Start loading

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      // Wait for simulated network verification
      await tester.pump(const Duration(milliseconds: 700));

      expect(punchTriggered, isTrue);
      expect(find.text('PUNCH OUT'), findsOneWidget);
      expect(find.text('Tap to record Shift Finish'), findsOneWidget);
      expect(find.text('PRESENT'), findsOneWidget);
      expect(find.textContaining('Punch IN successful'), findsOneWidget);
    });

    testWidgets('3. Allows switching verification mode between GPS, QR, Face, and Bio', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: AttendanceScreen(),
        ),
      );

      // Select QR
      await tester.tap(find.text('QR'));
      await tester.pump();

      // Punch with QR
      await tester.tap(find.text('PUNCH IN'));
      await tester.pump(const Duration(milliseconds: 700));

      expect(find.textContaining('via QR'), findsOneWidget);
    });
  });
}
