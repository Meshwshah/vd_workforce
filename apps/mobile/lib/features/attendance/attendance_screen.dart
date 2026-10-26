import 'package:flutter/material.dart';
import '../../auth/auth_controller.dart';
import '../../auth/secure_token_storage.dart';
import '../../core/config/environment.dart';
import '../../core/models/offline_punch.dart';
import '../../core/network/api_client.dart';
import '../../core/network/network_state.dart';
import '../../core/services/gps_location_service.dart';
import '../../core/services/offline_punch_sync_service.dart';
import '../../core/storage/offline_punch_storage.dart';
import '../../core/theme/app_colors.dart';
import '../../core/utils/geofence.dart';
import 'attendance_calendar_view.dart';
import '../../shared/widgets/app_card.dart';
import '../../shared/widgets/app_button.dart';
import '../../shared/widgets/status_badge.dart';

enum PunchMode { gps, qr, face, biometric }

class AttendanceScreen extends StatefulWidget {
  final ApiClient? apiClient;
  final AuthController? authController;
  final GpsLocationService? gpsService;
  final OfflinePunchStorage? punchStorage;
  final OfflinePunchSyncService? syncService;
  final NetworkStateController? networkState;
  final VoidCallback? onPunchCompleted;

  const AttendanceScreen({
    super.key,
    this.apiClient,
    this.authController,
    this.gpsService,
    this.punchStorage,
    this.syncService,
    this.networkState,
    this.onPunchCompleted,
  });

  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  late final ApiClient _apiClient;
  late final GpsLocationService _gpsService;
  late final OfflinePunchStorage _punchStorage;
  late final OfflinePunchSyncService _syncService;

  bool _isLoading = true;
  bool _isPunching = false;
  bool _hasActiveDeployment = false;

  // Worksite context
  String? _siteId;
  String _siteName = '';
  String _siteCode = '';
  double? _siteLat;
  double? _siteLng;
  int _geofenceRadius = 100;

  // Shift context
  String _shiftName = '';
  String _shiftTiming = '';
  bool _isOvernight = false;

  // GPS & Geofence latch
  GpsLocation? _currentLocation;
  GeofenceResult? _geofenceResult;

  // Attendance state
  bool _isPunchedIn = false;
  String? _firstInTime;
  String? _lastOutTime;
  String _todayStatus = 'NOT_PUNCHED';
  int _totalWorkMinutes = 0;
  int _pendingOfflinePunches = 0;
  int _currentTab = 0; // 0 = Live Punch, 1 = Calendar & History

  String? _errorMessage;
  String? _successMessage;

  PunchMode _selectedMode = PunchMode.gps;

  @override
  void initState() {
    super.initState();
    _apiClient = widget.apiClient ??
        widget.authController?.apiClient ??
        ApiClient(
          config: AppConfig.fromEnvironment(),
          tokenStorage: PlatformSecureTokenStorage(),
        );
    _gpsService = widget.gpsService ?? DefaultGpsLocationService();
    _punchStorage = widget.punchStorage ?? SecureOfflinePunchStorage();
    _syncService = widget.syncService ??
        OfflinePunchSyncService(
          apiClient: _apiClient,
          storage: _punchStorage,
          networkState: widget.networkState,
        );

    _syncService.pendingCountNotifier.addListener(_onPendingCountChanged);
    _refreshPendingCount();
    _loadAttendanceAndGps();
  }

  @override
  void dispose() {
    _syncService.pendingCountNotifier.removeListener(_onPendingCountChanged);
    super.dispose();
  }

  void _onPendingCountChanged() {
    if (mounted) {
      setState(() {
        _pendingOfflinePunches = _syncService.pendingCountNotifier.value;
      });
    }
  }

  Future<void> _refreshPendingCount() async {
    final count = await _punchStorage.getPendingCount();
    if (mounted) {
      setState(() {
        _pendingOfflinePunches = count;
      });
    }
  }

  Future<void> _loadAttendanceAndGps() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final res = await _apiClient.get<Map<String, dynamic>>(
        '/api/v1/employee/attendance/today',
        fromJson: (json) => json as Map<String, dynamic>,
      );

