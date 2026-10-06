import 'package:flutter/material.dart';
import 'auth/auth_controller.dart';
import 'auth/secure_token_storage.dart';
import 'core/config/environment.dart';
import 'core/network/api_client.dart';
import 'core/network/network_state.dart';
import 'core/theme/app_theme.dart';
import 'core/utils/safe_logger.dart';
import 'navigation/app_router.dart';
import 'navigation/app_routes.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  final config = AppConfig.fromEnvironment();
  AppConfig.setConfig(config);
  SafeLogger.info('Starting VD Workforce Employee App [Env: ${config.environment.name}]');

  final tokenStorage = PlatformSecureTokenStorage();
  final networkState = NetworkStateController();
  final apiClient = ApiClient(
    config: config,
    tokenStorage: tokenStorage,
    networkState: networkState,
  );

  final authController = AuthController(
    apiClient: apiClient,
    tokenStorage: tokenStorage,
  );

  // Cold-start session verification
  await authController.initialize();

  runApp(VdWorkforceEmployeeApp(
    authController: authController,
    networkState: networkState,
  ));
}

class VdWorkforceEmployeeApp extends StatelessWidget {
  final AuthController authController;
  final NetworkStateController? networkState;

  const VdWorkforceEmployeeApp({
    super.key,
    required this.authController,
    this.networkState,
  });

  @override
  Widget build(BuildContext context) {
    final router = AppRouter(
      authController: authController,
      networkState: networkState,
    );

    return ListenableBuilder(
      listenable: authController,
      builder: (context, _) {
        return MaterialApp(
          title: 'VD Workforce Employee',
          theme: AppTheme.lightTheme,
          debugShowCheckedModeBanner: false,
          initialRoute: authController.isAuthenticated ? AppRoutes.home : AppRoutes.login,
          onGenerateRoute: router.onGenerateRoute,
        );
      },
    );
  }
}
