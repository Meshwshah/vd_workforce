/// Represents the safe user entity returned by the Cloudflare Workers authentication backend.
class AuthUser {
  final String id;
  final String roleId;
  final String? roleName;
  final String? employeeId;
  final String? email;
  final String? phone;
  final String status;
  final String? lastLoginAt;
  final String createdAt;
  final List<String> permissions;

  const AuthUser({
    required this.id,
    required this.roleId,
    this.roleName,
    this.employeeId,
    this.email,
    this.phone,
    required this.status,
    this.lastLoginAt,
    required this.createdAt,
    this.permissions = const [],
  });

  bool get isEmployee =>
      roleId.toUpperCase().contains('EMPLOYEE') ||
      (roleName != null && roleName!.toUpperCase().contains('EMPLOYEE'));

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      id: json['id'] as String,
      roleId: json['roleId'] as String? ?? json['role_id'] as String? ?? '',
      roleName: json['roleName'] as String? ?? json['role_name'] as String?,
      employeeId: json['employeeId'] as String? ?? json['employee_id'] as String?,
      email: json['email'] as String?,
      phone: json['phone'] as String?,
      status: json['status'] as String? ?? 'ACTIVE',
      lastLoginAt: json['lastLoginAt'] as String? ?? json['last_login_at'] as String?,
      createdAt: json['createdAt'] as String? ?? json['created_at'] as String? ?? '',
      permissions: (json['permissions'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? const [],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'roleId': roleId,
      'roleName': roleName,
      'employeeId': employeeId,
      'email': email,
      'phone': phone,
      'status': status,
      'lastLoginAt': lastLoginAt,
      'createdAt': createdAt,
      'permissions': permissions,
    };
  }
}
