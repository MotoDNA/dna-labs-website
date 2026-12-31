// 현장 데이터를 이 기기 안에 보관한다 (웹: 브라우저 IndexedDB, 앱: 기기 저장소).
import 'dart:convert';

import 'package:hive_ce_flutter/hive_flutter.dart';

import 'models.dart';

class Store {
  static Box<String>? _box;
  static final Map<String, Project> _memory = {};

  /// 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)이면 false. 그때는 창을 닫으면 사라진다.
  static bool get persistent => _box != null;

  static Future<void> open() async {
    try {
      await Hive.initFlutter();
      _box = await Hive.openBox<String>('projects');
    } catch (_) {
      _box = null;
    }
  }

  static List<Project> all() {
    final box = _box;
    if (box == null) return _memory.values.toList();
    final out = <Project>[];
    for (final raw in box.values) {
      try {
        out.add(Project.fromJson(jsonDecode(raw)));
      } catch (_) {/* 읽을 수 없는 기록은 건너뛴다 */}
    }
    return out;
  }

  static Future<bool> put(Project p) async {
    _memory[p.id] = p;
    try {
      await _box?.put(p.id, jsonEncode(p.toJson()));
      return _box != null;
    } catch (_) {
      return false;
    }
  }

  static Future<void> delete(String id) async {
    _memory.remove(id);
    try {
      await _box?.delete(id);
    } catch (_) {}
  }
}
