#!/usr/bin/env node
/* =========================================================================
   打包产物实测：npm run verify:package [-- --no-build] [-- --keep]

   为什么要有它：npm run selftest 跑的是渲染层 + 假的 window.api，
   「打包后少了某个依赖」只有真打包、真启动才暴露（v1.0.5 导出事故就是这么漏的）。

   三条纪律：
   1. 不碰安装版：只在 .verify-tmp 里跑自己打的包；
   2. 不碰真实数据：WQ_USER_DATA 指向 .verify-tmp 里的临时目录，前后比对真实文件哈希；
   3. 真点：导出 / 导入 / 另存 PDF 都走原生保存框，读提示条、校验落盘文件。
   ========================================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..');
const REPO_PARENT = path.dirname(REPO);
const REPO_NAME = path.basename(REPO);
const APP_NAME = '手表维修报价';

const args = process.argv.slice(2);
const NO_BUILD = args.includes('--no-build');
const KEEP = args.includes('--keep');
const EXE_ARG = (args.find((a) => a.startsWith('--exe=')) || '').slice(6).replace(/^"|"$/g, '');
const ATTACH = (args.find((a) => a.startsWith('--attach=')) || '').slice(9);
const DATA_ARG = (args.find((a) => a.startsWith('--data-dir=')) || '').slice(11).replace(/^"|"$/g, '');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);

const TMP = path.join(REPO, '.verify-tmp', stamp);
const PKG_DIR = path.join(TMP, 'build');
const DATA_DIR = DATA_ARG ? path.resolve(DATA_ARG) : path.join(TMP, 'userdata');
const EXPORT_FILE = path.join(TMP, 'export-check.xlsx');
const PDF_FILE = path.join(TMP, 'quote-check.pdf');
const REAL_DATA = path.join(process.env.APPDATA || '', APP_NAME, 'quote-data.json');

let port = ATTACH ? Number(ATTACH) : 9600 + Math.floor(Math.random() * 300);
let child = null;
let runRoot = '';
let passed = 0;
const failures = [];

function log(ok, name, extra) {
  if (ok) { passed += 1; console.log('  PASS ' + name + (extra ? ' [' + extra + ']' : '')); }
  else { failures.push(name + (extra ? ' [' + extra + ']' : '')); console.log('  FAIL ' + name + (extra ? ' [' + extra + ']' : '')); }
}

function hash(file) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
  catch (e) { return null; }
}

function rmrf(p) {
  try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}

// fs.cpSync 在这台机器上会 EIO（产物是 electron-builder 刚生成的 exe），robocopy 稳
function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  const r = spawnSync('robocopy', [src, dst, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:1'], { stdio: 'ignore' });
  if (r.status === null || r.status >= 8) throw new Error('复制打包产物失败（robocopy exit ' + r.status + '）');
}

function killTree() {
  if (!child || child.killed) return;
  try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) { /* ignore */ }
  child = null;
}

/* ---------- 运行目录 ----------
   这台机器的 Electron 从中文路径启动会瞬间退出（0x80000003），仓库却在 E:\\hrae报价 下，
   所以默认把产物复制到一个英文临时目录再跑；受限环境（写不了 %TEMP%）可以用 --exe= 指定
   已经放在英文路径上的产物，脚本只负责启动和验证。 */
function pickRunRoot() {
  for (const base of [os.tmpdir(), 'C:\\Users\\Public', 'C:\\']) {
    if (!base || /[^\x00-\x7F]/.test(base)) continue;
    try {
      const dir = path.join(base, 'wq-verify-' + stamp);
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    } catch (e) { /* 换下一个 */ }
  }
  throw new Error('没有可写的英文临时目录；请把 win-unpacked 复制到英文路径后加 --exe=<exe 路径> 重跑');
}

