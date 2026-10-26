import 'package:flutter/material.dart';
import '../auth/auth_controller.dart';
import '../auth/auth_state.dart';
import '../core/network/network_state.dart';
import '../features/announcements/announcements_screen.dart';
import '../features/attendance/attendance_screen.dart';
import '../features/auth/login_screen.dart';
import '../features/auth/otp_verification_screen.dart';
import '../features/auth/pin_setup_screen.dart';
import '../features/compliance/compliance_screen.dart';
import '../features/leave/leave_screen.dart';
import '../features/payslips/payslips_screen.dart';
import '../features/profile/profile_screen.dart';
import '../features/shell/employee_shell.dart';
import '../features/training/training_screen.dart';
import '../shared/widgets/error_view.dart';
import '../shared/widgets/loading_view.dart';
import 'app_routes.dart';

class AppRouter {
  final AuthController authController;
  final NetworkStateController? networkState;

  AppRouter({
    required this.authController,
    this.networkState,
  });

  Route<dynamic> onGenerateRoute(RouteSettings settings) {
    final routeName = settings.name ?? AppRoutes.initial;

    // 1. Splash / Initializing state
    if (authController.status == AuthStatus.uninitialized) {
      return MaterialPageRoute(
        settings: settings,
        builder: (_) => const Scaffold(
          body: LoadingView(message: 'Verifying session...'),
        ),
      );
    }

    // 2. Unauthenticated state guard: Only login & otp-verify are allowed
    if (!authController.isAuthenticated) {
      if (routeName == AppRoutes.otpVerify) {
        final phone = (settings.arguments is String) ? settings.arguments as String : '';
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => OtpVerificationScreen(
            phone: phone,
            authController: authController,
          ),
        );
      }
      return MaterialPageRoute(
        settings: const RouteSettings(name: AppRoutes.login),
        builder: (_) => LoginScreen(authController: authController),
      );
    }

    // 3. Authenticated route matching
    switch (routeName) {
      case AppRoutes.initial:
      case AppRoutes.login: // When already logged in, redirect to shell
      case AppRoutes.home:
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => EmployeeShell(
            authController: authController,
            networkState: networkState,
          ),
        );

      case AppRoutes.attendance:
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => AttendanceScreen(apiClient: authController.apiClient),
        );

      case AppRoutes.leave:
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => LeaveScreen(apiClient: authController.apiClient),
        );

      case AppRoutes.payslips:
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => PayslipsScreen(apiClient: authController.apiClient),
        );

      case AppRoutes.compliance:
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => const ComplianceScreen(),
        );

      case AppRoutes.announcements:
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => const AnnouncementsScreen(),
        );

      case AppRoutes.training:
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => const TrainingScreen(),
        );

      case AppRoutes.profile:
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => ProfileScreen(authController: authController),
        );

      case AppRoutes.pinSetup:
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => PinSetupScreen(authController: authController),
        );

      default:
        // Any unrecognized or web-admin routes (/ops, /client, /institute) are denied
        return MaterialPageRoute(
          settings: settings,
          builder: (_) => Scaffold(
            appBar: AppBar(title: const Text('Not Found')),
            body: const ErrorView(
              title: 'Route Not Available',
              message: 'This screen is not available in the Field Employee mobile app.',
              icon: Icons.error_outline_rounded,
            ),
          ),
        );
    }
  }
}
