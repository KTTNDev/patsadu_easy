'use strict';
const {app, BrowserWindow, dialog, ipcMain, Menu, shell, Tray, nativeImage} = require('electron');
const {spawn} = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
let wizardWindow = null;
let splashWindow = null;
let tray = null;
let serverProcess = null;
let activePort = 3140;
let isQuitting = false;
let exitFallbackTimer = null;

ipcMain.on('app:ack-exit-modal', () => {
  if (exitFallbackTimer) {
    clearTimeout(exitFallbackTimer);
    exitFallbackTimer = null;
  }
});

ipcMain.on('app:cancel-exit', () => {
  if (exitFallbackTimer) {
    clearTimeout(exitFallbackTimer);
    exitFallbackTimer = null;
  }
});

ipcMain.handle('app:open-folder', async (_event, dirPath) => {
  try {
    if (typeof dirPath !== 'string' || !dirPath.trim()) {
      return {ok: false, error: 'ไม่ได้ระบุพาธโฟลเดอร์'};
    }
    const target = path.resolve(dirPath.trim());
    fs.mkdirSync(target, {recursive: true});
    const errMsg = await shell.openPath(target);
    if (errMsg) return {ok: false, error: errMsg};
    return {ok: true};
  } catch (e) {
    return {ok: false, error: e instanceof Error ? e.message : 'เปิดโฟลเดอร์ไม่สำเร็จ'};
  }
});

ipcMain.on('app:confirm-exit', () => {
  if (exitFallbackTimer) {
    clearTimeout(exitFallbackTimer);
    exitFallbackTimer = null;
  }
  isQuitting = true;
  app.quit();
});

function getConfigPath() {
  return path.join(app.getPath('userData'), 'desktop-config.json');
}

function getDefaultDataDir() {
  return path.join(app.getPath('documents'), 'ทำงานทำงานทำงาน-ข้อมูลระบบ');
}

function loadConfig() {
  const file = getConfigPath();
  let parsed = {};
  if (fs.existsSync(file)) {
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      parsed = {};
    }
  }
  return {
    configured: Boolean(parsed.configured),
    dataDir: parsed.dataDir || getDefaultDataDir(),
    organizationName: parsed.organizationName || 'เทศบาลตำบลฉลอง',
    departmentName: parsed.departmentName || 'กองสวัสดิการสังคม',
    port: Number(parsed.port) || 3140,
    launchOnStartup: Boolean(parsed.launchOnStartup),
    googleSheetsEnabled: Boolean(parsed.googleSheetsEnabled),
    inventorySpreadsheetId: parsed.inventorySpreadsheetId || '',
    inventoryDriveFolderId: parsed.inventoryDriveFolderId || '',
    googleServiceAccountEmail: parsed.googleServiceAccountEmail || '',
    googlePrivateKey: parsed.googlePrivateKey || '',
    sessionSecret: parsed.sessionSecret || crypto.randomBytes(48).toString('hex'),
  };
}

function saveConfig(cfg) {
  const file = getConfigPath();
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2), 'utf8');
}

function getIconPath() {
  const candidates = [
    path.join(process.resourcesPath, 'app-icon.png'),
    path.join(__dirname, 'icon.png'),
    path.join(__dirname, '..', 'public', 'icons', 'work-inventory-logo.jpg'),
  ];
  return candidates.find(p => fs.existsSync(p));
}

function resolveStandaloneDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'standalone');
  }
  const staged = path.join(__dirname, '..', 'electron-stage', 'app');
  if (fs.existsSync(path.join(staged, 'server.js'))) return staged;
  return path.join(__dirname, '..', '.next-desktop', 'standalone');
}

function findFreePort(startPort) {
  return new Promise(resolve => {
    const tryPort = port => {
      const server = net.createServer();
      server.unref();
      server.on('error', () => tryPort(port + 1));
      server.listen(port, '127.0.0.1', () => {
        server.close(() => resolve(port));
      });
    };
    tryPort(startPort);
  });
}

function resolveNodeBinary() {
  const candidates = [
    path.join(process.resourcesPath, 'runtime', 'node.exe'),
    path.join(__dirname, '..', 'electron-stage', 'runtime', 'node.exe'),
    path.join(__dirname, '..', '.desktop', 'runtime', 'node.exe'),
  ];
  const found = candidates.find(p => fs.existsSync(p));
  return found || 'node.exe';
}