/* ---------- 打包 ---------- */
async function buildPackage() {
  if (NO_BUILD) {
    const existing = path.join(TMP, 'build', 'win-unpacked');
    if (!fs.existsSync(existing)) throw new Error('没有现成产物：去掉 --no-build 重跑');
    return existing;
  }
  console.log('  打包中（electron-builder --dir）…');
  const { build } = require('electron-builder');
  await build({ dir: true, config: { directories: { output: PKG_DIR } } });
  return path.join(PKG_DIR, 'win-unpacked');
}

/* ---------- CDP ---------- */
function targets() {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/json/list' }, (res) => {
      let d = ''; res.on('data', (c) => (d += c));
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.setTimeout(1500, () => req.destroy(new Error('timeout')));
  });
}

async function connect() {
  let target = null;
  for (let i = 0; i < 120 && !target; i += 1) {
    try { const list = await targets(); target = list.find((t) => t.type === 'page'); } catch (e) { /* 还没起来 */ }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('等不到调试端口，应用可能没启动');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  const send = (method, params) => new Promise((resolve) => {
    const i = ++id; pending.set(i, resolve);
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) throw new Error('页面执行出错: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result && r.result.result && r.result.result.value;
  };
  return { evaluate, close: () => { try { ws.close(); } catch (e) { /* ignore */ } } };
}

async function waitForToast(page, re, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const text = await page.evaluate("[...document.querySelectorAll('.toast-msg')].map(t => t.textContent).join(' | ')");
    if (text && re.test(text)) return text;
    await sleep(200);
  }
  return '';
}

/* ---------- 原生对话框（scripts/lib/win-dialog.ps1） ---------- */
function fillDialog(title, button, file) {
  const r = spawnSync('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'lib', 'win-dialog.ps1'),
    '-Title', title, '-ButtonPrefix', button, '-Path', file
  ], { encoding: 'utf8', timeout: 30000 });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  if (!/DIALOG_OK/.test(out)) throw new Error('保存框操作失败: ' + out.slice(0, 200));
}

