import 'package:flutter/material.dart';
import '../../auth/auth_controller.dart';
import '../../core/network/network_state.dart';
import '../attendance/attendance_screen.dart';
import '../home/home_screen.dart';
import '../payslips/payslips_screen.dart';
import '../profile/profile_screen.dart';

class EmployeeShell extends StatefulWidget {
  final AuthController authController;
  final NetworkStateController? networkState;

  const EmployeeShell({
    super.key,
    required this.authController,
    this.networkState,
  });

  @override
  State<EmployeeShell> createState() => _EmployeeShellState();
}

class _EmployeeShellState extends State<EmployeeShell> {
  int _currentIndex = 0;

  @override
  Widget build(BuildContext context) {
    final screens = [
      HomeScreen(
        authController: widget.authController,
        networkState: widget.networkState,
      ),
      AttendanceScreen(
        apiClient: widget.authController.apiClient,
      ),
      PayslipsScreen(
        apiClient: widget.authController.apiClient,
      ),
      ProfileScreen(authController: widget.authController),
    ];

    return Scaffold(
      body: IndexedStack(
        index: _currentIndex,
        children: screens,
      ),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _currentIndex,
        onTap: (index) => setState(() => _currentIndex = index),
        items: const [
          BottomNavigationBarItem(
            icon: Icon(Icons.home_outlined),
            activeIcon: Icon(Icons.home_rounded),
            label: 'Home',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.fingerprint_outlined),
            activeIcon: Icon(Icons.fingerprint_rounded),
            label: 'Attendance',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.receipt_long_outlined),
            activeIcon: Icon(Icons.receipt_long_rounded),
            label: 'Payslips',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.person_outline_rounded),
            activeIcon: Icon(Icons.person_rounded),
            label: 'Profile',
          ),
        ],
      ),
    );
  }
}
