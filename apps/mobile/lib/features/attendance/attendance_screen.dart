import 'package:flutter/material.dart';
import '../../shared/widgets/empty_view.dart';

class AttendanceScreen extends StatelessWidget {
  const AttendanceScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Attendance'),
      ),
      body: const EmptyView(
        icon: Icons.fingerprint_rounded,
        title: 'Attendance Module (Phase 3)',
        message: 'Daily punch ingestion, GPS geofencing, and shift reconciliation will be enabled on Days 13–16.',
      ),
    );
  }
}
