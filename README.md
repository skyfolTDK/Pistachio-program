# Pistachio-IR (v1.1.0)

Лабораторная веб- и десктоп-станция для обработки, анализа и подготовки к публикации ИК-Фурье (FTIR) спектров с нативной поддержкой файлов Agilent MicroLab `.a2r`.

Laboratory web and desktop workstation for FTIR spectroscopy processing, functional group prediction, peak assignment, and publication-grade figure export with native Agilent MicroLab `.a2r` support.

---

## Основные возможности / Key Features

- **Форматы данных / Supported Formats:** Agilent MicroLab `.a2r` (включая бинарный инспектор потоков), JCAMP-DX (`.dx`, `.jdx`), Galactic `.spc`, CSV/TXT/DPT/XY.
- **Режимы отображения / Plot Modes:** Overlay и единый **Stack** (общая ось X, единый масштаб Y, калиброванный масштабный отрезок `10 %T` / `0.1 A`, автоподбор расстояния + ручной сдвиг).
- **Спектральная математика / Spectral Math:** коррекция базовой линии (ALS, Rubberband, линейная), сглаживание Савицкого–Голея, `Abs ↔ %T`, ATR-коррекция, нормализация, арифметика спектров, интегрирование и индекс совпадения HQI.
- **Анализ и база ИК-соединений / Compound Library & Peak Assignment:** 32 встроенных эталонных соединения, 28 правил предсказания функциональных групп, автоматическое отнесение пиков (`±Δν`) и сохранение собственных эталонов.
- **Аннотации и стилизация / Annotations & Styling:** прямоугольники выделения, стрелки, выноски, текст на графике, настройка цвета, толщины и типа линий.
- **Экспорт `For Publication` / Export:** векторный SVG и 2× PNG с английскими осями, выбором пропорций (`3:2`, `4:3`, `16:10`, `16:9`), толщины и цветов линий, а также CSV, матрицы и JCAMP-DX.
- **Языки интерфейса / Languages:** Русский и English (`RU | EN`).

---

## История изменений / Patch Notes

- Полная история изменений: [CHANGELOG.md](./CHANGELOG.md)
- Примечания к релизу v1.1.0: [RELEASE_NOTES_v1.1.0.md](./RELEASE_NOTES_v1.1.0.md)
- Сборка установщиков Windows (`.exe`) и macOS (`.dmg`): [BUILD_WINDOWS.md](./BUILD_WINDOWS.md)

---

## Локальный запуск / Local Development

```bash
npm install
npm run dev
```

Сборка установщиков / Build desktop installers:

```bash
npm run dist:win   # Windows x64 (.exe)
npm run dist:mac   # macOS arm64 & x64 (.dmg)
```
