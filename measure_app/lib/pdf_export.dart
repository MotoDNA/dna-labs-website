// 실측서 PDF 만들기. 한글 글꼴(Pretendard)을 문서에 넣어 어디서 열어도 글자가 깨지지 않는다.
import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import 'models.dart';
import 'sketch.dart';

const _ink = PdfColor.fromInt(0xFF16181D);
const _grey = PdfColor.fromInt(0xFF555555);
const _rule = PdfColor.fromInt(0xFFBDBDBD);
const _head = PdfColor.fromInt(0xFFF2F0EA);
const _tape = PdfColor.fromInt(0xFFFFC400);
const _total = PdfColor.fromInt(0xFFFFF6CC);

String pdfFileName(Project p) {
  final safe = (p.name.trim().isEmpty ? '현장' : p.name).replaceAll(RegExp(r'[\\/:*?"<>|]'), ' ').trim();
  return '실측서_${safe}_${p.date.isEmpty ? today() : p.date}.pdf';
}

Future<Uint8List> buildPdf(Project p) async {
  final regular = pw.Font.ttf(await rootBundle.load('assets/fonts/Pretendard-Regular.ttf'));
  final bold = pw.Font.ttf(await rootBundle.load('assets/fonts/Pretendard-Bold.ttf'));
  final doc = pw.Document(
    title: '현장 실측서 ${p.title}',
    theme: pw.ThemeData.withFont(base: regular, bold: bold).copyWith(
      defaultTextStyle: pw.TextStyle(font: regular, fontBold: bold, fontSize: 9.5, color: _ink, lineSpacing: 1.5),
    ),
  );

  final b = pw.TextStyle(fontWeight: pw.FontWeight.bold);
  String dash(String s) => s.trim().isEmpty ? '–' : s;

  pw.Widget cell(String text, {bool header = false, bool right = false, bool strong = false, PdfColor? bg}) =>
      pw.Container(
        color: bg ?? (header ? _head : null),
        padding: const pw.EdgeInsets.symmetric(horizontal: 6, vertical: 4.5),
        alignment: right ? pw.Alignment.centerRight : pw.Alignment.centerLeft,
        child: pw.Text(text, style: header || strong ? b : null, textAlign: right ? pw.TextAlign.right : pw.TextAlign.left),
      );

  /// 첫 행이 머리글인 표. [left]에 든 열만 왼쪽 정렬, 나머지는 숫자로 보고 오른쪽 정렬.
  pw.Widget grid(List<List<String>> rows,
          {Set<int> left = const {0}, Map<int, pw.TableColumnWidth>? widths, bool totalRow = false}) =>
      pw.Table(
        border: pw.TableBorder.all(color: _rule, width: .6),
        columnWidths: widths,
        children: [
          for (var r = 0; r < rows.length; r++)
            pw.TableRow(children: [
              for (var c = 0; c < rows[r].length; c++)
                cell(rows[r][c],
                    header: r == 0,
                    right: !left.contains(c),
                    strong: totalRow && r == rows.length - 1,
                    bg: totalRow && r == rows.length - 1 ? _total : null),
            ]),
        ],
      );

  pw.Widget h2(String text) => pw.Container(
        margin: const pw.EdgeInsets.only(top: 14, bottom: 6),
        padding: const pw.EdgeInsets.only(left: 7),
        decoration: const pw.BoxDecoration(border: pw.Border(left: pw.BorderSide(color: _tape, width: 6))),
        child: pw.Text(text, style: pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold)),
      );
  pw.Widget h3(String text) => pw.Padding(
        padding: const pw.EdgeInsets.only(top: 9, bottom: 4),
        child: pw.Text(text, style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold, color: _grey)),
      );

  const dimHead = ['가로 mm', '세로 mm', '높이 mm', '바닥 m²', '평', '둘레 m', '벽 m²'];
  List<String> dimRow(Room r) => [mm(r.w), mm(r.d), mm(r.h), f2(r.floor), f2(r.pyeong), f2(r.perimeter), f2(r.wall)];

  final body = <pw.Widget>[
    // 머리
    pw.Container(
      padding: const pw.EdgeInsets.only(bottom: 8),
      decoration: const pw.BoxDecoration(border: pw.Border(bottom: pw.BorderSide(color: _ink, width: 2.2))),
      child: pw.Row(
        crossAxisAlignment: pw.CrossAxisAlignment.end,
        children: [
          pw.Expanded(
            child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
              pw.Text('현 장 실 측 서', style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold, color: _grey)),
              pw.SizedBox(height: 2),
              pw.Text(p.title, style: pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold)),
            ]),
          ),
          pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.end, children: [
            if (p.company.trim().isNotEmpty) pw.Text(p.company, style: b),
            pw.Text('실측일 ${dash(p.date)}', style: const pw.TextStyle(fontSize: 9, color: _grey)),
          ]),
        ],
      ),
    ),
    pw.SizedBox(height: 10),
    // 현장 정보
    pw.Table(
      border: pw.TableBorder.all(color: _rule, width: .6),
      columnWidths: const {
        0: pw.FlexColumnWidth(1.3),
        1: pw.FlexColumnWidth(3.7),
        2: pw.FlexColumnWidth(1.3),
        3: pw.FlexColumnWidth(3.7),
      },
      children: [
        pw.TableRow(children: [cell('고객명', header: true), cell(dash(p.client)), cell('연락처', header: true), cell(dash(p.phone))]),
        pw.TableRow(children: [cell('건물 유형', header: true), cell(dash(p.btype)), cell('담당자', header: true), cell(dash(p.staff))]),
      ],
    ),
    pw.Table(
      border: const pw.TableBorder(
        left: pw.BorderSide(color: _rule, width: .6),
        right: pw.BorderSide(color: _rule, width: .6),
        bottom: pw.BorderSide(color: _rule, width: .6),
        horizontalInside: pw.BorderSide(color: _rule, width: .6),
        verticalInside: pw.BorderSide(color: _rule, width: .6),
      ),
      columnWidths: const {0: pw.FlexColumnWidth(1.3), 1: pw.FlexColumnWidth(8.7)},
      children: [
        pw.TableRow(children: [cell('주소', header: true), cell(dash(p.address))]),
        if (p.memo.trim().isNotEmpty) pw.TableRow(children: [cell('현장 메모', header: true), cell(p.memo)]),
      ],
    ),
  ];

  if (p.rooms.isNotEmpty) {
    body
      ..add(h2('공간별 요약'))
      ..add(grid([
        ['공간', ...dimHead],
        for (final r in p.rooms) [r.title, ...dimRow(r)],
        ['합계', '', '', '', f2(p.floor), f2(p.pyeong), '', f2(p.wall)],
      ], widths: const {0: pw.FlexColumnWidth(1.8)}, totalRow: true))
      ..add(pw.Padding(
        padding: const pw.EdgeInsets.only(top: 4),
        child: pw.Text('벽 면적 = 둘레 × 높이 − 문·창 면적  ·  1평 = 3.3058 m²',
            style: const pw.TextStyle(fontSize: 8, color: _grey)),
      ));
  }

  for (var i = 0; i < p.rooms.length; i++) {
    final r = p.rooms[i];
    body.add(pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.stretch, children: [
      h2('${(i + 1).toString().padLeft(2, '0')}   ${r.title}'),
      grid([dimHead, dimRow(r)], left: const {}),
    ]));

    if (r.openings.isNotEmpty) {
      body
        ..add(h3('문 · 창 (개구부)'))
        ..add(grid([
          ['종류', '폭 mm', '높이 mm', '개수', '면적 m²'],
          for (final o in r.openings) [o.type, mm(o.w), mm(o.h), comma(o.count), f2(o.area)],
        ]));
    }
    final extras = r.extras.where((x) => x.label.trim().isNotEmpty || x.value.trim().isNotEmpty).toList();
    if (extras.isNotEmpty) {
      body
        ..add(h3('기타 치수'))
        ..add(grid([
          ['항목', '값 mm'],
          for (final x in extras) [dash(x.label), toNum(x.value) > 0 ? mm(x.value) : dash(x.value)],
        ], widths: const {0: pw.FlexColumnWidth(7), 1: pw.FlexColumnWidth(3)}));
    }
    if (r.memo.trim().isNotEmpty) {
      body
        ..add(h3('메모'))
        ..add(pw.Container(
          width: double.infinity,
          padding: const pw.EdgeInsets.all(6),
          decoration: pw.BoxDecoration(border: pw.Border.all(color: _rule, width: .6)),
          child: pw.Text(r.memo),
        ));
    }
    if (r.sketch.isNotEmpty) {
      final png = pw.MemoryImage(await sketchPng(r.sketch));
      body.add(pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
        h3('도면 · ${r.title}'),
        pw.Center(
          child: pw.Image(png, width: 290, height: 290),
        ),
      ]));
    }
    for (var j = 0; j < r.photos.length; j += 2) {
      final pair = r.photos.skip(j).take(2).toList();
      body.add(pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
        if (j == 0) h3('사진 · ${r.title}') else pw.SizedBox(height: 8),
        pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
          for (var k = 0; k < 2; k++) ...[
            if (k == 1) pw.SizedBox(width: 10),
            pw.Expanded(
              child: k >= pair.length
                  ? pw.SizedBox()
                  : pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
                      pw.Container(
                        height: 185,
                        width: double.infinity,
                        decoration: pw.BoxDecoration(
                            color: const PdfColor.fromInt(0xFFFAFAFA), border: pw.Border.all(color: _rule, width: .6)),
                        alignment: pw.Alignment.center,
                        child: pw.Image(pw.MemoryImage(pair[k].bytes), fit: pw.BoxFit.contain),
                      ),
                      if (pair[k].caption.trim().isNotEmpty)
                        pw.Padding(
                          padding: const pw.EdgeInsets.only(top: 3),
                          child: pw.Text(pair[k].caption, style: const pw.TextStyle(fontSize: 9)),
                        ),
                    ]),
            ),
          ],
        ]),
      ]));
    }
  }

  doc.addPage(pw.MultiPage(
    pageFormat: PdfPageFormat.a4,
    margin: const pw.EdgeInsets.fromLTRB(38, 34, 38, 28),
    footer: (ctx) => pw.Container(
      margin: const pw.EdgeInsets.only(top: 8),
      padding: const pw.EdgeInsets.only(top: 5),
      decoration: const pw.BoxDecoration(border: pw.Border(top: pw.BorderSide(color: _rule, width: .6))),
      child: pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
        pw.Text('${p.title}${p.date.isEmpty ? '' : ' · ${p.date}'}', style: const pw.TextStyle(fontSize: 8, color: _grey)),
        pw.Text('${ctx.pageNumber} / ${ctx.pagesCount}', style: const pw.TextStyle(fontSize: 8, color: _grey)),
      ]),
    ),
    build: (ctx) => body,
  ));
  return doc.save();
}
