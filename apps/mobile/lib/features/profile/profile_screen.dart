import 'package:flutter/material.dart';
import '../../auth/auth_controller.dart';
import '../../core/config/environment.dart';
import '../../core/theme/app_colors.dart';
import '../../core/utils/masking.dart';
import '../auth/pin_setup_screen.dart';
import '../../shared/widgets/app_button.dart';
import '../../shared/widgets/app_card.dart';
import '../../shared/widgets/status_badge.dart';

class ProfileScreen extends StatefulWidget {
  final AuthController authController;

  const ProfileScreen({
    super.key,
    required this.authController,
  });

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  Map<String, dynamic>? _profileData;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  Future<void> _loadProfile() async {
    try {
      final res = await widget.authController.apiClient.get<Map<String, dynamic>>(
        '/api/v1/employee/profile',
        fromJson: (json) => json as Map<String, dynamic>,
        requiresAuth: true,
      );
      if (mounted) {
        setState(() {
          _profileData = res;
        });
      }
    } catch (_) {
      // Keep existing data on network error
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.authController.currentUser;
    final config = AppConfig.current;

    final displayName = _profileData?['fullName'] as String? ?? user?.employeeId ?? 'Employee';
    final empCode = _profileData?['employeeCode'] as String? ?? user?.employeeId ?? '—';
    final trade = _profileData?['trade'] as String? ?? 'Field Worker';
    final expYears = _profileData?['experienceYears'] as num? ?? 0;
    final status = _profileData?['employmentStatus'] as String? ?? user?.status ?? 'ACTIVE';

    final aadhaar = _profileData?['aadhaarReference'] as String?;
    final pan = _profileData?['panReference'] as String?;
    final bankAccount = _profileData?['bankAccountNumber'] as String?;
    final bankName = _profileData?['bankName'] as String?;
    final ifsc = _profileData?['bankIfscCode'] as String?;
    final uan = _profileData?['uanReference'] as String?;
    final esic = _profileData?['esicReference'] as String?;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Worker Profile'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            onPressed: _loadProfile,
            tooltip: 'Refresh profile',
          ),
        ],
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
                      displayName.isNotEmpty ? displayName[0].toUpperCase() : 'W',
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
                          displayName,
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            StatusBadge.fromStatus(status),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                expYears > 0 ? '$trade • ${expYears}y exp' : trade,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: AppColors.textSecondary,
                                  fontWeight: FontWeight.w500,
                                ),
                                overflow: TextOverflow.ellipsis,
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

            // Profile & Contact Details Card
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Contact & Identification',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const Divider(color: AppColors.border, height: 24),
                  _buildDetailRow(
                    'Employee Code',
                    empCode,
                    Icons.badge_outlined,
                  ),
                  const SizedBox(height: 14),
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
                    'Trade Qualification',
                    trade,
                    Icons.handyman_outlined,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // Statutory Compliance Card (Masked Sensitive Data)
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Statutory & Banking Details',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const Divider(color: AppColors.border, height: 24),
                  _buildDetailRow(
                    'Aadhaar Number',
                    MaskingUtils.maskAadhaar(aadhaar),
                    Icons.credit_card_rounded,
                  ),
                  const SizedBox(height: 14),
                  _buildDetailRow(
                    'PAN Card',
                    MaskingUtils.maskPan(pan),
                    Icons.assignment_ind_outlined,
                  ),
                  const SizedBox(height: 14),
                  _buildDetailRow(
                    'Bank Account',
                    bankAccount ?? '—',
                    Icons.account_balance_rounded,
                  ),
                  const SizedBox(height: 14),
                  _buildDetailRow(
                    'Bank / IFSC',
                    bankName != null && ifsc != null ? '$bankName ($ifsc)' : '—',
                    Icons.account_balance_wallet_outlined,
                  ),
                  const SizedBox(height: 14),
                  _buildDetailRow(
                    'EPF UAN',
                    MaskingUtils.maskUan(uan),
                    Icons.shield_outlined,
                  ),
                  const SizedBox(height: 14),
                  _buildDetailRow(
                    'ESIC Number',
                    esic != null && esic.isNotEmpty ? esic : '—',
                    Icons.health_and_safety_outlined,
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // Security & PIN Management Card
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
                          builder: (_) => PinSetupScreen(authController: widget.authController),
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
                  await widget.authController.logout();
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
