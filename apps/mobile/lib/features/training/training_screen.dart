import 'package:flutter/material.dart';
import '../../shared/widgets/empty_view.dart';

class TrainingScreen extends StatelessWidget {
  const TrainingScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Safety & Skill Training'),
      ),
      body: const EmptyView(
        icon: Icons.school_outlined,
        title: 'No Active Modules',
        message: 'Assigned safety briefings and operational training programs will appear here.',
      ),
    );
  }
}
