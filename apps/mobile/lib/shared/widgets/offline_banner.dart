import 'package:flutter/material.dart';
import '../../core/network/network_state.dart';
import '../../core/theme/app_colors.dart';

class OfflineBanner extends StatelessWidget {
  final NetworkStatus status;

  const OfflineBanner({
    super.key,
    required this.status,
  });

  @override
  Widget build(BuildContext context) {
    if (status == NetworkStatus.online) {
      return const SizedBox.shrink();
    }

    final isReconnecting = status == NetworkStatus.reconnecting;
    final bgColor = isReconnecting ? AppColors.warning : AppColors.danger;
    final message = isReconnecting
        ? 'Reconnecting to network...'
        : 'You are offline. Live attendance and punches require an internet connection.';

    return Container(
      width: double.infinity,
      color: bgColor,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Row(
        children: [
          Icon(
            isReconnecting ? Icons.sync_rounded : Icons.wifi_off_rounded,
            color: AppColors.textInverse,
            size: 16,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(
                color: AppColors.textInverse,
                fontSize: 12,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
