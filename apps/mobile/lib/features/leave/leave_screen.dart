import 'package:flutter/material.dart';
import '../../core/network/api_client.dart';
import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../shared/widgets/app_card.dart';
import '../../shared/widgets/app_button.dart';
import '../../shared/widgets/status_badge.dart';

class LeaveBalanceItem {
  final String leaveType;
  final String label;
  final double allocated;
  final double used;
  final double pending;
  final double available;

  const LeaveBalanceItem({
    required this.leaveType,
    required this.label,
    required this.allocated,
    required this.used,
    required this.pending,
    required this.available,
  });
}

class LeaveApplicationItem {
  final String id;
  final String leaveType;
  final String startDate;
  final String endDate;
  final double daysCount;
  final bool isPaid;
  final String reason;
  final String status;
  final String? rejectionReason;
  final String createdAt;

  const LeaveApplicationItem({
    required this.id,
    required this.leaveType,
    required this.startDate,
    required this.endDate,
    required this.daysCount,
    required this.isPaid,
    required this.reason,
    required this.status,
    this.rejectionReason,
    required this.createdAt,
  });

  LeaveApplicationItem copyWith({
    String? status,
    String? rejectionReason,
  }) {
    return LeaveApplicationItem(
      id: id,
      leaveType: leaveType,
      startDate: startDate,
      endDate: endDate,
      daysCount: daysCount,
      isPaid: isPaid,
      reason: reason,
      status: status ?? this.status,
      rejectionReason: rejectionReason ?? this.rejectionReason,
      createdAt: createdAt,
    );
  }
}

class LeaveScreen extends StatefulWidget {
  final ApiClient? apiClient;
  final VoidCallback? onLeaveApplied;

  const LeaveScreen({
    super.key,
    this.apiClient,
    this.onLeaveApplied,
  });

  @override
  State<LeaveScreen> createState() => _LeaveScreenState();
}

class _LeaveScreenState extends State<LeaveScreen> {
  bool _isLoading = false;
  String? _errorMessage;
  String? _successMessage;

  // Initial leave balances (Day 28 Baseline: Casual 12, Sick 12, Earned 15)
  final List<LeaveBalanceItem> _balances = [
    const LeaveBalanceItem(
      leaveType: 'CASUAL',
      label: 'Casual Leave',
      allocated: 12.0,
      used: 2.0,
      pending: 1.0,
      available: 9.0,
    ),
    const LeaveBalanceItem(
      leaveType: 'SICK',
      label: 'Sick Leave',
      allocated: 12.0,
      used: 1.0,
      pending: 0.0,
      available: 11.0,
    ),
    const LeaveBalanceItem(
      leaveType: 'EARNED',
      label: 'Earned Leave',
      allocated: 15.0,
      used: 0.0,
      pending: 0.0,
      available: 15.0,
    ),
    const LeaveBalanceItem(
      leaveType: 'UNPAID',
      label: 'Loss of Pay',
      allocated: 0.0,
      used: 0.0,
      pending: 0.0,
      available: 999.0,
    ),
  ];

  // Initial recent leave requests
  final List<LeaveApplicationItem> _requests = [
    const LeaveApplicationItem(
      id: 'leave-app-001',
      leaveType: 'CASUAL',
      startDate: '2026-10-24',
      endDate: '2026-10-24',
      daysCount: 1.0,
      isPaid: true,
      reason: 'Family function in hometown',
      status: 'PENDING',
      createdAt: '2026-10-21',
    ),
    const LeaveApplicationItem(
      id: 'leave-app-002',
      leaveType: 'SICK',
      startDate: '2026-10-12',
      endDate: '2026-10-12',
      daysCount: 1.0,
      isPaid: true,
      reason: 'Viral fever and doctor consultation',
      status: 'APPROVED',
      createdAt: '2026-10-11',
    ),
  ];

  @override
  void initState() {
    super.initState();
    if (widget.apiClient != null) {
      _fetchLiveLeaveData();
    }
  }

  String _getLeaveTypeLabel(String type) {
    switch (type) {
      case 'CASUAL':
        return 'Casual Leave';
      case 'SICK':
        return 'Sick Leave';
      case 'EARNED':
        return 'Earned Leave';
      case 'UNPAID':
        return 'Loss of Pay';
      default:
        return type;
    }
  }

