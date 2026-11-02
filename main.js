const electron = require('electron');

// 如果 ELECTRON_RUN_AS_NODE 被设置，Electron 会退化成 Node 进程（没有 app/window），
// 结果就是"只有命令行、没有窗口"。这里给一句人话，而不是抛 TypeError。
if (!electron || !electron.app) {
  console.error('[Watch Repair Quote] Electron 没有以桌面模式启动。');
  console.error('请双击项目根目录的 dev.bat，或在普通命令行里运行 npm start。');
  process.exit(1);
}

const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = electron;
const { autoUpdater } = require('electron-updater');
const path = require('path');
const fs = require('fs');

/* ---------- 依赖解析兜底 ---------- */
/* electron-builder 25 自带的 node-dep-tree 会把「已经提升到顶层、只有一份」的依赖
   误判成版本冲突，打包时塞进 node_modules/<父包>/node_modules/。父包自己 require 得到，
   别的包从顶层找就抛 Cannot find module——v1.0.5 的安装包里 exceljs 就是这么挂的
   （call-bind-apply-helpers 被放到了 call-bind/node_modules 下），点「导出 Excel」
   主进程直接报错，界面上一点反应都没有。
   这里给 require 加一层兜底：正常解析失败时，再到各二级 node_modules 里找一遍。
   只在解析失败时才扫目录、才走这条路，正常运行没有额外开销。 */
(function repairNestedModules() {
  const Module = require('module');
  const resolveFilename = Module._resolveFilename;
  let nestedDirs = null;
  Module._resolveFilename = function (request) {
    try {
      return resolveFilename.apply(this, arguments);
    } catch (err) {
      if (!err || err.code !== 'MODULE_NOT_FOUND' || String(request).startsWith('.') || path.isAbsolute(request)) throw err;
      if (!nestedDirs) {
        nestedDirs = [];
        try {
          const root = path.join(__dirname, 'node_modules');
          for (const name of fs.readdirSync(root)) {
            const dir = path.join(root, name, 'node_modules');
            if (fs.existsSync(dir)) nestedDirs.push(dir);
          }
        } catch (e) { /* 开发目录缺失/权限问题：保持原行为 */ }
      }
      for (const dir of nestedDirs) {
        try { return resolveFilename.call(this, path.join(dir, request)); } catch (e) { /* 换下一个 */ }
      }
      throw err;
    }
  };
})();

const BUILTIN_DATA = path.join(__dirname, 'data', 'quote-data.json');
const USER_DATA_FILE = () => path.join(app.getPath('userData'), 'quote-data.json');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 1000,
    minHeight: 640,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    autoHideMenuBar: false,
    backgroundColor: '#faf9f5',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

/* ---------- 数据读写 ---------- */

function loadData() {
  const file = USER_DATA_FILE();
  if (fs.existsSync(file)) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      dialog.showErrorBox('数据文件损坏', '本地数据文件解析失败，将恢复为内置数据。\n' + e.message);
    }
  }
  return JSON.parse(fs.readFileSync(BUILTIN_DATA, 'utf8'));
}

function saveData(data) {
  fs.mkdirSync(path.dirname(USER_DATA_FILE()), { recursive: true });
  fs.writeFileSync(USER_DATA_FILE(), JSON.stringify(data, null, 2), 'utf8');
}

/* ---------- Excel 导入导出 ---------- */

/* 导出顺序跟界面左侧型号库一致：先按系列（categories 的顺序），再按型号 order。
   之前直接按 models 数组顺序导，后加的老系列型号会孤零零排在表格最后。 */
function modelsForExport(data) {
  const cats = Array.isArray(data.categories) ? data.categories : [];
  const catIndex = (c) => {
    const i = cats.indexOf(c);
    return i === -1 ? 99 : i;
  };
  return (data.models || []).slice().sort((a, b) => {
    const d = catIndex(a.category) - catIndex(b.category);
    return d !== 0 ? d : (a.order || 0) - (b.order || 0);
  });
}

