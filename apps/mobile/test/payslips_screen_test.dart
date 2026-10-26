import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';
import 'package:vd_workforce_employee/features/payslips/payslips_screen.dart';

void main() {
  group('Day 47: Mobile Payslip Viewing & PDF Download Tests', () {
    late InMemorySecureTokenStorage tokenStorage;
    late AppConfig testConfig;

    setUp(() {
      tokenStorage = InMemorySecureTokenStorage('valid-test-token');
      testConfig = const AppConfig(
        environment: AppEnvironment.dev,
        apiBaseUrl: 'https://api-test.vdworkforce.com',
        connectTimeout: Duration(milliseconds: 1000),
      );
    });

    testWidgets('1. Renders default/offline PayslipsScreen with take-home pay, earnings, and deductions',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: PayslipsScreen(),
        ),
      );
      await tester.pumpAndSettle();

      // Header
      expect(find.text('My Payslips'), findsOneWidget);

      // Hero Take-Home Pay
      expect(find.text('Net Take-Home Salary'), findsOneWidget);
      expect(find.text('₹28152.00'), findsOneWidget);
      expect(find.text('Rupees Twenty-Eight Thousand One Hundred Fifty-Two Only'),
          findsOneWidget);

      // Breakdown Cards
      expect(find.text('Earnings'), findsOneWidget);
      expect(find.text('Basic Wage'), findsOneWidget);
      expect(find.text('₹18000.00'), findsOneWidget);
      expect(find.text('HRA'), findsOneWidget);
      expect(find.text('Gross Earnings'), findsOneWidget);

      expect(find.text('Deductions'), findsOneWidget);
      expect(find.text('PF (12%)'), findsOneWidget);
      expect(find.text('ESIC (0.75%)'), findsOneWidget);
      expect(find.text('Prof. Tax (PT)'), findsOneWidget);

      // Download Action
      expect(find.text('Download Payslip (PDF / HTML)'), findsOneWidget);

      // Bank & Statutory Details
      expect(find.text('Bank & Statutory Registration'), findsOneWidget);
      expect(find.text('XXXXXX7890 (SBIN0001234)'), findsOneWidget);
      expect(find.text('XXXXX1234F'), findsOneWidget);
    });

    testWidgets('2. Triggers download action and displays confirmation message',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: PayslipsScreen(),
        ),
      );
      await tester.pumpAndSettle();

      // Tap download button
      await tester.tap(find.text('Download Payslip (PDF / HTML)'));
      await tester.pump(); // Start async action
      await tester.pump(const Duration(milliseconds: 350)); // Finish delayed mock download
      await tester.pumpAndSettle();

      expect(
        find.text('Payslip downloaded successfully. Ready for viewing and printing.'),
        findsOneWidget,
      );
    });

    testWidgets('3. Renders live API payslips list and detail breakdown when ApiClient is provided',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/payslips') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': [
                {
                  'id': 'pslip-live-01',
                  'payrollRunId': 'run-101',
                  'periodMonth': 10,
                  'periodYear': 2026,
                  'periodName': 'October 2026',
                  'startDate': '2026-10-01',
                  'endDate': '2026-10-31',
                  'payableDays': 25.0,
                  'otHours': 8.0,
                  'grossEarningsPaise': 2500000,
                  'totalDeductionsPaise': 200000,
                  'netPayablePaise': 2300000,
                  'paymentStatus': 'PAID',
                  'createdAt': '2026-11-01',
                },
                {
                  'id': 'pslip-live-02',
                  'payrollRunId': 'run-100',
                  'periodMonth': 9,
                  'periodYear': 2026,
                  'periodName': 'September 2026',
                  'startDate': '2026-09-01',
                  'endDate': '2026-09-30',
                  'payableDays': 26.0,
                  'otHours': 0.0,
                  'grossEarningsPaise': 2400000,
                  'totalDeductionsPaise': 190000,
                  'netPayablePaise': 2210000,
                  'paymentStatus': 'PAID',
                  'createdAt': '2026-10-01',
                },
              ],
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        } else if (request.url.path == '/api/v1/employee/payslips/pslip-live-01') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'payslipId': 'pslip-live-01',
                'employeeId': 'emp-live-01',
                'employeeCode': 'VDWF-2026-0046',
                'fullName': 'Ramesh Patel',
                'trade': 'Fitter',
                'clientCompanyName': 'L&T Metro Project',
                'siteName': 'Pier 42 Station',
                'periodMonth': 10,
                'periodYear': 2026,
                'payableDays': 25.0,
                'otHours': 8.0,
                'bankAccountNumberMasked': 'XXXXXX1234',
                'bankIfscCode': 'HDFC0001234',
                'panReferenceMasked': 'XXXXX5678A',
                'uanReference': '101234567890',
                'esicReference': '31234567890123456',
                'earnings': {
                  'basicPaise': 1500000,
                  'hraPaise': 600000,
                  'conveyancePaise': 150000,
                  'specialAllowancePaise': 100000,
                  'otPayPaise': 150000,
                  'bonusPaise': 0,
                  'totalGrossPaise': 2500000,
                },
                'deductions': {
                  'pfEmployeePaise': 180000,
                  'esicEmployeePaise': 18750,
                  'ptPaise': 20000,
                  'lwfEmployeePaise': 2000,
                  'advanceDeductionPaise': 0,
                  'otherDeductionsPaise': 0,
                  'totalDeductionsPaise': 220750,
                },
                'employerContributions': {
                  'pfEmployerPaise': 180000,
                  'esicEmployerPaise': 81250,
                  'lwfEmployerPaise': 4000,
                  'totalEmployerPaise': 265250,
                },
                'netPayablePaise': 2279250,
                'netPayableRupeesWords':
                    'Rupees Twenty-Two Thousand Seven Hundred Ninety-Two Only',
              },
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('Not Found', 404);
      });

      final apiClient = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );

      await tester.pumpWidget(
        MaterialApp(
          home: PayslipsScreen(apiClient: apiClient),
        ),
      );
      await tester.pumpAndSettle();

      // Verify Month Chips
      expect(find.text('October 2026'), findsOneWidget);
      expect(find.text('September 2026'), findsOneWidget);

      // Verify Live Detail
      expect(find.text('₹22792.50'), findsOneWidget);
      expect(find.text('Rupees Twenty-Two Thousand Seven Hundred Ninety-Two Only'),
          findsOneWidget);
      expect(find.text('25.0 d'), findsOneWidget);
      expect(find.text('8.0 hrs'), findsOneWidget);
      expect(find.text('XXXXXX1234 (HDFC0001234)'), findsOneWidget);
    });

    testWidgets('4. Displays empty view when worker has no generated payslips yet',
        (tester) async {
      final mockClient = MockClient((request) async {
        if (request.url.path == '/api/v1/employee/payslips') {
          return http.Response(
            jsonEncode({
              'success': true,
              'data': [],
            }),
            200,
            headers: {'content-type': 'application/json'},
          );
        }
        return http.Response('Not Found', 404);
      });

      final apiClient = ApiClient(
        config: testConfig,
        tokenStorage: tokenStorage,
        httpClient: mockClient,
      );

      await tester.pumpWidget(
        MaterialApp(
          home: PayslipsScreen(apiClient: apiClient),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('No Finalized Payslips Available'), findsOneWidget);
    });
  });
}