function waitForServer(port, timeoutMs = 45000, getEarlyError = () => '') {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const early = getEarlyError();
      if (early) {
        reject(new Error(early));
        return;
      }
      if (Date.now() - startedAt > timeoutMs) {
        reject(new Error('เซิร์ฟเวอร์ใช้เวลาเริ่มต้นนานเกินกำหนด'));
        return;
      }
      const req = http.get(`http://127.0.0.1:${port}/api/health`, res => {
        res.resume();
        resolve();
      });
      req.on('error', () => setTimeout(check, 300));
      req.setTimeout(1500, () => {
        req.destroy();
        setTimeout(check, 300);
      });
    };
    check();
  });
}

function stopEmbeddedServer() {
  if (!serverProcess) return;
  try {
    serverProcess.kill();
  } catch {
    // ignore
  }
  serverProcess = null;
}

async function startEmbeddedServer(cfg) {
  stopEmbeddedServer();

  const standaloneDir = resolveStandaloneDir();
  const serverJs = path.join(standaloneDir, 'server.js');
  if (!fs.existsSync(serverJs)) {
    throw new Error(`ไม่พบไฟล์เซิร์ฟเวอร์ (${serverJs})`);
  }

  const dbDir = path.join(cfg.dataDir, 'ฐานข้อมูล');
  const exportDir = path.join(cfg.dataDir, 'เอกสารส่งออก');
  fs.mkdirSync(dbDir, {recursive: true});
  fs.mkdirSync(exportDir, {recursive: true});

  activePort = await findFreePort(cfg.port || 3140);

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(activePort),
    HOSTNAME: '127.0.0.1',
    LOCAL_MODE: '1',
    NEXT_PUBLIC_APP_MODE: 'FULL',
    APP_URL: `http://127.0.0.1:${activePort}`,
    SESSION_SECRET: cfg.sessionSecret,
    DATABASE_PATH: path.join(dbDir, 'sarabun.sqlite'),
    SARABUN_DATA_DIR: cfg.dataDir,
    SARABUN_ORG_NAME: cfg.organizationName,
    SARABUN_DEPT_NAME: cfg.departmentName,
  };

  if (cfg.googleSheetsEnabled && cfg.inventorySpreadsheetId && cfg.googleServiceAccountEmail && cfg.googlePrivateKey) {
    env.INVENTORY_SPREADSHEET_ID = cfg.inventorySpreadsheetId;
    env.GOOGLE_SERVICE_ACCOUNT_EMAIL = cfg.googleServiceAccountEmail;
    env.GOOGLE_PRIVATE_KEY = cfg.googlePrivateKey;
    if (cfg.inventoryDriveFolderId) {
      env.INVENTORY_DRIVE_FOLDER_ID = cfg.inventoryDriveFolderId;
    }
  } else {
    delete env.INVENTORY_SPREADSHEET_ID;
    delete env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    delete env.GOOGLE_PRIVATE_KEY;
    delete env.INVENTORY_DRIVE_FOLDER_ID;
  }

  let stderrBuf = '';
  let earlyExitErr = '';
  const nodeBin = resolveNodeBinary();

  serverProcess = spawn(nodeBin, [serverJs], {
    cwd: standaloneDir,
    env,
    stdio: 'pipe',
    windowsHide: true,
  });

  serverProcess.stderr?.on('data', chunk => {
    stderrBuf = (stderrBuf + chunk.toString('utf8')).slice(-1200);
  });

  serverProcess.on('error', err => {
    earlyExitErr = `ไม่สามารถเปิด Node.js runtime (${nodeBin}): ${err.message}`;
  });

  serverProcess.on('exit', code => {
    if (!isQuitting && code !== 0 && code !== null) {
      earlyExitErr = `เซิร์ฟเวอร์หยุดทำงาน (code ${code})${stderrBuf ? `\n${stderrBuf.trim()}` : ''}`;
      console.error('[electron] Next.js server exited with code', code, stderrBuf);
    }
  });

  await waitForServer(activePort, 45000, () => earlyExitErr);
}

