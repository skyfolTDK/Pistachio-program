# Pistachio-IR v1.1.0 — Patch Notes

## Что нового в версии 1.1.0 (RU)

- **Режим Stack (стек спектров)** — отображение нескольких спектров друг над другом в единой рамке без промежуточных осей X, с общим масштабом Y, вертикальным масштабным отрезком (`10 %T` / `0.1 A`) слева внутри графика, подписями кривых и автоподбором расстояния с ручным сдвигом.
- **Экспорт `For Publication` (SVG / PNG)** — оформление графиков для научных статей с подписями осей на английском языке, прямоугольными пропорциями (`3:2`, `4:3`, `16:10`, `16:9`), настройкой толщины линий и индивидуальным выбором цветов кривых (включая палитры *Журнал* и *Ч/Б*).
- **Редактирование и аннотации на графике** — выделение областей прямоугольником, стрелки, выноски и произвольный текст прямо на активном графике, а также выбор цвета, толщины и типа линий (сплошная, пунктир, точки, штрих-пунктир и др.) и переименование каждого спектра.
- **База ИК-соединений и предсказание функциональных групп** — 32 встроенных эталонных соединения (включая фталонитрилы, ароматику, полимеры, растворители и кислоты), пользовательская база, 28 правил определения функциональных групп и автоматическое отнесение пиков (`Assignment`, настраиваемый допуск `±Δν`) с поиском по волновому числу.
- **Английский язык интерфейса (RU / EN)** — мгновенное переключение между русским и английским языками в шапке приложения и меню «Файл» с сохранением настройки.
- **Поддержка macOS и улучшенные сборки** — добавлены установщики `.dmg` для Apple Silicon (`arm64`) и Intel (`x64`), обновлена сборка Windows `.exe` в GitHub Actions.

---

## What's New in v1.1.0 (EN)

- **Unified Stack Mode** — stack multiple IR spectra vertically in a single frame without intermediate X axes, using a shared Y scale, an in-plot calibrated vertical scale bar (`10 %T` / `0.1 A`), curve labels, and auto non-overlapping spacing with manual offset control.
- **For Publication Export (SVG / PNG)** — journal-ready figures with English axis labels, rectangular aspect ratios (`3:2`, `4:3`, `16:10`, `16:9`), configurable line thickness, and per-curve color pickers (*Journal* & *B&W* presets).
- **Plot Annotations & Line Styling** — draw highlight boxes, arrows, callouts, and freeform text labels directly on the canvas; customize line colors, widths, and dash styles (solid, dashed, dotted, dash-dot, etc.) and rename curves.
- **Built-in IR Compound Library & Functional Group Prediction** — 32 built-in reference compounds (including phthalonitriles, aromatics, polymers, solvents, and acids), custom library storage, 28 functional group rules, automated peak assignment (`±Δν`), and wavenumber search.
- **English & Russian Localization (RU / EN)** — instant language switcher in the header and File menu, persisted across sessions.
- **macOS & Windows Desktop Installers** — added macOS `.dmg` builds (Apple Silicon `arm64` & Intel `x64`) alongside Windows `.exe` via GitHub Actions.

### Установщики / Downloads
- **Windows (x64):** `Pistachio-IR-Setup-1.1.0.exe`
- **macOS (Apple Silicon M1–M4):** `Pistachio-IR-1.1.0-arm64.dmg`
- **macOS (Intel):** `Pistachio-IR-1.1.0-x64.dmg`
