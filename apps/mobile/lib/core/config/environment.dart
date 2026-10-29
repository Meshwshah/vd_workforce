enum AppEnvironment {
  dev,
  staging,
  production,
}

class AppConfig {
  final AppEnvironment environment;
  final String apiBaseUrl;
  final Duration connectTimeout;
  final Duration receiveTimeout;
  final String appVersion;
  final String buildNumber;

  const AppConfig({
    required this.environment,
    required this.apiBaseUrl,
    this.connectTimeout = const Duration(seconds: 15),
    this.receiveTimeout = const Duration(seconds: 15),
    this.appVersion = '1.0.0',
    this.buildNumber = '1',
  });

  bool get isDevelopment => environment == AppEnvironment.dev;
  bool get isStaging => environment == AppEnvironment.staging;
  bool get isProduction => environment == AppEnvironment.production;

  /// Factory to initialize config based on compile-time environment defines
  factory AppConfig.fromEnvironment() {
    const envString = String.fromEnvironment('APP_ENV', defaultValue: 'dev');
    final AppEnvironment env;
    switch (envString.toLowerCase()) {
      case 'staging':
        env = AppEnvironment.staging;
        break;
      case 'production':
      case 'prod':
        env = AppEnvironment.production;
        break;
      case 'dev':
      default:
        env = AppEnvironment.dev;
        break;
    }

    final defaultBaseUrl = switch (env) {
      AppEnvironment.dev => 'https://vd-workforce-api-staging.dinanath.workers.dev',
      AppEnvironment.staging => 'https://vd-workforce-api-staging.dinanath.workers.dev',
      AppEnvironment.production => 'https://api.vdworkforce.com',
    };

    const configuredBaseUrl = String.fromEnvironment('API_BASE_URL');
    final baseUrl = configuredBaseUrl.isNotEmpty ? configuredBaseUrl : defaultBaseUrl;

    return AppConfig(
      environment: env,
      apiBaseUrl: baseUrl,
    );
  }

  static AppConfig? _current;
  static AppConfig get current => _current ?? AppConfig.fromEnvironment();
  static void setConfig(AppConfig config) {
    _current = config;
  }
}
