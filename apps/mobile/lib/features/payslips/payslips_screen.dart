import 'package:flutter/material.dart';
import '../../shared/widgets/empty_view.dart';

class PayslipsScreen extends StatelessWidget {
  const PayslipsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('My Payslips'),
      ),
      body: const EmptyView(
        icon: Icons.receipt_long_rounded,
        title: 'Payroll & Payslips (Phase 4)',
        message: 'Monthly payslip generation and secure PDF downloads will be enabled on Day 28.',
      ),
    );
  }
}
