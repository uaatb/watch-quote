/* =========================================================================
   手表维修报价 · 渲染层
   架构：单窗口「型号库 / 报价明细 / 报价单抽屉」，任何操作都在同一屏完成。
   ========================================================================= */
'use strict';

const $ = (id) => document.getElementById(id);
const fld = (form, name) => form.querySelector('[name="' + name + '"]');

/* ---------- 图标 ---------- */
const ICON_EDIT = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.8 3.1l3.1 3.1M3 13l.6-2.7 6.7-6.7a1.6 1.6 0 0 1 2.2 0l.6.6a1.6 1.6 0 0 1 0 2.2l-6.7 6.7L3 13z"/></svg>';
const ICON_DEL = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.4 4.8h9.2M6.4 4.8V3.4h3.2v1.4M4.6 4.8l.5 7.6h5.8l.5-7.6"/></svg>';
const ICON_X = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4.5 4.5 11.5 11.5 M11.5 4.5 4.5 11.5"/></svg>';
const ICON_CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.4 8.4l3 3L12.6 5"/></svg>';
const ICON_GRIP = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="6" cy="4" r="1.15"/><circle cx="10" cy="4" r="1.15"/><circle cx="6" cy="8" r="1.15"/><circle cx="10" cy="8" r="1.15"/><circle cx="6" cy="12" r="1.15"/><circle cx="10" cy="12" r="1.15"/></svg>';

/* ---------- 状态 ---------- */
const state = {
  data: null,
  selectedModelId: null,
  selectedItemId: null,
  search: '',
  sort: { key: '', dir: 1 },
  cart: [],
  customer: { name: '', phone: '' },
  note: '',
  drawerOpen: false,
  flashItemId: null,
  openCats: [],
  rootOpen: false,
  showHero: true
};

const COLOR_HEX = {
  '黑': '#2b2b2b', '银': '#b9bdc2', '金': '#c9a227', '绿': '#3a8a4a',
  '蓝': '#2f6bd8', '红': '#c42b1c', '灰': '#9a9a9a', '白': '#f2f2f2',
  '紫': '#7b5bd6', '橙': '#e07b39', '棕': '#8a6a4b', '粉': '#e8a0b4'
};

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

function colorHex(color) {
  if (!color) return '#c3c7cb';
  for (const key of Object.keys(COLOR_HEX)) {
    if (color.indexOf(key) !== -1) return COLOR_HEX[key];
  }
  return '#c3c7cb';
}

function money(n) {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

function totalOf(rows) {
  return rows.reduce((s, r) => s + r.q.price * r.qty, 0);
}

/* ---------- 持久化 ---------- */
const UI_KEY = 'wq.ui.v2';
let saveTimer = null;

function saveUi() {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify({
      selectedModelId: state.selectedModelId,
      sort: state.sort,
      cart: state.cart,
      customer: state.customer,
      note: state.note,
      openCats: state.openCats,
      rootOpen: state.rootOpen
    }));
  } catch (e) { /* 忽略隐私模式等异常 */ }
}

function loadUi() {
  try {
    const raw = localStorage.getItem(UI_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : null;
  } catch (e) { return null; }
}

function setSaveState(text, cls) {
  $('st-save-text').textContent = text;
  $('st-save').className = 'st-save' + (cls ? ' ' + cls : '');
}

function persistData() {
  setSaveState('保存中…', 'is-saving');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await window.api.saveData(state.data);
      const t = new Date().toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' });
      setSaveState('已保存 ' + t, '');
    } catch (e) {
      setSaveState('保存失败', 'is-error');
      toast('保存失败：' + (e && e.message ? e.message : e), { error: true });
    }
  }, 300);
}

/* ---------- 查询工具 ---------- */
const allItems = () => state.data.models.flatMap((m) => m.items);
const findModel = (id) => state.data.models.find((m) => m.id === id);
const findItem = (m, id) => (m ? m.items.find((q) => q.id === id) : null);

function catIndex(cat) {
  const i = state.data.categories.indexOf(cat);
  return i === -1 ? 99 : i;
}

function sortModels(a, b) {
  const ca = catIndex(a.category), cb = catIndex(b.category);
  if (ca !== cb) return ca - cb;
  return (a.order || 0) - (b.order || 0);
}

function itemMatches(q, s) {
  if (!s) return true;
  return (q.repair_item + ' ' + q.color + ' ' + (q.remark || '') + ' ' + q.price).toLowerCase().indexOf(s) !== -1;
}

function modelNameMatches(m, s) {
  return !!s && m.name.toLowerCase().indexOf(s) !== -1;
}

function query() { return state.search.trim().toLowerCase(); }

/* 搜索结果：型号名命中 → 该型号全部条目；否则返回命中的条目 */
function searchResults() {
  const s = query();
  const out = [];
  if (!s) return out;
  state.data.models.slice().sort(sortModels).forEach((m) => {
    const byName = modelNameMatches(m, s);
    const items = byName ? m.items : m.items.filter((q) => itemMatches(q, s));
    items.forEach((q) => out.push({ m, q }));
  });
  return out;
}

function sortRows(rows) {
  const key = state.sort.key;
  if (!key) return rows;
  const dir = state.sort.dir;
  return rows.slice().sort((a, b) => {
    let d = 0;
    if (key === 'price') d = a.q.price - b.q.price;
    else d = String(a.q.repair_item).localeCompare(String(b.q.repair_item), 'zh-CN');
    if (d === 0) d = (a.m.order || 0) - (b.m.order || 0);
    return d * dir;
  });
}

function visibleItems(m) {
  const s = query();
  return m.items.filter((q) => itemMatches(q, s));
}

function currentRows() {
  const s = query();
  if (s) return sortRows(searchResults());
  const m = findModel(state.selectedModelId);
  if (!m) return [];
  return sortRows(visibleItems(m).map((q) => ({ m, q })));
}

function modelListData() {
  const s = query();
  const groups = new Map();
  state.data.models.slice().sort(sortModels).forEach((m) => {
    if (s) {
      const hitById = m.items.some((q) => itemMatches(q, s));
      if (!modelNameMatches(m, s) && !hitById) return;
    }
    if (!groups.has(m.category)) groups.set(m.category, []);
    groups.get(m.category).push(m);
  });
  return groups;
}

/* ---------- 渲染：头部 ---------- */
function renderHead() {
  const s = query();
  const clearBtn = $('btn-clear-search');
  const modelActions = [$('btn-edit-model'), $('btn-add-item')];

  if (s) {
    const rows = searchResults();
    const models = new Set(rows.map((r) => r.m.id));
    $('head-cat').textContent = '搜索结果';
    $('head-title').textContent = '“' + state.search.trim() + '”';
    $('head-meta').innerHTML = rows.length
      ? '在 <em>' + models.size + '</em> 个型号中找到 <em>' + rows.length + '</em> 条报价<span class="m-dot"></span>单击结果可跳到该型号'
      : '没有匹配的报价';
    modelActions.forEach((el) => { el.hidden = true; });
    const divider = document.querySelector('.head-divider');
    if (divider) divider.hidden = true;
    if (clearBtn) clearBtn.hidden = false;
    return;
  }

  const m = findModel(state.selectedModelId);
  modelActions.forEach((el) => { el.hidden = false; });
  const divider = document.querySelector('.head-divider');
  if (divider) divider.hidden = false;
  if (clearBtn) clearBtn.hidden = true;

  if (!m) {
    $('head-cat').textContent = '型号报价';
    $('head-title').textContent = '选择一个型号';
    $('head-meta').textContent = '从左侧型号库选择，或直接在顶部搜索';
    $('btn-edit-model').disabled = true;
    $('btn-add-item').disabled = true;
    return;
  }

  $('btn-edit-model').disabled = false;
  $('btn-add-item').disabled = false;
  $('head-cat').textContent = m.category;
  $('head-title').textContent = m.name;
  const shown = visibleItems(m).length;
  const parts = ['<em>' + m.items.length + '</em> 条报价'];
  if (shown !== m.items.length) parts.push('筛选出 <em>' + shown + '</em> 条');
  if (m.items.length > 1 && !state.sort.key) parts.push('拖动最左侧的手柄可调整顺序');
  if (m.items.length > 1 && state.sort.key) {
    parts.push('按' + (state.sort.key === 'price' ? '价格' : '项目') + '排序中 · 取消排序后可拖动');
  }
  if (m.items.length) parts.push('点任一行即可修改');
  $('head-meta').innerHTML = parts.join('<span class="m-dot"></span>');
}

/* ---------- 渲染：型号库 ---------- */
const CHEVRON = '<svg class="cat-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6.4 3.6 10.8 8l-4.4 4.4"/></svg>';

function isCatOpen(cat) {
  // 搜索时临时全开，方便直接挑型号；清空搜索后回到用户自己收/放的状态
  if (query()) return true;
  return state.openCats.indexOf(cat) !== -1;
}

