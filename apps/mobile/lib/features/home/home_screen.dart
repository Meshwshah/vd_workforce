import 'package:flutter/material.dart';
import '../../auth/auth_controller.dart';
import '../../core/network/network_state.dart';
import '../../core/theme/app_colors.dart';
import '../../navigation/app_routes.dart';
import '../../shared/widgets/app_card.dart';
import '../../shared/widgets/offline_banner.dart';
import '../../shared/widgets/status_badge.dart';

class HomeScreen extends StatelessWidget {
  final AuthController authController;
  final NetworkStateController? networkState;

  const HomeScreen({
    super.key,
    required this.authController,
    this.networkState,
  });

  @override
  Widget build(BuildContext context) {
    final user = authController.currentUser;

    return Scaffold(
      appBar: AppBar(
        title: const Text('VD Workforce'),
        actions: [
          IconButton(
            icon: const Icon(Icons.notifications_outlined),
            onPressed: () {
              Navigator.of(context).pushNamed(AppRoutes.announcements);
            },
          ),
          IconButton(
            icon: const Icon(Icons.person_outline_rounded),
            onPressed: () {
              Navigator.of(context).pushNamed(AppRoutes.profile);
            },
          ),
        ],
      ),
      body: Column(
        children: [
          if (networkState != null)
            ValueListenableBuilder<NetworkStatus>(
              valueListenable: networkState!,
              builder: (context, status, _) => OfflineBanner(status: status),
            ),
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  // Greeting & Status Card
                  AppCard(
                    backgroundColor: AppColors.slateDark,
                    border: Border.all(color: AppColors.slateMedium),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              'Welcome, ${user?.employeeId ?? 'Worker'}',
                              style: const TextStyle(
                                color: AppColors.textInverse,
                                fontSize: 18,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            StatusBadge.fromStatus(user?.status ?? 'ACTIVE'),
                          ],
                        ),
                        const SizedBox(height: 6),
                        const Text(
                          'Empowered field worker self-service portal',
                          style: TextStyle(
                            color: AppColors.textMuted,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),

                  // Today's Deployment & Shift Section (Zero Fake Data Guarantee)
                  const Text(
                    "Today's Deployment",
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: AppColors.surfaceMuted,
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: const Icon(
                                Icons.business_outlined,
                                color: AppColors.slateDark,
                                size: 22,
                              ),
                            ),
                            const SizedBox(width: 12),
                            const Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Active Site Assignment',
                                    style: TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.w600,
                                      color: AppColors.textPrimary,
                                    ),
                                  ),
                                  SizedBox(height: 2),
                                  Text(
                                    'No active shift scheduled for today',
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: AppColors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const StatusBadge(
                              label: 'UNASSIGNED',
                              variant: BadgeVariant.neutral,
                            ),
                          ],
                        ),
                        const Divider(color: AppColors.border, height: 24),
                        Row(
                          children: [
                            const Icon(
                              Icons.location_on_outlined,
                              size: 16,
                              color: AppColors.textMuted,
                            ),
                            const SizedBox(width: 6),
                            const Expanded(
                              child: Text(
                                'Site Geofence: Pending Day 10 deployment engine',
                                style: TextStyle(
                                  fontSize: 12,
                                  color: AppColors.textMuted,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),

                  // Quick Action Modules Grid
                  const Text(
                    'Workforce Services',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  GridView.count(
                    crossAxisCount: 2,
                    crossAxisSpacing: 12,
                    mainAxisSpacing: 12,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    childAspectRatio: 1.35,
                    children: [
                      _buildActionCard(
                        context,
                        title: 'Attendance',
                        subtitle: 'Punches & History',
                        icon: Icons.fingerprint_rounded,
                        route: AppRoutes.attendance,
                        iconColor: AppColors.accentBlue,
                      ),
                      _buildActionCard(
                        context,
                        title: 'Leaves',
                        subtitle: 'Apply & Balance',
                        icon: Icons.event_note_rounded,
                        route: AppRoutes.leave,
                        iconColor: AppColors.warning,
                      ),
                      _buildActionCard(
                        context,
                        title: 'Payslips',
                        subtitle: 'Monthly Slips',
                        icon: Icons.receipt_long_rounded,
                        route: AppRoutes.payslips,
                        iconColor: AppColors.success,
                      ),
                      _buildActionCard(
                        context,
                        title: 'PF & ESIC',
                        subtitle: 'Statutory Cards',
                        icon: Icons.shield_outlined,
                        route: AppRoutes.compliance,
                        iconColor: AppColors.info,
                      ),
                    ],
                  ),
                  const SizedBox(height: 20),

                  // Announcements / Notice Board
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Recent Notices',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w700,
                          color: AppColors.textPrimary,
                        ),
                      ),
                      TextButton(
                        onPressed: () {
                          Navigator.of(context).pushNamed(AppRoutes.announcements);
                        },
                        child: const Text('View All'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  AppCard(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                    child: Row(
                      children: [
                        const Icon(
                          Icons.campaign_outlined,
                          color: AppColors.accentBlue,
                          size: 20,
                        ),
                        const SizedBox(width: 12),
                        const Expanded(
                          child: Text(
                            'No new broadcasts from operations.',
                            style: TextStyle(
                              fontSize: 13,
                              color: AppColors.textSecondary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildActionCard(
    BuildContext context, {
    required String title,
    required String subtitle,
    required IconData icon,
    required String route,
    required Color iconColor,
  }) {
    return AppCard(
      onTap: () => Navigator.of(context).pushNamed(route),
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: iconColor.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(icon, color: iconColor, size: 20),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: const TextStyle(
                  fontSize: 11,
                  color: AppColors.textSecondary,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
