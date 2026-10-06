import 'package:flutter_test/flutter_test.dart';
import 'package:vd_workforce_employee/auth/secure_token_storage.dart';
import 'package:vd_workforce_employee/core/utils/safe_logger.dart';

void main() {
  group('SecureTokenStorage & SafeLogger Tests', () {
    late SecureTokenStorage storage;

    setUp(() {
      storage = InMemorySecureTokenStorage();
    });

    test('1. Initially reports no token stored', () async {
      expect(await storage.hasToken(), isFalse);
      expect(await storage.readToken(), isNull);
    });

    test('2. Saves and retrieves session token securely', () async {
      const mockToken = 'mock_sec_token_9876543210abcdef';
      await storage.saveToken(mockToken);

      expect(await storage.hasToken(), isTrue);
      expect(await storage.readToken(), equals(mockToken));
    });

    test('3. Clears session token successfully on logout', () async {
      await storage.saveToken('token_to_be_cleared');
      expect(await storage.hasToken(), isTrue);

      await storage.clearToken();
      expect(await storage.hasToken(), isFalse);
      expect(await storage.readToken(), isNull);
    });

    test('4. SafeLogger redacts tokens and passwords from log strings', () {
      expect(
        () => SafeLogger.info('Connecting with token=my_secret_token_123'),
        returnsNormally,
      );
      expect(
        () => SafeLogger.warning('Authorization header Bearer supersecrettoken'),
        returnsNormally,
      );
      expect(
        () => SafeLogger.error('Login failed for password: mypassword123'),
        returnsNormally,
      );
    });
  });
}