function toggleCategory(cat) {
  if (cat === '__all__') {
    state.rootOpen = !state.rootOpen;
    if (!state.rootOpen) {
      // 整棵树收起来，就等于"什么都不看了"——直接回首页
      state.showHero = true;
      state.selectedItemId = null;
      state.search = '';
      $('search').value = '';
      $('search-clear').hidden = true;
      $('search-box').classList.remove('has-value');
      saveUi();
      renderAll();
      return;
    }
  } else {
    const i = state.openCats.indexOf(cat);
    if (i === -1) state.openCats.push(cat);
    else state.openCats.splice(i, 1);
  }
  saveUi();
  renderModelList();
}

function renderModelList() {
  const box = $('model-list');
  const groups = modelListData();
  const scrollTop = box.scrollTop;
  box.innerHTML = '';

  if (!groups.size) {
    const d = document.createElement('div');
    d.className = 'cat-empty';
    d.textContent = '没有匹配的型号';
    box.appendChild(d);
    return;
  }

  // 第一级：全部系列
  let total = 0;
  groups.forEach((arr) => { total += arr.length; });
  const rootOpen = !!query() || state.rootOpen;
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'cat-row cat-root' + (rootOpen ? ' is-open' : '');
  root.dataset.cat = '__all__';
  root.setAttribute('aria-expanded', rootOpen ? 'true' : 'false');
  root.innerHTML = CHEVRON
    + '<span class="cat-name">全部系列</span>'
    + '<span class="cat-count">' + total + '</span>';
  box.appendChild(root);

  if (!rootOpen) { box.scrollTop = scrollTop; return; }

  // 第二级：系列；第三级：型号
  groups.forEach((models, cat) => {
    const open = isCatOpen(cat);
    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'cat-row cat-level-2' + (open ? ' is-open' : '');
    head.dataset.cat = cat;
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
    head.innerHTML = CHEVRON
      + '<span class="cat-name">' + esc(cat) + '</span>'
      + '<span class="cat-count">' + models.length + '</span>';
    box.appendChild(head);

    if (!open) return;

    const wrap = document.createElement('div');
    wrap.className = 'cat-models';
    models.forEach((m) => {
      const row = document.createElement('div');
      row.className = 'model-row' + (m.id === state.selectedModelId && !query() ? ' is-selected' : '');
      row.dataset.modelId = m.id;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', row.classList.contains('is-selected') ? 'true' : 'false');
      row.innerHTML = '<span class="m-name">' + esc(m.name) + '</span><span class="m-count">' + m.items.length + '</span>';
      wrap.appendChild(row);
    });
    box.appendChild(wrap);
  });

  box.scrollTop = scrollTop;
}

/* ---------- 渲染：主表格 ---------- */
function priceHtml(price) {
  return '<span class="price"><i>¥</i>' + money(price) + '</span>';
}

function colorHtml(color) {
  if (!color) return '<span class="no-color">—</span>';
  return '<span class="color-pill"><span class="color-dot" style="background:' + colorHex(color) + '"></span>' + esc(color) + '</span>';
}

function renderGrid() {
  const s = query();
  const grid = $('grid');
  const body = $('grid-body');
  const rows = currentRows();
  const reorderable = canReorder();

  grid.classList.toggle('mode-model', !s);
  grid.classList.toggle('mode-search', !!s);

  body.innerHTML = '';
  rows.forEach(({ m, q }) => {
    const inCart = state.cart.some((r) => r.modelId === m.id && r.itemId === q.id);
    const selected = !s && q.id === state.selectedItemId;
    const tr = document.createElement('tr');
    tr.dataset.modelId = m.id;
    tr.dataset.itemId = q.id;
    tr.className = (inCart ? 'is-in-cart ' : '') + (selected ? 'is-selected' : '');

    let html = '<td class="c-drag">'
      + (reorderable
        ? '<button type="button" class="drag-handle" aria-label="拖动调整顺序" title="按住拖动，把这条报价移到别的位置（也可聚焦后用 ↑ ↓ 微调）">' + ICON_GRIP + '</button>'
        : '')
      + '</td>'
      + '<td class="c-check"><input type="checkbox" ' + (inCart ? 'checked' : '') + ' aria-label="加入报价单"></td>';
    if (s) html += '<td class="cell-model">' + esc(m.name) + '</td>';
    html += '<td class="cell-item">' + esc(q.repair_item) + (q.color ? colorHtml(q.color) : '') + '</td>';
    html += '<td class="c-price">' + priceHtml(q.price) + '</td>';
    html += '<td class="cell-remark">' + (q.remark ? esc(q.remark) : '') + '</td>';

    tr.innerHTML = html;
    body.appendChild(tr);
  });

  renderEmpty(rows);
  renderCheckAll(rows);

  if (state.flashItemId) {
    const el = body.querySelector('tr[data-item-id="' + state.flashItemId + '"]');
    state.flashItemId = null;
    if (el) {
      el.classList.add('is-flash');
      el.scrollIntoView({ block: 'nearest' });
      setTimeout(() => el.classList.remove('is-flash'), 1600);
    }
  }
}

function renderEmpty(rows) {
  const box = $('empty');
  if (rows.length) { box.hidden = true; return; }
  box.hidden = false;

  const s = query();
  const m = findModel(state.selectedModelId);
  const action = $('empty-action');

  if (s) {
    $('empty-title').textContent = '没有找到匹配的报价';
    $('empty-desc').textContent = '换个关键词试试，或者清除搜索查看全部 ' + allItems().length + ' 条报价。';
    action.hidden = false;
    action.textContent = '清除搜索';
  } else if (m && !m.items.length) {
    $('empty-title').textContent = '这个型号还没有报价';
    $('empty-desc').textContent = '点击右上角「新增报价」录入第一条，之后随时可以修改。';
    action.hidden = true;
  } else if (!m) {
    $('empty-title').textContent = '先从左侧选一个型号';
    $('empty-desc').textContent = '也可以直接在顶部搜索型号名或维修项目。';
    action.hidden = true;
  } else {
    $('empty-title').textContent = '没有可显示的报价';
    $('empty-desc').textContent = '';
    action.hidden = true;
  }
}

function renderCheckAll(rows) {
  const all = $('check-all');
  if (!rows.length) {
    all.checked = false;
    all.indeterminate = false;
    all.disabled = true;
    return;
  }
  all.disabled = false;
  const picked = rows.filter(({ m, q }) => state.cart.some((r) => r.modelId === m.id && r.itemId === q.id)).length;
  all.checked = picked === rows.length;
  all.indeterminate = picked > 0 && picked < rows.length;
}

/* ---------- 拖动排序 ----------
   显示顺序就是 model.items 的数组顺序。只有「选中了型号 + 没在搜索 + 没按表头排序」
   时才允许拖动：搜索结果跨型号、表头排序看到的也不是真实顺序，硬拖会改错数据。

   手感：被按住的行 1:1 跟手（translate3d，交给合成器），其余行用 transform + 过渡
   让出位置；松手再做一次 FLIP，让所有行滑到最终位置，而不是「啪」地跳过去。 */
const drag = {
  pending: false,
  active: false,
  pointerId: null,
  row: null,
  itemId: null,
  rows: [],
  tops: [],
  mids: [],
  heights: [],
  fromIndex: -1,
  toIndex: -1,
  rowH: 40,
  startY: 0,
  startScroll: 0,
  lastY: 0,
  raf: 0,
  overlap: null
};
let suppressClickItemId = null;
let settleSeq = 0;

function canReorder() {
  return !query() && !state.sort.key && !!findModel(state.selectedModelId);
}

function gridRows() {
  return Array.from($('grid-body').querySelectorAll('tr'));
}

/* 行的布局位置：getBoundingClientRect 会把进行中的 transform 也算进去，
   量位置时要减掉，否则上一次落位动画还没停就开始拖，落点会算错一行 */
function rowStaticTop(el) {
  const top = el.getBoundingClientRect().top;
  try {
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return top;
    return top - new DOMMatrixReadOnly(t).m42;
  } catch (e) {
    return top;
  }
}

/* 指针位置 → 表格内容的纵向坐标（含滚动），这样拖动时滚轮也滚不乱 */
function wrapContentY(clientY) {
  const wrap = $('table-wrap');
  return clientY - wrap.getBoundingClientRect().top + wrap.scrollTop;
}

/* 目标序号按拖动开始时记下的行位置算：行已经被 transform 挪过，实时 rect 会抖 */
function dropIndexAt(clientY) {
  const y = Math.max(wrapContentY(clientY), 34); // 表头是 sticky 的，压在表头上按第一行算
  let boundary = drag.rows.length;
  for (let i = 0; i < drag.rows.length; i++) {
    if (y < drag.mids[i]) { boundary = i; break; }
  }
  const f = drag.fromIndex;
  const t = boundary <= f ? boundary : boundary - 1;
  return Math.max(0, Math.min(drag.rows.length - 1, t));
}

/* 第 i 行此刻被让位挪动了多少（0 / -rowH / +rowH） */
function rowShift(i) {
  const f = drag.fromIndex;
  const t = drag.toIndex;
  if (i === f) return 0;
  if (t > f && i > f && i <= t) return -drag.rowH;
  if (t < f && i >= t && i < f) return drag.rowH;
  return 0;
}

