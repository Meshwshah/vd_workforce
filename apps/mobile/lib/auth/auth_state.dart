import 'auth_models.dart';

/// Explicit authentication lifecycle states for the mobile client.
enum AuthStatus {
  uninitialized,
  unauthenticated,
  authenticated,
  expired,
}

class AuthState {
  final AuthStatus status;
  final AuthUser? user;
  final String? token;
  final String? errorMessage;

  const AuthState({
    required this.status,
    this.user,
    this.token,
    this.errorMessage,
  });

  bool get isUninitialized => status == AuthStatus.uninitialized;
  bool get isUnauthenticated => status == AuthStatus.unauthenticated;
  bool get isAuthenticated => status == AuthStatus.authenticated;
  bool get isExpired => status == AuthStatus.expired;

  factory AuthState.uninitialized() => const AuthState(status: AuthStatus.uninitialized);

  factory AuthState.unauthenticated({String? message}) => AuthState(
        status: AuthStatus.unauthenticated,
        errorMessage: message,
      );

  factory AuthState.authenticated({
    required AuthUser user,
    required String token,
  }) =>
      AuthState(
        status: AuthStatus.authenticated,
        user: user,
        token: token,
      );

  factory AuthState.expired({String? message}) => AuthState(
        status: AuthStatus.expired,
        errorMessage: message ?? 'Your session has expired. Please log in again.',
      );
}
