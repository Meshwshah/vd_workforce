import 'package:flutter/foundation.dart';

/// Network connectivity states for the mobile application.
enum NetworkStatus {
  online,
  offline,
  reconnecting,
}

/// Network state manager tracking current device connectivity.
class NetworkStateController extends ValueNotifier<NetworkStatus> {
  NetworkStateController([super.initialState = NetworkStatus.online]);

  bool get isOnline => value == NetworkStatus.online;
  bool get isOffline => value == NetworkStatus.offline;
  bool get isReconnecting => value == NetworkStatus.reconnecting;

  void setOnline() {
    if (value != NetworkStatus.online) {
      value = NetworkStatus.online;
    }
  }

  void setOffline() {
    if (value != NetworkStatus.offline) {
      value = NetworkStatus.offline;
    }
  }

  void setReconnecting() {
    if (value != NetworkStatus.reconnecting) {
      value = NetworkStatus.reconnecting;
    }
  }
}
