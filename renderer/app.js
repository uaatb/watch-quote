/* ===== 手表维修报价 · 渲染层逻辑 ===== */
'use strict';

const $ = (id) => document.getElementById(id);

const state = {
  data: null,              // { version, shop, categories, models: [{id,name,category,order,items:[{id,repair_item,color,price,remark}]}] }
  selectedModelId: null,
  selectedItemId: null,
  search: '',
  filterCat: '',
  filterItem: '',
  quote: [],               // [{ modelId, itemId, qty }]
  view: 'browse'
};

const COLOR_HEX = {
  '黑': '#2b2b2b', '银': '#b9bdc2', '金': '#c9a227', '绿': '#3a8a4a',
  '蓝': '#2f6bd8', '红': '#c42b1c', '灰': '#9a9a9a', '白': '#f2f2f2',
  '紫': '#7b5bd6', '橙': '#e07b39', '棕': '#8a6a4b', '粉': '#e8a0b4'
};

function colorDot(color) {
  if (!color) return '';
  let hex = '#c3c7cb';
  for (const key of Object.keys(COLOR_HEX)) {
    if (color.includes(key)) { hex = COLOR_HEX[key]; break; }
  }
  return `<span class="color-dot" style="background:${hex}"></span>`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

/* ---------- 持久化 ---------- */

let saveTimer = null;
function persist() {
  setStatus('st-save', '保存中…', 'st-dirty');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await window.api.saveData(state.data);
    setStatus('st-save', '已保存 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }), 'st-ok');
  }, 400);
}

function setStatus(id, text, cls) {
  const el = $(id);
  el.textContent = text;
  el.className = cls || '';
}

/* ---------- 工具 ---------- */

const allItems = () => state.data.models.flatMap((m) => m.items);
const findModel = (id) => state.data.models.find((m) => m.id === id);

function itemMatches(q) {
  const s = state.search.trim().toLowerCase();
  if (!s) return true;
  return (q.repair_item + ' ' + q.color + ' ' + (q.remark || '') + ' ' + String(q.price)).toLowerCase().includes(s);
}
function itemInFilter(q) {
  return !state.filterItem || q.repair_item === state.filterItem;
}

function modelMatches(m) {
  if (state.filterCat && m.category !== state.filterCat) return false;
  const s = state.search.trim().toLowerCase();
  if (!s && !state.filterItem) return true;
  if (s && m.name.toLowerCase().includes(s)) return true;
  return m.items.some((q) => itemMatches(q) && itemInFilter(q));
}

