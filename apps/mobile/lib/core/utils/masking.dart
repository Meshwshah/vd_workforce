/// PII Masking utilities for the mobile app, consistent with statutory guidelines
class MaskingUtils {
  /// Mask Aadhaar: e.g. 123456789012 -> XXXXXXXX9012
  static String maskAadhaar(String? aadhaar) {
    if (aadhaar == null || aadhaar.isEmpty) return '—';
    final clean = aadhaar.replaceAll(RegExp(r'\s+'), '');
    if (clean.length < 4) return 'XXXXXXXX';
    final last4 = clean.substring(clean.length - 4);
    return 'XXXXXXXX$last4';
  }

  /// Mask PAN: e.g. ABCDE1234F -> XXXXXX34F or XXXXXX1234
  static String maskPan(String? pan) {
    if (pan == null || pan.isEmpty) return '—';
    final clean = pan.trim();
    if (clean.length < 4) return 'XXXXXX';
    final last4 = clean.substring(clean.length - 4);
    return 'XXXXXX$last4';
  }

  /// Mask Bank Account: e.g. 123456789012 -> XXXXXXXXXXXX9012
  static String maskBankAccount(String? account) {
    if (account == null || account.isEmpty) return '—';
    final clean = account.trim();
    if (clean.length < 4) return 'XXXXXXXXXXXX';
    final last4 = clean.substring(clean.length - 4);
    return 'XXXXXXXXXXXX$last4';
  }

  /// Mask Phone: e.g. 9876543210 -> ******3210
  static String maskPhone(String? phone) {
    if (phone == null || phone.isEmpty) return '—';
    final clean = phone.replaceAll(RegExp(r'\D'), '');
    if (clean.length < 4) return '******';
    final last4 = clean.substring(clean.length - 4);
    return '******$last4';
  }

  /// Mask UAN: e.g. 100987654321 -> XXXXXXXX4321
  static String maskUan(String? uan) {
    if (uan == null || uan.isEmpty) return '—';
    final clean = uan.replaceAll(RegExp(r'\D'), '');
    if (clean.length < 4) return 'XXXXXXXX';
    final last4 = clean.substring(clean.length - 4);
    return 'XXXXXXXX$last4';
  }
}
