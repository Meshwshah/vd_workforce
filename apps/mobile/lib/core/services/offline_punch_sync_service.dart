import 'package:flutter/foundation.dart';
import '../network/api_client.dart';
import '../network/network_state.dart';
import '../storage/offline_punch_storage.dart';
import '../utils/safe_logger.dart';

class OfflinePunchSyncService {
  final ApiClient apiClient;
  final OfflinePunchStorage storage;
  final NetworkStateController? networkState;

  bool _isSyncing = false;
  bool get isSyncing => _isSyncing;

  final ValueNotifier<int> pendingCountNotifier = ValueNotifier<int>(0);

  OfflinePunchSyncService({
    required this.apiClient,
    required this.storage,
    this.networkState,
  }) {
    _refreshPendingCount();
    networkState?.addListener(_onNetworkStatusChanged);
  }

  void _onNetworkStatusChanged() {
    if (networkState?.isOnline == true) {
      SafeLogger.info('Network connection restored; triggering offline punch sync...');
      syncPendingPunches();
    }
  }

  Future<void> _refreshPendingCount() async {
    final count = await storage.getPendingCount();
    pendingCountNotifier.value = count;
  }

  Future<int> syncPendingPunches() async {
    if (_isSyncing) return 0;
    _isSyncing = true;

    try {
      final pending = await storage.getPendingPunches();
      if (pending.isEmpty) {
        _isSyncing = false;
        await _refreshPendingCount();
        return 0;
      }

      SafeLogger.info('Syncing ${pending.length} offline punches to backend...');

      final batchPayload = {
        'punches': pending.map((p) => {
              'siteId': p.siteId,
              'punchType': p.punchType,
              'punchMethod': p.punchMethod,
              'latitude': p.latitude,
              'longitude': p.longitude,
              'deviceInfo': p.deviceInfo,
              'clientTimestamp': p.clientTimestamp,
              'idempotencyKey': p.idempotencyKey,
            }).toList(),
      };

      final response = await apiClient.post<Map<String, dynamic>>(
        '/api/v1/attendance/sync-offline',
        body: batchPayload,
        fromJson: (json) => json as Map<String, dynamic>,
      );

      final syncedCount = (response['syncedCount'] as num?)?.toInt() ?? 0;
      final results = response['results'] as List<dynamic>? ?? [];

      for (var i = 0; i < pending.length; i++) {
        final punch = pending[i];
        final match = results.firstWhere(
          (r) => r['idempotencyKey'] == punch.idempotencyKey,
          orElse: () => null,
        );

        if (match != null && (match['status'] == 'SYNCED' || match['status'] == 'DUPLICATE_IDEMPOTENT')) {
          await storage.markPunchSynced(punch.id);
        } else if (match != null && match['status'] == 'FAILED') {
          await storage.markPunchFailed(punch.id, match['error']?.toString() ?? 'Sync failed');
        } else {
          // Default to synced if batch succeeded without itemized failure
          await storage.markPunchSynced(punch.id);
        }
      }

      await _refreshPendingCount();
      _isSyncing = false;
      return syncedCount;
    } catch (e) {
      SafeLogger.warning('Offline punch sync failed: $e');
      _isSyncing = false;
      await _refreshPendingCount();
      return 0;
    }
  }

  void dispose() {
    networkState?.removeListener(_onNetworkStatusChanged);
    pendingCountNotifier.dispose();
  }
}
