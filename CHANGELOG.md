# Changelog / История изменений — Pistachio-IR

Все заметные изменения в проекте документируются в этом файле.
All notable changes to this project are documented in this file.

---

## [1.1.0] — 2026-12-23

### Новое (Русский)

- **Режим Stack (спектральный стек без промежуточных осей X)**
  - Отображение 2–3 и более спектров друг над другом в единой замкнутой рамке графика с общей осью волновых чисел (`см⁻¹`).
  - Единый масштаб по оси Y для всех кривых и калиброванный вертикальный масштабный отрезок (например, `10 %T` или `0.1 A`) слева внутри поля графика с выбором номинала или автоподбором.
  - Автоподбор вертикального расстояния без пересечения кривых + ручная регулировка сдвига (`Stack offset`).
  - Подписи непосредственно рядом с каждой спектральной кривой.

- **Экспорт графиков `For Publication` (SVG / PNG)**
  - Выделенный пресет оформления для научных статей: подписи осей на английском языке (`Wavenumber (cm⁻¹)`, `Absorbance (a.u.)`, `Transmittance (%)`), прямоугольные пропорции графика (`3:2`, `4:3`, `16:10`, `16:9`), замкнутая рамка и повышенное разрешение PNG (2×).
  - Настройка толщины линий графика и индивидуальный выбор цветов кривых, включая быстрые палитры **Журнал / Journal** и **Ч/Б / B&W**, с возможностью применить выбранные цвета обратно на рабочий график.
  - Полная синхронизация экспорта с режимом Stack, пиками, отнесениями и пользовательскими аннотациями.

- **Инструменты аннотирования и графического редактирования**
  - Выделение областей на графике прямоугольником, добавление стрелок, выносок и произвольного текста прямо на активном окне графика с редактированием текста по месту.
  - Индивидуальная настройка цвета, толщины и типа линий (сплошная, пунктир, короткий пунктир, точки, штрих-пунктир, штрих-две точки) для аннотаций и спектральных кривых.
  - Возможность переименовывать и подписывать каждый загруженный спектр.

- **Встроенная база ИК-соединений и предсказание функциональных групп**
  - Встроенная библиотека из **32 эталонных соединений** (включая фталонитрилы — в том числе дифенилфталонитрил, ароматические соединения, полимеры, растворители, фармацевтические вещества и органические кислоты) с возможностью сохранения собственных спектров в пользовательскую базу.
  - Автоматическое предсказание функциональных групп по **28 спектроскопическим правилам** с оценкой уверенности и ранжированием совпадений (HQI + совпадение полос).
  - Автоматическое отнесение пиков (Peak Assignment) с настраиваемым допуском `±Δν` (`см⁻¹`), отображением отнесений на графике и таблицей сопоставления с эталоном.
  - Поиск соединений и характеристических колебаний по волновому числу.

- **Полная поддержка английского языка (RU / EN)**
  - Мгновенный переключатель языка **RU | EN** в верхней панели и в меню «Файл / File» с сохранением выбора между запусками.
  - Локализация всех экранов, панелей инструментов, осей графика, масштабного отрезка, базы соединений, отнесений колебаний, пакетного конвертера и модальных окон.

- **Сборка десктоп-приложений для macOS и Windows**
  - Добавлена сборка образов **macOS `.dmg`** для Apple Silicon (`arm64`) и Intel (`x64`) наряду с установщиком **Windows NSIS `.exe`**.
  - Исправлена автоматическая сборка в GitHub Actions (отключена попытка публикации без `GH_TOKEN` при обычном пуше, добавлено прикрепление установщиков к GitHub Releases по тегам `v*`).

---

### What's New (English)

- **Unified Stack Plot Mode**
  - Stack 2–3+ spectra vertically inside a single enclosed frame sharing one wavenumber (`cm⁻¹`) axis with no intermediate X axes.
  - Shared Y scale across all stacked traces with an in-plot calibrated vertical scale bar (e.g., `10 %T` or `0.1 A`) on the left, supporting Auto or manual scale steps.
  - Automatic non-overlapping spacing plus manual vertical offset slider, with per-curve labels.

- **For Publication Figure Export (SVG / PNG)**
  - Dedicated journal-ready preset with English axis labels, rectangular aspect ratios (`3:2`, `4:3`, `16:10`, `16:9`), clean enclosed frame, and 2× high-resolution PNG export.
  - Configurable line thickness and per-spectrum color overrides with **Journal** and **B&W** quick palettes, plus one-click sync back to the workspace plot.
  - Full export fidelity for Stack mode, peaks, assignments, and annotations.

- **Interactive Plot Annotation & Styling Tools**
  - Draw highlight rectangles, arrows, callouts, and freeform text labels directly on the active spectrum canvas with inline editing.
  - Customizable line colors, stroke widths, and dash styles (solid, dashed, short dash, dotted, dash-dot, dash-dot-dot) for both annotations and spectrum traces.
  - Editable spectrum labels and legend titles.

- **Built-in IR Compound Library & Functional Group Prediction**
  - Integrated library of **32 reference compounds** (phthalonitriles including diphenyl phthalonitrile, aromatics, polymers, solvents & reagents, pharmaceuticals & acids) plus persistent custom user library storage.
  - Rule-based functional group prediction (**28 IR correlation rules**) with confidence scoring and spectral similarity matching (HQI + band matching).
  - Automated peak assignment with adjustable wavenumber tolerance (`±Δν cm⁻¹`), on-plot labels, and band-by-band comparison tables.
  - Quick lookup of compounds and characteristic vibrations by wavenumber.

- **Bilingual Interface (RU / EN)**
  - Instant **RU | EN** switcher in the top header and File menu, persisted across sessions.
  - Complete English localization across the workspace, canvas axes/scale bars, sidebar tools, analysis tray, compound library, batch converter, and modals.

- **macOS & Windows Desktop Installers**
  - Added **macOS `.dmg`** builds for both Apple Silicon (`arm64`) and Intel (`x64`) alongside the **Windows NSIS `.exe`** installer.
  - Fixed CI builds in GitHub Actions to run cleanly without `GH_TOKEN` on branch pushes and publish release assets automatically on `v*` tags.

---

## [1.0.0] — Initial Release

- Интерактивный ИК-Фурье (FTIR) просмотрщик и рабочая станция с поддержкой Agilent MicroLab `.a2r` (включая бинарный инспектор потоков), JCAMP-DX (`.dx`/`.jdx`), Galactic `.spc` и CSV/TXT/DPT.
- Пакетный конвертер `.a2r` в ZIP (CSV / JCAMP-DX) и объединённые матрицы.
- Спектральная математика: коррекция базовой линии (ALS, Rubberband, линейная), сглаживание Савицкого–Голея, конвертация `Abs ↔ %T`, ATR-коррекция, нормализация, арифметика спектров, поиск пиков, интегрирование и расчёт индекса совпадения HQI.
- Установщик Windows (`.exe`) через Electron.