      final hasActiveDeployment = res['hasActiveDeployment'] as bool? ?? false;
      if (!hasActiveDeployment || res['deployment'] == null) {
        if (mounted) {
          setState(() {
            _hasActiveDeployment = false;
            _isLoading = false;
          });
        }
        return;
      }

      final dep = res['deployment'] as Map<String, dynamic>;
      final siteId = dep['siteId'] as String?;
      final siteName = dep['siteName'] as String? ?? 'Assigned Worksite';
      final siteCode = dep['siteCode'] as String? ?? '';
      final siteLat = (dep['latitude'] as num?)?.toDouble();
      final siteLng = (dep['longitude'] as num?)?.toDouble();
      final radius = (dep['geofenceRadiusMeters'] as num?)?.toInt() ?? 100;

      final shift = dep['shift'] as Map<String, dynamic>?;
      final shiftName = shift?['name'] as String? ?? 'General Shift';
      final startTime = shift?['startTime'] as String? ?? '08:00';
      final endTime = shift?['endTime'] as String? ?? '17:00';
      final isOvernight = shift?['isOvernight'] as bool? ?? false;

      final isPunchedIn = res['isPunchedIn'] as bool? ?? false;
      final attRecord = res['attendanceRecord'] as Map<String, dynamic>?;
      final todayStatus = attRecord?['status'] as String? ?? (isPunchedIn ? 'PRESENT' : 'NOT_PUNCHED');
      final firstIn = attRecord?['firstInTime'] as String?;
      final lastOut = attRecord?['lastOutTime'] as String?;
      final workMinutes = (attRecord?['totalWorkMinutes'] as num?)?.toInt() ?? 0;

      // Latch GPS location
      final location = await _gpsService.getCurrentLocation();
      GeofenceResult? geofence;
      if (siteLat != null && siteLng != null) {
        geofence = GeofenceCalculator.isWithinGeofence(
          workerLat: location.latitude,
          workerLon: location.longitude,
          siteLat: siteLat,
          siteLon: siteLng,
          radiusMeters: radius,
        );
      }

