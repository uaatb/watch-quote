#!/usr/bin/env node
/* =========================================================================
   浏览器预览：把 renderer 用假数据跑起来，方便在 Chrome/Edge 里点一遍。
   用法：npm run preview   → 打开终端里打印的地址
   不会读写 %APPDATA% 的真实数据。
   ========================================================================= */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const ROOT = path.join(__dirname, '..');
const RENDERER = path.join(ROOT, 'renderer');
const DATA_FILE = path.join(ROOT, 'data', 'quote-data.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml'
};

const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));

const mockApi = [
  'window.__DATA__ = ' + JSON.stringify(data) + ';',
  'window.__MEM__ = JSON.parse(JSON.stringify(window.__DATA__));',
  'const clone = (o) => JSON.parse(JSON.stringify(o));',
  'window.api = {',
  '  loadData: async () => clone(window.__MEM__),',
  '  saveData: async (d) => { window.__MEM__ = clone(d); console.log("[preview] 已保存（仅内存）"); return { ok: true }; },',
  '  resetData: async () => clone(window.__DATA__),',
  '  dataFilePath: async () => "（预览模式）不会写入 %APPDATA%\\手表维修报价\\quote-data.json",',
  '  exportExcel: async () => ({ ok: false, error: "预览模式不导出 Excel，请在桌面应用里操作" }),',
  '  importExcel: async () => ({ ok: false, error: "预览模式不导入 Excel，请在桌面应用里操作" }),',
  '  printQuote: async () => { window.print(); return { ok: true }; },',
  '  saveQuotePdf: async () => ({ ok: false, error: "预览模式不导出 PDF，请在桌面应用里操作" }),',
  '  openPath: async () => "",',
  '  onMenu: () => {}',
  '};'
].join('\n');

function buildPage() {
  let html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
  html = html
    .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
    .replace('<head>', '<head><base href="/renderer/">')
    .replace('<body>', '<body>\n<script src="/__mock.js"></script>')
    .replace('</body>', '<div style="position:fixed;right:16px;bottom:40px;z-index:80;background:#000;color:#fff;'
      + 'font:11px system-ui;padding:6px 14px;border-radius:999px;pointer-events:none">预览模式 · 不写入本地数据文件</div>\n</body>');
  return html;
}

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(url.parse(req.url).pathname);

  if (pathname === '/' || pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(buildPage());
  }

  if (pathname === '/__mock.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(mockApi);
  }

  const file = path.join(RENDERER, pathname.replace(/^\/renderer\//, ''));
  if (!file.startsWith(RENDERER)) { res.writeHead(403); return res.end('forbidden'); }

  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(buf);
  });
});

const base = Number(process.env.PORT) || 7788;
let port = base;
let tries = 0;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && tries < 10) {
    tries += 1;
    port = base + tries;
    server.listen(port, '127.0.0.1');
  } else {
    console.error(err.message);
    process.exit(1);
  }
});

server.on('listening', () => {
  console.log('');
  console.log('  手表维修报价 · 界面预览（假数据，随便点）');
  console.log('');
  console.log('  http://127.0.0.1:' + port);
  console.log('');
  console.log('  Ctrl+C 结束');
  console.log('');
});

server.listen(port, '127.0.0.1');
