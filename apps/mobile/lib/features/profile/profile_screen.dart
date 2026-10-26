import 'package:flutter/material.dart';
import '../../auth/auth_controller.dart';
import '../../core/config/environment.dart';
import '../../core/theme/app_colors.dart';
import '../../core/utils/masking.dart';
import '../auth/pin_setup_screen.dart';
import '../../shared/widgets/app_button.dart';
import '../../shared/widgets/app_card.dart';
import '../../shared/widgets/status_badge.dart';

class ProfileScreen extends StatelessWidget {
  final AuthController authController;

  const ProfileScreen({
    super.key,
    required this.authController,
  });

  @override
  Widget build(BuildContext context) {
    final user = authController.currentUser;
    final config = AppConfig.current;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Worker Profile'),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            // User Header Card
            AppCard(
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 30,
                    backgroundColor: AppColors.primaryNavy,
                    child: Text(
                      user?.email?.isNotEmpty == true
                          ? user!.email![0].toUpperCase()
                          : 'W',
                      style: const TextStyle(
                        color: AppColors.textInverse,
                        fontSize: 22,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          user?.employeeId ?? 'Employee',
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            StatusBadge.fromStatus(user?.status ?? 'ACTIVE'),
                            const SizedBox(width: 8),
                            Text(
                              user?.roleName ?? user?.roleId ?? 'Field Worker',
                              style: const TextStyle(
                                fontSize: 13,
                                color: AppColors.textSecondary,
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // Profile Details
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Contact & Identity',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const Divider(color: AppColors.border, height: 24),
                  _buildDetailRow(
                    'Registered Mobile',
                    MaskingUtils.maskPhone(user?.phone),
                    Icons.phone_android_rounded,
                  ),
                  const SizedBox(height: 14),
                  _buildDetailRow(
                    'Email Address',
                    user?.email != null && user!.email!.isNotEmpty ? user.email! : '—',
                    Icons.email_outlined,
                  ),
                  const SizedBox(height: 14),
                  _buildDetailRow(
                    'Employee UID',
                    user?.id.substring(0, 8) ?? '—',
                    Icons.badge_outlined,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Security & Access',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const Divider(color: AppColors.border, height: 24),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.pin_outlined, color: AppColors.primaryNavy),
                    title: const Text(
                      'Security PIN',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: AppColors.textPrimary,
                      ),
                    ),
                    subtitle: const Text(
                      'Set up or update your 4 to 6 digit quick-login PIN',
                      style: TextStyle(fontSize: 12, color: AppColors.textSecondary),
                    ),
                    trailing: const Icon(Icons.arrow_forward_ios_rounded, size: 16, color: AppColors.textSecondary),
                    onTap: () {
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => PinSetupScreen(authController: authController),
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // App & Environment Info
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Application Info',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const Divider(color: AppColors.border, height: 24),
                  _buildDetailRow('App Version', 'v${config.appVersion} (${config.buildNumber})', Icons.info_outline),
                  const SizedBox(height: 14),
                  _buildDetailRow('Environment', config.environment.name.toUpperCase(), Icons.cloud_outlined),
                  const SizedBox(height: 14),
                  _buildDetailRow('Security Protocol', 'Cloudflare Workers HTTPS', Icons.security_rounded),
                ],
              ),
            ),
            const SizedBox(height: 24),

            // Logout Action
            AppButton(
              label: 'Sign Out',
              icon: Icons.logout_rounded,
              variant: AppButtonVariant.outline,
              onPressed: () async {
                final confirm = await showDialog<bool>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    title: const Text('Sign Out'),
                    content: const Text('Are you sure you want to end your current session?'),
                    actions: [
                      TextButton(
                        onPressed: () => Navigator.of(ctx).pop(false),
                        child: const Text('Cancel'),
                      ),
                      TextButton(
                        onPressed: () => Navigator.of(ctx).pop(true),
                        child: const Text('Sign Out', style: TextStyle(color: AppColors.danger)),
                      ),
                    ],
                  ),
                );

                if (confirm == true) {
                  await authController.logout();
                }
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDetailRow(String label, String value, IconData icon) {
    return Row(
      children: [
        Icon(icon, size: 18, color: AppColors.textSecondary),
        const SizedBox(width: 12),
        Text(
          label,
          style: const TextStyle(
            fontSize: 13,
            color: AppColors.textSecondary,
          ),
        ),
        const Spacer(),
        Text(
          value,
          style: const TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: AppColors.textPrimary,
          ),
        ),
      ],
    );
  }
}