/* 让位：往下拖，被跨过的行上移一格；往上拖，被跨过的行下移一格 */
function paintRowOffsets() {
  drag.rows.forEach((el, i) => {
    if (i === drag.fromIndex) return;
    const shift = rowShift(i);
    const v = shift ? 'translate3d(0,' + shift + 'px,0)' : '';
    if (el.style.transform !== v) el.style.transform = v;
  });
  paintUnderRow();
}

/* 被拖的行跟手：位移用内容坐标算，拖动中滚动列表也不会跟丢 */
function paintDragRow(clientY) {
  if (!drag.row) return;
  const dy = clientY - drag.startY + ($('table-wrap').scrollTop - drag.startScroll);
  drag.row.style.transform = 'translate3d(0,' + dy + 'px,0)';
  paintUnderRow();
}

/* 卡片正压着哪一行，就让那一行淡出，避免半截文字从卡片下沿露出来。
   用「行让位之后的位置」算，否则会和看到的画面对不上。 */
function paintUnderRow() {
  if (!drag.active || !drag.row) return;
  const dy = drag.lastY - drag.startY + ($('table-wrap').scrollTop - drag.startScroll);
  const center = drag.tops[drag.fromIndex] + dy + drag.rowH / 2;
  let under = null;
  for (let i = 0; i < drag.rows.length; i++) {
    if (i === drag.fromIndex) continue;
    const top = drag.tops[i] + rowShift(i);
    if (center >= top && center < top + drag.heights[i]) { under = drag.rows[i]; break; }
  }
  if (under !== drag.overlap) {
    if (drag.overlap) drag.overlap.classList.remove('is-under-drag');
    drag.overlap = under;
    if (under) under.classList.add('is-under-drag');
  }
}

/* 拖到列表上下边缘自动滚动（几百行的型号也不用先滚再拖） */
function dragAutoScroll() {
  if (!drag.active) return;
  const wrap = $('table-wrap');
  const r = wrap.getBoundingClientRect();
  const edge = 48;
  const max = 16;
  let dy = 0;
  if (drag.lastY < r.top + edge) dy = -Math.ceil(((r.top + edge) - drag.lastY) / edge * max);
  else if (drag.lastY > r.bottom - edge) dy = Math.ceil((drag.lastY - (r.bottom - edge)) / edge * max);
  if (dy) {
    const before = wrap.scrollTop;
    wrap.scrollTop = before + dy;
    if (wrap.scrollTop !== before) {
      paintDragRow(drag.lastY);
      const t = dropIndexAt(drag.lastY);
      if (t !== drag.toIndex) { drag.toIndex = t; paintRowOffsets(); }
    }
  }
  drag.raf = requestAnimationFrame(dragAutoScroll);
}

/* 拖动过程中用滚轮滚动，行也要重新跟手 */
function onWrapScroll() {
  if (!drag.active) return;
  paintDragRow(drag.lastY);
  const t = dropIndexAt(drag.lastY);
  if (t !== drag.toIndex) { drag.toIndex = t; paintRowOffsets(); }
}

function activateDrag() {
  const wrap = $('table-wrap');
  const wrapTop = wrap.getBoundingClientRect().top;
  const scrollTop = wrap.scrollTop;
  drag.rows = gridRows();
  drag.tops = drag.rows.map((el) => rowStaticTop(el) - wrapTop + scrollTop);
  drag.heights = drag.rows.map((el) => el.getBoundingClientRect().height);
  drag.mids = drag.tops.map((top, i) => top + drag.heights[i] / 2);
  drag.fromIndex = drag.rows.indexOf(drag.row);
  drag.rowH = drag.heights[drag.fromIndex] || 40;
  drag.toIndex = drag.fromIndex;
  drag.active = true;
  settleSeq += 1; // 上一次落位的收尾动画还没跑完也不碍事

  drag.row.classList.add('is-dragging');
  document.body.classList.add('is-dragging');
  const sel = window.getSelection && window.getSelection();
  if (sel && sel.removeAllRanges) sel.removeAllRanges();
  paintDragRow(drag.lastY);
  wrap.addEventListener('scroll', onWrapScroll);
  drag.raf = requestAnimationFrame(dragAutoScroll);
  try { drag.row.setPointerCapture(drag.pointerId); } catch (e) { /* 合成指针事件没有捕获，忽略 */ }
}

function endDrag() {
  cancelAnimationFrame(drag.raf);
  $('table-wrap').removeEventListener('scroll', onWrapScroll);
  const row = drag.row;
  if (row) {
    row.classList.remove('is-dragging');
    row.style.transform = ''; // is-dragging 去掉后回到基础过渡，会自己滑回原位
    try { row.releasePointerCapture(drag.pointerId); } catch (e) { /* ignore */ }
  }
  drag.rows.forEach((el) => { if (el !== row) el.style.transform = ''; });
  if (drag.overlap) drag.overlap.classList.remove('is-under-drag');
  drag.overlap = null;
  document.body.classList.remove('is-dragging');
  document.removeEventListener('pointermove', onDragMove);
  document.removeEventListener('pointerup', onDragUp);
  document.removeEventListener('pointercancel', cancelDrag);
  drag.pending = false;
  drag.active = false;
  drag.pointerId = null;
  drag.row = null;
  drag.itemId = null;
  drag.rows = [];
  drag.tops = [];
  drag.mids = [];
  drag.heights = [];
  drag.fromIndex = -1;
  drag.toIndex = -1;
  drag.raf = 0;
}

function cancelDrag() {
  if (drag.pending || drag.active) endDrag();
}

function onDragDown(e) {
  if (e.button !== 0 || e.isPrimary === false) return;
  if (!canReorder()) return;
  const tr = e.target.closest && e.target.closest('tr');
  if (!tr || !tr.dataset.itemId) return;
  if (e.target.closest('input, textarea, select, a, label')) return;
  const btn = e.target.closest('button');
  if (btn && !btn.classList.contains('drag-handle')) return; // 行内其它按钮保持原行为

  drag.pending = true;
  drag.active = false;
  drag.pointerId = e.pointerId;
  drag.row = tr;
  drag.itemId = tr.dataset.itemId;
  drag.fromIndex = gridRows().indexOf(tr);
  drag.toIndex = drag.fromIndex;
  drag.startY = e.clientY;
  drag.startScroll = $('table-wrap').scrollTop;
  drag.lastY = e.clientY;
  document.addEventListener('pointermove', onDragMove);
  document.addEventListener('pointerup', onDragUp);
  document.addEventListener('pointercancel', cancelDrag);
}

function onDragMove(e) {
  if (!drag.pending || e.pointerId !== drag.pointerId) return;
  drag.lastY = e.clientY;
  if (!drag.active) {
    if (Math.abs(e.clientY - drag.startY) < 5) return; // 点一下（不改顺序）不抢
    activateDrag();
  }
  paintDragRow(e.clientY);
  const t = dropIndexAt(e.clientY);
  if (t !== drag.toIndex) { drag.toIndex = t; paintRowOffsets(); }
}

function onDragUp(e) {
  if (!drag.pending || e.pointerId !== drag.pointerId) return;
  const active = drag.active;
  const from = drag.fromIndex;
  const to = drag.toIndex;
  const itemId = drag.itemId;
  const travelled = Math.abs(drag.lastY - drag.startY);
  const oldRects = active ? captureRowRects() : null;
  endDrag();
  if (!active) return;

  const moved = to !== from;
  // 松开鼠标后浏览器还会补一个 click：只有真挪了位置（或明显拖了一段）才吞掉，
  // 否则手抖几像素的点击会被当成拖动，点不开编辑弹窗。
  if (moved || travelled > 24) {
    suppressClickItemId = itemId;
    setTimeout(() => { if (suppressClickItemId === itemId) suppressClickItemId = null; }, 0);
  }
  if (!moved) return; // 落回原位：刚被 endDrag 清掉的 transform 会自己滑回去
  moveItemTo(itemId, to);
  settleRows(oldRects);
}

/* 记录当前每一行的屏幕位置（含拖动中的 transform），给 FLIP 收尾用 */
function captureRowRects() {
  const map = new Map();
  gridRows().forEach((el) => {
    const r = el.getBoundingClientRect();
    map.set(el.dataset.itemId, { top: r.top });
  });
  return map;
}

/* FLIP：重排后先反向位移到原位，再过渡回 0，行就是滑过去的而不是跳过去的 */
function settleRows(oldRects) {
  if (!oldRects) return;
  const rows = gridRows();
  const moves = [];
  rows.forEach((el) => {
    const old = oldRects.get(el.dataset.itemId);
    if (!old) return;
    const dy = old.top - el.getBoundingClientRect().top;
    if (Math.abs(dy) > 0.5) moves.push([el, dy]);
  });
  if (!moves.length) return;

  const seq = ++settleSeq;
  moves.forEach(([el, dy]) => {
    el.style.transition = 'none';
    el.style.transform = 'translate3d(0,' + dy + 'px,0)';
  });
  void rows[0].offsetHeight; // 强制回流：先把反向位移落到样式里，再交给过渡
  moves.forEach(([el]) => {
    el.style.transition = 'transform 220ms cubic-bezier(.2,.7,.2,1)';
    el.style.transform = '';
  });
  setTimeout(() => {
    if (seq !== settleSeq) return; // 期间又开始了新的拖动/落位，别去动它
    moves.forEach(([el]) => { el.style.transition = ''; el.style.transform = ''; });
  }, 320);
}

