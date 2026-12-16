# Сборка установщика Windows (.exe) для Pistachio-IR

Проект полностью настроен под Electron + `electron-builder` (установщик NSIS для Windows x64 с русским языком, выбором папки установки, ярлыками на рабочем столе и в меню «Пуск», а также ассоциацией файлов `.a2r`, `.dx`, `.jdx` и `.spc`).

---

## Способ 1: Автоматическая сборка через GitHub (рекомендуется, без установки программ на ПК)

1. Нажмите в AI Studio кнопку **GitHub** (или попросите «выгрузить в GitHub») и отправьте проект в репозиторий GitHub.
2. Откройте репозиторий на GitHub → вкладка **Actions** → выберите **Build Windows Installer (Pistachio-IR)**.
3. Сборка запустится автоматически при пуше в ветку `main` (или нажмите **Run workflow** вручную).
4. Через ~2–3 минуты внизу завершённой сборки появится файл **Pistachio-IR-Windows-Installer** — скачайте архив и запустите **`Pistachio-IR-Setup-1.0.0.exe`**.

---

## Способ 2: Локальная сборка на компьютере с Windows

Требуется установленный [Node.js 20+](https://nodejs.org/).

```powershell
npm install
npm run dist:win
```

Готовый установщик появится в папке:

```text
release\Pistachio-IR-Setup-1.0.0.exe
```

Для быстрого запуска десктоп-версии без создания установщика:

```powershell
npm run build:electron
npm run electron:start
```