async function exportExcel(data, win) {
  const ExcelJS = require('exceljs');
  const defaultName = `手表维修报价_${new Date().toISOString().slice(0, 10)}.xlsx`;
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: '导出报价 Excel',
    defaultPath: defaultName,
    filters: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }]
  });
  if (canceled || !filePath) return { ok: false, canceled: true };

  const FONT_CN = 'Microsoft YaHei';
  const fontBase = { name: FONT_CN, size: 10.5, color: { argb: 'FF000000' } };
  const fontMuted = { name: FONT_CN, size: 10.5, color: { argb: 'FF737373' } };
  const fontPrice = { name: 'Consolas', size: 10.5, color: { argb: 'FF000000' } };

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Watch Repair Quote';
  wb.lastModifiedBy = 'Watch Repair Quote';
  wb.created = new Date();
  wb.modified = new Date();

  // 显式给 A4 / 横向 / 96dpi / 冻结首行：ExcelJS 默认会写 horizontalDpi=4294967295，
  // 且工作簿里没有 sheetViews；这两个默认值在部分 Excel / WPS 版本上不够保险，写死更稳。
  const ws = wb.addWorksheet('报价', {
    views: [{ state: 'frozen', ySplit: 1 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalDpi: 96,
      verticalDpi: 96,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }
    }
  });

  ws.columns = [
    { header: '分类', key: 'category', width: 20 },
    { header: '型号', key: 'model', width: 24 },
    { header: '维修项目', key: 'item', width: 28 },
    { header: '颜色', key: 'color', width: 12 },
    { header: '价格(元)', key: 'price', width: 11 },
    { header: '备注', key: 'remark', width: 44 }
  ];

  // 表头：粗体 + 浅灰底 + 一条黑发丝线（跟界面同一套视觉）
  const header = ws.getRow(1);
  header.height = 22;
  header.eachCell((cell) => {
    cell.font = { name: FONT_CN, bold: true, size: 11, color: { argb: 'FF000000' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F2F2' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF171717' } } };
  });

  // 一个型号一块：分类 / 型号纵向合并、只出现一次，维修项目一行一条挂在下面；
  // 块与块之间留 8px 空行 + 一条稍深的顶线，避免两类型号糊在一起。
  let rowIndex = 2;
  let count = 0;
  for (const m of modelsForExport(data)) {
    const items = Array.isArray(m.items) ? m.items : [];
    if (!items.length) continue;

    if (rowIndex > 2) {
      ws.getRow(rowIndex).height = 8; // 型号之间的空行
      rowIndex += 1;
    }

    const start = rowIndex;
    items.forEach((q, i) => {
      const row = ws.getRow(rowIndex);
      row.height = 20;
      if (i === 0) {
        row.getCell(1).value = m.category || '未分类';
        row.getCell(2).value = m.name || '未命名型号';
      }
      // 空值写 null，不写空字符串：ExcelJS 会把空串塞进 sharedStrings，
      // 生成 <si><t></t></si>，一些 Excel / WPS 版本会因此提示修复。
      row.getCell(3).value = q.repair_item || '';
      if (q.color) row.getCell(4).value = q.color;
      row.getCell(5).value = Number(q.price) || 0;
      if (q.remark) row.getCell(6).value = q.remark;
      // 价格用常规格式（不要 0.##，Excel 会给整数补一个孤零零的小数点），
      // 数字沿用界面同款等宽字体，颜色和正文一致
      row.getCell(5).numFmt = 'General';
      row.getCell(5).font = fontPrice;
      row.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
      row.getCell(3).font = fontBase;
      row.getCell(4).font = fontMuted;
      row.getCell(6).font = fontMuted;
      row.getCell(3).alignment = { vertical: 'middle' };
      row.getCell(4).alignment = { vertical: 'middle' };
      row.getCell(6).alignment = { vertical: 'middle' };
      rowIndex += 1;
      count += 1;
    });
    const end = rowIndex - 1;

    // 一个型号只有一条项目时不用合并
    if (end > start) {
      ws.mergeCells(start, 1, end, 1);
      ws.mergeCells(start, 2, end, 2);
    }
    // 合并后的型号贴在块首，和第一条项目对齐，读起来是「这个型号带下面这些项目」
    ws.getRow(start).getCell(1).alignment = { vertical: 'top', horizontal: 'left' };
    ws.getRow(start).getCell(2).alignment = { vertical: 'top', horizontal: 'left' };
    ws.getRow(start).getCell(1).font = fontMuted;
    ws.getRow(start).getCell(2).font = { name: FONT_CN, bold: true, size: 11, color: { argb: 'FF000000' } };

    // 本块每一行的浅灰下边线；块首再加一条稍深的顶线
    for (let r = start; r <= end; r++) {
      const row = ws.getRow(r);
      const border = { bottom: { style: 'thin', color: { argb: 'FFEFEFEF' } } };
      if (r === start) border.top = { style: 'thin', color: { argb: 'FFD4D4D4' } };
      for (let c = 1; c <= 6; c++) row.getCell(c).border = border;
    }
  }

  await wb.xlsx.writeFile(filePath);
  return { ok: true, filePath, dir: path.dirname(filePath), count };
}

