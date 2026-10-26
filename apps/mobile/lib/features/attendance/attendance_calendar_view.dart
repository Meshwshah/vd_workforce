import 'package:flutter/material.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_colors.dart';
import '../../shared/widgets/app_card.dart';
import '../../shared/widgets/status_badge.dart';

class AttendanceCalendarView extends StatefulWidget {
  final ApiClient apiClient;

  const AttendanceCalendarView({
    super.key,
    required this.apiClient,
  });

  @override
  State<AttendanceCalendarView> createState() => _AttendanceCalendarViewState();
}

class _AttendanceCalendarViewState extends State<AttendanceCalendarView> {
  bool _isLoading = true;
  String? _errorMessage;

  DateTime _selectedMonth = DateTime(DateTime.now().year, DateTime.now().month);
  String? _selectedDateStr;

  Map<String, dynamic> _summary = {
    'presentDays': 0,
    'absentDays': 0,
    'halfDays': 0,
    'leaveDays': 0,
    'totalWorkMinutes': 0,
    'totalOvertimeMinutes': 0,
    'lateArrivals': 0,
  };

  List<Map<String, dynamic>> _records = [];

  @override
  void initState() {
    super.initState();
    _fetchCalendarData();
  }

  String get _monthParam {
    final y = _selectedMonth.year.toString();
    final m = _selectedMonth.month.toString().padLeft(2, '0');
    return '$y-$m';
  }

  String get _monthLabel {
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    return '${months[_selectedMonth.month - 1]} ${_selectedMonth.year}';
  }

  Future<void> _fetchCalendarData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final res = await widget.apiClient.get<Map<String, dynamic>>(
        '/api/v1/employee/attendance/calendar?month=$_monthParam',
        fromJson: (json) => json as Map<String, dynamic>,
      );

      final summary = (res['summary'] as Map<String, dynamic>?) ?? {};
      final rawRecords = (res['records'] as List<dynamic>?) ?? [];
      final records = rawRecords.cast<Map<String, dynamic>>();