/* 把某条报价移到 items 的第 to 个位置（0 起），可撤销 */
function moveItemTo(itemId, to) {
  const m = findModel(state.selectedModelId);
  if (!m) return;
  const from = m.items.findIndex((q) => q.id === itemId);
  if (from === -1) return;
  const target = Math.max(0, Math.min(m.items.length - 1, to));
  if (target === from) return;
  const item = m.items[from];
  withUndo('已调整「' + item.repair_item + '」的顺序', () => {
    m.items.splice(from, 1);
    m.items.splice(target, 0, item);
    state.flashItemId = item.id;
  });
}

/* 手柄获得焦点后，↑ ↓ 一行一行挪（不用鼠标也能排序） */
function onDragHandleKey(e) {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  if (!e.target.closest || !e.target.closest('.drag-handle')) return;
  e.preventDefault();
  e.stopPropagation();
  if (!canReorder()) return;
  const tr = e.target.closest('tr');
  const m = findModel(state.selectedModelId);
  if (!tr || !m) return;
  const itemId = tr.dataset.itemId;
  const from = m.items.findIndex((q) => q.id === itemId);
  if (from === -1) return;
  const target = from + (e.key === 'ArrowUp' ? -1 : 1);
  if (target < 0 || target >= m.items.length) return;
  const oldRects = captureRowRects();
  moveItemTo(itemId, target);
  settleRows(oldRects);
  setTimeout(() => {
    const again = document.querySelector('#grid-body tr[data-item-id="' + itemId + '"] .drag-handle');
    if (again) again.focus();
  }, 0);
}

function renderStatus() {
  $('st-models').textContent = state.data.models.length;
  $('st-items').textContent = allItems().length;
  $('shop-name').textContent = state.data.shop && state.data.shop.name ? state.data.shop.name : '';
  $('model-total').textContent = state.data.models.length;
}

function renderBadge() {
  const n = state.cart.length;
  const badge = $('quote-badge');
  badge.textContent = n;
  badge.classList.toggle('is-empty', n === 0);
  $('btn-quote').title = n ? '查看报价单（' + n + ' 项，Ctrl+N 新建）' : '报价单是空的（Ctrl+N 新建）';
}

function cartRows() {
  const rows = [];
  state.cart.forEach((r, idx) => {
    const m = findModel(r.modelId);
    const q = m && findItem(m, r.itemId);
    if (m && q) rows.push({ idx, m, q, qty: r.qty });
  });
  return rows;
}

function renderCart() {
  const list = $('cart-list');
  const rows = cartRows();
  list.innerHTML = '';

  $('cart-empty').hidden = rows.length > 0;
  $('btn-print').disabled = rows.length === 0;
  $('btn-save-pdf').disabled = rows.length === 0;
  $('btn-clear-cart').disabled = rows.length === 0;

  rows.forEach(({ idx, m, q, qty }) => {
    const row = document.createElement('div');
    row.className = 'cart-row';
    row.innerHTML =
      '<div class="cart-main">'
      + '  <div class="cart-top"><span class="cart-item">' + esc(q.repair_item) + '</span>'
      + (q.color ? '<span class="color-pill"><span class="color-dot" style="background:' + colorHex(q.color) + '"></span>' + esc(q.color) + '</span>' : '')
      + '  </div>'
      + '  <div class="cart-sub"><span class="cart-model">' + esc(m.name) + '</span><span>·</span><span class="unit">¥' + money(q.price) + '</span></div>'
      + '</div>'
      + '<div class="qty"><button type="button" data-act="minus" aria-label="减少数量">−</button><span>' + qty + '</span><button type="button" data-act="plus" aria-label="增加数量">+</button></div>'
      + '<span class="cart-line">¥' + money(q.price * qty) + '</span>'
      + '<button type="button" class="cart-remove" data-act="remove" aria-label="移除">' + ICON_X + '</button>';

    row.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      const target = state.cart[idx];
      if (!target) return;
      if (act === 'plus') target.qty = (target.qty || 1) + 1;
      else if (act === 'minus') target.qty = Math.max(1, (target.qty || 1) - 1);
      else if (act === 'remove') state.cart.splice(idx, 1);
      saveUi();
      renderCart();
      renderBadge();
      renderGrid();
    });
    list.appendChild(row);
  });

  const total = totalOf(rows);
  $('cart-total').innerHTML = '<small>¥</small>' + money(total);
  const models = new Set(rows.map((r) => r.m.id)).size;
  $('drawer-sub').textContent = rows.length
    ? rows.length + ' 项 · ' + models + ' 个型号'
    : '还没有条目';
}

function renderAll() {
  const lastModel = findModel(state.selectedModelId);
  const browsing = !!query() || (!state.showHero && !!lastModel);
  $('hero').hidden = browsing;
  $('content-head').hidden = !browsing;
  $('table-panel').hidden = !browsing;
  if (!browsing) {
    $('hero-sub').textContent = state.data.models.length + ' 个型号 · ' + allItems().length + ' 条报价';
  }
  renderHead();
  renderModelList();
  renderGrid();
  renderStatus();
  renderBadge();
  renderCart();
}

/* ---------- 选择与搜索 ---------- */
function selectModel(id, opts) {
  state.showHero = false;
  state.selectedModelId = id;
  state.selectedItemId = null;
  const picked = findModel(id);
  state.rootOpen = true;
  if (picked && state.openCats.indexOf(picked.category) === -1) state.openCats.push(picked.category);
  if (query()) {
    state.search = '';
    $('search').value = '';
    $('search-clear').hidden = true;
  }
  if (opts && opts.flashItemId) state.flashItemId = opts.flashItemId;
  saveUi();
  renderAll();
  const sel = document.querySelector('.model-row.is-selected');
  if (sel) sel.scrollIntoView({ block: 'nearest' });
}

function goHome() {
  state.showHero = true;
  state.selectedModelId = state.selectedModelId || null;
  state.selectedItemId = null;
  state.search = '';
  $('search').value = '';
  $('search-clear').hidden = true;
  $('search-box').classList.remove('has-value');
  saveUi();
  renderAll();
}

function clearSearch() {
  state.search = '';
  $('search').value = '';
  $('search-clear').hidden = true;
  saveUi();
  renderAll();
}

function setSearch(v) {
  state.search = v;
  $('search-clear').hidden = !v;
  $('search-box').classList.toggle('has-value', !!v);
  renderAll();
}

/* ---------- 报价单购物车 ---------- */
function toggleCart(m, q, force) {
  const i = state.cart.findIndex((r) => r.modelId === m.id && r.itemId === q.id);
  const want = typeof force === 'boolean' ? force : i === -1;
  let changed = false;
  if (want && i === -1) {
    state.cart.push({ modelId: m.id, itemId: q.id, qty: 1 });
    changed = true;
  } else if (!want && i !== -1) {
    state.cart.splice(i, 1);
    changed = true;
  }
  if (!changed) return i !== -1;

  // 只更新这一行，避免整表重绘导致的闪烁和焦点丢失
  const tr = document.querySelector('tr[data-model-id="' + m.id + '"][data-item-id="' + q.id + '"]');
  if (tr) {
    tr.classList.toggle('is-in-cart', want);
    const box = tr.querySelector('input[type="checkbox"]');
    if (box) box.checked = want;
  }
  saveUi();
  renderBadge();
  renderCart();
  renderCheckAll(currentRows());
  return want;
}

/* ---------- 抽屉 ---------- */
function openDrawer() {
  if (state.drawerOpen) return;
  state.drawerOpen = true;
  $('scrim').hidden = false;
  $('drawer').setAttribute('aria-hidden', 'false');
  renderCart();
  void $('drawer').offsetWidth; // 强制回流，保证抽屉有滑入过渡
  $('scrim').classList.add('is-open');
  $('drawer').classList.add('is-open');
  setTimeout(() => $('qc-name').focus(), 280);
}

function closeDrawer() {
  if (!state.drawerOpen) return;
  state.drawerOpen = false;
  $('drawer').classList.remove('is-open');
  $('scrim').classList.remove('is-open');
  $('drawer').setAttribute('aria-hidden', 'true');
  setTimeout(() => { if (!state.drawerOpen) $('scrim').hidden = true; }, 300);
  $('btn-quote').focus();
}

/* ---------- 提示条 ---------- */
let closeActiveUndo = null;

