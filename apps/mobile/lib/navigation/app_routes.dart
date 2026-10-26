/// Central route constants for the VD Workforce Employee App.
class AppRoutes {
  static const String initial = '/';
  static const String login = '/login';
  static const String otpVerify = '/otp-verify';
  static const String home = '/home';
  static const String attendance = '/attendance';
  static const String leave = '/leave';
  static const String payslips = '/payslips';
  static const String compliance = '/compliance';
  static const String announcements = '/announcements';
  static const String training = '/training';
  static const String profile = '/profile';
  static const String pinSetup = '/pin-setup';

  /// List of valid mobile routes for employees
  static const Set<String> validRoutes = {
    initial,
    login,
    otpVerify,
    pinSetup,
    home,
    attendance,
    leave,
    payslips,
    compliance,
    announcements,
    training,
    profile,
  };
}
