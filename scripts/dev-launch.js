#!/usr/bin/env node
/* =========================================================================
   npm start / dev.bat 的统一入口。

   背景：这台机器上，Electron 33 的可执行文件路径里只要有中文，进程会在
   启动瞬间退出（0x80000003），窗口不会出现——而项目就放在 E:\hrae报价\ 下。
   应用本身的目录是中文没关系，只有 electron.exe 自己的路径必须全英文。

   所以：exe 路径含中文时，把 Electron 运行时复制到一个纯英文目录
   （%ProgramData%\WatchQuoteDev\electron）再从那里启动，只复制一次。
   ========================================================================= */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, spawnSync } = require('child_process');

const appDir = path.join(__dirname, '..');
const distDir = path.join(appDir, 'node_modules', 'electron', 'dist');
const distExe = path.join(distDir, 'electron.exe');

const hasNonAscii = (p) => /[^\x00-\x7F]/.test(p);

// 用 robocopy 复制（Node 的 fs.cpSync 在这台机器上会直接崩溃 0xC0000409），失败再退回逐文件复制
function copyRuntime(src, dst) {
  try { spawnSync('robocopy', [src, dst, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP'], { stdio: 'ignore' }); } catch (e) { /* 忽略 */ }
  if (fs.existsSync(path.join(dst, 'electron.exe'))) return true;
  try {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, entry.name);
      const d = path.join(dst, entry.name);
      if (entry.isDirectory()) copyRuntime(s, d);
      else fs.copyFileSync(s, d);
    }
  } catch (e) { /* 让调用方判断 */ }
  return fs.existsSync(path.join(dst, 'electron.exe'));
}

function readVersion(dir) {
  try { return fs.readFileSync(path.join(dir, 'version'), 'utf8').trim(); } catch (e) { return ''; }
}

function runtimeRoot() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || os.homedir(), 'WatchQuoteDev'),
    path.join(process.env.ProgramData || 'C:\\ProgramData', 'WatchQuoteDev'),
    path.join(os.tmpdir(), 'WatchQuoteDev')
  ];
  for (const c of candidates) {
    if (hasNonAscii(c)) continue;
    try {
      fs.mkdirSync(c, { recursive: true });
      return c;
    } catch (e) { /* 下一个候选 */ }
  }
  return '';
}

if (!fs.existsSync(distExe)) {
  console.error('');
  console.error('  [错误] 没找到 Electron：' + distExe);
  console.error('  先装依赖：npm install --registry=https://registry.npmmirror.com');
  console.error('');
  process.exit(1);
}

let exe = distExe;

if (hasNonAscii(distExe)) {
  const root = runtimeRoot();
  if (!root) {
    console.error('  [错误] 找不到纯英文路径来放 Electron 运行时。');
    process.exit(1);
  }
  const target = path.join(root, 'electron');
  const want = readVersion(distDir);
  const have = readVersion(target);

  if (want !== have || !fs.existsSync(path.join(target, 'electron.exe'))) {
    console.log('');
    console.log('  首次运行：把 Electron ' + want + ' 复制到');
    console.log('  ' + target);
    console.log('  （约 190 MB，只复制这一次）...');
    try {
      fs.rmSync(target, { recursive: true, force: true });
      fs.mkdirSync(target, { recursive: true });
    } catch (e) { /* 目录可能不存在 */ }
    if (!copyRuntime(distDir, target)) {
      console.error('  [错误] 复制 Electron 失败。');
      console.error('  可以手动把 node_modules\\electron\\dist 里的内容复制到：');
      console.error('  ' + target);
      process.exit(1);
    }
  }
  exe = path.join(target, 'electron.exe');
}

const env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE; // 空字符串也会被 Electron 当成开启 Node 模式

const child = spawn(exe, [appDir], { stdio: 'inherit', env });
child.on('close', (code) => process.exit(typeof code === 'number' ? code : 0));
child.on('error', (err) => {
  console.error('  [错误] 启动失败：' + err.message);
  process.exit(1);
});