function toast(msg, opts) {
  const o = opts || {};
  const stack = $('toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (o.error ? ' is-error' : '');
  el.innerHTML = '<span class="toast-icon">' + (o.error ? ICON_X : ICON_CHECK) + '</span><span class="toast-msg">' + esc(msg) + '</span>'
    + (o.action ? '<button type="button" class="toast-action">' + esc(o.action) + '</button>' : '');
  stack.appendChild(el);

  let timer = null;
  const dispose = () => {
    clearTimeout(timer);
    if (closeActiveUndo === dispose) closeActiveUndo = null;
    el.remove();
  };
  const close = () => {
    clearTimeout(timer);
    if (closeActiveUndo === dispose) closeActiveUndo = null;
    el.classList.add('is-out');
    setTimeout(() => el.remove(), 200);
  };

  if (o.action && o.onAction) {
    // 同一时刻只保留一个"撤销"：连续删除时，旧的撤销条立刻移除，
    // 否则点旧的那条会用过期快照把中间的操作一起覆盖掉。
    if (closeActiveUndo) closeActiveUndo();
    closeActiveUndo = dispose;
    el.querySelector('.toast-action').addEventListener('click', () => { o.onAction(); close(); });
  }
  timer = setTimeout(close, o.action ? 8000 : 3600);
}

/* ---------- 弹窗 ---------- */
function confirmDialog(opts) {
  const dlg = $('dlg-confirm');
  return new Promise((resolve) => {
    if (dlg.open) dlg.close();
    $('confirm-title').textContent = opts.title || '确认';
    $('confirm-text').textContent = opts.text || '';
    const ok = $('confirm-ok');
    ok.textContent = opts.okText || '确定';
    ok.className = 'btn ' + (opts.tone === 'primary' ? 'btn-primary' : 'btn-danger');
    dlg.returnValue = '';
    const onClose = () => {
      dlg.removeEventListener('close', onClose);
      resolve(dlg.returnValue === 'ok');
    };
    dlg.addEventListener('close', onClose);
    dlg.showModal();
    // 默认焦点放在「取消」上：误按回车不会删东西
    const cancelBtn = dlg.querySelector('button[value="cancel"]');
    setTimeout(() => (cancelBtn || ok).focus(), 20);
  });
}

function openModelDialog(model) {
  const dlg = $('dlg-model');
  const f = $('form-model');
  dlg.dataset.editId = model ? model.id : '';
  $('dlg-model-title').textContent = model ? '编辑型号' : '新增型号';
  fld(f, 'name').value = model ? model.name : '';
  fld(f, 'category').value = model ? model.category : '';
  $('model-error').hidden = true;
  const delBtn = $('btn-model-delete');
  delBtn.hidden = !model;

  return new Promise((resolve) => {
    let done = false;
    let onDelete = null;
    const finish = (v) => {
      if (done) return;
      done = true;
      f.removeEventListener('submit', onSubmit);
      dlg.removeEventListener('cancel', onCancel);
      if (onDelete) delBtn.removeEventListener('click', onDelete);
      delBtn.hidden = true;
      if (dlg.open) dlg.close();
      resolve(v);
    };
    const onCancel = () => finish(null);
    if (model) {
      onDelete = () => finish({ delete: true });
      delBtn.addEventListener('click', onDelete);
    }
    function onSubmit(e) {
      e.preventDefault();
      if (e.submitter && e.submitter.value === 'cancel') return finish(null);

      const name = fld(f, 'name').value.trim();
      const category = fld(f, 'category').value.trim() || '未分类';
      const editId = dlg.dataset.editId || '';
      if (!name) return showFieldError('model-error', '请填写型号名称，例如 GT4/46。');
      const dup = state.data.models.find((m) => m.name.toLowerCase() === name.toLowerCase() && m.id !== editId);
      if (dup) return showFieldError('model-error', '已经有同名型号「' + dup.name + '」了，换个名字，或直接编辑它。');
      finish({ name, category });
    }
    f.addEventListener('submit', onSubmit);
    dlg.addEventListener('cancel', onCancel);
    dlg.showModal();
    setTimeout(() => { fld(f, 'name').focus(); fld(f, 'name').select(); }, 30);
  });
}

function openItemDialog(model, item) {
  const dlg = $('dlg-item');
  const f = $('form-item');
  const editing = !!item;
  $('dlg-item-title').textContent = editing ? '编辑报价' : '新增报价';
  $('btn-save-next').hidden = editing;
  fld(f, 'model').value = model ? model.name : '';
  fld(f, 'model').disabled = editing;
  fld(f, 'item').value = item ? item.repair_item : '';
  fld(f, 'color').value = item ? item.color : '';
  fld(f, 'price').value = item ? item.price : '';
  fld(f, 'remark').value = item ? item.remark : '';
  $('item-error').hidden = true;
  $('item-error').classList.remove('is-warn');
  const delBtn = $('btn-item-delete');
  delBtn.hidden = !editing;

  return new Promise((resolve) => {
    let done = false;
    let onDelete = null;
    const finish = (v) => {
      if (done) return;
      done = true;
      fld(f, 'model').disabled = false;
      f.removeEventListener('submit', onSubmit);
      dlg.removeEventListener('cancel', onCancel);
      if (onDelete) delBtn.removeEventListener('click', onDelete);
      delBtn.hidden = true;
      if (dlg.open) dlg.close();
      resolve(v);
    };
    const onCancel = () => finish(null);
    if (editing) {
      onDelete = () => finish({ delete: true });
      delBtn.addEventListener('click', onDelete);
    }
    function onSubmit(e) {
      e.preventDefault();
      if (e.submitter && e.submitter.value === 'cancel') return finish(null);

      const modelName = fld(f, 'model').value.trim();
      const itemName = fld(f, 'item').value.trim();
      const price = readPrice(fld(f, 'price').value);
      if (!modelName) return showFieldError('item-error', '请填写所属型号。');
      const target = state.data.models.find((x) => x.name === modelName);
      if (!target) return showFieldError('item-error', '没有找到型号「' + modelName + '」，请先新增该型号。');
      if (!itemName) return showFieldError('item-error', '请填写维修项目，例如「更换屏幕总成」。');
      if (!(price > 0)) return showFieldError('item-error', '价格需要是大于 0 的数字，例如 135。');

      finish({
        next: e.submitter && e.submitter.value === 'next',
        modelName,
        repair_item: itemName,
        color: fld(f, 'color').value.trim(),
        price,
        remark: fld(f, 'remark').value.trim()
      });
    }
    f.addEventListener('submit', onSubmit);
    dlg.addEventListener('cancel', onCancel);
    dlg.showModal();
    setTimeout(() => {
      if (!editing) fld(f, 'item').focus();
      else { fld(f, 'price').focus(); fld(f, 'price').select(); }
    }, 30);
  });
}

/* 校验：价格必须是正数。
   注意不能只"过滤掉非数字"——那样 "-5" 会变成 5、"1e5" 会变成 15，
   必须整串匹配，任何多余字符都判为非法。 */
function readPrice(text) {
  const raw = String(text).replace(/[¥￥,\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(raw)) return NaN;
  const n = parseFloat(raw);
  if (!isFinite(n)) return NaN;
  return Math.round(n * 100) / 100;
}

function bindFormValidation() {
  const fItem = $('form-item');

  // 回车 = 主按钮（浏览器默认会选中排在前面的「取消」，必须纠正）
  [$('form-model'), fItem].forEach((form) => {
    form.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey) return;
      if (!/^INPUT$/.test(e.target.tagName)) return;
      e.preventDefault();
      const primary = form.querySelector('button[value="ok"]');
      if (primary) primary.click();
    });
  });

  // 输入时提示重复条目（不阻断保存）
  const watch = [fld(fItem, 'item'), fld(fItem, 'color')];
  const checkDup = () => {
    const modelName = fld(fItem, 'model').value.trim();
    const m = state.data.models.find((x) => x.name === modelName);
    if (!m) return;
    const itemName = fld(fItem, 'item').value.trim();
    const color = fld(fItem, 'color').value.trim();
    if (!itemName) return;
    const dup = m.items.find((q) => q.repair_item === itemName && (q.color || '') === color);
    if (dup) {
      $('item-error').hidden = false;
      $('item-error').classList.add('is-warn');
      $('item-error').textContent = '提示：该型号已有同项目、同颜色的报价 ¥' + money(dup.price) + '，保存后会新增为另一条。';
    } else if ($('item-error').classList.contains('is-warn')) {
      $('item-error').hidden = true;
      $('item-error').classList.remove('is-warn');
    }
  };
  watch.forEach((el) => el.addEventListener('input', checkDup));
}

function showFieldError(id, text) {
  const el = $(id);
  el.hidden = false;
  el.classList.remove('is-warn');
  el.textContent = text;
}

/* ---------- 增删改 ---------- */
function nextId(prefix) {
  return prefix + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
}

function snapshot() {
  return JSON.parse(JSON.stringify(state.data));
}

function withUndo(label, fn) {
  const snap = snapshot();
  const cartSnap = JSON.parse(JSON.stringify(state.cart));
  fn();
  persistData();
  saveUi();
  renderAll();
  toast(label, {
    action: '撤销',
    onAction: () => {
      state.data = snap;
      state.cart = cartSnap;
      validateSelection();
      persistData();
      saveUi();
      renderAll();
    }
  });
}

