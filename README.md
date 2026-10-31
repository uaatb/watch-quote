# 手表维修报价 · 桌面端应用

智能手表维修报价管理工具（Windows 桌面应用），数据取自线上 Kemagic Repair 工作台，内置 27 个华为手表型号、213 条维修报价。

## 功能

- **单屏工作台**：左「型号库」/ 中「报价明细」/ 右「报价单抽屉」，报价与开单在同一屏完成，不再整页跳转；左侧型号库按系列收起，默认只显示 6 个系列，点开才展开
- **全局搜索**：一次搜出所有命中的报价（型号、维修项目、颜色、备注、价格），点结果直接跳到该型号并高亮那一条；左侧型号库同步收敛
- **报价浏览**：左侧型号库按系列收起（GT / Watch / Watch D / Watch Buds / Watch Ultimate / Fit），点开才展开；表头可按维修项目或价格排序，排序状态会记住
- **同型号同项目，不同颜色不同价**：如 watchUlitmate 陶瓷表圈 绿 ¥280 / 蓝 ¥100 / 黑 ¥75，颜色带彩色圆点标识
- **报价管理**：点任一行即可修改（弹窗里可改价、改备注、改颜色，也能删除），右上「编辑型号 / ＋ 新增报价」，左下「＋ 新增型号」；删完 8 秒内可撤销；改动自动保存
- **报价单**：勾选每行左侧的复选框 → 右侧抽屉里调数量、填客户与备注 → 打印或另存为 PDF；单据版式同步改为黑白极简 + 等宽金额
- **Excel 导入导出**：导出全部报价为 xlsx；按表头（分类/型号/维修项目/颜色/价格/备注）从 xlsx 导入替换
- **数据安全**：修改自动保存至 `%APPDATA%\手表维修报价\quote-data.json`（关窗前会补写一次）；「编辑 → 恢复内置数据」可一键还原初始 213 条报价

设计规范与可用性说明见 [`docs/UI-REDESIGN.md`](docs/UI-REDESIGN.md)；
想照着屏幕逐条验收，见 [`docs/体验清单.md`](docs/体验清单.md)。

## 快捷键

| 快捷键 | 功能 |
|--------|------|
| `/` 或 `Ctrl+F` | 聚焦搜索框 |
| `↑` `↓` | 在型号库中移动 |
| `Esc` | 关闭报价单抽屉 / 清除搜索 |
| Ctrl+N | 新建报价单（会先确认清空） |
| Ctrl+Shift+N | 新增型号 |
| Ctrl+Enter | 编辑选中的型号或条目 |
| Ctrl+D / Delete | 删除选中条目（可撤销） |
| Ctrl+S | 导出 Excel |
| Ctrl+P | 打印报价单 |
| 双击表格行 | 编辑该条报价 |
| F5 | 重新加载数据 |

## 开发运行

```bash
cd watch-quote-app
npm install   # 已装好可跳过
npm start
```

> 这台机器上 Electron 无法从含中文的路径启动（项目在 `E:\hrae报价\` 下），
> 所以 `npm start` 实际执行 `scripts/dev-launch.js`：首次运行会把 Electron 运行时
> 复制到 `%LOCALAPPDATA%\WatchQuoteDev\electron`（约 190 MB），之后直接启动。

改完界面先跑一遍自检（无头浏览器 + 假数据，47 条断言，含结构攻击、边界、连点、性能与缩放）：

```bash
npm run selftest
```

想在浏览器里先点一遍（假数据，不碰本地报价文件）：

```bash
npm run preview   # 打开终端打印的 http://127.0.0.1:7788
```

不想开终端的话，直接双击项目根目录里的两个文件：

- `dev.bat` —— 启动真应用（用你真实的报价数据）
- `preview.bat` —— 启动浏览器预览（假数据，随便点）

## 打包安装程序

```bash
npm run dist   # 输出到 dist/手表维修报价 Setup x.y.z.exe
```

## Git 仓库与热更新

- 私有仓库：https://github.com/uaatb/watch-quote （源码 + GitHub Releases 发布源）
- **发布新版本**：提交代码后执行 `bash scripts/release.sh`，自动完成"版本号+1 → 打包 → 上传 Release"
- **客户端更新**：应用启动 5 秒后自动检查新版本，弹窗提示后点击即可下载并重启安装；也可在菜单「工具 → 检查更新」手动查
- 更新访问令牌：`%APPDATA%\手表维修报价\update-token.txt`（私有仓库需要，勿删勿提交）
- AI 编程助手交接：见 `AGENTS.md`（项目约定、命令、踩坑记录都在里面）

## 目录结构

```
watch-quote-app/
├─ main.js            # 主进程：窗口、菜单、数据持久化、Excel、打印/PDF
├─ preload.js         # 渲染层安全桥接
├─ renderer/
│  ├─ index.html      # 界面结构
│  ├─ styles.css      # 视觉规范：Ollama 黑白灰 / 胶囊 / 发丝线
│  └─ app.js          # 界面逻辑
├─ data/
│  └─ quote-data.json # 内置初始数据（27 型号 / 213 条报价）
├─ docs/
│  ├─ UI-REDESIGN.md  # 界面架构、尼尔森原则落地、视觉规范
│  ├─ 体验清单.md      # 照着点一遍的验收单
│  └─ screenshots/    # 各界面截图
└─ build/
   ├─ icon.ico        # 应用图标（美元立方）
   └─ icon.png
```

## 修改初始数据

编辑 `data/quote-data.json` 后，在应用菜单点「编辑 → 恢复内置数据」即可用新数据覆盖本地修改。
