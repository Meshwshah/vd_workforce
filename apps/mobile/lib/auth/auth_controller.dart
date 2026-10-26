import 'package:flutter/foundation.dart';
import '../core/network/api_client.dart';
import '../core/network/api_exception.dart';
import '../core/utils/safe_logger.dart';
import 'auth_models.dart';
import 'auth_state.dart';
import 'secure_token_storage.dart';

/// Central authentication state controller for the Employee Mobile App.
class AuthController extends ChangeNotifier {
  final ApiClient apiClient;
  final SecureTokenStorage tokenStorage;

  AuthState _state = AuthState.uninitialized();
  AuthState get state => _state;
  AuthStatus get status => _state.status;
  AuthUser? get currentUser => _state.user;
  bool get isAuthenticated => _state.isAuthenticated;

  AuthController({
    required this.apiClient,
    required this.tokenStorage,
  });

  /// Check secure storage on application cold start and validate session with backend
  Future<void> initialize() async {
    _setState(AuthState.uninitialized());
    try {
      final token = await tokenStorage.readToken();
      if (token == null || token.isEmpty) {
        SafeLogger.info('No session token in secure storage; transitioning to unauthenticated.');
        _setState(AuthState.unauthenticated());
        return;
      }

      SafeLogger.info('Verifying session token against /api/v1/auth/me...');
      final user = await apiClient.get<AuthUser>(
        '/api/v1/auth/me',
        fromJson: (json) => AuthUser.fromJson(json as Map<String, dynamic>),
      );

      // Section 15: The Flutter app must operate as an EMPLOYEE role client.
      // Ops, Client, and Institute users cannot use the mobile app.
      if (!user.isEmployee) {
        SafeLogger.warning('User role (${user.roleId}) is not authorized for mobile employee app.');
        await tokenStorage.clearToken();
        _setState(
          AuthState.unauthenticated(
            message: 'Access restricted: Mobile app is for employees only. Please use the Web Portal.',
          ),
        );
        return;
      }

      SafeLogger.info('User session successfully verified: ${user.id} (${user.roleId})');
      _setState(AuthState.authenticated(user: user, token: token));
    } on UnauthorizedException {
      SafeLogger.info('Stored session token was rejected as unauthorized (expired/revoked).');
      await tokenStorage.clearToken();
      _setState(AuthState.unauthenticated(message: 'Your previous session has expired.'));
    } on ForbiddenException catch (e) {
      SafeLogger.warning('Access forbidden: ${e.message}');
      await tokenStorage.clearToken();
      _setState(AuthState.unauthenticated(message: e.message));
    } catch (e, st) {
      SafeLogger.error('Failed to verify session during initialization', e, st);
      // For network errors on cold start, if token exists, we could either remain offline or return unauthenticated.
      // To prevent unauthenticated access bypass, fail-closed to unauthenticated with clear notice:
      _setState(AuthState.unauthenticated(message: 'Unable to reach authentication server. Please check connection.'));
    }
  }

  /// Establish an authenticated session with received token and user
  Future<void> setSession(String token, AuthUser user) async {
    if (!user.isEmployee) {
      SafeLogger.warning('Attempted to establish session with non-employee role: ${user.roleId}');
      _setState(
        AuthState.unauthenticated(
          message: 'Access restricted: Mobile app is for employees only. Please use the Web Portal.',
        ),
      );
      return;
    }

    await tokenStorage.saveToken(token);
    _setState(AuthState.authenticated(user: user, token: token));
  }

  /// Authenticate employee using mobile number and 4-to-6 digit security PIN
  Future<void> loginWithPin(String phone, String pin) async {
    SafeLogger.info('Attempting PIN login for phone: [REDACTED]');
    final data = await apiClient.post<Map<String, dynamic>>(
      '/api/v1/auth/employee/verify-pin',
      body: {
        'phone': phone,
        'pin': pin,
      },
      requiresAuth: false,
    );

    final token = data['token'] as String;
    final userJson = data['user'] as Map<String, dynamic>;
    final user = AuthUser.fromJson(userJson);

    await setSession(token, user);
  }

  /// Establish or change 4-to-6 digit security PIN for authenticated employee
  Future<void> setupPin(String pin, String confirmPin) async {
    SafeLogger.info('Setting up security PIN...');
    await apiClient.post<Map<String, dynamic>>(
      '/api/v1/auth/employee/setup-pin',
      body: {
        'pin': pin,
        'confirmPin': confirmPin,
      },
      requiresAuth: true,
    );
  }

  /// Check whether current employee has established a security PIN
  Future<Map<String, dynamic>> checkPinStatus() async {
    return await apiClient.get<Map<String, dynamic>>(
      '/api/v1/auth/employee/pin-status',
      fromJson: (json) => json as Map<String, dynamic>,
      requiresAuth: true,
    );
  }

  /// Revoke active session token on backend and clear local storage
  Future<void> logout() async {
    SafeLogger.info('Logging out employee...');
    try {
      if (_state.isAuthenticated) {
        await apiClient.post<void>(
          '/api/v1/auth/logout',
          requiresAuth: true,
        );
      }
    } catch (e) {
      SafeLogger.warning('Backend logout call returned error (clearing local token regardless): $e');
    } finally {
      await tokenStorage.clearToken();
      _setState(AuthState.unauthenticated());
    }
  }

  /// Transition to expired state when API returns 401 during operation
  Future<void> handleSessionExpired() async {
    SafeLogger.warning('Session expired during active usage. Revoking local state.');
    await tokenStorage.clearToken();
    _setState(AuthState.expired());
  }

  void _setState(AuthState newState) {
    _state = newState;
    notifyListeners();
  }
}