      if (mounted) {
        setState(() {
          _hasActiveDeployment = true;
          _siteId = siteId;
          _siteName = siteName;
          _siteCode = siteCode;
          _siteLat = siteLat;
          _siteLng = siteLng;
          _geofenceRadius = radius;
          _shiftName = shiftName;
          _shiftTiming = '$startTime - $endTime';
          _isOvernight = isOvernight;
          _isPunchedIn = isPunchedIn;
          _todayStatus = todayStatus;
          _firstInTime = firstIn != null ? _formatTime(firstIn) : null;
          _lastOutTime = lastOut != null ? _formatTime(lastOut) : null;
          _totalWorkMinutes = workMinutes;
          _currentLocation = location;
          _geofenceResult = geofence;
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _errorMessage = 'Failed to load attendance: $e';
          _isLoading = false;
        });
      }
    }
  }

  String _formatTime(String isoOrTime) {
    if (isoOrTime.contains('T')) {
      try {
        final dt = DateTime.parse(isoOrTime).toLocal();
        return '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
      } catch (_) {
        return isoOrTime;
      }
    }
    return isoOrTime;
  }

  Future<void> _latchGps() async {
    setState(() {
      _errorMessage = null;
      _successMessage = null;
    });

    final location = await _gpsService.getCurrentLocation();
    GeofenceResult? geofence;
    if (_siteLat != null && _siteLng != null) {
      geofence = GeofenceCalculator.isWithinGeofence(
        workerLat: location.latitude,
        workerLon: location.longitude,
        siteLat: _siteLat!,
        siteLon: _siteLng!,
        radiusMeters: _geofenceRadius,
      );
    }

    if (mounted) {
      setState(() {
        _currentLocation = location;
        _geofenceResult = geofence;
        _successMessage = 'GPS position latched (±${location.accuracyMeters.toStringAsFixed(1)}m precision)';
      });
    }
  }

  Future<void> _syncOfflinePunches() async {
    setState(() {
      _isLoading = true;
    });
    final synced = await _syncService.syncPendingPunches();
    await _refreshPendingCount();
    await _loadAttendanceAndGps();
    if (mounted) {
      setState(() {
        _isLoading = false;
        if (synced > 0) {
          _successMessage = 'Successfully synced $synced offline punch${synced > 1 ? 'es' : ''} to central server.';
        }
      });
    }
  }

  Future<void> _handlePunch() async {
    if (_siteId == null || _currentLocation == null) {
      setState(() {
        _errorMessage = 'Worksite or GPS location is missing. Please refresh.';
      });
      return;
    }

    // Client-side geofence gate check
    if (_geofenceResult != null && !_geofenceResult!.isWithin && _selectedMode == PunchMode.gps) {
      setState(() {
        _errorMessage =
            'Location outside worksite boundary (${_geofenceResult!.distanceMeters}m > ${_geofenceRadius}m radius). Move closer to site.';
      });
      return;
    }

    setState(() {
      _isPunching = true;
      _errorMessage = null;
      _successMessage = null;
    });

    final targetPunchType = _isPunchedIn ? 'OUT' : 'IN';
    final now = DateTime.now();
    final timeStr = '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}';
    final clientTimestamp = now.toIso8601String();
    final idempotencyKey = 'offline_${now.millisecondsSinceEpoch}_${targetPunchType}_$_siteId';

    // Offline check: Save directly to queue if device is offline
    if (widget.networkState?.isOffline == true) {
      final offlinePunch = OfflinePunch(
        id: idempotencyKey,
        siteId: _siteId!,
        punchType: targetPunchType,
        punchMethod: _selectedMode.name.toUpperCase(),
        latitude: _currentLocation!.latitude,
        longitude: _currentLocation!.longitude,
        deviceInfo: 'VD-Mobile-Flutter-Offline',
        clientTimestamp: clientTimestamp,
        idempotencyKey: idempotencyKey,
        createdAt: now,
      );

      await _punchStorage.savePunch(offlinePunch);
      final count = await _punchStorage.getPendingCount();

      if (mounted) {
        setState(() {
          _isPunching = false;
          _pendingOfflinePunches = count;
          if (targetPunchType == 'IN') {
            _isPunchedIn = true;
            _firstInTime = timeStr;
            _todayStatus = 'PRESENT';
          } else {
            _isPunchedIn = false;
            _lastOutTime = timeStr;
          }
          _successMessage = 'Punch $targetPunchType saved locally (OFFLINE). Will sync automatically when network returns.';
        });
      }
      widget.onPunchCompleted?.call();
      return;
    }

    try {
      final punchPayload = {
        'siteId': _siteId,
        'punchType': targetPunchType,
        'punchMethod': _selectedMode.name.toUpperCase(),
        'latitude': _currentLocation!.latitude,
        'longitude': _currentLocation!.longitude,
        'deviceInfo': 'VD-Mobile-Flutter-Day44',
        'idempotencyKey': idempotencyKey,
        'clientTimestamp': clientTimestamp,
      };

      await _apiClient.post<Map<String, dynamic>>(
        '/api/v1/attendance/punch',
        body: punchPayload,
        fromJson: (json) => json as Map<String, dynamic>,
      );

      if (mounted) {
        setState(() {
          _isPunching = false;
          if (targetPunchType == 'IN') {
            _isPunchedIn = true;
            _firstInTime = timeStr;
            _todayStatus = 'PRESENT';
            _successMessage = 'Punch IN recorded successfully at $timeStr (GPS Latched)';
          } else {
            _isPunchedIn = false;
            _lastOutTime = timeStr;
            _successMessage = 'Punch OUT recorded successfully at $timeStr. Shift logged.';
          }
        });
      }

      widget.onPunchCompleted?.call();
      _loadAttendanceAndGps();
    } catch (e) {
      final errStr = e.toString().toLowerCase();
      final isNetworkErr = errStr.contains('host') ||
          errStr.contains('socket') ||
          errStr.contains('network') ||
          errStr.contains('timeout');

      if (isNetworkErr) {
        final offlinePunch = OfflinePunch(
          id: idempotencyKey,
          siteId: _siteId!,
          punchType: targetPunchType,
          punchMethod: _selectedMode.name.toUpperCase(),
          latitude: _currentLocation!.latitude,
          longitude: _currentLocation!.longitude,
          deviceInfo: 'VD-Mobile-Flutter-Offline-Fallback',
          clientTimestamp: clientTimestamp,
          idempotencyKey: idempotencyKey,
          createdAt: now,
        );

        await _punchStorage.savePunch(offlinePunch);
        final count = await _punchStorage.getPendingCount();

        if (mounted) {
          setState(() {
            _isPunching = false;
            _pendingOfflinePunches = count;
            if (targetPunchType == 'IN') {
              _isPunchedIn = true;
              _firstInTime = timeStr;
              _todayStatus = 'PRESENT';
            } else {
              _isPunchedIn = false;
              _lastOutTime = timeStr;
            }
            _successMessage = 'Connection lost. Punch saved offline and will sync automatically.';
          });
        }
        widget.onPunchCompleted?.call();
        return;
      }

      if (mounted) {
        setState(() {
          _isPunching = false;
          _errorMessage = e.toString().replaceAll('Exception: ', '');
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Attendance & Geofencing'),
        elevation: 0,
        backgroundColor: AppColors.surface,
        foregroundColor: AppColors.textPrimary,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh Status',
            onPressed: _isLoading || _isPunching ? null : _loadAttendanceAndGps,
          ),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(48),
          child: Container(
            margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              color: AppColors.surfaceMuted,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Row(
              children: [
                Expanded(
                  child: InkWell(
                    onTap: () => setState(() => _currentTab = 0),
                    borderRadius: BorderRadius.circular(6),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      decoration: BoxDecoration(
                        color: _currentTab == 0 ? AppColors.surface : Colors.transparent,
                        borderRadius: BorderRadius.circular(6),
                        boxShadow: _currentTab == 0
                            ? [
                                BoxShadow(
                                  color: Colors.black.withValues(alpha: 0.05),
                                  blurRadius: 4,
                                  offset: const Offset(0, 1),
                                ),
                              ]
                            : null,
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        'Live Punch',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: _currentTab == 0 ? FontWeight.bold : FontWeight.w500,
                          color: _currentTab == 0 ? AppColors.primaryNavy : AppColors.textSecondary,
                        ),
                      ),
                    ),
                  ),
                ),
                Expanded(
                  child: InkWell(
                    onTap: () => setState(() => _currentTab = 1),
                    borderRadius: BorderRadius.circular(6),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      decoration: BoxDecoration(
                        color: _currentTab == 1 ? AppColors.surface : Colors.transparent,
                        borderRadius: BorderRadius.circular(6),
                        boxShadow: _currentTab == 1
                            ? [
                                BoxShadow(
                                  color: Colors.black.withValues(alpha: 0.05),
                                  blurRadius: 4,
                                  offset: const Offset(0, 1),
                                ),
                              ]
                            : null,
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        'Calendar & History',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: _currentTab == 1 ? FontWeight.bold : FontWeight.w500,
                          color: _currentTab == 1 ? AppColors.primaryNavy : AppColors.textSecondary,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      body: _currentTab == 1
          ? SingleChildScrollView(
              padding: const EdgeInsets.all(16.0),
              child: AttendanceCalendarView(apiClient: _apiClient),
            )
          : _isLoading
              ? const Center(child: CircularProgressIndicator())
              : !_hasActiveDeployment
                  ? _buildUnassignedView()
                  : _buildAttendanceView(),
    );
  }

  Widget _buildUnassignedView() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: const BoxDecoration(
                color: AppColors.surfaceMuted,
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.location_off_rounded,
                size: 56,
                color: AppColors.textSecondary,
              ),
            ),
            const SizedBox(height: 20),
            const Text(
              'No Active Workforce Deployment',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: AppColors.textPrimary,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 10),
            const Text(
              'You must be actively deployed to a client worksite to record attendance. Please contact your Operations Supervisor or project manager.',
              style: TextStyle(
                fontSize: 14,
                color: AppColors.textSecondary,
                height: 1.4,
              ),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 24),
            AppButton(
              label: 'Refresh Status',
              icon: Icons.refresh_rounded,
              onPressed: _loadAttendanceAndGps,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildAttendanceView() {
    final isWithin = _geofenceResult?.isWithin ?? false;
    final distance = _geofenceResult?.distanceMeters;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // 0. Offline Pending Punches Warning Banner
          if (_pendingOfflinePunches > 0)
            Container(
              margin: const EdgeInsets.only(bottom: 16),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.warningBg,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: AppColors.warning.withValues(alpha: 0.4)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.cloud_off_rounded, color: AppColors.warning, size: 20),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      '$_pendingOfflinePunches Offline Punch${_pendingOfflinePunches > 1 ? 'es' : ''} Queued',
                      style: const TextStyle(
                        color: AppColors.warning,
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                      ),
                    ),
                  ),
                  if (widget.networkState?.isOffline != true)
                    TextButton(
                      onPressed: _syncOfflinePunches,
                      style: TextButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        minimumSize: Size.zero,
                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                      ),
                      child: const Text('Sync Now', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                    ),
                ],
              ),
            ),

          // 1. Worksite & Shift Summary Card
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _siteName,
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                              color: AppColors.textPrimary,
                            ),
                          ),
                          if (_siteCode.isNotEmpty) ...[
                            const SizedBox(height: 2),
                            Text(
                              _siteCode,
                              style: const TextStyle(
                                fontSize: 13,
                                color: AppColors.textSecondary,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    StatusBadge(
                      label: isWithin
                          ? 'IN GEOFENCE ($distance m)'
                          : 'OUTSIDE GEOFENCE${distance != null ? ' ($distance m)' : ''}',
                      variant: isWithin ? BadgeVariant.success : BadgeVariant.danger,
                    ),
                  ],
                ),
                const Divider(height: 24),
                Row(
                  children: [
                    const Icon(Icons.access_time_rounded, size: 16, color: AppColors.accentBlue),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '$_shiftName ($_shiftTiming)',
                        style: const TextStyle(fontSize: 13, color: AppColors.textPrimary),
                      ),
                    ),
                    if (_isOvernight)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: AppColors.primaryNavy.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(4),
                        ),
                        child: const Text(
                          'OVERNIGHT',
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.bold,
                            color: AppColors.primaryNavy,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    const Icon(Icons.radar_rounded, size: 16, color: AppColors.primaryNavy),
                    const SizedBox(width: 8),
                    Text(
                      'Geofence Radius: ${_geofenceRadius}m (Server Authoritative)',
                      style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                // GPS Coordinates & Latch bar
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppColors.surfaceMuted,
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: AppColors.border),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.gps_fixed_rounded, size: 16, color: AppColors.textSecondary),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _currentLocation != null
                              ? 'GPS: ${_currentLocation!.latitude.toStringAsFixed(4)}, ${_currentLocation!.longitude.toStringAsFixed(4)} (±${_currentLocation!.accuracyMeters.toStringAsFixed(1)}m)'
                              : 'Acquiring GPS fix...',
                          style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                        ),
                      ),
                      InkWell(
                        onTap: _latchGps,
                        child: const Padding(
                          padding: EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                          child: Text(
                            'Latch GPS',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                              color: AppColors.accentBlue,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),

          // 2. Punch Verification Mode Tabs
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Verification Method',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.textPrimary,
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    _buildModeChip('GPS', Icons.location_on_rounded, PunchMode.gps),
                    const SizedBox(width: 8),
                    _buildModeChip('QR', Icons.qr_code_scanner_rounded, PunchMode.qr),
                    const SizedBox(width: 8),
                    _buildModeChip('Face', Icons.face_rounded, PunchMode.face),
                    const SizedBox(width: 8),
                    _buildModeChip('Bio', Icons.fingerprint_rounded, PunchMode.biometric),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // 3. Central One-Tap Action Button
          Center(
            child: Column(
              children: [
                GestureDetector(
                  onTap: _isPunching || (!isWithin && _selectedMode == PunchMode.gps) ? null : _handlePunch,
                  child: Container(
                    width: 170,
                    height: 170,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: !isWithin && _selectedMode == PunchMode.gps
                          ? AppColors.textSecondary.withValues(alpha: 0.5)
                          : (_isPunchedIn ? AppColors.warning : AppColors.success),
                      boxShadow: [
                        BoxShadow(
                          color: (!isWithin && _selectedMode == PunchMode.gps
                                  ? AppColors.textSecondary
                                  : (_isPunchedIn ? AppColors.warning : AppColors.success))
                              .withValues(alpha: 0.35),
                          blurRadius: 24,
                          spreadRadius: 4,
                          offset: const Offset(0, 8),
                        ),
                      ],
                    ),
                    child: Center(
                      child: _isPunching
                          ? const CircularProgressIndicator(color: Colors.white, strokeWidth: 3)
                          : Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(
                                  !isWithin && _selectedMode == PunchMode.gps
                                      ? Icons.location_off_rounded
                                      : (_isPunchedIn ? Icons.logout_rounded : Icons.login_rounded),
                                  size: 48,
                                  color: Colors.white,
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  !isWithin && _selectedMode == PunchMode.gps
                                      ? 'OFF-SITE'
                                      : (_isPunchedIn ? 'PUNCH OUT' : 'PUNCH IN'),
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 16,
                                    fontWeight: FontWeight.bold,
                                    letterSpacing: 1.1,
                                  ),
                                ),
                              ],
                            ),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  !isWithin && _selectedMode == PunchMode.gps
                      ? 'Move within ${_geofenceRadius}m of worksite to enable punch'
                      : (_isPunchedIn ? 'Tap to record Shift Finish' : 'Tap to record Shift Start'),
                  style: TextStyle(
                    fontSize: 13,
                    color: !isWithin && _selectedMode == PunchMode.gps ? AppColors.danger : AppColors.textSecondary,
                  ),
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),

          // 4. Feedback Messages
          if (_errorMessage != null)
            Container(
              margin: const EdgeInsets.only(bottom: 16),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.dangerBg,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: AppColors.danger.withValues(alpha: 0.3)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.error_outline_rounded, color: AppColors.danger, size: 20),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      _errorMessage!,
                      style: const TextStyle(color: AppColors.danger, fontSize: 13),
                    ),
                  ),
                ],
              ),
            ),

          if (_successMessage != null)
            Container(
              margin: const EdgeInsets.only(bottom: 16),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.successBg,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: AppColors.success.withValues(alpha: 0.3)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.check_circle_outline_rounded, color: AppColors.success, size: 20),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      _successMessage!,
                      style: const TextStyle(color: AppColors.success, fontSize: 13),
                    ),
                  ),
                ],
              ),
            ),

          // 5. Today's Attendance Metrics Card
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      "Today's Shift Activity",
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                        color: AppColors.textPrimary,
                      ),
                    ),
                    StatusBadge.fromStatus(_todayStatus),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: _buildMetricItem(
                        'First IN',
                        _firstInTime ?? '--:--',
                        Icons.arrow_downward_rounded,
                        AppColors.success,
                      ),
                    ),
                    Container(width: 1, height: 40, color: AppColors.border),
                    Expanded(
                      child: _buildMetricItem(
                        'Last OUT',
                        _lastOutTime ?? '--:--',
                        Icons.arrow_upward_rounded,
                        AppColors.warning,
                      ),
                    ),
                    Container(width: 1, height: 40, color: AppColors.border),
                    Expanded(
                      child: _buildMetricItem(
                        'Work Duration',
                        _totalWorkMinutes > 0 ? '${_totalWorkMinutes ~/ 60}h ${_totalWorkMinutes % 60}m' : '--',
                        Icons.timer_rounded,
                        AppColors.accentBlue,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildModeChip(String label, IconData icon, PunchMode mode) {
    final isSelected = _selectedMode == mode;
    return Expanded(
      child: InkWell(
        onTap: () {
          setState(() {
            _selectedMode = mode;
          });
        },
        borderRadius: BorderRadius.circular(8),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 8),
          decoration: BoxDecoration(
            color: isSelected ? AppColors.accentBlue : AppColors.surfaceMuted,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(
              color: isSelected ? AppColors.accentBlue : AppColors.border,
            ),
          ),
          child: Column(
            children: [
              Icon(
                icon,
                size: 20,
                color: isSelected ? Colors.white : AppColors.textSecondary,
              ),
              const SizedBox(height: 4),
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: isSelected ? Colors.white : AppColors.textSecondary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildMetricItem(String label, String value, IconData icon, Color iconColor) {
    return Column(
      children: [
        Icon(icon, size: 18, color: iconColor),
        const SizedBox(height: 4),
        Text(
          value,
          style: const TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.bold,
            color: AppColors.textPrimary,
          ),
        ),
        const SizedBox(height: 2),
        Text(
          label,
          style: const TextStyle(
            fontSize: 11,
            color: AppColors.textSecondary,
          ),
        ),
      ],
    );
  }
}
