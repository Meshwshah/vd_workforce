import 'package:flutter/material.dart';
import '../../shared/widgets/empty_view.dart';

class ComplianceScreen extends StatelessWidget {
  const ComplianceScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('PF & ESIC Compliance'),
      ),
      body: const EmptyView(
        icon: Icons.shield_outlined,
        title: 'Statutory Compliance (Phase 4)',
        message: 'EPF UAN passbook, ESIC insurance cards, and statutory contributions will be enabled on Days 22–24.',
      ),
    );
  }
}
