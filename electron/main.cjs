const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const ALLOWED_EXTENSIONS = new Set([
  '.a2r',
  '.dx',
  '.jdx',
  '.jcamp',
  '.spc',
  '.csv',
  '.txt',
  '.dpt',
  '.xy',
  '.tsv',
]);

let mainWindow = null;
let rendererReady = false;
let pendingFilePaths = [];

/**
 * Извлекает пути к поддерживаемым файлам спектров из аргументов командной строки Windows.
 */
function extractSpectrumPaths(argv) {
  const result = [];
  for (const arg of argv) {
    if (!arg || arg.startsWith('-')) continue;
    const ext = path.extname(arg).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) continue;
    try {
      const resolved = path.resolve(arg);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        result.push(resolved);
      }
    } catch {
      // Пропускаем недоступные пути
    }
  }
  return result;
}

/**
 * Читает файлы спектров с диска и безопасно передаёт их байты в интерфейс.
 */
async function sendFilesToRenderer(filePaths) {
  if (!mainWindow || mainWindow.isDestroyed() || filePaths.length === 0) return;

  const payload = [];
  for (const filePath of filePaths) {
    try {
      const buf = await fs.promises.readFile(filePath);
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      payload.push({
        name: path.basename(filePath),
        bytes: ab,
      });
    } catch {
      // Пропускаем файлы, которые не удалось прочитать
    }
  }

  if (payload.length > 0 && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pistachio:open-files', payload);
  }
}

function queueOrSendFiles(filePaths) {
  if (filePaths.length === 0) return;
  if (rendererReady && mainWindow && !mainWindow.isDestroyed()) {
    void sendFilesToRenderer(filePaths);
  } else {
    pendingFilePaths.push(...filePaths);
  }
}

function createMainWindow() {
  const iconFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const iconPath = path.join(__dirname, iconFile);

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'Pistachio-IR',
    backgroundColor: '#F8FAFC',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  if (process.platform === 'darwin') {
    // На macOS оставляем минимальное системное меню, чтобы работали Cmd+C / Cmd+V / Cmd+A / Cmd+Q
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: app.name,
          submenu: [
            { role: 'about', label: 'О программе Pistachio-IR' },
            { type: 'separator' },
            { role: 'hide', label: 'Скрыть Pistachio-IR' },
            { role: 'hideOthers', label: 'Скрыть остальные' },
            { role: 'unhide', label: 'Показать все' },
            { type: 'separator' },
            { role: 'quit', label: 'Выйти из Pistachio-IR' },
          ],
        },
        {
          label: 'Правка',
          submenu: [
            { role: 'undo', label: 'Отменить' },
            { role: 'redo', label: 'Повторить' },
            { type: 'separator' },
            { role: 'cut', label: 'Вырезать' },
            { role: 'copy', label: 'Копировать' },
            { role: 'paste', label: 'Вставить' },
            { role: 'selectAll', label: 'Выбрать всё' },
          ],
        },
        {
          label: 'Окно',
          submenu: [
            { role: 'minimize', label: 'Свернуть' },
            { role: 'zoom', label: 'Изменить размер' },
            { role: 'close', label: 'Закрыть окно' },
          ],
        },
      ])
    );
  } else {
    // На Windows/Linux убираем системную полосу меню Electron — у Pistachio-IR есть собственная панель «Файл / Инструменты»
    Menu.setApplicationMenu(null);
  }

  // Открываем внешние ссылки в системном браузере и запрещаем открытие произвольных окон
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.ELECTRON_DEV_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
    void mainWindow.loadFile(indexHtml);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    rendererReady = false;
  });
}

// Гарантируем один экземпляр приложения: повторный клик по файлу .a2r откроет его в текущем окне
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  pendingFilePaths = extractSpectrumPaths(process.argv.slice(1));

  // Открытие файлов двойным кликом в Finder на macOS
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    const incoming = extractSpectrumPaths([filePath]);
    queueOrSendFiles(incoming);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.on('second-instance', (_event, commandLine) => {
    const incoming = extractSpectrumPaths(commandLine.slice(1));
    queueOrSendFiles(incoming);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  ipcMain.on('pistachio:renderer-ready', () => {
    rendererReady = true;
    if (pendingFilePaths.length > 0) {
      const toSend = pendingFilePaths.slice();
      pendingFilePaths = [];
      void sendFilesToRenderer(toSend);
    }
  });

  app.whenReady().then(() => {
    createMainWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
