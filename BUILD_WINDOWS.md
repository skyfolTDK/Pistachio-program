# Сборка установщиков Windows (.exe) и macOS (.dmg) для Pistachio-IR

Проект настроен под Electron + `electron-builder` для обеих систем:
- **Windows (x64):** установщик NSIS `Pistachio-IR-Setup-1.0.0.exe` (русский мастер установки, выбор папки, ярлыки, ассоциации `.a2r`, `.dx`, `.jdx`, `.spc`).
- **macOS (Apple Silicon `arm64` и Intel `x64`):** образы `Pistachio-IR-1.0.0-arm64.dmg` (M1/M2/M3/M4) и `Pistachio-IR-1.0.0-x64.dmg` (Intel), поддержка открытия `.a2r`/`.dx`/`.spc` двойным кликом в Finder.

---

## Способ 1: Автоматическая сборка через GitHub (рекомендуется)

1. Отправьте обновления проекта в GitHub.
2. Откройте вкладку **Actions** → **Build Desktop Installers (Windows & macOS)**.
3. После завершения сборки внизу в блоке **Artifacts** появятся два архива:
   - **Pistachio-IR-Windows-Installer** → `Pistachio-IR-Setup-1.0.0.exe`
   - **Pistachio-IR-macOS-Installers** → `Pistachio-IR-1.0.0-arm64.dmg` (для Mac на чипах M1–M4) и `Pistachio-IR-1.0.0-x64.dmg` (для Intel Mac).

### Первый запуск на macOS (без платной подписи Apple Developer)

1. Откройте `.dmg` и перетащите **Pistachio-IR** в папку **Программы (Applications)**.
2. Поскольку приложение не подписано платным сертификатом Apple, при первом запуске macOS может показать предупреждение безопасности. В этом случае откройте **Терминал** и выполните одну команду:

```bash
xattr -cr /Applications/Pistachio-IR.app
```

После этого **Pistachio-IR** будет открываться обычным двойным кликом.

---

## Способ 2: Локальная сборка на вашем компьютере

Требуется установленный [Node.js 20+](https://nodejs.org/).

Для Windows:
```powershell
npm install
npm run dist:win
```

Для macOS (на Mac):
```bash
npm install
npm run dist:mac
```

Готовые установщики появятся в папке `release/`.