function showSplash() {
  if (splashWindow && !splashWindow.isDestroyed()) return;
  splashWindow = new BrowserWindow({
    width: 420,
    height: 270,
    frame: false,
    resizable: false,
    center: true,
    backgroundColor: '#0D1014',
    icon: getIconPath(),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  splashWindow.loadFile(path.join(__dirname, 'splash.html'), {query: {v: app.getVersion()}});
}

function closeSplash() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.close();
  }
  splashWindow = null;
}

function openWizard() {
  if (wizardWindow && !wizardWindow.isDestroyed()) {
    wizardWindow.focus();
    return;
  }
  wizardWindow = new BrowserWindow({
    width: 720,
    height: 600,
    resizable: false,
    center: true,
    title: 'ตั้งค่าเริ่มต้น — ทำงาน ทำงาน ทำงาน',
    backgroundColor: '#E6EBF0',
    icon: getIconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  wizardWindow.loadFile(path.join(__dirname, 'wizard.html'), {query: {v: app.getVersion()}});
  wizardWindow.on('closed', () => {
    wizardWindow = null;
  });
}

function buildAppMenu() {
  const cfg = loadConfig();
  const template = [
    {
      label: 'แฟ้ม',
      submenu: [
        {
          label: 'เปิดโฟลเดอร์เก็บข้อมูล',
          click: () => {
            const current = loadConfig();
            fs.mkdirSync(current.dataDir, {recursive: true});
            void shell.openPath(current.dataDir);
          },
        },
        {
          label: 'ตั้งค่าโปรแกรม / เปลี่ยนที่เก็บไฟล์…',
          click: () => openWizard(),
        },
        {type: 'separator'},
        {
          label: 'รีสตาร์ทเซิร์ฟเวอร์ในเครื่อง',
          click: async () => {
            showSplash();
            try {
              await startEmbeddedServer(loadConfig());
              if (mainWindow && !mainWindow.isDestroyed()) {
                await mainWindow.loadURL(`http://127.0.0.1:${activePort}/`);
              }
            } finally {
              closeSplash();
            }
          },
        },
        {type: 'separator'},
        {
          label: 'ออกจากโปรแกรม',
          accelerator: 'Alt+F4',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: 'มุมมอง',
      submenu: [
        {label: 'รีเฟรชหน้าจอ', role: 'reload'},
        {label: 'บังคับรีเฟรช (ล้างแคช)', role: 'forceReload'},
        {type: 'separator'},
        {label: 'ซูมเข้า', role: 'zoomIn'},
        {label: 'ซูมออก', role: 'zoomOut'},
        {label: 'ขนาดปกติ', role: 'resetZoom'},
        {type: 'separator'},
        {label: 'เต็มจอ', role: 'togglefullscreen'},
      ],
    },
    {
      label: 'ช่วยเหลือ',
      submenu: [
        {
          label: `เกี่ยวกับ ทำงาน ทำงาน ทำงาน v${app.getVersion()}`,
          click: () => {
            dialog.showMessageBox({
              type: 'info',
              title: 'เกี่ยวกับโปรแกรม',
              message: 'ทำงาน ทำงาน ทำงาน — ระบบงานสารบรรณ จัดซื้อจัดจ้าง และคลังพัสดุ',
              detail: `เวอร์ชัน ${app.getVersion()}\nพัฒนาระบบโดย นายกิตตินันท์ พลรบ\nเจ้าพนักงานธุรการปฏิบัติงาน · กองสวัสดิการสังคม เทศบาลตำบลฉลอง\n\nพื้นที่เก็บข้อมูล: ${cfg.dataDir}`,
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupTray() {
  if (tray) return;
  const iconFile = getIconPath();
  const img = iconFile ? nativeImage.createFromPath(iconFile).resize({width: 16, height: 16}) : nativeImage.createEmpty();
  tray = new Tray(img);
  tray.setToolTip('ทำงาน ทำงาน ทำงาน — ระบบงานสารบรรณและคลังพัสดุ');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'เปิดหน้าต่างโปรแกรม',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      {
        label: 'ตั้งค่าโปรแกรม / เปลี่ยนที่เก็บไฟล์',
        click: () => openWizard(),
      },
      {
        label: 'เปิดโฟลเดอร์เก็บข้อมูล',
        click: () => void shell.openPath(loadConfig().dataDir),
      },
      {type: 'separator'},
      {
        label: 'ออกจากโปรแกรม',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on('double-click', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

async function launchMainWorkspace(cfg) {
  showSplash();
  try {
    await startEmbeddedServer(cfg);
    buildAppMenu();
    setupTray();

    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`http://127.0.0.1:${activePort}/`);
      mainWindow.show();
      mainWindow.focus();
    } else {
      mainWindow = new BrowserWindow({
        width: 1360,
        height: 860,
        minWidth: 1024,
        minHeight: 680,
        title: 'ทำงาน ทำงาน ทำงาน — ระบบงานสารบรรณและคลังพัสดุ',
        backgroundColor: '#E6EBF0',
        icon: getIconPath(),
        show: false,
        webPreferences: {
          preload: path.join(__dirname, 'main-preload.cjs'),
          contextIsolation: true,
          nodeIntegration: false,
        },
      });

      mainWindow.on('close', event => {
        if (isQuitting) return;
        if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.webContents) return;
        event.preventDefault();
        mainWindow.webContents.send('app:request-exit');
        if (exitFallbackTimer) clearTimeout(exitFallbackTimer);
        exitFallbackTimer = setTimeout(() => {
          exitFallbackTimer = null;
          isQuitting = true;
          app.quit();
        }, 500);
      });

      mainWindow.webContents.setWindowOpenHandler(({url}) => {
        if (url.startsWith(`http://127.0.0.1:${activePort}`)) {
          return {action: 'allow'};
        }
        void shell.openExternal(url);
        return {action: 'deny'};
      });

      await mainWindow.loadURL(`http://127.0.0.1:${activePort}/`);
      mainWindow.maximize();
      mainWindow.show();
      mainWindow.on('closed', () => {
        mainWindow = null;
      });
    }
  } catch (err) {
    closeSplash();
    dialog.showErrorBox(
      'ไม่สามารถเริ่มต้นระบบได้',
      `${err instanceof Error ? err.message : String(err)}\n\nคุณสามารถเปิดหน้าตั้งค่าใหม่เพื่อตรวจสอบพื้นที่เก็บไฟล์`,
    );
    openWizard();
  } finally {
    closeSplash();
  }
}

ipcMain.handle('wizard:get-config', () => loadConfig());

ipcMain.handle('wizard:pick-folder', async () => {
  const res = await dialog.showOpenDialog({
    title: 'เลือกโฟลเดอร์สำหรับเก็บฐานข้อมูลและเอกสาร',
    properties: ['openDirectory', 'createDirectory'],
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('wizard:pick-sa-json', async () => {
  const res = await dialog.showOpenDialog({
    title: 'เลือกไฟล์ Google Service Account (.json)',
    filters: [{name: 'JSON Files', extensions: ['json']}],
    properties: ['openFile'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(res.filePaths[0], 'utf8'));
    if (!raw.client_email || !raw.private_key) {
      return {error: 'ไฟล์ JSON นี้ไม่ใช่ Service Account Key (ไม่พบ client_email หรือ private_key)'};
    }
    return {email: String(raw.client_email), privateKey: String(raw.private_key)};
  } catch {
    return {error: 'ไม่สามารถอ่านไฟล์ JSON ได้'};
  }
});

ipcMain.handle('wizard:open-folder', async (_e, dir) => {
  if (dir) {
    fs.mkdirSync(dir, {recursive: true});
    await shell.openPath(dir);
  }
});

ipcMain.handle('wizard:save-and-launch', async (_e, input) => {
  try {
    const prev = loadConfig();
    const next = {
      ...prev,
      ...input,
      configured: true,
    };
    saveConfig(next);

    if (app.isPackaged) {
      app.setLoginItemSettings({openAtLogin: Boolean(next.launchOnStartup)});
    }

    if (wizardWindow && !wizardWindow.isDestroyed()) {
      wizardWindow.close();
    }
    await launchMainWorkspace(next);
    return {ok: true};
  } catch (err) {
    return {error: err instanceof Error ? err.message : String(err)};
  }
});

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  } else if (wizardWindow && !wizardWindow.isDestroyed()) {
    wizardWindow.focus();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  stopEmbeddedServer();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    isQuitting = true;
    stopEmbeddedServer();
    app.quit();
  }
});

app.whenReady().then(async () => {
  const cfg = loadConfig();
  if (!cfg.configured) {
    openWizard();
  } else {
    await launchMainWorkspace(cfg);
  }
});
