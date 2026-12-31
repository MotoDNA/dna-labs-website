// 색·모양과 공용 대화상자.
import 'package:material_ui/material_ui.dart';

const paper = Color(0xFFF6F4EF); // 바탕 (종이색)
const ink = Color(0xFF16181D); // 글자·선
const muted = Color(0xFF666A72);
const lineColor = Color(0xFFDDD8CC);
const tape = Color(0xFFFFC400); // 줄자 노랑
const fieldFill = Color(0xFFFBFAF7);
const calcFill = Color(0xFFFFFBEA);
const dimBlue = Color(0xFF1D4ED8); // 도면 치수 글자
const danger = Color(0xFFC0342B);

ThemeData buildTheme() {
  final radius = BorderRadius.circular(12);
  OutlineInputBorder border(Color c, [double w = 1.5]) =>
      OutlineInputBorder(borderRadius: BorderRadius.circular(10), borderSide: BorderSide(color: c, width: w));
  return ThemeData(
    useMaterial3: true,
    fontFamily: 'Pretendard',
    scaffoldBackgroundColor: paper,
    colorScheme: ColorScheme.fromSeed(seedColor: tape, brightness: Brightness.light).copyWith(
      primary: ink,
      onPrimary: Colors.white,
      surface: Colors.white,
      onSurface: ink,
      error: danger,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: ink,
      foregroundColor: Colors.white,
      elevation: 0,
      scrolledUnderElevation: 0,
      titleTextStyle:
          TextStyle(fontFamily: 'Pretendard', fontSize: 18, fontWeight: FontWeight.w700, color: Colors.white),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: fieldFill,
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 13),
      hintStyle: const TextStyle(color: Color(0xFFB5B1A6), fontWeight: FontWeight.w400),
      border: border(lineColor),
      enabledBorder: border(lineColor),
      focusedBorder: border(ink, 2),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: tape,
        foregroundColor: ink,
        minimumSize: const Size(64, 48),
        shape: RoundedRectangleBorder(borderRadius: radius),
        textStyle: const TextStyle(fontFamily: 'Pretendard', fontSize: 16, fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: ink,
        backgroundColor: Colors.white,
        minimumSize: const Size(64, 46),
        side: const BorderSide(color: ink, width: 1.5),
        shape: RoundedRectangleBorder(borderRadius: radius),
        textStyle: const TextStyle(fontFamily: 'Pretendard', fontSize: 15, fontWeight: FontWeight.w700),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: muted,
        minimumSize: const Size(64, 44),
        textStyle: const TextStyle(fontFamily: 'Pretendard', fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
    ),
    snackBarTheme: const SnackBarThemeData(
      backgroundColor: ink,
      behavior: SnackBarBehavior.floating,
      contentTextStyle: TextStyle(fontFamily: 'Pretendard', fontSize: 15, fontWeight: FontWeight.w600),
    ),
  );
}

/// 상단 바 아래 줄자 눈금 띠.
class TapeStrip extends StatelessWidget implements PreferredSizeWidget {
  const TapeStrip({super.key});

  @override
  Size get preferredSize => const Size.fromHeight(12);

  @override
  Widget build(BuildContext context) =>
      const SizedBox(height: 12, width: double.infinity, child: CustomPaint(painter: _TapePainter()));
}

class _TapePainter extends CustomPainter {
  const _TapePainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = tape);
    final small = Paint()..color = const Color(0x8C16181D)..strokeWidth = 1;
    final big = Paint()..color = const Color(0xD916181D)..strokeWidth = 1.5;
    for (double x = 0; x < size.width; x += 10) {
      final major = x % 50 == 0;
      canvas.drawLine(Offset(x + .5, major ? 0 : size.height - 5), Offset(x + .5, size.height), major ? big : small);
    }
  }

  @override
  bool shouldRepaint(_TapePainter old) => false;
}

void showToast(BuildContext context, String text) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text, textAlign: TextAlign.center)));
}

Future<bool> confirm(BuildContext context, {required String title, String? message, String ok = '확인'}) async {
  final r = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
      content: message == null ? null : Text(message, style: const TextStyle(color: muted)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('취소')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: ink, foregroundColor: Colors.white),
          onPressed: () => Navigator.pop(c, true),
          child: Text(ok),
        ),
      ],
    ),
  );
  return r ?? false;
}

/// 한 줄 입력을 받는다. 취소하면 null.
Future<String?> askText(BuildContext context,
    {required String title,
    String? message,
    String? hint,
    bool number = false,
    String ok = '확인',
    String cancel = '취소'}) {
  final ctl = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (message != null) ...[Text(message, style: const TextStyle(color: muted)), const SizedBox(height: 12)],
          TextField(
            controller: ctl,
            autofocus: true,
            keyboardType: number ? const TextInputType.numberWithOptions(decimal: true) : TextInputType.text,
            decoration: InputDecoration(hintText: hint),
            style: const TextStyle(fontSize: 18),
            onSubmitted: (v) => Navigator.pop(c, v.trim()),
          ),
        ],
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c), child: Text(cancel)),
        FilledButton(onPressed: () => Navigator.pop(c, ctl.text.trim()), child: Text(ok)),
      ],
    ),
  );
}