async function addModel() {
  const v = await openModelDialog(null);
  if (!v || !v.name) return;
  const m = { id: nextId('m'), name: v.name, category: v.category, order: state.data.models.length, items: [] };
  state.data.models.push(m);
  if (state.data.categories.indexOf(v.category) === -1) state.data.categories.push(v.category);
  state.selectedModelId = m.id;
  state.selectedItemId = null;
  persistData();
  saveUi();
  renderAll();
  toast('已新增型号「' + m.name + '」');
}

async function editModel() {
  const m = findModel(state.selectedModelId);
  if (!m) return;
  const v = await openModelDialog(m);
  if (!v) return;
  if (v.delete) { await deleteModel(); return; }
  if (!v.name) return;
  if (v.category !== m.category && state.data.categories.indexOf(v.category) === -1) {
    state.data.categories.push(v.category);
  }
  m.name = v.name;
  m.category = v.category;
  persistData();
  renderAll();
  toast('已保存型号信息');
}

async function deleteModel() {
  const m = findModel(state.selectedModelId);
  if (!m) return;
  const ok = await confirmDialog({
    title: '删除型号「' + m.name + '」？',
    text: '会连同该型号的 ' + m.items.length + ' 条报价一起删除。删除后 8 秒内还能撤销。',
    okText: '删除',
  });
  if (!ok) return;
  withUndo('已删除型号「' + m.name + '」', () => {
    state.data.models = state.data.models.filter((x) => x.id !== m.id);
    state.cart = state.cart.filter((r) => r.modelId !== m.id);
    if (state.selectedModelId === m.id) {
      state.selectedModelId = null;
      state.selectedItemId = null;
    }
    validateSelection();
  });
}

async function addItem() {
  const m = findModel(state.selectedModelId);
  const v = await openItemDialog(m, null);
  if (!v || !v.repair_item) return;
  const target = state.data.models.find((x) => x.name === v.modelName);
  if (!target) { toast('找不到型号「' + v.modelName + '」', { error: true }); return; }
  target.items.push({
    id: nextId(target.id + '-'),
    repair_item: v.repair_item,
    color: v.color,
    price: v.price,
    remark: v.remark
  });
  state.selectedModelId = target.id;
  state.selectedItemId = null;
  persistData();
  saveUi();
  renderAll();
  toast('已新增报价：' + target.name + ' · ' + v.repair_item);
  if (v.next) addItem();
}

async function editItem(modelArg, itemArg, itemId) {
  const m = modelArg || findModel(state.selectedModelId);
  if (!m) return;
  const q = itemArg || findItem(m, itemId || state.selectedItemId);
  if (!q) return;
  const v = await openItemDialog(m, q);
  if (!v) return;
  if (v.delete) { deleteItem(m, q); return; }
  if (!v.repair_item) return;
  if (!(v.price > 0)) return;
  q.repair_item = v.repair_item;
  q.color = v.color;
  q.price = v.price;
  q.remark = v.remark;
  state.selectedModelId = m.id;
  persistData();
  renderAll();
  toast('已保存报价');
}

function deleteItem(m, q) {
  if (!m || !q) return;
  withUndo('已删除「' + q.repair_item + '」', () => {
    m.items = m.items.filter((x) => x.id !== q.id);
    state.cart = state.cart.filter((r) => !(r.modelId === m.id && r.itemId === q.id));
    state.selectedItemId = null;
  });
}

/* ---------- 数据规范化 ----------
   数据文件是唯一的资产。只要它被写坏（截断、手工改错、旧版本结构），
   界面不能白屏——这里把任意输入"压"成可用结构，并告诉用户做过修复。 */
function normalizeData(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let repaired = !raw || typeof raw !== 'object' || !Array.isArray(src.models);

  const shopSrc = src.shop && typeof src.shop === 'object' ? src.shop : {};
  const shop = {
    name: String(shopSrc.name == null ? 'Kemagic Repair' : shopSrc.name).trim() || 'Kemagic Repair',
    phone: String(shopSrc.phone == null ? '' : shopSrc.phone).trim(),
    note: String(shopSrc.note == null ? '' : shopSrc.note).trim()
  };

  const categories = [];
  const addCat = (c) => {
    const s = String(c == null ? '' : c).trim();
    if (s && categories.indexOf(s) === -1) categories.push(s);
    return s || '未分类';
  };
  if (Array.isArray(src.categories)) src.categories.forEach((c) => addCat(c));

  const seenModel = new Set();
  const models = [];
  const modelsIn = Array.isArray(src.models) ? src.models : [];
  modelsIn.forEach((m, i) => {
    if (!m || typeof m !== 'object') { repaired = true; return; }
    let id = String(m.id == null ? '' : m.id).trim() || ('m' + i);
    if (seenModel.has(id)) { id = id + '_' + i; repaired = true; }
    seenModel.add(id);

    const name = String(m.name == null ? '' : m.name).trim() || ('未命名型号 ' + (i + 1));
    if (!String(m.name == null ? '' : m.name).trim()) repaired = true;
    const category = addCat(m.category);

    const seenItem = new Set();
    const items = [];
    const itemsIn = Array.isArray(m.items) ? m.items : [];
    if (!Array.isArray(m.items)) repaired = true;
    itemsIn.forEach((q, j) => {
      if (!q || typeof q !== 'object') { repaired = true; return; }
      let itemId = String(q.id == null ? '' : q.id).trim() || (id + '-' + j);
      if (seenItem.has(itemId)) { itemId = itemId + '_' + j; repaired = true; }
      seenItem.add(itemId);
      const priceNum = Number(q.price);
      const price = isFinite(priceNum) && priceNum >= 0 ? Math.round(priceNum * 100) / 100 : 0;
      if (!isFinite(priceNum)) repaired = true;
      items.push({
        id: itemId,
        repair_item: String(q.repair_item == null ? '' : q.repair_item).trim() || '(未命名项目)',
        color: String(q.color == null ? '' : q.color).trim(),
        price,
        remark: String(q.remark == null ? '' : q.remark).trim()
      });
    });

    models.push({
      id,
      name,
      category,
      order: Number.isFinite(Number(m.order)) ? Number(m.order) : i,
      items
    });
  });

  return {
    data: { version: Number(src.version) || 1, shop, categories, models },
    repaired
  };
}

/* ---------- 数据校验与恢复 ---------- */
function validateSelection() {
  if (!findModel(state.selectedModelId)) {
    state.selectedModelId = null;
    state.selectedItemId = null;
  }
  const m = findModel(state.selectedModelId);
  if (state.selectedItemId && !findItem(m, state.selectedItemId)) state.selectedItemId = null;
  state.cart = state.cart.filter((r) => {
    const mm = findModel(r.modelId);
    return mm && findItem(mm, r.itemId);
  });
}

