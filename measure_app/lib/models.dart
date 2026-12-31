// 실측 데이터 모델과 면적 계산.
import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';
import 'dart:ui' show Offset;

const double pyeongM2 = 3.3058; // 1평 = 3.3058 m²
const roomNames = ['거실', '주방', '안방', '방', '욕실', '현관', '베란다', '기타'];
const openingTypes = ['문', '창문', '붙박이장', '기타'];
const buildingTypes = ['아파트', '빌라·주택', '오피스텔', '상가', '사무실', '기타'];

final _rnd = Random();
String uid() =>
    '${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}${_rnd.nextInt(0x7fffffff).toRadixString(36)}';

/// 입력 글자를 숫자로. 쉼표 허용, 숫자가 아니면 0.
double toNum(String s) => double.tryParse(s.replaceAll(',', '').trim()) ?? 0;

/// 3200 → "3,200"
String comma(num v) {
  final neg = v < 0;
  final fixed = v.abs() == v.abs().roundToDouble() ? v.abs().toStringAsFixed(0) : v.abs().toString();
  final parts = fixed.split('.');
  final b = StringBuffer();
  for (var i = 0; i < parts[0].length; i++) {
    if (i > 0 && (parts[0].length - i) % 3 == 0) b.write(',');
    b.write(parts[0][i]);
  }
  return '${neg ? '-' : ''}$b${parts.length > 1 ? '.${parts[1]}' : ''}';
}

/// mm 값 표시. 비어 있으면 "–".
String mm(String s) => toNum(s) > 0 ? comma(toNum(s)) : '–';

/// 면적·길이 표시 (소수 둘째 자리). 0이면 "–".
String f2(double v) => v > 0 ? v.toStringAsFixed(2) : '–';

String today() {
  final d = DateTime.now();
  return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
}

class Opening {
  Opening({String? id, this.type = '문', this.w = '', this.h = '', this.qty = '1'}) : id = id ?? uid();
  final String id;
  String type, w, h, qty;

  double get count => qty.trim().isEmpty ? 1 : toNum(qty);
  double get area => toNum(w) * toNum(h) * count / 1e6;

  Map<String, dynamic> toJson() => {'id': id, 'type': type, 'w': w, 'h': h, 'qty': qty};
  factory Opening.fromJson(Map j) =>
      Opening(id: j['id'], type: j['type'] ?? '문', w: j['w'] ?? '', h: j['h'] ?? '', qty: j['qty'] ?? '1');
}

class Extra {
  Extra({String? id, this.label = '', this.value = ''}) : id = id ?? uid();
  final String id;
  String label, value;

  Map<String, dynamic> toJson() => {'id': id, 'label': label, 'value': value};
  factory Extra.fromJson(Map j) => Extra(id: j['id'], label: j['label'] ?? '', value: j['value'] ?? '');
}

class Photo {
  Photo({String? id, required this.bytes, this.caption = ''}) : id = id ?? uid();
  final String id;
  final Uint8List bytes;
  String caption;

  Map<String, dynamic> toJson() => {'id': id, 'caption': caption, 'data': base64Encode(bytes)};
  factory Photo.fromJson(Map j) =>
      Photo(id: j['id'], caption: j['caption'] ?? '', bytes: base64Decode(j['data'] ?? ''));
}

/// 도면 항목. 좌표는 0~1000 정사각형 기준.
/// line: pts[0]→pts[1] · pen: pts 전체 · text: pts[0] 위치에 [text]를 [rot] 각도로.
class SketchItem {
  SketchItem(this.type, this.pts, {String? id, this.text = '', this.rot = 0, this.of}) : id = id ?? uid();
  final String id;
  final String type;
  final List<Offset> pts;
  String text;
  double rot;
  String? of; // 이 글자가 어느 선의 치수인지

