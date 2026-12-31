// 현장 한 곳의 입력 화면: 현장 정보, 공간별 치수·개구부·도면·사진, PDF 저장.
import 'dart:async';

import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:printing/printing.dart';

import 'models.dart';
import 'pdf_export.dart';
import 'sketch.dart';
import 'store.dart';
import 'theme.dart';

const _tab = [FontFeature.tabularFigures()];

class ProjectPage extends StatefulWidget {
  const ProjectPage({super.key, required this.project, this.isNew = false});
  final Project project;
  final bool isNew;

  @override
  State<ProjectPage> createState() => _ProjectPageState();
}

class _ProjectPageState extends State<ProjectPage> {
  Project get p => widget.project;
  final open = <String>{}; // 펼쳐진 공간
  // 새로 추가한 줄로 커서를 옮긴다. 다른 칸에 커서가 있어도 옮겨가도록 전용 FocusNode를 쓴다.
  String? focusKey;
  FocusNode? focusNode;
  bool focusPending = false;

  void focusOn(String key) {
    final old = focusNode;
    if (old != null) WidgetsBinding.instance.addPostFrameCallback((_) => old.dispose());
    focusKey = key;
    focusNode = FocusNode();
    focusPending = true;
  }
  Timer? saveTimer;
  String saved = '';
  bool busy = false;

  @override
  void initState() {
    super.initState();
    if (widget.isNew) focusOn('p.name');
  }

  @override
  void dispose() {
    if (saveTimer?.isActive ?? false) {
      saveTimer!.cancel();
      Store.put(p);
    }
    focusNode?.dispose();
    super.dispose();
  }

  /// 값이 바뀔 때마다 부른다. 화면을 갱신하고 잠시 뒤 자동 저장.
  void touch([VoidCallback? fn]) {
    setState(() {
      fn?.call();
      p.updated = DateTime.now().millisecondsSinceEpoch;
      saved = '저장 중…';
    });
    saveTimer?.cancel();
    saveTimer = Timer(const Duration(milliseconds: 500), flush);
  }

  Future<void> flush() async {
    saveTimer?.cancel();
    final ok = await Store.put(p);
    if (mounted) setState(() => saved = ok ? '자동 저장됨' : '임시 보관 중');
  }

