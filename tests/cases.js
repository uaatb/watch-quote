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

    ok('Z 全程无 JS 错误', (window.__errs || []).length === 0, (window.__errs || []).join(' ~ '));
  } catch (e) {
    log.push('THROW ' + ((e && e.stack) || e));
  }
  const pre = document.createElement('pre');
  pre.id = 'RESULT';
  pre.textContent = 'RESULT::\n' + log.join('\n');
  document.body.appendChild(pre);
})();