/* ---------- 主流程 ---------- */
(async () => {
  console.log('\n  打包产物验证（临时目录 ' + TMP + '）\n');
  const realBefore = hash(REAL_DATA);

  let page;
  if (ATTACH) {
    // 只验证「已经起好的那份」，打包/启动交给外部（受限环境、或 CI 里已有实例）
    console.log('  连接到已启动的实例，端口 ' + port + '，数据目录 ' + DATA_DIR + '\n');
    page = await connect();
  } else {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.copyFileSync(path.join(REPO, 'data', 'quote-data.json'), path.join(DATA_DIR, 'quote-data.json'));

    let exePath = EXE_ARG;
    if (!exePath) {
      const unpacked = await buildPackage();
      runRoot = pickRunRoot();
      console.log('  复制到英文目录 ' + runRoot + ' …');
      copyTree(unpacked, path.join(runRoot, 'app'));
      exePath = path.join(runRoot, 'app', APP_NAME + '.exe');
    }
    if (!fs.existsSync(exePath)) throw new Error('找不到 exe: ' + exePath);
    console.log('  启动 ' + exePath + '\n');

    const env = Object.assign({}, process.env, { WQ_USER_DATA: DATA_DIR });
    delete env.ELECTRON_RUN_AS_NODE;
    const errLog = path.join(TMP, 'app-stderr.log');
    const errFd = fs.openSync(errLog, 'w');
    child = spawn(exePath, ['--remote-debugging-port=' + port], { env, stdio: ['ignore', 'ignore', errFd] });

    try {
      page = await connect();
    } catch (e) {
      let extra = '';
      try { extra = fs.readFileSync(errLog, 'utf8').slice(-400); } catch (e2) { /* ignore */ }
      throw new Error(e.message + '（' + exePath + '）' + (extra ? '\n  ' + extra : ''));
    }
  }
  const fixture = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'quote-data.json'), 'utf8'));
  const fixtureItems = fixture.models.reduce((s, m) => s + m.items.length, 0);
  await sleep(1200);

  // 1. 数据隔离 + 启动
  const filePath = await page.evaluate('window.api.dataFilePath()');
  log(String(filePath).toLowerCase().startsWith(DATA_DIR.toLowerCase()), 'userData 指向临时目录', String(filePath));
  const models = await page.evaluate("document.getElementById('st-models').textContent");
  const items = await page.evaluate("document.getElementById('st-items').textContent");
  log(models === String(fixture.models.length) && items === String(fixtureItems), '启动读到测试数据', models + ' 型号 / ' + items + ' 条');

  // 2. 导出
  await page.evaluate("document.getElementById('btn-export').click()");
  fillDialog('导出报价 Excel', '保存', EXPORT_FILE);
  let toast = await waitForToast(page, /已导出 \d+ 条报价/);
  log(/已导出 \d+ 条报价/.test(toast), '导出有提示', toast);
  const exported = fs.existsSync(EXPORT_FILE) && fs.statSync(EXPORT_FILE).size > 4000;
  log(exported, '导出文件已生成', fs.existsSync(EXPORT_FILE) ? fs.statSync(EXPORT_FILE).size + ' bytes' : 'missing');
  if (exported) {
    const ExcelJS = require(path.join(REPO, 'node_modules', 'exceljs'));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(EXPORT_FILE);
    const ws = wb.getWorksheet(1);
    let rows = 0;
    for (let r = 2; r <= ws.rowCount; r += 1) {
      const v = ws.getRow(r).getCell(3).value;
      if (v !== null && v !== undefined && String(v).trim() !== '') rows += 1;
    }
    log(rows === fixtureItems, '导出行数完整', rows + ' / ' + fixtureItems);
  }

  // 3. 导入（拿刚导出的文件回灌）
  await page.evaluate("document.getElementById('btn-import').click()");
  fillDialog('导入报价 Excel', '打开', EXPORT_FILE);
  let confirmOpen = false;
  for (let i = 0; i < 40 && !confirmOpen; i += 1) {
    confirmOpen = await page.evaluate("document.getElementById('dlg-confirm').open");
    if (!confirmOpen) await sleep(200);
  }
  log(confirmOpen, '导入弹确认框');
  if (confirmOpen) await page.evaluate("document.getElementById('confirm-ok').click()");
  toast = await waitForToast(page, /已导入 \d+ 个型号/);
  log(/已导入 \d+ 个型号/.test(toast), '导入有提示', toast);

  // 4. 另存 PDF
  await page.evaluate("(() => { const m = state.data.models[0]; state.cart = [{ modelId: m.id, itemId: m.items[0].id, qty: 2 }]; renderCart(); renderBadge(); })()");
  await page.evaluate("document.getElementById('btn-save-pdf').click()");
  fillDialog('报价单保存为 PDF', '保存', PDF_FILE);
  toast = await waitForToast(page, /PDF 已保存/);
  log(/PDF 已保存/.test(toast), 'PDF 有提示', toast);
  log(fs.existsSync(PDF_FILE) && fs.statSync(PDF_FILE).size > 1000, 'PDF 文件已生成', fs.existsSync(PDF_FILE) ? fs.statSync(PDF_FILE).size + ' bytes' : 'missing');

  // 5. 真实数据零改动
  const realAfter = hash(REAL_DATA);
  log(realBefore === realAfter, '真实数据文件未被改动', realBefore === realAfter ? 'hash 一致' : 'HASH 变了');

  page.close();
})().then(() => {
  killTree();
  if (!KEEP) { rmrf(TMP); if (runRoot) rmrf(runRoot); }
  console.log('\n  ' + passed + ' passed, ' + failures.length + ' failed\n');
  process.exit(failures.length ? 1 : 0);
}).catch((err) => {
  console.log('\n  FAIL ' + (err && err.message ? err.message : err));
  killTree();
  if (!KEEP) { rmrf(TMP); if (runRoot) rmrf(runRoot); }
  process.exit(1);
});