  Future<void> _fetchLiveLeaveData() async {
    if (widget.apiClient == null) return;
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      // 1. Fetch leave balances
      final balancesData = await widget.apiClient!.get<dynamic>('/api/v1/employee/leave-balances');
      final List<LeaveBalanceItem> parsedBalances = [];
      if (balancesData is List) {
        for (final raw in balancesData) {
          if (raw is Map<String, dynamic>) {
            final type = raw['leaveType']?.toString() ?? 'CASUAL';
            parsedBalances.add(
              LeaveBalanceItem(
                leaveType: type,
                label: _getLeaveTypeLabel(type),
                allocated: (raw['allocatedDays'] as num?)?.toDouble() ?? 0.0,
                used: (raw['usedDays'] as num?)?.toDouble() ?? 0.0,
                pending: (raw['pendingDays'] as num?)?.toDouble() ?? 0.0,
                available: (raw['availableDays'] as num?)?.toDouble() ?? 0.0,
              ),
            );
          }
        }
      }

      // 2. Fetch leave requests
      final leavesData = await widget.apiClient!.get<dynamic>('/api/v1/employee/leaves');
      final List<LeaveApplicationItem> parsedRequests = [];
      if (leavesData is Map<String, dynamic>) {
        final rawList = leavesData['leaveRequests'] ?? leavesData['items'];
        if (rawList is List) {
          for (final raw in rawList) {
            if (raw is Map<String, dynamic>) {
              parsedRequests.add(
                LeaveApplicationItem(
                  id: raw['id']?.toString() ?? '',
                  leaveType: raw['leaveType']?.toString() ?? 'CASUAL',
                  startDate: raw['startDate']?.toString() ?? '',
                  endDate: raw['endDate']?.toString() ?? '',
                  daysCount: (raw['daysCount'] as num?)?.toDouble() ?? 1.0,
                  isPaid: raw['isPaid'] as bool? ?? true,
                  reason: raw['reason']?.toString() ?? '',
                  status: raw['status']?.toString() ?? 'PENDING',
                  rejectionReason: raw['rejectionReason']?.toString(),
                  createdAt: raw['createdAt']?.toString() ?? '',
                ),
              );
            }
          }
        }
      }

      if (mounted) {
        setState(() {
          if (parsedBalances.isNotEmpty) {
            _balances.clear();
            _balances.addAll(parsedBalances);
          }
          _requests.clear();
          _requests.addAll(parsedRequests);
          _isLoading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoading = false;
          _errorMessage = e is ApiException ? e.message : 'Failed to load leave records: $e';
        });
      }
    }
  }

  void _openApplyModal() {
    String selectedType = 'CASUAL';
    DateTime startDate = DateTime.now().add(const Duration(days: 1));
    DateTime endDate = DateTime.now().add(const Duration(days: 1));
    double daysCount = 1.0;
    final reasonController = TextEditingController();
    String? formError;
    bool isSubmitting = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) {
          return Container(
            padding: EdgeInsets.only(
              top: 20,
              left: 20,
              right: 20,
              bottom: MediaQuery.of(context).viewInsets.bottom + 20,
            ),
            decoration: const BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Apply for Leave',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.bold,
                          color: AppColors.textPrimary,
                        ),
                      ),
                      IconButton(
                        icon: const Icon(Icons.close),
                        onPressed: isSubmitting ? null : () => Navigator.pop(context),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  if (formError != null) ...[
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: AppColors.dangerBg,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        formError!,
                        style: const TextStyle(color: AppColors.danger, fontSize: 13),
                      ),
                    ),
                    const SizedBox(height: 12),
                  ],

                  // Leave Type Selection
                  const Text(
                    'Leave Type',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  DropdownButtonFormField<String>(
                    initialValue: selectedType,
                    decoration: InputDecoration(
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    ),
                    items: const [
                      DropdownMenuItem(value: 'CASUAL', child: Text('Casual Leave (Paid)')),
                      DropdownMenuItem(value: 'SICK', child: Text('Sick Leave (Paid)')),
                      DropdownMenuItem(value: 'EARNED', child: Text('Earned / Privilege Leave (Paid)')),
                      DropdownMenuItem(value: 'UNPAID', child: Text('Loss of Pay / Unpaid')),
                    ],
                    onChanged: isSubmitting
                        ? null
                        : (val) {
                            if (val != null) setModalState(() => selectedType = val);
                          },
                  ),
                  const SizedBox(height: 16),

                  // Dates Row
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'Start Date',
                              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                            ),
                            const SizedBox(height: 8),
                            OutlinedButton.icon(
                              icon: const Icon(Icons.calendar_today, size: 16),
                              label: Text(
                                '${startDate.year}-${startDate.month.toString().padLeft(2, '0')}-${startDate.day.toString().padLeft(2, '0')}',
                                style: const TextStyle(fontSize: 12),
                              ),
                              onPressed: isSubmitting
                                  ? null
                                  : () async {
                                      final picked = await showDatePicker(
                                        context: context,
                                        initialDate: startDate,
                                        firstDate: DateTime.now(),
                                        lastDate: DateTime.now().add(const Duration(days: 90)),
                                      );
                                      if (picked != null) {
                                        setModalState(() {
                                          startDate = picked;
                                          if (endDate.isBefore(startDate)) {
                                            endDate = startDate;
                                          }
                                        });
                                      }
                                    },
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'End Date',
                              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                            ),
                            const SizedBox(height: 8),
                            OutlinedButton.icon(
                              icon: const Icon(Icons.calendar_today, size: 16),
                              label: Text(
                                '${endDate.year}-${endDate.month.toString().padLeft(2, '0')}-${endDate.day.toString().padLeft(2, '0')}',
                                style: const TextStyle(fontSize: 12),
                              ),
                              onPressed: isSubmitting
                                  ? null
                                  : () async {
                                      final picked = await showDatePicker(
                                        context: context,
                                        initialDate: endDate,
                                        firstDate: startDate,
                                        lastDate: DateTime.now().add(const Duration(days: 90)),
                                      );
                                      if (picked != null) {
                                        setModalState(() => endDate = picked);
                                      }
                                    },
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  // Days Count
                  const Text(
                    'Days Count',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      ChoiceChip(
                        label: const Text('0.5 Day (Half)'),
                        selected: daysCount == 0.5,
                        onSelected: isSubmitting
                            ? null
                            : (sel) {
                                if (sel) setModalState(() => daysCount = 0.5);
                              },
                      ),
                      const SizedBox(width: 8),
                      ChoiceChip(
                        label: const Text('1.0 Day'),
                        selected: daysCount == 1.0,
                        onSelected: isSubmitting
                            ? null
                            : (sel) {
                                if (sel) setModalState(() => daysCount = 1.0);
                              },
                      ),
                      const SizedBox(width: 8),
                      ChoiceChip(
                        label: const Text('2.0 Days'),
                        selected: daysCount == 2.0,
                        onSelected: isSubmitting
                            ? null
                            : (sel) {
                                if (sel) setModalState(() => daysCount = 2.0);
                              },
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  // Reason field
                  const Text(
                    'Reason for Leave *',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: reasonController,
                    enabled: !isSubmitting,
                    maxLines: 3,
                    decoration: InputDecoration(
                      hintText: 'Provide genuine reason for absence...',
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
                      contentPadding: const EdgeInsets.all(12),
                    ),
                  ),
                  const SizedBox(height: 20),

                  // Submit Button
                  AppButton(
                    label: isSubmitting ? 'Submitting...' : 'Submit Leave Application',
                    icon: isSubmitting ? null : Icons.send_rounded,
                    isLoading: isSubmitting,
                    onPressed: isSubmitting
                        ? null
                        : () async {
                            final reason = reasonController.text.trim();
                            if (reason.length < 3) {
                              setModalState(() {
                                formError = 'Reason must be at least 3 characters long.';
                              });
                              return;
                            }

                            // Check available balance
                            final bal = _balances.firstWhere(
                              (b) => b.leaveType == selectedType,
                              orElse: () => const LeaveBalanceItem(
                                leaveType: 'CASUAL',
                                label: 'Casual Leave',
                                allocated: 0,
                                used: 0,
                                pending: 0,
                                available: 0,
                              ),
                            );
                            if (selectedType != 'UNPAID' && daysCount > bal.available) {
                              setModalState(() {
                                formError = 'Insufficient $selectedType balance (${bal.available} days available).';
                              });
                              return;
                            }

                            final startStr =
                                '${startDate.year}-${startDate.month.toString().padLeft(2, '0')}-${startDate.day.toString().padLeft(2, '0')}';
                            final endStr =
                                '${endDate.year}-${endDate.month.toString().padLeft(2, '0')}-${endDate.day.toString().padLeft(2, '0')}';

                            if (widget.apiClient != null) {
                              setModalState(() {
                                isSubmitting = true;
                                formError = null;
                              });

                              final navigator = Navigator.of(context);
                              try {
                                await widget.apiClient!.post(
                                  '/api/v1/leaves/apply',
                                  body: {
                                    'leaveType': selectedType,
                                    'startDate': startStr,
                                    'endDate': endStr,
                                    'daysCount': daysCount,
                                    'reason': reason,
                                  },
                                );
                                navigator.pop();
                                if (mounted) {
                                  await _fetchLiveLeaveData();
                                  setState(() {
                                    _successMessage =
                                        'Leave application submitted successfully for supervisor approval.';
                                  });
                                  widget.onLeaveApplied?.call();
                                }
                              } catch (e) {
                                setModalState(() {
                                  isSubmitting = false;
                                  formError = e is ApiException ? e.message : 'Submission failed: $e';
                                });
                              }
                            } else {
                              // Local fallback
                              setState(() {
                                _requests.insert(
                                  0,
                                  LeaveApplicationItem(
                                    id: 'leave-app-${DateTime.now().millisecondsSinceEpoch}',
                                    leaveType: selectedType,
                                    startDate: startStr,
                                    endDate: endStr,
                                    daysCount: daysCount,
                                    isPaid: selectedType != 'UNPAID',
                                    reason: reason,
                                    status: 'PENDING',
                                    createdAt: 'Today',
                                  ),
                                );
                                _successMessage =
                                    'Leave application submitted successfully for supervisor approval.';
                              });

                              Navigator.pop(context);
                              widget.onLeaveApplied?.call();
                            }
                          },
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _cancelLeave(String id) async {
    if (widget.apiClient != null) {
      setState(() {
        _isLoading = true;
        _errorMessage = null;
        _successMessage = null;
      });

      try {
        await widget.apiClient!.post(
          '/api/v1/employee/leaves/$id/cancel',
          body: {},
        );
        await _fetchLiveLeaveData();
        if (mounted) {
          setState(() {
            _successMessage = 'Leave request cancelled successfully.';
          });
        }
      } catch (e) {
        if (mounted) {
          setState(() {
            _isLoading = false;
            _errorMessage = e is ApiException ? e.message : 'Cancellation failed: $e';
          });
        }
      }
    } else {
      // Local fallback
      setState(() {
        final index = _requests.indexWhere((r) => r.id == id);
        if (index != -1 && _requests[index].status == 'PENDING') {
          _requests[index] = _requests[index].copyWith(status: 'CANCELLED');
          _successMessage = 'Leave request cancelled successfully.';
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Leave Management'),
        elevation: 0,
        backgroundColor: AppColors.surface,
        foregroundColor: AppColors.textPrimary,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () {
              if (widget.apiClient != null) {
                _fetchLiveLeaveData();
              } else {
                setState(() {
                  _isLoading = true;
                });
                Future.delayed(const Duration(milliseconds: 300), () {
                  if (mounted) {
                    setState(() {
                      _isLoading = false;
                    });
                  }
                });
              }
            },
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: () async {
                if (widget.apiClient != null) {
                  await _fetchLiveLeaveData();
                } else {
                  await Future.delayed(const Duration(milliseconds: 300));
                }
              },
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (_successMessage != null) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppColors.successBg,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: AppColors.success.withValues(alpha: 0.3)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.check_circle_outline, color: AppColors.success, size: 20),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                _successMessage!,
                                style: const TextStyle(color: AppColors.success, fontSize: 13),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 16),
                    ],

                    if (_errorMessage != null) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppColors.dangerBg,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          _errorMessage!,
                          style: const TextStyle(color: AppColors.danger, fontSize: 13),
                        ),
                      ),
                      const SizedBox(height: 16),
                    ],

                    // Header & Apply Button
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Annual Leave Quotas',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.bold,
                                color: AppColors.textPrimary,
                              ),
                            ),
                            SizedBox(height: 2),
                            Text(
                              'Statutory entitlement & balance tracking',
                              style: TextStyle(
                                fontSize: 12,
                                color: AppColors.textSecondary,
                              ),
                            ),
                          ],
                        ),
                        ElevatedButton.icon(
                          onPressed: _openApplyModal,
                          icon: const Icon(Icons.add, size: 16),
                          label: const Text('Apply'),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: AppColors.accentBlue,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),

                    // Leave Balances Grid
                    GridView.builder(
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: 2,
                        crossAxisSpacing: 10,
                        mainAxisSpacing: 10,
                        childAspectRatio: 1.5,
                      ),
                      itemCount: _balances.length,
                      itemBuilder: (context, index) {
                        final b = _balances[index];
                        return AppCard(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    b.label,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                      fontSize: 13,
                                    ),
                                  ),
                                  Text(
                                    b.leaveType == 'UNPAID' ? 'LOP' : '${b.allocated.toInt()}d',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      color: AppColors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                              Row(
                                crossAxisAlignment: CrossAxisAlignment.baseline,
                                textBaseline: TextBaseline.alphabetic,
                                children: [
                                  Text(
                                    b.leaveType == 'UNPAID' ? '—' : b.available.toStringAsFixed(1),
                                    style: const TextStyle(
                                      fontSize: 22,
                                      fontWeight: FontWeight.bold,
                                      color: AppColors.accentBlue,
                                    ),
                                  ),
                                  const SizedBox(width: 4),
                                  const Text(
                                    'days avail',
                                    style: TextStyle(fontSize: 11, color: AppColors.textSecondary),
                                  ),
                                ],
                              ),
                              Text(
                                'Used: ${b.used}d • Pending: ${b.pending}d',
                                style: const TextStyle(
                                  fontSize: 10,
                                  color: AppColors.textSecondary,
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
                    const SizedBox(height: 24),

                    // Leave History Section
                    const Text(
                      'Leave Application History',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: AppColors.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 12),

                    if (_requests.isEmpty)
                      const Center(
                        child: Padding(
                          padding: EdgeInsets.all(32),
                          child: Text(
                            'No leave applications submitted yet.',
                            style: TextStyle(color: AppColors.textSecondary),
                          ),
                        ),
                      )
                    else
                      ListView.separated(
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        itemCount: _requests.length,
                        separatorBuilder: (context, index) => const SizedBox(height: 10),
                        itemBuilder: (context, index) {
                          final req = _requests[index];
                          return AppCard(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                  children: [
                                    Row(
                                      children: [
                                        Text(
                                          '${req.leaveType} LEAVE',
                                          style: const TextStyle(
                                            fontWeight: FontWeight.bold,
                                            fontSize: 13,
                                            color: AppColors.textPrimary,
                                          ),
                                        ),
                                        const SizedBox(width: 6),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                          decoration: BoxDecoration(
                                            color: req.isPaid ? AppColors.successBg : AppColors.surfaceMuted,
                                            borderRadius: BorderRadius.circular(4),
                                          ),
                                          child: Text(
                                            req.isPaid ? 'PAID' : 'UNPAID',
                                            style: TextStyle(
                                              fontSize: 9,
                                              fontWeight: FontWeight.bold,
                                              color: req.isPaid ? AppColors.success : AppColors.textSecondary,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                    StatusBadge.fromStatus(req.status),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Row(
                                  children: [
                                    const Icon(Icons.date_range, size: 14, color: AppColors.textSecondary),
                                    const SizedBox(width: 6),
                                    Text(
                                      req.startDate == req.endDate
                                          ? req.startDate
                                          : '${req.startDate}  ➔  ${req.endDate}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Text(
                                      '(${req.daysCount} day${req.daysCount > 1 ? "s" : ""})',
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: AppColors.textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  'Reason: ${req.reason}',
                                  style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                                ),
                                if (req.rejectionReason != null) ...[
                                  const SizedBox(height: 4),
                                  Text(
                                    'Rejection Reason: ${req.rejectionReason}',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: AppColors.danger,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                ],
                                if (req.status == 'PENDING') ...[
                                  const SizedBox(height: 8),
                                  Align(
                                    alignment: Alignment.centerRight,
                                    child: OutlinedButton(
                                      onPressed: () => _cancelLeave(req.id),
                                      style: OutlinedButton.styleFrom(
                                        foregroundColor: AppColors.danger,
                                        side: const BorderSide(color: AppColors.danger),
                                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                        minimumSize: Size.zero,
                                        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                      ),
                                      child: const Text('Cancel Request', style: TextStyle(fontSize: 11)),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          );
                        },
                      ),
                  ],
                ),
              ),
            ),
    );
  }
}