  Map<String, dynamic> toJson() => {
        'id': id,
        't': type,
        'p': [for (final o in pts) ...[o.dx.round(), o.dy.round()]],
        if (text.isNotEmpty) 's': text,
        if (rot != 0) 'r': rot,
        if (of != null) 'of': of,
      };
  factory SketchItem.fromJson(Map j) {
    final p = (j['p'] as List).cast<num>();
    return SketchItem(
      j['t'],
      [for (var i = 0; i + 1 < p.length; i += 2) Offset(p[i].toDouble(), p[i + 1].toDouble())],
      id: j['id'],
      text: j['s'] ?? '',
      rot: (j['r'] ?? 0).toDouble(),
      of: j['of'],
    );
  }
}

class Room {
  Room({String? id, this.name = '', this.w = '', this.d = '', this.h = '', this.memo = ''}) : id = id ?? uid();
  final String id;
  String name, w, d, h, memo;
  List<Opening> openings = [];
  List<Extra> extras = [];
  List<SketchItem> sketch = [];
  List<Photo> photos = [];

  String get title => name.trim().isEmpty ? '이름 없는 공간' : name;
  double get floor => toNum(w) * toNum(d) / 1e6; // 바닥 m²
  double get pyeong => floor / pyeongM2;
  double get perimeter => (toNum(w) + toNum(d)) * 2 / 1000; // 둘레 m
  double get openingArea => openings.fold(0.0, (s, o) => s + o.area);
  double get wall => max(0, perimeter * toNum(h) / 1000 - openingArea); // 문·창 제외 벽 m²

  String get summary {
    if (toNum(w) == 0 && toNum(d) == 0) return '치수를 입력하세요';
    final base = '${mm(w)} × ${mm(d)}';
    return floor > 0 ? '$base · ${floor.toStringAsFixed(2)}m² (${pyeong.toStringAsFixed(2)}평)' : base;
  }

  Map<String, dynamic> toJson() => {
        'id': id, 'name': name, 'w': w, 'd': d, 'h': h, 'memo': memo,
        'openings': [for (final o in openings) o.toJson()],
        'extras': [for (final x in extras) x.toJson()],
        'sketch': [for (final s in sketch) s.toJson()],
        'photos': [for (final p in photos) p.toJson()],
      };
  factory Room.fromJson(Map j) => Room(
        id: j['id'], name: j['name'] ?? '', w: j['w'] ?? '', d: j['d'] ?? '', h: j['h'] ?? '', memo: j['memo'] ?? '')
    ..openings = [for (final o in j['openings'] ?? []) Opening.fromJson(o)]
    ..extras = [for (final x in j['extras'] ?? []) Extra.fromJson(x)]
    ..sketch = [for (final s in j['sketch'] ?? []) SketchItem.fromJson(s)]
    ..photos = [for (final p in j['photos'] ?? []) Photo.fromJson(p)];
}

class Project {
  Project({String? id, String? date})
      : id = id ?? uid(),
        date = date ?? today();
  final String id;
  String name = '', client = '', phone = '', address = '', date, btype = '', staff = '', company = '', memo = '';
  List<Room> rooms = [];
  int updated = DateTime.now().millisecondsSinceEpoch;

  String get title => name.trim().isEmpty ? '이름 없는 현장' : name;
  double get floor => rooms.fold(0.0, (s, r) => s + r.floor);
  double get pyeong => floor / pyeongM2;
  double get wall => rooms.fold(0.0, (s, r) => s + r.wall);

  Map<String, dynamic> toJson() => {
        'id': id, 'name': name, 'client': client, 'phone': phone, 'address': address, 'date': date,
        'btype': btype, 'staff': staff, 'company': company, 'memo': memo, 'updated': updated,
        'rooms': [for (final r in rooms) r.toJson()],
      };
  factory Project.fromJson(Map j) => Project(id: j['id'], date: j['date'] ?? '')
    ..name = j['name'] ?? ''
    ..client = j['client'] ?? ''
    ..phone = j['phone'] ?? ''
    ..address = j['address'] ?? ''
    ..btype = j['btype'] ?? ''
    ..staff = j['staff'] ?? ''
    ..company = j['company'] ?? ''
    ..memo = j['memo'] ?? ''
    ..updated = j['updated'] ?? 0
    ..rooms = [for (final r in j['rooms'] ?? []) Room.fromJson(r)];
}
