/* 界面自检：在浏览器里跑一遍（由 tests/selftest.js 注入） */
(async function () {
  const log = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const ok = (n, c, x) => log.push((c ? 'PASS ' : 'FAIL ') + n + (x !== undefined ? ' [' + x + ']' : ''));
  try {
    await sleep(400);

    // I 首页流转：收起整棵树 = 回首页
    ok('I1 启动在首页', !$('#hero').hidden && $('#table-panel').hidden);
    $('.cat-root').click(); await sleep(120);
    ok('I2 展开「全部系列」后仍在首页', !$('#hero').hidden);
    const gtHead = $$('.cat-level-2').find((h) => h.textContent.indexOf('GT系列') === 0);
    gtHead.click(); await sleep(120);
    $$('.model-row')[0].click(); await sleep(150);
    ok('I3 选中型号后进入表格', !$('#table-panel').hidden && $('#hero').hidden);
    $('.cat-root').click(); await sleep(220);
    ok('I4 收起「全部系列」自动回首页', !$('#hero').hidden && $('#table-panel').hidden);
    $('.cat-root').click(); await sleep(120);

    // A 空数据
    const keep = state.data;
    state.data = { version: 1, shop: { name: 'K', phone: '', note: '' }, categories: [], models: [] };
    validateSelection(); renderAll(); await sleep(80);
    ok('A1 空数据不崩溃，显示欢迎页', !$('#hero').hidden);
    ok('A2 空数据统计为 0', $('#hero-sub').textContent.indexOf('0 个型号') >= 0);
    state.data = keep; validateSelection(); renderAll(); await sleep(80);

    // B 超长内容 + XSS
    const m0 = state.data.models[0];
    const keepName = m0.name, keepItems = m0.items;
    m0.name = '超长型号'.repeat(10);
    m0.items = [{ id: 'x1', repair_item: '超长项目'.repeat(20), color: '黑', price: 123456.78, remark: '很长备注'.repeat(30) }];
    state.showHero = false; state.selectedModelId = m0.id; renderAll(); await sleep(100);
    ok('B1 超长内容不撑破页面', document.body.scrollWidth <= window.innerWidth);
    ok('B2 标题按 CSS 截断', getComputedStyle($('#head-title')).textOverflow === 'ellipsis');
    ok('B3 大金额正确显示', $('#grid-body .price').textContent.indexOf('123456') >= 0);
    m0.name = keepName; m0.items = keepItems; renderAll(); await sleep(60);

    const m1 = state.data.models.find((m) => m.name === 'GT3/46') || state.data.models[0];
    m1.items.push({ id: 'xss1', repair_item: '<img src=x onerror="window.__xss=1">', color: '<b>红</b>', price: 1, remark: '<script>window.__xss2=1<\/script>' });
    state.showHero = false; state.selectedModelId = m1.id; renderAll(); await sleep(120);
    ok('B4 HTML 不会被注入执行', !document.querySelector('#grid-body img') && window.__xss === undefined && window.__xss2 === undefined);
    ok('B5 HTML 按原文显示', $('#grid-body').textContent.indexOf('<img src=x') >= 0);
    m1.items.pop(); renderAll(); await sleep(60);

    // C 价格输入边界
    const dlg = $('#dlg-item');
    if (!dlg.open) { $('#btn-add-item').click(); await sleep(250); }
    const cases = [['-5', false], ['0', false], ['abc', false], ['1e5', false], ['1.2.3', false], ['   ', false], ['12.345', true], ['  99  ', true], ['¥88', true]];
    for (const [val, shouldPass] of cases) {
      if (!dlg.open) { $('#btn-add-item').click(); await sleep(200); }
      dlg.querySelector('[name=item]').value = '边界测试';
      dlg.querySelector('[name=price]').value = val;
      dlg.querySelector('button[value=ok]').click();
      await sleep(110);
      const passed = !dlg.open;
      ok('C 价格 "' + val + '" ' + (shouldPass ? '接受' : '拒绝'), passed === shouldPass, passed ? 'accepted' : 'rejected');
      if (passed) { const u = $$('.toast-action').pop(); if (u) u.click(); await sleep(140); }
    }
    if (dlg.open) dlg.querySelector('button[value=cancel]').click();
    await sleep(120);

    // D 连点 / 重复提交
    const before = $$('#grid-body tr').length;
    $('#btn-add-item').click(); await sleep(200);
    const d2 = $('#dlg-item');
    d2.querySelector('[name=item]').value = '连点'; d2.querySelector('[name=price]').value = '11';
    const btn = d2.querySelector('button[value=ok]');
    btn.click(); btn.click(); btn.click();
    await sleep(400);
    ok('D1 连点保存只加一行', $$('#grid-body tr').length === before + 1, before + ' -> ' + $$('#grid-body tr').length);
    $('#btn-add-item').click(); $('#btn-add-item').click(); $('#btn-add-item').click(); await sleep(300);
    ok('D2 连点新增只开一个弹窗', $('#dlg-item').open && (window.__errs || []).length === 0);
    if ($('#dlg-item').open) $('#dlg-item').querySelector('button[value=cancel]').click();
    await sleep(120);

    const cb = $('#grid-body input[type=checkbox]');
    cb.click(); cb.click(); cb.click(); await sleep(100);
    ok('D3 连点勾选只入单一次', $('#quote-badge').textContent === '1', $('#quote-badge').textContent);
    for (let i = 0; i < 5; i++) $('#check-all').click();
    await sleep(200);
    ok('D4 全选连点无重复', state.cart.length === new Set(state.cart.map((r) => r.modelId + '/' + r.itemId)).size);

    // E 删除联动
    const cartCount = state.cart.length;
    $$('#grid-body tr')[0].click(); await sleep(250);
    $('#btn-item-delete').click(); await sleep(300);
    ok('E1 删除后报价单同步', state.cart.length < cartCount, cartCount + ' -> ' + state.cart.length);
    ok('E2 报价单无失效引用', state.cart.every((r) => state.data.models.some((m) => m.id === r.modelId && m.items.some((q) => q.id === r.itemId))));

    // F 性能
    const m2 = state.data.models[0];
    const keep2 = m2.items;
    m2.items = Array.from({ length: 500 }, (_, i) => ({ id: 'p' + i, repair_item: '项目' + i, color: '', price: i + 1, remark: '备注' + i }));
    state.selectedModelId = m2.id;
    const t0 = performance.now();
    renderAll();
    const cost = performance.now() - t0;
    ok('F1 500 行渲染 < 800ms', cost < 800, Math.round(cost) + 'ms');
    ok('F2 500 行时无横向滚动', document.body.scrollWidth <= window.innerWidth);
    m2.items = keep2; renderAll(); await sleep(60);

    // G 键盘 / 搜索边界
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true }));
    await sleep(120);
    ok('G1 空选中快捷键不报错', (window.__errs || []).length === 0);
    const s = document.getElementById('search');
    s.value = 'x'.repeat(2000); s.dispatchEvent(new Event('input', { bubbles: true })); await sleep(150);
    ok('G2 超长搜索串不崩溃', (window.__errs || []).length === 0);
    s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); await sleep(100);

    // H 布局 / 可访问性
    ok('H1 页面无横向滚动', document.body.scrollWidth <= window.innerWidth, document.body.scrollWidth + '/' + window.innerWidth);
    ok('H2 图标按钮都有名称', $$('.icon-btn').filter((b) => !b.getAttribute('aria-label') && !b.getAttribute('title')).length === 0);
    ok('H3 没有无名按钮', $$('button').filter((b) => !b.textContent.trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')).length === 0);
    ok('H4 有构建标记', $('.st-build').textContent.indexOf('build') === 0, $('.st-build').textContent);

    // J 对抗性输入：数据文件被写坏、撤销叠加、极端规模、缩放
    const keepAll = JSON.parse(JSON.stringify(state.data));
    const broken = [
      ['models 是字符串', { version: 1, shop: null, categories: null, models: 'oops' }],
      ['items 为 null', { categories: ['A'], models: [{ id: 'a1', name: 'X', category: 'A', items: null }] }],
      ['字段类型错', { models: [{ id: 'a1', name: null, items: [{ id: 'i1', repair_item: 123, price: 'abc', remark: null }] }] }],
      ['空对象 {}', {}],
      ['models 里混垃圾', { models: [null, 5, 'x', { id: 'ok', name: '能用的', items: [{ price: 10 }] }] }],
      ['重复 id', { models: [{ id: 'same', name: 'A', items: [{ id: 'i', repair_item: 'a', price: 1 }] }, { id: 'same', name: 'B', items: [{ id: 'i', repair_item: 'b', price: 2 }] }] }]
    ];
    for (const [label, bad] of broken) {
      const n = normalizeData(bad);
      state.data = n.data; state.showHero = true; state.selectedModelId = null;
      let alive = true;
      try { validateSelection(); renderAll(); } catch (e) { alive = false; }
      ok('J 结构攻击：' + label, alive, n.repaired ? '已修复' : '原样');
    }
    state.data = normalizeData(keepAll).data;
    state.showHero = false; state.selectedModelId = state.data.models[0].id;
    validateSelection(); renderAll(); await sleep(80);
    ok('J 修复后数据仍完整', state.data.models.length === keepAll.models.length && state.data.models[0].items.length === keepAll.models[0].items.length);

    // 连删 3 次：只留一个撤销，撤销只回退最后一次
    const dm = state.data.models[1] || state.data.models[0];
    const dmItems = dm.items;
    dm.items = Array.from({ length: 5 }, (_, i) => ({ id: 'd' + i, repair_item: '删' + i, color: '', price: 1, remark: '' }));
    state.selectedModelId = dm.id; renderAll(); await sleep(100);
    for (let k = 0; k < 3; k++) {
      $$('#grid-body tr')[0].click(); await sleep(150);
      const del = $('#btn-item-delete');
      if (del && !del.hidden) del.click();
      await sleep(180);
    }
    ok('J 连删 3 次只剩 1 个撤销入口', $$('.toast-action').length === 1, 'undo=' + $$('.toast-action').length);
    $$('.toast-action')[0].click(); await sleep(200);
    const dmAfter = state.data.models.find((x) => x.id === dm.id);
    ok('J 撤销只回退最后一次删除', dmAfter && dmAfter.items.length === 3, 'items=' + (dmAfter ? dmAfter.items.length : 'lost'));
    dm.items = dmItems; renderAll(); await sleep(60);

    // 极端规模 + 缩放
    const big = state.data.models[0];
    const bigKeep = big.items;
    big.items = Array.from({ length: 2000 }, (_, i) => ({ id: 'z' + i, repair_item: '项' + i, color: '', price: i, remark: '' }));
    state.selectedModelId = big.id;
    const tBig = performance.now();
    renderAll();
    ok('J 2000 行渲染 < 2s', performance.now() - tBig < 2000, Math.round(performance.now() - tBig) + 'ms');
    ok('J 2000 行无横向滚动', document.body.scrollWidth <= window.innerWidth);
    big.items = bigKeep; renderAll(); await sleep(60);

    document.documentElement.style.zoom = '2'; await sleep(150);
    ok('J 200% 缩放不横向溢出', document.body.scrollWidth <= window.innerWidth + 2, document.body.scrollWidth + '/' + window.innerWidth);
    document.documentElement.style.zoom = '';

    // K 拖动排序：维修项目顺序 = items 数组顺序，拖起来要跟手、让位要顺滑
    const km = state.data.models.slice().sort((a, b) => b.items.length - a.items.length)[0];
    const kmId = km.id;
    const kOrig = km.items.map((q) => q.id);
    const kOrigItems = JSON.parse(JSON.stringify(km.items));
    const kModel = () => state.data.models.find((m) => m.id === kmId);
    state.showHero = false;
    state.search = '';
    state.sort = { key: '', dir: 1 };
    document.getElementById('search').value = '';
    state.selectedModelId = kmId;
    renderAll(); await sleep(150);

    const kRows = () => $$('#grid-body tr');
    const kTranslateY = (el) => {
      const m = /matrix\(1, 0, 0, 1, 0, (-?[\d.]+)\)/.exec(getComputedStyle(el).transform);
      return m ? Number(m[1]) : 0;
    };
    const kPointer = (type, el, y) => el.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, clientX: 40, clientY: y,
      pointerId: 1, pointerType: 'mouse', isPrimary: true,
      button: 0, buttons: type === 'pointerup' ? 0 : 1
    }));

    ok('K1 未排序时每行都有拖动手柄', kRows().length === kModel().items.length && kRows().every((tr) => tr.querySelector('.drag-handle')), 'rows=' + kRows().length);
    ok('K2 手柄有可读名称', !!kRows()[0].querySelector('.drag-handle').getAttribute('aria-label'));
    ok('K3 表头提示可拖动排序', $('#head-meta').textContent.indexOf('拖动最左侧的手柄') >= 0, $('#head-meta').textContent.slice(0, 40));

    // 按住「维修项目」单元格直接拖（不限于手柄）：行要 1:1 跟手，其它行要让位
    const kRow0 = kRows()[0];
    const kRect0 = kRow0.getBoundingClientRect();
    const kRect2 = kRows()[2].getBoundingClientRect();
    const kFirstId = kRow0.dataset.itemId;
    const kStartY = kRect0.top + 8;
    const kDropY = kRect2.top + kRect2.height * 0.8;
    kPointer('pointerdown', kRow0.querySelector('.cell-item'), kStartY);
    kPointer('pointermove', document, kDropY);
    await sleep(60);
    ok('K4 按住行内任意位置即可拖动', kRows()[0].classList.contains('is-dragging') && document.body.classList.contains('is-dragging'));
    ok('K5 被拖的行跟着指针走', Math.abs(kTranslateY(kRows()[0]) - (kDropY - kStartY)) < 1.5, 'translateY=' + kTranslateY(kRows()[0]));
    ok('K6 被跨过的行滑上去让位', /-40px/.test(kRows()[1].style.transform) && /-40px/.test(kRows()[2].style.transform) && kRows()[3].style.transform === '', kRows()[1].style.transform + ' | ' + kRows()[2].style.transform);
    ok('K7 让位带过渡而不是硬跳', getComputedStyle(kRows()[1]).transitionProperty.indexOf('transform') >= 0, getComputedStyle(kRows()[1]).transitionProperty);

    kPointer('pointerup', document, kDropY);
    const kMoved = $$('#grid-body tr').find((tr) => tr.dataset.itemId === kFirstId);
    // 真实鼠标松手后浏览器还会补一个 click，这里同步补上，确认不会误开编辑弹窗
    kMoved.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(120);
    const kIds = kModel().items.map((q) => q.id);
    ok('K8 拖到第 3 行位置后顺序生效', kIds[2] === kFirstId && kIds[0] !== kFirstId, kIds.slice(0, 4).join(','));
    ok('K9 拖动后不会误开编辑弹窗', !$('#dlg-item').open);
    if ($('#dlg-item').open) { $('#dlg-item').querySelector('button[value=cancel]').click(); await sleep(120); }
    ok('K10 拖动排序带撤销提示', $$('.toast-msg').some((el) => el.textContent.indexOf('顺序') >= 0));
    await sleep(320);
    ok('K11 落位动画结束后不留内联样式', kRows().every((tr) => tr.style.transform === '' && tr.style.transition === ''));

    const kUndo = $$('.toast-action').pop();
    if (kUndo) kUndo.click();
    await sleep(320);
    ok('K12 撤销回到拖动前的顺序', kModel().items.map((q) => q.id).join() === kOrig.join());

    const kKbId = kModel().items[0].id;
    const kHandle = document.querySelector('#grid-body tr[data-item-id="' + kKbId + '"] .drag-handle');
    kHandle.focus();
    kHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await sleep(320);
    ok('K13 手柄上按 ↓ 下移一位', kModel().items[1].id === kKbId);
    ok('K14 按 ↓ 不会顺带切换左侧型号', state.selectedModelId === kmId);
    const kHandle2 = document.querySelector('#grid-body tr[data-item-id="' + kKbId + '"] .drag-handle');
    kHandle2.focus();
    kHandle2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await sleep(320);
    ok('K15 手柄上按 ↑ 移回原位', kModel().items[0].id === kKbId);

    state.sort = { key: 'price', dir: 1 };
    renderAll(); await sleep(120);
    ok('K16 按价格排序时不给拖动手柄', kRows().length > 0 && kRows().every((tr) => !tr.querySelector('.drag-handle')));
    ok('K17 排序状态提示需先取消排序', $('#head-meta').textContent.indexOf('取消排序') >= 0, $('#head-meta').textContent.slice(0, 50));
    state.sort = { key: '', dir: 1 };
    renderAll(); await sleep(120);
    ok('K18 取消排序后手柄回来', !!kRows()[0].querySelector('.drag-handle'));

    const kSearch = document.getElementById('search');
    kSearch.value = '屏幕';
    kSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(150);
    ok('K19 搜索结果行里没有拖动手柄', kRows().length > 0 && kRows().every((tr) => !tr.querySelector('.drag-handle')));
    ok('K20 搜索结果里拖动列整列隐藏', getComputedStyle(document.querySelector('#grid .c-drag')).display === 'none');
    kSearch.value = '';
    kSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(150);

    const kBeforeEsc = kModel().items.map((q) => q.id).join();
    const kR0 = kRows()[0];
    const kR2 = kRows()[2].getBoundingClientRect();
    kPointer('pointerdown', kR0.querySelector('.drag-handle'), kR0.getBoundingClientRect().top + 8);
    kPointer('pointermove', document, kR2.top + kR2.height * 0.8);
    await sleep(60);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120);
    ok('K21 Esc 取消拖动且不改顺序', kModel().items.map((q) => q.id).join() === kBeforeEsc);
    ok('K22 Esc 后行都回到原位、没离开表格', kRows().every((tr) => tr.style.transform === '') && !$('#table-panel').hidden);
    kPointer('pointerup', document, kR2.top + kR2.height * 0.8);
    await sleep(100);

    // 松手落回原位不算改动；这种小幅度拖动不该吞掉随后的点击
    renderAll(); await sleep(80); // 清掉上一轮取消留下的过渡，按干净布局量位置
    const kStable = kModel().items.map((q) => q.id).join();
    const kR0b = kRows()[0];
    const kTop = kR0b.getBoundingClientRect().top;
    kPointer('pointerdown', kR0b.querySelector('.drag-handle'), kTop + 8);
    kPointer('pointermove', document, kTop + 26); // 仍在第一行里，落点 = from + 1
    kPointer('pointerup', document, kTop + 26);
    await sleep(150);
    ok('K23 落回原位不改顺序', kModel().items.map((q) => q.id).join() === kStable, 'before=' + kStable.split(',').slice(0, 3) + ' after=' + kModel().items.map((q) => q.id).slice(0, 3));
    kRows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await sleep(220);
    ok('K24 小幅度拖动后仍能点开编辑', $('#dlg-item').open);
    if ($('#dlg-item').open) { $('#dlg-item').querySelector('button[value=cancel]').click(); await sleep(120); }

    const kmFinal = kModel();
    kmFinal.items = JSON.parse(JSON.stringify(kOrigItems));
    state.sort = { key: '', dir: 1 };
    renderAll(); await sleep(100);
    ok('K25 测试数据已还原', kModel().items.map((q) => q.id).join() === kOrig.join());

    // 往上拖：让位方向相反，也要过一遍
    const kUpFromId = kModel().items[3].id;
    const kUpStartY = kRows()[3].getBoundingClientRect().top + 8;
    const kUpToY = kRows()[1].getBoundingClientRect().top + 10;
    kPointer('pointerdown', kRows()[3].querySelector('.drag-handle'), kUpStartY);
    kPointer('pointermove', document, kUpToY);
    await sleep(60);
    ok('K26 往上拖时经过的行下移让位', /40px/.test(kRows()[1].style.transform) && /40px/.test(kRows()[2].style.transform), kRows()[1].style.transform + ' | ' + kRows()[2].style.transform);
    kPointer('pointerup', document, kUpToY);
    await sleep(200);
    ok('K27 往上拖后落到第 2 位', kModel().items[1].id === kUpFromId, kModel().items.slice(0, 3).map((q) => q.id).join(','));
    const kUndo2 = $$('.toast-action').pop();
    if (kUndo2) kUndo2.click();
    await sleep(250);
    const kmEnd = kModel();
    kmEnd.items = JSON.parse(JSON.stringify(kOrigItems));
    renderAll(); await sleep(80);
    ok('K28 收尾后数据仍完整', kModel().items.map((q) => q.id).join() === kOrig.join());

    // L 导出 Excel：成功 / 失败 / 取消都要有反馈（v1.0.5 点导出是静默失败的）
    const dropToasts = () => $$('.toast').forEach((el) => el.remove());
    const lastToast = () => ($$('.toast-msg').pop() || {}).textContent || '';
    const keepExportApi = window.api.exportExcel;
    dropToasts();

    window.api.exportExcel = async () => ({ ok: true, count: 7, dir: 'C:/temp' });
    $('#btn-export').click(); await sleep(220);
    ok('L1 导出成功有提示和「打开位置」', lastToast().indexOf('已导出 7 条报价') >= 0 && $$('.toast-action').some((b) => b.textContent === '打开位置'), lastToast());
    ok('L2 导出后按钮恢复可用', !$('#btn-export').disabled && $('#btn-export').textContent === '导出 Excel', $('#btn-export').textContent + ' disabled=' + $('#btn-export').disabled);
    dropToasts();

    window.api.exportExcel = async () => { throw new Error('boom'); };
    $('#btn-export').click(); await sleep(220);
    ok('L3 导出异常有错误提示（不再静默）', /导出失败.*boom/.test(lastToast()), lastToast());
    ok('L4 导出异常后按钮恢复可用', !$('#btn-export').disabled, String($('#btn-export').disabled));
    dropToasts();

    window.api.exportExcel = async () => ({ ok: false, canceled: true });
    $('#btn-export').click(); await sleep(220);
    ok('L5 用户取消保存框不打扰', $$('.toast').length === 0, 'toast=' + $$('.toast').length);

    let lCalls = 0; let lResolve = null;
    window.api.exportExcel = () => { lCalls += 1; return new Promise((res) => { lResolve = res; }); };
    $('#btn-export').click(); await sleep(120);
    ok('L6 导出中按钮禁用并显示进度', $('#btn-export').disabled && $('#btn-export').textContent === '导出中…', $('#btn-export').textContent);
    $('#btn-export').click(); await sleep(60);
    ok('L7 导出中连点只触发一次', lCalls === 1, 'calls=' + lCalls);
    lResolve({ ok: true, count: 1, dir: 'C:/temp' }); await sleep(200);
    ok('L8 导出结束后按钮文字还原', $('#btn-export').textContent === '导出 Excel' && !$('#btn-export').disabled, $('#btn-export').textContent);
    window.api.exportExcel = keepExportApi;
    dropToasts();

    // 提示条不能挡住左下角的「导出 Excel」——v1.0.5 里点着没反应就是它压住了
    toast('测试提示条');
    await sleep(80);
    const exportBtn = $('#btn-export');
    const exportRect = exportBtn.getBoundingClientRect();
    const hitEl = document.elementFromPoint(exportRect.left + exportRect.width / 2, exportRect.top + exportRect.height / 2);
    ok('L9 提示条不挡住导出按钮', hitEl === exportBtn || exportBtn.contains(hitEl), hitEl ? hitEl.tagName + '.' + hitEl.className : 'null');
    dropToasts();

    // 打印 / PDF 失败也要有提示（和导出同一类静默失败）
    const keepPrintApi = window.api.printQuote;
    const keepPdfApi = window.api.saveQuotePdf;
    const cartModel = state.data.models[0];
    state.cart = [{ modelId: cartModel.id, itemId: cartModel.items[0].id, qty: 1 }];
    renderCart(); renderBadge();
    window.api.printQuote = async () => { throw new Error('print boom'); };
    $('#btn-print').click(); await sleep(220);
    ok('L10 打印异常有提示', /打印失败.*print boom/.test(lastToast()), lastToast());
    dropToasts();
    window.api.saveQuotePdf = async () => ({ ok: false, error: 'pdf boom' });
    $('#btn-save-pdf').click(); await sleep(220);
    ok('L11 PDF 保存失败有提示', /保存失败.*pdf boom/.test(lastToast()), lastToast());
    window.api.printQuote = keepPrintApi;
    window.api.saveQuotePdf = keepPdfApi;
    state.cart = [];
    renderCart(); renderBadge();
    dropToasts();

    ok('Z 全程无 JS 错误', (window.__errs || []).length === 0, (window.__errs || []).join(' ~ '));
  } catch (e) {
    log.push('THROW ' + ((e && e.stack) || e));
  }
  const pre = document.createElement('pre');
  pre.id = 'RESULT';
  pre.textContent = 'RESULT::\n' + log.join('\n');
  document.body.appendChild(pre);
})();
