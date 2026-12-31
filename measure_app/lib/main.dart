// 현장 실측 앱: 시작점과 현장 목록 화면.
import 'package:material_ui/material_ui.dart';

import 'models.dart';
import 'project_page.dart';
import 'store.dart';
import 'theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Store.open();
  runApp(const MeasureApp());
}

class MeasureApp extends StatelessWidget {
  const MeasureApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: '현장 실측',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        locale: const Locale('ko'),
        supportedLocales: const [Locale('ko')],
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        home: const HomePage(),
      );
}

class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  late List<Project> projects = Store.all();

  Future<void> open(Project p, {bool isNew = false}) async {
    final deleted = await Navigator.push<bool>(
      context,
      MaterialPageRoute(builder: (_) => ProjectPage(project: p, isNew: isNew)),
    );
    setState(() {
      if (deleted == true) projects.removeWhere((x) => x.id == p.id);
    });
  }

  void create() {
    final p = Project();
    projects.add(p);
    Store.put(p);
    open(p, isNew: true);
  }

  @override
  Widget build(BuildContext context) {
    final list = [...projects]..sort((a, b) => b.updated.compareTo(a.updated));
    return Scaffold(
      appBar: AppBar(title: const Text('현장 실측'), bottom: const TapeStrip()),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: list.isEmpty
                ? Padding(
                    padding: const EdgeInsets.all(28),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Text('첫 현장을 등록하세요',
                            style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: -.4)),
                        const SizedBox(height: 8),
                        const Text(
                          '공간별 치수를 넣으면 면적·평수가 자동으로 계산되고,\n도면·사진과 함께 PDF 실측서로 저장됩니다.',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: muted, height: 1.5),
                        ),
                        const SizedBox(height: 22),
                        FilledButton(onPressed: create, child: const Text('＋ 새 현장 만들기')),
                      ],
                    ),
                  )
                : ListView(
                    padding: const EdgeInsets.fromLTRB(14, 16, 14, 32),
                    children: [
                      FilledButton(onPressed: create, child: const Text('＋ 새 현장 만들기')),
                      Padding(
                        padding: const EdgeInsets.fromLTRB(2, 22, 2, 8),
                        child: Text('현장 목록 · ${list.length}곳',
                            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: muted)),
                      ),
                      for (final p in list)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: Material(
                            color: Colors.white,
                            shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14), side: const BorderSide(color: lineColor)),
                            clipBehavior: Clip.antiAlias,
                            child: InkWell(
                              onTap: () => open(p),
                              child: Padding(
                                padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(p.title,
                                        style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                                    Text(
                                      [p.date, p.address].where((s) => s.trim().isNotEmpty).join(' · ').ifEmpty('주소 미입력'),
                                      style: const TextStyle(fontSize: 14, color: muted),
                                    ),
                                    const SizedBox(height: 6),
                                    Text(
                                      '공간 ${p.rooms.length}개${p.floor > 0 ? ' · ${p.floor.toStringAsFixed(2)}m² (${p.pyeong.toStringAsFixed(2)}평)' : ''}',
                                      style: const TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w700,
                                          fontFeatures: [FontFeature.tabularFigures()]),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
          ),
        ),
      ),
    );
  }
}

extension on String {
  String ifEmpty(String other) => isEmpty ? other : this;
}