async function importExcel(win) {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: '导入报价 Excel',
    filters: [{ name: 'Excel 工作簿', extensions: ['xlsx', 'xls'] }],
    properties: ['openFile']
  });
  if (canceled || !filePaths.length) return { ok: false, canceled: true };

  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePaths[0]);
  const ws = wb.getWorksheet(1);
  if (!ws) return { ok: false, error: '无法读取工作表' };

  // 找到表头行（前 5 行内匹配 分类/型号/维修项目）
  const headerMap = { category: -1, model: -1, item: -1, color: -1, price: -1, remark: -1 };
  const aliases = {
    category: ['分类', '系列'],
    model: ['型号', '设备型号', '手表型号'],
    item: ['维修项目', '项目'],
    color: ['颜色'],
    price: ['价格', '价格(元)', '价格（元）', '报价'],
    remark: ['备注', '说明']
  };
  let headerRow = -1;
  for (let r = 1; r <= Math.min(5, ws.rowCount); r++) {
    const row = ws.getRow(r);
    let hit = 0;
    row.eachCell((cell, col) => {
      const text = String(cell.value ?? '').trim();
      for (const key of Object.keys(aliases)) {
        if (aliases[key].includes(text) && headerMap[key] === -1) { headerMap[key] = col; hit++; }
      }
    });
    if (headerMap.model !== -1 && headerMap.item !== -1) { headerRow = r; break; }
    Object.keys(headerMap).forEach(k => headerMap[k] = -1);
  }
  if (headerRow === -1) return { ok: false, error: '未找到表头（需要「型号」和「维修项目」列）' };

  const models = [];
  const byName = new Map();
  const categories = [];
  // 导出的表是「一个型号一块」：分类/型号纵向合并，后面的项目行是空的。
  // 读取时沿用上一个型号，否则合并出来的项目会全部丢掉。
  let lastModel = '';
  let lastCategory = '';
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const get = (key) => {
      const col = headerMap[key];
      if (col === -1) return '';
      let v = row.getCell(col).value;
      if (v && typeof v === 'object' && v.result !== undefined) v = v.result;
      if (v && typeof v === 'object' && v.text !== undefined) v = v.text;
      return v === null || v === undefined ? '' : String(v).trim();
    };
    const rawModel = get('model');
    const rawCategory = get('category');
    const itemName = get('item');
    if (!rawModel && !itemName) continue; // 空行 / 型号之间的间隔行
    if (!itemName) continue; // 只有型号没有项目的行跳过
    if (rawModel) {
      lastModel = rawModel;
      lastCategory = rawCategory || lastCategory || '未分类';
    }
    if (!lastModel) continue; // 没有型号的孤立项目，跳过
    let m = byName.get(lastModel);
    if (!m) {
      const cat = lastCategory || '未分类';
      m = { id: 'im' + (models.length + 1), name: lastModel, category: cat, order: models.length, items: [] };
      byName.set(lastModel, m);
      models.push(m);
      if (!categories.includes(cat)) categories.push(cat);
    }
    const priceText = get('price').replace(/[^\d.\-]/g, '');
    const price = Math.round(parseFloat(priceText || '0') * 100) / 100;
    m.items.push({
      id: m.id + '-' + (m.items.length + 1),
      repair_item: itemName,
      color: get('color'),
      price: isNaN(price) ? 0 : price,
      remark: get('remark')
    });
  }
  if (!models.length) return { ok: false, error: '表格中没有可导入的报价行' };
  return { ok: true, models, categories, filePath: filePaths[0] };
}