function distinctRepairItems() {
  const set = new Set();
  allItems().forEach((q) => set.add(q.repair_item));
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

/* ---------- 渲染 ---------- */

function renderModelList() {
  const box = $('model-list');
  box.innerHTML = '';
  const groups = new Map();
  state.data.models
    .slice()
    .sort((a, b) => (a.category === b.category ? (a.order ?? 0) - (b.order ?? 0) : state.data.categories.indexOf(a.category) - state.data.categories.indexOf(b.category)))
    .filter(modelMatches)
    .forEach((m) => {
      if (!groups.has(m.category)) groups.set(m.category, []);
      groups.get(m.category).push(m);
    });

  if (!groups.size) {
    box.innerHTML = '<div class="empty-hint">没有匹配的型号</div>';
    return;
  }

  for (const [cat, models] of groups) {
    const g = document.createElement('div');
    g.className = 'cat-group';
    g.innerHTML = `<div class="cat-name">${esc(cat)}</div>`;
    models.forEach((m) => {
      const row = document.createElement('div');
      row.className = 'model-row' + (m.id === state.selectedModelId ? ' selected' : '');
      row.dataset.modelId = m.id;
      row.innerHTML = `<span class="m-name">${esc(m.name)}</span><span class="m-count">${m.items.length}</span>`;
      row.addEventListener('click', () => {
        state.selectedModelId = m.id;
        state.selectedItemId = null;
        renderAll();
      });
      g.appendChild(row);
    });
    box.appendChild(g);
  }
}

function visibleItems(m) {
  return m.items.filter((q) => itemMatches(q) && itemInFilter(q));
}

function renderTable() {
  const tbody = $('quote-tbody');
  const m = findModel(state.selectedModelId);
  const hint = $('empty-hint');

  if (!m) {
    $('model-title').textContent = '请选择左侧型号';
    $('model-meta').textContent = '';
    tbody.innerHTML = '';
    hint.classList.remove('hidden');
    return;
  }

  const items = visibleItems(m);
  $('model-title').textContent = m.name;
  $('model-meta').textContent = `${m.category} · 共 ${m.items.length} 条报价` + (items.length !== m.items.length ? ` · 筛选出 ${items.length} 条` : '');

  hint.classList.toggle('hidden', items.length > 0);
  tbody.innerHTML = '';

  items.forEach((q) => {
    const inQuote = state.quote.some((r) => r.modelId === m.id && r.itemId === q.id);
    const tr = document.createElement('tr');
    tr.dataset.itemId = q.id;
    tr.className = q.id === state.selectedItemId ? 'selected' : '';
    tr.innerHTML = `
      <td class="col-check"><input type="checkbox" data-check="${q.id}" ${inQuote ? 'checked' : ''}></td>
      <td>${esc(q.repair_item)}</td>
      <td>${q.color ? `<span class="color-tag">${colorDot(q.color)}${esc(q.color)}</span>` : '<span class="remark-empty">—</span>'}</td>
      <td class="col-price price-cell">¥${q.price}</td>
      <td class="col-remark">${q.remark ? esc(q.remark) : ''}</td>`;
    tr.addEventListener('click', (e) => {
      if (e.target.matches('input[type=checkbox]')) return;
      state.selectedItemId = q.id;
      renderTable();
    });
    tr.addEventListener('dblclick', () => { state.selectedItemId = q.id; openItemDialog(m, q); });
    tr.querySelector('input[type=checkbox]').addEventListener('change', (e) => {
      toggleQuoteItem(m, q, e.target.checked);
    });
    tbody.appendChild(tr);
  });
}

function renderStatus() {
  $('st-models').textContent = `型号 ${state.data.models.length}`;
  $('st-items').textContent = `报价 ${allItems().length} 条`;
  const m = findModel(state.selectedModelId);
  $('st-selection').textContent = m ? `选中：${m.name}` : '';
}

function renderQuoteBadge() {
  const b = $('quote-badge');
  const n = state.quote.length;
  b.textContent = n;
  b.classList.toggle('hidden', n === 0);
}

function renderQuoteView() {
  const tbody = $('quote-items-tbody');
  const empty = $('quote-empty');
  tbody.innerHTML = '';

  const rows = state.quote.map((r, idx) => {
    const m = findModel(r.modelId);
    const q = m && m.items.find((x) => x.id === r.itemId);
    if (!m || !q) return null;
    return { idx, m, q, qty: r.qty };
  }).filter(Boolean);

  empty.classList.toggle('hidden', rows.length > 0);

  rows.forEach(({ idx, m, q, qty }) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${esc(m.name)}</td>
      <td>${esc(q.repair_item)}</td>
      <td>${q.color ? `<span class="color-tag">${colorDot(q.color)}${esc(q.color)}</span>` : '—'}</td>
      <td class="col-price price-cell">¥${q.price}</td>
      <td class="col-qty"><input class="qty-input" type="text" inputmode="numeric" value="${qty}" data-idx="${idx}"></td>
      <td class="col-price price-cell">¥${(q.price * qty).toFixed(q.price % 1 ? 2 : 0)}</td>
      <td class="col-op"><button class="link-del" data-del="${idx}">移除</button></td>`;
    tr.querySelector('.qty-input').addEventListener('change', (e) => {
      const v = Math.max(1, parseInt(e.target.value, 10) || 1);
      state.quote[idx].qty = v;
      e.target.value = v;
      renderQuoteView();
    });
    tr.querySelector('.link-del').addEventListener('click', () => {
      state.quote.splice(idx, 1);
      renderAll();
    });
    tbody.appendChild(tr);
  });

  const total = rows.reduce((s, r) => s + r.q.price * r.qty, 0);
  $('qs-total').textContent = '¥' + (Number.isInteger(total) ? total : total.toFixed(2));
}

function renderFilters() {
  const catSel = $('filter-cat');
  const cur = state.filterCat;
  catSel.innerHTML = '<option value="">全部分类</option>' +
    state.data.categories.map((c) => `<option value="${esc(c)}" ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');

  const itemSel = $('filter-item');
  const curI = state.filterItem;
  const curText = itemSel.value;
  itemSel.innerHTML = '<option value="">全部项目</option>' +
    distinctRepairItems().map((i) => `<option value="${esc(i)}" ${i === curI ? 'selected' : ''}>${esc(i)}</option>`).join('');
  if (!curI && curText) itemSel.value = curText;

  $('cat-list').innerHTML = state.data.categories.map((c) => `<option value="${esc(c)}">`).join('');
  $('model-list-dl').innerHTML = state.data.models.map((m) => `<option value="${esc(m.name)}">`).join('');
}

function renderAll() {
  renderFilters();
  renderModelList();
  renderTable();
  renderStatus();
  renderQuoteBadge();
  if (state.view === 'quote') renderQuoteView();
}

/* ---------- 报价单购物车 ---------- */

function toggleQuoteItem(m, q, checked) {
  if (checked) {
    if (!state.quote.some((r) => r.modelId === m.id && r.itemId === q.id)) {
      state.quote.push({ modelId: m.id, itemId: q.id, qty: 1 });
    }
  } else {
    state.quote = state.quote.filter((r) => !(r.modelId === m.id && r.itemId === q.id));
  }
  renderQuoteBadge();
}

/* ---------- 视图切换 ---------- */

function switchView(v) {
  state.view = v;
  $('view-browse').classList.toggle('hidden', v !== 'browse');
  $('view-quote').classList.toggle('hidden', v !== 'quote');
  if (v === 'quote') {
    $('qc-name').value = state.qcName || '';
    $('qc-phone').value = state.qcPhone || '';
    $('qs-note').value = state.quoteNote || '';
    $('qs-shop-name').value = state.data.shop.name || '';
    $('qs-shop-phone').value = state.data.shop.phone || '';
    renderQuoteView();
  }
}

/* ---------- 型号编辑弹窗 ---------- */

function openModelDialog(model) {
  const dlg = $('dlg-model');
  $('dlg-model-title').textContent = model ? '编辑型号' : '新增型号';
  dlg.querySelector('[name=name]').value = model ? model.name : '';
  dlg.querySelector('[name=category]').value = model ? model.category : (state.filterCat || '');
  return new Promise((resolve) => {
    dlg.onclose = () => resolve(dlg.returnValue === 'ok' ? {
      name: dlg.querySelector('[name=name]').value.trim(),
      category: dlg.querySelector('[name=category]').value.trim() || '未分类'
    } : null);
    dlg.showModal();
  });
}

/* ---------- 条目编辑弹窗 ---------- */

function openItemDialog(model, item) {
  const dlg = $('dlg-item');
  $('dlg-item-title').textContent = item ? '编辑报价条目' : '新增报价条目';
  const f = dlg;
  f.querySelector('[name=model]').value = model ? model.name : (findModel(state.selectedModelId)?.name || '');
  f.querySelector('[name=item]').value = item ? item.repair_item : (state.filterItem || '');
  f.querySelector('[name=color]').value = item ? item.color : '';
  f.querySelector('[name=price]').value = item ? item.price : '';
  f.querySelector('[name=remark]').value = item ? item.remark : '';
  f.querySelector('[name=model]').disabled = !!item; // 编辑时不允许换型号，简单清晰

  return new Promise((resolve) => {
    dlg.onclose = () => {
      if (dlg.returnValue !== 'ok') return resolve(null);
      resolve({
        modelName: f.querySelector('[name=model]').value.trim(),
        repair_item: f.querySelector('[name=item]').value.trim(),
        color: f.querySelector('[name=color]').value.trim(),
        price: Math.round(parseFloat((f.querySelector('[name=price]').value || '').replace(/[^\d.]/g, '') || '0') * 100) / 100 || 0,
        remark: f.querySelector('[name=remark]').value.trim()
      });
    };
    dlg.showModal();
  });
}

/* ---------- 增删改 ---------- */

async function addModel() {
  const v = await openModelDialog(null);
  if (!v || !v.name) return;
  const m = { id: 'm' + Date.now().toString(36), name: v.name, category: v.category, order: state.data.models.length, items: [] };
  state.data.models.push(m);
  if (!state.data.categories.includes(v.category)) state.data.categories.push(v.category);
  state.selectedModelId = m.id;
  persist();
  renderAll();
}

async function editModel() {
  const m = findModel(state.selectedModelId);
  if (!m) return;
  const v = await openModelDialog(m);
  if (!v || !v.name) return;
  m.name = v.name;
  if (m.category !== v.category && !state.data.categories.includes(v.category)) state.data.categories.push(v.category);
  m.category = v.category;
  persist();
  renderAll();
}

async function addItem() {
  const v = await openItemDialog(null, null);
  if (!v || !v.repair_item) return;
  const m = state.data.models.find((x) => x.name === v.modelName);
  if (!m) { alert('型号不存在：' + v.modelName); return; }
  m.items.push({ id: m.id + '-n' + Date.now().toString(36), repair_item: v.repair_item, color: v.color, price: v.price, remark: v.remark });
  state.selectedModelId = m.id;
  persist();
  renderAll();
}

async function editItem() {
  const m = findModel(state.selectedModelId);
  if (!m) return;
  const q = m.items.find((x) => x.id === state.selectedItemId);
  if (!q) return;
  const v = await openItemDialog(m, q);
  if (!v || !v.repair_item) return;
  q.repair_item = v.repair_item;
  q.color = v.color;
  q.price = v.price;
  q.remark = v.remark;
  persist();
  renderAll();
}

function deleteSelected() {
  const m = findModel(state.selectedModelId);
  if (!m) return;
  if (state.selectedItemId) {
    const q = m.items.find((x) => x.id === state.selectedItemId);
    if (!q) return;
    if (!confirm(`删除报价条目？\n\n${m.name} · ${q.repair_item}${q.color ? ' · ' + q.color : ''} · ¥${q.price}`)) return;
    m.items = m.items.filter((x) => x.id !== q.id);
    state.quote = state.quote.filter((r) => !(r.modelId === m.id && r.itemId === q.id));
    state.selectedItemId = null;
  } else {
    if (!confirm(`删除整个型号及其全部 ${m.items.length} 条报价？\n\n${m.name}（${m.category}）`)) return;
    state.data.models = state.data.models.filter((x) => x.id !== m.id);
    state.quote = state.quote.filter((r) => r.modelId !== m.id);
    state.selectedModelId = null;
    if (!state.data.models.some((x) => x.category === m.category)) {
      // 分类空了不自动删，保留便于继续录入
    }
  }
  persist();
  renderAll();
}

/* ---------- Excel ---------- */

async function doExportExcel() {
  const r = await window.api.exportExcel(state.data);
  if (r.ok) {
    if (confirm(`已导出 ${r.count} 条报价到：\n${r.filePath}\n\n是否立即打开文件所在位置？`)) {
      window.api.openPath(r.dir);
    }
  } else if (r.error) {
    alert('导出失败：' + r.error);
  }
}

async function doImportExcel() {
  const r = await window.api.importExcel();
  if (!r.ok) {
    if (r.error) alert('导入失败：' + r.error);
    return;
  }
  const count = r.models.reduce((s, m) => s + m.items.length, 0);
  if (!confirm(`将从文件导入 ${r.models.length} 个型号、${count} 条报价，并替换当前全部数据。\n建议先「导出 Excel」备份。继续？`)) return;
  state.data.models = r.models;
  state.data.categories = r.categories;
  state.selectedModelId = null;
  state.selectedItemId = null;
  state.quote = [];
  persist();
  renderAll();
  switchView('browse');
}

/* ---------- 报价单文档 ---------- */

function buildQuoteHtml() {
  const shop = state.data.shop;
  const rows = state.quote.map((r) => {
    const m = findModel(r.modelId);
    const q = m && m.items.find((x) => x.id === r.itemId);
    if (!m || !q) return null;
    return { m, q, qty: r.qty };
  }).filter(Boolean);
  const total = rows.reduce((s, r) => s + r.q.price * r.qty, 0);
  const now = new Date();
  const dateStr = now.toLocaleDateString('zh-CN');
  const no = 'KM' + now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') + '-' + String(now.getTime() % 10000).padStart(4, '0');
  const rowHtml = rows.map((r) => `
    <tr>
      <td>${esc(r.m.name)}</td>
      <td>${esc(r.q.repair_item)}</td>
      <td>${esc(r.q.color || '—')}</td>
      <td class="num">¥${r.q.price}</td>
      <td class="num">${r.qty}</td>
      <td class="num">¥${(r.q.price * r.qty).toFixed(r.q.price % 1 ? 2 : 0)}</td>
      <td class="remark">${esc(r.q.remark || '')}</td>
    </tr>`).join('');

  const customer = [state.qcName, state.qcPhone].filter(Boolean).join('　');
  const note = state.quoteNote || shop.note || '';

  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>报价单 ${no}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif; color: #1b1b1b; padding: 36px 40px; font-size: 13px; }
  .doc { max-width: 720px; margin: 0 auto; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1b1b1b; padding-bottom: 14px; }
  h1 { font-size: 22px; letter-spacing: 2px; }
  .shop { text-align: right; color: #525252; line-height: 1.7; }
  .meta { display: flex; gap: 30px; padding: 12px 0; color: #525252; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  th { background: #f4f4f4; text-align: left; padding: 7px 9px; border: 1px solid #d9d9d9; font-size: 12px; }
  td { padding: 7px 9px; border: 1px solid #d9d9d9; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .remark { color: #737373; font-size: 12px; }
  tfoot td { border: none; padding-top: 12px; }
  .total { text-align: right; font-size: 15px; }
  .total strong { font-size: 20px; margin-left: 8px; }
  .note { color: #737373; margin-top: 16px; font-size: 12px; }
  footer { margin-top: 34px; padding-top: 10px; border-top: 1px solid #e5e5e5; color: #a3a3a3; font-size: 11px; display: flex; justify-content: space-between; }
  @media print { body { padding: 0; } }
</style></head>
<body><div class="doc">
  <header>
    <div>
      <h1>维修报价单</h1>
      <div class="meta">
        <span>单号：${no}</span>
        <span>日期：${dateStr}</span>
        ${customer ? `<span>客户：${esc(customer)}</span>` : ''}
      </div>
    </div>
    <div class="shop">
      <div style="font-size:15px;font-weight:600">${esc(shop.name || '')}</div>
      ${shop.phone ? `<div>电话：${esc(shop.phone)}</div>` : ''}
    </div>
  </header>
  <table>
    <thead><tr><th>型号</th><th>维修项目</th><th>颜色</th><th class="num">单价</th><th class="num">数量</th><th class="num">小计</th><th>备注</th></tr></thead>
    <tbody>${rowHtml}</tbody>
    <tfoot><tr><td colspan="7" class="total">合计<strong>¥${Number.isInteger(total) ? total : total.toFixed(2)}</strong></td></tr></tfoot>
  </table>
  ${note ? `<div class="note">备注：${esc(note)}</div>` : ''}
  <footer><span>${esc(shop.name || '')} · 智能手表维修</span><span>报价有效期以到店确认为准</span></footer>
</div></body></html>`;
}

async function doPrint() {
  if (!state.quote.length) { alert('报价单是空的'); return; }
  await window.api.printQuote(buildQuoteHtml());
}

async function doSavePdf() {
  if (!state.quote.length) { alert('报价单是空的'); return; }
  const r = await window.api.saveQuotePdf(buildQuoteHtml());
  if (r.ok && confirm('已保存：\n' + r.filePath + '\n\n是否立即打开？')) {
    window.api.openPath(r.filePath);
  }
}

/* ---------- 菜单与事件 ---------- */

function bindEvents() {
  $('search').addEventListener('input', (e) => { state.search = e.target.value; renderModelList(); renderTable(); });
  $('filter-cat').addEventListener('change', (e) => { state.filterCat = e.target.value; renderModelList(); renderTable(); });
  $('filter-item').addEventListener('change', (e) => { state.filterItem = e.target.value; renderModelList(); renderTable(); });

  $('btn-add-model').addEventListener('click', addModel);
  $('btn-add-item').addEventListener('click', addItem);
  $('btn-edit').addEventListener('click', () => {
    if (state.selectedItemId) editItem();
    else if (state.selectedModelId) editModel();
  });
  $('btn-delete').addEventListener('click', deleteSelected);
  $('btn-go-quote').addEventListener('click', () => switchView('quote'));
  $('btn-back').addEventListener('click', () => switchView('browse'));

  $('qc-name').addEventListener('input', (e) => { state.qcName = e.target.value; });
  $('qc-phone').addEventListener('input', (e) => { state.qcPhone = e.target.value; });
  $('qs-note').addEventListener('input', (e) => { state.quoteNote = e.target.value; });

  $('qs-shop-name').addEventListener('change', (e) => { state.data.shop.name = e.target.value.trim(); persist(); });
  $('qs-shop-phone').addEventListener('change', (e) => { state.data.shop.phone = e.target.value.trim(); persist(); });

  $('btn-print').addEventListener('click', doPrint);
  $('btn-save-pdf').addEventListener('click', doSavePdf);
  $('btn-clear-quote').addEventListener('click', () => {
    if (!state.quote.length) return;
    if (confirm('清空报价单中的全部条目？')) { state.quote = []; renderAll(); }
  });

  window.api.onMenu((action) => {
    switch (action) {
      case 'new-quote': switchView('quote'); break;
      case 'import-excel': doImportExcel(); break;
      case 'export-excel': doExportExcel(); break;
      case 'add-model': addModel(); break;
      case 'add-item': addItem(); break;
      case 'edit-selected': if (state.selectedItemId) editItem(); else if (state.selectedModelId) editModel(); break;
      case 'delete-selected': deleteSelected(); break;
      case 'reset-data': resetData(); break;
      case 'refresh': init(); break;
      case 'print-quote': switchView('quote'); doPrint(); break;
      case 'save-pdf': switchView('quote'); doSavePdf(); break;
    }
  });
}

async function resetData() {
  if (!confirm('恢复为内置的初始报价数据？\n当前所有修改（含新增/编辑的条目）都会被覆盖。')) return;
  state.data = await window.api.resetData();
  state.selectedModelId = null;
  state.selectedItemId = null;
  state.quote = [];
  renderAll();
  switchView('browse');
}

/* ---------- 启动 ---------- */

async function init() {
  state.data = await window.api.loadData();
  if (!state.data.shop) state.data.shop = { name: 'Kemagic Repair', phone: '', note: '价格仅供参考，以实际检测为准' };
  renderAll();
}

bindEvents();
init();