  // ── 입력 칸 ──
  Widget input(String id, String value, ValueChanged<String> onChanged,
      {String? hint, bool number = false, bool phone = false, bool big = false, bool right = false, int maxLines = 1}) {
    final compact = right && !big; // 표 안의 좁은 숫자 칸
    final target = focusKey == id;
    if (target && focusPending) {
      focusPending = false;
      final node = focusNode!;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && focusNode == node) node.requestFocus();
      });
    }
    return TextFormField(
      key: ValueKey(id),
      initialValue: value,
      focusNode: target ? focusNode : null,
      maxLines: maxLines,
      minLines: maxLines > 1 ? 3 : 1,
      keyboardType: number
          ? const TextInputType.numberWithOptions(decimal: true)
          : phone
              ? TextInputType.phone
              : maxLines > 1
                  ? TextInputType.multiline
                  : TextInputType.text,
      textAlign: right || big ? TextAlign.right : TextAlign.left,
      style: big
          ? const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, fontFeatures: _tab, letterSpacing: -.2)
          : TextStyle(fontSize: compact ? 16 : 17, fontWeight: right ? FontWeight.w700 : FontWeight.w400, fontFeatures: _tab),
      decoration: InputDecoration(
        hintText: hint,
        contentPadding: compact ? const EdgeInsets.symmetric(horizontal: 7, vertical: 14) : null,
      ),
      onChanged: (v) => touch(() => onChanged(v)),
    );
  }

  Widget labeled(String label, Widget child) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: muted)),
          const SizedBox(height: 4),
          child,
        ],
      );

  Widget pair(Widget a, Widget b) => Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [Expanded(child: a), const SizedBox(width: 10), Expanded(child: b)],
      );

  Widget sectionTitle(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(2, 22, 2, 8),
        child: Text(t, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: muted, letterSpacing: .5)),
      );

  Widget sub(String t, [String? note]) => Padding(
        padding: const EdgeInsets.only(top: 18, bottom: 8),
        child: Row(children: [
          Text(t, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: muted)),
          const Spacer(),
          if (note != null) Text(note, style: const TextStyle(fontSize: 13, color: muted)),
        ]),
      );

  Widget card(Widget child, {EdgeInsets padding = const EdgeInsets.all(14)}) => Container(
        decoration: BoxDecoration(
            color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: lineColor)),
        clipBehavior: Clip.antiAlias,
        padding: padding,
        child: child,
      );

  Widget removeButton(String label, VoidCallback onTap) => IconButton(
        onPressed: onTap,
        tooltip: label,
        icon: const Icon(Icons.close, size: 20, color: muted),
        constraints: const BoxConstraints.tightFor(width: 36, height: 46),
        padding: EdgeInsets.zero,
      );

  // ── 현장 정보 ──
  Widget infoCard() => card(Column(children: [
        labeled('현장명', input('p.name', p.name, (v) => p.name = v, hint: '예: 래미안 101동 1203호')),
        const SizedBox(height: 10),
        pair(labeled('고객명', input('p.client', p.client, (v) => p.client = v)),
            labeled('연락처', input('p.phone', p.phone, (v) => p.phone = v, phone: true))),
        const SizedBox(height: 10),
        labeled('주소', input('p.address', p.address, (v) => p.address = v)),
        const SizedBox(height: 10),
        pair(
          labeled(
            '실측일',
            InkWell(
              borderRadius: BorderRadius.circular(10),
              onTap: pickDate,
              child: InputDecorator(
                decoration: const InputDecoration(),
                child: Text(p.date.isEmpty ? '날짜 선택' : p.date, style: const TextStyle(fontSize: 17, fontFeatures: _tab)),
              ),
            ),
          ),
          labeled(
            '건물 유형',
            DropdownButtonFormField<String>(
              initialValue: p.btype.isEmpty ? null : p.btype,
              hint: const Text('선택'),
              isExpanded: true,
              style: const TextStyle(fontFamily: 'Pretendard', fontSize: 17, color: ink),
              items: [for (final t in buildingTypes) DropdownMenuItem(value: t, child: Text(t))],
              onChanged: (v) => touch(() => p.btype = v ?? ''),
            ),
          ),
        ),
        const SizedBox(height: 10),
        pair(labeled('실측 담당자', input('p.staff', p.staff, (v) => p.staff = v)),
            labeled('업체명', input('p.company', p.company, (v) => p.company = v))),
        const SizedBox(height: 10),
        labeled('현장 메모',
            input('p.memo', p.memo, (v) => p.memo = v, hint: '엘리베이터, 주차, 공사 가능 시간 등', maxLines: 5)),
      ]));

  Future<void> pickDate() async {
    final init = DateTime.tryParse(p.date) ?? DateTime.now();
    final d = await showDatePicker(
        context: context, initialDate: init, firstDate: DateTime(2015), lastDate: DateTime(DateTime.now().year + 5));
    if (d != null) {
      touch(() => p.date =
          '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}');
    }
  }

  // ── 합계 ──
  Widget summary() {
    Widget box(String value, String label) => Expanded(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
            child: Column(children: [
              FittedBox(
                child: Text(value,
                    style: const TextStyle(
                        fontSize: 22, fontWeight: FontWeight.w700, color: tape, fontFeatures: _tab, letterSpacing: -.4)),
              ),
              Text(label, style: const TextStyle(fontSize: 12, color: Color(0xFFB9BDC6))),
            ]),
          ),
        );
    const rule = SizedBox(width: 1, height: 44, child: ColoredBox(color: Color(0xFF33373F)));
    return Container(
      decoration: BoxDecoration(color: ink, borderRadius: BorderRadius.circular(14)),
      child: Row(children: [
        box('${p.rooms.length}', '공간'),
        rule,
        box(p.floor > 0 ? p.floor.toStringAsFixed(2) : '–', '바닥 합계 m²'),
        rule,
        box(p.floor > 0 ? p.pyeong.toStringAsFixed(2) : '–', '평'),
      ]),
    );
  }

  // ── 공간 카드 ──
  Widget calcBox(Room r) {
    Widget cell(String label, String value, String unit) => Expanded(
          child: Container(
            color: calcFill,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: const TextStyle(fontSize: 12, color: muted)),
              Text.rich(TextSpan(children: [
                TextSpan(text: value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, fontFeatures: _tab)),
                TextSpan(text: ' $unit', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: muted)),
              ])),
            ]),
          ),
        );
    return Container(
      margin: const EdgeInsets.only(top: 10),
      decoration: BoxDecoration(color: lineColor, borderRadius: BorderRadius.circular(10), border: Border.all(color: lineColor)),
      clipBehavior: Clip.antiAlias,
      child: Column(children: [
        IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            cell('바닥 면적', f2(r.floor), 'm²'),
            const SizedBox(width: 1),
            cell('평수', f2(r.pyeong), '평'),
          ]),
        ),
        const SizedBox(height: 1),
        IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            cell('둘레 (몰딩·걸레받이)', f2(r.perimeter), 'm'),
            const SizedBox(width: 1),
            cell('벽 면적 (문·창 제외)', f2(r.wall), 'm²'),
          ]),
        ),
      ]),
    );
  }

  Widget roomCard(Room r, int index) {
    final isOpen = open.contains(r.id);
    final id = 'r.${r.id}';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: card(
        padding: EdgeInsets.zero,
        Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Semantics(
            button: true,
            expanded: isOpen,
            child: InkWell(
              onTap: () => setState(() => isOpen ? open.remove(r.id) : open.add(r.id)),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(children: [
                  Container(
                    width: 30,
                    height: 30,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: tape, borderRadius: BorderRadius.circular(8)),
                    child: Text((index + 1).toString().padLeft(2, '0'),
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, fontFeatures: _tab)),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(r.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                      Text(r.summary,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 13, color: muted, fontFeatures: _tab)),
                    ]),
                  ),
                  Icon(isOpen ? Icons.keyboard_arrow_up : Icons.keyboard_arrow_down, color: muted),
                ]),
              ),
            ),
          ),
          if (isOpen) ...[
            const Divider(height: 1, color: lineColor),
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                sub('공간 이름'),
                input('$id.name', r.name, (v) => r.name = v, hint: '예: 거실'),

                sub('기본 치수', '단위 mm'),
                Row(children: [
                  Expanded(child: labeled('가로', input('$id.w', r.w, (v) => r.w = v, hint: '0', number: true, big: true))),
                  const SizedBox(width: 8),
                  Expanded(child: labeled('세로', input('$id.d', r.d, (v) => r.d = v, hint: '0', number: true, big: true))),
                  const SizedBox(width: 8),
                  Expanded(child: labeled('높이', input('$id.h', r.h, (v) => r.h = v, hint: '0', number: true, big: true))),
                ]),
                calcBox(r),

                sub('문 · 창 (개구부)', '벽 면적에서 빠집니다'),
                for (final o in r.openings)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Row(children: [
                      Expanded(
                        flex: 12,
                        child: DropdownButtonFormField<String>(
                          key: ValueKey('o.${o.id}.type'),
                          initialValue: o.type,
                          isExpanded: true,
                          decoration: const InputDecoration(contentPadding: EdgeInsets.fromLTRB(10, 13, 2, 13)),
                          style: const TextStyle(fontFamily: 'Pretendard', fontSize: 16, color: ink),
                          items: [for (final t in openingTypes) DropdownMenuItem(value: t, child: Text(t))],
                          onChanged: (v) => touch(() => o.type = v ?? '문'),
                        ),
                      ),
                      const SizedBox(width: 6),
                      Expanded(flex: 11, child: input('o.${o.id}.w', o.w, (v) => o.w = v, hint: '폭', number: true, right: true)),
                      const SizedBox(width: 6),
                      Expanded(flex: 11, child: input('o.${o.id}.h', o.h, (v) => o.h = v, hint: '높이', number: true, right: true)),
                      const SizedBox(width: 6),
                      Expanded(flex: 7, child: input('o.${o.id}.qty', o.qty, (v) => o.qty = v, hint: '개', number: true, right: true)),
                      removeButton('문·창 삭제', () => touch(() => r.openings.remove(o))),
                    ]),
                  ),
                OutlinedButton(
                  onPressed: () => touch(() {
                    final o = Opening();
                    r.openings.add(o);
                    focusOn('o.${o.id}.w');
                  }),
                  child: const Text('＋ 문·창 추가'),
                ),

                sub('기타 치수', '창대 높이, 싱크대 길이 등'),
                for (final x in r.extras)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Row(children: [
                      Expanded(flex: 13, child: input('x.${x.id}.label', x.label, (v) => x.label = v, hint: '항목 이름')),
                      const SizedBox(width: 6),
                      Expanded(flex: 10, child: input('x.${x.id}.value', x.value, (v) => x.value = v, hint: 'mm', number: true, right: true)),
                      removeButton('치수 삭제', () => touch(() => r.extras.remove(x))),
                    ]),
                  ),
                OutlinedButton(
                  onPressed: () => touch(() {
                    final x = Extra();
                    r.extras.add(x);
                    focusOn('x.${x.id}.label');
                  }),
                  child: const Text('＋ 치수 추가'),
                ),

                sub('도면'),
                if (r.sketch.isNotEmpty)
                  Center(
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 340),
                        child: SketchPreview(r.sketch),
                      ),
                    ),
                  ),
                OutlinedButton(
                  onPressed: () async {
                    await Navigator.push(
                        context, MaterialPageRoute(builder: (_) => SketchPage(room: r, onChanged: () => touch())));
                    if (mounted) setState(() {});
                  },
                  child: Text(r.sketch.isEmpty ? '✎ 도면 그리기' : '도면 고치기'),
                ),

                sub('사진', '${r.photos.length}장'),
                if (r.photos.isNotEmpty)
                  LayoutBuilder(builder: (context, box) {
                    final w = (box.maxWidth - 10) / 2;
                    return Wrap(spacing: 10, runSpacing: 10, children: [
                      for (final ph in r.photos) SizedBox(width: w, child: photoTile(r, ph)),
                    ]);
                  }),
                if (r.photos.isNotEmpty) const SizedBox(height: 10),
                OutlinedButton(onPressed: () => addPhotos(r), child: const Text('＋ 사진 추가')),

                sub('메모'),
                input('$id.memo', r.memo, (v) => r.memo = v, hint: '하자, 철거 범위, 특이사항 등', maxLines: 5),

                Align(
                  alignment: Alignment.centerRight,
                  child: TextButton(
                    style: TextButton.styleFrom(foregroundColor: danger),
                    onPressed: () async {
                      if (await confirm(context, title: "'${r.title}' 을 삭제할까요?", message: '치수·도면·사진이 모두 지워집니다.', ok: '삭제')) {
                        touch(() => p.rooms.remove(r));
                      }
                    },
                    child: const Text('이 공간 삭제'),
                  ),
                ),
              ]),
            ),
          ],
        ]),
      ),
    );
  }

  Widget photoTile(Room r, Photo ph) => Container(
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(10), border: Border.all(color: lineColor)),
        clipBehavior: Clip.antiAlias,
        child: Column(children: [
          Stack(children: [
            AspectRatio(
              aspectRatio: 4 / 3,
              child: Image.memory(ph.bytes,
                  fit: BoxFit.cover, width: double.infinity, gaplessPlayback: true, semanticLabel: ph.caption.isEmpty ? '현장 사진' : ph.caption),
            ),
            Positioned(
              top: 6,
              right: 6,
              child: Material(
                color: const Color(0xC716181D),
                shape: const CircleBorder(),
                child: IconButton(
                  tooltip: '사진 삭제',
                  constraints: const BoxConstraints.tightFor(width: 36, height: 36),
                  padding: EdgeInsets.zero,
                  icon: const Icon(Icons.close, size: 18, color: Colors.white),
                  onPressed: () async {
                    if (await confirm(context, title: '이 사진을 삭제할까요?', ok: '삭제')) touch(() => r.photos.remove(ph));
                  },
                ),
              ),
            ),
          ]),
          TextFormField(
            key: ValueKey('ph.${ph.id}'),
            initialValue: ph.caption,
            style: const TextStyle(fontSize: 15),
            decoration: const InputDecoration(
              hintText: '사진 설명',
              filled: false,
              border: InputBorder.none,
              enabledBorder: InputBorder.none,
              focusedBorder: InputBorder.none,
              contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 11),
            ),
            onChanged: (v) => touch(() => ph.caption = v),
          ),
        ]),
      );

  Future<void> addPhotos(Room r) async {
    try {
      // 긴 변 1400px·JPEG로 줄여서 받아 저장 공간과 PDF 크기를 아낀다.
      final files = await ImagePicker().pickMultiImage(maxWidth: 1400, maxHeight: 1400, imageQuality: 78);
      if (files.isEmpty) return;
      final photos = [for (final f in files) Photo(bytes: await f.readAsBytes())];
      touch(() => r.photos.addAll(photos));
    } catch (_) {
      if (mounted) showToast(context, '사진을 불러오지 못했습니다');
    }
  }

  void addRoom(String base) {
    final same = p.rooms.where((r) => r.name.replaceAll(RegExp(r'\s*\d+$'), '') == base).length;
    final r = Room(
      name: base == '기타' ? '' : (same > 0 ? '$base ${same + 1}' : base),
      h: p.rooms.isEmpty ? '' : p.rooms.last.h, // 천장 높이는 보통 같으므로 앞 공간 값을 이어받는다
    );
    touch(() {
      p.rooms.add(r);
      open.add(r.id);
      focusOn('r.${r.id}.${r.name.isEmpty ? 'name' : 'w'}');
    });
  }

  // ── PDF ──
  Future<void> exportPdf() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      await flush();
      final bytes = await buildPdf(p);
      final ok = await Printing.sharePdf(bytes: bytes, filename: pdfFileName(p));
      if (mounted && ok) showToast(context, 'PDF를 저장했습니다 (${(bytes.length / 1048576).toStringAsFixed(1)}MB)');
    } catch (e) {
      if (mounted) showToast(context, 'PDF를 만들지 못했습니다. 다시 시도해 주세요.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(p.name.trim().isEmpty ? '새 현장' : p.name),
        bottom: const TapeStrip(),
        actions: [
          Center(
            child: Padding(
              padding: const EdgeInsets.only(right: 14),
              child: Text(saved, style: const TextStyle(fontSize: 12, color: Color(0xFFB9BDC6))),
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(14, 0, 14, 24),
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              children: [
                sectionTitle('현장 정보'),
                infoCard(),
                sectionTitle('합계'),
                summary(),
                sectionTitle('공간별 실측'),
                for (var i = 0; i < p.rooms.length; i++) roomCard(p.rooms[i], i),
                card(Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('＋ 공간 추가', style: TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 10),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    for (final n in roomNames)
                      OutlinedButton(
                        style: OutlinedButton.styleFrom(
                            shape: const StadiumBorder(), minimumSize: const Size(56, 44), padding: const EdgeInsets.symmetric(horizontal: 16)),
                        onPressed: () => addRoom(n),
                        child: Text(n),
                      ),
                  ]),
                ])),
                const SizedBox(height: 20),
                Center(
                  child: TextButton(
                    style: TextButton.styleFrom(foregroundColor: danger),
                    onPressed: () async {
                      if (await confirm(context,
                          title: "'${p.title}' 현장을 삭제할까요?", message: '이 현장의 모든 실측 내용이 지워지고 되돌릴 수 없습니다.', ok: '현장 삭제')) {
                        saveTimer?.cancel();
                        await Store.delete(p.id);
                        if (context.mounted) Navigator.pop(context, true);
                      }
                    },
                    child: const Text('이 현장 삭제'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(color: paper, border: Border(top: BorderSide(color: lineColor))),
        child: SafeArea(
          child: Center(
            heightFactor: 1,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 720),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                child: SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: busy ? null : exportPdf,
                    child: Text(busy ? 'PDF 만드는 중…' : 'PDF로 저장'),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
