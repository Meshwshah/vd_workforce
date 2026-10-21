import 'package:flutter/material.dart';
import '../../core/theme/app_colors.dart';
import '../../shared/widgets/app_card.dart';
import '../../shared/widgets/status_badge.dart';

enum PunchMode { gps, qr, face, biometric }

class AttendanceScreen extends StatefulWidget {
  final VoidCallback? onPunchCompleted;

  const AttendanceScreen({
    super.key,
    this.onPunchCompleted,
  });

  @override
  State<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends State<AttendanceScreen> {
  bool _isLoading = false;
  bool _isPunchedIn = false;
  String? _firstInTime;
  String? _lastOutTime;
  String _todayStatus = 'PENDING';
  int _totalWorkMinutes = 0;
  String? _errorMessage;
  String? _successMessage;

  PunchMode _selectedMode = PunchMode.gps;

  // Active worksite context
  final String _siteName = 'Metro Line 3 - Pier 42';
  final String _siteCode = 'SITE-ML3-42';
  final String _shiftName = 'General Morning Shift (08:00 - 17:00)';
  final int _geofenceRadius = 150;
  final bool _isWithinGeofence = true;

  @override
  void initState() {
    super.initState();
    _loadTodayAttendance();
  }

  void _loadTodayAttendance() {
    // Initial state: not punched in yet today
    setState(() {
      _isPunchedIn = false;
      _todayStatus = 'NOT_PUNCHED';
    });
  }

  Future<void> _handlePunch() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
      _successMessage = null;
    });

    // Simulate network roundtrip and sensor verification
    await Future.delayed(const Duration(milliseconds: 600));

    if (!_isWithinGeofence && _selectedMode == PunchMode.gps) {
      setState(() {
        _isLoading = false;
        _errorMessage = 'Location outside worksite boundary ($_geofenceRadius m radius). Move closer to site.';
      });
      return;
    }

    final now = DateTime.now();
    final timeStr = '${now.hour.toString().padLeft(2, '0')}:${now.minute.toString().padLeft(2, '0')}';

    setState(() {
      _isLoading = false;
      if (!_isPunchedIn) {
        _isPunchedIn = true;
        _firstInTime = timeStr;
        _todayStatus = 'PRESENT';
        _successMessage = 'Punch IN successful at $timeStr via ${_selectedMode.name.toUpperCase()}';
      } else {
        _isPunchedIn = false;
        _lastOutTime = timeStr;
        _totalWorkMinutes = 540;
        _successMessage = 'Punch OUT successful at $timeStr. Shift logged.';
      }
    });

    widget.onPunchCompleted?.call();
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
            onPressed: () {
              setState(() {
                _errorMessage = null;
                _successMessage = null;
              });
            },
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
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
                            const SizedBox(height: 2),
                            Text(
                              _siteCode,
                              style: const TextStyle(
                                fontSize: 13,
                                color: AppColors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                      StatusBadge(
                        label: _isWithinGeofence ? 'IN GEOFENCE' : 'OUTSIDE',
                        variant: _isWithinGeofence ? BadgeVariant.success : BadgeVariant.danger,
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
                          _shiftName,
                          style: const TextStyle(fontSize: 13, color: AppColors.textPrimary),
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
                    onTap: _isLoading ? null : _handlePunch,
                    child: Container(
                      width: 170,
                      height: 170,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: _isPunchedIn ? AppColors.warning : AppColors.success,
                        boxShadow: [
                          BoxShadow(
                            color: (_isPunchedIn ? AppColors.warning : AppColors.success).withValues(alpha: 0.35),
                            blurRadius: 24,
                            spreadRadius: 4,
                            offset: const Offset(0, 8),
                          ),
                        ],
                      ),
                      child: Center(
                        child: _isLoading
                            ? const CircularProgressIndicator(color: Colors.white, strokeWidth: 3)
                            : Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(
                                    _isPunchedIn ? Icons.logout_rounded : Icons.login_rounded,
                                    size: 48,
                                    color: Colors.white,
                                  ),
                                  const SizedBox(height: 8),
                                  Text(
                                    _isPunchedIn ? 'PUNCH OUT' : 'PUNCH IN',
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
                    _isPunchedIn ? 'Tap to record Shift Finish' : 'Tap to record Shift Start',
                    style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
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
