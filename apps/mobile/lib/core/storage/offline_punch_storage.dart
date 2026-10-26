import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../models/offline_punch.dart';

abstract class OfflinePunchStorage {
  Future<void> savePunch(OfflinePunch punch);
  Future<List<OfflinePunch>> getPendingPunches();
  Future<List<OfflinePunch>> getAllPunches();
  Future<void> markPunchSynced(String id);
  Future<void> markPunchFailed(String id, String error);
  Future<void> clearSynced();
  Future<int> getPendingCount();
}

class SecureOfflinePunchStorage implements OfflinePunchStorage {
  static const String _storageKey = 'vd_offline_punches_queue';
  final FlutterSecureStorage _storage;

  SecureOfflinePunchStorage({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  Future<List<OfflinePunch>> _readList() async {
    final raw = await _storage.read(key: _storageKey);
    if (raw == null || raw.isEmpty) return [];
    try {
      final list = jsonDecode(raw) as List<dynamic>;
      return list.map((item) => OfflinePunch.fromJson(item as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> _writeList(List<OfflinePunch> punches) async {
    final raw = jsonEncode(punches.map((p) => p.toJson()).toList());
    await _storage.write(key: _storageKey, value: raw);
  }

  @override
  Future<void> savePunch(OfflinePunch punch) async {
    final list = await _readList();
    list.add(punch);
    await _writeList(list);
  }

  @override
  Future<List<OfflinePunch>> getPendingPunches() async {
    final list = await _readList();
    return list.where((p) => p.syncStatus == 'PENDING' || p.syncStatus == 'FAILED').toList();
  }

  @override
  Future<List<OfflinePunch>> getAllPunches() async {
    return await _readList();
  }

  @override
  Future<void> markPunchSynced(String id) async {
    final list = await _readList();
    final updated = list.map((p) => p.id == id ? p.copyWith(syncStatus: 'SYNCED') : p).toList();
    await _writeList(updated);
  }

  @override
  Future<void> markPunchFailed(String id, String error) async {
    final list = await _readList();
    final updated = list
        .map((p) => p.id == id ? p.copyWith(syncStatus: 'FAILED', errorMessage: error) : p)
        .toList();
    await _writeList(updated);
  }

  @override
  Future<void> clearSynced() async {
    final list = await _readList();
    final remaining = list.where((p) => p.syncStatus != 'SYNCED').toList();
    await _writeList(remaining);
  }

  @override
  Future<int> getPendingCount() async {
    final pending = await getPendingPunches();
    return pending.length;
  }
}

class InMemoryOfflinePunchStorage implements OfflinePunchStorage {
  final List<OfflinePunch> _punches = [];

  InMemoryOfflinePunchStorage([List<OfflinePunch>? initial]) {
    if (initial != null) {
      _punches.addAll(initial);
    }
  }

  @override
  Future<void> savePunch(OfflinePunch punch) async {
    _punches.add(punch);
  }

  @override
  Future<List<OfflinePunch>> getPendingPunches() async {
    return _punches.where((p) => p.syncStatus == 'PENDING' || p.syncStatus == 'FAILED').toList();
  }

  @override
  Future<List<OfflinePunch>> getAllPunches() async {
    return List.unmodifiable(_punches);
  }

  @override
  Future<void> markPunchSynced(String id) async {
    final index = _punches.indexWhere((p) => p.id == id);
    if (index != -1) {
      _punches[index] = _punches[index].copyWith(syncStatus: 'SYNCED');
    }
  }

  @override
  Future<void> markPunchFailed(String id, String error) async {
    final index = _punches.indexWhere((p) => p.id == id);
    if (index != -1) {
      _punches[index] = _punches[index].copyWith(syncStatus: 'FAILED', errorMessage: error);
    }
  }

  @override
  Future<void> clearSynced() async {
    _punches.removeWhere((p) => p.syncStatus == 'SYNCED');
  }

  @override
  Future<int> getPendingCount() async {
    return _punches.where((p) => p.syncStatus == 'PENDING' || p.syncStatus == 'FAILED').length;
  }
}
