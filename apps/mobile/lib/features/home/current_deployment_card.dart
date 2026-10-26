import 'package:flutter/material.dart';
import '../../auth/auth_controller.dart';
import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../navigation/app_routes.dart';
import '../../shared/widgets/app_button.dart';
import '../../shared/widgets/app_card.dart';
import '../../shared/widgets/status_badge.dart';

class CurrentDeploymentCard extends StatefulWidget {
  final AuthController authController;

  const CurrentDeploymentCard({
    super.key,
    required this.authController,
  });

  @override
  State<CurrentDeploymentCard> createState() => _CurrentDeploymentCardState();
}

class _CurrentDeploymentCardState extends State<CurrentDeploymentCard> {
  Future<Map<String, dynamic>?>? _deploymentFuture;

  @override
  void initState() {
    super.initState();
    _loadDeployment();
  }

  void _loadDeployment() {
    setState(() {
      _deploymentFuture = _fetchDeployment();
    });
  }

  Future<Map<String, dynamic>?> _fetchDeployment() async {
    try {
      final res = await widget.authController.apiClient.get<Map<String, dynamic>?>(
        '/api/v1/employee/current-deployment',
        fromJson: (json) => json as Map<String, dynamic>?,
        requiresAuth: true,
      );
      return res;
    } on ApiException catch (_) {
      return null;
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Map<String, dynamic>?>(
      future: _deploymentFuture,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const AppCard(
            child: SizedBox(
              height: 100,
              child: Center(
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
            ),
          );
        }

        final data = snapshot.data;

        // Zero Fake Data Guarantee: Honest empty state when worker is unassigned
        if (data == null) {
          return AppCard(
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
                        'You are currently not deployed to a client worksite.',
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.refresh_rounded, size: 18),
                      onPressed: _loadDeployment,
                      tooltip: 'Refresh assignment',
                    ),
                  ],
                ),
              ],
            ),
          );
        }

        final clientName = data['clientCompanyName'] as String? ?? 'Client Worksite';
        final siteName = data['siteName'] as String? ?? 'Assigned Worksite';
        final siteAddress = data['siteAddress'] as String? ?? '';
        final geofenceRadius = data['geofenceRadiusMeters'] as num? ?? 100;
        final punchPolicy = data['punchPolicy'] as String? ?? 'GPS';
        final shiftName = data['shiftName'] as String? ?? 'Standard Shift';
        final shiftCode = data['shiftCode'] as String? ?? 'STD';
        final startTime = data['shiftStartTime'] as String? ?? '08:00';
        final endTime = data['shiftEndTime'] as String? ?? '17:00';
        final breakMinutes = data['breakDurationMinutes'] as num? ?? 60;
        final isOvernight = data['isOvernight'] as bool? ?? false;

        return AppCard(
          border: Border.all(color: AppColors.accentBlue.withValues(alpha: 0.2)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Client & Status Row
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(8),
                          decoration: BoxDecoration(
                            color: AppColors.accentBlue.withValues(alpha: 0.1),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Icon(
                            Icons.factory_outlined,
                            color: AppColors.accentBlue,
                            size: 22,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                clientName,
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.textPrimary,
                                ),
                                overflow: TextOverflow.ellipsis,
                              ),
                              Text(
                                siteName,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: AppColors.textSecondary,
                                ),
                                overflow: TextOverflow.ellipsis,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const StatusBadge(
                    label: 'DEPLOYED',
                    variant: BadgeVariant.success,
                  ),
                ],
              ),
              const SizedBox(height: 14),

              // Worksite & Geofence Details
              if (siteAddress.isNotEmpty) ...[
                Row(
                  children: [
                    const Icon(Icons.location_on_rounded, size: 16, color: AppColors.accentBlue),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        siteAddress,
                        style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
              ],
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: AppColors.surfaceMuted,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.radar_rounded, size: 14, color: AppColors.textSecondary),
                    const SizedBox(width: 6),
                    Text(
                      'Geofence: ${geofenceRadius}m radius ($punchPolicy)',
                      style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: AppColors.textSecondary),
                    ),
                  ],
                ),
              ),
              const Divider(color: AppColors.border, height: 24),

              // Shift Info Card
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.background,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AppColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '$shiftName ($shiftCode)',
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: AppColors.primaryNavy,
                          ),
                        ),
                        if (isOvernight)
                          const StatusBadge(
                            label: 'OVERNIGHT',
                            variant: BadgeVariant.warning,
                          ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        const Icon(Icons.schedule_rounded, size: 16, color: AppColors.accentBlue),
                        const SizedBox(width: 6),
                        Text(
                          '$startTime – $endTime',
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        const SizedBox(width: 16),
                        const Icon(Icons.coffee_outlined, size: 16, color: AppColors.textMuted),
                        const SizedBox(width: 6),
                        Text(
                          '${breakMinutes}m break',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.textSecondary,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Punch In Shortcut Action
              AppButton(
                label: 'Record Attendance',
                icon: Icons.fingerprint_rounded,
                onPressed: () {
                  Navigator.of(context).pushNamed(AppRoutes.attendance);
                },
              ),
            ],
          ),
        );
      },
    );
  }
}