      if (mounted) {
        setState(() {
          _summary = summary;
          _records = records;
          // Default selection to today or first record
          if (_records.isNotEmpty) {
            _selectedDateStr = _records.first['attendanceDate'] as String?;
          } else {
            _selectedDateStr = null;
          }
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _errorMessage = 'Failed to load calendar: $e';
          _isLoading = false;
        });
      }
    }
  }

  void _previousMonth() {
    setState(() {
      _selectedMonth = DateTime(_selectedMonth.year, _selectedMonth.month - 1);
    });
    _fetchCalendarData();
  }

  void _nextMonth() {
    setState(() {
      _selectedMonth = DateTime(_selectedMonth.year, _selectedMonth.month + 1);
    });
    _fetchCalendarData();
  }

  Map<String, dynamic>? get _selectedRecord {
    if (_selectedDateStr == null) return null;
    try {
      return _records.firstWhere((r) => r['attendanceDate'] == _selectedDateStr);
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(32.0),
          child: CircularProgressIndicator(),
        ),
      );
    }

    if (_errorMessage != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.error_outline_rounded, color: AppColors.danger, size: 40),
              const SizedBox(height: 12),
              Text(_errorMessage!, style: const TextStyle(color: AppColors.danger), textAlign: TextAlign.center),
              const SizedBox(height: 16),
              ElevatedButton.icon(
                onPressed: _fetchCalendarData,
                icon: const Icon(Icons.refresh_rounded),
                label: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 1. Month Navigation Header
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          decoration: BoxDecoration(
            color: AppColors.surface,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: AppColors.border),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              IconButton(
                icon: const Icon(Icons.chevron_left_rounded),
                tooltip: 'Previous Month',
                onPressed: _previousMonth,
              ),
              Text(
                _monthLabel,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.bold,
                  color: AppColors.textPrimary,
                ),
              ),
              IconButton(
                icon: const Icon(Icons.chevron_right_rounded),
                tooltip: 'Next Month',
                onPressed: _nextMonth,
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // 2. Monthly Summary Metrics Strip
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Monthly Overview',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.bold,
                  color: AppColors.textPrimary,
                ),
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: [
                  _buildSummaryBadge('Present', '${_summary['presentDays'] ?? 0}d', AppColors.success),
                  _buildSummaryBadge('Half Day', '${_summary['halfDays'] ?? 0}d', AppColors.warning),
                  _buildSummaryBadge('Leave', '${_summary['leaveDays'] ?? 0}d', AppColors.accentBlue),
                  _buildSummaryBadge('Absent', '${_summary['absentDays'] ?? 0}d', AppColors.danger),
                  _buildSummaryBadge(
                    'Work Hours',
                    '${((_summary['totalWorkMinutes'] as num? ?? 0) / 60).toStringAsFixed(1)}h',
                    AppColors.primaryNavy,
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),

        // 3. Attendance Days List / Calendar Breakdown
        if (_records.isEmpty)
          AppCard(
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 24.0),
              child: Column(
                children: [
                  const Icon(Icons.calendar_today_rounded, size: 40, color: AppColors.textSecondary),
                  const SizedBox(height: 12),
                  Text(
                    'No attendance records found for $_monthLabel',
                    style: const TextStyle(fontSize: 14, color: AppColors.textSecondary),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          )
        else ...[
          // Day selector chips
          SizedBox(
            height: 72,
            child: ListView.builder(
              scrollDirection: Axis.horizontal,
              itemCount: _records.length,
              itemBuilder: (context, index) {
                final rec = _records[index];
                final dateStr = rec['attendanceDate'] as String;
                final isSelected = dateStr == _selectedDateStr;
                final status = rec['status'] as String? ?? 'PRESENT';

                final dayNum = dateStr.split('-').last;

                return GestureDetector(
                  onTap: () {
                    setState(() {
                      _selectedDateStr = dateStr;
                    });
                  },
                  child: Container(
                    width: 58,
                    margin: const EdgeInsets.only(right: 8),
                    decoration: BoxDecoration(
                      color: isSelected ? AppColors.accentBlue : AppColors.surface,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: isSelected ? AppColors.accentBlue : AppColors.border,
                        width: isSelected ? 2 : 1,
                      ),
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          'Day',
                          style: TextStyle(
                            fontSize: 10,
                            color: isSelected ? Colors.white70 : AppColors.textSecondary,
                          ),
                        ),
                        Text(
                          dayNum,
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                            color: isSelected ? Colors.white : AppColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Container(
                          width: 8,
                          height: 8,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: _getStatusDotColor(status, isSelected),
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
          const SizedBox(height: 16),

          // 4. Selected Day Detail & Punch Timeline Card
          if (_selectedRecord != null) _buildDayDetailCard(_selectedRecord!),
        ],
      ],
    );
  }

  Widget _buildSummaryBadge(String label, String value, Color color) {
    return Column(
      children: [
        Text(
          value,
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.bold,
            color: color,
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

  Color _getStatusDotColor(String status, bool isSelected) {
    if (isSelected) return Colors.white;
    switch (status.toUpperCase()) {
      case 'PRESENT':
        return AppColors.success;
      case 'HALF_DAY':
        return AppColors.warning;
      case 'ON_LEAVE':
        return AppColors.accentBlue;
      case 'ABSENT':
        return AppColors.danger;
      default:
        return AppColors.textSecondary;
    }
  }

  Widget _buildDayDetailCard(Map<String, dynamic> record) {
    final date = record['attendanceDate'] as String;
    final status = record['status'] as String? ?? 'PRESENT';
    final siteName = record['siteName'] as String? ?? 'Assigned Worksite';
    final shiftName = record['shiftName'] as String? ?? 'General Shift';
    final workMinutes = (record['totalWorkMinutes'] as num?)?.toInt() ?? 0;
    final overtimeMinutes = (record['overtimeMinutes'] as num?)?.toInt() ?? 0;
    final firstIn = record['firstInTime'] as String?;
    final lastOut = record['lastOutTime'] as String?;
    final isLate = record['isLate'] as bool? ?? false;
    final punches = (record['punches'] as List<dynamic>?) ?? [];

    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    date,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.bold,
                      color: AppColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '$siteName - $shiftName',
                    style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                  ),
                ],
              ),
              StatusBadge.fromStatus(status),
            ],
          ),
          const Divider(height: 24),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceAround,
            children: [
              _buildTimelineMetric('First IN', _formatTime(firstIn) ?? '--:--', Icons.arrow_downward_rounded, AppColors.success),
              _buildTimelineMetric('Last OUT', _formatTime(lastOut) ?? '--:--', Icons.arrow_upward_rounded, AppColors.warning),
              _buildTimelineMetric('Duration', workMinutes > 0 ? '${workMinutes ~/ 60}h ${workMinutes % 60}m' : '--', Icons.timer_rounded, AppColors.accentBlue),
              if (overtimeMinutes > 0)
                _buildTimelineMetric('Overtime', '${overtimeMinutes ~/ 60}h ${overtimeMinutes % 60}m', Icons.more_time_rounded, AppColors.success),
            ],
          ),
          if (isLate) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: AppColors.warningBg,
                borderRadius: BorderRadius.circular(4),
              ),
              child: const Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.warning_amber_rounded, size: 14, color: AppColors.warning),
                  SizedBox(width: 4),
                  Text('Shift Late Arrival', style: TextStyle(fontSize: 11, color: AppColors.warning, fontWeight: FontWeight.bold)),
                ],
              ),
            ),
          ],
          const SizedBox(height: 16),
          const Text(
            'Punch Timeline',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.bold,
              color: AppColors.textPrimary,
            ),
          ),
          const SizedBox(height: 10),
          if (punches.isEmpty)
            const Text(
              'No individual punch records logged for this date.',
              style: TextStyle(fontSize: 12, color: AppColors.textSecondary, fontStyle: FontStyle.italic),
            )
          else
            Column(
              children: punches.map((p) {
                final pMap = p as Map<String, dynamic>;
                final type = pMap['punchType'] as String;
                final method = pMap['punchMethod'] as String? ?? 'GPS';
                final time = _formatTime(pMap['punchTime'] as String?) ?? '--:--';

                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4.0),
                  child: Row(
                    children: [
                      Icon(
                        type == 'IN' ? Icons.login_rounded : Icons.logout_rounded,
                        size: 16,
                        color: type == 'IN' ? AppColors.success : AppColors.warning,
                      ),
                      const SizedBox(width: 8),
                      Text(
                        'PUNCH $type',
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.textPrimary),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(
                          color: AppColors.surfaceMuted,
                          borderRadius: BorderRadius.circular(4),
                        ),
                        child: Text(
                          method,
                          style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: AppColors.textSecondary),
                        ),
                      ),
                      const Spacer(),
                      Text(
                        time,
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: AppColors.textPrimary),
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),
        ],
      ),
    );
  }

  Widget _buildTimelineMetric(String label, String value, IconData icon, Color color) {
    return Column(
      children: [
        Icon(icon, size: 16, color: color),
        const SizedBox(height: 4),
        Text(value, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: AppColors.textPrimary)),
        const SizedBox(height: 2),
        Text(label, style: const TextStyle(fontSize: 10, color: AppColors.textSecondary)),
      ],
    );
  }

  String? _formatTime(String? iso) {
    if (iso == null || iso.isEmpty) return null;
    if (iso.contains('T')) {
      try {
        final dt = DateTime.parse(iso).toLocal();
        return '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
      } catch (_) {
        return iso;
      }
    }
    return iso;
  }
}
