import 'package:flutter/material.dart';
import '../../core/theme/app_colors.dart';

enum BadgeVariant {
  success,
  warning,
  danger,
  info,
  neutral,
}

class StatusBadge extends StatelessWidget {
  final String label;
  final BadgeVariant variant;

  const StatusBadge({
    super.key,
    required this.label,
    this.variant = BadgeVariant.neutral,
  });

  factory StatusBadge.fromStatus(String? status) {
    if (status == null) {
      return const StatusBadge(label: 'UNKNOWN', variant: BadgeVariant.neutral);
    }
    final s = status.toUpperCase();
    if (s == 'ACTIVE' || s == 'PRESENT' || s == 'APPROVED' || s == 'VERIFIED' || s == 'PAID') {
      return StatusBadge(label: s, variant: BadgeVariant.success);
    }
    if (s == 'PENDING' || s == 'PROBATION' || s == 'PROCESSING' || s == 'HALF_DAY') {
      return StatusBadge(label: s, variant: BadgeVariant.warning);
    }
    if (s == 'REJECTED' || s == 'SUSPENDED' || s == 'TERMINATED' || s == 'ABSENT') {
      return StatusBadge(label: s, variant: BadgeVariant.danger);
    }
    if (s == 'ON_LEAVE' || s == 'INFO' || s == 'WEEKLY_OFF') {
      return StatusBadge(label: s, variant: BadgeVariant.info);
    }
    return StatusBadge(label: s, variant: BadgeVariant.neutral);
  }

  @override
  Widget build(BuildContext context) {
    final (bgColor, textColor) = switch (variant) {
      BadgeVariant.success => (AppColors.successBg, AppColors.success),
      BadgeVariant.warning => (AppColors.warningBg, AppColors.warning),
      BadgeVariant.danger => (AppColors.dangerBg, AppColors.danger),
      BadgeVariant.info => (AppColors.infoBg, AppColors.info),
      BadgeVariant.neutral => (AppColors.surfaceMuted, AppColors.textSecondary),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: textColor,
          fontSize: 11,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.3,
        ),
      ),
    );
  }
}
