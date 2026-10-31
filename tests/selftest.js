#!/usr/bin/env node
/* =========================================================================
   界面自检：npm run selftest
   用无头 Edge/Chrome 把 renderer 跑起来（假数据），执行 tests/cases.js 里的
   30+ 条断言，输出 PASS/FAIL。有 FAIL 时退出码为 1。
   ========================================================================= */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data', 'quote-data.json');
const CASES = fs.readFileSync(path.join(__dirname, 'cases.js'), 'utf8');

const BROWSERS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
];
const browser = BROWSERS.find((p) => fs.existsSync(p));
if (!browser) {
  console.error('没找到 Edge / Chrome，无法自检。');
  process.exit(2);
}

const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const mock = 'window.__DATA__ = ' + JSON.stringify(data) + ';\n' +
  'const clone = (o) => JSON.parse(JSON.stringify(o));\n' +
  'window.api = {\n' +
  '  loadData: async () => clone(window.__DATA__),\n' +
  '  saveData: async () => ({ ok: true }),\n' +
  '  resetData: async () => clone(window.__DATA__),\n' +
  '  dataFilePath: async () => "C:/selftest.json",\n' +
  '  exportExcel: async () => ({ ok: true, count: 0, dir: "C:/temp" }),\n' +
  '  importExcel: async () => ({ ok: false, canceled: true }),\n' +
  '  printQuote: async () => ({ ok: true }),\n' +
  '  saveQuotePdf: async () => ({ ok: false, canceled: true }),\n' +
  '  openPath: async () => "",\n' +
  '  onMenu: () => {}\n' +
  '};';

const html = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8');
const page = html
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
  .replace('<head>', '<head><base href="/renderer/"><script>try{localStorage.clear()}catch(e){}</script>' +
    '<script>window.__errs=[];window.addEventListener("error",function(e){window.__errs.push("ERR "+e.message+" @"+e.lineno)});' +
    'window.addEventListener("unhandledrejection",function(e){window.__errs.push("REJ "+(e.reason&&e.reason.message||e.reason))});</script>')
  .replace('<body>', '<body>\n<script src="/__mock.js"></script>')
  .replace('</body>', () => '<script>setTimeout(function(){ try { ' + CASES.replace(/<\/script>/g, '<\\/script>') + ' } catch(e) { var p=document.createElement("pre"); p.id="RESULT"; p.textContent="RESULT::\\nTHROW "+e.message; document.body.appendChild(p); } }, 300);</script>\n</body>');

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/__mock.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    return res.end(mock);
  }
  if (url === '/' || url.startsWith('/page')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(page);
  }
  const file = path.join(ROOT, url);
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('nf'); }
    const ext = path.extname(file);
    const type = ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.png' ? 'image/png' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
    res.end(buf);
  });
});

server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  const profile = path.join(os.tmpdir(), 'wq-selftest-' + Date.now());
  const child = spawn(browser, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
    '--window-size=1230,790', '--virtual-time-budget=25000',
    '--user-data-dir=' + profile, '--dump-dom',
    'http://127.0.0.1:' + port + '/page-selftest'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let out = '';
  child.stdout.on('data', (d) => { out += d.toString(); });
  child.stderr.on('data', (d) => { out += d.toString(); });

  const timer = setTimeout(() => { try { child.kill(); } catch (e) {} }, 90000);

  child.on('close', () => {
    clearTimeout(timer);
    server.close();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}

    const m = out.match(/<pre id="RESULT">([\s\S]*?)<\/pre>/);
    if (!m) {
      console.error('没有拿到结果，浏览器输出：');
      console.error(out.slice(-1500));
      process.exit(1);
    }
    const lines = m[1].replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').trim().split('\n');
    console.log('');
    lines.forEach((l) => console.log('  ' + l));
    const fails = lines.filter((l) => l.startsWith('FAIL') || l.startsWith('THROW')).length;
    const passes = lines.filter((l) => l.startsWith('PASS')).length;
    console.log('');
    console.log('  ' + passes + ' passed, ' + fails + ' failed');
    console.log('');
    process.exit(fails ? 1 : 0);
  });
});
