// 도면: 그리는 함수(화면·PDF 공용)와 손으로 그리는 편집 화면.
import 'dart:math';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';

import 'models.dart';
import 'theme.dart';

const double _logical = 1000; // 도면 좌표계 한 변

/// [items]를 [size] 정사각형 안에 그린다. [extra]는 그리는 중인 선.
void paintSketch(Canvas canvas, Size size, List<SketchItem> items, {SketchItem? extra}) {
  final k = size.width / _logical;
  canvas.save();
  canvas.scale(k);
  canvas.drawRect(const Rect.fromLTWH(0, 0, _logical, _logical), Paint()..color = Colors.white);
  final thin = Paint()..color = const Color(0xFFECEEF2)..strokeWidth = 1;
  final thick = Paint()..color = const Color(0xFFD3D7DE)..strokeWidth = 1;
  for (double i = 0; i <= _logical; i += 50) {
    final p = i % 250 == 0 ? thick : thin;
    canvas.drawLine(Offset(i, 0), Offset(i, _logical), p);
    canvas.drawLine(Offset(0, i), Offset(_logical, i), p);
  }
  final stroke = Paint()
    ..color = ink
    ..style = PaintingStyle.stroke
    ..strokeCap = StrokeCap.round
    ..strokeJoin = StrokeJoin.round;
  for (final it in [...items, ?extra]) {
    switch (it.type) {
      case 'line':
        canvas.drawLine(it.pts[0], it.pts[1], stroke..strokeWidth = 6);
      case 'pen':
        if (it.pts.length == 1) {
          canvas.drawCircle(it.pts[0], 2.5, Paint()..color = ink);
        } else {
          final path = Path()..moveTo(it.pts[0].dx, it.pts[0].dy);
          for (final p in it.pts.skip(1)) {
            path.lineTo(p.dx, p.dy);
          }
          canvas.drawPath(path, stroke..strokeWidth = 4);
        }
      case 'text':
        final tp = TextPainter(
          text: TextSpan(
            text: it.text,
            style: const TextStyle(
                fontFamily: 'Pretendard', fontSize: 36, fontWeight: FontWeight.w700, color: dimBlue, height: 1.1),
          ),
          textDirection: TextDirection.ltr,
        )..layout();
        canvas.save();
        canvas.translate(it.pts[0].dx, it.pts[0].dy);
        canvas.rotate(it.rot);
        canvas.drawRect(
          Rect.fromCenter(center: Offset.zero, width: tp.width + 12, height: tp.height + 6),
          Paint()..color = const Color(0xE0FFFFFF),
        );
        tp.paint(canvas, Offset(-tp.width / 2, -tp.height / 2));
        canvas.restore();
    }
  }
  canvas.restore();
}

/// PDF에 넣을 도면 그림(PNG).
Future<Uint8List> sketchPng(List<SketchItem> items, {int px = 900}) async {
  final rec = ui.PictureRecorder();
  final canvas = Canvas(rec);
  final size = Size.square(px.toDouble());
  paintSketch(canvas, size, items);
  canvas.drawRect(
    (Offset.zero & size).deflate(1),
    Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2
      ..color = const Color(0xFFBDBDBD),
  );
  final img = await rec.endRecording().toImage(px, px);
  final data = await img.toByteData(format: ui.ImageByteFormat.png);
  return data!.buffer.asUint8List();
}

class SketchPainter extends CustomPainter {
  SketchPainter(this.items, {this.extra, this.tick = 0});
  final List<SketchItem> items;
  final SketchItem? extra;
  final int tick; // 내용이 바뀔 때마다 올려서 다시 그리게 한다

  @override
  void paint(Canvas canvas, Size size) => paintSketch(canvas, size, items, extra: extra);

  @override
  bool shouldRepaint(SketchPainter old) => old.tick != tick || old.extra != extra;
}

/// 방 카드에 보이는 작은 도면.
class SketchPreview extends StatelessWidget {
  const SketchPreview(this.items, {super.key});
  final List<SketchItem> items;

  @override
  Widget build(BuildContext context) => AspectRatio(
        aspectRatio: 1,
        child: DecoratedBox(
          decoration: BoxDecoration(border: Border.all(color: lineColor, width: 1.5)),
          position: DecorationPosition.foreground,
          child: CustomPaint(painter: SketchPainter(items, tick: Object.hashAll(items.map((e) => e.id)))),
        ),
      );
}

enum _Tool { line, pen, text, erase }