/* ---------- 报价单文档 ---------- */
function buildQuoteHtml() {
  const shop = state.data.shop || {};
  const rows = cartRows();
  const total = totalOf(rows);
  const now = new Date();
  const dateStr = now.toLocaleDateString('zh-CN');
  const no = 'KM' + now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0')
    + String(now.getDate()).padStart(2, '0') + '-' + String(now.getTime() % 10000).padStart(4, '0');

  const rowHtml = rows.map((r) => ''
    + '<tr>'
    + '<td>' + esc(r.m.name) + '</td>'
    + '<td>' + esc(r.q.repair_item) + '</td>'
    + '<td>' + esc(r.q.color || '—') + '</td>'
    + '<td class="num">¥' + money(r.q.price) + '</td>'
    + '<td class="num">' + r.qty + '</td>'
    + '<td class="num">¥' + money(r.q.price * r.qty) + '</td>'
    + '<td class="remark">' + esc(r.q.remark || '') + '</td>'
    + '</tr>').join('');

  const customer = [state.customer.name, state.customer.phone].filter(Boolean).join('　');
  const note = state.note || shop.note || '';

  return '<!DOCTYPE html>'
    + '<html lang="zh-CN"><head><meta charset="UTF-8"><title>报价单 ' + no + '</title>'
    + '<style>'
    + '*{box-sizing:border-box;margin:0;padding:0}'
    + 'body{font-family:"Segoe UI Variable Text","Segoe UI","Microsoft YaHei UI","Microsoft YaHei",sans-serif;'
    + 'color:#000;padding:40px 44px;font-size:13px;line-height:1.55;background:#fff}'
    + '.doc{max-width:740px;margin:0 auto}'
    + 'header{display:flex;justify-content:space-between;align-items:flex-end;'
    + 'border-bottom:1px solid #000;padding-bottom:16px}'
    + 'h1{font-size:26px;font-weight:500;letter-spacing:-.02em;color:#000}'
    + '.shop{text-align:right;color:#737373;line-height:1.7;font-size:11px}'
    + '.shop b{display:block;font-size:13px;color:#000;font-weight:500;margin-bottom:2px}'
    + '.meta{display:flex;gap:26px;padding:14px 0 16px;color:#737373;font-size:11.5px}'
    + '.meta b{color:#000;font-weight:400;font-family:ui-monospace,Consolas,monospace}'
    + 'table{width:100%;border-collapse:collapse;margin-top:2px}'
    + 'th{text-align:left;padding:9px 10px;border-bottom:1px solid #000;'
    + 'font-size:11px;color:#737373;font-weight:500}'
    + 'td{padding:10px 10px;border-bottom:1px solid #e5e5e5;font-size:12.5px;color:#000}'
    + '.num{text-align:right;font-family:ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums;white-space:nowrap}'
    + '.remark{color:#737373;font-size:11.5px}'
    + 'tfoot td{border:none;padding-top:18px}'
    + '.total{text-align:right;font-size:11px;color:#737373}'
    + '.total strong{font-family:ui-monospace,Consolas,monospace;font-size:26px;'
    + 'font-weight:400;color:#000;margin-left:10px}'
    + '.note{color:#737373;margin-top:20px;font-size:11.5px;padding-top:12px;border-top:1px solid #e5e5e5}'
    + 'footer{margin-top:40px;color:#a3a3a3;font-size:10.5px;display:flex;justify-content:space-between}'
    + '@media print{body{padding:0}}'
    + '</style></head><body><div class="doc">'
    + '<header><div><h1>维修报价单</h1>'
    + '<div class="meta"><span>单号 <b>' + no + '</b></span><span>日期 <b>' + dateStr + '</b></span>'
    + (customer ? '<span>客户 <b>' + esc(customer) + '</b></span>' : '') + '</div></div>'
    + '<div class="shop"><b>' + esc(shop.name || '') + '</b>'
    + (shop.phone ? '<div>电话 ' + esc(shop.phone) + '</div>' : '') + '</div></header>'
    + '<table><thead><tr><th>型号</th><th>维修项目</th><th>颜色</th><th class="num">单价</th>'
    + '<th class="num">数量</th><th class="num">小计</th><th>备注</th></tr></thead>'
    + '<tbody>' + rowHtml + '</tbody>'
    + '<tfoot><tr><td colspan="7" class="total">合计<strong>¥' + money(total) + '</strong></td></tr></tfoot>'
    + '</table>'
    + (note ? '<div class="note">备注：' + esc(note) + '</div>' : '')
    + '<footer><span>' + esc(shop.name || '') + ' · 智能手表维修</span><span>报价有效期以到店确认为准</span></footer>'
    + '</div></body></html>';
}

async function doPrint() {
  if (!cartRows().length) { toast('报价单是空的', { error: true }); return; }
  try {
    const r = await window.api.printQuote(buildQuoteHtml());
    if (r && r.ok === false) toast('打印失败：' + (r.error || '未知错误'), { error: true });
  } catch (e) {
    toast('打印失败：' + ((e && e.message) || e), { error: true });
  }
}

async function doSavePdf() {
  if (!cartRows().length) { toast('报价单是空的', { error: true }); return; }
  let r;
  try {
    r = await window.api.saveQuotePdf(buildQuoteHtml());
  } catch (e) {
    toast('保存失败：' + ((e && e.message) || e), { error: true });
    return;
  }
  if (!r || r.canceled) return;
  if (!r.ok) { toast('保存失败：' + (r.error || '未知错误'), { error: true }); return; }
  toast('PDF 已保存：' + String(r.filePath || '报价单.pdf').split(/[\\/]/).pop(), {
    action: '打开',
    onAction: () => window.api.openPath(r.filePath)
  });
}

function newQuote() {
  if (state.cart.length) {
    confirmDialog({
      title: '开始一张新的报价单？',
      text: '当前报价单里的 ' + state.cart.length + ' 条会先清空，已保存的报价数据不受影响。',
      okText: '清空并新建',
    }).then((ok) => {
      if (!ok) return;
      resetQuote();
      openDrawer();
      toast('已开始新的报价单');
    });
    return;
  }
  resetQuote();
  openDrawer();
}

function resetQuote() {
  state.cart = [];
  state.customer = { name: '', phone: '' };
  state.note = '';
  $('qc-name').value = '';
  $('qc-phone').value = '';
  $('qs-note').value = '';
  saveUi();
  renderBadge();
  renderCart();
  renderGrid();
}