/* ---------- 报价单打印 / 导出 PDF ---------- */

async function renderQuoteDoc(win, html) {
  const { BrowserWindow } = require('electron');
  const printWin = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await printWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  return printWin;
}

async function printQuoteHtml(event, html) {
  const win = BrowserWindow.fromWebContents(event.sender);
  const printWin = await renderQuoteDoc(win, html);
  printWin.webContents.print({ printBackground: true, margins: { marginType: 'default' } }, () => {
    printWin.destroy();
  });
  return { ok: true };
}

async function saveQuotePdf(event, html) {
  const win = BrowserWindow.fromWebContents(event.sender);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: '报价单保存为 PDF',
    defaultPath: `报价单_${stamp}.pdf`,
    filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  const printWin = await renderQuoteDoc(win, html);
  try {
    const buffer = await printWin.webContents.printToPDF({
      printBackground: true,
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
      pageSize: 'A4'
    });
    fs.writeFileSync(filePath, buffer);
    return { ok: true, filePath };
  } finally {
    // 生成失败也别把隐藏窗口留在后台
    if (!printWin.isDestroyed()) printWin.destroy();
  }
}

/* ---------- 自动更新 ---------- */

let manualUpdateCheck = false;

function setupUpdater() {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  try {
    const token = fs.readFileSync(path.join(app.getPath('userData'), 'update-token.txt'), 'utf8').trim();
    if (token) {
      autoUpdater.setFeedURL({ provider: 'github', owner: 'uaatb', repo: 'watch-quote', private: true, token });
    }
  } catch (e) { /* 无令牌文件时使用打包内的默认源 */ }

  autoUpdater.on('update-available', (info) => {
    dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: '发现新版本',
      message: `发现新版本 v${info.version}（当前 v${app.getVersion()}）`,
      detail: '是否现在下载？下载完成后可选择立即重启安装。',
      buttons: ['立即下载', '下次再说'],
      defaultId: 0,
      cancelId: 1
    }).then(({ response }) => {
      if (response === 0) {
        autoUpdater.downloadUpdate().catch((err) => {
          dialog.showErrorBox('下载失败', String((err && err.message) || err));
        });
      }
    });
  });

  autoUpdater.on('update-not-available', () => {
    if (manualUpdateCheck) {
      manualUpdateCheck = false;
      dialog.showMessageBox(mainWindow, {
        type: 'info',
        title: '检查更新',
        message: `已是最新版本（v${app.getVersion()}）`
      });
    }
  });

  autoUpdater.on('update-downloaded', (info) => {
    dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: '更新就绪',
      message: `新版本 v${info.version} 已下载完成`,
      detail: '立即重启并安装新版本？',
      buttons: ['立即重启安装', '下次启动时自动安装'],
      defaultId: 0,
      cancelId: 1
    }).then(({ response }) => {
      if (response === 0) autoUpdater.quitAndInstall(true, true);
    });
  });

  autoUpdater.on('error', () => { /* 自动检查失败保持静默，手动检查在 promise 中报错 */ });

  // 启动 5 秒后静默检查一次
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 5000);
}

function checkUpdateManual() {
  manualUpdateCheck = true;
  autoUpdater.checkForUpdates().catch((err) => {
    manualUpdateCheck = false;
    dialog.showErrorBox('检查更新失败', String((err && err.message) || err));
  });
}

/* ---------- 菜单 ---------- */