const _hints = {
  _Tool.line: '직선: 손가락으로 끌어 벽을 그리면 길이(mm)를 물어봅니다',
  _Tool.pen: '펜: 자유롭게 그립니다',
  _Tool.text: '글자: 넣을 자리를 누르세요',
  _Tool.erase: '지우개: 지울 선이나 글자를 누르세요',
};

/// 도면 편집 화면. 닫으면 [room].sketch가 바뀌어 있다.
class SketchPage extends StatefulWidget {
  const SketchPage({super.key, required this.room, required this.onChanged});
  final Room room;
  final VoidCallback onChanged;

  @override
  State<SketchPage> createState() => _SketchPageState();
}

class _SketchPageState extends State<SketchPage> {
  _Tool tool = _Tool.line;
  SketchItem? cur;
  Offset? start;
  int tick = 0;
  double side = 300;

  List<SketchItem> get items => widget.room.sketch;

  void changed() {
    setState(() => tick++);
    widget.onChanged();
  }

  Offset toLogical(Offset local) => Offset(
        (local.dx / side * _logical).clamp(0, _logical),
        (local.dy / side * _logical).clamp(0, _logical),
      );

  /// 가까운 선 끝점이 있으면 그 점에 붙인다 (모서리가 깔끔하게 닫히도록).
  Offset snapEnd(Offset p) {
    Offset? best;
    double bd = 26;
    for (final it in items.where((e) => e.type == 'line')) {
      for (final q in it.pts) {
        final d = (q - p).distance;
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
    }
    return best ?? p;
  }

  static double segDist(Offset p, Offset a, Offset b) {
    final d = b - a;
    final l2 = d.dx * d.dx + d.dy * d.dy;
    final t = l2 == 0 ? 0.0 : (((p.dx - a.dx) * d.dx + (p.dy - a.dy) * d.dy) / l2).clamp(0.0, 1.0);
    return (p - (a + d * t)).distance;
  }

  void eraseAt(Offset p) {
    int bi = -1;
    double bd = 40;
    for (var i = 0; i < items.length; i++) {
      final it = items[i];
      double d = double.infinity;
      if (it.type == 'text') {
        d = (it.pts[0] - p).distance - 30;
      } else {
        for (var j = 0; j < it.pts.length; j++) {
          d = min(d, segDist(p, it.pts[j], it.pts[min(j + 1, it.pts.length - 1)]));
        }
      }
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    if (bi < 0) return;
    final gone = items.removeAt(bi);
    if (gone.type == 'line') items.removeWhere((e) => e.of == gone.id);
    changed();
  }

  Future<void> onDown(Offset local) async {
    if (start != null) return;
    final p = toLogical(local);
    switch (tool) {
      case _Tool.erase:
        eraseAt(p);
      case _Tool.text:
        final s = await askText(context, title: '넣을 글자', hint: '예: 2400, 창문, 분전함', ok: '넣기');
        if (s != null && s.isNotEmpty) {
          items.add(SketchItem('text', [p], text: s));
          changed();
        }
      case _Tool.line:
        final a = snapEnd(p);
        setState(() {
          start = a;
          cur = SketchItem('line', [a, a]);
        });
      case _Tool.pen:
        setState(() {
          start = p;
          cur = SketchItem('pen', [p]);
        });
    }
  }

  void onMove(Offset local) {
    final s = start, c = cur;
    if (s == null || c == null) return;
    var p = toLogical(local);
    if (c.type == 'pen') {
      if ((p - c.pts.last).distance > 4) setState(() => c.pts.add(p));
      return;
    }
    // 수평·수직에 가까우면 반듯하게 맞춘다.
    final dx = (p.dx - s.dx).abs(), dy = (p.dy - s.dy).abs();
    if (dx < dy * 0.14) {
      p = Offset(s.dx, p.dy);
    } else if (dy < dx * 0.14) {
      p = Offset(p.dx, s.dy);
    }
    final q = snapEnd(p);
    if (q != s) p = q;
    setState(() => cur = SketchItem('line', [s, p]));
  }

  Future<void> onUp() async {
    final c = cur;
    if (start == null || c == null) return;
    setState(() {
      start = null;
      cur = null;
    });
    if (c.type == 'pen') {
      items.add(c);
      changed();
      return;
    }
    final a = c.pts[0], b = c.pts[1];
    if ((b - a).distance < 18) return;
    items.add(c);
    changed();
    final s = await askText(context,
        title: '이 선의 길이 (mm)', message: '숫자를 넣으면 선 옆에 표시됩니다.', hint: '예: 3200', number: true, ok: '넣기', cancel: '건너뛰기');
    if (s == null || s.isEmpty || !items.contains(c)) return;
    var ang = atan2(b.dy - a.dy, b.dx - a.dx);
    if (ang > pi / 2 + 1e-6 || ang <= -pi / 2 + 1e-6) ang += ang > 0 ? -pi : pi; // 글자가 뒤집히지 않게
    final mid = (a + b) / 2;
    items.add(SketchItem('text', [mid + Offset(sin(ang), -cos(ang)) * 36],
        text: toNum(s) > 0 ? comma(toNum(s)) : s, rot: ang, of: c.id));
    changed();
  }

  void autoRect() {
    final w = toNum(widget.room.w), d = toNum(widget.room.d);
    if (w == 0 || d == 0) {
      showToast(context, '가로·세로 치수를 먼저 입력하세요');
      return;
    }
    final k = 640 / max(w, d);
    final x0 = (_logical - w * k) / 2, y0 = (_logical - d * k) / 2 + 20;
    final x1 = x0 + w * k, y1 = y0 + d * k;
    SketchItem ln(Offset a, Offset b) => SketchItem('line', [a, b]);
    items.addAll([
      ln(Offset(x0, y0), Offset(x1, y0)),
      ln(Offset(x1, y0), Offset(x1, y1)),
      ln(Offset(x1, y1), Offset(x0, y1)),
      ln(Offset(x0, y1), Offset(x0, y0)),
      SketchItem('text', [Offset((x0 + x1) / 2, y0 - 36)], text: comma(w)),
      SketchItem('text', [Offset(x0 - 36, (y0 + y1) / 2)], text: comma(d), rot: -pi / 2),
    ]);
    changed();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: paper,
      appBar: AppBar(
        title: Text('도면 · ${widget.room.title}'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 10),
            child: FilledButton(onPressed: () => Navigator.pop(context), child: const Text('완료')),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: LayoutBuilder(builder: (context, box) {
                side = max(200, min(box.maxWidth - 20, box.maxHeight - 44)).floorToDouble();
                return Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Container(
                      width: side,
                      height: side,
                      foregroundDecoration: BoxDecoration(border: Border.all(color: ink, width: 1.5)),
                      child: Listener(
                        behavior: HitTestBehavior.opaque,
                        onPointerDown: (e) => onDown(e.localPosition),
                        onPointerMove: (e) => onMove(e.localPosition),
                        onPointerUp: (_) => onUp(),
                        onPointerCancel: (_) => onUp(),
                        child: CustomPaint(
                          size: Size.square(side),
                          painter: SketchPainter(items, extra: cur, tick: tick),
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(_hints[tool]!,
                        textAlign: TextAlign.center, style: const TextStyle(fontSize: 13, color: muted)),
                  ],
                );
              }),
            ),
            Container(
              decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: lineColor))),
              padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
              child: Column(
                children: [
                  Row(children: [
                    for (final (t, label) in const [
                      (_Tool.line, '직선'),
                      (_Tool.pen, '펜'),
                      (_Tool.text, '글자'),
                      (_Tool.erase, '지우개'),
                    ])
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 3),
                          child: _ToolButton(label, selected: tool == t, onTap: () => setState(() => tool = t)),
                        ),
                      ),
                  ]),
                  const SizedBox(height: 8),
                  Row(children: [
                    for (final (label, fn) in [
                      ('되돌리기', () {
                        if (items.isNotEmpty) {
                          items.removeLast();
                          changed();
                        }
                      }),
                      ('사각형 자동', autoRect),
                      ('모두 지우기', () async {
                        if (items.isEmpty) return;
                        if (await confirm(context, title: '도면을 모두 지울까요?', ok: '모두 지우기')) {
                          items.clear();
                          changed();
                        }
                      }),
                    ])
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 3),
                          child: _ToolButton(label, onTap: fn),
                        ),
                      ),
                  ]),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ToolButton extends StatelessWidget {
  const _ToolButton(this.label, {this.selected = false, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        selected: selected,
        child: Material(
          color: selected ? ink : Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
            side: BorderSide(color: selected ? ink : lineColor, width: 1.5),
          ),
          child: InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: onTap,
            child: SizedBox(
              height: 46,
              child: Center(
                child: Text(label,
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: selected ? Colors.white : ink)),
              ),
            ),
          ),
        ),
      );
}
