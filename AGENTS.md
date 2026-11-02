# AGENTS.md — AI 编程助手项目指南

本文件供任何 AI 编程助手（ZCode / Claude Code / Cursor / Copilot 等）在本目录工作时自动参考。

## 项目是什么

「手表维修报价」——Windows 桌面应用（Electron 33 + 原生 HTML/CSS/JS，无前端框架），用于智能手表维修报价的查询、管理和报价单生成。单一用户（店主本人），已上线日常使用。

- 远程仓库：`https://github.com/uaatb/watch-quote`（**私有**，含商业报价数据，勿改为公开）
- 内置数据：27 个华为手表型号 / 213 条报价，取自用户线上工作台
- 应用图标：美元立方（`build/icon.ico`）

## 常用命令

```bash
npm start                    # 开发运行
npm run preview              # 浏览器预览（假数据，不写本地文件）
npm run selftest             # 界面自检：86 条断言（含坏数据/连点/撤销/拖动排序/性能/缩放/导出反馈）
npm run verify:package       # 打包产物实测：真启动 → 导出/导入/另存 PDF → 校验提示和文件（临时数据，不碰真实数据）
npm run dist                 # 只打包不发布（输出 dist/）
bash scripts/release.sh      # 发布新版本（版本号自动+1 → 打包 → 传 GitHub Release → 提交推送）
```

## 改动流程（分支约定）

- **所有改动都在副本分支上做**：从 main 开 `fix/xxx` / `feature/xxx`，在分支上改 + 实测，确认后再合回 main；**不要直接在 main 上改**
- **小改动**（修 bug、改文案、价格调整）：开分支 → `npm start` 实测 → commit → 合回 main → `bash scripts/release.sh`
- **大改动**（新功能模块、界面重构、数据结构调整）：先 `git switch -c feature/xxx` 开分支，在分支上改并实测，确认没问题再 `git switch main && git merge feature/xxx`，最后发布
- **永远不要发布未经 `npm start` 实测的代码**——这是唯一不可妥协的纪律
- 线上版本出问题：`git revert <commit>` 后重新 release，客户端会自动收到修复版本

## 发布纪律（重要）

1. 改完代码先 `npm start` 实测，再 commit，最后 `bash scripts/release.sh`
2. **版本号永远由 release.sh 自动 +1，不要手动改 package.json 的 version**
3. 远端 Release 的 git tag 由 electron-builder 自动创建，**脚本/人工不要再打同名 tag 推送**（会冲突）
4. 发布需要 GitHub 令牌：环境变量 `GH_TOKEN`，或文件 `%APPDATA%\手表维修报价\update-token.txt`（release.sh 会自动读后者）

## 更新机制（electron-updater）

- 启动 5 秒后自动检查 GitHub Releases；菜单「工具 → 检查更新」手动查
- 发现新版 → 弹窗确认下载 → 下载完弹窗 → 静默安装重启（autoDownload=false）
- 更新 feed 的访问令牌从 `%APPDATA%\手表维修报价\update-token.txt` 读取——**该文件不要删除、不要提交**
- 用户数据 `%APPDATA%\手表维修报价\quote-data.json` 与程序分离，重装/更新不丢

## 数据结构

`data/quote-data.json`（内置初始数据）：

```
{ version, shop: {name, phone, note}, categories: [...],
  models: [{ id, name, category, order,
             items: [{ id, repair_item, color, price, remark }] }] }
```

同一型号同一维修项目可按颜色存多条不同价（color 为空 = 不区分颜色）。

条目的显示顺序 = `items` 数组顺序（**没有** order 字段）：界面上拖动排序就是重排这个数组，
导出 Excel 也按这个顺序；要改排序逻辑时以数组为准，别再引入第二套序号。

## 本机踩坑记录（少走弯路）