function send(channel, payload) {
  if (mainWindow) mainWindow.webContents.send(channel, payload);
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: '文件(&F)',
      submenu: [
        { label: '新建报价单(&N)', accelerator: 'CmdOrCtrl+N', click: () => send('menu', 'new-quote') },
        { type: 'separator' },
        { label: '导入 Excel(&I)…', click: () => send('menu', 'import-excel') },
        { label: '导出 Excel(&E)…', accelerator: 'CmdOrCtrl+S', click: () => send('menu', 'export-excel') },
        { type: 'separator' },
        isMac ? { role: 'close', label: '关闭(&W)' } : { role: 'quit', label: '退出(&X)' }
      ]
    },
    {
      label: '编辑(&E)',
      submenu: [
        { label: '新增型号(&M)…', accelerator: 'CmdOrCtrl+Shift+N', click: () => send('menu', 'add-model') },
        { label: '新增报价条目(&A)…', click: () => send('menu', 'add-item') },
        { type: 'separator' },
        { label: '编辑选中(&T)…', accelerator: 'CmdOrCtrl+Enter', click: () => send('menu', 'edit-selected') },
        { label: '删除选中(&D)', accelerator: 'CmdOrCtrl+D', click: () => send('menu', 'delete-selected') },
        { type: 'separator' },
        { label: '恢复内置数据(&R)…', click: () => send('menu', 'reset-data') }
      ]
    },
    {
      label: '查看(&V)',
      submenu: [
        { label: '刷新(&R)', accelerator: 'F5', click: () => send('menu', 'refresh') },
        { role: 'zoomIn', label: '放大(&I)' },
        { role: 'zoomOut', label: '缩小(&O)' },
        { role: 'resetZoom', label: '重置缩放(&0)' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏(&F)' }
      ]
    },
    {
      label: '工具(&T)',
      submenu: [
        { label: '打印报价单(&P)…', accelerator: 'CmdOrCtrl+P', click: () => send('menu', 'print-quote') },
        { label: '报价单另存为 PDF(&S)…', click: () => send('menu', 'save-pdf') },
        { type: 'separator' },
        { label: '检查更新(&U)', click: () => checkUpdateManual() }
      ]
    },
    {
      label: '帮助(&H)',
      submenu: [
        {
          label: '关于(&A)',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '关于',
              message: '手表维修报价',
              detail: `版本 ${app.getVersion()}\n智能手表维修报价管理工具\n\n查询 · 维护 · 报价单 · Excel 导入导出\n\n数据保存在本地：\n` + USER_DATA_FILE(),
              icon: path.join(__dirname, 'build', 'icon.png')
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------- IPC 注册 ---------- */

function registerIpc() {
  ipcMain.handle('data:load', () => loadData());
  ipcMain.handle('data:save', (_e, data) => { saveData(data); return { ok: true }; });
  ipcMain.handle('data:reset', () => {
    const builtin = JSON.parse(fs.readFileSync(BUILTIN_DATA, 'utf8'));
    saveData(builtin);
    return builtin;
  });
  ipcMain.handle('data:filePath', () => USER_DATA_FILE());
  // 导入导出统一把异常转成 { ok:false, error }：ipcMain.handle 抛出去会变成
  // 渲染进程里一个没人处理的 Promise 拒绝，界面看上去就是「点了没反应」。
  ipcMain.handle('excel:export', async (e, data) => {
    try {
      return await exportExcel(data || loadData(), BrowserWindow.fromWebContents(e.sender));
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });
  ipcMain.handle('excel:import', async (e) => {
    try {
      return await importExcel(BrowserWindow.fromWebContents(e.sender));
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });
  // 打印/PDF 同样把异常转成 { ok:false, error }，别让它变成渲染进程里
  // 一个没人处理的拒绝——那样用户只会看到「点了没反应」。
  ipcMain.handle('quote:print', async (event, html) => {
    try {
      return await printQuoteHtml(event, html);
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });
  ipcMain.handle('quote:savePdf', async (event, html) => {
    try {
      return await saveQuotePdf(event, html);
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err) };
    }
  });
  ipcMain.handle('shell:openPath', (_e, p) => shell.openPath(p));
}

// 单实例锁：两个窗口同时改同一份数据文件会互相覆盖（后写的赢），
// 所以第二次启动只把已有窗口拉到前面，不再开新进程。
const gotSingleInstance = app.requestSingleInstanceLock();

if (!gotSingleInstance) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    registerIpc();
    buildMenu();
    createWindow();
    setupUpdater();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