/* ---------- Excel ---------- */
async function doExportExcel() {
  const btn = $('btn-export');
  if (btn.disabled) return; // 连点只走一次，别弹出两个保存框
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = '导出中…';
  try {
    const r = await window.api.exportExcel(state.data);
    if (!r || r.canceled) return; // 用户自己在保存框点了取消，不用再提示
    if (!r.ok) {
      toast('导出失败：' + (r.error || '未知错误'), { error: true });
      return;
    }
    toast('已导出 ' + r.count + ' 条报价', { action: '打开位置', onAction: () => window.api.openPath(r.dir) });
  } catch (e) {
    // 主进程异常以前会变成一个没人处理的 Promise 拒绝，界面上什么都不发生；
    // 现在至少要把原因说出来，别让用户对着一个没反应的按钮猜。
    toast('导出失败：' + ((e && e.message) || e), { error: true });
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

async function doImportExcel() {
  let r;
  try {
    r = await window.api.importExcel();
  } catch (e) {
    toast('导入失败：' + ((e && e.message) || e), { error: true });
    return;
  }
  if (!r || !r.ok) {
    if (r && r.error) toast('导入失败：' + r.error, { error: true });
    return;
  }
  const count = r.models.reduce((s, m) => s + m.items.length, 0);
  const ok = await confirmDialog({
    title: '用 Excel 替换全部报价？',
    text: '将导入 ' + r.models.length + ' 个型号、' + count + ' 条报价，覆盖现在的全部数据。建议先「导出 Excel」备份。',
    okText: '导入并覆盖',
  });
  if (!ok) return;

  const snap = snapshot();
  const imported = normalizeData({ ...state.data, models: r.models, categories: r.categories });
  state.data.models = imported.data.models;
  state.data.categories = imported.data.categories;
  state.selectedModelId = null;
  state.selectedItemId = null;
  state.cart = [];
  validateSelection();
  persistData();
  saveUi();
  renderAll();
  toast('已导入 ' + r.models.length + ' 个型号、' + count + ' 条报价', {
    action: '撤销',
    onAction: () => { state.data = snap; validateSelection(); persistData(); renderAll(); }
  });
}

/* ---------- 事件 ---------- */
function bindEvents() {
  const search = $('search');
  search.addEventListener('input', (e) => setSearch(e.target.value));
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); clearSearch(); search.blur(); }
  });
  $('search-clear').addEventListener('click', () => { clearSearch(); search.focus(); });
  $('search-box').addEventListener('click', (e) => { if (e.target === $('search-box')) search.focus(); });

  // 型号库：点系列展开/收起，点型号选中
  $('model-list').addEventListener('click', (e) => {
    const head = e.target.closest('.cat-row');
    if (head) { toggleCategory(head.dataset.cat); return; }
    const row = e.target.closest('.model-row');
    if (row) selectModel(row.dataset.modelId);
  });

  $('btn-home').addEventListener('click', goHome);
  $('btn-crumb-home').addEventListener('click', goHome);

  $('btn-add-model').addEventListener('click', addModel);
  $('btn-edit-model').addEventListener('click', editModel);
  $('btn-add-item').addEventListener('click', addItem);

  // 表格：点击选择 / 勾选加入 / 行操作
  const body = $('grid-body');
  body.addEventListener('pointerdown', onDragDown);
  body.addEventListener('keydown', onDragHandleKey);

  body.addEventListener('click', (e) => {
    const tr = e.target.closest('tr');
    if (!tr) return;
    if (e.target.closest('.drag-handle')) return;
    if (suppressClickItemId) {
      const justMoved = suppressClickItemId;
      suppressClickItemId = null;
      if (tr.dataset.itemId === justMoved) return;
    }
    const m = findModel(tr.dataset.modelId);
    const q = m && findItem(m, tr.dataset.itemId);
    if (!m || !q) return;

    const btn = e.target.closest('button[data-act]');
    if (btn) {
      if (btn.dataset.act === 'edit') editItem(m, q);
      else deleteItem(m, q);
      return;
    }
    if (e.target.matches('input[type="checkbox"]')) return;

    if (query()) {
      selectModel(m.id, { flashItemId: q.id });
      return;
    }
    state.selectedItemId = q.id;
    saveUi();
    renderGrid();
    editItem(m, q);
  });

  body.addEventListener('dblclick', (e) => {
    if (e.target.closest('.drag-handle')) return;
    const tr = e.target.closest('tr');
    if (!tr) return;
    const m = findModel(tr.dataset.modelId);
    const q = m && findItem(m, tr.dataset.itemId);
    if (m && q) editItem(m, q);
  });

  body.addEventListener('change', (e) => {
    if (!e.target.matches('input[type="checkbox"]')) return;
    const tr = e.target.closest('tr');
    const m = findModel(tr.dataset.modelId);
    const q = m && findItem(m, tr.dataset.itemId);
    if (m && q) toggleCart(m, q, e.target.checked);
  });

  $('check-all').addEventListener('change', (e) => {
    const rows = currentRows();
    const want = e.target.checked;
    rows.forEach(({ m, q }) => toggleCart(m, q, want));
  });

  document.querySelectorAll('.th-sort').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.sort;
      if (state.sort.key !== key) state.sort = { key, dir: 1 };
      else if (state.sort.dir === 1) state.sort = { key, dir: -1 };
      else state.sort = { key: '', dir: 1 };
      saveUi();
      renderGrid();
      document.querySelectorAll('.th-sort').forEach((b) => {
        b.classList.toggle('is-asc', state.sort.key === b.dataset.sort && state.sort.dir === 1);
        b.classList.toggle('is-desc', state.sort.key === b.dataset.sort && state.sort.dir === -1);
      });
    });
  });

  // 报价单抽屉
  $('btn-quote').addEventListener('click', openDrawer);
  $('drawer-close').addEventListener('click', closeDrawer);
  $('scrim').addEventListener('click', closeDrawer);
  $('btn-go-pick').addEventListener('click', closeDrawer);
  $('btn-print').addEventListener('click', doPrint);
  $('btn-save-pdf').addEventListener('click', doSavePdf);
  $('btn-clear-cart').addEventListener('click', async () => {
    if (!state.cart.length) return;
    const ok = await confirmDialog({
      title: '清空报价单？',
      text: '将移除当前报价单里的 ' + state.cart.length + ' 条，报价库数据不受影响。',
      okText: '清空',
    });
    if (ok) { resetQuote(); toast('报价单已清空'); }
  });

  $('qc-name').addEventListener('input', (e) => { state.customer.name = e.target.value; saveUi(); });
  $('qc-phone').addEventListener('input', (e) => { state.customer.phone = e.target.value; saveUi(); });
  $('qs-note').addEventListener('input', (e) => { state.note = e.target.value; saveUi(); });

  // 状态栏
  $('btn-help').addEventListener('click', () => $('dlg-help').showModal());
  $('btn-help-close').addEventListener('click', () => $('dlg-help').close());
  $('btn-data-file').addEventListener('click', async () => {
    try {
      const p = await window.api.dataFilePath();
      const dir = p.replace(/[\\/][^\\/]+$/, '');
      window.api.openPath(dir);
      toast('数据文件：' + p);
    } catch (e) {
      toast('打不开数据目录：' + ((e && e.message) || e), { error: true });
    }
  });
  $('btn-export').addEventListener('click', doExportExcel);
  $('btn-import').addEventListener('click', doImportExcel);
  $('empty-action').addEventListener('click', clearSearch);

  // 键盘
  window.addEventListener('blur', () => { if (drag.active) cancelDrag(); });

  document.addEventListener('keydown', (e) => {
    if (drag.active) {
      if (e.key === 'Escape') { cancelDrag(); e.preventDefault(); return; }
      return; // 拖动过程中不响应其它快捷键
    }
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === '/' && !inField) {
      e.preventDefault();
      $('search').focus();
      $('search').select();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      $('search').focus();
      $('search').select();
      return;
    }
    if (e.key === 'Escape') {
      if ($('drawer').classList.contains('is-open')) { closeDrawer(); return; }
      if (query()) { clearSearch(); return; }
      if (document.activeElement === $('search')) { $('search').blur(); return; }
      if (state.showHero === false) { goHome(); return; }
      return;
    }
    if (inField) return;
    if ($('drawer').classList.contains('is-open') || $('dlg-model').open || $('dlg-item').open) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const list = $('model-list');
      const rows = Array.from(list.querySelectorAll('.model-row'));
      if (!rows.length) return;
      const idx = rows.findIndex((r) => r.dataset.modelId === state.selectedModelId);
      const next = e.key === 'ArrowDown' ? Math.min(rows.length - 1, idx + 1) : Math.max(0, idx - 1);
      if (idx === -1 && e.key === 'ArrowDown') { selectModel(rows[0].dataset.modelId); e.preventDefault(); return; }
      if (rows[next]) {
        selectModel(rows[next].dataset.modelId);
        rows[next].scrollIntoView({ block: 'nearest' });
        e.preventDefault();
      }
    }
    if (e.key === 'Delete' && state.selectedItemId) {
      const m = findModel(state.selectedModelId);
      const q = findItem(m, state.selectedItemId);
      if (m && q) { deleteItem(m, q); e.preventDefault(); }
    }
  });

  window.api.onMenu((action) => {
    switch (action) {
      case 'new-quote': newQuote(); break;
      case 'import-excel': doImportExcel(); break;
      case 'export-excel': doExportExcel(); break;
      case 'add-model': addModel(); break;
      case 'add-item': addItem(); break;
      case 'edit-selected':
        if (state.selectedItemId) {
          const m = findModel(state.selectedModelId);
          editItem(m, findItem(m, state.selectedItemId));
        } else editModel();
        break;
      case 'delete-selected': {
        const m = findModel(state.selectedModelId);
        const q = m && findItem(m, state.selectedItemId);
        if (q) deleteItem(m, q);
        else deleteModel();
        break;
      }
      case 'reset-data': resetData(); break;
      case 'refresh': init(); break;
      case 'print-quote': openDrawer(); doPrint(); break;
      case 'save-pdf': openDrawer(); doSavePdf(); break;
    }
  });
}

async function resetData() {
  const ok = await confirmDialog({
    title: '恢复内置的初始报价？',
    text: '当前所有修改（新增、编辑、删除的条目）都会被内置的 27 个型号 / 213 条报价覆盖。',
    okText: '恢复内置数据',
  });
  if (!ok) return;
  let fresh;
  try {
    fresh = await window.api.resetData();
  } catch (e) {
    toast('恢复失败：' + ((e && e.message) || e), { error: true });
    return;
  }
  state.data = normalizeData(fresh).data;
  state.selectedModelId = null;
  state.selectedItemId = null;
  state.cart = [];
  validateSelection();
  saveUi();
  renderAll();
  toast('已恢复内置数据');
}

/* ---------- 启动 ---------- */
function renderFilterOptions() {
  $('cat-list').innerHTML = state.data.categories.map((c) => '<option value="' + esc(c) + '">').join('');
  $('model-list-dl').innerHTML = state.data.models.map((m) => '<option value="' + esc(m.name) + '">').join('');
}

async function init() {
  const normalized = normalizeData(await window.api.loadData());
  state.data = normalized.data;
  if (normalized.repaired) {
    setTimeout(() => toast('数据文件结构异常，已自动修复可用部分', { error: true }), 600);
  }
  if (!state.data.shop) state.data.shop = { name: 'Kemagic Repair', phone: '', note: '价格仅供参考，以实际检测为准' };
  if (!Array.isArray(state.data.categories)) state.data.categories = [];

  const saved = loadUi();
  if (saved) {
    state.sort = saved.sort && saved.sort.key !== undefined ? saved.sort : { key: '', dir: 1 };
    state.cart = Array.isArray(saved.cart) ? saved.cart : [];
    state.customer = saved.customer || { name: '', phone: '' };
    state.note = saved.note || '';
    state.selectedModelId = saved.selectedModelId || null;
    state.openCats = Array.isArray(saved.openCats) ? saved.openCats : [];
    state.rootOpen = saved.rootOpen === true;
  }
  validateSelection();
  renderFilterOptions();
  renderAll();

  $('qc-name').value = state.customer.name || '';
  $('qc-phone').value = state.customer.phone || '';
  $('qs-note').value = state.note || '';
  document.querySelectorAll('.th-sort').forEach((b) => {
    b.classList.toggle('is-asc', state.sort.key === b.dataset.sort && state.sort.dir === 1);
    b.classList.toggle('is-desc', state.sort.key === b.dataset.sort && state.sort.dir === -1);
  });
  setSaveState('已就绪', '');

  // 构建标记：确认窗口里跑的就是磁盘上这份代码
  const lm = new Date(document.lastModified);
  const two = (n) => String(n).padStart(2, '0');
  const stamp = 'build ' + two(lm.getMonth() + 1) + '-' + two(lm.getDate()) + ' ' + two(lm.getHours()) + ':' + two(lm.getMinutes());
  $('st-build').textContent = stamp;
  $('st-build').title = '界面文件最后修改时间：' + lm.toLocaleString('zh-CN');
}

(function boot() {
  // 顶部「清除搜索」按钮（仅搜索态出现）
  const clearBtn = document.createElement('button');
  clearBtn.id = 'btn-clear-search';
  clearBtn.type = 'button';
  clearBtn.className = 'btn btn-ghost';
  clearBtn.textContent = '清除搜索';
  clearBtn.hidden = true;
  clearBtn.addEventListener('click', clearSearch);
  $('head-actions').insertBefore(clearBtn, $('btn-edit-model'));

  bindFormValidation();
  bindEvents();
  init();

  // 关闭窗口前尽量把未落盘的改动写出去（防止 300ms 防抖窗口内退出）
  window.addEventListener('beforeunload', () => {
    try { clearTimeout(saveTimer); window.api.saveData(state.data); } catch (e) { /* ignore */ }
  });

  setInterval(() => saveUi(), 5000);
})();
