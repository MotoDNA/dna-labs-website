# 현장 실측 (Flutter)

인테리어 현장 실측 앱. 현장 정보와 공간별 치수(mm)를 넣으면 면적·평수·둘레·벽 면적이 계산되고,
문·창, 기타 치수, 손그림 도면, 사진을 함께 기록해 PDF 실측서로 저장한다.

- `lib/models.dart` 데이터 구조와 계산
- `lib/store.dart` 기기 내 저장 (Hive)
- `lib/main.dart` 현장 목록 · `lib/project_page.dart` 입력 화면
- `lib/sketch.dart` 도면 · `lib/pdf_export.dart` PDF

## 실행

    flutter run -d chrome

## 웹사이트용 빌드 (저장소의 `/measure/` 폴더로 배포)

    flutter build web --release --base-href /measure/
    rm -rf ../measure && cp -r build/web ../measure

글꼴: Pretendard (SIL OFL, `assets/fonts/OFL.txt`).
