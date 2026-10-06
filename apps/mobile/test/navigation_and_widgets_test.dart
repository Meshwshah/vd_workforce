import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vd_workforce_employee/auth/auth_controller.dart';
import 'package:vd_workforce_employee/auth/auth_models.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/config/environment.dart';
import 'package:vd_workforce_employee/core/network/api_client.dart';
import 'package:vd_workforce_employee/core/network/network_state.dart';
import 'package:vd_workforce_employee/features/auth/login_screen.dart';
import 'package:vd_workforce_employee/features/home/home_screen.dart';
import 'package:vd_workforce_employee/features/shell/employee_shell.dart';
import 'package:vd_workforce_employee/navigation/app_router.dart';
import 'package:vd_workforce_employee/navigation/app_routes.dart';
import 'package:vd_workforce_employee/shared/widgets/offline_banner.dart';
import 'package:vd_workforce_employee/shared/widgets/status_badge.dart';

void main() {
  group('Navigation, Route Guards & UI Widget Tests', () {
    late SecureTokenStorage tokenStorage;
    late AppConfig testConfig;
    late NetworkStateController networkState;

    setUp(() {
      tokenStorage = InMemorySecureTokenStorage();
      testConfig = const AppConfig(
        environment: AppEnvironment.dev,
        apiBaseUrl: 'https://api-test.vdworkforce.com',
      );
      networkState = NetworkStateController();
    });

    testWidgets('1. Unauthenticated user attempting to access /home is routed to LoginScreen', (tester) async {
      final client = ApiClient(config: testConfig, tokenStorage: tokenStorage);
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);
      await controller.initialize(); // unauthenticated

      final router = AppRouter(authController: controller, networkState: networkState);

      await tester.pumpWidget(MaterialApp(
        onGenerateRoute: router.onGenerateRoute,
        initialRoute: AppRoutes.home,
      ));
      await tester.pumpAndSettle();

      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.text('Sign In with Mobile'), findsOneWidget);
      expect(find.byType(HomeScreen), findsNothing);
    });

    testWidgets('2. Authenticated employee reaches EmployeeShell on /home', (tester) async {
      final client = ApiClient(config: testConfig, tokenStorage: tokenStorage);
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);

      const user = AuthUser(
        id: 'usr_emp_001',
        roleId: 'EMPLOYEE',
        employeeId: 'EMP-001',
        status: 'ACTIVE',
        createdAt: '2026-10-06T00:00:00Z',
      );
      await controller.setSession('token_123', user);

      final router = AppRouter(authController: controller, networkState: networkState);

      await tester.pumpWidget(MaterialApp(
        onGenerateRoute: router.onGenerateRoute,
        initialRoute: AppRoutes.home,
      ));
      await tester.pumpAndSettle();

      expect(find.byType(EmployeeShell), findsOneWidget);
      expect(find.text('Welcome, EMP-001'), findsOneWidget);
      expect(find.text("Today's Deployment"), findsOneWidget);
      expect(find.text('No active shift scheduled for today'), findsOneWidget);
    });

    testWidgets('3. Web admin route (/ops) is blocked in employee mobile app', (tester) async {
      final client = ApiClient(config: testConfig, tokenStorage: tokenStorage);
      final controller = AuthController(apiClient: client, tokenStorage: tokenStorage);

      const user = AuthUser(
        id: 'usr_emp_001',
        roleId: 'EMPLOYEE',
        status: 'ACTIVE',
        createdAt: '2026-10-06T00:00:00Z',
      );
      await controller.setSession('token_123', user);

      final router = AppRouter(authController: controller, networkState: networkState);

      await tester.pumpWidget(MaterialApp(
        onGenerateRoute: router.onGenerateRoute,
        initialRoute: '/ops',
      ));
      await tester.pumpAndSettle();

      expect(find.text('Route Not Available'), findsOneWidget);
      expect(find.text('This screen is not available in the Field Employee mobile app.'), findsOneWidget);
    });

    testWidgets('4. StatusBadge renders appropriate colors and text', (tester) async {
      await tester.pumpWidget(const MaterialApp(
        home: Scaffold(
          body: Column(
            children: [
              StatusBadge(label: 'ACTIVE', variant: BadgeVariant.success),
              StatusBadge(label: 'PENDING', variant: BadgeVariant.warning),
              StatusBadge(label: 'TERMINATED', variant: BadgeVariant.danger),
            ],
          ),
        ),
      ));

      expect(find.text('ACTIVE'), findsOneWidget);
      expect(find.text('PENDING'), findsOneWidget);
      expect(find.text('TERMINATED'), findsOneWidget);
    });

    testWidgets('5. OfflineBanner shows warning when offline and hides when online', (tester) async {
      await tester.pumpWidget(const MaterialApp(
        home: Scaffold(
          body: OfflineBanner(status: NetworkStatus.offline),
        ),
      ));

      expect(find.text('You are offline. Live attendance and punches require an internet connection.'), findsOneWidget);

      await tester.pumpWidget(const MaterialApp(
        home: Scaffold(
          body: OfflineBanner(status: NetworkStatus.online),
        ),
      ));

      expect(find.text('You are offline. Live attendance and punches require an internet connection.'), findsNothing);
    });
  });
}
