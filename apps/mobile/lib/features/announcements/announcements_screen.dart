import 'package:flutter/material.dart';
import '../../shared/widgets/empty_view.dart';

class AnnouncementsScreen extends StatelessWidget {
  const AnnouncementsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Company Announcements'),
      ),
      body: const EmptyView(
        icon: Icons.campaign_outlined,
        title: 'No Announcements Yet',
        message: 'Important operational notices and company broadcasts will be listed here.',
      ),
    );
  }
}
