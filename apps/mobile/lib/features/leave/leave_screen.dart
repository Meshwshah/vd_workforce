import 'package:flutter/material.dart';
import '../../shared/widgets/empty_view.dart';

class LeaveScreen extends StatelessWidget {
  const LeaveScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Leave Management'),
      ),
      body: const EmptyView(
        icon: Icons.event_note_rounded,
        title: 'Leave Module (Phase 3)',
        message: 'Leave requests, balance tracking, and supervisor approvals will be enabled on Day 19.',
      ),
    );
  }
}
