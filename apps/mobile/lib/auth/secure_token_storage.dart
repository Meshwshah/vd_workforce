import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../core/utils/safe_logger.dart';

/// Abstract interface for platform-level secure credential storage.
abstract class SecureTokenStorage {
  Future<void> saveToken(String token);
  Future<String?> readToken();
  Future<void> clearToken();
  Future<bool> hasToken();
}

/// Production implementation backed by FlutterSecureStorage (Keychain on iOS, Keystore/EncryptedSharedPreferences on Android).
class PlatformSecureTokenStorage implements SecureTokenStorage {
  static const String _tokenKey = 'vd_auth_session_token';

  final FlutterSecureStorage _storage;

  PlatformSecureTokenStorage({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(
                resetOnError: true,
              ),
              iOptions: IOSOptions(
                accessibility: KeychainAccessibility.first_unlock,
              ),
            );

  @override
  Future<void> saveToken(String token) async {
    try {
      await _storage.write(key: _tokenKey, value: token);
      SafeLogger.info('Session token securely persisted to platform storage.');
    } catch (e, st) {
      SafeLogger.error('Failed to write session token to secure storage', e, st);
      rethrow;
    }
  }

  @override
  Future<String?> readToken() async {
    try {
      return await _storage.read(key: _tokenKey);
    } catch (e, st) {
      SafeLogger.error('Failed to read session token from secure storage', e, st);
      return null;
    }
  }

  @override
  Future<void> clearToken() async {
    try {
      await _storage.delete(key: _tokenKey);
      SafeLogger.info('Session token removed from platform secure storage.');
    } catch (e, st) {
      SafeLogger.error('Failed to clear session token from secure storage', e, st);
    }
  }

  @override
  Future<bool> hasToken() async {
    try {
      final token = await readToken();
      return token != null && token.isNotEmpty;
    } catch (_) {
      return false;
    }
  }
}

/// In-memory implementation used for automated test suites and isolated mocks.
class InMemorySecureTokenStorage implements SecureTokenStorage {
  String? _token;

  InMemorySecureTokenStorage([this._token]);

  @override
  Future<void> saveToken(String token) async {
    _token = token;
  }

  @override
  Future<String?> readToken() async {
    return _token;
  }

  @override
  Future<void> clearToken() async {
    _token = null;
  }

  @override
  Future<bool> hasToken() async {
    return _token != null && _token!.isNotEmpty;
  }
}
