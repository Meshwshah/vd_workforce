import 'package:flutter/material.dart';
import '../../core/network/api_client.dart';
import '../../core/network/api_exception.dart';
import '../../core/theme/app_colors.dart';
import '../../shared/widgets/app_card.dart';
import '../../shared/widgets/status_badge.dart';

class PayslipSummaryItem {
  final String id;
  final String payrollRunId;
  final int periodMonth;
  final int periodYear;
  final String periodName;
  final String startDate;
  final String endDate;
  final double payableDays;
  final double otHours;
  final int grossEarningsPaise;
  final int totalDeductionsPaise;
  final int netPayablePaise;
  final String paymentStatus;
  final String createdAt;

  const PayslipSummaryItem({
    required this.id,
    required this.payrollRunId,
    required this.periodMonth,
    required this.periodYear,
    required this.periodName,
    required this.startDate,
    required this.endDate,
    required this.payableDays,
    required this.otHours,
    required this.grossEarningsPaise,
    required this.totalDeductionsPaise,
    required this.netPayablePaise,
    required this.paymentStatus,
    required this.createdAt,
  });

  factory PayslipSummaryItem.fromJson(Map<String, dynamic> json) {
    return PayslipSummaryItem(
      id: json['id']?.toString() ?? '',
      payrollRunId: json['payrollRunId']?.toString() ?? '',
      periodMonth: (json['periodMonth'] as num?)?.toInt() ?? 10,
      periodYear: (json['periodYear'] as num?)?.toInt() ?? 2026,
      periodName: json['periodName']?.toString() ?? 'Current Period',
      startDate: json['startDate']?.toString() ?? '',
      endDate: json['endDate']?.toString() ?? '',
      payableDays: (json['payableDays'] as num?)?.toDouble() ?? 0.0,
      otHours: (json['otHours'] as num?)?.toDouble() ?? 0.0,
      grossEarningsPaise: (json['grossEarningsPaise'] as num?)?.toInt() ?? 0,
      totalDeductionsPaise: (json['totalDeductionsPaise'] as num?)?.toInt() ?? 0,
      netPayablePaise: (json['netPayablePaise'] as num?)?.toInt() ?? 0,
      paymentStatus: json['paymentStatus']?.toString() ?? 'UNPAID',
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}

class PayslipDetailItem {
  final String payslipId;
  final String employeeId;
  final String employeeCode;
  final String fullName;
  final String trade;
  final String clientCompanyName;
  final String siteName;
  final int periodMonth;
  final int periodYear;
  final double payableDays;
  final double otHours;
  final String bankAccountNumberMasked;
  final String bankIfscCode;
  final String panReferenceMasked;
  final String uanReference;
  final String esicReference;

  // Earnings
  final int basicPaise;
  final int hraPaise;
  final int conveyancePaise;
  final int specialAllowancePaise;
  final int otPayPaise;
  final int bonusPaise;
  final int totalGrossPaise;

  // Deductions
  final int pfEmployeePaise;
  final int esicEmployeePaise;
  final int ptPaise;
  final int lwfEmployeePaise;
  final int advanceDeductionPaise;
  final int otherDeductionsPaise;
  final int totalDeductionsPaise;

  // Employer Contributions
  final int pfEmployerPaise;
  final int esicEmployerPaise;
  final int lwfEmployerPaise;
  final int totalEmployerPaise;

  // Net Pay
  final int netPayablePaise;
  final String netPayableRupeesWords;

  const PayslipDetailItem({
    required this.payslipId,
    required this.employeeId,
    required this.employeeCode,
    required this.fullName,
    required this.trade,
    required this.clientCompanyName,
    required this.siteName,
    required this.periodMonth,
    required this.periodYear,
    required this.payableDays,
    required this.otHours,
    required this.bankAccountNumberMasked,
    required this.bankIfscCode,
    required this.panReferenceMasked,
    required this.uanReference,
    required this.esicReference,
    required this.basicPaise,
    required this.hraPaise,
    required this.conveyancePaise,
    required this.specialAllowancePaise,
    required this.otPayPaise,
    required this.bonusPaise,
    required this.totalGrossPaise,
    required this.pfEmployeePaise,
    required this.esicEmployeePaise,
    required this.ptPaise,
    required this.lwfEmployeePaise,
    required this.advanceDeductionPaise,
    required this.otherDeductionsPaise,
    required this.totalDeductionsPaise,
    required this.pfEmployerPaise,
    required this.esicEmployerPaise,
    required this.lwfEmployerPaise,
    required this.totalEmployerPaise,
    required this.netPayablePaise,
    required this.netPayableRupeesWords,
  });

  factory PayslipDetailItem.fromJson(Map<String, dynamic> json) {
    final earnings = json['earnings'] as Map<String, dynamic>? ?? {};
    final deductions = json['deductions'] as Map<String, dynamic>? ?? {};
    final employer = json['employerContributions'] as Map<String, dynamic>? ?? {};

    return PayslipDetailItem(
      payslipId: json['payslipId']?.toString() ?? '',
      employeeId: json['employeeId']?.toString() ?? '',
      employeeCode: json['employeeCode']?.toString() ?? '',
      fullName: json['fullName']?.toString() ?? '',
      trade: json['trade']?.toString() ?? '',
      clientCompanyName: json['clientCompanyName']?.toString() ?? 'VD Workforce Client',
      siteName: json['siteName']?.toString() ?? 'Deployed Facility',
      periodMonth: (json['periodMonth'] as num?)?.toInt() ?? 10,
      periodYear: (json['periodYear'] as num?)?.toInt() ?? 2026,
      payableDays: (json['payableDays'] as num?)?.toDouble() ?? 0.0,
      otHours: (json['otHours'] as num?)?.toDouble() ?? 0.0,
      bankAccountNumberMasked: json['bankAccountNumberMasked']?.toString() ?? '—',
      bankIfscCode: json['bankIfscCode']?.toString() ?? '—',
      panReferenceMasked: json['panReferenceMasked']?.toString() ?? '—',
      uanReference: json['uanReference']?.toString() ?? '—',
      esicReference: json['esicReference']?.toString() ?? '—',

      basicPaise: (earnings['basicPaise'] as num?)?.toInt() ?? 0,
      hraPaise: (earnings['hraPaise'] as num?)?.toInt() ?? 0,
      conveyancePaise: (earnings['conveyancePaise'] as num?)?.toInt() ?? 0,
      specialAllowancePaise: (earnings['specialAllowancePaise'] as num?)?.toInt() ?? 0,
      otPayPaise: (earnings['otPayPaise'] as num?)?.toInt() ?? 0,
      bonusPaise: (earnings['bonusPaise'] as num?)?.toInt() ?? 0,
      totalGrossPaise: (earnings['totalGrossPaise'] as num?)?.toInt() ?? 0,

      pfEmployeePaise: (deductions['pfEmployeePaise'] as num?)?.toInt() ?? 0,
      esicEmployeePaise: (deductions['esicEmployeePaise'] as num?)?.toInt() ?? 0,
      ptPaise: (deductions['ptPaise'] as num?)?.toInt() ?? 0,
      lwfEmployeePaise: (deductions['lwfEmployeePaise'] as num?)?.toInt() ?? 0,
      advanceDeductionPaise: (deductions['advanceDeductionPaise'] as num?)?.toInt() ?? 0,
      otherDeductionsPaise: (deductions['otherDeductionsPaise'] as num?)?.toInt() ?? 0,
      totalDeductionsPaise: (deductions['totalDeductionsPaise'] as num?)?.toInt() ?? 0,

      pfEmployerPaise: (employer['pfEmployerPaise'] as num?)?.toInt() ?? 0,
      esicEmployerPaise: (employer['esicEmployerPaise'] as num?)?.toInt() ?? 0,
      lwfEmployerPaise: (employer['lwfEmployerPaise'] as num?)?.toInt() ?? 0,
      totalEmployerPaise: (employer['totalEmployerPaise'] as num?)?.toInt() ?? 0,

      netPayablePaise: (json['netPayablePaise'] as num?)?.toInt() ?? 0,
      netPayableRupeesWords: json['netPayableRupeesWords']?.toString() ?? '',
    );
  }
}

class PayslipsScreen extends StatefulWidget {
  final ApiClient? apiClient;

  const PayslipsScreen({
    super.key,
    this.apiClient,
  });

  @override
  State<PayslipsScreen> createState() => _PayslipsScreenState();
}

class _PayslipsScreenState extends State<PayslipsScreen> {
  bool _isLoading = true;
  bool _isDownloading = false;
  String? _errorMessage;
  String? _downloadMessage;

  List<PayslipSummaryItem> _payslips = [];
  String? _selectedPayslipId;
  PayslipDetailItem? _selectedPayslip;

  // Fallback sample data for offline mode and initial preview
  final PayslipDetailItem _fallbackDetail = const PayslipDetailItem(
    payslipId: 'pslip-fallback-01',
    employeeId: 'emp-001',
    employeeCode: 'VDWF-2026-0001',
    fullName: 'Ramesh Patel',
    trade: 'Fitter',
    clientCompanyName: 'L&T Construction',
    siteName: 'Metro Line 3 - Pier 42',
    periodMonth: 10,
    periodYear: 2026,
    payableDays: 26.0,
    otHours: 12.0,
    bankAccountNumberMasked: 'XXXXXX7890',
    bankIfscCode: 'SBIN0001234',
    panReferenceMasked: 'XXXXX1234F',
    uanReference: '100987654321',
    esicReference: '31234567890123456',
    basicPaise: 1800000,
    hraPaise: 720000,
    conveyancePaise: 160000,
    specialAllowancePaise: 120000,
    otPayPaise: 240000,
    bonusPaise: 0,
    totalGrossPaise: 3040000,
    pfEmployeePaise: 180000,
    esicEmployeePaise: 22800,
    ptPaise: 20000,
    lwfEmployeePaise: 2000,
    advanceDeductionPaise: 0,
    otherDeductionsPaise: 0,
    totalDeductionsPaise: 224800,
    pfEmployerPaise: 180000,
    esicEmployerPaise: 98800,
    lwfEmployerPaise: 4000,
    totalEmployerPaise: 282800,
    netPayablePaise: 2815200,
    netPayableRupeesWords: 'Rupees Twenty-Eight Thousand One Hundred Fifty-Two Only',
  );

  @override
  void initState() {
    super.initState();
    _loadPayslipData();
  }

  String _formatPaise(int paise) {
    final rupees = paise / 100;
    return '₹${rupees.toStringAsFixed(2)}';
  }

  Future<void> _loadPayslipData() async {
    if (widget.apiClient == null) {
      // Mock baseline for offline/testing
      setState(() {
        _isLoading = false;
        _payslips = [
          const PayslipSummaryItem(
            id: 'pslip-fallback-01',
            payrollRunId: 'run-01',
            periodMonth: 10,
            periodYear: 2026,
            periodName: 'October 2026',
            startDate: '2026-10-01',
            endDate: '2026-10-31',
            payableDays: 26.0,
            otHours: 12.0,
            grossEarningsPaise: 3040000,
            totalDeductionsPaise: 224800,
            netPayablePaise: 2815200,
            paymentStatus: 'PAID',
            createdAt: '2026-11-01',
          ),
        ];
        _selectedPayslipId = 'pslip-fallback-01';
        _selectedPayslip = _fallbackDetail;
      });
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final listData = await widget.apiClient!.get<dynamic>('/api/v1/employee/payslips');
      final List<PayslipSummaryItem> loadedList = [];
      if (listData is List) {
        for (final raw in listData) {
          if (raw is Map<String, dynamic>) {
            loadedList.add(PayslipSummaryItem.fromJson(raw));
          }
        }
      }

      if (loadedList.isEmpty) {
        if (mounted) {
          setState(() {
            _isLoading = false;
            _payslips = [];
            _selectedPayslip = null;
          });
        }
        return;
      }

      final targetId = _selectedPayslipId ?? loadedList.first.id;
      final detailData = await widget.apiClient!.get<dynamic>(
        '/api/v1/employee/payslips/$targetId',
      );

      if (mounted) {
        setState(() {
          _isLoading = false;
          _payslips = loadedList;
          _selectedPayslipId = targetId;
          if (detailData is Map<String, dynamic>) {
            _selectedPayslip = PayslipDetailItem.fromJson(detailData);
          }
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoading = false;
          _errorMessage = e is ApiException ? e.message : 'Failed to load payslips: $e';
        });
      }
    }
  }

  Future<void> _selectPayslip(String id) async {
    if (id == _selectedPayslipId && _selectedPayslip != null) return;
    setState(() {
      _selectedPayslipId = id;
      _isLoading = true;
      _errorMessage = null;
      _downloadMessage = null;
    });

    if (widget.apiClient == null) {
      setState(() {
        _isLoading = false;
        _selectedPayslip = _fallbackDetail;
      });
      return;
    }

    try {
      final detailData = await widget.apiClient!.get<dynamic>(
        '/api/v1/employee/payslips/$id',
      );
      if (mounted) {
        setState(() {
          _isLoading = false;
          if (detailData is Map<String, dynamic>) {
            _selectedPayslip = PayslipDetailItem.fromJson(detailData);
          }
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoading = false;
          _errorMessage = e is ApiException ? e.message : 'Failed to load payslip detail: $e';
        });
      }
    }
  }

  Future<void> _downloadPayslip(String id) async {
    setState(() {
      _isDownloading = true;
      _downloadMessage = null;
    });

    try {
      if (widget.apiClient != null) {
        await widget.apiClient!.get<dynamic>(
          '/api/v1/employee/payslips/$id/download',
        );
      } else {
        await Future.delayed(const Duration(milliseconds: 300));
      }

      if (mounted) {
        setState(() {
          _isDownloading = false;
          _downloadMessage = 'Payslip downloaded successfully. Ready for viewing and printing.';
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isDownloading = false;
          _errorMessage = e is ApiException ? e.message : 'Download failed: $e';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final detail = _selectedPayslip;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('My Payslips'),
        elevation: 0,
        backgroundColor: AppColors.surface,
        foregroundColor: AppColors.textPrimary,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            onPressed: _loadPayslipData,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _loadPayslipData,
              child: SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (_downloadMessage != null) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppColors.successBg,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(color: AppColors.success.withValues(alpha: 0.3)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.download_done_rounded,
                                color: AppColors.success, size: 20),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                _downloadMessage!,
                                style: const TextStyle(
                                    color: AppColors.success, fontSize: 13),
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

                    if (_payslips.isEmpty) ...[
                      const Center(
                        child: Padding(
                          padding: EdgeInsets.symmetric(vertical: 48),
                          child: Column(
                            children: [
                              Icon(Icons.receipt_long_outlined,
                                  size: 64, color: AppColors.textSecondary),
                              SizedBox(height: 16),
                              Text(
                                'No Finalized Payslips Available',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.bold,
                                  color: AppColors.textPrimary,
                                ),
                              ),
                              SizedBox(height: 8),
                              Text(
                                'Payslips appear here once your monthly payroll has been approved and locked by operations.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 13,
                                  color: AppColors.textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ] else ...[
                      // Month selector chip carousel
                      SizedBox(
                        height: 40,
                        child: ListView.separated(
                          scrollDirection: Axis.horizontal,
                          itemCount: _payslips.length,
                          separatorBuilder: (context, index) => const SizedBox(width: 8),
                          itemBuilder: (context, index) {
                            final slip = _payslips[index];
                            final isSelected = slip.id == _selectedPayslipId;
                            return ChoiceChip(
                              label: Text(slip.periodName),
                              selected: isSelected,
                              selectedColor: AppColors.accentBlue,
                              labelStyle: TextStyle(
                                color: isSelected ? Colors.white : AppColors.textPrimary,
                                fontWeight: isSelected ? FontWeight.bold : FontWeight.normal,
                                fontSize: 12,
                              ),
                              onSelected: (_) => _selectPayslip(slip.id),
                            );
                          },
                        ),
                      ),
                      const SizedBox(height: 16),

                      if (detail != null) ...[
                        // Hero Take-Home Salary Card
                        AppCard(
                          backgroundColor: AppColors.slateDark,
                          border: Border.all(color: AppColors.slateMedium),
                          padding: const EdgeInsets.all(18),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      const Text(
                                        'Net Take-Home Salary',
                                        style: TextStyle(
                                          color: AppColors.textMuted,
                                          fontSize: 12,
                                          fontWeight: FontWeight.w500,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        _formatPaise(detail.netPayablePaise),
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 28,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ],
                                  ),
                                  StatusBadge.fromStatus(
                                    _payslips
                                            .firstWhere((p) => p.id == detail.payslipId,
                                                orElse: () => _payslips.first)
                                            .paymentStatus,
                                  ),
                                ],
                              ),
                              if (detail.netPayableRupeesWords.isNotEmpty) ...[
                                const SizedBox(height: 8),
                                Text(
                                  detail.netPayableRupeesWords,
                                  style: const TextStyle(
                                    color: AppColors.textMuted,
                                    fontSize: 11,
                                    fontStyle: FontStyle.italic,
                                  ),
                                ),
                              ],
                              const Divider(color: AppColors.slateMedium, height: 24),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  _buildSummaryStat(
                                      'Payable Days', '${detail.payableDays} d'),
                                  _buildSummaryStat(
                                      'Overtime', '${detail.otHours} hrs'),
                                  _buildSummaryStat(
                                      'Gross Pay', _formatPaise(detail.totalGrossPaise)),
                                  _buildSummaryStat('Total Ded.',
                                      _formatPaise(detail.totalDeductionsPaise)),
                                ],
                              ),
                              const SizedBox(height: 16),
                              SizedBox(
                                width: double.infinity,
                                child: ElevatedButton.icon(
                                  onPressed: _isDownloading
                                      ? null
                                      : () => _downloadPayslip(detail.payslipId),
                                  icon: _isDownloading
                                      ? const SizedBox(
                                          width: 16,
                                          height: 16,
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2,
                                            valueColor:
                                                AlwaysStoppedAnimation<Color>(Colors.white),
                                          ),
                                        )
                                      : const Icon(Icons.picture_as_pdf_rounded, size: 18),
                                  label: Text(
                                    _isDownloading
                                        ? 'Downloading...'
                                        : 'Download Payslip (PDF / HTML)',
                                    style: const TextStyle(fontWeight: FontWeight.w600),
                                  ),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: AppColors.accentBlue,
                                    foregroundColor: Colors.white,
                                    padding: const EdgeInsets.symmetric(vertical: 12),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 20),

                        // Itemized Earnings & Deductions Breakdown
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            // Earnings Column
                            Expanded(
                              child: AppCard(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Row(
                                      children: [
                                        Icon(Icons.arrow_upward_rounded,
                                            color: AppColors.success, size: 16),
                                        SizedBox(width: 4),
                                        Text(
                                          'Earnings',
                                          style: TextStyle(
                                            fontWeight: FontWeight.bold,
                                            fontSize: 14,
                                            color: AppColors.textPrimary,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const Divider(height: 18),
                                    _buildLineItem('Basic Wage', detail.basicPaise),
                                    _buildLineItem('HRA', detail.hraPaise),
                                    _buildLineItem('Conveyance', detail.conveyancePaise),
                                    _buildLineItem(
                                        'Special Allow.', detail.specialAllowancePaise),
                                    _buildLineItem('Overtime Pay', detail.otPayPaise),
                                    if (detail.bonusPaise > 0)
                                      _buildLineItem('Statutory Bonus', detail.bonusPaise),
                                    const Divider(height: 18),
                                    _buildTotalItem(
                                      'Gross Earnings',
                                      detail.totalGrossPaise,
                                      color: AppColors.success,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),

                            // Deductions Column
                            Expanded(
                              child: AppCard(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Row(
                                      children: [
                                        Icon(Icons.arrow_downward_rounded,
                                            color: AppColors.danger, size: 16),
                                        SizedBox(width: 4),
                                        Text(
                                          'Deductions',
                                          style: TextStyle(
                                            fontWeight: FontWeight.bold,
                                            fontSize: 14,
                                            color: AppColors.textPrimary,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const Divider(height: 18),
                                    _buildLineItem('PF (12%)', detail.pfEmployeePaise),
                                    _buildLineItem('ESIC (0.75%)', detail.esicEmployeePaise),
                                    _buildLineItem('Prof. Tax (PT)', detail.ptPaise),
                                    _buildLineItem('LWF', detail.lwfEmployeePaise),
                                    if (detail.advanceDeductionPaise > 0)
                                      _buildLineItem('Advance Rec.',
                                          detail.advanceDeductionPaise),
                                    if (detail.otherDeductionsPaise > 0)
                                      _buildLineItem('Other Ded.',
                                          detail.otherDeductionsPaise),
                                    const Divider(height: 18),
                                    _buildTotalItem(
                                      'Total Deductions',
                                      detail.totalDeductionsPaise,
                                      color: AppColors.danger,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 16),

                        // Employer Statutory Contributions Card
                        AppCard(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Row(
                                children: [
                                  Icon(Icons.shield_outlined,
                                      color: AppColors.accentBlue, size: 16),
                                  SizedBox(width: 6),
                                  Expanded(
                                    child: Text(
                                      'Employer Statutory Contributions (Not deducted from salary)',
                                      style: TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 12,
                                        color: AppColors.textPrimary,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const Divider(height: 16),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text('Employer PF (12% EPF + EPS)',
                                      style: const TextStyle(fontSize: 12)),
                                  Text(_formatPaise(detail.pfEmployerPaise),
                                      style: const TextStyle(
                                          fontSize: 12, fontWeight: FontWeight.w600)),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text('Employer ESIC (3.25%)',
                                      style: const TextStyle(fontSize: 12)),
                                  Text(_formatPaise(detail.esicEmployerPaise),
                                      style: const TextStyle(
                                          fontSize: 12, fontWeight: FontWeight.w600)),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Text('Employer LWF',
                                      style: const TextStyle(fontSize: 12)),
                                  Text(_formatPaise(detail.lwfEmployerPaise),
                                      style: const TextStyle(
                                          fontSize: 12, fontWeight: FontWeight.w600)),
                                ],
                              ),
                              const Divider(height: 16),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  const Text('Total Employer Contribution',
                                      style: TextStyle(
                                          fontSize: 12, fontWeight: FontWeight.bold)),
                                  Text(_formatPaise(detail.totalEmployerPaise),
                                      style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.bold,
                                          color: AppColors.accentBlue)),
                                ],
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 16),

                        // Bank Account & Statutory Numbers Card
                        AppCard(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Bank & Statutory Registration',
                                style: TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13,
                                  color: AppColors.textPrimary,
                                ),
                              ),
                              const Divider(height: 16),
                              _buildInfoRow('Bank Account',
                                  '${detail.bankAccountNumberMasked} (${detail.bankIfscCode})'),
                              const SizedBox(height: 6),
                              _buildInfoRow('PAN Reference', detail.panReferenceMasked),
                              const SizedBox(height: 6),
                              _buildInfoRow('UAN (PF)', detail.uanReference),
                              const SizedBox(height: 6),
                              _buildInfoRow('ESIC Number', detail.esicReference),
                              const SizedBox(height: 6),
                              _buildInfoRow('Deployment Site',
                                  '${detail.siteName} (${detail.clientCompanyName})'),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ],
                ),
              ),
            ),
    );
  }

  Widget _buildSummaryStat(String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(color: AppColors.textMuted, fontSize: 10),
        ),
        const SizedBox(height: 2),
        Text(
          value,
          style: const TextStyle(
              color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ],
    );
  }

  Widget _buildLineItem(String label, int paise) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Expanded(
            child: Text(
              label,
              style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
            ),
          ),
          Text(
            _formatPaise(paise),
            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500),
          ),
        ],
      ),
    );
  }

  Widget _buildTotalItem(String label, int paise, {required Color color}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Expanded(
          child: Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.bold,
              color: color,
            ),
          ),
        ),
        Text(
          _formatPaise(paise),
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.bold,
            color: color,
          ),
        ),
      ],
    );
  }

  Widget _buildInfoRow(String label, String value) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: const TextStyle(fontSize: 11, color: AppColors.textSecondary),
        ),
        Text(
          value,
          style: const TextStyle(
              fontSize: 11, fontWeight: FontWeight.w600, color: AppColors.textPrimary),
        ),
      ],
    );
  }
}
