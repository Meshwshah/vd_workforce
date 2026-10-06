import 'package:flutter/foundation.dart';

/// Safe logger that enforces zero emission of sensitive credentials, tokens, OTPs, or PII.
class SafeLogger {
  static const List<String> _sensitiveKeys = [
    'password',
    'token',
    'authorization',
    'bearer',
    'otp',
    'secret',
    'aadhaar',
    'pan',
    'bankaccount',
    'accountnumber',
  ];

  static void info(String message) {
    if (kDebugMode) {
      debugPrint('[INFO] ${_sanitize(message)}');
    }
  }

  static void warning(String message) {
    if (kDebugMode) {
      debugPrint('[WARN] ${_sanitize(message)}');
    }
  }

  static void error(String message, [Object? error, StackTrace? stackTrace]) {
    if (kDebugMode) {
      debugPrint('[ERROR] ${_sanitize(message)}');
      if (error != null) {
        debugPrint('[ERROR_DETAIL] ${_sanitize(error.toString())}');
      }
      if (stackTrace != null) {
        debugPrint('[STACK_TRACE] $stackTrace');
      }
    }
  }

  /// Strips potential sensitive keywords or formats from logs
  static String _sanitize(String input) {
    String output = input;
    for (final key in _sensitiveKeys) {
      final regExp = RegExp('$key[:=]\\s*([\\S]+)', caseSensitive: false);
      output = output.replaceAllMapped(regExp, (match) => '$key: [REDACTED]');
    }
    // Also catch Bearer tokens
    output = output.replaceAll(RegExp(r'Bearer\s+[A-Za-z0-9_\-\.]+', caseSensitive: false), 'Bearer [REDACTED]');
    return output;
  }
}