- **Electron 不能从「中文路径的 electron.exe」启动**：会瞬间退出（0x80000003），窗口根本不出现。项目放在 `E:\hrae报价\` 下，所以直接跑 `node_modules\electron\dist\electron.exe` 必失败；`npm start` 已改为走 `scripts/dev-launch.js`——检测到中文路径就把 Electron 运行时一次性复制到 `%LOCALAPPDATA%\WatchQuoteDev\electron`（纯英文）再从那里启动。双击 `dev.bat` 等价。**不要**再直接调 electron.exe 或改回裸 `electron .`
- **Chromium 的 number input 对程序化键盘输入不生效**：表单数字字段一律用 `type="text" + inputmode`
- **npm 安装用国内镜像**：`--registry=https://registry.npmmirror.com`，Electron 二进制加 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`
- **github.com 主域名间歇性连不上**（国内网络）：`git push` 失败就重试；应用的更新链路走 api.github.com + objects.githubusercontent.com，不受影响
- **这台机器 LOCALAPPDATA 在 D 盘**：应用装在 `D:\Users\Administrator\AppData\Local\Programs\watch-quote\`
- **中文路径经 Git Bash 传参会乱码**：操作中文文件名的 exe/路径时用 PowerShell
- **数据坏了也不能白屏**：`renderer/app.js` 的 `normalizeData()` 会把任意形状的数据压成可用结构（补 id、补类型、去重复），并在界面上提示「已自动修复」；改数据层时务必跑 `npm run selftest` 的 J 组
- **只允许单实例**：`main.js` 用了 `requestSingleInstanceLock()`，第二个进程会退出并把已有窗口拉到前面——两个窗口同时写同一份 json 会互相覆盖
- **界面品牌名是英文** `Watch Repair Quote`，但 `package.json` 的 `productName` 必须保持 `手表维修报价`——它决定 `%APPDATA%\手表维修报价` 数据目录和安装包名，改了会丢用户数据
- **UI 风格**：Ollama 设计语言——纯白画布 `#ffffff`、纯黑主操作、可交互元素一律胶囊（9999px）、卡片 12px + 1px 发丝线、零阴影、只有一处深色面（抽屉合计区）。完整规范见 `docs/UI-REDESIGN.md`，不要引入第二套颜色（唯一的蓝是焦点环）或第二种按钮形状
- **界面怎么验**：改完 UI 先 `npm run selftest`（必须 0 failed），再 `npm run preview` 点一遍主要路径，最后 `npm start` 在真应用里确认；对照 `docs/体验清单.md` 逐条过。新加交互时同步往 `tests/cases.js` 里补断言
- **打包后 exceljs 会缺依赖（v1.0.5 事故）**：electron-builder 25 自带的 node-dep-tree 把已经提升到顶层、只有一份的 `call-bind-apply-helpers` 误判成「版本冲突」，塞进了 `node_modules/call-bind/node_modules/`；打包后从顶层 require 不到，导出 Excel 直接抛 `Cannot find module`，界面又没做错误提示，表现就是「点导出没任何反应」。`main.js` 开头的 `repairNestedModules()` 会在正常解析失败时再到各二级 `node_modules` 里找一遍兜底。**光跑 `npm start` 发现不了这类问题**——改完导出相关代码，务必跑 `npm run verify:package`（自己打包 → 复制到英文临时目录 → 用 `WQ_USER_DATA` 指向临时数据目录启动 → 真点导出/导入/另存 PDF → 校验提示条和文件 → 比对真实数据哈希）。**不要拿真实数据做测试**：Electron 的 userData 不认 APPDATA 环境变量，直接跑安装版或打包版会写到 `%APPDATA%\手表维修报价\quote-data.json`
- **导出 Excel 的坑**：ExcelJS 默认会写 `pageSetup.horizontalDpi="4294967295"`、工作簿里没有 `sheetViews`，空单元格还会写成空字符串生成空的 `sharedStrings` 节点；这些默认值在部分 Excel / WPS / 手机预览器上会触发「部分内容有问题」的修复提示。导出时显式设 A4/96dpi/冻结首行，空颜色和备注写 `null`，表头样式设在单元格上（不要用 `ws.getRow(1).font` 那种整行 `customFormat`）。导出的行序按 `categories` + 型号 `order` 排，跟界面一致，别按 `data.models` 原始数组顺序导。版式是「一个型号一块」：分类/型号纵向合并、只出现一次，项目一行一条，型号之间插 8px 空行 + 一条稍深顶线隔开；**导入必须沿用上一个非空型号**（合并单元格只有首行有值），否则合并出来的项目会全部丢掉。价格别再设 `0.##` / `#,##0.##`：Excel 会给整数补一个「65.」的尾点，用常规格式；字体统一 Microsoft YaHei（表头/型号加粗），金额用 Consolas 黑色，分类和备注灰色
- **拖动排序的实现**：Pointer Events（不是 HTML5 draggable）。拖动中只改 `transform`——被拖的行 translate3d 1:1 跟手，其它行 ±40px 让位（0.18s 过渡），松手用 FLIP 滑进最终位置；不要改 margin/height，否则整表重排会卡。落点按「拖动开始时记下的行位置」算（行已经被 transform 挪过，实时 rect 会抖），量位置前还要减掉正在进行的 transform（`rowStaticTop()`），否则上一次落位动画没停就再拖会算错一行。阈值 5px（低于此按普通点击），落回原位不算改动；松手后浏览器补的那次 click 要吞掉，否则会顺带弹出编辑框。只有「选中型号 + 没搜索 + 没按表头排序」时才给手柄——搜索结果跨型号、表头排序的显示顺序都不是数组顺序，允许拖会改错数据
- **界面对不上就先截图核对**：不想反复开 Electron 时，可以用 Edge 无头模式渲染 `renderer/index.html` 截图验证：注入一个假的 `window.api`（返回内置数据）后 `msedge --headless=new --screenshot=out.png --window-size=1230,790`，比盲改靠谱（这也是本次改版的主要验证手段）。截图用的本地服务器一定要回 `Cache-Control: no-store` 或每次换 `--user-data-dir`，否则 Chromium 会继续用旧的 CSS/JS，看起来像白改了
- 无代码签名：安装时会弹 SmartScreen 警告，属正常
